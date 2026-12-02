import type { DashboardThemeOption } from "./controller";

// Display-only entries: never register these with the theme controller or SDK.
const SEASONAL_PREVIEWS = Object.freeze([
    Object.freeze({ value: "christmas", label: "Christmas", disabled: true }),
    Object.freeze({ value: "fireworks", label: "Fireworks", disabled: true })
]);
export function withSeasonalThemePreviews(options: readonly DashboardThemeOption[]) {
    return [...options, ...SEASONAL_PREVIEWS.filter(preview => !options.some(option => option.value === preview.value))];
}
