import type { AccountSession } from "../plugin/accountSessionState";
import type { NormalizedQuest, QuestTaskType } from "../quests/model";
import { dashboardRewardKindsForPreset, normalizeDashboardRewardPreset, DEFAULT_DASHBOARD_REWARD_CUSTOM_KINDS, rewardMatchesSelection, type RewardKind } from "../quests/rewardFilters";
import type { DashboardDisplayFilters } from "../dashboard/DashboardToolbar";
import { sortDashboardQuests, type DashboardSortMode } from "../dashboard/sort";

export const HOME_PRESETS = ["native", "minimal", "farming", "custom"] as const;
export type HomePreset = typeof HOME_PRESETS[number];
export const HOME_PRESET_LABELS: Record<HomePreset, string> = {
    native: "Native", minimal: "Minimal", farming: "Farming", custom: "Custom"
};
export interface HomePreferences {
    readonly enabled: boolean;
    readonly preset: HomePreset;
    readonly overall: boolean;
    readonly orion: boolean;
    readonly batch: boolean;
    readonly hero: "theme" | "native" | "hidden";
    readonly density?: "compact" | "comfortable" | "large";
    readonly orbBalance?: boolean;
    readonly sectionHeadings?: boolean;
    readonly featuredSection?: boolean;
    readonly cardTint?: boolean;
    readonly taskBadge?: boolean;
    readonly orionBadge?: boolean;
    readonly hideNitroUpsell?: boolean;
    readonly lessClutter?: boolean;
    readonly friendsListPromo?: boolean;
    readonly membersListPromo?: boolean;
    readonly accountPanelPromo?: boolean;
    readonly accountPanelProgress?: boolean;
    readonly profileQuestBadges?: boolean;
}
export const DEFAULT_HOME_PREFERENCES: HomePreferences = Object.freeze({ enabled: true, preset: "custom", overall: true, orion: true, batch: true, hero: "theme", density: "compact", orbBalance: true, sectionHeadings: true, featuredSection: false, cardTint: true, taskBadge: true, orionBadge: true, hideNitroUpsell: false, lessClutter: false, friendsListPromo: true, membersListPromo: true, accountPanelPromo: true, accountPanelProgress: true, profileQuestBadges: true });
const NATIVE_HOME_PREFERENCES: HomePreferences = Object.freeze({ ...DEFAULT_HOME_PREFERENCES, enabled: false, preset: "native" });

