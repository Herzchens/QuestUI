import { startQuestSnapshotSources, stopQuestSnapshotSources } from "./src/quests/data";
import { startOrionIgnoreEnforcement, stopOrionIgnoreEnforcement } from "./src/orion/ignoreRuntime";
import { startOrionControlSubscriptions, stopOrionControlSubscriptions } from "./src/orion/integration";
import definePlugin from "@utils/types";

import { startEventLogCapture, stopEventLogCapture } from "./src/eventLog/runtime";
import { startIgnoredQuestLifecycle, stopIgnoredQuestLifecycle } from "./src/quests/ignored/runtime";
import { startQuestNotifications, stopQuestNotifications } from "./src/notifications/runtime";
import { startQuestAutoReload, stopQuestAutoReload } from "./src/quests/reload/auto";
import { questAutoReloadMinutesFromStep } from "./src/quests/reload/autoLogic";
import { QuestButton, QuestsCount } from "./src/dashboard/QuestButton";
import { resetDashboardNotices, startDashboardNotices } from "./src/dashboard/notifications";
import { resetClaimAllRuntime } from "./src/quests/actions/claimAllState";
import { QUESTUI_VERSION } from "./src/plugin/version";
import { invalidateAccountSession, startAccountSession, stopAccountSession } from "./src/plugin/accountSession";
import { createServiceLifecycle } from "./src/plugin/lifecycle";
import { startAccountAppearance, stopAccountAppearance, getAccountAppearance } from "./src/plugin/appearance";
import { startDashboardThemes, stopDashboardThemes, themeSDK } from "./src/themes/runtime";
import settings from "./src/plugin/settings";
import { renderQuestHomeSlot, renderQuestHomeLayout } from "./src/questHome/Slot";
import { questHomeTileProps } from "./src/questHome/tile";
import { useHomePromotionProps, useHideHomeAccountPanel, useHomeProfileBadges } from "./src/questHome/promotions";
import { updateCheckHoursFromStep } from "./src/updates/logic";
import { startUpdateChecks, stopUpdateChecks } from "./src/updates/runtime";

const lifecycle = createServiceLifecycle([
    { start: startAccountSession, stop: stopAccountSession },
    { start: startAccountAppearance, stop: stopAccountAppearance },
    { start: startQuestSnapshotSources, stop: stopQuestSnapshotSources },
    { start: startOrionControlSubscriptions, stop: stopOrionControlSubscriptions },
    { start: () => startDashboardThemes(getAccountAppearance().theme), stop: stopDashboardThemes },
    { start: startDashboardNotices, stop: resetDashboardNotices },
    { start: startEventLogCapture, stop: stopEventLogCapture },
    { start: startIgnoredQuestLifecycle, stop: stopIgnoredQuestLifecycle },
    { start: startOrionIgnoreEnforcement, stop: stopOrionIgnoreEnforcement },
    { start: startQuestNotifications, stop: stopQuestNotifications },
    {
        start: () => startQuestAutoReload(() => ({
            enabled: settings.store.autoReloadQuestList,
            intervalMinutes: questAutoReloadMinutesFromStep(settings.store.autoReloadQuestListStep)
        })),
        stop: stopQuestAutoReload
    },
    {
        start: () => startUpdateChecks(() => ({
            checkHours: updateCheckHoursFromStep(settings.store.updateCheckStep),
            questUIIncludePrereleases: settings.store.updateIncludePrereleases,
            orionIncludePrereleases: settings.store.updateIncludeOrionPrereleases,
            checkOrion: settings.store.updateCheckOrion
        })),
        stop: stopUpdateChecks
    },
    { start: () => undefined, stop: resetClaimAllRuntime }
]);

