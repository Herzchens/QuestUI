export const GRAPHICS_PRESETS = [
    { name: "Low", subtitle: "Performance" },
    { name: "Medium", subtitle: "Balanced" },
    { name: "High", subtitle: "High Quality" },
    { name: "Max", subtitle: "Maximum Quality" },
    { name: "Ultra", subtitle: "Coming Soon" }
] as const;

export const MAX_GRAPHICS_INDEX = 4;
/** Only approved built-in themes may apply Ultra. */
export function supportsUltra(theme: unknown): boolean { return theme === "default" || theme === "liquid-glass" || theme === "obsidian" || theme === "sakura" || theme === "terminal" || theme === "origami" || theme === "christmas"; }
export function effectiveGraphicsIndex(quality: number, ultraAvailable: boolean): number {
    return quality === 4 && !ultraAvailable ? 3 : quality;
}
export interface GraphicsPreference { quality: number; reduceMotion: boolean; light: boolean; }

export function readGraphicsPreference(value: unknown): GraphicsPreference {
    if (value === "light") return { quality: 0, reduceMotion: true, light: true };
    if (typeof value === "string" && /^[0-4](?::reduced)?$/.test(value)) {
        return { quality: Number(value[0]), reduceMotion: value.endsWith(":reduced"), light: false };
    }
    return { quality: 3, reduceMotion: false, light: false };
}

export function writeGraphicsPreference(value: GraphicsPreference): string {
    if (value.light && value.quality === 0 && value.reduceMotion) return "light";
    const quality = Number.isInteger(value.quality) && value.quality >= 0 && value.quality <= MAX_GRAPHICS_INDEX ? value.quality : 3;
    return String(quality) + (value.reduceMotion ? ":reduced" : "");
}

export function selectGraphicsQuality(value: GraphicsPreference, index: number, ultraAvailable = false): GraphicsPreference {
    if (!Number.isInteger(index) || index < 0 || index > (ultraAvailable ? MAX_GRAPHICS_INDEX : 3)) return value.light ? { ...value, light: false } : value;
    return { quality: index, reduceMotion: index === MAX_GRAPHICS_INDEX ? false : value.reduceMotion, light: false };
}

export function toggleGraphicsLight(value: GraphicsPreference): GraphicsPreference {
    return { quality: 0, reduceMotion: !value.light, light: !value.light };
}

export function isGraphicsMotionLocked(value: GraphicsPreference, ultraAvailable = false): boolean {
    return effectiveGraphicsIndex(value.quality, ultraAvailable) === MAX_GRAPHICS_INDEX;
}

export function normalizeGraphicsMotion(value: GraphicsPreference, ultraAvailable = false): GraphicsPreference {
    return isGraphicsMotionLocked(value, ultraAvailable) && value.reduceMotion ? { ...value, reduceMotion: false } : value;
}

export function toggleGraphicsMotion(value: GraphicsPreference, ultraAvailable = false): GraphicsPreference {
    if (isGraphicsMotionLocked(value, ultraAvailable)) return normalizeGraphicsMotion(value, ultraAvailable);
    return { quality: value.quality, reduceMotion: !value.reduceMotion, light: false };
}

export function graphicsPointerIndex(x: number, width: number, inset = 14): number {
    if (!Number.isFinite(x) || !Number.isFinite(width) || width <= inset * 2) return -1;
    return Math.max(0, Math.min(4, Math.round((x - inset) / (width - inset * 2) * 4)));
}

/** Unsupported themes can inspect Ultra without changing stored quality. */
export function chooseGraphicsDetent(value: GraphicsPreference, index: number, ultraAvailable = false): { preference: GraphicsPreference; preview: boolean; } {
    return { preference: selectGraphicsQuality(value, index, ultraAvailable), preview: index === 4 && !ultraAvailable };
}

export function showReducedGraphicsSubtitle(value: GraphicsPreference, preview: boolean): boolean {
    return value.reduceMotion && !value.light && !preview;
}

export function graphicsKeyboardDetent(index: number, key: string): number | null {
    if (key === "Home") return 0;
    if (key === "End") return 4;
    if (key === "ArrowLeft" || key === "ArrowDown") return Math.max(0, index - 1);
    if (key === "ArrowRight" || key === "ArrowUp") return Math.min(4, index + 1);
    return null;
}
