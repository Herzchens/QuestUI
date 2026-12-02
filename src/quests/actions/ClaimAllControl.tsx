import { React, showToast, UserStore, useStateFromStores } from "@webpack/common";

import {
    selectBatchAction,
    type BatchActionMode,
    ClaimAllBatchStoppedError,
    runClaimAllBatch,
    waitBetweenClaimAllRequests,
    type ClaimAllCurrentState
} from "./claimAll";
import {
    beginClaimAllRuntime,
    endClaimAllRuntime,
    getClaimAllRuntimeGeneration,
    getClaimAllRuntimeState,
    isClaimAllRuntimeGenerationActive,
    subscribeClaimAllRuntimeState,
    updateClaimAllRuntimeProgress,
    type ClaimAllRuntimeState
} from "./claimAllState";
import { recordQuestUIEvent } from "../../eventLog/runtime";
import { pushDashboardNotice } from "../../dashboard/notifications";
import { ignoredQuestIds, isIgnoredQuestStateReady, useIgnoredQuests } from "../ignored/runtime";
import { isQuestVerificationError, questActionDiagnostics } from "./responses";
import { claimQuestReward, enrollQuest, hasPendingQuestAction, usePendingQuestAction, QuestActionError } from "./native";
import type { NormalizedQuest } from "../data";
import { captureQuestEventRef } from "../presentation";
import { QuestsStore } from "../../plugin/stores";
import { captureAccountSession, isCurrentAccountSession } from "../../plugin/accountSession";

function currentUserId(): string | null {
    try {
        const id = UserStore?.getCurrentUser?.()?.id;
        return typeof id === "string" && id ? id : null;
    } catch {
        return null;
    }
}

function currentClaimState(questId: string, mode: BatchActionMode, accountId: string): ClaimAllCurrentState {
    if (ignoredQuestIds(accountId).has(questId)) return "skipped";
    let rawQuest: any = null;
    try { rawQuest = QuestsStore?.getQuest?.(questId) ?? null; }
    catch { return "unavailable"; }

    if (!rawQuest) return "unavailable";
    if (mode === "enroll") {
        if (rawQuest.userStatus?.enrolledAt || rawQuest.userStatus?.completedAt || rawQuest.userStatus?.claimedAt) return "skipped";
        if (rawQuest.preview === true || (rawQuest.config?.expiresAt && new Date(rawQuest.config.expiresAt).getTime() <= Date.now())) return "skipped";
        return "claimable";
    }
    if (rawQuest?.userStatus?.claimedAt) return "claimed";
    if (rawQuest?.userStatus?.completedAt) {
        const expiry = rawQuest.config?.rewardsConfig?.rewardsExpireAt;
        if (expiry && new Date(expiry).getTime() <= Date.now()) return "skipped";
        return "claimable";
    }
    return "unavailable";
}

function verificationStop(error: unknown): boolean {
    const cause = error instanceof ClaimAllBatchStoppedError ? error.cause : error;
    if (cause instanceof QuestActionError) {
        return cause.code === "NATIVE_VERIFICATION_REQUIRED" || isQuestVerificationError(cause.cause)
            || cause.message.toLowerCase().includes("verification was required");
    }
    return isQuestVerificationError(cause);
}

function useClaimAllRuntimeState(): ClaimAllRuntimeState {
    return React.useSyncExternalStore(subscribeClaimAllRuntimeState, getClaimAllRuntimeState, getClaimAllRuntimeState);
}

export function useClaimAllBatchActive(): boolean {
    const read = () => getClaimAllRuntimeState().active;
    return React.useSyncExternalStore(subscribeClaimAllRuntimeState, read, read);
}

