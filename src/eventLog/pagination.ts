import { eventMatchesAccountScopes, eventVisibleForAccount } from "./account";
import { eventSearchText, inferEventCategory } from "./logic";
import { matchesNotificationFilter, normalizeNotificationFilter } from "./notificationFilter";
import type { EventLogQuery, EventLogCategory, EventLogAccountScope, EventLogEvent, EventLogNotificationFilter, EventLogSeverity, EventLogSort } from "./types";

export interface EventLogCursor {
    version: 1;
    sort: EventLogSort;
    timestamp: number;
    id: string;
    severity: EventLogSeverity;
    /** Offset is bound to the immutable page session; legacy cursors still work. */
    offset?: number;
}

export interface EventLogPageQuery {
    query?: string;
    source?: "all" | "orion" | "questui";
    severity?: "all" | EventLogSeverity | EventLogSeverity[];
    category?: "all" | "quest" | "runtime" | "network" | "diagnostic" | Array<"quest" | "runtime" | "network" | "diagnostic">;
    sort?: EventLogSort;
    pageSize?: number;
    cursor?: EventLogCursor | null;
    sessionId?: string | null;
    accountScope?: "all" | EventLogAccountScope | EventLogAccountScope[];
    currentAccountId?: string | null;
    accountId?: string;
    includeLegacy?: boolean;
    notificationFilter?: EventLogNotificationFilter;
}

export interface EventLogPageResult {
    events: EventLogEvent[];
    total: number;
    hasMore: boolean;
    nextCursor: EventLogCursor | null;
    sessionId: string | null;
    stale?: boolean;
}

function severityRank(severity: EventLogSeverity): number {
    if (severity === "error") return 0;
    if (severity === "warning") return 1;
    if (severity === "success") return 2;
    return 3;
}

function eventTimestamp(event: Pick<EventLogEvent, "timestamp">): number {
    const timestamp = Number(event.timestamp);
    return Number.isFinite(timestamp) ? timestamp : 0;
}

function eventId(event: Pick<EventLogEvent, "id">): string {
    return typeof event.id === "string" ? event.id : "";
}

