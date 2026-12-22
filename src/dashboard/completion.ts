import { findByCodeLazy } from "@webpack";

interface DiscordQuestCompletion {
    completedRatio: number;
    percentComplete: number;
    completedRatioDisplay: string;
}

export const useDiscordQuestCompletion = findByCodeLazy(
    "completedRatioDisplay",
    "roundingMode:\"floor\"",
    "completedRatio"
) as (quest: any, forcePercent?: boolean) => DiscordQuestCompletion;
