export type SurfaceColor = readonly [number, number, number, number];

export function composite(top: SurfaceColor, bottom: SurfaceColor): SurfaceColor {
    const alpha = top[3] + bottom[3] * (1 - top[3]);
    if (!alpha) return [0, 0, 0, 0];
    const channel = (i: number) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / alpha;
    return [channel(0), channel(1), channel(2), alpha];
}
export function luminance(color: SurfaceColor): number {
    const linear = (value: number) => {
        const n = Math.max(0, Math.min(255, value)) / 255;
        return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
    };
    return .2126 * linear(color[0]) + .7152 * linear(color[1]) + .0722 * linear(color[2]);
}
// Maximise the worst measured contrast, rather than using a theme-mode flag.
export function chooseSurfaceInk(samples: readonly SurfaceColor[]) {
    const values = samples.length ? samples.map(luminance) : [0];
    const dark = Math.min(...values.map(v => (v + .05) / .05));
    const light = Math.min(...values.map(v => 1.05 / (v + .05)));
    const ink = dark >= light ? "dark" : "light";
    const ratio = Math.max(dark, light);
    return { ink, ratio, mixed: ratio < 4.5 } as const;
}
