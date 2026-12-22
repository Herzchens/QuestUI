import { React } from "@webpack/common";

import { useAccountAppearance } from "../plugin/appearance";
import { effectiveReducedMotion, graphicsQualityPolicy, graphicsRootClasses } from "./policy";

const QUERY = "(prefers-reduced-motion: reduce)";
let media: MediaQueryList | undefined;
const listeners = new Set<() => void>();
function query(): MediaQueryList | undefined {
    if (!media && typeof window !== "undefined" && typeof window.matchMedia === "function") media = window.matchMedia(QUERY);
    return media;
}
function snapshot(): boolean { return query()?.matches ?? false; }
function notify() { for (const listener of [...listeners]) listener(); }
function subscribe(listener: () => void): () => void {
    const m = query();
    if (!m) return () => {};
    if (!listeners.size) m.addEventListener("change", notify);
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
        if (!listeners.size) m.removeEventListener("change", notify);
    };
}

export function useSystemReducedMotion(): boolean {
    return React.useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function useGraphicsQualityPolicy(ultraAvailable = false) {
    const { graphics: dashboardGraphicsPreference } = useAccountAppearance();
    return graphicsQualityPolicy(dashboardGraphicsPreference, ultraAvailable);
}

export function useEffectiveReducedMotion(ultraAvailable = false): boolean {
    const { graphics: dashboardGraphicsPreference } = useAccountAppearance();
    const system = useSystemReducedMotion();
    return effectiveReducedMotion(dashboardGraphicsPreference, system, ultraAvailable);
}

export function useGraphicsRootClasses(ultraAvailable = false, distinguishLight = false): string[] {
    const { graphics: dashboardGraphicsPreference } = useAccountAppearance();
    const system = useSystemReducedMotion();
    const classes = graphicsRootClasses(dashboardGraphicsPreference, system, ultraAvailable);
    if (distinguishLight && dashboardGraphicsPreference === "light") classes.push("quest-ui-quality-light");
    return classes;
}
