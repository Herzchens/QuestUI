import { React } from "@webpack/common";

import { supportsUltra } from "../dashboard/graphicsLogic";
import { useEffectiveReducedMotion, useGraphicsQualityPolicy } from "../graphics/runtime";
import type { DashboardTheme } from "./controller";
import { mountThemeSurface, type createThemeRendering, type ThemeSurface } from "./rendering";

/** One React renderer binding for both hosts. Hosts own style and account adapters only. */
export function useThemeSurfaceRuntime(
    rendering: ReturnType<typeof createThemeRendering>, themes: readonly DashboardTheme[], id: string,
    surface: ThemeSurface, isCurrent: (id: string, owner: unknown) => boolean, owner?: unknown
) {
    const root = React.useRef<HTMLDivElement>(null);
    const ultra = surface === "dashboard" && supportsUltra(id);
    const graphics = useGraphicsQualityPolicy(ultra);
    const reducedMotion = useEffectiveReducedMotion(ultra);
    const epoch = React.useSyncExternalStore(rendering.subscribe, rendering.getEpoch, rendering.getEpoch);
    React.useEffect(() => {
        const element = root.current;
        const theme = themes.find(value => value.id === id);
        const renderer = graphics.id === "ultra" ? theme?.ultraRender ?? theme?.render : theme?.render;
        if (!element || !renderer || !isCurrent(id, owner)) return;
        return mountThemeSurface(rendering, renderer, { root: element, surface, graphics, reducedMotion }, () => isCurrent(id, owner), epoch);
    }, [rendering, themes, id, surface, graphics, reducedMotion, epoch, isCurrent, owner]);
    return root;
}
