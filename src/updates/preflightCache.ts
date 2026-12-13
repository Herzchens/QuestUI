// Account-session identity (not account ID) prevents stale A -> B -> A results.
// Keep at most one entry per product per session. In-flight reads are shared
// across popout remounts, and old results never overwrite newer inspections.
type Entry<T> = { id: string; key: string; promise: Promise<T>; result?: T; expiresAt: number; };

export function createPreflightCache<Owner extends object, Product, T>(
    now: () => number = Date.now,
    ttlMs = 5 * 60_000
) {
    const sessions = new WeakMap<Owner, Map<Product, Entry<T>>>();
    function get(owner: Owner, product: Product, key: string, id: () => string, inspect: (id: string) => Promise<T>): Entry<T> {
        let entries = sessions.get(owner);
        if (!entries) sessions.set(owner, entries = new Map());
        const existing = entries.get(product);
        if (existing?.key === key && (existing.result === undefined || existing.expiresAt > now())) return existing;
        const entry: Entry<T> = { id: id(), key, promise: undefined!, expiresAt: 0 };
        entry.promise = Promise.resolve().then(() => inspect(entry.id)).then(result => {
            entry.result = result;
            entry.expiresAt = now() + ttlMs;
            return result;
        }, error => {
            if (entries.get(product) === entry) entries.delete(product);
            throw error;
        });
        entries.set(product, entry);
        return entry;
    }
    function invalidate(owner: Owner, product?: Product) {
        if (product === undefined) sessions.delete(owner);
        else sessions.get(owner)?.delete(product);
    }
    return { get, invalidate };
}
