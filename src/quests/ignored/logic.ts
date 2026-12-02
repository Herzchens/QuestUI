import { DASHBOARD_REWARD_PRESET_OPTIONS, REWARD_DETAIL_KINDS, dashboardRewardKindsForPreset, parseDashboardRewardKinds, rewardMatchesSelection, serializeDashboardRewardKinds, type DashboardRewardPreset, type RewardKind } from "../rewardFilters";

export interface IgnoredQuestState {
    version: 1;
    accounts: Record<string, string[]>;
    autoIgnoreAccounts?: Record<string, AutoIgnoreRewardPolicy>;
    autoIgnoreExceptions?: Record<string, string[]>;
}

export type AutoIgnoreRewardPolicy = Readonly<{ preset: DashboardRewardPreset; customKinds: string; }>;

const MAX_ACCOUNTS = 32;
const MAX_QUESTS_PER_ACCOUNT = 512;

export class IgnoredQuestPreferenceError extends Error {}

export class IgnoredQuestCapacityError extends IgnoredQuestPreferenceError {
    constructor(message: string) { super(message); this.name = "IgnoredQuestCapacityError"; }
}

function normalizedId(value: unknown, maxLength = 128): string | null {
    if (typeof value !== "string") return null;
    const id = value.trim();
    return id.length > 0 && id.length <= maxLength && id !== "prototype" && !Object.prototype.hasOwnProperty.call(Object.prototype, id) ? id : null;
}

function normalizedQuestIds(value: unknown): string[] {
    if (!Array.isArray(value)) return [];
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const candidate of value) {
        const id = normalizedId(candidate);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        ids.push(id);
        if (ids.length >= MAX_QUESTS_PER_ACCOUNT) break;
    }
    return ids;
}

export function normalizeAutoIgnorePolicy(value: unknown): AutoIgnoreRewardPolicy | null {
    if (!value || typeof value !== "object") return null;
    const raw = value as Record<string, unknown>;
    if (!DASHBOARD_REWARD_PRESET_OPTIONS.some(option => option.value === raw.preset)
        || typeof raw.customKinds !== "string") return null;
    const kinds = parseDashboardRewardKinds(raw.customKinds);
    if (raw.customKinds !== serializeDashboardRewardKinds(kinds)) return null;
    return { preset: raw.preset as DashboardRewardPreset, customKinds: raw.customKinds };
}
export function sameAutoIgnorePolicy(a: AutoIgnoreRewardPolicy | null, b: AutoIgnoreRewardPolicy | null): boolean {
    return a === b || (!!a && !!b && a.preset === b.preset && a.customKinds === b.customKinds);
}
export function autoIgnorePolicyForAccount(value: IgnoredQuestState | null, accountId: string | null): AutoIgnoreRewardPolicy | null {
    return accountId && value?.autoIgnoreAccounts && Object.hasOwn(value.autoIgnoreAccounts, accountId)
        ? value.autoIgnoreAccounts[accountId] : null;
}
export function effectiveRewardSelection(store: { dashboardRewardPreset?: unknown; dashboardRewardCustomKinds?: unknown; }, policy: AutoIgnoreRewardPolicy | null) {
    return { dashboardRewardPreset: policy?.preset ?? store.dashboardRewardPreset,
        dashboardRewardCustomKinds: policy?.customKinds ?? store.dashboardRewardCustomKinds };
}
export function policyAllowedRewards(policy: AutoIgnoreRewardPolicy): RewardKind[] {
    return dashboardRewardKindsForPreset(policy.preset, policy.customKinds);
}

function normalizeAccountMap<T>(value: unknown, parse: (value: unknown) => T[]): Record<string, T[]> {
    const result: Record<string, T[]> = {};
    if (!value || typeof value !== "object" || Array.isArray(value)) return result;
    for (const [rawId, rawItems] of Object.entries(value)) {
        const id = normalizedId(rawId);
        if (!id) continue;
        const items = parse(rawItems);
        if (items.length) result[id] = items;
        if (Object.keys(result).length >= MAX_ACCOUNTS) break;
    }
    return result;
}

export function hasAutoIgnoreExclusions(policy: AutoIgnoreRewardPolicy | null): policy is AutoIgnoreRewardPolicy {
    return !!policy && policyAllowedRewards(policy).length < REWARD_DETAIL_KINDS.length;
}

