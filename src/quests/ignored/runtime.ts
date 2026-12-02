import * as DataStore from "@api/DataStore";
import { React, UserStore, useStateFromStores } from "@webpack/common";

import {
    IgnoredQuestPreferenceError,
    terminalIgnoredQuestIds,
    normalizeIgnoredQuestState,
    pruneIgnoredQuestState,
    pruneIgnoreExceptions,
    updateEffectiveIgnore,
    matchingAutoIgnoredQuestIds,
    autoIgnorePolicyForAccount,
    policyAllowedRewards,
    hasAutoIgnoreExclusions,
    sameAutoIgnorePolicy,
    replaceAccountAutoIgnorePolicy,
    type AutoIgnoreRewardPolicy,
    type IgnoredQuestState
} from "./logic";
import { QuestsStore } from "../../plugin/stores";
import { readQuestReward } from "../data";
import { rewardMatchesSelection } from "../rewardFilters";
import { captureAccountSession, isCurrentAccountSession, type AccountSession } from "../../plugin/accountSession";

const DATA_STORE_KEY = "QuestUI:ignored-quests:v1";
const RETRY_MS = 2000;
const EMPTY_IDS: ReadonlySet<string> = new Set<string>();
const listeners = new Set<() => void>();
let cachedState: IgnoredQuestState | null = null;
let ready = false;
let loadPromise: Promise<void> | null = null;
let writeChain: Promise<void> = Promise.resolve();
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryAt = 0;
let questStoreSubscribed = false;
let userStoreSubscribed = false;
let expirySweepTimer: ReturnType<typeof setInterval> | undefined;
let lifecycleStarted = false;
let startupPending = false;
let lifecycleGeneration = 0;
let sweepQueued = false;

// Only the active account needs terminal masking. Cache one shared snapshot rather
// than scanning the entire catalogue from every card, action and Orion reconciliation.
type IgnoreSnapshot = { session: AccountSession | null; accountId: string | null; ids: ReadonlySet<string>; ready: boolean; storageReady: boolean; autoIgnorePolicy: AutoIgnoreRewardPolicy | null; autoIgnoredIds: ReadonlySet<string>; };
let snapshot: IgnoreSnapshot = { session: null, accountId: null, ids: EMPTY_IDS, ready: false, storageReady: false, autoIgnorePolicy: null, autoIgnoredIds: EMPTY_IDS };

function currentAccountId(): string | null {
    try {
        const id = UserStore?.getCurrentUser?.()?.id;
        return typeof id === "string" && id.trim() ? id : null;
    } catch { return null; }
}

function persistedIds(accountId: string | null): readonly string[] {
    return accountId && cachedState && Object.hasOwn(cachedState.accounts, accountId)
        ? cachedState.accounts[accountId] : [];
}

function terminalIds(ids: Iterable<string>): ReadonlySet<string> {
    const quests: unknown[] = [];
    for (const id of ids) {
        try {
            const quest = QuestsStore?.getQuest?.(id);
            if (quest && String(quest.id ?? quest.config?.id) === id) quests.push(quest);
        } catch { /* Missing state must never retire an exclusion. */ }
    }
    return terminalIgnoredQuestIds(quests);
}

function exceptionsFor(accountId: string | null): readonly string[] {
    return accountId && cachedState?.autoIgnoreExceptions && Object.hasOwn(cachedState.autoIgnoreExceptions, accountId)
        ? cachedState.autoIgnoreExceptions[accountId] : [];
}
function* autoIgnoreCatalogue(): Iterable<unknown> {
    const quests = QuestsStore?.quests;
    if (!quests) throw new Error("Quest catalogue unavailable.");
    const values = Array.isArray(quests) ? quests : typeof quests.values === "function" ? quests.values()
        : typeof quests === "object" ? Object.values(quests) : null;
    if (!values) throw new Error("Invalid Quest catalogue.");
    for (const quest of values) {
        const id = quest?.id ?? quest?.config?.id;
        // Use the same authoritative getQuest preference as Dashboard snapshots.
        const current = typeof id === "string" ? QuestsStore?.getQuest?.(id) : null;
        yield current && String(current.id ?? current.config?.id) === id ? current : quest;
    }
}

function equalIds(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
    return a.size === b.size && [...a].every(id => b.has(id));
}

