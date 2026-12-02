import { ignoredQuestIds, isIgnoredQuestStateReady } from "../ignored/runtime";
import { findByCodeLazy, mapMangledModuleLazy } from "@webpack";
import { React, UserStore } from "@webpack/common";
import { getClaimAllRuntimeGeneration } from "./claimAllState";

import {
    assessClaimResponse,
    assessEnrollResponse,
    isExplicitRewardCodeConfig,
    isQuestVerificationError,
    questRateLimit,
    selectClaimTarget
} from "./responses";
import {
    attachChangeListenerSafely,
    classifyOptionalTimestamp,
    questAccessSuspensionState
} from "./safety";
import type { NormalizedQuest } from "../data";
import { QuestsStore } from "../../plugin/stores";
import { captureAccountSession, isCurrentAccountSession, type AccountSession } from "../../plugin/accountSession";

const QUEST_HOME_DESKTOP_LOCATION = 11;
const STORE_CONFIRM_TIMEOUT_MS = 5000;
const SUBMITTED_ACTION_HOLD_MS = 15000;

type NativeEnrollQuest = (questId: string, context: { questContent: number; }) => Promise<unknown>;
type NativeClaimQuestReward = (questId: string, platform: number, location: number) => Promise<unknown>;
type NativeFetchQuestRewardCode = (questId: string) => Promise<unknown>;
type NativeQuestRewardActionHook = (options: {
    quest: any;
    questContent: number;
    sourceQuestContent: number;
    questContentPosition?: number;
    questContentRowIndex?: number;
}) => () => void;
type QuestActionKind = "enroll" | "claim";
type StoreWaitResult = "confirmed" | "timeout" | "unavailable" | "account-changed";

const nativeEnrollQuest = findByCodeLazy(
    "QUESTS_ENROLL_BEGIN",
    "QUESTS_ENROLL_SUCCESS",
    "QUESTS_ENROLL_FAILURE",
    "previous_in_flight_request"
) as NativeEnrollQuest;

