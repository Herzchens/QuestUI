type Store = {
    addChangeListener(listener: () => void): void;
    removeChangeListener(listener: () => void): void;
};

/** Start/stop is independent of React mounting, including surviving patched surfaces. */
export function createSnapshotSource<T>(read: () => T, getStore: () => Store | null | undefined, intervalMs: number, onReadError: (error: unknown) => void = () => {}) {
    type Listener = (value: T, force: boolean) => void;
    const listeners = new Set<Listener>();
    let enabled = false;
    let generation = 0;
    let timer: ReturnType<typeof setInterval> | undefined;
    let refreshInterval = intervalMs;
    let poll: (() => void) | undefined;
    type Binding = { store: Store; callback: () => void; active: boolean; };
    let binding: Binding | null = null;
    const retired = new Set<Binding>();
    let readFailed = false;

    function reportReadFailure(error: unknown) {
        if (readFailed) return;
        readFailed = true;
        try { onReadError(error); } catch { /* Diagnostic failure must not interrupt recovery. */ }
    }
    function readCurrent(): { value: T; } | null {
        try {
            const value = read();
            readFailed = false;
            return { value };
        } catch (error) {
            reportReadFailure(error);
            return null;
        }
    }

    function detach(entry = binding) {
        if (!entry) return;
        entry.active = false;
        if (binding === entry) binding = null;
        // Keep failed removals independently of the current live owner.
        try { entry.store.removeChangeListener(entry.callback); retired.delete(entry); }
        catch (error) { retired.add(entry); throw error; }
    }

    function retryRetired() {
        for (const entry of [...retired]) {
            try { detach(entry); } catch { /* retry at another lifecycle boundary */ }
        }
    }

    function deactivate() {
        generation++;
        readFailed = false;
        if (timer !== undefined) clearInterval(timer);
        timer = undefined;
        poll = undefined;
        retryRetired();
        detach();
        if (retired.size) throw new Error("Quest snapshot listener cleanup incomplete.");
    }

    function armTimer() {
        const callback = poll;
        if (!callback) return;
        const handle = setInterval(() => {
            if (timer === handle && poll === callback) callback();
        }, refreshInterval);
        timer = handle;
    }

    function activate() {
        if (!enabled || !listeners.size || timer !== undefined) return;
        const owner = ++generation;
        function refresh(force: boolean) {
            if (!enabled || generation !== owner || !listeners.size) return;
            retryRetired();
            if (!enabled || generation !== owner || !listeners.size) return;
            let nextStore: Store | null | undefined;
            try { nextStore = getStore(); } catch (error) { reportReadFailure(error); return; }
            if (!binding?.active || nextStore !== binding.store) {
                try { detach(); } catch { /* retry on the next poll */ }
                if (!enabled || generation !== owner || !listeners.size) return;
                if (!binding && !retired.size && nextStore && typeof nextStore.addChangeListener === "function") {
                    const entry: Binding = { store: nextStore, callback: () => {
                        if (entry.active && binding === entry) refresh(false);
                    }, active: false };
                    binding = entry;
                    try {
                        nextStore.addChangeListener(entry.callback);
                        if (enabled && generation === owner && binding === entry) entry.active = true;
                        else {
                            detach(entry);
                        }
                    } catch {
                        try { detach(entry); } catch { /* preserve the release record */ }
                    }
                }
            }
            if (!enabled || generation !== owner) return;
            const snapshot = readCurrent();
            if (!snapshot) return;
            for (const listener of Array.from(listeners)) {
                if (!enabled || generation !== owner) break;
                if (!listeners.has(listener)) continue;
                try { listener(snapshot.value, force); } catch { }
            }
        }
        poll = () => refresh(true);
        armTimer();
        refresh(true);
    }

    return {
        setIntervalMs(ms: number) {
            if (!Number.isFinite(ms) || ms <= 0 || ms === refreshInterval) return;
            refreshInterval = ms;
            if (timer !== undefined && poll) {
                clearInterval(timer);
                armTimer();
            }
        },
        start() { enabled = true; activate(); },
        stop() { enabled = false; deactivate(); },
        subscribe(listener: Listener) {
            listeners.add(listener);
            if (timer === undefined) activate();
            else if (enabled) {
                const snapshot = readCurrent();
                if (snapshot) try { listener(snapshot.value, true); } catch { /* one view cannot strand its subscription */ }
            }
            return () => {
                listeners.delete(listener);
                if (!listeners.size) {
                    try { deactivate(); } catch { /* retained for explicit stop or restart */ }
                }
            };
        }
    };
}
