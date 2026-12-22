import settings from "../plugin/settings";
import type { NormalizedQuest } from "../quests/data";
import { normalizeDashboardRewardPreset } from "../quests/rewardFilters";
import { dashboardFilterMigration } from "./filterPreferences";

export const DASHBOARD_SETTING_KEYS = [
    "dashboardShowAvailable",
    "dashboardShowInProgress",
    "dashboardShowClaimable",
    "dashboardShowClaimed",
    "dashboardShowExpired",
    "dashboardShowIgnored",
    "dashboardExpiredAgeDays",
    "dashboardRewardPreset",
    "dashboardRewardCustomKinds",
    "dashboardShowPlay",
    "dashboardShowStream",
    "dashboardShowVideo",
    "dashboardShowActivity",
    "dashboardShowOther",
    "dashboardSortMode"
] as const;

export function dashboardFilterCount(store: any): number {
    let count = 0;
    if (store.dashboardShowAvailable === false) count++;
    if (store.dashboardShowInProgress === false) count++;
    if (store.dashboardShowClaimable === false) count++;
    if (store.dashboardShowClaimed !== true) count++;
    if (store.dashboardShowExpired !== true) count++;
    if (store.dashboardShowIgnored === true) count++;
    if (normalizeDashboardRewardPreset(store.dashboardRewardPreset) !== "all") count++;
    if (store.dashboardShowExpired === true && Math.floor(Number(store.dashboardExpiredAgeDays ?? 0)) !== 0) count++;
    if (store.dashboardShowPlay === false) count++;
    if (store.dashboardShowStream === false) count++;
    if (store.dashboardShowVideo === false) count++;
    if (store.dashboardShowActivity === false) count++;
    if (store.dashboardShowOther === false) count++;
    return count;
}

export function ensureDashboardV16FilterDefaults(): void {
    Object.assign(settings.store, dashboardFilterMigration(settings.store));
}

export function clearDashboardFilters(): void {
    settings.store.dashboardShowAvailable = true;
    settings.store.dashboardShowInProgress = true;
    settings.store.dashboardShowClaimable = true;
    settings.store.dashboardShowClaimed = true;
    settings.store.dashboardShowExpired = true;
    settings.store.dashboardShowIgnored = true;
    settings.store.dashboardExpiredAgeDays = 0;
    settings.store.dashboardRewardPreset = "all";
    settings.store.dashboardShowPlay = true;
    settings.store.dashboardShowStream = true;
    settings.store.dashboardShowVideo = true;
    settings.store.dashboardShowActivity = true;
    settings.store.dashboardShowOther = true;
}


export function partitionIgnored(quests: NormalizedQuest[], ignoredIds: ReadonlySet<string>): {
    normal: NormalizedQuest[];
    ignored: NormalizedQuest[];
} {
    const normal: NormalizedQuest[] = [];
    const ignored: NormalizedQuest[] = [];
    for (const quest of quests) (ignoredIds.has(quest.id) ? ignored : normal).push(quest);
    return { normal, ignored };
}