/** Layout presets never start, enroll, claim or change Ignore policy. */
export function chooseHomePreset(current: HomePreferences, preset: HomePreset): HomePreferences {
    if (preset === "native" || preset === "custom") return { ...current, enabled: preset === "custom", preset };
    const farming = preset === "farming";
    // Only preset-owned layout fields reset; card and promotion choices survive.
    return {
        ...DEFAULT_HOME_PREFERENCES,
        density: current.density ?? "compact",
        featuredSection: current.featuredSection ?? false,
        cardTint: current.cardTint ?? true,
        taskBadge: current.taskBadge ?? true,
        orionBadge: current.orionBadge ?? true,
        hideNitroUpsell: current.hideNitroUpsell ?? false,
        lessClutter: current.lessClutter ?? false,
        friendsListPromo: current.friendsListPromo ?? true,
        membersListPromo: current.membersListPromo ?? true,
        accountPanelPromo: current.accountPanelPromo ?? true,
        accountPanelProgress: current.accountPanelProgress ?? true,
        profileQuestBadges: current.profileQuestBadges ?? true,
        enabled: true, preset, overall: farming, orion: farming, batch: farming, hero: "hidden"
    };
}
export function editHomePreference(current: HomePreferences, patch: Partial<Omit<HomePreferences, "preset">>): HomePreferences {
    const next = { ...current, ...patch };
    return { ...next, preset: next.enabled ? "custom" : "native" };
}
function normalizeHomePreference(entry: unknown, migrate = false): HomePreferences {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw Error("Invalid Quest Home preference.");
    const raw = entry as Partial<Omit<HomePreferences, "preset">> & { preset?: HomePreset | "focus"; };
    if (typeof raw.enabled !== "boolean" || typeof raw.overall !== "boolean") throw Error("Invalid Quest Home preference.");
    const preset = migrate && raw.preset === "focus" ? "custom" : migrate && raw.preset === undefined ? (raw.enabled ? "custom" : "native") : raw.preset;
    const orion = migrate && raw.orion === undefined ? true : raw.orion;
    const batch = migrate && raw.batch === undefined ? preset !== "minimal" && raw.preset !== "focus" : raw.batch;
    if (!preset || preset === "focus" || !HOME_PRESETS.includes(preset) || raw.enabled !== (preset !== "native")
        || typeof orion !== "boolean" || typeof batch !== "boolean") throw Error("Invalid Quest Home preference.");
    const hero = migrate && raw.hero === undefined ? (preset === "custom" || preset === "native" ? "theme" : "hidden") : raw.hero;
    if (hero !== "theme" && hero !== "native" && hero !== "hidden") throw Error("Invalid Quest Home hero preference.");
    const density = raw.density === undefined ? "compact" : raw.density;
    const orbBalance = raw.orbBalance === undefined ? true : raw.orbBalance;
    const sectionHeadings = raw.sectionHeadings === undefined ? true : raw.sectionHeadings;
    const featuredSection = raw.featuredSection === undefined ? false : raw.featuredSection;
    if (!["compact", "comfortable", "large"].includes(density) || typeof orbBalance !== "boolean" || typeof sectionHeadings !== "boolean" || typeof featuredSection !== "boolean") throw Error("Invalid Quest Home layout preference.");
    const cardTint = raw.cardTint === undefined ? true : raw.cardTint, taskBadge = raw.taskBadge === undefined ? true : raw.taskBadge, orionBadge = raw.orionBadge === undefined ? true : raw.orionBadge;
    const hideNitroUpsell = raw.hideNitroUpsell === undefined ? false : raw.hideNitroUpsell, lessClutter = raw.lessClutter === undefined ? false : raw.lessClutter;
    if ([cardTint, taskBadge, orionBadge, hideNitroUpsell, lessClutter].some(value => typeof value !== "boolean")) throw Error("Invalid Quest Home card preference.");
    const promotionPrefs = { friendsListPromo: raw.friendsListPromo === undefined ? true : raw.friendsListPromo, membersListPromo: raw.membersListPromo === undefined ? true : raw.membersListPromo, accountPanelPromo: raw.accountPanelPromo === undefined ? true : raw.accountPanelPromo, accountPanelProgress: raw.accountPanelProgress === undefined ? true : raw.accountPanelProgress, profileQuestBadges: raw.profileQuestBadges === undefined ? true : raw.profileQuestBadges };
    if (Object.values(promotionPrefs).some(value => typeof value !== "boolean")) throw Error("Invalid Quest Home promotion preference.");
    const result = { ...promotionPrefs, enabled: raw.enabled, preset, overall: raw.overall, orion, batch, hero, density, orbBalance, sectionHeadings, featuredSection, cardTint, taskBadge, orionBadge, hideNitroUpsell, lessClutter } as HomePreferences;
    if (preset !== "custom" && preset !== "native" && !sameHomePreferences(result, chooseHomePreset(result, preset))) throw Error("Invalid Quest Home preset.");
    return result;
}
const validAccount = (id: unknown): id is string => typeof id === "string" && /^[0-9]{1,32}$/.test(id);