export default definePlugin({
    name: "QuestUI",
    description: "Adds Discord Quest shortcuts, a live dashboard, native Quest actions, diagnostics, and optional Orion controls.",
    version: QUESTUI_VERSION,
    authors: [
        {
            name: "Herzchens",
            id: 984085171408080897n
        }
    ],
    settings,
    themeSDK,

    start() {
        lifecycle.start();
    },

    stop() {
        invalidateAccountSession();
        lifecycle.stop();
    },

    renderQuestHomeSlot,
    renderQuestHomeLayout,
    questHomeTileProps,
    useHomePromotionProps,
    useHideHomeAccountPanel,
    useHomeProfileBadges,

    patches: [
        {
            find: "getSectionIdentifierForTargetedQuest",
            group: true,
            replacement: [
                {
                    match: /(return\{sections:\i,isFetchingCurrentQuests:\i,getSectionIdentifierForTargetedQuest:\i)(?=\}\};var \i=\i\(\d+\);let \i=\{\[(\i\.\i\.FEATURED)\]:\i\.\i\.QUEST_HOME_FEATURED_SECTION)/,
                    replace: "$1,questUIFeaturedSectionId:$2"
                },
                {
                    match: /(let \i=function\((\i)\)\{let\{matchingQuestIds:(\i)\}=\2,[\s\S]{0,1400}?children:\[)(\(0,\i\.jsxs\)\(\i\.\i,\{variant:"heading-lg\/medium",children:\[)(\i\.intl\.string\(\i\.t(?:\.\i|\["[^"]+"\])\))(," \(",\3\.length,"\)"\]\}\))(?=,0===\3\.length\?)/,
                    replace: "$1($2.questUIHideHeading?null:$4($2.questUIHeading??$5)$6)"
                }
            ]
        },
        {
            // Preserve all native activity props except the Quest decoration.
            find: '("ActivityStatus"),',
            replacement: {
                match: /(let\{[^{};]{0,500}\bhasQuest:\i=!1[^{};]{0,500}\}=)(\i|arguments\[0\])(?=[,;])/,
                replace: '$1$self.useHomePromotionProps($2,"membersListPromo")'
            }
        },
        {
            // The Active Now card receives a dedicated Quest prop.
            find: "`application-stream-",
            replacement: {
                match: /(let\{party:\i,onUserContextMenu:\i,onChannelContextMenu:\i,quest:\i,hasStaffQuestActivityPanelOverride:\i\}=)(\i|arguments\[0\])(?=[,;])/,
                replace: '$1$self.useHomePromotionProps($2,"friendsListPromo")'
            }
        },
        {
            // Filter the native computed badge list before overflow counting and chunking.
            find: /location:"UserProfileBadgeList(?:Rows)?"/,
            replacement: {
                match: /(\b(\i)=)(\i\.useMemo\(\(\)=>\{[\s\S]{0,3000}?\},\[[\w$,]+\]\))(?=;if\(0===\2\.length&&!\i\)return null;let (?:\i=\i\?0:Math\.max\(\2\.length-6,0\)|\i=\i&&!\i,\i=\i\?Math\.max\(\2\.length-6,0\):0);)/,
                replace: "$1$self.useHomeProfileBadges($3)"
            }
        },
        {
            // Account panel selects a typed native creative after its hooks.
            find: "collapsed-with-rewards\":\"collapsed-without-rewards",
            replacement: {
                match: /((?:let|const) (\i)=\(0,\i\.\i\)\(\),\i=\(0,\i\.\i\)\([^;]{0,80}\);)(?=switch\(\2\.type\)\{case (\i\.\i\.QUEST):)/,
                replace: "$1if($self.useHideHomeAccountPanel($2,$3))return null;"
            }
        },
        {
            find: /selectedTab:[\w$]+,onSelectTab:[\w$]+,tabs:[\w$]+,endContent:[\s\S]{0,2400}matchingQuestIds:/,
            replacement: {
                match: /(\{sections:[\w$]+,isFetchingCurrentQuests:[\w$]+,getSectionIdentifierForTargetedQuest:[\w$]+\}=([\w$]+)\((?:[\w$]+)?\)[\s\S]*?)\(0,[\w$]+\.jsxs\)\(([\w$]+),(\{(?:backdrop:[\s\S]{0,250}?)?header:\(0,[\w$]+\.jsx\)\([\w$]+,\{selectedTab:[\s\S]{0,2400}?children:\[)(?=([\w$]+)&&null!=([\w$]+)&&\(0,[\w$]+\.jsx\)\(([\w$]+),\{matchingQuestIds:\6\}\),([\w$]+)===([\w$]+\.[\w$]+)\.CLAIMED\?\(0,[\w$]+\.jsx\)\([\w$]+,\{[^{}]*\}\):\8===\9\.PREVIEW_TOOL\?\(0,[\w$]+\.jsx\)\([\w$]+,\{[^{}]*\}\):([\w$]+)\?(?:(?=\(0,[\w$]+\.jsx\)\([^,]{1,100},\{waitForInitialFetch:([\w$]+),)|))/,
                replace: "$1$self.renderQuestHomeLayout($3,$4$self.renderQuestHomeSlot({allTab:$8===$9.ALL,allTabId:$9.ALL,claimedTabId:$9.CLAIMED,searchActive:$5,matchingQuestIds:$6,useNativeSections:()=>$2($11),NativeResults:$7}),"
            }
        },
        {
            // The native CTA component already distinguishes enrollment from active launch.
            // Its computed label can contain duration or campaign-specific text.
            find: /QUEST_ACCESS_SUSPENDED[\s\S]{0,400}?text:\i,icon:\i,iconPosition:\i,fullWidth:!0,"aria-disabled":\i\|\|void 0/,
            group: true,
            replacement: [
                {
                    match: /(QUEST_ACCESS_SUSPENDED[\s\S]{0,400}?)(text:\i,icon:\i,iconPosition:\i,fullWidth:!0,"aria-disabled":\i\|\|void 0)/,
                    replace: '$1className:"quest-ui-native-home-enroll",$2'
                },
                {
                    match: /(return null==\i\?\(0,\i\.jsx\)\(\i\.\$,\{size:\i,variant:"secondary",disabled:!0,text:\i,fullWidth:!0\}\):\(0,\i\.jsx\)\(\i\.\$,\{)(size:\i,variant:\(0,\i\.\i\)\(\i\),onClick:\i\?\i\.\i:\i,text:\i,icon:\i,fullWidth:!0,"aria-disabled":\i\|\|void 0)/,
                    replace: '$1className:"quest-ui-native-home-active",$2'
                }
            ]
        },
        {
            find: "questNameHeadingId",
            replacement: {
                match: /className:([\w$]+\(\)\([\w$]+\.[\w$]+,[\w$]+,[^\n]{1,40}?\))(?=,onMouseEnter:)/,
                replace: "...$self.questHomeTileProps($1,arguments[0].quest)"
            }
        },
        {
            find: "\"data-window-chrome\"",
            predicate: () => settings.store.showQuestsButtonTopBar,
            replacement: {
                match: /(\((\i)\){)(let{leading:\i,title:\i,trailing:\i,windowKey:\i,className:\i,growLeading:\i}=\2)/,
                replace: "$1$2?.trailing?.props?.children?.unshift($self.renderQuestButtonTopBar());$3"
            }
        },
        {
            find: "#{intl::USER_PROFILE_ACCOUNT_POPOUT_BUTTON_A11Y_LABEL}",
            predicate: () => settings.store.showQuestsButtonSettingsBar,
            replacement: {
                match: /(?:GameActivityToggleButton\(arguments\[0\]\),(?=.{0,25}?accountContainerRef)|children:\[(?=.{0,25}?accountContainerRef))/,
                replace: "$&$self.renderQuestButtonSettingsBar(),"
            }
        },
        {
            find: "\"innerRef\",\"navigate\",\"onClick\"",
            predicate: () => settings.store.showQuestsButtonBadges,
            replacement: {
                match: /(\i).createElement\("a",(\i)\)/,
                replace: "$1.createElement(\"a\",$self.renderQuestButtonBadges($2))"
            }
        }
    ],

    renderQuestButtonTopBar() {
        return <QuestButton type="top-bar" />;
    },

    renderQuestButtonSettingsBar() {
        return <QuestButton type="settings-bar" />;
    },

    renderQuestButtonBadges(anchorProps: any) {
        if (!settings.store.showQuestsButtonBadges) return anchorProps;
        if (!anchorProps || typeof anchorProps !== "object") return anchorProps;
        if (!anchorProps.href?.startsWith?.("/quest-home")) return anchorProps;
        const children = Array.isArray(anchorProps.children) ? anchorProps.children : [anchorProps.children];
        if (children.some((child: any) => child?.type === QuestsCount)) return anchorProps;

        return {
            ...anchorProps,
            children: [
                ...children,
                <QuestsCount key="quest-ui-counts" />
            ]
        };
    }
});