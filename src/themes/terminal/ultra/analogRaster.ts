// Standalone module: Vencord also embeds this exact source as a module worker.
export const ANALOG_SOURCE_SIDE = 56;
export const ANALOG_PANORAMA_SIZE = { columns: 224, rows: 32, pitch: 4 } as const;

/** Keep the original 896 x 128 allocation contract, but replace the Max
 * square-dot raster with a staggered RGB slot mask and reconstructed beam.
 * This operates on the owned local thumbnail, not on a screenshot of UI. */
const { columns, rows, pitch } = ANALOG_PANORAMA_SIZE;
const W = columns * pitch, H = rows * pitch;
const SLOT_WIDTH = 8;
const SLOTS = W / SLOT_WIDTH;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => {
    const v = i / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
});
const DISPLAY = Uint8Array.from({ length: 4097 }, (_, i) => {
    const v = i / 4096;
    return Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055));
});
const encode = (v: number) => DISPLAY[Math.round(clamp(v, 0, 1) * 4096)];

export function rasterAnalogPanorama(source: Uint8ClampedArray): Uint8ClampedArray {
    const side = ANALOG_SOURCE_SIDE;
    if (source.length !== side * side * 4) throw new RangeError("Invalid Terminal analog panorama source");
    // Linear, alpha-weighted interpolation prevents transparent black fringes.
    function sample(sx: number, sy: number): [number, number, number, number] {
        sx = clamp(sx - .5, 0, side - 1);
        sy = clamp(sy - .5, 0, side - 1);
        const x = Math.floor(sx), y = Math.floor(sy);
        const x1 = Math.min(side - 1, x + 1), y1 = Math.min(side - 1, y + 1);
        const fx = sx - x, fy = sy - y;
        const points = [(y * side + x) * 4, (y * side + x1) * 4, (y1 * side + x) * 4, (y1 * side + x1) * 4];
        const weights = [(1-fx)*(1-fy), fx*(1-fy), (1-fx)*fy, fx*fy];
        const result: [number, number, number, number] = [0,0,0,0];
        for (let i = 0; i < 4; i++) {
            const j = points[i], w = weights[i] * source[j + 3] / 255;
            result[3] += w;
            for (let c = 0; c < 3; c++) result[c] += LINEAR[source[j + c]] * w;
        }
        return result;
    }
    const out = new Uint8ClampedArray(W * H * 4);
    const cropHeight = side * rows / columns;
    const focalWidth = rows * 1.8, focalCenter = columns * .62;
    for (let y = 0; y < rows; y++) {
        // Alternating slots reproduce the stagger of a slot-mask tube.
        const stagger = (y & 1) * SLOT_WIDTH / 2;
        for (let slot = -1; slot < SLOTS; slot++) {
            const left = slot * SLOT_WIDTH + stagger;
            const x = clamp((left + SLOT_WIDTH / 2) / pitch, 0, columns);
            const ambient = sample(x * side / columns, (side - cropHeight) / 2 + (y + .5) * cropHeight / rows);
            const focalX = (x - focalCenter) / focalWidth + .5;
            const focalY = (y + .5 - rows / 2) / focalWidth + .5;
            const focal = sample(focalX * side, focalY * side);
            const edge = clamp((.5 - Math.abs(focalX - .5)) * 5, 0, 1);
            const blend = edge * edge * (3 - 2 * edge);
            const a = ambient[3] * (1 - blend) + focal[3] * blend;
            if (a <= .002) continue;
            const rgb = [0,1,2].map(c => (ambient[c] * (1-blend) + focal[c]*blend) / a);
            const light = .2126*rgb[0] + .7152*rgb[1] + .0722*rgb[2];
            if (light < .002) continue;
            // Bright input widens the scanline beam; dark input stays sharply
            // separated. There is a real black inter-slot gap, not a CSS grid.
            const sigma = .72 + .34 * Math.sqrt(light);
            const coverage = a * (.52 + .48 * Math.sqrt(light));
            const luminanceLift = 1.15 + .23 * blend;
            for (let dy = 0; dy < pitch; dy++) {
                const beam = Math.exp(-.5 * ((dy - 1.5) / sigma) ** 2);
                for (let dx = 0; dx < 6; dx++) {
                    const px = left + dx;
                    if (px < 0 || px >= W) continue;
                    const primary = Math.floor(dx / 2);
                    const offset = ((y*pitch+dy)*W+px)*4;
                    // A little cross-channel glass scatter keeps saturated
                    // artwork readable at ordinary desktop display scales.
                    for (let c = 0; c < 3; c++) {
                        out[offset+c] = encode(rgb[c] * luminanceLift * (c === primary ? 1.42 : .29));
                    }
                    out[offset+3] = Math.round(255 * coverage * beam * (dx % 2 ? .82 : 1));
                }
            }
        }
    }
    return out;
}

/** Local, already-processed thumbnail only. No network or DOM access. */
async function encodeAnalog(source: string): Promise<string> {
    const prefix = "data:image/png;base64,";
    if (!source.startsWith(prefix) || source.length > 65_536) throw Error("Invalid analog thumbnail");
    const bytes = Uint8Array.from(atob(source.slice(prefix.length)), c => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    try {
        if (bitmap.width !== ANALOG_SOURCE_SIDE || bitmap.height !== ANALOG_SOURCE_SIDE) throw Error("Invalid analog size");
        const canvas = new OffscreenCanvas(ANALOG_SOURCE_SIDE, ANALOG_SOURCE_SIDE);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) throw Error("Offscreen 2D unavailable");
        ctx.drawImage(bitmap, 0, 0);
        const raster = rasterAnalogPanorama(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
        canvas.width = W; canvas.height = H;
        const frame = ctx.createImageData(W, H);
        frame.data.set(raster); ctx.putImageData(frame, 0, 0);
        const blob = await canvas.convertToBlob({ type: "image/png" });
        const png = new Uint8Array(await blob.arrayBuffer());
        let binary = "";
        for (let i = 0; i < png.length; i += 8192) binary += String.fromCharCode(...png.subarray(i, i + 8192));
        return prefix + btoa(binary);
    } finally { bitmap.close(); }
}
if (typeof document === "undefined" && typeof OffscreenCanvas !== "undefined" && typeof globalThis.postMessage === "function") {
    const worker = globalThis as unknown as {
        onmessage: ((event: MessageEvent<{ id: number; input: string }>) => void) | null;
        postMessage(message: { id: number; value?: string }): void;
    };
    worker.onmessage = event => {
        const { id, input } = event.data;
        void encodeAnalog(input).then(value => worker.postMessage({ id, value }), () => worker.postMessage({ id }));
    };
}