function decode(raw: string): Map<string, HomePreferences> {
    if (typeof raw !== "string" || raw.length > 65536) throw Error("Invalid Quest Home preferences.");
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid Quest Home preferences.");
    const entries = Object.entries(value);
    if (entries.length > 128) throw Error("Quest Home account capacity exceeded.");
    const map = new Map<string, HomePreferences>();
    for (const [id, entry] of entries) {
        if (!validAccount(id) || !entry || typeof entry !== "object" || Array.isArray(entry)) throw Error("Invalid Quest Home account.");
        map.set(id, Object.freeze(normalizeHomePreference(entry, true)));
    }
    return map;
}
// Tile factories, Settings and native promotion hooks read the same map.
// Cache one bounded immutable decode. Writes use a separate mutable Map.
let lastReadRaw: string | undefined;
let lastReadMap: ReadonlyMap<string, HomePreferences> | null = null;
export function readHomePreferences(raw: string, accountId: string | null): { ready: boolean; value: HomePreferences; } {
    if (!validAccount(accountId) || typeof raw !== "string" || raw.length > 65536) return { ready: false, value: NATIVE_HOME_PREFERENCES };
    if (raw !== lastReadRaw) {
        try { lastReadMap = decode(raw); }
        catch { lastReadMap = null; }
        lastReadRaw = raw;
    }
    return lastReadMap ? { ready: true, value: lastReadMap.get(accountId) ?? DEFAULT_HOME_PREFERENCES }
        : { ready: false, value: NATIVE_HOME_PREFERENCES };
}
export function sameHomePreferences(a: HomePreferences, b: HomePreferences): boolean {
    return a.enabled === b.enabled && a.preset === b.preset && a.overall === b.overall
        && a.orion === b.orion && a.batch === b.batch && a.hero === b.hero
        && (a.density ?? "compact") === (b.density ?? "compact") && (a.orbBalance ?? true) === (b.orbBalance ?? true) && (a.sectionHeadings ?? true) === (b.sectionHeadings ?? true) && (a.featuredSection ?? false) === (b.featuredSection ?? false)
        && (a.cardTint ?? true) === (b.cardTint ?? true) && (a.taskBadge ?? true) === (b.taskBadge ?? true) && (a.orionBadge ?? true) === (b.orionBadge ?? true)
        && (a.hideNitroUpsell ?? false) === (b.hideNitroUpsell ?? false) && (a.lessClutter ?? false) === (b.lessClutter ?? false)
        && (a.friendsListPromo ?? true) === (b.friendsListPromo ?? true)
        && (a.membersListPromo ?? true) === (b.membersListPromo ?? true)
        && (a.accountPanelPromo ?? true) === (b.accountPanelPromo ?? true)
        && (a.accountPanelProgress ?? true) === (b.accountPanelProgress ?? true)
        && (a.profileQuestBadges ?? true) === (b.profileQuestBadges ?? true);
}
export function applyHomePreferences(ports: {
    capture(): AccountSession | null;
    read(): string;
    write(value: string): void;
}, session: AccountSession | null, expected: HomePreferences, next: HomePreferences): void {
    if (!session || !validAccount(session.accountId) || ports.capture() !== session) throw Error("Discord account changed.");
    const map = decode(ports.read());
    if (!sameHomePreferences(map.get(session.accountId) ?? DEFAULT_HOME_PREFERENCES, expected)) throw Error("Quest Home settings changed. Reopen Settings.");
    const validated = normalizeHomePreference(next);
    if (ports.capture() !== session) throw Error("Discord account changed.");
    if (sameHomePreferences(expected, next)) return;
    if (!map.has(session.accountId) && map.size >= 128) throw Error("Quest Home account capacity exceeded.");
    map.set(session.accountId, validated);
    ports.write(JSON.stringify(Object.fromEntries(map)));
}
export type HomeProgressQuest = Pick<NormalizedQuest, "id" | "status" | "expiresAt"> & Partial<Pick<NormalizedQuest, "rawQuest">>;
export function questHomeProgress(quests: readonly HomeProgressQuest[], ignored: ReadonlySet<string>, now = Date.now()) {
    const counts = { available: 0, inProgress: 0, claimable: 0, claimed: 0, ignored: 0 };
    const seen = new Set<string>();
    for (const q of quests) {
        if (!q.id || seen.has(q.id) || q.rawQuest?.preview === true) continue;
        seen.add(q.id);
        if (q.status === "expired" || (q.expiresAt !== null && (!Number.isFinite(q.expiresAt) || q.expiresAt <= now))) continue;
        // A claimed historical Quest without a known current expiry is not a current Quest.
        if (q.status === "claimed" && q.expiresAt === null) continue;
        if (ignored.has(q.id)) { counts.ignored++; continue; }
        if (q.status === "in-progress") counts.inProgress++;
        else if (q.status === "available" || q.status === "claimable" || q.status === "claimed") counts[q.status]++;
    }
    const total = counts.available + counts.inProgress + counts.claimable + counts.claimed;
    const completed = counts.claimable + counts.claimed;
    return { ...counts, total, completed, percent: total ? Math.round(completed / total * 100) : null };
}

