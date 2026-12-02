import { createArtworkColorPool } from "../../artworkColorPool";
import { safeQuestArtworkUrl } from "../../../quests/presentationLogic";

export type GlassRgb = readonly [number, number, number];

export function sampleGlassArtwork(data: Uint8ClampedArray): GlassRgb | null {
    let r = 0, g = 0, b = 0, weight = 0;
    for (let i = 0; i + 3 < data.length; i += 4) {
        const a = data[i + 3] / 255;
        const hi = Math.max(data[i], data[i + 1], data[i + 2]);
        const lo = Math.min(data[i], data[i + 1], data[i + 2]);
        if (hi < 24 || (lo > 235 && hi - lo < 12)) continue;
        const w = a * (0.15 + (hi - lo) / 255) * (hi / 255);
        r += data[i] * w; g += data[i + 1] * w; b += data[i + 2] * w; weight += w;
    }
    const channel = (sum: number) => Math.max(0, Math.min(1, sum / weight / 255));
    return weight > 0 ? [channel(r), channel(g), channel(b)] : null;
}

// Only existing, validated Discord artwork URLs. CORS rejection is a normal
// unavailable sample, never an invitation to proxy or bypass the browser.
export function createGlassArtworkPool(doc: Document) {
    return createArtworkColorPool<GlassRgb>((source, signal) => new Promise(resolve => {
        const url = safeQuestArtworkUrl(source);
        if (!url || signal.aborted) { resolve(null); return; }
        const img = doc.createElement("img");
        let done = false;
        const finish = (color: GlassRgb | null) => {
            if (done) return;
            done = true;
            clearTimeout(timeout);
            signal.removeEventListener("abort", abort);
            img.onload = img.onerror = null;
            img.removeAttribute("src");
            resolve(color);
        };
        const abort = () => finish(null);
        const timeout = setTimeout(abort, 5000);
        signal.addEventListener("abort", abort, { once: true });
        img.crossOrigin = "anonymous";
        img.referrerPolicy = "no-referrer";
        img.onload = () => {
            try {
                const canvas = doc.createElement("canvas");
                canvas.width = canvas.height = 24;
                const ctx = canvas.getContext("2d", { willReadFrequently: true });
                if (!ctx) return finish(null);
                ctx.drawImage(img, 0, 0, 24, 24);
                finish(sampleGlassArtwork(ctx.getImageData(0, 0, 24, 24).data));
            } catch { finish(null); }
        };
        img.onerror = abort;
        try { img.src = url; } catch { finish(null); }
    }), 64, 4, 32);
}
