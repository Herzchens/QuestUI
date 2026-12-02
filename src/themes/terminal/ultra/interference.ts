/** Single-event lottery driven by the owned renderer clock, not timers or
 * random draws per frame. The renderer clock pauses while hidden. */
export type InterferenceKind = 1 | 2 | 3 | 4 | 5;
export interface InterferenceEvent {
    readonly kind: InterferenceKind;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly seed: number;
    readonly direction: number;
    readonly strength: number;
    readonly start: number;
    readonly duration: number;
}

export const INTERFERENCE_INTERVAL = [3, 8] as const;
const clamp01 = (n: number) => Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;

/** 55% quiet, 20% static, 12% sparkle, 8% tear, 4% edge, 1% sync.
 * A sync event is also local, never a full-screen luminance flash. */
export function interferenceKind(roll: number): InterferenceKind | 0 {
    const r = clamp01(roll);
    return r < .55 ? 0 : r < .75 ? 1 : r < .87 ? 2 : r < .95 ? 3 : r < .99 ? 4 : 5;
}

export function interferenceEnvelope(event: InterferenceEvent, now: number): number {
    if (!Number.isFinite(now) || now <= event.start || now >= event.start + event.duration) return 0;
    const t = (now - event.start) / event.duration;
    // One eased rise/fall; no strobing or repeated contrast reversal.
    const ease = (v: number) => v * v * (3 - 2 * v);
    return event.strength * ease(Math.min(1, t / .22)) * ease(Math.min(1, (1 - t) / .45));
}

export function createInterferenceLottery(random: () => number = Math.random) {
    const sample = () => clamp01(random());
    const range = (min: number, max: number) => min + (max - min) * sample();
    let next = Infinity, last = -Infinity;
    let event: InterferenceEvent | null = null;
    function reset() { next = Infinity; last = -Infinity; event = null; }
    function update(now: number): InterferenceEvent | null {
        if (!Number.isFinite(now)) { reset(); return null; }
        if (now < last) reset();
        last = now;
        if (event && now >= event.start + event.duration) event = null;
        if (next === Infinity) { next = now + range(...INTERFERENCE_INTERVAL); return null; }
        if (now < next) return event;
        // At most one draw, even after a large time discontinuity.
        const kind = interferenceKind(sample());
        next = now + range(...INTERFERENCE_INTERVAL);
        if (event || !kind) return event;
        // Coordinates are in optical UV (bottom-up). Prefer artwork, HUD,
        // status column and edges; no dependence on private Quest content.
        const zone = sample();
        let x: number, y: number;
        if (kind === 4 || zone >= .90) {
            x = sample() < .5 ? range(.015, .055) : range(.945, .985);
            y = range(.12, .88);
        } else if (zone < .24) {
            x = range(.24, .88); y = range(.82, .95);
        } else if (zone < .78) {
            x = range(.30, .74); y = range(.10, .72);
        } else {
            x = range(.80, .94); y = range(.10, .74);
        }
        const spec = {
            1: [70, 150, 16, 34, .40, .70, .90],
            2: [40, 95, 22, 45, .45, .75, .82],
            3: [135, 270, 7, 15, .35, .60, .98],
            4: [22, 45, 60, 120, .60, .95, .90],
            5: [150, 290, 15, 30, .50, .90, 1]
        }[kind];
        event = {
            kind, x, y,
            width: range(spec[0], spec[1]), height: range(spec[2], spec[3]),
            duration: range(spec[4], spec[5]), strength: spec[6],
            seed: range(1, 4096), direction: sample() < .5 ? -1 : 1,
            start: now
        };
        return event;
    }
    return { update, reset };
}

/** Exponential ease for the hover channel, independent of refresh rate. */
export function interferenceHover(previous: number, active: boolean, delta: number): number {
    const dt = Number.isFinite(delta) ? Math.max(0, Math.min(.1, delta)) : 0;
    return clamp01(previous + ((active ? 1 : 0) - previous) * (1 - Math.exp(-dt / (active ? .055 : .13))));
}