export function matchingAutoIgnoredQuestIds(
    policy: AutoIgnoreRewardPolicy, quests: Iterable<unknown>,
    rewardOf: (quest: unknown) => { kind: RewardKind; kinds?: readonly RewardKind[]; },
    now = Date.now(), previous: ReadonlySet<string> = new Set()
): ReadonlySet<string> {
    const ids = new Set<string>();
    const allowed = policyAllowedRewards(policy);
    if (!hasAutoIgnoreExclusions(policy)) return ids;
    const seen = new Set<string>();
    let scanned = 0;
    for (const candidate of quests) {
        if (++scanned > 10000) throw new Error("Quest catalogue exceeds Auto-ignore safety limit.");
        const quest = candidate as any;
        const id = normalizedId(quest?.id ?? quest?.config?.id);
        if (!id || !quest?.config) throw new Error("Incomplete Quest catalogue.");
        if (seen.has(id)) throw new Error("Duplicate Quest in catalogue.");
        seen.add(id);
        if (!terminalIgnoredQuestIds([quest], now).size && !rewardMatchesSelection(rewardOf(quest), allowed)) ids.add(id);
    }
    for (const id of previous) if (!seen.has(id)) ids.add(id);
    return ids;
}

export function normalizeIgnoredQuestState(value: unknown): IgnoredQuestState {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return { version: 1, accounts: {} };
    }

    const raw = value as Record<string, unknown>;
    const accounts = normalizeAccountMap(raw.accounts, normalizedQuestIds);
    const autoIgnoreAccounts: Record<string, AutoIgnoreRewardPolicy> = {};
    if (raw.autoIgnoreAccounts && typeof raw.autoIgnoreAccounts === "object" && !Array.isArray(raw.autoIgnoreAccounts)) {
        for (const [key, value] of Object.entries(raw.autoIgnoreAccounts)) {
            const id = normalizedId(key), policy = normalizeAutoIgnorePolicy(value);
            if (id && policy) autoIgnoreAccounts[id] = policy;
            if (Object.keys(autoIgnoreAccounts).length >= MAX_ACCOUNTS) break;
        }
    }
    const autoIgnoreExceptions = normalizeAccountMap(raw.autoIgnoreExceptions, normalizedQuestIds);
    // Retire pre-release name/application rules, never convert them to manual ignores.
    return { version: 1, accounts,
        ...(Object.keys(autoIgnoreAccounts).length ? { autoIgnoreAccounts } : {}),
        ...(Object.keys(autoIgnoreExceptions).length ? { autoIgnoreExceptions } : {}) };
}

export function ignoredQuestIdsForAccount(value: unknown, accountId: string | null | undefined): string[] {
    const normalizedAccountId = normalizedId(accountId);
    if (!normalizedAccountId) return [];
    return [...(normalizeIgnoredQuestState(value).accounts[normalizedAccountId] ?? [])];
}

export function updateIgnoredQuestState(
    value: unknown,
    accountId: string,
    questId: string,
    ignored: boolean
): IgnoredQuestState {
    const normalizedAccountId = normalizedId(accountId);
    const normalizedQuestId = normalizedId(questId);
    const current = normalizeIgnoredQuestState(value);
    if (!normalizedAccountId || !normalizedQuestId) return current;

    const accounts = { ...current.accounts };
    const existing = accounts[normalizedAccountId] ?? [];

    if (!ignored) {
        const next = existing.filter(id => id !== normalizedQuestId);
        if (next.length > 0) accounts[normalizedAccountId] = next;
        else delete accounts[normalizedAccountId];
        return { ...current, accounts };
    }

    // Never silently remove another exclusion to make room for a new one.
    // Re-ignoring an existing Quest is allowed at capacity.
    if (!existing.includes(normalizedQuestId) && existing.length >= MAX_QUESTS_PER_ACCOUNT) {
        throw new IgnoredQuestCapacityError("Ignore limit reached (512 Quests). Unignore a Quest before adding another.");
    }
    if (!Object.hasOwn(accounts, normalizedAccountId) && Object.keys(accounts).length >= MAX_ACCOUNTS) {
        throw new IgnoredQuestCapacityError("Ignore account limit reached (32 accounts). Clear unused account preferences before adding another.");
    }
    const next = existing.filter(id => id !== normalizedQuestId);
    next.push(normalizedQuestId);
    accounts[normalizedAccountId] = next;

    return { ...current, accounts };
}

export function pruneIgnoredQuestState(
    value: unknown,
    accountId: string,
    questIds: Iterable<string>
): IgnoredQuestState {
    const normalizedAccountId = normalizedId(accountId);
    const current = normalizeIgnoredQuestState(value);
    if (!normalizedAccountId) return current;

    const remove = new Set<string>();
    for (const candidate of questIds) {
        const questId = normalizedId(candidate);
        if (questId) remove.add(questId);
    }
    if (remove.size === 0) return current;

    const existing = current.accounts[normalizedAccountId] ?? [];
    const next = existing.filter(id => !remove.has(id));
    if (next.length === existing.length) return current;

    const accounts = { ...current.accounts };
    if (next.length > 0) accounts[normalizedAccountId] = next;
    else delete accounts[normalizedAccountId];

    return { ...current, accounts };
}