/** Only native section/search IDs are accepted. Unknown or loading shapes fail closed. */
export function homeScopeIds(value: unknown, sections = false): ReadonlySet<string> | null {
    if (sections && (!value || typeof value !== "object" || (value as any).isFetchingCurrentQuests !== false)) return null;
    const groups: unknown[] = sections ? (value as any).sections : [value];
    if (!Array.isArray(groups) || groups.length > 256) return null;
    const ids = new Set<string>();
    let scanned = 0;
    for (const group of groups) {
        const entries = sections && group && typeof group === "object" ? (group as any).questIds : group;
        if (!Array.isArray(entries) && !(entries instanceof Set)) return null;
        for (const id of entries) {
            if (++scanned > 10000 || typeof id !== "string" || !/^[0-9]{1,32}$/.test(id)) return null;
            ids.add(id);
        }
    }
    return ids;
}
/** Read only the native, explicitly identified featured section. A hidden
 * section is merged into the catalogue, never removed from eligibility. */
export function homeFeaturedIds(value: unknown): ReadonlySet<string> | null {
    if (!homeScopeIds(value, true)) return null;
    const source = value as { questUIFeaturedSectionId?: unknown; sections: { identifier?: unknown; questIds: string[] | Set<string>; }[]; };
    const key = source.questUIFeaturedSectionId;
    if (!(typeof key === "string" && key.length > 0 && key.length <= 128) && !(typeof key === "number" && Number.isSafeInteger(key))) return null;
    const result = new Set<string>();
    for (const section of source.sections) if (section.identifier === key) for (const id of section.questIds) result.add(id);
    return result;
}
export function partitionHomeCatalogue(ids: readonly string[], featuredIds: ReadonlySet<string> | null) {
    const featured: string[] = [], regular: string[] = [];
    for (const id of new Set(ids)) (featuredIds?.has(id) ? featured : regular).push(id);
    return { featured, regular };
}
type HomeCatalogueGroup = { key: "featured" | "catalogue"; heading: string; ids: string[]; };

/** Featured is an explicit presentation grouping, not an eligibility filter.
 * Preserve the selected sort within each group; do not invent a third section. */
export function homeCatalogueGroups(ids: readonly string[], filter: HomeStatusFilter, featuredIds: ReadonlySet<string> | null): HomeCatalogueGroup[] {
    const { featured, regular } = partitionHomeCatalogue(ids, filter === "all" ? featuredIds : null);
    const groups: HomeCatalogueGroup[] = [];
    if (featured.length) groups.push({ key: "featured", heading: "Featured Quests", ids: featured });
    if (regular.length) groups.push({ key: "catalogue", heading: featured.length ? "Other Quests" : HOME_STATUS_LABELS[filter] + " Quests", ids: regular });
    return groups;
}

/** Native current sections omit historical campaigns. All includes historical
 * entries still present in QuestStore.quests, without widening action scope or
 * merging the separately fetched native Claimed history. Search remains scoped. */
export function homeCatalogueDisplayIds(quests: readonly NormalizedQuest[], filter: HomeStatusFilter, nativeIds: ReadonlySet<string> | null, searchActive: boolean, ignored: ReadonlySet<string>): string[] {
    if (searchActive || !nativeIds || filter !== "all") return homeCategoryQuestIds(quests, nativeIds);
    return homeCategoryQuestIds(quests.filter(quest => {
        const state = homeCatalogueState(quest, ignored);
        return nativeIds.has(quest.id) || state === "claimed" || state === "expired";
    }), null);
}

export function homeBatchQuests(quests: readonly NormalizedQuest[], scope: ReadonlySet<string> | null): NormalizedQuest[] {
    if (!scope) return [];
    return quests.filter(q => scope.has(q.id) && q.rawQuest?.preview !== true && (q.status === "available" || q.status === "claimable"));
}

