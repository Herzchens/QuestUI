import { captureAccountSession, isCurrentAccountSession } from "../plugin/accountSession";
import settings from "../plugin/settings";
import { ignoredQuestIds, isIgnoredQuestStateReady } from "../quests/ignored/runtime";
import { questStatus, questConfiguredTaskTypes } from "../quests/model";
import { homeQuestState, homeTileTaskLabel, readHomePreferences } from "./logic";
import { homeCampaignActionLabel } from "./presentationLogic";

// Called from the native tile JSX factory, without introducing hooks into its render.
export function questHomeTileProps(nativeClass: string, quest: any) {
    const session = captureAccountSession();
    const prefs = readHomePreferences(settings.store.questHomePreferences, session?.accountId ?? null);
    if (!session || !isCurrentAccountSession(session) || !prefs.ready || !prefs.value.enabled
        || typeof quest?.id !== "string" || !quest.config || quest.preview === true) return { className: nativeClass };
    const status = questStatus(quest, Date.now());
    const ignored = status !== "expired" && status !== "claimed" && isIgnoredQuestStateReady() && ignoredQuestIds(session.accountId).has(quest.id);
    const state = quest.userStatus?.claimedAt ? "claimed" : homeQuestState(status, ignored);
    const className = nativeClass + " quest-ui-home-tile quest-ui-home-tile-" + state;
    const identity = {
        "data-questui-home-quest-id": quest.id,
        "data-questui-home-real-state": quest.userStatus?.claimedAt ? "claimed" : status,
        "data-questui-home-campaign-action": homeCampaignActionLabel(quest.config.ctaConfig?.buttonLabel)
    };
    if (state === "claimed") return { className, ...identity, "data-questui-home-card-state": state };
    return { className, ...identity, "data-questui-home-card-state": state, "data-questui-home-task": homeTileTaskLabel(questConfiguredTaskTypes(quest)), "data-questui-home-orion-id": state === "in-progress" ? quest.id : undefined };
}
