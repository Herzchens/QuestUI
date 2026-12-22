import { supportsUltra } from "../dashboard/graphicsLogic";

/** Graphics capabilities are selected by surface, not by client mod. */
export function surfaceGraphicsOptions(id: string, home: boolean, names: readonly (string | false | null | undefined)[]) {
    return [!home && supportsUltra(id) && (names.includes("quest-ui-dashboard-shell") || names.includes("quest-ui-ultra-secondary")), id === "christmas" || id === "obsidian"] as const;
}

export const QUESTUI_THEME_ROOT_CLASS = "quest-ui-theme";

export function surfaceThemeClasses(id: string, homeSurface: boolean, graphicsClasses: readonly string[], classNames: readonly (string | false | null | undefined)[]): string {
    return [QUESTUI_THEME_ROOT_CLASS, QUESTUI_THEME_ROOT_CLASS + "-" + id, homeSurface && "quest-ui-home-surface", ...graphicsClasses,
        ...classNames.filter(name => !homeSurface || name !== "quest-ui-ultra-secondary")]
        .filter((value): value is string => typeof value === "string" && value.length > 0)
        .join(" ");
}