export function ClaimAllControl({ quests, requestedMode, unavailable = false }: { quests: readonly NormalizedQuest[]; requestedMode?: BatchActionMode; unavailable?: boolean; }) {
    const accountId = useStateFromStores([UserStore], currentUserId);
    const session = captureAccountSession();
    const runtimeState = useClaimAllRuntimeState();
    const { ids: ignoredIds, ready } = useIgnoredQuests();
    const blocked = usePendingQuestAction(accountId);
    const { mode, candidates } = selectBatchAction(quests, ignoredIds, requestedMode);
    const label = mode === "claim" ? "Claim All" : "Accept All";
    const activeLabel = runtimeState.mode === "claim" ? "Claiming" : "Accepting";

    const run = async () => {
        if (unavailable || !ready || !isIgnoredQuestStateReady() || !accountId || session?.accountId !== accountId || !isCurrentAccountSession(session)) return;
        const { mode: batchMode, candidates: snapshot } = selectBatchAction(quests, ignoredQuestIds(accountId), requestedMode);
        if (batchMode !== mode || !snapshot.length || hasPendingQuestAction(accountId)) return;
        const isClaim = batchMode === "claim";
        const batchLabel = isClaim ? "Claim all" : "Accept all";
        // This lock is module-global and synchronous. It closes rapid double-click,
        // stale per-card click, and Dashboard close/reopen races before the first await.
        if (!beginClaimAllRuntime(snapshot.length, batchMode)) return;
        const runtimeGeneration = getClaimAllRuntimeGeneration();
        if (runtimeGeneration == null) return;

        void recordQuestUIEvent({
            severity: "info",
            eventCode: isClaim ? "QUEST_CLAIM_ALL_REQUESTED" : "QUEST_ACCEPT_ALL_REQUESTED",
            summary: `${batchLabel} requested`,
            detail: { total: snapshot.length },
            accountId
        });

        const questRefs = new Map(snapshot.map(quest => [quest.id, captureQuestEventRef(quest, accountId)]));
        try {
            const result = await runClaimAllBatch(
                snapshot,
                accountId,
                {
                    currentAccountId: currentUserId,
                    mode: batchMode,
                    currentState: id => currentClaimState(id, batchMode, accountId),
                    claim: quest => isClaim ? claimQuestReward(quest, runtimeGeneration) : enrollQuest(quest, runtimeGeneration),
                    waitBetweenClaims: waitBetweenClaimAllRequests,
                    shouldContinue: () => isClaimAllRuntimeGenerationActive(runtimeGeneration) && isCurrentAccountSession(session) && isIgnoredQuestStateReady(),
                    onConfirmed: quest => {
                        void recordQuestUIEvent({
                            severity: "success",
                            eventCode: isClaim ? "QUEST_CLAIM_SUCCEEDED" : "QUEST_ACCEPT_SUCCEEDED",
                            summary: isClaim ? "Quest reward claimed" : "Quest accepted",
                            quest: questRefs.get(quest.id) ?? { id: quest.id, name: quest.name },
                            detail: { storeConfirmed: true, actionMode: "batch" },
                            accountId
                        });
                    }
                },
                progress => updateClaimAllRuntimeProgress(progress.position, runtimeGeneration)
            );

            if (!isClaimAllRuntimeGenerationActive(runtimeGeneration)) return;

            if (isCurrentAccountSession(session)) {
                pushDashboardNotice({
                    tone: result.claimed > 0 ? "success" : "info",
                    text: `${batchLabel}: ${result.claimed} confirmed, ${result.skipped} skipped`,
                    duration: 2200
                });
            }
            void recordQuestUIEvent({
                severity: "success",
                eventCode: isClaim ? "QUEST_CLAIM_ALL_SUCCEEDED" : "QUEST_ACCEPT_ALL_SUCCEEDED",
                summary: `${batchLabel} completed`,
                detail: { total: result.total, confirmed: result.claimed, skipped: result.skipped, mode: batchMode },
                accountId
            });
        } catch (error) {
            if (!isClaimAllRuntimeGenerationActive(runtimeGeneration)) return;

            const stopped = error instanceof ClaimAllBatchStoppedError ? error : null;
            const isVerification = verificationStop(error);
            const at = stopped?.position ?? (getClaimAllRuntimeState().position || 1);
            const total = stopped?.result.total ?? snapshot.length;
            const reason = isVerification
                ? "Discord verification is required. Complete it manually, then run the batch again."
                : stopped?.message ?? (error instanceof Error ? error.message : "Claim all stopped unexpectedly.");
            const message = `${batchLabel} stopped at ${at}/${total}: ${reason}`;
            const actionError = stopped?.cause instanceof QuestActionError ? stopped.cause : null;

            if (isCurrentAccountSession(session)) showToast({ text: message, variant: "critical", duration: 7000 });
            void recordQuestUIEvent({
                severity: isVerification ? "warning" : "error",
                eventCode: isClaim ? "QUEST_CLAIM_ALL_STOPPED" : "QUEST_ACCEPT_ALL_STOPPED",
                summary: isVerification ? `${batchLabel} stopped for Discord verification` : `${batchLabel} stopped`,
                quest: stopped ? questRefs.get(stopped.quest.id) ?? { id: stopped.quest.id, name: stopped.quest.name } : undefined,
                detail: {
                    message: reason,
                    actionCode: actionError?.code ?? stopped?.code ?? (isVerification ? "NATIVE_VERIFICATION_REQUIRED" : "BATCH_STOPPED"),
                    retryAfterMs: actionError?.resubmitAfterMs ?? null,
                    ...(actionError?.diagnostics ?? questActionDiagnostics(stopped?.cause ?? error)),
                    total,
                    position: at,
                    confirmed: stopped?.result.claimed ?? 0,
                    mode: batchMode,
                    skipped: stopped?.result.skipped ?? 0,
                    verificationRequired: isVerification,
                    terminal: !isVerification
                },
                accountId
            });
        } finally {
            endClaimAllRuntime(runtimeGeneration);
        }
    };

    const showActive = runtimeState.active && (!requestedMode || runtimeState.mode === requestedMode);
    return (
        <button
            type="button"
            className="quest-ui-toolbar-button quest-ui-claim-all-button"
            disabled={unavailable || runtimeState.active || !ready || accountId == null || blocked || candidates.length === 0}
            aria-busy={showActive}
            onClick={run}
            title={unavailable ? "Quest Home scope is not ready." : blocked ? "Waiting for Discord to finish a previous Quest action."
                : candidates.length === 0 ? "No available Quests match the current filters."
                : `${label} matching the current filters, one at a time.`}
            aria-label={showActive
                ? `${activeLabel} ${Math.max(1, runtimeState.position)} of ${Math.max(1, runtimeState.total)}`
                : `${label}, ${candidates.length} Quests`}
        >
            {showActive ? (
                `${activeLabel} ${Math.max(1, runtimeState.position)}/${Math.max(1, runtimeState.total)}…`
            ) : (
                <>
                    {requestedMode && <svg className="quest-ui-home-batch-icon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d={requestedMode === "enroll" ? "m5 12 4 4L19 6" : "M3 9h18v5H3z M5 14v8h14v-8 M12 9v13 M12 9C3 9 5 1 9 4l3 5c9 0 7-8 3-5z"} />
                    </svg>}
                    <span className="quest-ui-claim-all-label">{label}</span>
                    <span className="quest-ui-claim-all-count" aria-hidden="true">{candidates.length}</span>
                </>
            )}
        </button>
    );
}
