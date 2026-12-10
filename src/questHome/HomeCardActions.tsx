import ErrorBoundary from "@components/ErrorBoundary";
import { React, ReactDOM } from "@webpack/common";
import type { MouseEvent } from "react";
import type { NormalizedQuest } from "../quests/model";
import { QuestCardActions } from "../quests/actions/QuestCardActions";
import { QuestQuickOpenAction } from "../quests/QuickOpenTitle";
import { getClaimAllRuntimeState, subscribeClaimAllRuntimeState } from "../quests/actions/claimAllState";
import { ignoredQuestIds, isIgnoredQuestStateReady } from "../quests/ignored/runtime";
import { isCurrentAccountSession, type AccountSession } from "../plugin/accountSession";
import type { HomeCardMount } from "./nativePresentation";
import { homeExecutionProgress, isHomeNativeAcceptControl } from "./presentationLogic";
import { getHomeNativeLabels } from "./nativeLabelsRuntime";
import settings from "../plugin/settings";
import { getOrionControlSnapshot, isOrionCommandReady, subscribeOrionControlState } from "../orion/integration";
import { orionQuestProgressSource, orionQuestTagState, storedQuestTaskProgress } from "../orion/controls";

// Native fallback buttons must not bypass Ignore, including a stale click
// before the catalogue finishes removing the ignored card.
export function blockIgnoredHomeAccept(event: MouseEvent<HTMLDivElement>, session: AccountSession) {
    const target = event.target;
    if (!(target instanceof Element) || target.closest(".quest-ui-home-card-actions")) return;
    const control = target.closest("button,[role=button],a[href]");
    const tile = control?.closest(".quest-ui-home-tile[data-questui-home-quest-id]");
    const id = tile?.getAttribute("data-questui-home-quest-id");
    if (!control || !id || tile?.getAttribute("data-questui-home-real-state") !== "available") return;
    const label = (control.textContent?.trim() || control.getAttribute("aria-label") || "").trim();
    if (!control.classList.contains("quest-ui-native-home-enroll") && !isHomeNativeAcceptControl(tile.getAttribute("data-questui-home-task") ?? "", label, getHomeNativeLabels())) return;
    if (!isCurrentAccountSession(session) || !isIgnoredQuestStateReady() || ignoredQuestIds(session.accountId).has(id)) {
        event.preventDefault();
        event.stopPropagation();
    }
}

export function HomeCardActions({ mounts, quests, ignored, session }: {
    mounts: readonly HomeCardMount[];
    quests: readonly NormalizedQuest[];
    ignored: ReadonlySet<string>;
    session: AccountSession;
}) {
    const batch = React.useSyncExternalStore(subscribeClaimAllRuntimeState, getClaimAllRuntimeState, getClaimAllRuntimeState);
    const { orionIntegration } = settings.use(["orionIntegration"]);
    const [, setRevision] = React.useState(0);
    React.useEffect(() => orionIntegration ? subscribeOrionControlState(() => setRevision(value => value + 1)) : undefined, [orionIntegration]);
    if (!isCurrentAccountSession(session)) return null;
    const snapshot = orionIntegration && isOrionCommandReady() ? getOrionControlSnapshot() : null;
    const byId = new Map(quests.map(quest => [quest.id, quest]));
    return <>{mounts.map(({ id, key, target, hasNativePrimary }) => {
        const quest = byId.get(id);
        if (!quest || quest.rawQuest?.preview === true || quest.status === "expired" || quest.status === "claimed" || quest.rawQuest?.userStatus?.claimedAt || !target.isConnected) return null;
        const isIgnored = ignored.has(id);
        const task = quest.primaryTask;
        const state = orionQuestTagState(snapshot, id);
        const current = task && orionQuestProgressSource(snapshot, id) === "stored" ? storedQuestTaskProgress(quest.rawQuest, task) : task?.current ?? 0;
        const execution = quest.status === "in-progress" ? homeExecutionProgress(task, state, current, hasNativePrimary, isIgnored) : null;
        return ReactDOM.createPortal(<ErrorBoundary noop><span className="quest-ui-home-card-actions" data-questui-home-ignored={isIgnored} data-questui-home-action-state={quest.status}>
            <QuestCardActions quest={quest} ignored={isIgnored} claimBatchActive={batch.active} />
            {execution ? <span className="quest-ui-home-execution" data-state={state ?? "manual"} title={execution.label + " " + execution.time}>
                <span>{execution.label}</span><span className="quest-ui-home-execution-time">{execution.time}</span>
            </span> : quest.status === "in-progress" && !isIgnored && !hasNativePrimary && <QuestQuickOpenAction quest={quest} />}
        </span></ErrorBoundary>, target, key);
    })}</>;
}
