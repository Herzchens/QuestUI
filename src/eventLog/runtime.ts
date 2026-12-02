import type { PluginNative } from "@utils/types";
import { sanitizeDiagnosticDetail, validDiagnosticTimestamp } from "./redaction";
import { UserStore } from "@webpack/common";

import { collectEventAccountUsernames, eventBelongsToAccount, eventMatchesAccountScopes, eventVisibleForAccount, normalizeEventAccountId } from "./account";
import {
    classifyConsoleEvent,
    consoleArgsToText,
    consoleEventSource,
    eventSearchText,
    inferEventCategory,
    sanitizeEventText,
    severityRank
} from "./logic";
import type {
    EventLogCategory,
    EventLogEvent,
    EventLogQuery,
    EventLogQueryResult,
    EventLogSource,
    EventLogSeverity,
    EventLogQuestRef
} from "./types";
import { getOrionEventCapabilitySource } from "../orion/capabilities";
import {
    findOrionConsoleShadowMatch,
    normalizeOrionCompanionEvent,
    type NormalizedOrionEvent,
    type OrionConsoleShadowCandidate
} from "../orion/events";
import { getOrionIntegrationHealth } from "../orion/integration";
import { notificationCenterPresentation } from "../notifications/centerLogic";
import { matchesNotificationFilter, normalizeNotificationFilter } from "./notificationFilter";
import { readQuestByIdentity } from "../quests/data";
import { captureQuestEventRef } from "../quests/presentation";
import { normalizeQuestPresentationMetadata } from "../quests/presentationLogic";
import { isCurrentAccountSession, type AccountSession } from "../plugin/accountSession";
import { invalidateMemoryPageSessions } from "./memoryPageSessions";

const Native = !IS_WEB
    ? VencordNative.pluginHelpers.QuestUI as PluginNative<typeof import("./native")>
    : null;

const memoryEvents: EventLogEvent[] = [];
const listeners = new Set<() => void>();
const consoleLevels = ["log", "info", "warn", "error", "debug"] as const;
type ConsoleLevel = typeof consoleLevels[number];
type ConsoleMethod = (...args: any[]) => void;
const originals = new Map<ConsoleLevel, ConsoleMethod>();
const wrappers = new Map<ConsoleLevel, ConsoleMethod>();
let captureStarted = false;

const ORION_SHADOW_DELAY_MS = 75;
const ORION_SHADOW_MATCH_WINDOW_MS = 250;
const ORION_REBIND_INTERVAL_MS = 1000;
type PendingOrionConsole = OrionConsoleShadowCandidate & {
    accountId: string | null;
    accountUsername: string | null;
    classified: ReturnType<typeof classifyConsoleEvent>;
};
const pendingOrionConsole = new Map<number, PendingOrionConsole>();
const MAX_PENDING_CONSOLE_SHADOWS = 256;
let pendingConsoleTimer: ReturnType<typeof setTimeout> | null = null;
let nextOrionConsoleId = 0;
let orionEventIdentity: object | null = null;
let orionEventMethod: Function | null = null;
let orionEventUnsubscribe: (() => void) | null = null;
let orionEventGeneration = 0;
let orionRejectedIdentity: object | null = null;
let orionRejectedMethod: Function | null = null;
let orionRebindTimer: ReturnType<typeof setInterval> | null = null;
let watchedUserStore: any = null;
let onCurrentUserChanged: (() => void) | null = null;
let knownAccountId: string | null = null;
let knownAccountUsername: string | null = null;

function eventId(): string {
    try { return globalThis.crypto?.randomUUID?.() ?? `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`; }
    catch { return `evt-${Date.now()}-${Math.random().toString(16).slice(2)}`; }
}

function currentEventLogAccountId(): string | null {
    try { return normalizeEventAccountId(UserStore?.getCurrentUser?.()?.id); }
    catch { return null; }
}

function currentEventLogAccountUsername(): string | null {
    try {
        const username = UserStore?.getCurrentUser?.()?.username;
        return typeof username === "string" && username.trim()
            ? sanitizeEventText(username.trim(), 80)
            : null;
    } catch {
        return null;
    }
}

function notify(): void {
    for (const listener of [...listeners]) {
        try { listener(); } catch { /* Subscriber failure must not interrupt persistence. */ }
    }
}

