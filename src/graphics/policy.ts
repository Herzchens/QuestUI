import { effectiveGraphicsIndex, normalizeGraphicsMotion, readGraphicsPreference } from "../dashboard/graphicsLogic";

export type GraphicsQuality = "low" | "medium" | "high" | "max" | "ultra";
export interface GraphicsQualityPolicy {
    readonly id: GraphicsQuality;
    readonly ambientArtwork: boolean;
    readonly artworkColor: boolean;
    readonly prewarmLimit: number;
    readonly terminalPanorama: boolean;
    readonly sakuraOrnaments: boolean;
}

const PRESETS: readonly GraphicsQualityPolicy[] = Object.freeze([
    Object.freeze({ id: "low", ambientArtwork: false, artworkColor: false, prewarmLimit: 0, terminalPanorama: false, sakuraOrnaments: false } as const),
    Object.freeze({ id: "medium", ambientArtwork: true, artworkColor: true, prewarmLimit: 0, terminalPanorama: false, sakuraOrnaments: true } as const),
    Object.freeze({ id: "high", ambientArtwork: true, artworkColor: true, prewarmLimit: 64, terminalPanorama: true, sakuraOrnaments: true } as const),
    Object.freeze({ id: "max", ambientArtwork: true, artworkColor: true, prewarmLimit: 256, terminalPanorama: true, sakuraOrnaments: true } as const),
    Object.freeze({ id: "ultra", ambientArtwork: true, artworkColor: true, prewarmLimit: 256, terminalPanorama: true, sakuraOrnaments: true } as const)
]);

export function graphicsQualityPolicy(preference: unknown, ultraAvailable = false): GraphicsQualityPolicy {
    return PRESETS[effectiveGraphicsIndex(readGraphicsPreference(preference).quality, ultraAvailable)];
}

export function effectiveReducedMotion(preference: unknown, systemReduced: boolean, ultraAvailable = false): boolean {
    return normalizeGraphicsMotion(readGraphicsPreference(preference), ultraAvailable).reduceMotion || systemReduced;
}

export function graphicsRootClasses(preference: unknown, systemReduced: boolean, ultraAvailable = false): string[] {
    const quality = graphicsQualityPolicy(preference, ultraAvailable);
    return ["quest-ui-quality-" + quality.id, ...(effectiveReducedMotion(preference, systemReduced, ultraAvailable) ? ["quest-ui-reduced-motion"] : [])];
}

/** Avoid walking the entire catalogue when the selected budget is small. */
export function artworkPrewarmUrls<T>(items: Iterable<T>, resolve: (item: T) => string | null, limit: number): string[] {
    const result = new Set<string>();
    if (!Number.isInteger(limit) || limit <= 0) return [];
    for (const item of items) {
        const url = resolve(item);
        if (url) result.add(url);
        if (result.size >= limit) break;
    }
    return [...result];
}
