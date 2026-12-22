import { sharedPreferences } from "./sharedPreferences";
import { dashboardFilterDefaults } from "../dashboard/filterPreferences";
import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

import { isOrionCommandReady, isOrionInstalled } from "../orion/integration";
import { notifyOrionIgnoreIntegrationChanged } from "../orion/ignoreRuntime";
import { notifyQuestAutoReloadSettingsChanged } from "../quests/reload/auto";
import {
    DASHBOARD_REWARD_PRESET_OPTIONS,
    REWARD_FILTER_OPTIONS
} from "../quests/rewardFilters";
import { DASHBOARD_SORT_OPTIONS } from "../dashboard/sort";
import { DEFAULT_DASHBOARD_THEME_ID } from "../themes/registry";
import {
    DEFAULT_QUEST_AUTO_RELOAD_STEP,
    QUEST_AUTO_RELOAD_STEP_MARKERS,
    questAutoReloadMarkerLabel
} from "../quests/reload/autoLogic";
import { DEFAULT_UPDATE_CHECK_STEP, UPDATE_CHECK_STEP_MARKERS, updateCheckMarkerLabel } from "../updates/logic";
import { UpdateSettingsControl } from "../updates/UpdateCenter";
import { QuestHomeIntegrationSetting } from "../questHome/preferences";
import { notifyUpdateSettingsChanged } from "../updates/runtime";

function noShortcutButtons(this: any): boolean {
    return !this.store.showQuestsButtonTopBar && !this.store.showQuestsButtonSettingsBar;
}

function orionIntegrationDisabled(this: any): boolean {
    return !this.store.dashboardMode || !isOrionCommandReady();
}