/** Only positively known terminal quests retire an Ignore preference. Missing quests do not. */
export function terminalIgnoredQuestIds(quests: Iterable<any>, now = Date.now()): ReadonlySet<string> {
    const ids = new Set<string>();
    for (const quest of quests) {
        const id = normalizedId(quest?.id ?? quest?.config?.id);
        if (!id) continue;
        const claimed = quest?.userStatus?.claimedAt;
        const expiry = quest?.config?.expiresAt;
        const validDate = (value: unknown) => (typeof value === "string" || typeof value === "number" || value instanceof Date)
            && Number.isFinite(new Date(value).getTime());
        if (validDate(claimed) || (validDate(expiry) && new Date(expiry).getTime() <= now)) ids.add(id);
    }
    return ids;
}


export function replaceAccountAutoIgnorePolicy(value: unknown, accountId: string, expected: AutoIgnoreRewardPolicy | null, proposed: AutoIgnoreRewardPolicy | null): IgnoredQuestState {
    const current = normalizeIgnoredQuestState(value);
    const account = normalizedId(accountId);
    if (!account) throw new IgnoredQuestPreferenceError("Invalid Ignore account.");
    if (!sameAutoIgnorePolicy(autoIgnorePolicyForAccount(current, account), expected)) {
        throw new IgnoredQuestPreferenceError("Auto-ignore changed. Refresh and try again.");
    }
    const policy = proposed === null ? null : normalizeAutoIgnorePolicy(proposed);
    if (proposed !== null && !policy) throw new IgnoredQuestPreferenceError("Invalid reward selection.");
    const autoIgnoreAccounts = { ...current.autoIgnoreAccounts };
    if (policy && !Object.hasOwn(autoIgnoreAccounts, account) && Object.keys(autoIgnoreAccounts).length >= MAX_ACCOUNTS) {
        throw new IgnoredQuestCapacityError("Auto-ignore account limit reached (32).");
    }
    if (policy) autoIgnoreAccounts[account] = policy;
    else delete autoIgnoreAccounts[account];
    const { autoIgnoreAccounts: _old, ...rest } = current;
    return { ...rest, ...(Object.keys(autoIgnoreAccounts).length ? { autoIgnoreAccounts } : {}) };
}

/** An explicit Unignore overrides Auto-ignore for this quest until its terminal state. */
export function updateEffectiveIgnore(value: unknown, accountId: string, questId: string, ignored: boolean, matchedByPolicy: boolean): IgnoredQuestState {
    const current = updateIgnoredQuestState(value, accountId, questId, ignored);
    const account = normalizedId(accountId), id = normalizedId(questId);
    if (!account || !id) return current;
    const exceptions = { ...current.autoIgnoreExceptions };
    const existing = exceptions[account] ?? [];
    let next = existing.filter(item => item !== id);
    if (!ignored && matchedByPolicy) {
        if (next.length >= MAX_QUESTS_PER_ACCOUNT) throw new IgnoredQuestCapacityError("Ignore exception limit reached (512).");
        if (!Object.hasOwn(exceptions, account) && Object.keys(exceptions).length >= MAX_ACCOUNTS) throw new IgnoredQuestCapacityError("Ignore exception account limit reached (32).");
        next = [...next, id];
    } else if (!ignored) next = existing;
    if (next.length) exceptions[account] = next;
    else delete exceptions[account];
    const { autoIgnoreExceptions: _old, ...rest } = current;
    return { ...rest, ...(Object.keys(exceptions).length ? { autoIgnoreExceptions: exceptions } : {}) };
}

export function pruneIgnoreExceptions(value: unknown, accountId: string, ids: Iterable<string>): IgnoredQuestState {
    const current = normalizeIgnoredQuestState(value);
    const account = normalizedId(accountId);
    if (!account || !current.autoIgnoreExceptions?.[account]) return current;
    const remove = new Set(ids);
    const exceptions = { ...current.autoIgnoreExceptions };
    const next = exceptions[account].filter(id => !remove.has(id));
    if (next.length) exceptions[account] = next;
    else delete exceptions[account];
    const { autoIgnoreExceptions: _old, ...rest } = current;
    return { ...rest, ...(Object.keys(exceptions).length ? { autoIgnoreExceptions: exceptions } : {}) };
}
