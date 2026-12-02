import { useEffect, useState } from "@webpack/common";
import { chooseSurfaceInk, composite, luminance, type SurfaceColor } from "./contrastLogic";

function sampleSurface(node: HTMLElement, includeOwnBackground = false) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    function parse(value: string): SurfaceColor | null {
        if (!context || !value || value.includes("var(") || !CSS.supports("color", value)) return null;
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = "transparent";
        context.fillStyle = value;
        context.fillRect(0, 0, 1, 1);
        const pixel = context.getImageData(0, 0, 1, 1).data;
        return [pixel[0], pixel[1], pixel[2], pixel[3] / 255];
    }
    const style = getComputedStyle(node);
    const nativeBackground = parse(style.getPropertyValue("--background-base-low").trim())
        ?? parse(style.getPropertyValue("--background-primary").trim());
    const nativeText = parse(style.getPropertyValue("--text-default").trim())
        ?? parse(style.getPropertyValue("--text-normal").trim());
    const fallback: SurfaceColor = nativeBackground?.[3] === 1 ? nativeBackground
        : nativeText && luminance(nativeText) < .18 ? [255, 255, 255, 1] : [0, 0, 0, 1];
    const layers: SurfaceColor[][] = [];
    let unknown = false, opaque = false;
    // Inspect the visible surface (including the node when requested) and
    // composite translucent colors; gradients use their actual computed stops.
    for (let ancestor = includeOwnBackground ? node : node.parentElement; ancestor && layers.length < 48; ancestor = ancestor.parentElement) {
        const computed = getComputedStyle(ancestor);
        const base = parse(computed.backgroundColor) ?? [0, 0, 0, 0] as const;
        const image = computed.backgroundImage;
        const stops = image === "none" ? [] : (image.match(/(?:rgb[a]?|hsl[a]?|color|lab|lch|oklab|oklch)\([^()]*\)/gi) ?? [])
            .map(parse).filter((color): color is SurfaceColor => color !== null);
        if (image !== "none" && (!stops.length || image.includes("url(") || image.includes("image-set("))) unknown = true;
        const layer = stops.length ? stops.map(stop => composite(stop, base)) : [base];
        layers.push(layer);
        if (layer.every(color => color[3] >= .999)) { opaque = true; break; }
    }
    let samples: SurfaceColor[] = [fallback];
    for (const layer of layers.reverse()) {
        const combined = layer.flatMap(top => samples.map(bottom => composite(top, bottom)));
        // Bound the work on nested custom gradients; retain luminance extremes.
        combined.sort((a, b) => luminance(a) - luminance(b));
        samples = combined.length <= 12 ? combined : [...combined.slice(0, 6), ...combined.slice(-6)];
    }
    const choice = chooseSurfaceInk(samples);
    return { ...choice, uncertain: unknown || !opaque };
}

export function useHomeContrast(includeOwnBackground = false) {
    const [node, setNode] = useState<HTMLDivElement | null>(null);
    useEffect(() => {
        if (!node) return;
        let frame = 0;
        const refresh = () => {
            frame = 0;
            try {
                const sample = sampleSurface(node, includeOwnBackground);
                if (!sample) return;
                const suffix = sample.ink;
                const set = (name: string, value: string) => {
                    if (node.style.getPropertyValue(name) !== value) node.style.setProperty(name, value);
                };
                set("--home-dock-ink", "var(--home-ink-" + suffix + ")");
                set("--home-dock-positive", "var(--home-positive-" + suffix + ")");
                set("--home-dock-warning", "var(--home-warning-" + suffix + ")");
                set("--home-dock-danger", "var(--home-danger-" + suffix + ")");
                set("--home-dock-shadow", sample.mixed || sample.uncertain ? "var(--home-ink-" + (suffix === "dark" ? "light" : "dark") + ")" : "transparent");
            } catch { /* Keep native foreground fallback when the DOM cannot be sampled. */ }
        };
        const schedule = () => { if (!frame) frame = requestAnimationFrame(refresh); };
        const observer = new MutationObserver(schedule);
        for (let ancestor = node.parentElement; ancestor; ancestor = ancestor.parentElement) observer.observe(ancestor, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
        if (document.head) observer.observe(document.head, { childList: true, subtree: true, characterData: true, attributes: true });
        const resize = new ResizeObserver(schedule);
        if (node.parentElement) resize.observe(node.parentElement);
        window.addEventListener("resize", schedule);
        refresh();
        return () => { observer.disconnect(); resize.disconnect(); window.removeEventListener("resize", schedule); if (frame) cancelAnimationFrame(frame); };
    }, [node, includeOwnBackground]);
    return setNode;
}