export default definePluginSettings({
    showQuestsButtonTopBar: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.showQuestsButtonTopBar,
        restartNeeded: true
    },
    showQuestsButtonSettingsBar: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.showQuestsButtonSettingsBar,
        restartNeeded: true
    },
    showQuestsButtonBadges: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.showQuestsButtonBadges,
        restartNeeded: true
    },

    questHomeIntegration: {
        type: OptionType.COMPONENT,
        component: QuestHomeIntegrationSetting
    },
    questHomePreferences: {
        type: OptionType.STRING,
        description: "Account-specific Quest Home layout preferences.",
        default: "{}"
    },
    dashboardMode: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.dashboardMode
    },
    orionIntegration: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.orionIntegration,
        onChange: notifyOrionIgnoreIntegrationChanged
    },
    autoReloadQuestList: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.autoReloadQuestList,
        onChange: notifyQuestAutoReloadSettingsChanged
    },
    autoReloadQuestListStep: {
        type: OptionType.SLIDER,
        ...sharedPreferences.autoReloadQuestListStep,
        markers: [...QUEST_AUTO_RELOAD_STEP_MARKERS],
        default: DEFAULT_QUEST_AUTO_RELOAD_STEP,
        stickToMarkers: true,
        componentProps: {
            onValueRender: questAutoReloadMarkerLabel,
            onMarkerRender: questAutoReloadMarkerLabel
        },
        onChange: notifyQuestAutoReloadSettingsChanged
    },
    notifyQuestCompletion: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.notifyQuestCompletion
    },
    notifyNewQuestAvailable: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.notifyNewQuestAvailable
    },
    notifyRuntimeProblems: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.notifyRuntimeProblems
    },

    updateCheckStep: {
        type: OptionType.SLIDER,
        ...sharedPreferences.updateCheckStep,
        markers: [...UPDATE_CHECK_STEP_MARKERS],
        default: DEFAULT_UPDATE_CHECK_STEP,
        stickToMarkers: true,
        componentProps: {
            onValueRender: updateCheckMarkerLabel,
            onMarkerRender: updateCheckMarkerLabel
        },
        onChange: notifyUpdateSettingsChanged
    },
    updateIncludePrereleases: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.updateIncludePrereleases,
        onChange: notifyUpdateSettingsChanged
    },
    updateIncludeOrionPrereleases: {
        type: OptionType.BOOLEAN,
        displayName: "Updates • OrionQuests pre-releases",
        description: "Include newer OrionQuests beta, release-candidate, and other pre-release versions independently from QuestUI.",
        default: false,
        onChange: notifyUpdateSettingsChanged
    },
    updateCheckOrion: {
        type: OptionType.BOOLEAN,
        displayName: "Updates • Check OrionQuests",
        description: "Check the separate OrionQuests repository for newer releases. This preference stays saved when OrionQuests is not installed.",
        default: true,
        onChange: notifyUpdateSettingsChanged
    },
    updateStatus: {
        type: OptionType.COMPONENT,
        component: UpdateSettingsControl
    },

    // Dashboard filter values live in settings so they persist, but they are configured
    // from the Dashboard's dedicated filter popout instead of flooding this settings page.
    dashboardTheme: {
        type: OptionType.STRING,
        displayName: "Dashboard • Theme",
        description: "Choose the Dashboard theme from its palette menu.",
        default: DEFAULT_DASHBOARD_THEME_ID
    },
    dashboardGraphicsPreference: {
        type: OptionType.STRING,
        displayName: "Dashboard • Graphics Quality",
        description: "Choose graphics quality and reduced motion from the Dashboard graphics selector.",
        default: "3"
    },
    accountAppearancePreferences: {
        type: OptionType.STRING,
        description: "Account-specific appearance preferences.",
        default: "{}"
    },
    dashboardSortMode: {
        type: OptionType.SELECT,
        displayName: "Dashboard • Sort",
        description: "Choose how Quest cards are ordered.",
        options: DASHBOARD_SORT_OPTIONS
    },
    dashboardShowAvailable: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • Available",
        description: "Show available quests.",
        default: dashboardFilterDefaults.dashboardShowAvailable
    },
    dashboardShowInProgress: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • In Progress",
        description: "Show in-progress quests.",
        default: dashboardFilterDefaults.dashboardShowInProgress
    },
    dashboardShowClaimable: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • Ready to Claim",
        description: "Show quests ready to claim.",
        default: dashboardFilterDefaults.dashboardShowClaimable
    },
    dashboardShowClaimed: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • Claimed",
        description: "Show claimed quests.",
        default: dashboardFilterDefaults.dashboardShowClaimed
    },
    dashboardShowExpired: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • Expired",
        description: "Show expired quests.",
        default: dashboardFilterDefaults.dashboardShowExpired
    },
    dashboardShowIgnored: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • Ignored",
        description: "Show Quests ignored locally by QuestUI.",
        default: dashboardFilterDefaults.dashboardShowIgnored
    },
    dashboardExpiredAgeDays: {
        type: OptionType.NUMBER,
        displayName: "Dashboard • Expired Age",
        description: "Only show expired quests from the last N days. Zero means all history.",
        default: dashboardFilterDefaults.dashboardExpiredAgeDays
    },
    dashboardFiltersV16Initialized: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • v1.6 filter defaults initialized",
        description: "Internal migration marker for the v1.6 Dashboard filter baseline.",
        default: dashboardFilterDefaults.dashboardFiltersV16Initialized
    },
    dashboardRewardPreset: {
        type: OptionType.SELECT,
        displayName: "Dashboard • Reward Preset",
        description: "Internal Dashboard reward preset.",
        options: DASHBOARD_REWARD_PRESET_OPTIONS
    },
    dashboardRewardCustomKinds: {
        type: OptionType.STRING,
        displayName: "Dashboard • Custom Reward Types",
        description: "Internal persisted custom reward-type selection.",
        default: dashboardFilterDefaults.dashboardRewardCustomKinds
    },
    dashboardRewardFilterV2Initialized: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • v1.6 reward filter initialized",
        description: "Internal migration marker for the v1.6 two-level reward filter.",
        default: dashboardFilterDefaults.dashboardRewardFilterV2Initialized
    },
    dashboardRewardFilter: {
        type: OptionType.SELECT,
        displayName: "Dashboard • Legacy Reward Filter",
        description: "Legacy Dashboard reward filter retained for migration.",
        options: REWARD_FILTER_OPTIONS
    },
    dashboardShowPlay: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • Play",
        description: "Show play-game quests.",
        default: dashboardFilterDefaults.dashboardShowPlay
    },
    dashboardShowStream: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • Stream",
        description: "Show stream quests.",
        default: dashboardFilterDefaults.dashboardShowStream
    },
    dashboardShowVideo: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • Video",
        description: "Show video quests.",
        default: dashboardFilterDefaults.dashboardShowVideo
    },
    dashboardShowActivity: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • Activity",
        description: "Show Activity and achievement quests.",
        default: dashboardFilterDefaults.dashboardShowActivity
    },
    dashboardShowOther: {
        type: OptionType.BOOLEAN,
        displayName: "Dashboard • Other / Unknown",
        description: "Show unknown Quest task types for forward compatibility.",
        default: dashboardFilterDefaults.dashboardShowOther
    },

    detailedStatus: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.detailedStatus
    },
    detailedStatusScope: {
        type: OptionType.SELECT,
        ...sharedPreferences.detailedStatusScope,
        options: [
            { label: "Same as Dashboard filters", value: "dashboard", default: true },
            { label: "Custom filters", value: "custom" }
        ] as const
    },
    detailedShowAvailable: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.detailedShowAvailable
    },
    detailedShowInProgress: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.detailedShowInProgress
    },
    detailedShowClaimable: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.detailedShowClaimable
    },
    detailedRewardFilter: {
        type: OptionType.SELECT,
        ...sharedPreferences.detailedRewardFilter,
        options: REWARD_FILTER_OPTIONS
    },
    detailedIncludeUnknownRewards: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.detailedIncludeUnknownRewards
    },
    detailedShowPlay: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.detailedShowPlay
    },
    detailedShowStream: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.detailedShowStream
    },
    detailedShowVideo: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.detailedShowVideo
    },
    detailedShowActivity: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.detailedShowActivity
    },
    detailedShowOther: {
        type: OptionType.BOOLEAN,
        ...sharedPreferences.detailedShowOther
    }
}, {
    dashboardMode: { disabled: noShortcutButtons },
    orionIntegration: {
        hidden: () => !isOrionInstalled(),
        disabled: orionIntegrationDisabled
    },
    autoReloadQuestListStep: { hidden() { return this.store.autoReloadQuestList === false; } },
    updateCheckOrion: { disabled: () => !isOrionInstalled() },

    dashboardTheme: { hidden: true },
    dashboardGraphicsPreference: { hidden: true },
    accountAppearancePreferences: { hidden: true },
    questHomePreferences: { hidden: true },
    dashboardSortMode: { hidden: true },
    dashboardShowAvailable: { hidden: true },
    dashboardShowInProgress: { hidden: true },
    dashboardShowClaimable: { hidden: true },
    dashboardShowClaimed: { hidden: true },
    dashboardShowExpired: { hidden: true },
    dashboardShowIgnored: { hidden: true },
    dashboardExpiredAgeDays: { hidden: true },
    dashboardFiltersV16Initialized: { hidden: true },
    dashboardRewardPreset: { hidden: true },
    dashboardRewardCustomKinds: { hidden: true },
    dashboardRewardFilterV2Initialized: { hidden: true },
    dashboardRewardFilter: { hidden: true },
    dashboardShowPlay: { hidden: true },
    dashboardShowStream: { hidden: true },
    dashboardShowVideo: { hidden: true },
    dashboardShowActivity: { hidden: true },
    dashboardShowOther: { hidden: true },

    detailedStatus: { disabled: noShortcutButtons },
    detailedStatusScope: { hidden() { return noShortcutButtons.call(this) || !this.store.detailedStatus; } },
    detailedShowAvailable: { hidden() { return noShortcutButtons.call(this) || !this.store.detailedStatus || this.store.detailedStatusScope !== "custom"; } },
    detailedShowInProgress: { hidden() { return noShortcutButtons.call(this) || !this.store.detailedStatus || this.store.detailedStatusScope !== "custom"; } },
    detailedShowClaimable: { hidden() { return noShortcutButtons.call(this) || !this.store.detailedStatus || this.store.detailedStatusScope !== "custom"; } },
    detailedRewardFilter: { hidden() { return noShortcutButtons.call(this) || !this.store.detailedStatus || this.store.detailedStatusScope !== "custom"; } },
    detailedIncludeUnknownRewards: { hidden() {
        return noShortcutButtons.call(this)
            || !this.store.detailedStatus
            || this.store.detailedStatusScope !== "custom"
            || this.store.detailedRewardFilter === "all";
    } },
    detailedShowPlay: { hidden() { return noShortcutButtons.call(this) || !this.store.detailedStatus || this.store.detailedStatusScope !== "custom"; } },
    detailedShowStream: { hidden() { return noShortcutButtons.call(this) || !this.store.detailedStatus || this.store.detailedStatusScope !== "custom"; } },
    detailedShowVideo: { hidden() { return noShortcutButtons.call(this) || !this.store.detailedStatus || this.store.detailedStatusScope !== "custom"; } },
    detailedShowActivity: { hidden() { return noShortcutButtons.call(this) || !this.store.detailedStatus || this.store.detailedStatusScope !== "custom"; } },
    detailedShowOther: { hidden() { return noShortcutButtons.call(this) || !this.store.detailedStatus || this.store.detailedStatusScope !== "custom"; } }
});