export const HOME_STATUS_FILTERS = ["all", "available", "in-progress", "claimable", "claimed", "expired", "ignored"] as const;
export type HomeStatusFilter = typeof HOME_STATUS_FILTERS[number];
export const HOME_STATUS_LABELS: Record<HomeStatusFilter, string> = {
    all: "All", available: "Available", "in-progress": "Started", claimable: "Claimable",
    claimed: "Claimed", expired: "Expired", ignored: "Ignored"
};
export function homeQuestState(status: NormalizedQuest["status"], ignored: boolean): Exclude<HomeStatusFilter, "all"> {
    return ignored && status !== "expired" && status !== "claimed" ? "ignored" : status;
}
export function homeCatalogueState(quest: Pick<NormalizedQuest, "id" | "status"> & { rawQuest?: NormalizedQuest["rawQuest"]; }, ignored: ReadonlySet<string>): Exclude<HomeStatusFilter, "all"> {
    // Discord's Claimed history includes already expired campaigns. A real
    // claimedAt takes precedence here only; never alter action eligibility.
    if (quest.rawQuest?.userStatus?.claimedAt) return "claimed";
    return homeQuestState(quest.status, ignored.has(quest.id));
}
export function homeStatusMatches(quest: Pick<NormalizedQuest, "id" | "status"> & { rawQuest?: NormalizedQuest["rawQuest"]; }, filter: HomeStatusFilter, ignored: ReadonlySet<string>): boolean {
    const state = homeCatalogueState(quest, ignored);
    return filter === "all" ? state !== "ignored" : state === filter;
}

export type HomeStatusCounts = Readonly<Record<HomeStatusFilter, number>>;

/** Account-wide catalogue totals, independent of the selected tab and search. */
export function homeStatusCounts(quests: readonly Pick<NormalizedQuest, "id" | "status" | "rawQuest">[], ignored: ReadonlySet<string>): HomeStatusCounts {
    const counts: Record<HomeStatusFilter, number> = { all: 0, available: 0, "in-progress": 0, claimable: 0, claimed: 0, expired: 0, ignored: 0 };
    const seen = new Set<string>();
    for (const quest of quests) {
        if (!quest.id || seen.has(quest.id) || quest.rawQuest?.preview === true) continue;
        seen.add(quest.id);
        const state = homeCatalogueState(quest, ignored);
        counts[state]++;
        if (state !== "ignored") counts.all++;
    }
    return counts;
}
/** Native Claimed is a separate history, not part of the actionable catalogue. */
export function homeNativeClaimedCount(history: unknown, fetching: unknown): number | undefined {
    if (!Array.isArray(history) || typeof fetching !== "boolean") return undefined;
    if (fetching && history.length === 0) return undefined;
    return history.length;
}
export function homeStatusLabel(status: HomeStatusFilter, counts?: Partial<HomeStatusCounts>): string {
    const count = counts?.[status];
    return count == null ? HOME_STATUS_LABELS[status] : HOME_STATUS_LABELS[status] + " (" + count + ")";
}

