import { DEFAULT_DASHBOARD_REWARD_CUSTOM_KINDS, legacyDashboardRewardSelection, normalizeDashboardRewardPreset, serializeDashboardRewardKinds } from "../quests/rewardFilters";
import { normalizeDashboardSortMode } from "./sort";

export const dashboardFilterDefaults = {
    dashboardShowAvailable: true,
    dashboardShowInProgress: true,
    dashboardShowClaimable: true,
    dashboardShowClaimed: true,
    dashboardShowExpired: true,
    dashboardShowIgnored: false,
    dashboardExpiredAgeDays: 0,
    dashboardFiltersV16Initialized: false,
    dashboardRewardPreset: "all" as string,
    dashboardRewardCustomKinds: DEFAULT_DASHBOARD_REWARD_CUSTOM_KINDS,
    dashboardRewardFilterV2Initialized: false,
    dashboardRewardFilter: "all",
    dashboardShowPlay: true,
    dashboardShowStream: true,
    dashboardShowVideo: true,
    dashboardShowActivity: true,
    dashboardShowOther: true,
    dashboardSortMode: "expiring"
};
type FilterPreferences = typeof dashboardFilterDefaults;
type MigrationInput = Partial<FilterPreferences> & { detailedRewardFilter?: string; };
const baseline = [
    "dashboardShowAvailable", "dashboardShowInProgress", "dashboardShowClaimable", "dashboardShowClaimed",
    "dashboardShowExpired", "dashboardExpiredAgeDays", "dashboardShowPlay", "dashboardShowStream",
    "dashboardShowVideo", "dashboardShowActivity", "dashboardShowOther"
] as const;

/** Preserve the existing Vencord migration order and set markers only after the corresponding values. */
export function dashboardFilterMigration(store: MigrationInput): MigrationInput {
    const patch: MigrationInput = {};
    if (store.detailedRewardFilter === "non-orbs") patch.detailedRewardFilter = "all";
    if (store.dashboardRewardFilterV2Initialized !== true) {
        const migrated = legacyDashboardRewardSelection(store.dashboardRewardFilter);
        patch.dashboardRewardPreset = migrated.preset;
        patch.dashboardRewardCustomKinds = serializeDashboardRewardKinds(migrated.customKinds);
        patch.dashboardRewardFilterV2Initialized = true;
    }
    if (store.dashboardFiltersV16Initialized !== true) {
        for (const key of baseline) Object.assign(patch, { [key]: dashboardFilterDefaults[key] });
        patch.dashboardFiltersV16Initialized = true;
    }
    return patch;
}

/** Preview builds already used v1.6 filters but never stored migration markers.
 * Carry forward only actually saved, well-typed settings; fresh installs use canonical defaults. */
export function restorePreviewDashboardFilters(saved: unknown): FilterPreferences {
    const source = saved && typeof saved === "object" && !Array.isArray(saved) ? saved as Record<string, unknown> : {};
    const state = { ...dashboardFilterDefaults };
    for (const key of Object.keys(dashboardFilterDefaults) as (keyof FilterPreferences)[]) {
        if (Object.hasOwn(source, key) && typeof source[key] === typeof state[key])
            Object.assign(state, { [key]: source[key] });
    }
    if (!Number.isFinite(state.dashboardExpiredAgeDays) || state.dashboardExpiredAgeDays < 0) state.dashboardExpiredAgeDays = 0;
    state.dashboardSortMode = normalizeDashboardSortMode(state.dashboardSortMode);
    // Old BetterDiscord releases used the modern filter model without flags. Explicit
    // persisted selections must survive migration; do not treat an absent record as migrated.
    if (!Object.hasOwn(source, "dashboardFiltersV16Initialized") && baseline.some(key => Object.hasOwn(source, key) && typeof source[key] === typeof state[key]))
        state.dashboardFiltersV16Initialized = true;
    if (!Object.hasOwn(source, "dashboardRewardFilterV2Initialized") && typeof source.dashboardRewardPreset === "string" &&
        normalizeDashboardRewardPreset(source.dashboardRewardPreset) === source.dashboardRewardPreset)
        state.dashboardRewardFilterV2Initialized = true;
    state.dashboardRewardPreset = normalizeDashboardRewardPreset(state.dashboardRewardPreset);
    return state;
}
