import { normalizeEventAccountId } from "./account";
import { inferEventCategory } from "./logic";
import { sanitizeDiagnosticDetail, sanitizeEventText, validDiagnosticTimestamp } from "./redaction";
import { normalizeQuestPresentationMetadata } from "../quests/presentationLogic";
import type { EventLogQuestRef, EventLogCaptureSource, EventLogCategory, EventLogEvent, EventLogSeverity, EventLogSource } from "./types";

const EVENT_SOURCES = new Set<EventLogSource>(["orion", "questui"]);
const EVENT_SEVERITIES = new Set<EventLogSeverity>(["info", "success", "warning", "error"]);
const EVENT_CATEGORIES = new Set<EventLogCategory>(["quest", "runtime", "network", "diagnostic"]);
const EVENT_CAPTURE_SOURCES = new Set<EventLogCaptureSource>(["questui", "console-preview", "orion-api"]);

function optionalString(value: unknown): string | null {
    return typeof value === "string" ? sanitizeEventText(value, 240) : null;
}

/**
 * Validate the persisted JSONL boundary before an object reaches sorting or React.
 * Account/category are intentionally optional so pre-account-scope Event Log rows
 * remain readable as legacy history. Malformed core records are ignored instead
 * of allowing one bad historical line to break the whole viewer.
 */
export function normalizePersistedEvent(value: unknown): EventLogEvent | null {
    try { return normalize(value); } catch { return null; }
}

function persistedAccountFields(raw: Record<string, unknown>) {
    const hasAccountId = Object.prototype.hasOwnProperty.call(raw, "accountId");
    if (hasAccountId && raw.accountId != null && (typeof raw.accountId !== "string" || raw.accountId.length > 128 || sanitizeEventText(raw.accountId) !== raw.accountId)) return null;
    const hasAccountUsername = Object.prototype.hasOwnProperty.call(raw, "accountUsername");
    if (hasAccountUsername && raw.accountUsername != null && typeof raw.accountUsername !== "string") return null;
    return { hasAccountId, hasAccountUsername };
}

function persistedQuest(raw: Record<string, unknown>): EventLogEvent["quest"] {
    let quest: EventLogEvent["quest"] = null;
    if (raw.quest && typeof raw.quest === "object" && !Array.isArray(raw.quest)) {
        const rawQuest = raw.quest as Record<string, unknown>;
        quest = {
            id: optionalString(rawQuest.id),
            name: optionalString(rawQuest.name),
            taskType: optionalString(rawQuest.taskType),
            ...normalizeQuestPresentationMetadata(rawQuest)
        };
    }
    return quest;
}

function applyPersistedAccount(event: EventLogEvent, raw: Record<string, unknown>, { hasAccountId, hasAccountUsername }: { hasAccountId: boolean; hasAccountUsername: boolean; }) {
    if (hasAccountId) {
        event.accountId = typeof raw.accountId === "string" && raw.accountId.trim()
            ? raw.accountId.trim()
            : null;
    }
    if (hasAccountUsername) {
        event.accountUsername = typeof raw.accountUsername === "string" && raw.accountUsername.trim()
            ? sanitizeEventText(raw.accountUsername.trim(), 80)
            : null;
    }
}

function normalize(value: unknown): EventLogEvent | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const raw = value as Record<string, unknown>;

    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    const timestamp = raw.timestamp;
    const source = raw.source as EventLogSource;
    const severity = raw.severity as EventLogSeverity;
    const captureSource = raw.captureSource as EventLogCaptureSource;
    const eventCode = typeof raw.eventCode === "string" ? raw.eventCode : null;
    const summary = typeof raw.summary === "string" ? raw.summary : null;

    if (!id
        || id.length > 240
        || (raw.schemaVersion !== undefined && raw.schemaVersion !== 1)
        || sanitizeEventText(id) !== id
        || !validDiagnosticTimestamp(timestamp)
        || !EVENT_SOURCES.has(source)
        || !EVENT_SEVERITIES.has(severity)
        || !EVENT_CAPTURE_SOURCES.has(captureSource)
        || eventCode == null
        || summary == null) {
        return null;
    }

    const account = persistedAccountFields(raw);
    if (account === null) return null;

    const category = EVENT_CATEGORIES.has(raw.category as EventLogCategory)
        ? raw.category as EventLogCategory
        : undefined;

    const quest = persistedQuest(raw);

    const detail = sanitizeDiagnosticDetail(raw.detail) as EventLogEvent["detail"];

    const event: EventLogEvent = {
        schemaVersion: 1,
        id,
        timestamp,
        source,
        severity,
        captureSource,
        eventCode: sanitizeEventText(eventCode, 120),
        summary: sanitizeEventText(summary, 240),
        quest,
        detail
    };

    if (category) event.category = category;
    applyPersistedAccount(event, raw, account);

    return event;
}

export type EventInput = {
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
};

export function createLogEvent(input: EventInput, id: string, currentAccountId: string | null, username: () => string | null): EventLogEvent {
    const source = input.source ?? "questui";
    const eventCode = sanitizeEventText(input.eventCode, 120);
    const summary = sanitizeEventText(input.summary, 240);
    const suppliedTimestamp = input.timestamp;
    const accountId = Object.prototype.hasOwnProperty.call(input, "accountId")
        ? normalizeEventAccountId(input.accountId)
        : currentAccountId;
    const accountUsername = Object.prototype.hasOwnProperty.call(input, "accountUsername")
        ? (typeof input.accountUsername === "string" && input.accountUsername.trim()
            ? sanitizeEventText(input.accountUsername.trim(), 80)
            : null)
        : accountId != null && accountId === currentAccountId
            ? username()
            : null;
    return {
        schemaVersion: 1,
        id,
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
}
