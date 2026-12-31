import { isOrionInstalled, startOrionControlSubscriptions, stopOrionControlSubscriptions } from "../../orion/integration";
import { startOrionIgnoreEnforcement, stopOrionIgnoreEnforcement, notifyOrionIgnoreIntegrationChanged } from "../../orion/ignoreRuntime";
import { REWARD_FILTER_OPTIONS } from "../../quests/rewardFilters";
import { readHomePreferences, editHomePreference } from "../../questHome/logic";
import { saveHomePreferences } from "../../questHome/preferences";
import { captureAccountSession, startAccountSession, invalidateAccountSession, stopAccountSession } from "./balanceHost";
import { startHome } from "./home";
import { defaultUpdateStyles as updateStyles } from "../../themes/registry";
import { startQuestNotifications, stopQuestNotifications } from "../../notifications/runtime";
import { startQuestAutoReload, stopQuestAutoReload, notifyQuestAutoReloadSettingsChanged } from "../../quests/reload/auto";
import { QUEST_AUTO_RELOAD_STEP_MARKERS, questAutoReloadMarkerLabel, questAutoReloadMinutesFromStep } from "../../quests/reload/autoLogic";
import { bindAlerts } from "./alerts";
import { DetailedCount, statusClass } from "../../dashboard/ShortcutCounters";
import { watchCounters, type Priority } from "./counters";
import { UPDATE_CHECK_STEP_MARKERS, updateCheckMarkerLabel } from "../../updates/logic";
import { startIgnoredQuestLifecycle, stopIgnoredQuestLifecycle } from "../../quests/ignored/runtime";
import { resetClaimAllRuntime } from "../../quests/actions/claimAllState";
import { sharedPreferences } from "../../plugin/sharedPreferences";
import { startDashboardNotices, resetDashboardNotices } from "../../dashboard/notifications";
import { bindReload } from "./events";
import { UpdateSettingsControl } from "../../updates/UpdateCenter";

import { resetLog, watchOrionEvents } from "./events";
import { startUpdates, stopUpdates } from "./updates";
import { nativeComponent } from "./native";
import { NavigationRouter, setSettingsOpener, change, initialize, stopPreferences, preferences, subscribe, usePreferences } from "./controls";
import { Dashboard } from "./Dashboard";
import { startThemeRuntime, stopThemeRuntime } from "./dashboardHost";
import { type BetterDiscordReadHost } from "./readHost";
import { createPreviewSession } from "./session";

type ReactAPI = typeof import("react");
type BetterDiscordAPI = BetterDiscordReadHost & { React: ReactAPI;
    ReactDOM?: { createRoot(el: HTMLElement): { render(node: import("react").ReactNode): void; unmount(): void; }; };
    Data?: { load(plugin: string, key: string): unknown; save(plugin: string, key: string, value: unknown): void; }; };