export type HomeCatalogueFilters = {
    sort: "suggested" | DashboardSortMode;
    task: "all" | QuestTaskType;
    reward: "all" | RewardKind;
    display?: DashboardDisplayFilters;
};
export const DEFAULT_HOME_CATALOGUE_FILTERS: HomeCatalogueFilters = { sort: "suggested", task: "all", reward: "all" };
export const DEFAULT_HOME_DISPLAY_FILTERS: DashboardDisplayFilters = {
    dashboardShowAvailable: true,
    dashboardShowClaimable: true,
    dashboardShowInProgress: true,
    dashboardShowClaimed: true,
    dashboardShowExpired: true,
    dashboardShowIgnored: true,
    dashboardShowPlay: true,
    dashboardShowStream: true,
    dashboardShowVideo: true,
    dashboardShowActivity: true,
    dashboardShowOther: true,
    dashboardExpiredAgeDays: 0,
    dashboardRewardPreset: "all",
    dashboardRewardCustomKinds: DEFAULT_DASHBOARD_REWARD_CUSTOM_KINDS
};
export function homeDisplayFilterCount(display: DashboardDisplayFilters): number {
    return Object.keys(DEFAULT_HOME_DISPLAY_FILTERS).filter(key => key.startsWith("dashboardShow") && display[key as keyof DashboardDisplayFilters] === false).length
        + Number(normalizeDashboardRewardPreset(display.dashboardRewardPreset) !== "all")
        + Number(Number(display.dashboardExpiredAgeDays ?? 0) > 0);
}
export function homeCatalogueSelection(quests: readonly NormalizedQuest[], filters: HomeCatalogueFilters, ignored: ReadonlySet<string> = new Set(), now = Date.now()): NormalizedQuest[] {
    const display = filters.display;
    const rewardPreset = normalizeDashboardRewardPreset(display?.dashboardRewardPreset);
    const rewardKinds = dashboardRewardKindsForPreset(rewardPreset, display?.dashboardRewardCustomKinds);
    const flags = {
        available: display?.dashboardShowAvailable !== false,
        "in-progress": display?.dashboardShowInProgress !== false,
        claimable: display?.dashboardShowClaimable !== false,
        claimed: display?.dashboardShowClaimed !== false,
        expired: display?.dashboardShowExpired !== false,
        ignored: display?.dashboardShowIgnored !== false
    };
    const age = Math.floor(Number(display?.dashboardExpiredAgeDays ?? 0));
    const taskFlags: Record<QuestTaskType, boolean> = {
        play: display?.dashboardShowPlay !== false, stream: display?.dashboardShowStream !== false,
        video: display?.dashboardShowVideo !== false, activity: display?.dashboardShowActivity !== false,
        other: display?.dashboardShowOther !== false
    };
    const filtered = quests.filter(quest => {
        if (quest.rawQuest?.preview === true) return false;
        const tasks = quest.tasks?.length ? quest.tasks.map(task => task.type) : ["other" as const];
        if (!display) return (filters.task === "all" || tasks.includes(filters.task))
            && (filters.reward === "all" || !!quest.reward && rewardMatchesSelection(quest.reward, [filters.reward]));
        const state = homeCatalogueState(quest, ignored);
        if (!flags[state]) return false;
        if (state === "expired" && age > 0 && quest.expiresAt != null && now - quest.expiresAt > age * 86_400_000) return false;
        if (rewardPreset !== "all" && (!quest.reward || !rewardMatchesSelection(quest.reward, rewardKinds))) return false;
        return tasks.some(type => taskFlags[type]);
    });
    if (filters.sort !== "suggested") return sortDashboardQuests(filtered, filters.sort);
    // Suggested is Expiring Soon with genuinely available (non-ignored) Quests
    // pinned first. Keep the Dashboard's existing expiry/history ordering otherwise.
    return sortDashboardQuests(filtered, "expiring").sort((a, b) =>
        Number(homeCatalogueState(b, ignored) === "available") - Number(homeCatalogueState(a, ignored) === "available"));
}

/** Use only validated, deduplicated Quest IDs from the selected native scope. */
export function homeCategoryQuestIds(quests: readonly Pick<NormalizedQuest, "id" | "rawQuest">[], scope: ReadonlySet<string> | null): string[] {
    const ids = new Set<string>();
    for (const quest of quests) {
        if (ids.size >= 10000) break;
        if (/^[0-9]{1,32}$/.test(quest.id) && quest.rawQuest?.preview !== true && (!scope || scope.has(quest.id))) ids.add(quest.id);
    }
    return [...ids];
}

const HOME_TILE_TASK_LABELS: Record<QuestTaskType, string> = {
    play: "Playing", stream: "Streaming", video: "Watching", activity: "Activity", other: "Quest"
};
export function homeTileTaskLabel(types: readonly QuestTaskType[]): string {
    const distinct = [...new Set(types)];
    return distinct.length > 1 ? "Multiple tasks" : HOME_TILE_TASK_LABELS[distinct[0] ?? "other"];
}