export async function recordQuestUIEvent(input: {
    source?: EventLogSource;
    severity: EventLogSeverity;
    category?: EventLogCategory;
    eventCode: string;
    summary: string;
    quest?: EventLogQuestRef | null;
    detail?: Record<string, unknown> | null;
    captureSource?: EventLogEvent["captureSource"];
    timestamp?: number;
    accountId?: string | null;
    accountUsername?: string | null;
}): Promise<EventLogEvent> {
    const source = input.source ?? "questui";
    const eventCode = sanitizeEventText(input.eventCode, 120);
    const summary = sanitizeEventText(input.summary, 240);
    const suppliedTimestamp = input.timestamp;
    const currentAccountId = currentEventLogAccountId();
    const accountId = Object.prototype.hasOwnProperty.call(input, "accountId")
        ? normalizeEventAccountId(input.accountId)
        : currentAccountId;
    const accountUsername = Object.prototype.hasOwnProperty.call(input, "accountUsername")
        ? (typeof input.accountUsername === "string" && input.accountUsername.trim()
            ? sanitizeEventText(input.accountUsername.trim(), 80)
            : null)
        : accountId != null && accountId === currentAccountId
            ? currentEventLogAccountUsername()
            : null;
    const event: EventLogEvent = {
        schemaVersion: 1,
        id: eventId(),
        timestamp: validDiagnosticTimestamp(suppliedTimestamp) ? suppliedTimestamp : Date.now(),
        accountId,
        accountUsername,
        source,
        severity: input.severity,
        category: input.category ?? inferEventCategory({ source, eventCode, summary }),
        captureSource: input.captureSource ?? "questui",
        eventCode,
        summary,
        quest: input.quest ? {
            id: input.quest.id ? sanitizeEventText(input.quest.id, 120) : null,
            name: input.quest.name ? sanitizeEventText(input.quest.name, 240) : null,
            taskType: input.quest.taskType ? sanitizeEventText(input.quest.taskType, 120) : null,
            ...normalizeQuestPresentationMetadata({ ...input.quest })
        } : null,
        detail: sanitizeDiagnosticDetail(input.detail)
    };

    // Enrich only Center-eligible Quest events, and never consult another account's
    // current QuestStore for a delayed event. Existing action-time metadata wins.
    if (event.quest && accountId && accountId === currentAccountId && notificationCenterPresentation(event)
        && (!event.quest.rewardLabel || !event.quest.artworkDark || !event.quest.artworkLight)) {
        try {
            const quest = readQuestByIdentity(event.quest);
            if (quest) {
                const snapshot = captureQuestEventRef(quest, accountId);
                event.quest = {
                    ...normalizeQuestPresentationMetadata({ ...snapshot, ...event.quest }),
                    id: event.quest.id ?? snapshot.id,
                    name: event.quest.name ?? snapshot.name,
                    taskType: event.quest.taskType ?? snapshot.taskType
                };
            }
        } catch { }
    }

    memoryEvents.unshift(event);
    if (memoryEvents.length > 1000) memoryEvents.length = 1000;
    notify();

    if (Native) {
        try { await Native.appendEvent(JSON.stringify(event)); } catch { }
    }
    return event;
}

function memoryQuery(options: EventLogQuery): EventLogQueryResult {
    const query = options.query?.trim().toLowerCase() ?? "";
    const source = options.source ?? "all";
    const severity = options.severity ?? "all";
    const category = options.category ?? "all";
    const sort = options.sort ?? "newest";
    const limit = Math.max(1, Math.min(5000, options.limit ?? 200));
    const includeLegacy = options.includeLegacy !== false;
    const accountScope = options.accountScope == null || options.accountScope === "all"
        ? "all"
        : Array.isArray(options.accountScope) ? options.accountScope : [options.accountScope];
    const accountNames = collectEventAccountUsernames(memoryEvents);
    let events = memoryEvents.map(event => (
        event.accountId && !event.accountUsername && accountNames.has(event.accountId)
            ? { ...event, accountUsername: accountNames.get(event.accountId)! }
            : event
    ));
    if (options.accountId) events = events.filter(event => eventVisibleForAccount(event, options.accountId!, includeLegacy));
    if (accountScope !== "all") {
        events = events.filter(event => eventMatchesAccountScopes(event, options.currentAccountId, accountScope));
    }
    if (source !== "all") events = events.filter(event => event.source === source);
    if (severity !== "all") {
        const selectedSeverities = Array.isArray(severity) ? severity : [severity];
        events = events.filter(event => selectedSeverities.includes(event.severity));
    }
    if (category !== "all") {
        const selectedCategories = Array.isArray(category) ? category : [category];
        events = events.filter(event => selectedCategories.includes(inferEventCategory(event)));
    }
    const notificationFilter = normalizeNotificationFilter(options.notificationFilter);
    if (notificationFilter) events = events.filter(event => matchesNotificationFilter(event, notificationFilter));
    if (query) events = events.filter(event => eventSearchText(event).includes(query));
    if (sort === "oldest") events.sort((a, b) => a.timestamp - b.timestamp);
    else if (sort === "severity") events.sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || b.timestamp - a.timestamp);
    else events.sort((a, b) => b.timestamp - a.timestamp);
    return { events: events.slice(0, limit), total: events.length, hasMore: events.length > limit };
}

