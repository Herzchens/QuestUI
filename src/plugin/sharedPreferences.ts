export const sharedPreferences = {
    orionIntegration: {
        default: true,
        displayName: "Dashboard • Orion Integration",
        description: "Show smart Start/Pause/Resume and Stop controls plus per-Quest controls from OrionQuests' live engine/task state. Requires Dashboard Mode and a compatible enabled OrionQuests plugin.",
    },
    detailedStatusScope: {
        displayName: "Detailed Status • Count Scope",
        description: "Use Dashboard filters or a separate Detailed Status filter set.",
    },
    detailedShowAvailable: {
        default: true,
        displayName: "Detailed Status • Filter • Available",
        description: "Count available quests.",
    },
    detailedShowInProgress: {
        default: true,
        displayName: "Detailed Status • Filter • In Progress",
        description: "Count in-progress quests.",
    },
    detailedShowClaimable: {
        default: true,
        displayName: "Detailed Status • Filter • Ready to Claim",
        description: "Count quests ready to claim.",
    },
    detailedRewardFilter: {
        displayName: "Detailed Status • Filter • Reward",
        description: "Choose which rewards can affect Detailed Status.",
    },
    detailedIncludeUnknownRewards: {
        default: true,
        displayName: "Detailed Status • Filter • Include Unknown Rewards",
        description: "Count unknown reward formats while a reward filter is active.",
    },
    detailedShowPlay: {
        default: true,
        displayName: "Detailed Status • Filter • Play",
        description: "Allow play-game quests to affect Detailed Status.",
    },
    detailedShowStream: {
        default: true,
        displayName: "Detailed Status • Filter • Stream",
        description: "Allow stream quests to affect Detailed Status.",
    },
    detailedShowVideo: {
        default: true,
        displayName: "Detailed Status • Filter • Video",
        description: "Allow video quests to affect Detailed Status.",
    },
    detailedShowActivity: {
        default: true,
        displayName: "Detailed Status • Filter • Activity",
        description: "Allow Activity quests to affect Detailed Status.",
    },
    detailedShowOther: {
        default: true,
        displayName: "Detailed Status • Filter • Other / Unknown",
        description: "Allow unknown Quest task types to affect Detailed Status.",
    },
    showQuestsButtonBadges: {
        default: false,
        displayName: "Quest Home Counters",
        description: "Show colored numeric counters on Discord's official Quest Home links. This works independently of QuestUI's shortcut buttons.",
    },
    autoReloadQuestList: {
        default: true,
        displayName: "Quest List • Auto Reload",
        description: "Refresh Discord's Quest list in the background so new Quests can be discovered and notified without opening the Dashboard.",
    },
    autoReloadQuestListStep: {
        displayName: "Quest List • Auto Reload Frequency",
        description: "How often QuestUI asks Discord to refresh the Quest list in the background.",
    },
    notifyQuestCompletion: {
        default: true,
        displayName: "Notifications • Ready to Claim",
        description: "Notify once when an observed enrolled Quest becomes Ready to Claim. Initial startup state never generates a completion notification.",
    },
    notifyNewQuestAvailable: {
        default: true,
        displayName: "Notifications • New Quest Available",
        description: "Notify once when QuestUI observes a previously unseen Quest appear as Available. Startup/account hydration and Ignore/Unignore never generate this notification.",
    },
    notifyRuntimeProblems: {
        default: true,
        displayName: "Notifications • Problems",
        description: "Notify about actionable QuestUI/Orion errors and terminal warnings. Normal retries, fallbacks, and progress events are ignored.",
    },
    detailedStatus: {
        default: false,
        displayName: "Detailed Status • Enabled",
        description: "Replace the QuestUI shortcut attention dot with a numeric badge. Requires the Top Bar Button or Settings Bar Button.",
    },
    dashboardMode: {
        default: true,
        displayName: "Dashboard • Mode",
        description: "Open the live mini dashboard when clicking a QuestUI shortcut. Requires the Top Bar Button or Settings Bar Button.",
    },
    updateCheckStep: {
        displayName: "Updates • Check frequency",
        description: "How often QuestUI checks GitHub releases. 0 = manual only.",
    },
    showQuestsButtonTopBar: {
        displayName: "Top Bar Button",
        description: "Show the Quests shortcut in Discord's top bar.",
        default: true,
    },
    showQuestsButtonSettingsBar: {
        displayName: "Settings Bar Button",
        description: "Show the Quests shortcut beside mute, deafen and settings.",
        default: false,
    },
    updateIncludePrereleases: {
        displayName: "Updates • QuestUI pre-releases",
        description: "Include newer QuestUI beta, release-candidate, and other pre-release versions.",
        default: false,
    },
} as const;
