import { TERMINAL_PANORAMA } from "../panoramaRaster";

const { columns, rows, pitch, dot } = TERMINAL_PANORAMA;
const width = columns * pitch, height = rows * pitch;

interface Pixel {
    x: number;
    y: number;
    color: number;
    phase: number;
    drift: number;
}

/** Read only the shared Max raster. Each particle represents one actual lit cell. */
export function cells(data: Uint8ClampedArray) {
    const pixels: Pixel[] = [];
    const rgba = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
    // Vary trajectories by artwork while keeping repeated hovers deterministic.
    let seed = 713;
    for (let i = 0; i < rgba.length; i += width * pitch + pitch * 7) seed = Math.imul(seed ^ rgba[i], 16777619);
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
        const offset = (y * width + x) * pitch;
        if (!data[offset * 4 + 3]) continue;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        pixels.push({ x, y, color: rgba[offset], phase: (seed & 65535) / 65536, drift: (seed >>> 16) / 32768 - 1 });
    }
    return pixels;
}

export function drawCells(out: Uint32Array, pixels: readonly Pixel[], t: number) {
    out.fill(0);
    for (const cell of pixels) {
        let { x, y } = cell;
        // Launch in staggered groups, then ease back to the exact Max grid.
        const local = Math.max(0, Math.min(1, (t - cell.phase * .085) / (.72 + .19 * Math.abs(cell.drift))));
        if (local > 0 && local < 1) {
            const spread = local < .28 ? 1 - (1 - local / .28) ** 3 : (1 + Math.cos(Math.PI * (local - .28) / .72)) / 2;
            const angle = cell.phase * Math.PI * 2 + cell.drift * local;
            const distance = (1 + cell.drift) * .5;
            x += Math.round(Math.cos(angle) * spread * (3 + 32 * distance));
            y += Math.round(Math.sin(angle) * spread * (2 + 15 * distance));
        }
        if (x < 0 || x >= columns || y < 0 || y >= rows) continue;
        const first = (y * width + x) * pitch;
        // Each phosphor occupies three adjacent pixels with a one-pixel gutter.
        for (let row = first; row < first + dot * width; row += width) {
            out[row] = out[row + 1] = out[row + 2] = cell.color;
        }
    }
}

export function bindPixelMotion(image: HTMLImageElement) {
    const card = image.closest<HTMLElement>(".quest-ui-card");
    const doc = image.ownerDocument, win = doc.defaultView;
    if (!card || !win) return;
    const reduced = win.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)");
    let frame = 0;
    let layer: HTMLCanvasElement | undefined;
    function stop() {
        win!.cancelAnimationFrame(frame);
        layer?.remove();
        layer = undefined;
        doc.removeEventListener("visibilitychange", stop);
        reduced.removeEventListener("change", stop);
    }
    function play(event: PointerEvent) {
        if (doc.hidden || reduced.matches || image.closest(".quest-ui-reduced-motion") || !image.naturalWidth || !image.isConnected) return;
        if (layer || event.pointerType !== "mouse" || event.buttons) return;
        const canvas = doc.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(image, 0, 0);
        const bitmap = ctx.getImageData(0, 0, width, height);
        const pixels = cells(bitmap.data);
        if (!pixels.length) return;
        const out = new Uint32Array(bitmap.data.buffer);
        layer = canvas;
        doc.addEventListener("visibilitychange", stop);
        reduced.addEventListener("change", stop);
        const start = win!.performance.now();
        function tick(now: number) {
            const t = Math.max(0, now - start) / 1250;
            if (t >= 1 || !image.isConnected || image.closest(".quest-ui-reduced-motion")) return stop();
            drawCells(out, pixels, t);
            ctx!.putImageData(bitmap, 0, 0);
            frame = win!.requestAnimationFrame(tick);
        }
        tick(start);
        image.after(canvas);
    }
    card.addEventListener("pointerenter", play);
    return () => {
        stop();
        card.removeEventListener("pointerenter", play);
    };
}
