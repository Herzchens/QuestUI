import { compileStyle, managedStyleRootNode, requireStyle } from "@api/Styles";
import { React } from "@webpack/common";

import { createThemePluginLifecycle } from "./lifecycle";
import { createDashboardThemeController } from "./controller";
import { useEffectiveReducedMotion, useGraphicsQualityPolicy, useGraphicsRootClasses } from "../graphics/runtime";
import { afterSurfacePaint, createThemeRendering, type ThemeSurface } from "./rendering";
import { createThemeSDK } from "./sdk";
import { supportsUltra } from "../dashboard/graphicsLogic";
import { prepareScopedThemeCSS, scopeDashboardThemeCSS, scopeHomeThemeCSS } from "./scope";
import type { ThemeStyleAdapter } from "./controller";
import { getAccountAppearance, refreshAccountAppearance, subscribeAccountAppearance, updateAccountAppearance } from "../plugin/appearance";
import { isCurrentAccountSession, type AccountSession } from "../plugin/accountSession";
import { DASHBOARD_THEMES, DEFAULT_DASHBOARD_THEME_ID, DEFAULT_HOME_STYLE_NAMES } from "./registry";

// Own the scoped DOM copies rather than mutating Vencord's managed source.
// Vencord's compileStyle still resolves native class substitutions; a dev
 // stylesheet recompile cannot accidentally remove the isolation wrapper.
const dashboardStyleNodes = new Map<string, HTMLStyleElement>();
let homeStyleNode: HTMLStyleElement | undefined;
function compiledThemeStyle(name: string): HTMLStyleElement {
    const style = requireStyle(name);
    const dom = document.createElement("style");
    dom.dataset.vencordName = style.name;
    compileStyle({ ...style, dom });
    return dom;
}
function startHomeStyles() {
    if (homeStyleNode) return;
    // Verify scope support before enabling any scoped sheets.
    prepareScopedThemeCSS(".quest-ui-home-surface", ".probe { color: inherit; }");
    const node = document.createElement("style");
    node.dataset.questuiHomeStyles = "default";
    node.textContent = scopeHomeThemeCSS(DEFAULT_HOME_STYLE_NAMES.map(name => compiledThemeStyle(name).textContent ?? ""));
    homeStyleNode = node;
    try { managedStyleRootNode.appendChild(node); }
    catch (error) { stopHomeStyles(); throw error; }
}
function stopHomeStyles() {
    homeStyleNode?.remove();
    homeStyleNode = undefined;
}
const styleAdapter: ThemeStyleAdapter = {
    validate: name => { if (custom.styles.owns(name)) custom.styles.validate(name); else requireStyle(name); },
    enable: name => {
        if (custom.styles.owns(name)) return custom.styles.enable(name, managedStyleRootNode);
        if (dashboardStyleNodes.has(name)) return;
        const node = compiledThemeStyle(name);
        node.textContent = scopeDashboardThemeCSS(node.textContent ?? "");
        dashboardStyleNodes.set(name, node);
        managedStyleRootNode.appendChild(node);
    },
    disable: name => {
        if (custom.styles.owns(name)) return custom.styles.disable(name);
        dashboardStyleNodes.get(name)?.remove();
        dashboardStyleNodes.delete(name);
    }
};
const controller = createDashboardThemeController(DASHBOARD_THEMES, DEFAULT_DASHBOARD_THEME_ID, styleAdapter);

const lifecycle = createThemePluginLifecycle(controller, DASHBOARD_THEMES, DEFAULT_DASHBOARD_THEME_ID, error => {
    console.warn("[QuestUI] Could not load preferred Dashboard theme; using Default.", error);
});

const rendering = createThemeRendering(error => console.warn("[QuestUI] Theme renderer failed.", error));

let releaseAppearance: (() => void) | undefined;
export function startDashboardThemes(preference: unknown): void {
    if (!lifecycle.isRunning()) {
        startHomeStyles();
        try { lifecycle.start(preference); }
        catch (error) { stopHomeStyles(); throw error; }
    }
    if (!lifecycle.isRunning()) { stopHomeStyles(); return; }
    rendering.start();
    if (releaseAppearance) return;
    let previous = getAccountAppearance();
    let applying = false;
    const apply = (force = false) => {
        if (applying) return;
        applying = true;
        try {
            // A host style callback can synchronously publish a new account.
            // Reconcile the latest owner after each complete controller transaction.
            for (let attempt = 0; attempt < 8 && lifecycle.isRunning(); attempt++) {
                const next = getAccountAppearance();
                const changedAccount = next.session !== previous.session;
                const changedTheme = next.theme !== previous.theme;
                previous = next;
                if (!force && !changedAccount && !changedTheme) return;
                force = false;
                try { selectDashboardTheme(next.theme); }
                catch (error) {
                    console.warn("[QuestUI] Could not apply account theme.", error);
                    try { selectDashboardTheme(DEFAULT_DASHBOARD_THEME_ID); }
                    catch (fallbackError) { console.warn("[QuestUI] Default theme recovery failed.", fallbackError); }
                } finally {
                    if (changedAccount) rendering.clear();
                }
                const latest = getAccountAppearance();
                if (latest.session === next.session && latest.theme === next.theme) return;
            }
            console.warn("[QuestUI] Account theme reconciliation exceeded its transition limit.");
        } finally { applying = false; }
    };
    releaseAppearance = subscribeAccountAppearance(apply);
    // Account events during host style startup may have preceded subscription.
    apply(true);
}