function refreshSnapshot(): void {
    const accountId = currentAccountId();
    const owner = captureAccountSession();
    const stored = persistedIds(accountId);
    const policy = autoIgnorePolicyForAccount(cachedState, accountId);
    const exceptions = new Set(exceptionsFor(accountId));
    const terminal = terminalIds(stored);
    let autoIds: ReadonlySet<string> = EMPTY_IDS;
    let policyReady = true;
    if (hasAutoIgnoreExclusions(policy)) {
        const sameAccount = snapshot.accountId === accountId;
        try {
            const previous = sameAccount ? snapshot.autoIgnoredIds : EMPTY_IDS;
            autoIds = matchingAutoIgnoredQuestIds(policy, autoIgnoreCatalogue(), readQuestReward, Date.now(), previous);
        } catch {
            policyReady = false;
            if (sameAccount) autoIds = snapshot.autoIgnoredIds;
        }
    }
    const ids = new Set(stored.filter(id => !terminal.has(id)));
    const autoTerminal = terminalIds(autoIds);
    for (const id of autoIds) if (!exceptions.has(id) && !autoTerminal.has(id)) ids.add(id);
    // Native store reads may synchronously publish an account change. Never publish
    // the outer evaluation for a session that lost ownership during those reads.
    if (currentAccountId() !== accountId || (owner && !isCurrentAccountSession(owner))) return;
    const effectiveReady = ready && policyReady && !!owner && owner.accountId === accountId;
    if (snapshot.session === owner && snapshot.accountId === accountId && snapshot.ready === effectiveReady && snapshot.storageReady === ready
        && sameAutoIgnorePolicy(snapshot.autoIgnorePolicy, policy) && equalIds(snapshot.ids, ids) && equalIds(snapshot.autoIgnoredIds, autoIds)) return;
    snapshot = { session: owner, accountId, ready: effectiveReady, storageReady: ready, ids: ids.size ? ids : EMPTY_IDS,
        autoIgnorePolicy: policy && Object.freeze({ ...policy }), autoIgnoredIds: autoIds };
    for (const listener of [...listeners]) {
        try { listener(); } catch { }
    }
}

function cancelRetry(): void {
    if (retryTimer !== undefined) clearTimeout(retryTimer);
    retryTimer = undefined;
}

function scheduleRetry(): void {
    if (!lifecycleStarted || startupPending || retryTimer !== undefined) return;
    retryTimer = setTimeout(() => {
        retryTimer = undefined;
        if (!lifecycleStarted) return;
        void loadState();
    }, Math.max(1, retryAt - Date.now()));
}

function unavailable(): void {
    // Retain the last trustworthy set for presentation, but never acknowledge it
    // as a current durable snapshot after an uncertain transaction.
    ready = false;
    retryAt = Date.now() + RETRY_MS;
    refreshSnapshot();
    scheduleRetry();
}

function loadState(): Promise<void> {
    if (ready || startupPending) return Promise.resolve();
    if (loadPromise) return loadPromise;
    if (!lifecycleStarted || Date.now() < retryAt) {
        scheduleRetry();
        return Promise.resolve();
    }
    const epoch = lifecycleGeneration;
    loadPromise = Promise.resolve().then(() => DataStore.get(DATA_STORE_KEY))
        .then(value => {
            if (!lifecycleStarted || epoch !== lifecycleGeneration) return;
            cachedState = normalizeIgnoredQuestState(value);
            ready = true;
            retryAt = 0;
            cancelRetry();
            refreshSnapshot();
            queueSweep();
        }, () => {
            if (lifecycleStarted && epoch === lifecycleGeneration) unavailable();
        }).finally(() => {
            loadPromise = null;
            if (lifecycleStarted && epoch !== lifecycleGeneration) void loadState();
        });
    return loadPromise;
}

export function preloadIgnoredQuests(): void { void loadState(); }

