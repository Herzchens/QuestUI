import { createSnapshotSource, type SnapshotTimer } from "../../quests/snapshotSource";
import { questStore, readBetterDiscordQuests, readPreviewAccountId, type BetterDiscordReadHost, type PreviewSnapshot } from "./readHost";

export const OFF: PreviewSnapshot = { kind: "unavailable", reason: "Enable QuestUI Preview to view Quests.", quests: [] };
const SWITCHED: PreviewSnapshot = { kind: "unavailable", reason: "Account changed. Open native Quest Home and press Refresh after it loads.", quests: [] };
const FAILED: PreviewSnapshot = { kind: "unavailable", reason: "BetterDiscord Quest API is unavailable.", quests: [] };
type UserStore = { addChangeListener?(listener: () => void): void; removeChangeListener?(listener: () => void): void; };
export function createPreviewSession(getHost: () => BetterDiscordReadHost, timer?: SnapshotTimer) {
    let running = false;
    let active = false;
    let generation = 0;
    let owner: string | null | undefined;
    let switched = false;
    let snapshot: PreviewSnapshot = OFF;
    let release: (() => void) | undefined;
    const listeners = new Set<() => void>();

    function publish(value: PreviewSnapshot) {
        snapshot = value;
        for (const listener of [...listeners]) {
            if (snapshot !== value) break;
            if (!listeners.has(listener)) continue;
            try { listener(); } catch { /* A view cannot prevent cleanup. */ }
        }
    }
    function read(manual = false): PreviewSnapshot | undefined {
        if (!running || !active || !listeners.size) return;
        const epoch = generation;
        try {
            const host = getHost();
            const id = readPreviewAccountId(host);
            if (owner !== undefined && id !== owner) {
                owner = id;
                switched = true;
                return SWITCHED;
            }
            owner = id;
            if (switched && !manual) return;
            if (manual) switched = false;
            const next = readBetterDiscordQuests(host);
            if (!running || !active || epoch !== generation) return;
            if (readPreviewAccountId(host) !== owner) {
                switched = true;
                return SWITCHED;
            }
            return next;
        } catch {
            if (running && active && epoch === generation) return FAILED;
        }
    }
    // UserStore invalidation remains synchronous even before the quest store hydrates.
    const source = createSnapshotSource(() => read(), () => {
        const store = questStore(getHost()) as UserStore | undefined;
        return store?.addChangeListener && store.removeChangeListener ? store as Required<UserStore> : null;
    }, 2000, () => publish(FAILED), timer);
    source.subscribe(value => { if (value) publish(value); });

    function deactivate() {
        generation++;
        active = false;
        const errors: unknown[] = [];
        try { source.stop(); } catch (error) { errors.push(error); }
        if (release) {
            try { release(); release = undefined; } catch (error) { errors.push(error); }
        }
        if (errors.length) throw new AggregateError(errors, "BetterDiscord preview cleanup failed.");
    }
    function activate() {
        if (!running || active || !listeners.size) return;
        if (release) deactivate();
        active = true;
        const epoch = ++generation;
        try {
            const store = getHost().Webpack.getStore("UserStore") as UserStore | undefined;
            if (store?.addChangeListener && store.removeChangeListener) {
                const observe = () => {
                    if (!active || epoch !== generation) return;
                    const next = read();
                    if (next) publish(next);
                };
                release = () => store.removeChangeListener!(observe);
                store.addChangeListener(observe);
            }
            if (!active || epoch !== generation || !running || !listeners.size) return;
            source.start();
        } catch (error) {
            try { deactivate(); }
            catch (cleanupError) { console.warn("[QuestUI] BetterDiscord preview cleanup failed.", cleanupError); }
            finally { publish(running ? FAILED : OFF); }
            console.warn("[QuestUI] BetterDiscord preview activation failed.", error);
        }
    }
    return {
        start() {
            if (running) return;
            running = true;
            activate();
        },
        stop() {
            running = false;
            try { deactivate(); } finally { publish(OFF); }
        },
        subscribe(listener: () => void) {
            listeners.add(listener);
            activate();
            return () => {
                listeners.delete(listener);
                if (!listeners.size) {
                    try { deactivate(); } finally { snapshot = OFF; }
                }
            };
        },
        getSnapshot: () => snapshot,
        isRunning: () => running,
        refresh() {
            if (!active) activate();
            const next = read(true);
            if (next) publish(next);
        }
    };
}
