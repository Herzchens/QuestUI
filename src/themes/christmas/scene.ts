export const CHRISTMAS_SCENES = [
    "village", "stag", "holly", "bow", "sleigh", "bells", "train", "candles", "gingerbread", "baubles"
] as const;

export type ChristmasScene = typeof CHRISTMAS_SCENES[number];

/** Prefer a stable scene per quest. Draw without replacement and keep even
 * the first choices of the next deck away from the previous six cards. */
export function christmasSceneSequence(ids: readonly string[]): ChristmasScene[] {
    const recent: ChristmasScene[] = [];
    const available = new Set<ChristmasScene>();
    return ids.map(id => {
        if (!available.size) for (const scene of CHRISTMAS_SCENES) available.add(scene);
        let hash = 2166136261;
        for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
        const choices = [...available].filter(scene => !recent.includes(scene));
        const scene = choices[(hash >>> 0) % choices.length];
        available.delete(scene);
        recent.push(scene);
        if (recent.length > 6) recent.shift();
        return scene;
    });
}
