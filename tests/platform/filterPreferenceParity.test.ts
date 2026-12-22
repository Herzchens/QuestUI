import assert from "node:assert/strict";
import { dashboardFilterDefaults, dashboardFilterMigration, restorePreviewDashboardFilters } from "../../src/dashboard/filterPreferences";
import { REWARD_DETAIL_KINDS } from "../../src/quests/rewardFilters";

const fresh = restorePreviewDashboardFilters(undefined);
assert.deepEqual(fresh, dashboardFilterDefaults);
assert.equal(fresh.dashboardShowIgnored, false);
const freshMigrated = { ...fresh, ...dashboardFilterMigration(fresh) };
assert.equal(freshMigrated.dashboardFiltersV16Initialized, true);
assert.equal(freshMigrated.dashboardRewardFilterV2Initialized, true);
assert.deepEqual(dashboardFilterMigration(freshMigrated), {});
const old = { ...dashboardFilterDefaults, dashboardShowClaimed: false, dashboardShowExpired: false,
    dashboardRewardFilter: "non-orbs", detailedRewardFilter: "non-orbs" };
const migrated = { ...old, ...dashboardFilterMigration(old) };
assert.equal(migrated.dashboardShowClaimed, true);
assert.equal(migrated.dashboardShowExpired, true);
assert.equal(migrated.dashboardRewardPreset, "custom");
assert.equal(migrated.dashboardRewardCustomKinds, REWARD_DETAIL_KINDS.filter(k => k !== "orbs").join(","));
assert.equal(migrated.detailedRewardFilter, "all");
const saved = restorePreviewDashboardFilters({ dashboardShowClaimed: false, dashboardShowIgnored: true,
    dashboardRewardPreset: "custom", dashboardRewardCustomKinds: "orbs,profile-frame", dashboardSortMode: "name-desc" });
assert.deepEqual(dashboardFilterMigration(saved), {});
assert.equal(saved.dashboardShowClaimed, false);
assert.equal(saved.dashboardShowIgnored, true);
assert.equal(saved.dashboardRewardCustomKinds, "orbs,profile-frame");
assert.equal(saved.dashboardSortMode, "name-desc");
const bad = restorePreviewDashboardFilters({ dashboardShowIgnored: "true", dashboardExpiredAgeDays: -1, dashboardSortMode: "invalid" });
assert.equal(bad.dashboardShowIgnored, false);
assert.equal(bad.dashboardExpiredAgeDays, 0);
assert.equal(bad.dashboardSortMode, "expiring");
assert.deepEqual(restorePreviewDashboardFilters(JSON.parse(JSON.stringify(saved))), saved);
console.log("Shared dashboard defaults, migration, preview preservation and restart PASS");
