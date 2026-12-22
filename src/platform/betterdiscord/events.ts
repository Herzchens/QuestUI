import { showToast } from "./toast";
import { createLogEvent, type EventInput, normalizePersistedEvent } from "../../eventLog/validation";
import { normalizeOrionCompanionEvent } from "../../orion/events";
import { getOrionEventCapabilitySource } from "../../orion/capabilities";
import { markQuestReloadSuccessful as noteReload } from "../../quests/reload/auto";
import { eventBelongsToAccount } from "../../eventLog/account";
import { queryMemoryEvents } from "../../eventLog/pagination";
import { invalidateMemoryPageSessions } from "../../eventLog/memoryPageSessions";
import type { EventLogEvent, EventLogQuery, EventLogSeverity } from "../../eventLog/types";
import { captureAccountSession, isCurrentAccountSession } from "./balanceHost";

const listeners = new Set<() => void>();
let owner: string | undefined;
let rows: EventLogEvent[] = [];
let retained: EventLogEvent[] = [];
let loaded = false;
const data = () => (globalThis as any).BdApi?.Data;
export function resetLog() {
    owner = undefined;
    rows = [];
    retained = [];
    loaded = false;
    invalidateMemoryPageSessions();
}
function current() {
    const session = captureAccountSession();
    const id = session?.accountId;
    if (owner !== id) {
        resetLog();
        owner = id;
    }
    if (!session || !id || loaded) return id;
    try {
        const saved = data().load("QuestUI", "events-" + id);
        if (saved != null && !Array.isArray(saved)) return id;
        const restored: EventLogEvent[] = [];
        const other: EventLogEvent[] = [];
        for (const raw of saved ?? []) {
            const event = normalizePersistedEvent(raw);
            if (event) (eventBelongsToAccount(event, id) ? restored : other).push(event);
        }
        if (owner !== id || !isCurrentAccountSession(session)) return undefined;
        // A transient read error can leave newer, memory-only entries.
        rows = [...rows, ...restored].slice(0, 300);
        retained = other;
        loaded = true;
        invalidateMemoryPageSessions();
    } catch { /* Retry on the next access. Never overwrite unread history. */ }
    return owner === id && isCurrentAccountSession(session) ? id : undefined;
}
function notify() {
    invalidateMemoryPageSessions();
    for (const fn of Array.from(listeners)) {
        try { fn(); } catch { /* One closed view must not interrupt the others. */ }
    }
}
function append(event: EventLogEvent) {
    if (!owner || event.accountId !== owner || captureAccountSession()?.accountId !== owner) return;
    rows = [event, ...rows.slice(0, 299)];
    if (loaded) {
        try { data().save("QuestUI", "events-" + owner, [...rows, ...retained]); }
        catch { console.warn("[QuestUI] Event Log is available in memory only."); }
    }
    notify();
}
export function record(eventCode: string, summary: string, message: string, severity: EventLogSeverity = "info", questId?: string) {
    recordQuestUIEvent({ eventCode, summary, severity, category: questId ? "quest" : "runtime",
        detail: { message }, quest: questId ? { id: questId } : null });
}
export function subscribeEventLog(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}
export async function queryEventLog(q: EventLogQuery) {
    const id = current();
    if (!id || (q.accountId != null && q.accountId !== id)) return { events: [], total: 0, hasMore: false };
    return queryMemoryEvents(rows.filter(e => !(e.source === "questui" && e.eventCode === "dashboard.opened")), {
        ...q, currentAccountId: id, accountId: id, includeLegacy: false
    });
}
export async function clearEventLog(session: unknown) {
    const id = current();
    if (!id || !isCurrentAccountSession(session)) throw new Error("Account changed");
    if (!loaded) throw new Error("Event Log storage could not be read.");
    data().save("QuestUI", "events-" + id, [...retained]);
    if (owner !== id || !isCurrentAccountSession(session)) throw new Error("Account changed");
    rows = [];
    notify();
}
export async function getEventLogInfo() {
    current();
    return { size: new Blob([JSON.stringify(rows)]).size };
}
export async function openEventLogFolder() {
    const api = (globalThis as any).BdApi;
    const folder = api.Plugins?.folder;
    if (!folder) return showToast({ text: "BetterDiscord plugin folder unavailable." });
    try {
        const error = await require("electron").shell.openPath(folder);
        if (error) throw new Error(error);
    } catch {
        api.UI.alert("QuestUI Event Log", "Logs are stored in QuestUI.config.json in " + folder);
    }
}

openEventLogFolder.supportsFolder = true;

let reload: (() => void) | undefined;
export function bindReload(fn?: () => void) { reload = fn; }
export function markQuestReloadSuccessful(_: number, session: unknown) {
    if (isCurrentAccountSession(session)) { void noteReload(_, session as any); reload?.(); }
}
export function recordQuestUIEvent(input: EventInput) {
    const id = current();
    if (!id) return;
    const event = createLogEvent(input, crypto.randomUUID(), id, () => null);
    if (event.accountId !== id) return;
    append(event);
    return event;
}

export function watchOrionEvents() {
    let active: ReturnType<typeof getOrionEventCapabilitySource> = null;
    let session: ReturnType<typeof captureAccountSession> = null;
    let unsubscribe: (() => void) | null = null;
    function detach() {
        active = null;
        try { unsubscribe?.(); } catch { /* Companion was unloaded. */ }
        unsubscribe = null;
    }
    function sync() {
        const account = captureAccountSession();
        const source = account && getOrionEventCapabilitySource();
        if (session === account && active?.identity === source?.identity && active?.method === source?.method) return;
        detach();
        session = account;
        if (!source || !account) return;
        active = source;
        try {
            unsubscribe = source.subscribe(raw => {
                if (active !== source || !unsubscribe || !isCurrentAccountSession(account)) return;
                const event = normalizeOrionCompanionEvent(raw);
                if (!event || current() !== account.accountId) return;
                const row = normalizePersistedEvent({ ...event, id: crypto.randomUUID(), schemaVersion: 1,
                    accountId: account.accountId, source: "orion", captureSource: "orion-api" });
                if (!row) return;
                append(row);
            });
        } catch { /* Retry only when companion identity or account changes. */ }
    }
    sync();
    const timer = setInterval(sync, 1000);
    return () => { clearInterval(timer); detach(); };
}