export async function queryEventLog(options: EventLogQuery): Promise<EventLogQueryResult> {
    const globalOptions: EventLogQuery = {
        ...options,
        includeLegacy: options.includeLegacy !== false
    };
    if (!Native) return memoryQuery(globalOptions);
    try { return await Native.queryEvents(globalOptions) as EventLogQueryResult; }
    catch (error) {
        if (String(error).includes("Event Log read capacity exceeded")) throw error;
        return memoryQuery(globalOptions);
    }
}

export async function clearEventLog(session: AccountSession | null): Promise<void> {
    const accountId = session?.accountId;
    if (!accountId || !isCurrentAccountSession(session)) {
        throw new Error("Discord account changed before Event Log clear.");
    }
    // Flush captured rows before submitting Clear. If storage fails, their
    // history remains intact. New rows after submission are not part of Clear.
    clearPendingOrionConsole(true, accountId);
    const cleared = new Set(memoryEvents.filter(event => eventBelongsToAccount(event, accountId)));
    if (Native) await Native.clearEvents(accountId);
    invalidateMemoryPageSessions();
    for (let index = memoryEvents.length - 1; index >= 0; index--) {
        if (cleared.has(memoryEvents[index])) memoryEvents.splice(index, 1);
    }
    notify();
}

export async function openEventLogFolder(): Promise<void> {
    if (!Native) return;
    try { await Native.openLogFolder(); } catch { }
}

export async function getEventLogInfo(): Promise<{ path: string; size: number; rejectedAppends?: number; }> {
    if (!Native) return { path: "Memory only", size: 0 };
    try { return await Native.getLogInfo(); }
    catch { return { path: "Unavailable", size: 0 }; }
}

