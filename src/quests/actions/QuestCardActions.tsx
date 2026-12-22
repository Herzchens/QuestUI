import { IgnoreGlyph } from "./IgnoreGlyph";
import { showToast, UserStore, useEffect, useRef, useState, useStateFromStores } from "@webpack/common";

import { recordQuestUIEvent } from "../../eventLog/runtime";
import { pushDashboardNotice } from "../../dashboard/notifications";
import { ignoredQuestIds, isIgnoredQuestStateReady, setQuestIgnored } from "../ignored/runtime";
import { shouldPauseOrionQuestBeforeIgnore } from "../../orion/controls";
import {
    getOrionControlSnapshot,
    invokeOrionEngineControl,
    invokeOrionQuestTaskControl,
    isOrionCommandReady,
    syncOrionExclusions
} from "../../orion/integration";
import { OrionQuestControl } from "../../orion/OrionQuestControl";
import {
    claimQuestReward,
    enrollQuest,
    prepareQuestRewardCode,
    QuestActionError,
    useQuestActionStatus,
    hasPendingQuestAction,
    useNativeQuestRewardOpener
} from "./native";
import { isExplicitRewardCodeConfig, questActionDiagnostics } from "./responses";
import { getClaimAllRuntimeState } from "./claimAllState";
import type { NormalizedQuest } from "../data";
import { captureQuestEventRef } from "../presentation";
import settings from "../../plugin/settings";
import { captureAccountSession, isCurrentAccountSession } from "../../plugin/accountSession";

type QuestAction = "enroll" | "claim";

function actionLabel(action: QuestAction): string {
    return action === "enroll" ? "Accept Quest" : "Claim Reward";
}

function currentUserId(): string | null {
    try {
        const id = UserStore?.getCurrentUser?.()?.id;
        return typeof id === "string" && id ? id : null;
    } catch {
        return null;
    }
}



