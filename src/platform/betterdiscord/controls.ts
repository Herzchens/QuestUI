import { captureAccountSession } from "./balanceHost";
import { createBetterDiscordAppearance, type AppearanceData } from "./appearanceHost";
import { showToast } from "./toast";
export { showToast } from "./toast";
import { normalizeQuestAutoReloadStep } from "../../quests/reload/autoLogic";
import { normalizeUpdateCheckStep, DEFAULT_UPDATE_CHECK_STEP } from "../../updates/logic";
import { sharedPreferences } from "../../plugin/sharedPreferences";
import { useGraphicsRootClasses } from "../../graphics/runtime";
export { useSystemReducedMotion, useEffectiveReducedMotion } from "../../graphics/runtime";
import { react } from "./cardHost";
import { DASHBOARD_THEMES, DEFAULT_DASHBOARD_THEME_ID } from "../../themes/registry";
import { surfaceGraphicsOptions, surfaceThemeClasses } from "../../themes/rootClasses";
import type { AccountSession } from "../../plugin/accountSessionState";
import { dashboardFilterDefaults, restorePreviewDashboardFilters } from "../../dashboard/filterPreferences";

type DetailKey = Exclude<Extract<keyof typeof sharedPreferences, `detailed${string}`>, "detailedStatusScope" | "detailedRewardFilter">;
type Preferences = Record<DetailKey, boolean> & { detailedStatusScope: string; detailedRewardFilter: string; } & typeof dashboardFilterDefaults & { orionIntegration: boolean; questHomePreferences: string; id: string; quality: string; autoReloadQuestList: boolean; autoReloadQuestListStep: number; notifyQuestCompletion: boolean; notifyNewQuestAvailable: boolean; notifyRuntimeProblems: boolean; showQuestsButtonBadges: boolean; detailedStatus: boolean; dashboardMode: boolean; updateCheckStep: number; top: boolean; bottom: boolean; previews: boolean; };
type Data = AppearanceData;
const defaults: Preferences = {
    ...dashboardFilterDefaults,
    detailedStatusScope: "dashboard",
    detailedRewardFilter: "all",
    detailedShowAvailable: sharedPreferences.detailedShowAvailable.default,
    detailedShowInProgress: sharedPreferences.detailedShowInProgress.default,
    detailedShowClaimable: sharedPreferences.detailedShowClaimable.default,
    detailedIncludeUnknownRewards: sharedPreferences.detailedIncludeUnknownRewards.default,
    detailedShowPlay: sharedPreferences.detailedShowPlay.default,
    detailedShowStream: sharedPreferences.detailedShowStream.default,
    detailedShowVideo: sharedPreferences.detailedShowVideo.default,
    detailedShowActivity: sharedPreferences.detailedShowActivity.default,
    detailedShowOther: sharedPreferences.detailedShowOther.default,
    orionIntegration: sharedPreferences.orionIntegration.default,
    questHomePreferences: "{}",
    autoReloadQuestList: sharedPreferences.autoReloadQuestList.default,
    autoReloadQuestListStep: normalizeQuestAutoReloadStep(undefined),
    notifyQuestCompletion: sharedPreferences.notifyQuestCompletion.default,
    notifyNewQuestAvailable: sharedPreferences.notifyNewQuestAvailable.default,
    notifyRuntimeProblems: sharedPreferences.notifyRuntimeProblems.default,
    showQuestsButtonBadges: sharedPreferences.showQuestsButtonBadges.default,
    detailedStatus: sharedPreferences.detailedStatus.default,
    dashboardMode: sharedPreferences.dashboardMode.default,
    updateCheckStep: DEFAULT_UPDATE_CHECK_STEP,
    id: "default",
    quality: "3",
    top: sharedPreferences.showQuestsButtonTopBar.default,
    bottom: sharedPreferences.showQuestsButtonSettingsBar.default,
    previews: sharedPreferences.updateIncludePrereleases.default
};
let current = defaults;
let storage: Data | undefined;
const listeners = new Set<() => void>();
export function subscribe(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}
let owner: AccountSession | null = null;
let appearance = createBetterDiscordAppearance(captureAccountSession, () => storage);
let releaseAppearance: (() => void) | undefined;
function publish() {
    for (const fn of Array.from(listeners)) {
        if (!listeners.has(fn)) continue;
        try { fn(); } catch { /* Keep other preference consumers synchronized. */ }
    }
}
function syncAppearance() {
    const value = appearance.getSnapshot();
    current = { ...current, id: value.theme, quality: value.graphics };
    publish();
}
export function initialize(data?: Data) {
    stopPreferences();
    storage = data;
    let saved: Partial<Preferences> | undefined;
    try { saved = data?.load("QuestUI", "appearance-ptb") as Partial<Preferences>; } catch {}
    owner = captureAccountSession();
    const validated = { ...defaults };
    if (saved && typeof saved === "object" && !Array.isArray(saved)) {
        for (const key of Object.keys(defaults) as (keyof Preferences)[]) {
            if (Object.hasOwn(saved, key) && typeof saved[key] === typeof defaults[key])
                Object.assign(validated, { [key]: saved[key] });
        }
    }
    current = { ...validated, ...restorePreviewDashboardFilters(saved),
        autoReloadQuestListStep: normalizeQuestAutoReloadStep(saved?.autoReloadQuestListStep),
        updateCheckStep: normalizeUpdateCheckStep(saved?.updateCheckStep) };
    appearance = createBetterDiscordAppearance(captureAccountSession, () => storage);
    releaseAppearance = appearance.subscribe(syncAppearance);
    appearance.start();
    syncAppearance();
}
export function stopPreferences() {
    releaseAppearance?.();
    releaseAppearance = undefined;
    appearance.stop();
    owner = null;
    storage = undefined;
    current = defaults;
}
export function refreshAccount() {
    const next = captureAccountSession();
    if (owner === next) return;
    owner = next;
    appearance.refresh();
}
export function change(patch: Partial<Preferences>) {
    if (owner !== captureAccountSession()) { refreshAccount(); return; }
    const { id, quality, ...settings } = patch;
    if (id !== undefined || quality !== undefined) {
        const update = { ...(id !== undefined ? { theme: id } : {}), ...(quality !== undefined ? { graphics: quality } : {}) };
        if (!appearance.update(owner, update)) return;
    }
    if (!Object.keys(settings).length) return;
    current = { ...current, ...settings };
    try {
        const { id: _id, quality: _quality, ...globalSettings } = current;
        const legacy = storage?.load("QuestUI", "appearance-ptb") as Partial<Preferences> | undefined;
        storage?.save("QuestUI", "appearance-ptb", { ...globalSettings, id: legacy?.id, quality: legacy?.quality });
    } catch { showToast({ text: "Settings will last until restart." }); }
    publish();
}
export function preferences() { return current; }
export function usePreferences() { return react().useSyncExternalStore(subscribe, preferences, preferences); }
export default {
    use: usePreferences,
    store: new Proxy(defaults, {
        get: (_, key: keyof Preferences) => current[key],
        set: (_, key, value) => { change({ [key]: value }); return true; }
    })
};
export function Switch(props: any) { return react().createElement((globalThis as any).BdApi.Components.SwitchInput, { ...props, value: props.checked }); }
export function getAccountAppearance() { return appearance.getSnapshot(); }
export function useAccountAppearance() { return react().useSyncExternalStore(appearance.subscribe, appearance.getSnapshot, appearance.getSnapshot); }
export function updateAccountAppearance(owner: AccountSession | null, patch: { graphics?: string; theme?: string; }) { return appearance.update(owner, patch); }
export function chooseAccountTheme(owner: AccountSession | null, id: string) {
    if (!DASHBOARD_THEMES.some(theme => theme.id === id)) throw new Error("Theme unavailable.");
    if (!appearance.update(owner, { theme: id })) throw new Error("Discord account changed.");
}
export function useDashboardThemeId() { return usePreferences().id; }
export function useDashboardThemeOptions() { return DASHBOARD_THEMES.map(t => ({ value: t.id, label: t.label })); }
export function useSurfaceThemeClassName(home: boolean, ...names: (string | false | null | undefined)[]) {
    const id = useSurfaceThemeId(home);
    return surfaceThemeClasses(id, home, useGraphicsRootClasses(...surfaceGraphicsOptions(id, home, names)), names);
}
export function useDashboardThemeClassName(...names: (string | false | null | undefined)[]) { return useSurfaceThemeClassName(false, ...names); }

