import * as DataStore from "@api/DataStore";

import {
    ensureNotificationCenterAccount,
    normalizeNotificationCenterState,
    notificationCenterAccountState,
    updateNotificationCenterAccount,
    setNotificationCenterMode,
    type NotificationCenterType,
    type NotificationCenterMode,
    type NotificationCenterAccountState,
    type NotificationCenterState
} from "./centerLogic";

const DATA_STORE_KEY = "QuestUI:notification-center:v1";

const listeners = new Set<() => void>();
let cachedState: NotificationCenterState | null = null;
let loadPromise: Promise<NotificationCenterState> | null = null;
let writeChain: Promise<void> = Promise.resolve();

function notify(): void {
    for (const listener of [...listeners]) {
        try { listener(); } catch { /* Subscriber failure must not interrupt persistence. */ }
    }
}

async function loadState(): Promise<NotificationCenterState> {
    if (cachedState) return cachedState;
    if (loadPromise) return loadPromise;

    // An unavailable database is not an empty account history.
    // A later event/view can retry without inventing a read baseline.
    const pending = Promise.resolve().then(() => DataStore.get(DATA_STORE_KEY))
        .then(value => {
            const state = normalizeNotificationCenterState(value);
            cachedState = state;
            notify();
            return state;
        });
    loadPromise = pending;
    const release = () => { if (loadPromise === pending) loadPromise = null; };
    void pending.then(release, release);
    return pending;
}

export function preloadNotificationCenterState(): void {
    void loadState().catch(() => { /* A future view/event retries. */ });
}

export function subscribeNotificationCenterState(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function getNotificationCenterAccountState(accountId: string | null | undefined): NotificationCenterAccountState | null {
    if (!cachedState || !accountId) return null;
    return notificationCenterAccountState(cachedState, accountId);
}

async function persistMutation(mutator: (value: unknown) => NotificationCenterState): Promise<void> {
    await loadState();

    writeChain = writeChain.catch(() => { }).then(async () => {
        let committed: NotificationCenterState | undefined;
        try {
            // Vencord resolves update only after the transaction completes.
            // A redundant read-back can fail after a successful commit.
            await DataStore.update<NotificationCenterState>(DATA_STORE_KEY, stored => {
                committed = mutator(stored);
                return committed;
            });
            if (!committed) throw Error("Notification Center transaction returned no state.");
        } catch {
            throw new Error("QuestUI could not persist Notification Center state.");
        }
        cachedState = committed;
        notify();
    });

    return writeChain;
}

export async function ensureNotificationCenterAccountState(accountId: string, now = Date.now()): Promise<void> {
    const id = accountId.trim();
    if (!id) return;
    await loadState();
    if (notificationCenterAccountState(cachedState, id)) return;
    await persistMutation(value => ensureNotificationCenterAccount(value, id, now));
}

export async function markNotificationCenterAllRead(accountId: string, now = Date.now()): Promise<void> {
    const id = accountId.trim();
    if (!id) return;
    await persistMutation(value => updateNotificationCenterAccount(value, id, { readThrough: now }));
}

export async function markNotificationCenterAllUnread(accountId: string): Promise<void> {
    const id = accountId.trim();
    if (!id) return;
    await persistMutation(value => {
        const readThrough = notificationCenterAccountState(value, id)?.clearedThrough ?? 0;
        return updateNotificationCenterAccount(value, id, { readThrough });
    });
}

export async function clearNotificationCenter(accountId: string, now = Date.now()): Promise<void> {
    const id = accountId.trim();
    if (!id) return;
    await persistMutation(value => updateNotificationCenterAccount(value, id, {
        readThrough: now,
        clearedThrough: now
    }));
}

export async function saveNotificationCenterMode(accountId: string, type: NotificationCenterType, mode: NotificationCenterMode): Promise<void> {
    const id = accountId.trim();
    if (!id) return;
    await persistMutation(value => setNotificationCenterMode(value, id, type, mode));
}
