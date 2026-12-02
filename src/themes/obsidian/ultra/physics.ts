/** Bounded, time-based cosmetic response. No quest state, DOM or timers. */
export interface EnergyImpulse {
    readonly startedAt: number;
    readonly strength: number;
}
/** CPU reference for shader pulse tests. Travels in graph-hop order, not across empty stone. Distance is
 * normalized per authored material; callers may calibrate speed per variant. */
export function fracturePulse(travel: number, connected: boolean, age: number, reducedMotion: boolean): number {
    if (reducedMotion || !connected || !Number.isFinite(travel) || !Number.isFinite(age)
        || travel < 0 || travel > 1 || age < 0 || age >= 1.6) return 0;
    const phase = age / 1.1;
    const delta = (travel - phase) / .085;
    return Math.exp(-delta * delta) * Math.exp(-1.35 * age) * (1 - Math.max(0, (age - 1.1) / .5));
}