function compareId(a: string, b: string): number {
    return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Comparator for the exact Event Log display order. A negative result means
 * `a` is displayed before `b`. The id tie-breaker is required because Orion can
 * emit multiple events in the same millisecond.
 */
export function compareEventLogOrder(
    a: Pick<EventLogEvent, "id" | "timestamp" | "severity">,
    b: Pick<EventLogEvent, "id" | "timestamp" | "severity">,
    sort: EventLogSort
): number {
    if (sort === "severity") {
        const severityDelta = severityRank(a.severity) - severityRank(b.severity);
        if (severityDelta !== 0) return severityDelta;
    }

    const aTimestamp = eventTimestamp(a);
    const bTimestamp = eventTimestamp(b);
    if (aTimestamp !== bTimestamp) {
        return sort === "oldest" ? aTimestamp - bTimestamp : bTimestamp - aTimestamp;
    }

    return compareId(eventId(a), eventId(b));
}

export function sortEventLogEvents(events: EventLogEvent[], sort: EventLogSort): EventLogEvent[] {
    return [...events].sort((a, b) => compareEventLogOrder(a, b, sort));
}

export function cursorFromEvent(event: EventLogEvent, sort: EventLogSort): EventLogCursor {
    return {
        version: 1,
        sort,
        timestamp: eventTimestamp(event),
        id: eventId(event),
        severity: event.severity
    };
}

export function isEventLogCursor(value: unknown, sort: EventLogSort): value is EventLogCursor {
    if (!value || typeof value !== "object") return false;
    const cursor = value as Partial<EventLogCursor>;
    return cursor.version === 1
        && cursor.sort === sort
        && typeof cursor.timestamp === "number" && Number.isFinite(cursor.timestamp)
        && (cursor.offset === undefined || (Number.isSafeInteger(cursor.offset) && cursor.offset > 0))
        && typeof cursor.id === "string"
        && typeof cursor.severity === "string" && ["info", "success", "warning", "error"].includes(cursor.severity);
}

/**
 * Find the first row strictly after a cursor in an already-sorted immutable
 * snapshot. The cursor row itself does not need to still be present.
 */
export function eventLogCursorStartIndex(
    events: EventLogEvent[],
    cursor: EventLogCursor,
    sort: EventLogSort
): number {
    let low = 0;
    let high = events.length;
    const cursorEvent: Pick<EventLogEvent, "id" | "timestamp" | "severity"> = cursor;

    while (low < high) {
        const mid = (low + high) >>> 1;
        if (compareEventLogOrder(events[mid], cursorEvent, sort) <= 0) low = mid + 1;
        else high = mid;
    }
    return low;
}

export function pageSortedEventLogEvents(
    events: EventLogEvent[],
    sort: EventLogSort,
    pageSize: number,
    cursor?: EventLogCursor | null
): { events: EventLogEvent[]; hasMore: boolean; nextCursor: EventLogCursor | null; stale: boolean; } {
    const safePageSize = Math.max(1, Math.min(500, typeof pageSize === "number" && Number.isFinite(pageSize) ? Math.trunc(pageSize) || 250 : 250));
    if (cursor != null && !isEventLogCursor(cursor, sort)) {
        return { events: [], hasMore: false, nextCursor: null, stale: true };
    }

    if (cursor?.offset !== undefined && (cursor.offset > events.length || compareEventLogOrder(events[cursor.offset - 1], cursor, sort) !== 0)) {
        return { events: [], hasMore: false, nextCursor: null, stale: true };
    }
    const start = cursor?.offset ?? (cursor ? eventLogCursorStartIndex(events, cursor, sort) : 0);
    const page = events.slice(start, start + safePageSize);
    const hasMore = start + page.length < events.length;
    const nextCursor = hasMore && page.length > 0 ? { ...cursorFromEvent(page[page.length - 1], sort), offset: start + page.length } : null;
    return { events: page, hasMore, nextCursor, stale: false };
}

export interface NormalizedQueryOptions {
    query: string;
    source: "all" | "orion" | "questui";
    severity: "all" | EventLogSeverity[];
    category: "all" | EventLogCategory[];
    sort: EventLogSort;
    accountScope: "all" | EventLogAccountScope[];
    currentAccountId: string | null;
    accountId: string | null;
    includeLegacy: boolean;
    notificationFilter: EventLogNotificationFilter | null;
}

function normalizeSelection<T extends string>(value: unknown, allowed: readonly T[]): "all" | T[] {
    if (value === "all" || value == null) return "all";
    const input = Array.isArray(value) ? value.slice(0, 16) : [value];
    const selected = allowed.filter(item => input.includes(item));
    if (selected.length === allowed.length) return "all";
    if (!Array.isArray(value) && selected.length === 0) return "all";
    return selected;
}

export function normalizeQueryOptions(options: any = {}): NormalizedQueryOptions {
    if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("Invalid Event Log query.");
    for (const key of ["accountId", "currentAccountId"]) {
        const value = options[key];
        if (value != null && (typeof value !== "string" || !value.trim() || value.length > 128)) {
            throw new Error("Invalid Event Log account filter.");
        }
    }
    return {
        query: typeof options.query === "string" ? options.query.slice(0, 512).trim().toLowerCase() : "",
        source: options.source === "orion" || options.source === "questui" ? options.source : "all",
        severity: normalizeSelection<EventLogSeverity>(options.severity, ["error", "warning", "success", "info"]),
        category: normalizeSelection<EventLogCategory>(options.category, ["quest", "runtime", "network", "diagnostic"]),
        sort: options.sort === "oldest" || options.sort === "severity" ? options.sort : "newest",
        accountScope: normalizeSelection<EventLogAccountScope>(options.accountScope, ["current", "other"]),
        currentAccountId: typeof options.currentAccountId === "string" && options.currentAccountId.length > 0 && options.currentAccountId.length <= 128 ? options.currentAccountId : null,
        accountId: typeof options.accountId === "string" && options.accountId.length > 0 && options.accountId.length <= 128 ? options.accountId : null,
        includeLegacy: options.includeLegacy !== false,
        notificationFilter: normalizeNotificationFilter(options.notificationFilter)
    };
}

export function filterEventLogEvents(ordered: EventLogEvent[], options: NormalizedQueryOptions, search = new WeakMap<EventLogEvent, string>()) {
    let filtered = ordered;
    if (options.accountId) filtered = filtered.filter(event => eventVisibleForAccount(event, options.accountId!, options.includeLegacy));
    if (options.accountScope !== "all") {
        filtered = filtered.filter(event => eventMatchesAccountScopes(event, options.currentAccountId, options.accountScope));
    }
    if (options.source !== "all") filtered = filtered.filter(event => event.source === options.source);
    if (options.severity !== "all") filtered = filtered.filter(event => options.severity.includes(event.severity));
    if (options.category !== "all") filtered = filtered.filter(event => options.category.includes(inferEventCategory(event)));
    const notificationFilter = options.notificationFilter;
    if (notificationFilter) filtered = filtered.filter(event => matchesNotificationFilter(event, notificationFilter));
    if (options.query) filtered = filtered.filter(event => {
        let text = search.get(event);
        if (text === undefined) { text = eventSearchText(event); search.set(event, text); }
        return text.includes(options.query);
    });
    return filtered;
}

export function queryLimit(limit: unknown) {
    return Math.max(1, Math.min(5000, typeof limit === "number" && Number.isFinite(limit) ? Math.trunc(limit) || 200 : 200));
}

export function queryMemoryEvents(rows: EventLogEvent[], options: EventLogQuery) {
    const query = normalizeQueryOptions(options);
    const limit = queryLimit(options.limit);
    const events = sortEventLogEvents(filterEventLogEvents(rows, query), query.sort);
    return { events: events.slice(0, limit), total: events.length, hasMore: events.length > limit };
}