export function subscribeIgnoredQuests(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function ignoredQuestIds(accountId = currentAccountId()): ReadonlySet<string> {
    if (!accountId) return EMPTY_IDS;
    if (accountId === snapshot.accountId && accountId === currentAccountId()) return snapshot.ids;
    // Non-current accounts never use the current account's Discord terminal state.
    return new Set(persistedIds(accountId));
}

export function isIgnoredQuestStateReady(): boolean {
    return lifecycleStarted && snapshot.ready && snapshot.accountId === currentAccountId() && isCurrentAccountSession(snapshot.session);
}

async function persist(mutate: (stored: unknown) => IgnoredQuestState, ownsMutation: () => boolean): Promise<void> {
    let committed: IgnoredQuestState | undefined;
    let preferenceError: IgnoredQuestPreferenceError | undefined;
    try {
        // Vencord DataStore.update resolves only when the IndexedDB transaction
        // completes. Capture the exact written value; a redundant read-back could
        // fail after a successful commit and incorrectly erase an exclusion.
        await DataStore.update<IgnoredQuestState>(DATA_STORE_KEY, stored => {
            if (!ownsMutation()) throw new Error("Ignore transaction owner changed.");
            try { committed = mutate(stored); }
            catch (error) {
                if (error instanceof IgnoredQuestPreferenceError) preferenceError = error;
                throw error;
            }
            return committed;
        });
        if (!committed) throw new Error("Ignore transaction did not provide a committed value.");
    } catch {
        if (preferenceError) throw preferenceError;
        unavailable();
        throw new Error("QuestUI could not persist the ignored Quest preference.");
    }
    cachedState = committed;
    if (lifecycleStarted) refreshSnapshot();
}

export async function setQuestIgnored(accountId: string, questId: string, ignored: boolean): Promise<void> {
    const session = captureAccountSession();
    if (!session || session.accountId !== accountId) throw new Error("Discord account changed before Ignore.");
    const epoch = lifecycleGeneration;
    await loadState();
    const work = writeChain.catch(() => {}).then(async () => {
        if (!lifecycleStarted || epoch !== lifecycleGeneration || !isCurrentAccountSession(session)) throw new Error("Discord account changed before Ignore.");
        if (!isIgnoredQuestStateReady()) throw new Error("Ignored Quests are still loading. Try again shortly.");
        if (ignored && terminalIds([questId]).has(questId)) throw new Error("This Quest has already been claimed or expired.");
        await persist(stored => {
            const current = normalizeIgnoredQuestState(stored);
            const policy = autoIgnorePolicyForAccount(current, accountId);
            let matched = false;
            if (!ignored && hasAutoIgnoreExclusions(policy)) {
                const quest = QuestsStore?.getQuest?.(questId);
                if (quest && String(quest.id ?? quest.config?.id) === questId) matched = !rewardMatchesSelection(readQuestReward(quest), policyAllowedRewards(policy));
                else if (sameAutoIgnorePolicy(policy, snapshot.autoIgnorePolicy)) matched = snapshot.autoIgnoredIds.has(questId);
                else throw new IgnoredQuestPreferenceError("Auto-ignore changed. Refresh and try again.");
            }
            return updateEffectiveIgnore(current, accountId, questId, ignored, matched);
        },
            () => lifecycleStarted && epoch === lifecycleGeneration && isCurrentAccountSession(session));
        queueSweep();
    });
    writeChain = work;
    return work;
}

export async function setAutoIgnorePolicy(session: AccountSession | null, expected: AutoIgnoreRewardPolicy | null, proposed: AutoIgnoreRewardPolicy | null): Promise<void> {
    if (!session || !isCurrentAccountSession(session)) throw new Error("Discord account changed before editing Auto-ignore.");
    const accountId = session.accountId;
    const epoch = lifecycleGeneration;
    const previous = expected && { ...expected };
    const next = proposed && { ...proposed };
    await loadState();
    const work = writeChain.catch(() => {}).then(async () => {
        const owns = () => lifecycleStarted && epoch === lifecycleGeneration && isCurrentAccountSession(session);
        if (!owns()) throw new Error("Discord account changed before editing Auto-ignore.");
        if (!ready) throw new Error("Ignored Quests are still loading.");
        await persist(stored => replaceAccountAutoIgnorePolicy(stored, accountId, previous, next), owns);
        queueSweep();
    });
    writeChain = work;
    return work;
}

export async function pruneExpiredIgnoredQuests(
    accountId = currentAccountId(),
    expectedGeneration: number | null = null
): Promise<void> {
    if (!accountId || !isIgnoredQuestStateReady() || accountId !== currentAccountId()) return;
    const epoch = expectedGeneration ?? lifecycleGeneration;
    if (!terminalIds([...persistedIds(accountId), ...exceptionsFor(accountId)]).size) return;
    const work = writeChain.catch(() => {}).then(async () => {
        if (!lifecycleStarted || epoch !== lifecycleGeneration || !isIgnoredQuestStateReady() || accountId !== currentAccountId()) return;
        const terminal = terminalIds([...persistedIds(accountId), ...exceptionsFor(accountId)]);
        if (!terminal.size) return;
        const session = captureAccountSession();
        if (!session || session.accountId !== accountId) return;
        await persist(stored => {
            const current = normalizeIgnoredQuestState(stored);
            const latestTerminal = terminalIds([...(current.accounts[accountId] ?? []), ...(current.autoIgnoreExceptions?.[accountId] ?? [])]);
            return pruneIgnoreExceptions(pruneIgnoredQuestState(current, accountId, latestTerminal), accountId, latestTerminal);
        },
            () => lifecycleStarted && epoch === lifecycleGeneration && isCurrentAccountSession(session));
    });
    writeChain = work;
    try { await work; } catch { /* The retry path will reload durable state. */ }
}

function queueSweep(): void {
    if (!lifecycleStarted || sweepQueued) return;
    sweepQueued = true;
    const epoch = lifecycleGeneration;
    queueMicrotask(() => {
        if (epoch !== lifecycleGeneration) return;
        sweepQueued = false;
        if (lifecycleStarted) void pruneExpiredIgnoredQuests(currentAccountId(), epoch);
    });
}

function sweepExpiredIgnoredQuests(): void {
    if (!lifecycleStarted) return;
    refreshSnapshot();
    if (!ready) void loadState();
    else queueSweep();
}

export function startIgnoredQuestLifecycle(): void {
    if (lifecycleStarted) return;
    lifecycleStarted = true;
    startupPending = true;
    lifecycleGeneration++;
    ready = false;
    retryAt = 0;
    refreshSnapshot();

    if (!questStoreSubscribed && typeof QuestsStore?.addChangeListener === "function") {
        QuestsStore.addChangeListener(sweepExpiredIgnoredQuests);
        questStoreSubscribed = true;
    }
    if (!userStoreSubscribed && typeof UserStore?.addChangeListener === "function") {
        UserStore.addChangeListener(sweepExpiredIgnoredQuests);
        userStoreSubscribed = true;
    }
    expirySweepTimer = setInterval(sweepExpiredIgnoredQuests, 60_000);
    // A previous lifecycle may still own a write. Wait for its transaction before
    // reading the authoritative state again.
    const epoch = lifecycleGeneration;
    void writeChain.catch(() => {}).then(() => {
        if (lifecycleStarted && epoch === lifecycleGeneration) {
            startupPending = false;
            void loadState();
        }
    });
}

export function stopIgnoredQuestLifecycle(): void {
    lifecycleStarted = false;
    startupPending = false;
    lifecycleGeneration++;
    sweepQueued = false;
    ready = false;
    cancelRetry();
    if (expirySweepTimer !== undefined) clearInterval(expirySweepTimer);
    expirySweepTimer = undefined;
    refreshSnapshot();
    const failures: unknown[] = [];
    if (questStoreSubscribed) {
        try { QuestsStore.removeChangeListener(sweepExpiredIgnoredQuests); questStoreSubscribed = false; }
        catch (error) { failures.push(error); }
    }
    if (userStoreSubscribed) {
        try { UserStore.removeChangeListener(sweepExpiredIgnoredQuests); userStoreSubscribed = false; }
        catch (error) { failures.push(error); }
    }
    if (failures.length) throw new AggregateError(failures, "Ignore lifecycle cleanup failed.");
}

export function useIgnoredQuests(): IgnoreSnapshot {
    const accountId = useStateFromStores([UserStore], currentAccountId);
    const shared = React.useSyncExternalStore(subscribeIgnoredQuests, () => snapshot, () => snapshot);
    if (shared.accountId === accountId && (shared.session === null || isCurrentAccountSession(shared.session))) return shared;
    return { session: null, accountId, ready: false, storageReady: false, ids: EMPTY_IDS, autoIgnorePolicy: null, autoIgnoredIds: EMPTY_IDS };
}
