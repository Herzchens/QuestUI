import { interferenceEnvelope, type InterferenceEvent } from "./interference";

const LAYER = "quest-ui-terminal-signal-band";
const PNG = "data:image/png;base64,";
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function artworkDisplacement(event: InterferenceEvent, now: number): number {
    const gain = interferenceEnvelope(event, now);
    if (!gain) return 0;
    const phase = clamp((now - event.start) / event.duration, 0, 1);
    // A sync error snaps sideways and settles, with one damped overshoot.
    const response = Math.exp(-phase * 1.45) * Math.cos(phase * 3.6);
    return event.direction * gain * response * (event.kind === 5 ? 64 : event.kind === 3 ? 54 : 24);
}

function localSource(image: HTMLImageElement): string | null {
    const src = image.currentSrc || image.src;
    return image.complete && image.naturalWidth > 0 && image.naturalWidth <= 896
        && image.naturalHeight > 0 && image.naturalHeight <= 128
        && src.startsWith(PNG) && src.length <= 1_048_576 ? src : null;
}

/** One short-lived strip of existing artwork, under native card content.
 * No screenshot, external fetch, new WebGL context or independent timer.
 * The source remains React-owned; never mutate, replace or move that image. */
export function createArtworkInterference(root: HTMLElement, defer: (dispose: () => void) => void) {
    const doc = root.ownerDocument;
    let last: InterferenceEvent | null = null;
    let layer: HTMLSpanElement | null = null, copy: HTMLImageElement | null = null;
    let original: HTMLImageElement | null = null, source = "";
    let region: readonly [number, number, number, number] | null = null;
    let closed = false;
    function cancel() {
        layer?.remove();
        if (copy) copy.removeAttribute("src");
        layer = copy = original = null;
        region = null;
        source = "";
    }
    function reset() { cancel(); last = null; }
    const scroll = () => cancel();
    root.addEventListener("scroll", scroll, true);
    doc.addEventListener("visibilitychange", reset);
    defer(() => {
        closed = true;
        reset();
        root.removeEventListener("scroll", scroll, true);
        doc.removeEventListener("visibilitychange", reset);
    });

    function select(event: InterferenceEvent, rect: DOMRectReadOnly) {
        const list = root.querySelector(".quest-ui-dashboard-content")?.getBoundingClientRect() ?? rect;
        const targetY = rect.bottom - event.y * rect.height;
        if (targetY < list.top || targetY > list.bottom) return;
        let best: HTMLImageElement | null = null, bestBounds: DOMRectReadOnly | null = null;
        let bestDistance = Infinity, bestSource = "";
        // Terminal only mounts raster images near the viewport. Walk their
        // geometry once per qualifying event, not once per frame.
        for (const image of root.querySelectorAll<HTMLImageElement>(".quest-ui-terminal-panorama > img")) {
            const src = localSource(image);
            if (!src) continue;
            const bounds = image.getBoundingClientRect();
            if (bounds.width < 150 || bounds.height < 36 || bounds.right <= rect.left || bounds.left >= rect.right) continue;
            const top = Math.max(bounds.top + 4, list.top + 3, rect.top + 3);
            const bottom = Math.min(bounds.bottom - 4, list.bottom - 3, rect.bottom - 3);
            if (bottom - top < 25) continue;
            const distance = Math.abs((top + bottom) / 2 - targetY);
            if (distance < bestDistance) { best = image; bestBounds = bounds; bestDistance = distance; bestSource = src; }
        }
        if (!best || !bestBounds || !best.parentElement) return;
        const b = bestBounds;
        const top = Math.max(b.top + 4, list.top + 3, rect.top + 3);
        const bottom = Math.min(b.bottom - 4, list.bottom - 3, rect.bottom - 3);
        const halfH = Math.min(event.kind === 5 ? 20 : event.kind === 3 ? 13 : 8, (bottom - top) / 3);
        const cy = clamp(targetY, top + halfH, bottom - halfH);
        const left = Math.max(b.left + b.width * .33, rect.left + 4);
        const right = Math.min(b.left + b.width * .79, rect.right - 4);
        if (right - left < 50) return;
        const clip = [cy - halfH - b.top, b.right - right, b.bottom - cy - halfH, left - b.left];
        layer = doc.createElement("span");
        layer.className = LAYER;
        layer.setAttribute("aria-hidden", "true");
        layer.style.clipPath = "inset(" + clip.map(v => Math.max(0, v).toFixed(2) + "px").join(" ") + ")";
        layer.style.opacity = "0";
        copy = doc.createElement("img");
        copy.alt = ""; copy.draggable = false;
        copy.src = bestSource;
        layer.append(copy);
        best.parentElement.append(layer);
        original = best; source = bestSource;
        region = [((left + right) / 2 - rect.left) / rect.width, (rect.bottom - cy) / rect.height, (right - left) / 2, halfH];
    }
    function update(event: InterferenceEvent | null, rect: DOMRectReadOnly, now: number): readonly [number, number, number, number] | null {
        if (closed) return null;
        if (event !== last) {
            cancel(); last = event;
            if (event && (event.kind === 1 || event.kind === 3 || event.kind === 5)) select(event, rect);
        }
        if (!event || !layer || !copy || !original || !region) return null;
        if (!root.contains(original) || layer.parentElement !== original.parentElement || localSource(original) !== source) { cancel(); return null; }
        if (!copy.complete || !copy.naturalWidth) return null;
        const gain = interferenceEnvelope(event, now);
        if (!gain && now >= event.start + event.duration) { cancel(); return null; }
        // Whole-pixel movement retains the artwork's native pixel grid.
        copy.style.transform = "translateX(" + Math.round(artworkDisplacement(event, now)) + "px)";
        layer.style.opacity = Math.min(.94, gain * 1.18).toFixed(3);
        return region;
    }
    return { update, cancel, reset };
}
