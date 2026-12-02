import type { PluginNative } from "@utils/types";
import { queryEventLog } from "./runtime";
import { getMemoryPageGeneration, memorySessions } from "./memoryPageSessions";
import {
    pageSortedEventLogEvents,
    sortEventLogEvents,
    type EventLogPageQuery,
    type EventLogPageResult
} from "./pagination";

const Native = !IS_WEB
    ? VencordNative.pluginHelpers.QuestUI as PluginNative<typeof import("./native")>
    : null;

let nextMemorySessionId = 0;

function normalizedSort(options: EventLogPageQuery): NonNullable<EventLogPageQuery["sort"]> {
    return options.sort === "oldest" || options.sort === "severity" ? options.sort : "newest";
}

function sessionSignature(options: EventLogPageQuery): string {
    return JSON.stringify([
        options.query?.trim().toLowerCase() ?? "",
        options.source ?? "all",
        options.severity ?? "all",
        options.category ?? "all",
        normalizedSort(options),
        options.accountScope ?? "all",
        options.currentAccountId ?? "",
        options.accountId ?? "",
        options.includeLegacy !== false,
        options.notificationFilter ?? null
    ]);
}

function rememberMemorySession(signature: string, sort: NonNullable<EventLogPageQuery["sort"]>, events: EventLogPageResult["events"]): string {
    const id = `memory-${Date.now().toString(36)}-${(++nextMemorySessionId).toString(36)}`;
    memorySessions.set(id, { signature, sort, events });
    return id;
}

async function memoryPage(options: EventLogPageQuery): Promise<EventLogPageResult> {
    const sort = normalizedSort(options);
    const signature = sessionSignature(options);
    let sessionId = typeof options.sessionId === "string" && options.sessionId ? options.sessionId : null;
    let session = sessionId ? memorySessions.get(sessionId) : undefined;

    if (sessionId && (!session || session.signature !== signature || session.sort !== sort)) {
        return { events: [], total: 0, hasMore: false, nextCursor: null, sessionId: null, stale: true };
    }

    if (!session) {
        const generation = getMemoryPageGeneration();
        const result = await queryEventLog({
            query: options.query,
            source: options.source,
            severity: options.severity,
            category: options.category,
            sort,
            limit: 5000,
            accountScope: options.accountScope,
            currentAccountId: options.currentAccountId,
            accountId: options.accountId,
            includeLegacy: options.includeLegacy,
            notificationFilter: options.notificationFilter
        });
        if (generation !== getMemoryPageGeneration()) {
            return { events: [], total: 0, hasMore: false, nextCursor: null, sessionId: null, stale: true };
        }
        const events = sortEventLogEvents(result.events, sort);
        sessionId = rememberMemorySession(signature, sort, events);
        session = memorySessions.get(sessionId)!;
    }

    const page = pageSortedEventLogEvents(session.events, sort, options.pageSize ?? 250, options.cursor);
    if (page.stale) {
        return { events: [], total: session.events.length, hasMore: false, nextCursor: null, sessionId, stale: true };
    }
    return {
        events: page.events,
        total: session.events.length,
        hasMore: page.hasMore,
        nextCursor: page.nextCursor,
        sessionId,
        stale: false
    };
}

export async function queryEventLogPage(options: EventLogPageQuery): Promise<EventLogPageResult> {
    const globalOptions: EventLogPageQuery = {
        ...options,
        includeLegacy: options.includeLegacy !== false
    };

    if (!Native) return memoryPage(globalOptions);
    try {
        return await Native.queryEventPage(globalOptions) as EventLogPageResult;
    } catch {
        // Desktop builds ship renderer and native helper together. Falling back to the legacy
        // 5,000-row query here would silently reintroduce incomplete history traversal.
        return { events: [], total: 0, hasMore: false, nextCursor: null, sessionId: null, stale: true };
    }
}

export async function releaseEventLogPageSession(sessionId: string | null): Promise<void> {
    if (!sessionId) return;
    if (!Native) memorySessions.delete(sessionId);
    else {
        try { await Native.releaseEventPageSession(sessionId); } catch { }
    }
}