export function chooseAccountTheme(session: AccountSession | null, id: string): void {
    const previous = getAccountAppearance();
    if (!previous.ready || previous.session !== session || !isCurrentAccountSession(session)) throw new Error("Discord account changed.");
    if (!controller.getCatalogue().some(theme => theme.value === id)) throw new Error("Theme unavailable.");
    try {
        const applied = selectDashboardTheme(id);
        if (!updateAccountAppearance(session, { theme: applied })) throw new Error("Discord account changed.");
    } catch (error) {
        // Restore the current account, never the old UI's captured preference.
        refreshAccountAppearance();
        if (lifecycle.isRunning()) {
            try { selectDashboardTheme(getAccountAppearance().theme); }
            catch (restoreError) { throw new AggregateError([error, restoreError], "Account theme recovery failed."); }
        }
        throw error;
    }
}

export function stopDashboardThemes(): void {
    const errors: unknown[] = [];
    releaseAppearance?.();
    releaseAppearance = undefined;
    try { rendering.stop(); } catch (error) { errors.push(error); }
    try { lifecycle.stop(); } catch (error) { errors.push(error); }
    try { stopHomeStyles(); } catch (error) { errors.push(error); }
    if (errors.length) throw new AggregateError(errors, "QuestUI theme shutdown failed.");
}

export function selectDashboardTheme(preference: unknown): string {
    const previous = controller.getActiveThemeId();
    try { return lifecycle.select(preference); }
    finally { if (controller.getActiveThemeId() !== previous) rendering.clear(); }
}

export function useThemeRenderingSurface(surface: ThemeSurface) {
    const root = React.useRef<HTMLDivElement>(null);
    const id = useDashboardThemeId();
    const graphics = useGraphicsQualityPolicy(surface === "dashboard" && supportsUltra(id));
    const reducedMotion = useEffectiveReducedMotion(surface === "dashboard" && supportsUltra(id));
    const epoch = React.useSyncExternalStore(rendering.subscribe, rendering.getEpoch, rendering.getEpoch);
    React.useEffect(() => {
        const element = root.current;
        const theme = DASHBOARD_THEMES.find(theme => theme.id === id);
        const render = graphics.id === "ultra" ? theme?.ultraRender ?? theme?.render : theme?.render;
        if (!element || !render || controller.getActiveThemeId() !== id) return;
        const mount = () => {
            if (!element.isConnected || rendering.getEpoch() !== epoch || controller.getActiveThemeId() !== id) return;
            return rendering.attach(render, { root: element, surface, graphics, reducedMotion });
        };
        const win = element.ownerDocument.defaultView;
        return graphics.id === "ultra" && win ? afterSurfacePaint(win, mount) : mount();
    }, [id, surface, graphics, reducedMotion, epoch]);
    return root;
}

const custom = createThemeSDK({
    register: theme => controller.registerTheme(theme),
    catalogue: () => controller.getCatalogue(),
    active: () => controller.getSnapshot(),
    restore(id) {
        if (!rendering.isRunning() || getAccountAppearance().theme !== id
            || controller.getSnapshot() !== DEFAULT_DASHBOARD_THEME_ID) return;
        try { selectDashboardTheme(id); }
        catch (error) { console.warn("[QuestUI] Could not restore registered theme.", error); }
    }
}, (id, css) => prepareScopedThemeCSS(".quest-ui-theme-" + id, css));

export const themeSDK = custom.api;

export function useDashboardThemeOptions() {
    return React.useSyncExternalStore(controller.subscribe, controller.getCatalogue, controller.getCatalogue);
}

export function useDashboardThemeId(): string {
    return React.useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
}

export const QUESTUI_THEME_ROOT_CLASS = "quest-ui-theme";

export function useDashboardThemeClassName(...classNames: Array<string | false | null | undefined>): string {
    return useSurfaceThemeClassName(false, ...classNames);
}

export function useSurfaceThemeId(homeSurface: boolean): string {
    const dashboardId = useDashboardThemeId();
    return homeSurface ? DEFAULT_DASHBOARD_THEME_ID : dashboardId;
}

export function useSurfaceThemeClassName(homeSurface: boolean, ...classNames: Array<string | false | null | undefined>): string {
    const id = useSurfaceThemeId(homeSurface);
    const graphicsClasses = useGraphicsRootClasses(!homeSurface && supportsUltra(id) && (classNames.includes("quest-ui-dashboard-shell") || classNames.includes("quest-ui-ultra-secondary")));
    return [QUESTUI_THEME_ROOT_CLASS, QUESTUI_THEME_ROOT_CLASS + "-" + id, homeSurface && "quest-ui-home-surface", ...graphicsClasses,
        ...classNames.filter(name => !homeSurface || name !== "quest-ui-ultra-secondary")]
        .filter((value): value is string => typeof value === "string" && value.length > 0)
        .join(" ");
}
