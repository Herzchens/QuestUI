import { QuestsStore } from "./actionHost";
import { react, resolveQuestArtwork } from "./cardHost";
import { preferences, usePreferences } from "./controls";
import { captureAccountSession } from "./balanceHost";
import { createServiceLifecycle } from "../../plugin/lifecycle";
import { useThemeSurfaceRuntime } from "../../themes/surfaceRuntime";
export { useGraphicsQualityPolicy } from "../../graphics/runtime";
import { DASHBOARD_THEMES } from "../../themes/registry";
import { createThemeRendering, type ThemeSurface } from "../../themes/rendering";
import type { PreviewSnapshot } from "./readHost";

export { resolveQuestArtwork };
const api = () => (globalThis as any).BdApi;
function store(name: string) {
    return new Proxy({}, { get(_, key) {
        const source = api()?.Webpack?.getStore?.(name);
        const value = source?.[key];
        return typeof value === "function" ? value.bind(source) : value;
    } });
}
export const LocaleStore = store("LocaleStore");
export const i18n = { get intl() { return api()?.Webpack.getByKeys?.("intl", "t")?.intl; } };
export const UserStore = store("UserStore");
export const UserProfileStore = store("UserProfileStore");
export const VirtualCurrencyStore = store("VirtualCurrencyStore");
export const ThemeStore = store("ThemeStore");
export function useStateFromStores(stores: any[], read: () => unknown) {
    const R = react();
    const [, update] = R.useReducer((n: number) => n + 1, 0);
    R.useEffect(() => {
        const active = [...new Set(stores)].filter(s => s?.addChangeListener && s.removeChangeListener);
        for (const source of active) source.addChangeListener(update);
        return () => { for (const source of active) source.removeChangeListener(update); };
    }, stores);
    return read();
}
export async function fetchUserProfile(id: string) {
    const webpack = api().Webpack;
    if (webpack.getStore("UserStore")?.getCurrentUser?.()?.id !== id) return;
    const fetch = webpack.getByStrings?.('"USER_PROFILE_FETCH_SUCCESS"', '"USER_PROFILE_FETCH_START"', "join_request_id", { searchExports: true });
    if (typeof fetch === "function") await fetch(id, {}, () => {});
}

type State = { snapshot: PreviewSnapshot; refresh(): void; };
let context: import("react").Context<State> | undefined;
export function dashboardContext() { return context ??= react().createContext<State>(null!); }
function useHost() { return react().useContext(dashboardContext()); }
export function useQuestSnapshot() {
    const { quests } = useHost().snapshot;
    return react().useMemo(() => quests.map(q => ({ ...q, rawQuest: QuestsStore.getQuest(q.id) ?? null })), [quests]);
}
export function useQuestOrbMultiplierState() { return useHost().snapshot; }
// Artwork services are session-owned just as in Vencord, not recreated per surface.
const rendering = createThemeRendering(error => console.warn("[QuestUI] Theme renderer failed.", error));
const themeLifecycle = createServiceLifecycle([
    ...DASHBOARD_THEMES.flatMap(theme => theme.services ?? []),
    { start: rendering.start, stop: rendering.stop }
]);
export const startThemeRuntime = themeLifecycle.start;
export const stopThemeRuntime = themeLifecycle.stop;
const isCurrentTheme = (id: string, owner: unknown) => themeLifecycle.isRunning() && preferences().id === id && captureAccountSession() === owner;
export function useThemeRenderingSurface(surface: ThemeSurface) {
    const { id } = usePreferences();
    return useThemeSurfaceRuntime(rendering, DASHBOARD_THEMES, id, surface, isCurrentTheme, captureAccountSession());
}

export const useSettings = () => undefined;
export const observeDashboardOpen = () => undefined;
