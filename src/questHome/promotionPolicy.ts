import type { HomePreferences } from "./logic";

// Visibility is presentation-only. Invalid or disabled integration restores
// Discord's own behavior, never suppresses a native feature.
export const HOME_PROMOTION_BITS = {
    friendsListPromo: 1,
    membersListPromo: 2,
    accountPanelPromo: 4,
    accountPanelProgress: 8,
    profileQuestBadges: 16
} as const;
export type HomePromotionSurface = keyof typeof HOME_PROMOTION_BITS;
export function homeHiddenPromotionMask(value: HomePreferences | null): number {
    if (!value?.enabled) return 0;
    let mask = 0;
    for (const key of Object.keys(HOME_PROMOTION_BITS) as HomePromotionSurface[]) {
        if (value[key] === false) mask |= HOME_PROMOTION_BITS[key];
    }
    return mask;
}
function record(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === "object" && !Array.isArray(value);
}

export function homePromotionProps<T>(props: T, surface: "friendsListPromo" | "membersListPromo", hidden: boolean): T {
    if (!hidden || !record(props)) return props;
    const key = surface === "membersListPromo" ? "hasQuest" : "quest";
    if (!Object.hasOwn(props, key) || !props[key]) return props;
    return { ...props, [key]: surface === "membersListPromo" ? false : null };
}

/** Never hide another creative type or a Quest whose shape is not recognized. */
export function homePanelSurface(creative: unknown, questType: unknown): "accountPanelPromo" | "accountPanelProgress" | null {
    if (!record(creative) || questType == null || creative.type !== questType || !record(creative.quest)) return null;
    const quest = creative.quest;
    if (typeof quest.id !== "string" || !quest.id) return null;
    const status = quest.userStatus;
    if (status == null) return "accountPanelPromo";
    if (!record(status)) return null;
    if (status.claimedAt) return null;
    if (status.enrolledAt || status.completedAt) return "accountPanelProgress";
    return "accountPanelPromo";
}

export function homeProfileBadges<T>(badges: T, hidden: boolean): T {
    if (!hidden || !Array.isArray(badges)) return badges;
    const kept = badges.filter(badge => !record(badge) || (badge.id !== "quest_completed" && badge.id !== "orb_profile_badge"));
    return (kept.length === badges.length ? badges : kept) as T;
}