export function QuestCardActions({ quest, ignored = false, claimBatchActive = false }: {
    quest: NormalizedQuest;
    ignored?: boolean;
    claimBatchActive?: boolean;
}) {
    const action: QuestAction | null = quest.status === "available"
        ? "enroll"
        : quest.status === "claimable"
            ? "claim"
            : null;
    const showViewCode = quest.status === "claimed"
        && isExplicitRewardCodeConfig(quest.rawQuest?.config?.rewardsConfig);
    const currentUserIdFromStore = useStateFromStores([UserStore], currentUserId);
    const session = captureAccountSession();
    const nativeStatus = useQuestActionStatus(action, currentUserIdFromStore, quest.id);
    const nativeBlocked = nativeStatus !== "idle";
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);
    const openNativeQuestReward = useNativeQuestRewardOpener(quest);
    const { orionIntegration } = settings.use(["orionIntegration"]);
    const [pending, setPending] = useState(false);
    const [ignorePending, setIgnorePending] = useState(false);
    function canUseActionSession(userIdAtClick: string) {
        return !(pending || ignorePending || !mounted.current || session?.accountId !== userIdAtClick || !isCurrentAccountSession(session));
    }

    function canStartOrionAfterAccept(confirmed: boolean) {
        return action === "enroll" && confirmed && isCurrentAccountSession(session) && orionIntegration && isOrionCommandReady();
    }

    const run = async () => {
        const userIdAtClick = currentUserIdFromStore;
        if (!action || !userIdAtClick || !canUseActionSession(userIdAtClick)) return;
        if (action === "enroll" && (!isIgnoredQuestStateReady() || ignoredQuestIds(userIdAtClick).has(quest.id))) return;
        // Disabled UI is not a synchronization primitive: a stale click event can still arrive
        // during the render that starts Claim all. Re-check the module-global batch lock here.
        if (getClaimAllRuntimeState().active || hasPendingQuestAction(userIdAtClick)) return;
        const questRef = captureQuestEventRef(quest, userIdAtClick);
        setPending(true);
        void recordQuestUIEvent({
            severity: "info",
            eventCode: action === "enroll" ? "QUEST_ACCEPT_REQUESTED" : "QUEST_CLAIM_REQUESTED",
            summary: action === "enroll" ? "Quest acceptance requested" : "Quest reward claim requested",
            quest: questRef,
            accountId: userIdAtClick
        });

        try {
            const result = action === "enroll"
                ? await enrollQuest(quest)
                : await claimQuestReward(quest);

            function reportActionOutcome() {
                const confirmed = result.storeConfirmed;
                const outcome = action === "enroll"
                    ? confirmed ? "Quest accepted" : "Acceptance submitted"
                    : confirmed ? "Reward claimed" : "Claim submitted";
                if (isCurrentAccountSession(session)) {
                    pushDashboardNotice({ tone: confirmed ? "success" : "info", text: outcome, duration: 2100 });
                }
                void recordQuestUIEvent({
                    severity: confirmed ? "success" : "info",
                    eventCode: action === "enroll"
                        ? confirmed ? "QUEST_ACCEPT_SUCCEEDED" : "QUEST_ACCEPT_SUBMITTED"
                        : confirmed ? "QUEST_CLAIM_SUCCEEDED" : "QUEST_CLAIM_SUBMITTED",
                    summary: outcome,
                    quest: questRef,
                    detail: { storeConfirmed: confirmed, resubmitAfterMs: result.resubmitAfterMs },
                    accountId: userIdAtClick
                });
            }
            reportActionOutcome();

            // QuestUI's explicit Accept should start farming even when Orion's independent
            // watchForEnrollments setting is off. Only do this after Discord's store confirmed
            // enrolledAt; a merely submitted/uncertain enrollment is not enough to start a run.
            if (canStartOrionAfterAccept(result.storeConfirmed)) {
                const snapshot = getOrionControlSnapshot();
                if (snapshot && !snapshot.running) {
                    async function startOrion() {
                        try {
                            await invokeOrionEngineControl("start");
                        } catch (error) {
                            void recordQuestUIEvent({
                                severity: "warning",
                                eventCode: "ORION_AUTO_START_FAILED",
                                summary: "Quest accepted, but Orion auto-start failed",
                                quest: questRef,
                                detail: { message: error instanceof Error ? error.message : String(error) },
                                accountId: userIdAtClick
                            });
                            if (isCurrentAccountSession(session)) showToast({
                                text: `Quest was accepted, but Orion could not start automatically: ${error instanceof Error ? error.message : "unknown control error"}`,
                                variant: "critical",
                                duration: 6000
                            });
                        }
                    }
                    await startOrion();
                }
            }
        } catch (error) {
            function reportActionFailure(error: unknown) {
                const message = error instanceof QuestActionError
                    ? error.message
                    : "The Quest action failed unexpectedly.";
                void recordQuestUIEvent({
                    severity: "error",
                    eventCode: action === "enroll" ? "QUEST_ACCEPT_FAILED" : "QUEST_CLAIM_FAILED",
                    summary: action === "enroll" ? "Quest acceptance failed" : "Quest reward claim failed",
                    quest: questRef,
                    accountId: userIdAtClick,
                    detail: {
                        message,
                        actionCode: error instanceof QuestActionError ? error.code : "UNKNOWN_ACTION_ERROR",
                        retryAfterMs: error instanceof QuestActionError ? error.resubmitAfterMs : null,
                        ...(error instanceof QuestActionError ? error.diagnostics : questActionDiagnostics(error)),
                        reason: error instanceof QuestActionError && error.cause instanceof Error ? error.cause.message : null,
                        stack: error instanceof Error ? error.stack ?? null : null
                    }
                });
                if (isCurrentAccountSession(session)) showToast({ text: message, variant: "critical", duration: 6000 });
            }
            reportActionFailure(error);
        } finally {
            if (mounted.current) setPending(false);
        }
    };

    const viewCode = async () => {
        if (!showViewCode || pending || !mounted.current || session?.accountId !== currentUserIdFromStore || !isCurrentAccountSession(session)) return;
        setPending(true);
        try {
            await prepareQuestRewardCode(quest);
            if (mounted.current && isCurrentAccountSession(session)) openNativeQuestReward();
        } catch (error) {
            const message = error instanceof QuestActionError
                ? error.message
                : "Discord could not open this Quest reward code.";
            if (isCurrentAccountSession(session)) showToast({ text: message, variant: "critical", duration: 6000 });
        } finally {
            if (mounted.current) setPending(false);
        }
    };

    const canToggleIgnored = quest.status !== "claimed" && quest.status !== "expired" && (ignored || quest.status === "in-progress" || quest.status === "available");
    const toggleIgnored = async () => {
        const userIdAtClick = currentUserIdFromStore;
        if (!canToggleIgnored || !isIgnoredQuestStateReady() || !userIdAtClick || !canUseActionSession(userIdAtClick)) return;
        setIgnorePending(true);
        const nextIgnored = !ignoredQuestIds(userIdAtClick).has(quest.id);
        let orionPausedForIgnore = false;
        let pausePending = false;
        let nativeExclusion = false;

        try {
            // Publish the preference first. Native exclusion synchronizes the complete set;
            // legacy Pause is only a fallback, never a prerequisite for saving Ignore.
            await setQuestIgnored(userIdAtClick, quest.id, nextIgnored);
            if (isCurrentAccountSession(session) && orionIntegration && isOrionCommandReady()) {
                nativeExclusion = syncOrionExclusions();
                function shouldUseLegacyPause() {
                    return nextIgnored && !nativeExclusion && ignoredQuestIds(userIdAtClick).has(quest.id)
                        && shouldPauseOrionQuestBeforeIgnore(getOrionControlSnapshot(), quest.id);
                }
                if (shouldUseLegacyPause()) {
                    async function pauseForIgnore() {
                        try {
                            await invokeOrionQuestTaskControl(quest.id, "pause");
                            if (isCurrentAccountSession(session)) {
                                orionPausedForIgnore = !shouldPauseOrionQuestBeforeIgnore(getOrionControlSnapshot(), quest.id);
                                pausePending = !orionPausedForIgnore;
                            }
                        } catch (error) {
                            if (isCurrentAccountSession(session) && shouldPauseOrionQuestBeforeIgnore(getOrionControlSnapshot(), quest.id)) {
                                pausePending = true;
                                void recordQuestUIEvent({
                                    severity: "warning",
                                    eventCode: "QUEST_IGNORE_ORION_PAUSE_FAILED",
                                    summary: "Orion pause pending; Ignore enforcement will reconcile",
                                    quest: { id: quest.id, name: quest.name, taskType: quest.primaryTask?.key ?? null },
                                    detail: { message: error instanceof Error ? error.message : String(error) },
                                    accountId: userIdAtClick
                                });
                            }
                        }
                    }
                    await pauseForIgnore();
                }
            }
            function reportIgnoreOutcome() {
                void recordQuestUIEvent({
                    severity: "info",
                    eventCode: nextIgnored ? "QUEST_IGNORED" : "QUEST_UNIGNORED",
                    summary: nextIgnored ? "Quest ignored in QuestUI" : "Quest unignored in QuestUI",
                    quest: { id: quest.id, name: quest.name, taskType: quest.primaryTask?.key ?? null },
                    detail: nextIgnored ? { orionPaused: orionPausedForIgnore, pausePending, nativeExclusion } : undefined,
                    accountId: userIdAtClick
                });
                if (isCurrentAccountSession(session)) {
                    showToast({
                        text: nextIgnored
                            ? nativeExclusion ? `Ignored ${quest.name} in QuestUI and Orion` : orionPausedForIgnore
                                ? `Ignored ${quest.name} and paused it in Orion`
                                : pausePending ? `Ignored ${quest.name}; Orion pause pending` : `Ignored ${quest.name}`
                            : `Unignored ${quest.name}`,
                        variant: "success"
                    });
                }
            }
            reportIgnoreOutcome();
        } catch (error) {
            function reportIgnoreFailure(error: unknown) {
                const reason = error instanceof Error ? error.message : "QuestUI could not update the ignored Quest preference.";
                const message = orionPausedForIgnore
                    ? `Orion paused ${quest.name}, but QuestUI could not save Ignore: ${reason}`
                    : reason;
                void recordQuestUIEvent({
                    severity: "error",
                    eventCode: "QUEST_IGNORE_PERSIST_FAILED",
                    summary: orionPausedForIgnore
                        ? "Ignore preference could not be saved after Orion pause"
                        : "Ignored Quest preference could not be saved",
                    quest: { id: quest.id, name: quest.name, taskType: quest.primaryTask?.key ?? null },
                    detail: { message: reason, orionPaused: orionPausedForIgnore },
                    accountId: userIdAtClick
                });
                if (isCurrentAccountSession(session)) {
                    showToast({ text: message, variant: "critical", duration: 6000 });
                }
            }
            reportIgnoreFailure(error);
        } finally {
            if (mounted.current) setIgnorePending(false);
        }
    };

    const actionSubmitted = nativeStatus === "submitted";
    const showOrionControl = quest.status === "in-progress" && orionIntegration && isOrionCommandReady();

    if (!action && !showViewCode && !showOrionControl && !canToggleIgnored) return null;

    function nativeActionDisabled() {
        return pending || ignorePending || actionSubmitted || currentUserIdFromStore == null || (claimBatchActive || nativeBlocked) || (action === "enroll" && (ignored || !isIgnoredQuestStateReady()));
    }

    function nativeActionTitle() {
        return claimBatchActive ? "A Quest batch is processing actions" : nativeStatus === "cooldown" ? "Discord rate limit cooldown is active" : nativeBlocked ? "Waiting for Discord to finish a previous Quest action" : undefined;
    }

    function renderNativeAction() {
        return action && (
                <button
                    type="button"
                    className={`quest-ui-card-action quest-ui-card-action-${action}`}
                    disabled={nativeActionDisabled()}
                    aria-busy={pending || nativeStatus === "processing"}
                    onClick={run}
                    title={nativeActionTitle()}
                >
                    {pending || nativeStatus === "processing" ? "Processing…" : actionSubmitted ? "Sent" : actionLabel(action)}
                </button>
            );
    }

    function renderIgnoreAction() {
        return canToggleIgnored && (
                <button
                    type="button"
                    className={`quest-ui-card-action quest-ui-card-action-ignore${ignored ? " is-unignore" : ""}`}
                    disabled={ignorePending || pending || currentUserIdFromStore == null || !isIgnoredQuestStateReady()}
                    aria-busy={ignorePending}
                    aria-label={ignored ? "Unignore Quest" : "Ignore Quest"}
                    onClick={toggleIgnored}
                    title={ignored
                        ? "Show this Quest normally again; Orion stays paused"
                        : "Pause this Quest in Orion if active, then hide it from normal QuestUI views"}
                >
                    <IgnoreGlyph ignored={ignored} />
                </button>
            );
    }

    return (
        <span className="quest-ui-card-actions">
            {renderNativeAction()}

            {!action && showViewCode && (
                <button
                    type="button"
                    className="quest-ui-card-action quest-ui-card-action-view-code"
                    disabled={pending || currentUserIdFromStore == null}
                    aria-busy={pending}
                    onClick={() => void viewCode()}
                    title="Open this claimed reward code in Discord's native Reward Code modal"
                >
                    {pending ? "Opening…" : "View Code"}
                </button>
            )}

            {!action && !showViewCode && showOrionControl && <OrionQuestControl quest={quest} />}

            {renderIgnoreAction()}
        </span>
    );
}