// Keep popouts in the dialog's top layer and within the theme's CSS scope.
export function Popout(props: {
    shouldShow: boolean; targetElementRef: { current: HTMLElement | null; };
    onRequestClose(): void; renderPopout(): import("react").ReactNode;
    children(_: object, state: { isShown: boolean; }): import("react").ReactNode;
}) {
    const R = react();
    const container = R.useRef<HTMLDivElement>(null);
    const close = R.useRef(props.onRequestClose);
    close.current = props.onRequestClose;
    R.useLayoutEffect(() => {
        const el = container.current;
        const target = props.targetElementRef.current;
        if (!el || !target || !props.shouldShow) return;
        el.showPopover();
        function place() {
            const rect = target!.getBoundingClientRect();
            el!.style.left = Math.max(6, Math.min(rect.right, innerWidth - 6) - el!.offsetWidth) + "px";
            el!.style.top = Math.max(6, Math.min(rect.bottom + 6, innerHeight - el!.offsetHeight - 6)) + "px";
        }
        place();
        const resize = new ResizeObserver(place);
        resize.observe(el);
        const outside = (ev: Event) => {
            if (!el.contains(ev.target as Node) && !target.contains(ev.target as Node)) close.current();
        };
        const escape = (ev: KeyboardEvent) => {
            if (ev.key !== "Escape" || ev.defaultPrevented || !el.matches(":popover-open") || el.querySelector(":popover-open")) return;
            ev.preventDefault();
            ev.stopPropagation();
            close.current();
            target.focus();
        };
        document.addEventListener("pointerdown", outside, true);
        document.addEventListener("keydown", escape, true);
        window.addEventListener("resize", place);
        return () => {
            resize.disconnect();
            document.removeEventListener("pointerdown", outside, true);
            document.removeEventListener("keydown", escape, true);
            window.removeEventListener("resize", place);
            if (el.matches(":popover-open")) el.hidePopover();
        };
    }, [props.shouldShow, props.targetElementRef]);
    return R.createElement(R.Fragment, null, props.children({}, { isShown: props.shouldShow }),
        props.shouldShow && R.createElement("div", { ref: container, popover: "manual",
            style: { position: "fixed", inset: "auto", background: "transparent", border: 0, margin: 0, padding: 0, maxHeight: "94vh", maxWidth: "96vw", overflow: "auto" }
        }, props.renderPopout()));
}
Popout.Animation = { NONE: 0 };