export function subscribeEventLog(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

function recordClassifiedOrionConsole(candidate: PendingOrionConsole): void {
    const { classified } = candidate;
    void recordQuestUIEvent({
        source: "orion",
        severity: classified.severity,
        category: classified.category,
        eventCode: classified.eventCode,
        summary: classified.summary,
        quest: classified.questName ? { name: classified.questName } : null,
        detail: classified.detail,
        captureSource: "console-preview",
        timestamp: candidate.capturedAt,
        accountId: candidate.accountId,
        accountUsername: candidate.accountUsername
    });
}

function scheduleConsoleFlush(): void {
    if (pendingConsoleTimer != null) clearTimeout(pendingConsoleTimer);
    pendingConsoleTimer = null;
    if (!captureStarted || !pendingOrionConsole.size) return;
    const first = pendingOrionConsole.values().next().value;
    if (!first) return;
    const timer = setTimeout(() => {
        if (pendingConsoleTimer !== timer) return;
        pendingConsoleTimer = null;
        if (!captureStarted) return;
        const cutoff = Date.now() - ORION_SHADOW_DELAY_MS;
        for (const [id, candidate] of pendingOrionConsole) {
            if (candidate.capturedAt > cutoff) continue;
            pendingOrionConsole.delete(id);
            recordClassifiedOrionConsole(candidate);
        }
        scheduleConsoleFlush();
    }, Math.max(1, first.capturedAt + ORION_SHADOW_DELAY_MS - Date.now()));
    pendingConsoleTimer = timer;
}

function clearPendingOrionConsole(flush: boolean, accountId?: string): void {
    for (const [id, candidate] of pendingOrionConsole) {
        if (accountId != null && candidate.accountId !== accountId) continue;
        pendingOrionConsole.delete(id);
        if (flush) recordClassifiedOrionConsole(candidate);
    }
    scheduleConsoleFlush();
}

function queueOrionConsoleCandidate(level: ConsoleLevel, text: string): void {
    const classified = classifyConsoleEvent("orion", level, text);
    const id = ++nextOrionConsoleId;
    const capturedAt = Date.now();
    while (pendingOrionConsole.size >= MAX_PENDING_CONSOLE_SHADOWS) {
        const oldest = pendingOrionConsole.values().next().value;
        if (!oldest) break;
        pendingOrionConsole.delete(oldest.id);
        recordClassifiedOrionConsole(oldest);
    }
    pendingOrionConsole.set(id, {
        id,
        capturedAt,
        accountId: currentEventLogAccountId(),
        accountUsername: currentEventLogAccountUsername(),
        eventCode: classified.eventCode,
        severity: classified.severity,
        category: classified.category,
        questName: classified.questName ?? null,
        rawConsole: text,
        classified
    });
    if (pendingConsoleTimer == null) scheduleConsoleFlush();
}

function recordStructuredOrionEvent(event: NormalizedOrionEvent): void {
    const account = currentEventLogAccountId();
    const candidates = Array.from(pendingOrionConsole.values()).filter(candidate => candidate.accountId === account
        && Math.abs(candidate.capturedAt - event.timestamp) <= ORION_SHADOW_MATCH_WINDOW_MS);
    const matched = findOrionConsoleShadowMatch(event, candidates, ORION_SHADOW_MATCH_WINDOW_MS);
    if (matched) {
        pendingOrionConsole.delete(matched.id);
        if (!pendingOrionConsole.size) scheduleConsoleFlush();
    }

    void recordQuestUIEvent({
        source: "orion",
        severity: event.severity,
        category: event.category,
        eventCode: event.eventCode,
        summary: event.summary,
        quest: event.quest,
        detail: event.detail,
        captureSource: "orion-api",
        timestamp: event.timestamp
    });
}

function detachOrionEventSource(flushPending: boolean): void {
    orionEventGeneration++;
    const unsubscribe = orionEventUnsubscribe;
    orionEventUnsubscribe = null;
    orionEventIdentity = null;
    orionEventMethod = null;
    if (unsubscribe) {
        try { unsubscribe(); } catch { }
    }
    clearPendingOrionConsole(flushPending);
}

function refreshOrionEventSource(): void {
    if (!captureStarted) return;
    const source = getOrionEventCapabilitySource();

    if (!source) {
        if (orionEventIdentity || orionEventMethod || orionEventUnsubscribe) detachOrionEventSource(true);
        orionRejectedIdentity = null;
        orionRejectedMethod = null;
        return;
    }

    if (source.identity === orionEventIdentity && source.method === orionEventMethod && orionEventUnsubscribe) return;
    if (source.identity === orionRejectedIdentity && source.method === orionRejectedMethod) return;

    if (orionEventIdentity || orionEventMethod || orionEventUnsubscribe) detachOrionEventSource(true);
    const generation = ++orionEventGeneration;

    try {
        const unsubscribe = source.subscribe(rawEvent => {
            if (!captureStarted || generation !== orionEventGeneration) return;
            const normalized = normalizeOrionCompanionEvent(rawEvent);
            if (!normalized) return;
            recordStructuredOrionEvent(normalized);
        });
        if (typeof unsubscribe !== "function") {
            // A source without a real unsubscribe cannot be rebound safely. Invalidate its callback
            // and keep console fallback until the plugin or method identity changes.
            orionEventGeneration++;
            orionRejectedIdentity = source.identity;
            orionRejectedMethod = source.method;
            return;
        }
        orionEventIdentity = source.identity;
        orionEventMethod = source.method;
        orionEventUnsubscribe = unsubscribe;
        orionRejectedIdentity = null;
        orionRejectedMethod = null;
    } catch {
        orionEventGeneration++;
        orionRejectedIdentity = source.identity;
        orionRejectedMethod = source.method;
    }
}

function reconcileEventLogAccount(): void {
    if (!captureStarted) return;
    const current = currentEventLogAccountId();
    const currentUsername = currentEventLogAccountUsername();
    // A transient null is not an account transition. Preserve the last confirmed identity until
    // Discord publishes a different non-null user, matching Orion's own account watcher rule.
    if (current == null) return;
    if (knownAccountId == null) {
        knownAccountId = current;
        knownAccountUsername = currentUsername;
        notify();
        return;
    }
    if (current === knownAccountId) {
        if (currentUsername) knownAccountUsername = currentUsername;
        return;
    }

    const previousAccountId = knownAccountId;
    const previousAccountUsername = knownAccountUsername;
    knownAccountId = current;
    knownAccountUsername = currentUsername;

    // Flush old console shadows with the account captured alongside each shadow, then invalidate
    // the structured callback generation so an old subscription cannot survive the identity swap.
    if (orionEventIdentity || orionEventMethod || orionEventUnsubscribe) detachOrionEventSource(true);
    else clearPendingOrionConsole(true);
    refreshOrionEventSource();

    void recordQuestUIEvent({
        severity: "info",
        category: "diagnostic",
        eventCode: "QUESTUI_ACCOUNT_CHANGED",
        summary: "Discord account changed",
        detail: {
            message: "Event Log continues showing shared history across Discord accounts.",
            previousAccountId,
            previousAccountUsername
        },
        accountId: current,
        accountUsername: currentUsername
    });
}

function armAccountWatcher(): void {
    if (onCurrentUserChanged) return;
    knownAccountId = currentEventLogAccountId();
    knownAccountUsername = currentEventLogAccountUsername();
    const store = UserStore as any;
    if (typeof store?.addChangeListener !== "function") return;

    onCurrentUserChanged = reconcileEventLogAccount;
    watchedUserStore = store;
    watchedUserStore.addChangeListener(onCurrentUserChanged);
}

function disarmAccountWatcher(): void {
    if (onCurrentUserChanged && watchedUserStore) {
        try { watchedUserStore.removeChangeListener(onCurrentUserChanged); } catch { }
    }
    onCurrentUserChanged = null;
    watchedUserStore = null;
    knownAccountId = null;
    knownAccountUsername = null;
}

function captureConsole(level: ConsoleLevel, args: unknown[]): void {
    const source = consoleEventSource(args);
    if (!source) return;
    // Structured diagnostics are optional companion capabilities, not a raised hard minimum:
    // compatible older Orion builds keep this console fallback.
    if (source === "orion") {
        const health = getOrionIntegrationHealth(true);
        if (health.kind === "version-incompatible" || health.kind === "not-installed" || health.kind === "disabled") return;
        refreshOrionEventSource();
    }
    const text = consoleArgsToText(args);
    if (source === "orion" && orionEventUnsubscribe) {
        // Structured callbacks are delivered on Orion's next microtask. Keep the human console
        // line briefly as a shadow candidate so the structured twin can replace it without a
        // duplicate; unmatched human-only lines fall back after the deadline.
        queueOrionConsoleCandidate(level, text);
        return;
    }
    const classified = classifyConsoleEvent(source, level, text);
    void recordQuestUIEvent({
        source,
        severity: classified.severity,
        category: classified.category,
        eventCode: classified.eventCode,
        summary: classified.summary,
        quest: classified.questName ? { name: classified.questName } : null,
        detail: classified.detail,
        captureSource: "console-preview"
    });
}

export function startEventLogCapture(): void {
    if (captureStarted) return;
    captureStarted = true;

    for (const level of consoleLevels) {
        const original = console[level] as ConsoleMethod;
        const wrapper: ConsoleMethod = (...args: any[]) => {
            original.apply(console, args);
            if (!captureStarted || wrappers.get(level) !== wrapper) return;
            try { captureConsole(level, args); } catch { }
        };
        originals.set(level, original);
        wrappers.set(level, wrapper);
        (console as any)[level] = wrapper;
    }

    armAccountWatcher();
    refreshOrionEventSource();
    orionRebindTimer = setInterval(() => {
        reconcileEventLogAccount();
        refreshOrionEventSource();
    }, ORION_REBIND_INTERVAL_MS);

    void recordQuestUIEvent({
        severity: "info",
        category: "diagnostic",
        eventCode: "QUESTUI_EVENT_LOG_STARTED",
        summary: "Event Log started"
    });
}

export function stopEventLogCapture(): void {
    if (!captureStarted) return;
    captureStarted = false;
    invalidateMemoryPageSessions();
    if (orionRebindTimer != null) clearInterval(orionRebindTimer);
    orionRebindTimer = null;
    disarmAccountWatcher();
    detachOrionEventSource(false);
    orionRejectedIdentity = null;
    orionRejectedMethod = null;

    for (const level of consoleLevels) {
        const original = originals.get(level);
        const wrapper = wrappers.get(level);
        // Do not clobber a console wrapper installed by another plugin after QuestUI started.
        if (original && wrapper && (console as any)[level] === wrapper) (console as any)[level] = original;
    }
    originals.clear();
    wrappers.clear();
}
