import { findByCodeLazy } from "@webpack";
import { UserStore, useStateFromStores } from "@webpack/common";

import { resolveQuestOrbMultiplier, type QuestOrbMultiplierState } from "./eligibility";
export type { QuestOrbMultiplierState, QuestOrbMultiplierEligibility, QuestOrbMultiplierSource } from "./eligibility";

const getDiscordQuestOrbMultiplierEligibility = findByCodeLazy(
    "canUseMoreQuestOrbs",
    "XBOX_GAME_PASS",
    "isFractionalPremiumWithNoStandardSub"
) as ((user: any) => unknown) | undefined;

export function questOrbMultiplierStateForUser(user: any): QuestOrbMultiplierState {
    return resolveQuestOrbMultiplier(user, getDiscordQuestOrbMultiplierEligibility);
}

export function useQuestOrbMultiplierState(): QuestOrbMultiplierState {
    return useStateFromStores([UserStore], () =>
        questOrbMultiplierStateForUser(UserStore?.getCurrentUser?.())
    );
}
