/** A deliberately bounded emissive proxy, never a screenshot of the UI. */
export const CRT_FIELD_SIDE = 384;
export const CRT_TAIL_HALF_LIFE = .085;
export const CRT_FIELD_INTERVAL = .033;

export function crtFieldSize(width: number, height: number): readonly [number, number] {
    if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) return [0, 0];
    const scale = Math.min(1, CRT_FIELD_SIDE / Math.max(width, height));
    return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/** An artistic long-tail response, not a calibrated claim about P31. */
export function phosphorRetention(seconds: number): number {
    if (!Number.isFinite(seconds)) return 0;
    return 2 ** (-Math.max(0, seconds) / CRT_TAIL_HALF_LIFE);
}

const LINEAR = Uint8Array.from({ length: 256 }, (_, i) => {
    const s = i / 255;
    return Math.round(255 * (s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4));
});

export function encodeLinearEmission(source: Uint8ClampedArray, target: Uint8Array): void {
    if (source.length !== target.length || source.length % 4) throw Error("Invalid CRT emission buffer.");
    for (let i = 0; i < source.length; i += 4) {
        target[i] = LINEAR[source[i]];
        target[i + 1] = LINEAR[source[i + 1]];
        target[i + 2] = LINEAR[source[i + 2]];
        target[i + 3] = 255;
    }
}

/** Fold the outgoing steady emission into the residual field. Decay remains
 * continuous between source changes in GLSL; no frame-rate-dependent blend.
 * Max, rather than unbounded addition, prevents repeated redraws charging a
 * stationary phosphor above its source intensity. */
export function capturePhosphorTail(history: Float32Array, outgoing: Uint8Array, seconds: number): void {
    if (history.length !== outgoing.length || history.length % 4) throw Error("Invalid CRT history buffer.");
    const decay = phosphorRetention(seconds);
    for (let i = 0; i < history.length; i += 4) {
        for (let c = 0; c < 3; c++) history[i + c] = Math.max(history[i + c] * decay, outgoing[i + c]);
        history[i + 3] = 255;
    }
}

/** Quantize only for upload, never feed quantization back into the decay.
 * A one-bit residue must still vanish during repeated dirty-frame sampling. */
export function encodePhosphorTail(history: Float32Array, current: Uint8Array, target: Uint8Array): boolean {
    if (history.length !== current.length || history.length !== target.length || history.length % 4) throw Error("Invalid CRT tail buffer.");
    let residual = false;
    for (let i = 0; i < target.length; i += 4) {
        for (let c = 0; c < 3; c++) {
            const value = Math.round(history[i + c]);
            target[i + c] = value;
            residual ||= value > current[i + c];
        }
        target[i + 3] = 255;
    }
    return residual;
}