export { isCurrentAccountSession } from "./balanceHost";
export { useQuestSnapshot, useThemeRenderingSurface, useGraphicsQualityPolicy } from "./dashboardHost";
export { dashboardScopeFromSettings, filterQuests, questStatusCounts } from "../../quests/model";
const manager = () => (globalThis as any).BdApi?.Plugins;
export const plugins = {
    QuestUI: "QuestUI",
    get OrionQuests() { return manager()?.get?.("OrionQuests")?.instance ?? null; }
};
export const isPluginEnabled = (name: string) => manager()?.isEnabled?.(name) === true;
export const ApplicationCommandOptionType = { STRING: 3 };
export const commands = { get orion() { return plugins.OrionQuests?.commands?.find((c: any) => c?.name === "orion"); } };
export let openPluginModal: (() => void) | undefined;
export function setSettingsOpener(open?: () => void) { openPluginModal = open; }
export const NavigationRouter = {
    transitionTo(path: "/shop" | "/quest-home") {
        const api = (globalThis as any).BdApi;
        const router = api.Webpack.getByKeys?.("transitionTo", "replaceWith");
        if (router) return router.transitionTo(path);
        const link = document.querySelector<HTMLAnchorElement>('a[href="' + path + '"]');
        if (link) link.click();
        else showToast({ text: "Discord navigation is unavailable." });
    }
};

export function useSurfaceThemeId(home: boolean) {
    const id = useDashboardThemeId();
    return home ? DEFAULT_DASHBOARD_THEME_ID : id;
}
