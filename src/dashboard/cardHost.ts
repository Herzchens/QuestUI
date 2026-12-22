import { ThemeStore, useStateFromStores } from "@webpack/common";
export { resolveQuestArtwork } from "../quests/presentation";
export { QuestQuickOpenTitle } from "../quests/QuickOpenTitle";
export { QuestOrbIcon } from "../orbs/QuestOrbIcon";
export { QuestCardActions } from "../quests/actions/QuestCardActions";
export { useDashboardThemeId } from "../themes/runtime";

export { useDiscordQuestCompletion } from "./completion";

export function useCardTheme() {
    return useStateFromStores([ThemeStore], () => ThemeStore.theme === "light" ? "light" : "dark");
}
