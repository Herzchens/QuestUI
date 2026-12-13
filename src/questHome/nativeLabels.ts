// Message identities observed in the native Quest Home modules on both channels.
// Use Discord's own formatter instead of maintaining a translation dictionary.
export type HomeNativeLabelKind = "filter" | "sort" | "featured" | "nitro" | "overflow" | "accept" | "watch" | "launch" | "activityPlay" | "claim" | "reward" | "accepted" | "promo";
export type HomeNativeLabelMatcher = (kind: HomeNativeLabelKind, value: string) => boolean;
export type HomeNativeMessageReader = (hash: string, values?: Record<string, string | number>) => string | undefined;

const keys: Record<HomeNativeLabelKind, readonly string[]> = {
    filter: ["pEasFX", "UdhTtk"],
    sort: ["gBfXPZ", "K6oEu2", "IB22n3", "BB+2tX", "tZXJIS"],
    featured: ["Jt6u7B"],
    nitro: [],
    overflow: ["DEoVWZ"],
    accept: ["kUQLMJ", "l7E81v", "umdNin"],
    watch: ["/cXIc6", "I6JG46"],
    launch: ["CkUzLd", "+qoymD"],
    activityPlay: ["E4kW5O"],
    claim: ["cfY4PE"],
    reward: ["bAGFz3", "vTgCWx"],
    accepted: ["9KoPyB"],
    promo: ["LLLLPD", "hvVgAZ", "E4kW5O"]
};

function normalize(value: string): string {
    return value.normalize("NFKC").replace(/[\u200e\u200f\u061c\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim();
}

// Infer only the numeric placeholder from two genuinely formatted native
// messages. Never infer translated words or match an unanchored number.
function numericMessage(read: HomeNativeMessageReader, hash: string, name: string): ((value: string) => boolean) | undefined {
    const a = normalize(read(hash, { [name]: 1234567.89 }) ?? "");
    const b = normalize(read(hash, { [name]: 7654321.23 }) ?? "");
    if (!a || !b || a === b) return;
    let left = 0, right = 0;
    while (left < Math.min(a.length, b.length) && a[left] === b[left]) left++;
    while (right < Math.min(a.length, b.length) - left && a[a.length - right - 1] === b[b.length - right - 1]) right++;
    const prefix = a.slice(0, left), suffix = a.slice(a.length - right);
    const numeric = /^[\p{Nd}\p{Zs}.,'’\u066b\u066c]+$/u;
    const middle = (value: string) => value.slice(left, value.length - right);
    if ((!prefix && !suffix) || !numeric.test(middle(a)) || !numeric.test(middle(b))) return;
    return value => value.length > left + right && value.startsWith(prefix) && value.endsWith(suffix) && numeric.test(middle(value)) && /\p{Nd}/u.test(middle(value));
}

export function createHomeNativeLabelMatcher(read: HomeNativeMessageReader): HomeNativeLabelMatcher {
    const cache = new Map<HomeNativeLabelKind, (value: string) => boolean>();
    return (kind, raw) => {
        const value = normalize(raw);
        if (!value) return false;
        let match = cache.get(kind);
        if (!match) {
            const labels = new Set<string>();
            const add = (hash: string, values?: Record<string, string | number>) => {
                const text = read(hash, values);
                if (typeof text === "string" && text.trim() && text !== hash) labels.add(normalize(text));
            };
            for (const key of keys[kind]) add(key);
            if (kind === "sort") {
                // Formatting adds labels to the Set, so iterate a fixed snapshot.
                const selectedLabels = Array.from(labels);
                for (const selected of selectedLabels) add("lPlIMo", { selected });
            }
            if (kind === "filter") {
                for (let count = 0; count <= 32; count++) {
                    add("CEfkXl", { numSelectedFilters: count });
                    add("uaR4sI", { filterCount: count });
                }
            }
            const numbers = kind === "nitro" ? ["G+mKoo", "l2UfLG"].map(hash => numericMessage(read, hash, "bonusOrbMultiplier")) : [];
            match = text => labels.has(text) || numbers.some(test => test?.(text) === true);
            cache.set(kind, match);
        }
        return match(value);
    };
}
