import type { NormalizedQuest } from "../../quests/model";
import { safeQuestArtworkUrl } from "../../quests/presentationLogic";

type ReactApi = typeof import("react");
export function react(): ReactApi {
    return (globalThis as typeof globalThis & { BdApi: { React: ReactApi; }; }).BdApi.React;
}
let context: import("react").Context<string> | undefined;
export function themeContext() {
    return context ??= react().createContext("default");
}
export function useDashboardThemeId() { return react().useContext(themeContext()); }
export function useCardTheme() { return document.documentElement.classList.contains("theme-light") ? "light" : "dark"; }
export { useDiscordQuestCompletion } from "../../dashboard/completion";
export function resolveQuestArtwork(q: NormalizedQuest) {
    if (typeof q.imageUrl !== "string") return null;
    return safeQuestArtworkUrl(q.imageUrl) ?? (/^[\w.-]+$/.test(q.imageUrl)
        ? safeQuestArtworkUrl("https://cdn.discordapp.com/quests/" + q.id + "/" + q.imageUrl) : null);
}
export { QuestQuickOpenTitle } from "../../quests/QuickOpenTitle";
export { QuestOrbIcon } from "../../orbs/QuestOrbIcon";
export { QuestCardActions } from "../../quests/actions/QuestCardActions";