function isNativeClaimQuestRewardExport(candidate: unknown): boolean {
    if (typeof candidate !== "function" || (candidate.length !== 3 && candidate.length !== 4)) return false;

    const source = Function.prototype.toString.call(candidate);

    // Direct native action, including Canary's four-argument version. Its
    // fourth parameter selects an alternate path only when non-null; the
    // existing three-argument call deliberately leaves it undefined.
    if (
        source.includes("QUESTS_CLAIM_REWARD_BEGIN")
        && source.includes("QUESTS_CLAIM_REWARD_SUCCESS")
        && source.includes("QUESTS_CLAIM_REWARD_FAILURE")
        && source.includes("traffic_metadata_sealed")
    ) {
        if (candidate.length === 3) return true;
        // Require the observed null-guard on the fourth formal parameter.
        // Do not match arbitrary four-argument exports by Flux markers alone.
        return /^async function(?:\s+[\w$]+)?\s*\(\s*[\w$]+\s*,\s*[\w$]+\s*,\s*[\w$]+\s*,\s*([\w$]+)\s*\)\s*\{\s*if\s*\(\s*null\s*==\s*\1\s*\)/.test(source);
    }

    // Newer Discord builds export a small per-quest de-duplication wrapper instead.
    // The implementation containing the Flux markers is now private inside the same
    // webpack module, so find the module by those markers and select its public wrapper.
    return candidate.length === 3 && source.includes(".get(")
        && source.includes(".set(")
        && source.includes("null!=");
}

const { claimQuestReward: nativeClaimQuestReward } = mapMangledModuleLazy(
    [
        "QUESTS_CLAIM_REWARD_BEGIN",
        "QUESTS_CLAIM_REWARD_SUCCESS",
        "QUESTS_CLAIM_REWARD_FAILURE",
        "traffic_metadata_sealed"
    ],
    { claimQuestReward: isNativeClaimQuestRewardExport }
) as { claimQuestReward: NativeClaimQuestReward; };

const nativeFetchQuestRewardCode = findByCodeLazy(
    "QUESTS_FETCH_REWARD_CODE_BEGIN",
    "QUESTS_FETCH_REWARD_CODE_SUCCESS",
    "QUESTS_FETCH_REWARD_CODE_FAILURE"
) as NativeFetchQuestRewardCode;

// Use Discord's native Quest reward CTA hook instead of mounting the reward modal component
// ourselves. The hook delegates claimed reward-code quests to Discord's own lazy modal opener,
// which supplies the visibility/context wrappers that the modal component requires.
const useNativeQuestRewardAction = findByCodeLazy(
    "hasVerifiedEmailOrPhone",
    "CLAIM_REWARD",
    "sourceQuestContent"
) as NativeQuestRewardActionHook;

const inFlightActions = new Set<string>();
const submittedActions = new Set<string>();
const cooldowns = new Map<string, number>();
const actionListeners = new Set<() => void>();
let cooldownTimer: ReturnType<typeof setTimeout> | undefined;
function notifyActions(): void { for (const fn of [...actionListeners]) { try { fn(); } catch { } } }
function cooldownRemaining(userId: string): number {
    return Math.max(0, (cooldowns.get(userId) ?? 0) - Date.now());
}
export function hasPendingQuestAction(userId = currentUserId()): boolean {
    if (!userId) return false;
    return cooldownRemaining(userId) > 0 || [...inFlightActions, ...submittedActions].some(key => key.startsWith(`claim:${userId}:`) || key.startsWith(`enroll:${userId}:`));
}
function scheduleCooldownExpiry(): void {
    if (cooldownTimer !== undefined) clearTimeout(cooldownTimer);
    cooldownTimer = undefined;
    const now = Date.now();
    let next = Infinity;
    for (const [userId, until] of cooldowns) {
        if (until <= now) cooldowns.delete(userId);
        else next = Math.min(next, until);
    }
    if (Number.isFinite(next)) cooldownTimer = setTimeout(() => {
        cooldownTimer = undefined;
        scheduleCooldownExpiry();
        notifyActions();
    }, Math.min(2_147_483_647, Math.max(1, next - now)));
}
function subscribeActions(fn: () => void): () => void {
    actionListeners.add(fn);
    return () => { actionListeners.delete(fn); };
}
export function usePendingQuestAction(userId: string | null): boolean {
    const read = () => hasPendingQuestAction(userId);
    return React.useSyncExternalStore(subscribeActions, read, read);
}
export function questActionStatus(kind: QuestActionKind | null, userId: string | null, questId: string): "idle" | "processing" | "submitted" | "cooldown" | "blocked" {
    if (!userId || !kind) return "idle";
    const key = actionKey(kind, userId, questId);
    if (inFlightActions.has(key)) return "processing";
    if (submittedActions.has(key)) return "submitted";
    if (cooldownRemaining(userId) > 0) return "cooldown";
    return hasPendingQuestAction(userId) ? "blocked" : "idle";
}
export function useQuestActionStatus(kind: QuestActionKind | null, userId: string | null, questId: string) {
    const read = () => questActionStatus(kind, userId, questId);
    return React.useSyncExternalStore(subscribeActions, read, read);
}

export interface QuestActionResult {
    storeConfirmed: boolean;
    resubmitAfterMs: number | null;
}

export class QuestActionError extends Error {
    constructor(
        message: string,
        public readonly cause?: unknown,
        public readonly resubmitAfterMs: number | null = null,
        public readonly code: string = "NATIVE_ACTION_FAILED"
    ) {
        super(message);
        this.name = "QuestActionError";
    }
}

function currentUserId(): string | null {
    try {
        const id = UserStore?.getCurrentUser?.()?.id;
        return typeof id === "string" && id.length > 0 ? id : null;
    } catch {
        return null;
    }
}

function requireAccountSession(): AccountSession {
    const session = captureAccountSession();
    if (!session) throw new QuestActionError("Discord account state is unavailable. Open Quest Home and try again.");
    return session;
}

function actionKey(kind: QuestActionKind, userId: string, questId: string): string {
    return `${kind}:${userId}:${questId}`;
}

export function hasPendingClaimAction(userId = currentUserId()): boolean {
    if (!userId) return false;
    const prefix = `claim:${userId}:`;
    for (const key of inFlightActions) {
        if (key.startsWith(prefix)) return true;
    }
    for (const key of submittedActions) {
        if (key.startsWith(prefix)) return true;
    }
    return false;
}

function beginAction(kind: QuestActionKind, userId: string, questId: string, batchGeneration?: number): string {
    const key = actionKey(kind, userId, questId);
    const active = getClaimAllRuntimeGeneration();
    if (active !== null ? batchGeneration !== active : batchGeneration !== undefined) throw new QuestActionError("A Quest batch is already processing actions.", undefined, null, "LOCAL_BATCH_ACTIVE");
    const cooldown = cooldownRemaining(userId);
    if (cooldown > 0) throw new QuestActionError("Discord rate limit cooldown is still active.", undefined, cooldown, "LOCAL_RATE_LIMIT_COOLDOWN");
    if (inFlightActions.has(key)) throw new QuestActionError("This Quest action is already in progress.", undefined, null, "LOCAL_ACTION_IN_FLIGHT");
    if (submittedActions.has(key)) throw new QuestActionError("Discord is still refreshing this Quest after the previous action. Please wait a moment.", undefined, SUBMITTED_ACTION_HOLD_MS, "LOCAL_SUBMISSION_PENDING");
    if (hasPendingQuestAction(userId)) throw new QuestActionError("Another Quest action is still waiting for Discord.", undefined, null, "LOCAL_ACTION_PENDING");
    inFlightActions.add(key);
    notifyActions();
    return key;
}

function ensureDispatchStillAllowed(session: AccountSession, kind: QuestActionKind, questId: string, batchGeneration?: number): void {
    if (!isCurrentAccountSession(session)) throw new QuestActionError("Discord account changed before the Quest action.", undefined, null, "ACCOUNT_SESSION_CHANGED");
    const active = getClaimAllRuntimeGeneration();
    if (active !== null ? batchGeneration !== active : batchGeneration !== undefined) throw new QuestActionError("Quest batch changed before dispatch.", undefined, null, "LOCAL_BATCH_ACTIVE");
    if ((kind === "enroll" || batchGeneration !== undefined) && (!isIgnoredQuestStateReady() || ignoredQuestIds(session.accountId).has(questId))) {
        throw new QuestActionError("This Quest is ignored or Ignore state is unavailable.", undefined, null, "LOCAL_QUEST_IGNORED");
    }
}

function rateLimitError(userId: string, value: unknown): QuestActionError | null {
    const rate = questRateLimit(value);
    if (!rate) return null;
    const wait = Math.max(1000, rate.retryAfterMs ?? 30_000);
    cooldowns.set(userId, Math.max(cooldowns.get(userId) ?? 0, Date.now() + wait));
    scheduleCooldownExpiry();
    notifyActions();
    return new QuestActionError("Discord rate limited this Quest action. Batch stopped; wait before trying again.", undefined, wait, "HTTP_RATE_LIMITED");
}

function currentQuest(questId: string): any | null {
    try {
        return QuestsStore?.getQuest?.(questId) ?? null;
    } catch {
        return null;
    }
}

function ensureCurrentQuestShape(rawQuest: any): void {
    if (!rawQuest?.id || !rawQuest.config || typeof rawQuest.config !== "object" || Array.isArray(rawQuest.config)) {
        throw new QuestActionError("Current Quest data is incomplete. Open Quest Home and try again.");
    }
}

function requireReadableOptionalTimestamp(value: unknown, label: string) {
    const parsed = classifyOptionalTimestamp(value);
    if (parsed.kind === "invalid") {
        throw new QuestActionError(`Discord returned an unreadable ${label}. Open Quest Home and try again.`);
    }
    return parsed;
}

function ensureQuestAccessAvailable(): void {
    let isSuspended: unknown;
    let suspendedUntil: unknown;
    try {
        isSuspended = QuestsStore?.isQuestAccessSuspended;
        suspendedUntil = QuestsStore?.questAccessSuspendedUntil;
    } catch {
        throw new QuestActionError("Discord Quest access state is unavailable. Open Quest Home and try again.");
    }

    const state = questAccessSuspensionState(isSuspended, suspendedUntil);
    if (state === "clear") return;
    if (state === "invalid") {
        throw new QuestActionError("Discord returned an unreadable Quest access-suspension state. Open Quest Home and try again.");
    }

    const parsed = classifyOptionalTimestamp(suspendedUntil);
    if (parsed.kind === "valid" && parsed.time > Date.now()) {
        throw new QuestActionError(`Discord has suspended Quest access until ${new Date(parsed.time).toLocaleString()}.`);
    }
    throw new QuestActionError("Discord has suspended Quest access on this account. Open Quest Home for the current account state.");
}

function ensureEnrollmentStillEligible(rawQuest: any): void {
    if (rawQuest.preview === true) throw new QuestActionError("This Quest is only a preview and cannot be accepted yet.");

    const now = Date.now();
    const startsAt = requireReadableOptionalTimestamp(rawQuest.config.startsAt, "Quest start time");
    const expiresAt = requireReadableOptionalTimestamp(rawQuest.config.expiresAt, "Quest expiry time");
    if (startsAt.kind === "valid" && startsAt.time > now) throw new QuestActionError("This Quest has not started yet.");
    if (expiresAt.kind === "valid" && expiresAt.time <= now) throw new QuestActionError("This Quest has expired.");
}

function ensureRewardStillClaimable(rawQuest: any): void {
    const rewardsExpireAt = requireReadableOptionalTimestamp(
        rawQuest.config?.rewardsConfig?.rewardsExpireAt,
        "Quest reward expiry time"
    );
    if (rewardsExpireAt.kind === "valid" && rewardsExpireAt.time <= Date.now()) {
        throw new QuestActionError("This Quest reward has expired.");
    }
}

function enrollmentBlockMessage(): string | null {
    let raw: unknown;
    try {
        raw = QuestsStore?.questEnrollmentBlockedUntil;
    } catch {
        throw new QuestActionError("Discord Quest enrollment state is unavailable. Open Quest Home and try again.");
    }

    const blockedUntil = classifyOptionalTimestamp(raw);
    if (blockedUntil.kind === "missing") return null;
    if (blockedUntil.kind === "invalid") {
        throw new QuestActionError("Discord returned an unreadable Quest enrollment block state. Open Quest Home and try again.");
    }
    if (blockedUntil.time <= Date.now()) return null;
    return `Discord has blocked Quest enrollment until ${new Date(blockedUntil.time).toLocaleString()}.`;
}

function apiErrorMessage(error: any, fallback: string): string {
    if (isQuestVerificationError(error)) {
        return "Discord verification was required or cancelled. Open Quest Home if you still need to complete the action.";
    }

    const message = error?.body?.message ?? error?.response?.body?.message ?? error?.message;
    if (typeof message === "string" && message.trim()) return message.trim().slice(0, 240);
    return fallback;
}

async function waitForStoreState(
    questId: string,
    expectedSession: AccountSession,
    predicate: (rawQuest: any) => boolean,
    timeoutMs = STORE_CONFIRM_TIMEOUT_MS
): Promise<StoreWaitResult> {
    const store = QuestsStore;
    const sameAccount = () => isCurrentAccountSession(expectedSession);
    const read = () => {
        if (!sameAccount()) return null;
        try { return store?.getQuest?.(questId); }
        catch { return null; }
    };

    if (!sameAccount()) return "account-changed";
    if (predicate(read())) return "confirmed";
    if (typeof store?.addChangeListener !== "function" || typeof store?.removeChangeListener !== "function") return "unavailable";

    return await new Promise<StoreWaitResult>(resolve => {
        let finished = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let detach = () => { };

        const finish = (result: StoreWaitResult) => {
            if (finished) return;
            finished = true;
            if (timer !== undefined) clearTimeout(timer);
            detach();
            resolve(result);
        };
        const check = () => {
            if (!sameAccount()) {
                finish("account-changed");
                return;
            }
            if (predicate(read())) finish("confirmed");
        };

        timer = setTimeout(
            () => {
                check();
                if (!finished) finish(sameAccount() ? "timeout" : "account-changed");
            },
            timeoutMs
        );
        try {
            detach = attachChangeListenerSafely(store, check, () => finished);
        } catch {
            finish("unavailable");
            return;
        }
        check();
    });
}

function holdSubmittedAction(
    kind: QuestActionKind,
    userId: string,
    questId: string,
    predicate: (rawQuest: any) => boolean
): void {
    const key = actionKey(kind, userId, questId);
    submittedActions.add(key);
    notifyActions();

    const store = QuestsStore;
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let detach = () => { };

    const finish = () => {
        if (finished) return;
        finished = true;
        submittedActions.delete(key);
        notifyActions();
        if (timer !== undefined) clearTimeout(timer);
        detach();
    };
    const check = () => {
        if (currentUserId() !== userId) return;
        let rawQuest: any = null;
        try { rawQuest = store?.getQuest?.(questId); } catch { }
        if (predicate(rawQuest)) finish();
    };

    timer = setTimeout(finish, SUBMITTED_ACTION_HOLD_MS);
    try {
        if (typeof store?.addChangeListener === "function" && typeof store?.removeChangeListener === "function") {
            detach = attachChangeListenerSafely(store, check, () => finished);
        }
    } catch { }
    check();
}

function holdAfterPossiblySubmittedFailure(
    kind: QuestActionKind,
    userId: string,
    questId: string,
    predicate: (rawQuest: any) => boolean,
    message: string,
    cause?: unknown
): QuestActionError {
    holdSubmittedAction(kind, userId, questId, predicate);
    return new QuestActionError(message, cause, SUBMITTED_ACTION_HOLD_MS, "NATIVE_OUTCOME_UNCERTAIN");
}

function actionThrownError(
    kind: QuestActionKind,
    userId: string,
    questId: string,
    predicate: (rawQuest: any) => boolean,
    error: unknown,
    fallback: string
): QuestActionError {
    const rate = rateLimitError(userId, error);
    if (rate) return rate;
    const message = apiErrorMessage(error, fallback);
    // A recognized verification/captcha cancellation is an explicit failure state, not an
    // ambiguous transport outcome. Do not display "Sent" or hold a duplicate guard for it.
    if (isQuestVerificationError(error)) return new QuestActionError(message, error, null, "NATIVE_VERIFICATION_REQUIRED");
    return holdAfterPossiblySubmittedFailure(kind, userId, questId, predicate, message, error);
}

function accountChangedError(
    kind: QuestActionKind,
    userId: string,
    questId: string,
    predicate: (rawQuest: any) => boolean
): QuestActionError {
    return holdAfterPossiblySubmittedFailure(
        kind,
        userId,
        questId,
        predicate,
        `Discord account changed while the Quest ${kind === "enroll" ? "enrollment" : "claim"} was in progress. Open Quest Home to verify the result.`
    );
}

function uncertainEnrollError(
    assessment: "in-flight" | "failure" | "invalid",
    userId: string,
    questId: string,
    predicate: (rawQuest: any) => boolean
): QuestActionError {
    const message = assessment === "in-flight"
        ? "Discord is already processing an enrollment for this Quest. Please wait for Quest state to refresh."
        : assessment === "failure"
            ? "Discord could not confirm the Quest enrollment. Open Quest Home to verify the result."
            : "Discord returned an unrecognized enrollment result. Open Quest Home to verify the Quest state.";
    return holdAfterPossiblySubmittedFailure("enroll", userId, questId, predicate, message);
}

export async function enrollQuest(quest: NormalizedQuest, batchGeneration?: number): Promise<QuestActionResult> {
    const session = requireAccountSession();
    const userId = session.accountId;
    if (!isIgnoredQuestStateReady() || ignoredQuestIds(userId).has(quest.id)) throw new QuestActionError("Unignore this Quest before accepting it.", undefined, null, "LOCAL_QUEST_IGNORED");
    const key = beginAction("enroll", userId, quest.id, batchGeneration);

    try {
        const rawQuest = currentQuest(quest.id);
        ensureCurrentQuestShape(rawQuest);
        if (String(rawQuest.id) !== String(quest.id)) throw new QuestActionError("Quest state changed unexpectedly. Open Quest Home and try again.");
        ensureQuestAccessAvailable();
        if (rawQuest.userStatus?.enrolledAt) throw new QuestActionError("This Quest is already accepted.");
        if (rawQuest.userStatus?.completedAt || rawQuest.userStatus?.claimedAt) {
            throw new QuestActionError("This Quest no longer needs to be accepted.");
        }

        ensureEnrollmentStillEligible(rawQuest);
        const blockMessage = enrollmentBlockMessage();
        if (blockMessage) throw new QuestActionError(blockMessage);

        const predicate = (current: any) => Boolean(current?.userStatus?.enrolledAt);
        ensureDispatchStillAllowed(session, "enroll", quest.id, batchGeneration);
        let response: unknown;
        try {
            response = await nativeEnrollQuest(rawQuest.id, { questContent: QUEST_HOME_DESKTOP_LOCATION });
        } catch (error) {
            throw actionThrownError(
                "enroll",
                userId,
                rawQuest.id,
                predicate,
                error,
                "Discord's native Quest enrollment action failed unexpectedly."
            );
        }

        const rate = rateLimitError(userId, response);
        if (rate) throw rate;
        const assessment = assessEnrollResponse(response);
        if (assessment === "verification") {
            throw new QuestActionError("Discord verification was required or cancelled. Open Quest Home if you still need to accept the Quest.", undefined, null, "NATIVE_VERIFICATION_REQUIRED");
        }

        const storeResult = await waitForStoreState(rawQuest.id, session, predicate, batchGeneration === undefined ? STORE_CONFIRM_TIMEOUT_MS : 20_000);
        if (storeResult === "account-changed") {
            throw accountChangedError("enroll", userId, rawQuest.id, predicate);
        }
        if (storeResult === "confirmed") return { storeConfirmed: true, resubmitAfterMs: null };

        if (assessment !== "success") throw uncertainEnrollError(assessment, userId, rawQuest.id, predicate);

        holdSubmittedAction("enroll", userId, rawQuest.id, predicate);
        return { storeConfirmed: false, resubmitAfterMs: SUBMITTED_ACTION_HOLD_MS };
    } finally {
        inFlightActions.delete(key);
        notifyActions();
    }
}


export function useNativeQuestRewardOpener(quest: NormalizedQuest): () => void {
    const rawQuest = currentQuest(quest.id) ?? quest.rawQuest;

    return useNativeQuestRewardAction({
        quest: rawQuest,
        questContent: QUEST_HOME_DESKTOP_LOCATION,
        sourceQuestContent: QUEST_HOME_DESKTOP_LOCATION
    });
}

export async function prepareQuestRewardCode(quest: NormalizedQuest): Promise<void> {
    const session = requireAccountSession();
    const rawQuest = currentQuest(quest.id);
    ensureCurrentQuestShape(rawQuest);

    if (String(rawQuest.id) !== String(quest.id)) {
        throw new QuestActionError("Quest state changed unexpectedly. Open Quest Home and try again.");
    }
    if (!rawQuest.userStatus?.claimedAt) {
        throw new QuestActionError("Claim this Quest reward before viewing its code.");
    }
    if (!isExplicitRewardCodeConfig(rawQuest.config.rewardsConfig)) {
        throw new QuestActionError("Discord does not identify this Quest as a reward-code Quest.");
    }

    try {
        await nativeFetchQuestRewardCode(rawQuest.id);
    } catch (error) {
        throw new QuestActionError(
            apiErrorMessage(error, "Discord could not load this Quest reward code."),
            error
        );
    }

    if (!isCurrentAccountSession(session)) {
        throw new QuestActionError("Discord account changed while loading the Quest reward code.");
    }
}

export async function claimQuestReward(quest: NormalizedQuest, batchGeneration?: number): Promise<QuestActionResult> {
    const session = requireAccountSession();
    const userId = session.accountId;
    if (batchGeneration !== undefined && (!isIgnoredQuestStateReady() || ignoredQuestIds(userId).has(quest.id))) throw new QuestActionError("This Quest was excluded from the batch.", undefined, null, "LOCAL_QUEST_IGNORED");
    const key = beginAction("claim", userId, quest.id, batchGeneration);

    try {
        const rawQuest = currentQuest(quest.id);
        ensureCurrentQuestShape(rawQuest);
        if (String(rawQuest.id) !== String(quest.id)) throw new QuestActionError("Quest state changed unexpectedly. Open Quest Home and try again.");
        ensureQuestAccessAvailable();
        if (rawQuest.userStatus?.claimedAt) throw new QuestActionError("This Quest reward is already claimed.");
        if (!rawQuest.userStatus?.completedAt) throw new QuestActionError("This Quest is not ready to claim yet.");

        ensureRewardStillClaimable(rawQuest);
        const claimTarget = selectClaimTarget(rawQuest.config.rewardsConfig);
        if (!claimTarget) {
            throw new QuestActionError("Discord returned an ambiguous or unknown reward configuration. Open Quest Home to claim this reward safely.");
        }

        const predicate = (current: any) => Boolean(current?.userStatus?.claimedAt);
        ensureDispatchStillAllowed(session, "claim", quest.id, batchGeneration);
        let response: unknown;
        try {
            response = await nativeClaimQuestReward(rawQuest.id, claimTarget.platform, claimTarget.location);
        } catch (error) {
            throw actionThrownError(
                "claim",
                userId,
                rawQuest.id,
                predicate,
                error,
                "Discord rejected the reward claim request."
            );
        }

        const rate = rateLimitError(userId, response);
        if (rate) throw rate;
        if (isQuestVerificationError(response)) throw new QuestActionError("Discord verification was required or cancelled.", undefined, null, "NATIVE_VERIFICATION_REQUIRED");
        const assessment = assessClaimResponse(response);
        const storeResult = await waitForStoreState(rawQuest.id, session, predicate, batchGeneration === undefined ? STORE_CONFIRM_TIMEOUT_MS : 20_000);
        if (storeResult === "account-changed") {
            throw accountChangedError("claim", userId, rawQuest.id, predicate);
        }
        if (storeResult === "confirmed") return { storeConfirmed: true, resubmitAfterMs: null };

        if (assessment === "reward-errors") {
            throw new QuestActionError("Discord returned reward errors and the claim was not confirmed. Open Quest Home for details.");
        }

        holdSubmittedAction("claim", userId, rawQuest.id, predicate);
        if (assessment === "invalid") {
            throw new QuestActionError(
                "Discord did not return a recognizable claim result. Open Quest Home to verify the reward state.",
                undefined,
                SUBMITTED_ACTION_HOLD_MS,
                "NATIVE_RESPONSE_INVALID"
            );
        }

        return { storeConfirmed: false, resubmitAfterMs: SUBMITTED_ACTION_HOLD_MS };
    } finally {
        inFlightActions.delete(key);
        notifyActions();
    }
}
