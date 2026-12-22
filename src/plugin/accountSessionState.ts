export interface AccountSession {
    readonly accountId: string;
    readonly generation: number;
}

/** Identity tokens never become valid again, even for an A -> B -> A transition. */
export function createAccountSessionTracker(readAccountId: () => string | null) {
    let active = false;
    let generation = 0;
    let observed: string | null = null;
    let session: AccountSession | null = null;

    function observe(): void {
        if (!active) return;
        const next = readAccountId();
        if (next === observed) return;
        observed = next;
        generation++;
        session = next == null ? null : { accountId: next, generation };
    }

    function start(): void {
        if (active) return;
        active = true;
        observe();
    }

    function stop(): void {
        active = false;
        generation++;
        observed = null;
        session = null;
    }

    function capture(): AccountSession | null {
        observe();
        return session;
    }

    return {
        start,
        stop,
        observe,
        capture,
        isCurrent: (expected: unknown): boolean => expected != null && capture() === expected
    };
}

interface AccountStore {
    getCurrentUser?(): { id?: unknown; } | null | undefined;
    addChangeListener?(listener: () => void): void;
    removeChangeListener?(listener: () => void): void;
}

/** Shared account identity and listener lifetime. The adapter only resolves the host store. */
export function createAccountSessionLifecycle(getStore: () => AccountStore | null | undefined) {
    const tracker = createAccountSessionTracker(() => {
        try {
            const id = getStore()?.getCurrentUser?.()?.id;
            return typeof id === "string" && id.trim() ? id : null;
        } catch { return null; }
    });
    let release: (() => void) | undefined;
    let active = false;
    function invalidate() {
        active = false;
        tracker.stop();
    }
    function stop() {
        invalidate();
        release?.();
        release = undefined;
    }
    function start() {
        if (active) return;
        if (release) stop();
        tracker.start();
        try {
            const store = getStore();
            if (store?.addChangeListener && store.removeChangeListener) {
                // Capture the original store, never resolve another store during cleanup.
                release = () => store.removeChangeListener!(tracker.observe);
                store.addChangeListener(tracker.observe);
            }
            tracker.observe();
            active = true;
        } catch (error) {
            try { stop(); }
            catch (cleanupError) { throw new AggregateError([error, cleanupError], "Account session startup cleanup failed."); }
            throw error;
        }
    }
    return { start, stop, invalidate, capture: tracker.capture, isCurrent: tracker.isCurrent };
}