function supportedDiscordHost(): boolean {
    const hostname = globalThis.location?.hostname;
    return hostname === "discord.com" || hostname === "ptb.discord.com" || hostname === "canary.discord.com";
}
function host(): BetterDiscordAPI {
    const api = (globalThis as typeof globalThis & { BdApi?: BetterDiscordAPI; }).BdApi;
    if (!api?.React?.createElement || !api.React.useSyncExternalStore || typeof api.Webpack?.getStore !== "function") {
        throw new Error("QuestUI Preview requires the BetterDiscord React and Webpack APIs.");
    }
    if (typeof api.ReactDOM?.createRoot !== "function") throw new Error("QuestUI Preview requires the BetterDiscord ReactDOM API.");
    return api;
}
export default class QuestUIPreview {
    private session = createPreviewSession(host);
    private unwatch?: () => void;
    private observer?: MutationObserver;
    private icons: { unmount(): void; }[] = [];
    private secondary?: HTMLElement;
    private position = () => {
        const button = this.launcher;
        if (!button) return;
        const { top, bottom } = preferences();
        const candidates = document.querySelectorAll<HTMLElement>(
            '[class*="trailing_"], [class*="bar_"] [class*="right_"], [class*="titleBar_"] [class*="toolbar_"], header [class*="toolbar_"]'
        );
        const visible = (el: HTMLElement) => {
            const rect = el.getBoundingClientRect();
            return rect.top >= 0 && rect.top < 85 && el.checkVisibility({ visibilityProperty: true });
        };
        const inbox = document.querySelector<HTMLElement>('[aria-label="Inbox"],[aria-label="Hộp thư đến"]');
        const row = inbox?.closest<HTMLElement>('[class*="trailing_"], [class*="toolbar_"], [class*="right_"]');
        const toolbar = row && visible(row) ? row : Array.from(candidates).find(visible)
            ?? (inbox && visible(inbox) ? inbox.parentElement : null);
        const panel = document.querySelector('section[class*="panels_"] [aria-label="User Settings"], section[class*="panels_"] [aria-label="Cài đặt người dùng"]')?.parentElement;
        const attach = (el: HTMLElement, parent: Element | null | undefined) => {
            if (!parent) { el.remove(); return; }
            if (el.parentElement !== parent) parent.prepend(el);
            el.style.cssText = "-webkit-app-region:no-drag;position:relative;pointer-events:auto;display:inline-flex;align-items:center;justify-content:center;color:var(--interactive-normal,currentColor);cursor:pointer;width:32px;height:32px;border-radius:50%;flex-shrink:0";
        };
        attach(button, top ? toolbar : null);
        attach(this.secondary!, bottom ? panel : null);
    };
    private active = false;
    private launcher?: HTMLElement;
    private dispose?: () => void;
    private close = () => {
        const dispose = this.dispose;
        this.dispose = undefined;
        dispose?.();
    };
    private open = (ev?: Event | import("react").MouseEvent, trigger?: HTMLElement) => {
        const api = host();
        if (this.dispose) { this.close(); return; }
        if (!this.launcher || !api.ReactDOM?.createRoot) return;
        const mount = document.createElement("div");
        document.body.append(mount);
        const root = api.ReactDOM.createRoot(mount);
        this.dispose = () => {
            try { root.unmount(); } finally { mount.remove(); }
        };
        const anchor = trigger ?? (this.launcher.isConnected ? this.launcher : this.secondary);
        root.render(api.React.createElement(this.Panel, { anchor, bottom: anchor === this.secondary }));
    };
    private releaseEvents?: () => void;
    private releaseHome?: () => void;
    private releaseCounters?: () => void;
    start() {
        if (!supportedDiscordHost() || this.active) return;
        const api = host();
        this.active = true;
        try { this.startActive(api); }
        catch (error) {
            try { this.stop(); }
            catch (cleanupError) { throw new AggregateError([error, cleanupError], "QuestUI startup and cleanup failed."); }
            throw error;
        }
    }
    private startActive(api: BetterDiscordAPI) {
        startAccountSession();
        initialize(api.Data);
        startThemeRuntime();
        startUpdates();
        startIgnoredQuestLifecycle();
        startOrionControlSubscriptions();
        this.releaseEvents = watchOrionEvents();
        if (isOrionInstalled()) startOrionIgnoreEnforcement();
        startQuestAutoReload(() => ({ enabled: preferences().autoReloadQuestList, intervalMinutes: questAutoReloadMinutesFromStep(preferences().autoReloadQuestListStep) }));
        bindAlerts(() => { if (!this.dispose) this.open(); });
        startQuestNotifications();
        startDashboardNotices();
        bindReload(this.session.refresh);
        this.session.start();
        this.releaseHome = startHome(this.session);
        if (this.launcher || !supportedDiscordHost() || !api.ReactDOM?.createRoot) return;
        const HeaderButton = nativeComponent(".HEADER_BAR_BADGE_BOTTOM,", 'position:"bottom"');
        const QuestIcon = nativeComponent('"M7.5 21.7a8.95');
        const renderers: ((priority: Priority, detailed: boolean) => void)[] = [];
        const create = (bottom: boolean) => {
            const el = document.createElement("span");
            el.dataset.questuiLauncher = bottom ? "bottom" : "top";
            const root = api.ReactDOM!.createRoot(el);
            this.icons.push(root);
            const onClick = () => preferences().dashboardMode ? this.open(undefined, el) : NavigationRouter.transitionTo("/quest-home");
            const e = api.React.createElement;
            renderers.push((priority, detailed) => {
                const icon = detailed && priority ? (props: object) => e("span", { className: "quest-ui-icon-wrap" },
                    QuestIcon ? e(QuestIcon, props) : "Q", e(DetailedCount, priority)) : QuestIcon;
                const className = [bottom && "quest-ui-settings-button", statusClass(priority?.status)].filter(Boolean).join(" ");
                root.render(HeaderButton && QuestIcon ? e(HeaderButton, {
                    className, badgePosition: "bottom", showBadge: !detailed && !!priority, icon, iconSize: 20, onClick,
                    tooltip: "Quest Dashboard", tooltipPosition: bottom ? "top" : "bottom", hideOnClick: false
                }) : e("button", { type: "button", onClick, title: "Quest Dashboard", "aria-label": "Quest Dashboard" },
                    icon ? e(icon, { width: 20, height: 20 }) : "Quests"));
            });
            return el;
        };
        const button = this.launcher = create(false);
        this.secondary = create(true);
        this.releaseCounters = watchCounters((priority, detailed) => renderers.forEach(render => render(priority, detailed)));
        setSettingsOpener(() => (api as any).UI?.showConfirmationModal("QuestUI Settings", api.React.createElement(this.Settings), { confirmText: "Done", cancelText: null }));
        this.position();
        this.unwatch = subscribe(this.position);
        this.observer = new MutationObserver(records => {
            const { top, bottom } = preferences();
            if (!top && !bottom) return;
            const selector = 'header, [class*="trailing_"], [class*="toolbar_"], [class*="panels_"], [aria-label="Inbox"], [aria-label="Hộp thư đến"]';
            if (records.some(record => Array.from(record.removedNodes).some(node => node.contains(button) || node.contains(this.secondary ?? null))
                || Array.from(record.addedNodes).some(node => node instanceof Element && (node.matches(selector)
                    || ((top && !button.isConnected || bottom && !this.secondary?.isConnected) && node.querySelector(selector)))))) this.position();
        });
        window.addEventListener("resize", this.position);
        this.observer.observe(document.body, { childList: true, subtree: true });
    }
    stop() {
        if (!this.active) return;
        this.active = false;
        const failures: unknown[] = [];
        const cleanup = (fn: () => void) => { try { fn(); } catch (error) { failures.push(error); } };
        cleanup(invalidateAccountSession);
        cleanup(resetClaimAllRuntime);
        cleanup(() => this.releaseEvents?.());
        cleanup(() => this.releaseHome?.());
        cleanup(() => this.releaseCounters?.());
        this.releaseEvents = this.releaseHome = this.releaseCounters = undefined;
        cleanup(stopQuestNotifications);
        cleanup(() => bindAlerts());
        cleanup(stopQuestAutoReload);
        cleanup(stopOrionIgnoreEnforcement);
        cleanup(stopOrionControlSubscriptions);
        cleanup(stopIgnoredQuestLifecycle);
        cleanup(() => bindReload());
        cleanup(resetDashboardNotices);
        cleanup(stopUpdates);
        cleanup(resetLog);
        cleanup(() => window.removeEventListener("resize", this.position));
        cleanup(() => this.observer?.disconnect());
        cleanup(() => this.unwatch?.());
        cleanup(() => setSettingsOpener());
        for (const root of this.icons.splice(0)) cleanup(() => root.unmount());
        cleanup(() => this.secondary?.remove());
        cleanup(() => this.launcher?.remove());
        this.secondary = this.launcher = undefined;
        this.observer = this.unwatch = undefined;
        cleanup(this.close);
        cleanup(() => this.session.stop());
        cleanup(stopThemeRuntime);
        cleanup(stopPreferences);
        cleanup(stopAccountSession);
        if (failures.length) throw new AggregateError(failures, "QuestUI shutdown failed.");
    }
    private Panel = ({ anchor, bottom }: { anchor?: HTMLElement; bottom?: boolean; }) => {
        const React = host().React;
        const snapshot = React.useSyncExternalStore(this.session.subscribe, this.session.getSnapshot, this.session.getSnapshot);
        return React.createElement(Dashboard, { snapshot, refresh: this.session.refresh, close: this.close, anchor, bottom });
    };
    private Settings = () => {
        const R = host().React;
        const e = R.createElement;
        const prefs = usePreferences();
        const toggle = (id: keyof typeof prefs, key: keyof typeof sharedPreferences = id as keyof typeof sharedPreferences) => ({
            type: "switch", id, name: sharedPreferences[key].displayName, note: sharedPreferences[key].description, value: prefs[id]
        });
        const slider = (id: "updateCheckStep" | "autoReloadQuestListStep", markers: readonly number[], label: (n: number) => string) => ({
            ...toggle(id), type: "slider", min: 0, max: markers.length - 1, step: 1, markers: [...markers], inline: false,
            name: sharedPreferences[id].displayName + " · " + label(prefs[id]), disabled: id === "autoReloadQuestListStep" && !prefs.autoReloadQuestList
        });
        const session = captureAccountSession();
        const home = readHomePreferences(prefs.questHomePreferences, session?.accountId ?? null);
        const dropdown = (id: "detailedStatusScope" | "detailedRewardFilter", choices: readonly {label: string; value: string}[]) => ({
            ...toggle(id), type: "dropdown", options: choices.map(({label, value}) => ({label, value}))
        });
        const settings = [
            toggle("top", "showQuestsButtonTopBar"), toggle("bottom", "showQuestsButtonSettingsBar"),
            toggle("showQuestsButtonBadges"),
            { id: "home", name: "Quest Home Integration", type: "switch", value: home.value.enabled, disabled: !home.ready,
                note: "Use the enhanced Quest Home for this account. Turn off to restore Discord's native layout." },
            toggle("dashboardMode"), toggle("orionIntegration"), toggle("autoReloadQuestList"),
            slider("autoReloadQuestListStep", QUEST_AUTO_RELOAD_STEP_MARKERS, questAutoReloadMarkerLabel),
            toggle("notifyQuestCompletion"), toggle("notifyNewQuestAvailable"), toggle("notifyRuntimeProblems"),
            slider("updateCheckStep", UPDATE_CHECK_STEP_MARKERS, updateCheckMarkerLabel),
            toggle("previews", "updateIncludePrereleases"), toggle("detailedStatus"),
            ...(prefs.detailedStatus ? [dropdown("detailedStatusScope", [{label: "Same as Dashboard filters", value: "dashboard"}, {label: "Custom filters", value: "custom"}])] : []),
            ...(prefs.detailedStatus && prefs.detailedStatusScope === "custom" ? [
                toggle("detailedShowAvailable"), toggle("detailedShowInProgress"), toggle("detailedShowClaimable"),
                dropdown("detailedRewardFilter", REWARD_FILTER_OPTIONS), toggle("detailedIncludeUnknownRewards"),
                toggle("detailedShowPlay"), toggle("detailedShowStream"), toggle("detailedShowVideo"), toggle("detailedShowActivity"), toggle("detailedShowOther")
            ] : [])
        ];
        const panel = (host() as any).UI.buildSettingsPanel({
            settings,
            onChange: (_: unknown, id: string, value: unknown) => {
                const field = settings.find(item => item.id === id);
                if (!field) return;
                if (id === "home") {
                    if (home.ready && session) saveHomePreferences(session as any, home.value, editHomePreference(home.value, { enabled: !!value }));
                    return;
                }
                if (field.type === "dropdown") {
                    if ("options" in field && Array.isArray(field.options) && field.options.some(o => o.value === value)) change({ [id]: value });
                    return;
                }
                if (field.type === "slider") {
                    const step = Math.round(Number(value));
                    if (!Number.isFinite(step) || step < 0 || step > ("max" in field ? Number(field.max) : 0)) return;
                    change({ [id]: step });
                } else change({ [id]: !!value });
                if (id === "orionIntegration") notifyOrionIgnoreIntegrationChanged();
                if (id.startsWith("autoReloadQuestList")) notifyQuestAutoReloadSettingsChanged();
            }
        });
        return e("section", { "aria-label": "QuestUI Settings", className: "quest-ui-bd-settings" },
            e("style", null, "@scope (.quest-ui-bd-settings) {\n" + updateStyles + "\n}"),
            panel, e(UpdateSettingsControl));
    };
    getSettingsPanel() { return host().React.createElement(this.Settings); }
}
