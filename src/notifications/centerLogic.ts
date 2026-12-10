import { finiteStoredTimestamp } from "../plugin/scheduling";
import type { EventLogEvent } from "../eventLog/types";

export type NotificationCenterTone = "info" | "success" | "warning" | "error";
export type NotificationCenterKind = "quest" | "reward" | "problem" | "update";

export const NOTIFICATION_CENTER_TYPES = [
    { id: "newQuest", label: "New quest available" },
    { id: "accepted", label: "Quest accepted" },
    { id: "reward", label: "Reward claimed" },
    { id: "acceptFailed", label: "Quest accept failed" },
    { id: "claimFailed", label: "Claim failed" },
    { id: "batchStopped", label: "Claim All stopped / needs attention" },
    { id: "taskFailed", label: "Quest failed" },
    { id: "blocked", label: "Quest blocked" },
    { id: "startFailed", label: "Quest start failed" },
    { id: "claimAttention", label: "Claim needs attention" },
    { id: "updateAvailable", label: "Update available" },
    { id: "updateSucceeded", label: "Update completed" },
    { id: "updateFailed", label: "Update failed" }
] as const;
export type NotificationCenterType = typeof NOTIFICATION_CENTER_TYPES[number]["id"];
export type NotificationCenterMode = "notify" | "silent" | "disabled";
type ModeChange = { at: number; mode: NotificationCenterMode; };
type ModeHistory = Partial<Record<NotificationCenterType, ModeChange[]>>;

function validMode(value: unknown): value is NotificationCenterMode {
    return value === "notify" || value === "silent" || value === "disabled";
}

function normalizeModes(value: unknown): ModeHistory {
    const result: ModeHistory = {};
    if (!value || typeof value !== "object") return result;
    const raw = value as Record<string, unknown>;
    for (const { id } of NOTIFICATION_CENTER_TYPES) {
        const list = raw[id];
        if (!Array.isArray(list)) continue;
        const changes = new Map<number, NotificationCenterMode>();
        for (const entry of list) {
            if (!entry || typeof entry !== "object" || !validMode(entry.mode)) continue;
            const at = finiteStoredTimestamp(entry.at);
            if (at != null) changes.set(at, entry.mode);
        }
        const sorted = [...changes].sort(([a], [b]) => a - b);
        let previous: NotificationCenterMode = "notify";
        const history: ModeChange[] = [];
        for (const [at, mode] of sorted) {
            if (mode === previous) continue;
            history.push({ at, mode });
            previous = mode;
        }
        if (history.length) result[id] = history;
    }
    return result;
}

// Center is an Event Log projection, so time-scoped preferences preserve prior
// inbox history and never resurrect events skipped while a type was disabled.
export function notificationCenterMode(account: NotificationCenterAccountState | null | undefined, type: NotificationCenterType, at = Infinity): NotificationCenterMode {
    const changes = account?.modes?.[type] ?? [];
    for (let i = changes.length - 1; i >= 0; i--) {
        if (changes[i].at <= at) return changes[i].mode;
    }
    return "notify";
}

export interface NotificationCenterAccountState {
    initializedAt: number;
    readThrough: number;
    clearedThrough: number;
    modes?: ModeHistory;
}

export interface NotificationCenterState {
    version: 1;
    accounts: Record<string, NotificationCenterAccountState>;
}

export interface NotificationCenterItem {
    id: string;
    timestamp: number;
    read: boolean;
    silent?: boolean;
    tone: NotificationCenterTone;
    kind: NotificationCenterKind;
    title: string;
    description: string;
    source: "QuestUI" | "OrionQuests";
    questId: string | null;
    questName: string | null;
    eventCode: string;
    event: EventLogEvent;
}

const EMPTY_STATE: NotificationCenterState = { version: 1, accounts: {} };

function safeTimestamp(value: unknown): number {
    return finiteStoredTimestamp(value) ?? 0;
}

function safeAccountId(value: unknown): string {
    if (typeof value !== "string") return "";
    const id = value.trim();
    return id.length <= 128 && id !== "prototype" && !Object.prototype.hasOwnProperty.call(Object.prototype, id) ? id : "";
}

function normalizeAccountState(value: unknown): NotificationCenterAccountState | null {
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    const modes = normalizeModes(record.modes);
    return {
        ...(Object.keys(modes).length ? { modes } : {}),
        initializedAt: safeTimestamp(record.initializedAt),
        readThrough: safeTimestamp(record.readThrough),
        clearedThrough: safeTimestamp(record.clearedThrough)
    };
}

export function normalizeNotificationCenterState(value: unknown): NotificationCenterState {
    if (!value || typeof value !== "object") return { ...EMPTY_STATE, accounts: {} };
    const record = value as Record<string, unknown>;
    const rawAccounts = record.accounts;
    if (!rawAccounts || typeof rawAccounts !== "object") return { ...EMPTY_STATE, accounts: {} };

    const accounts: Record<string, NotificationCenterAccountState> = {};
    for (const [accountId, raw] of Object.entries(rawAccounts as Record<string, unknown>)) {
        const normalizedId = safeAccountId(accountId);
        const normalized = normalizeAccountState(raw);
        if (normalizedId && normalized) accounts[normalizedId] = normalized;
    }
    return { version: 1, accounts };
}

export function ensureNotificationCenterAccount(
    value: unknown,
    accountId: string,
    now = Date.now()
): NotificationCenterState {
    const state = normalizeNotificationCenterState(value);
    const id = safeAccountId(accountId);
    if (!id || state.accounts[id]) return state;
    const baseline = safeTimestamp(now);
    return {
        version: 1,
        accounts: {
            ...state.accounts,
            [id]: {
                initializedAt: baseline,
                readThrough: baseline,
                clearedThrough: 0
            }
        }
    };
}

export function updateNotificationCenterAccount(
    value: unknown,
    accountId: string,
    patch: Partial<Pick<NotificationCenterAccountState, "readThrough" | "clearedThrough">>
): NotificationCenterState {
    const id = safeAccountId(accountId);
    const state = ensureNotificationCenterAccount(value, id);
    if (!id) return state;
    const current = state.accounts[id];
    return {
        version: 1,
        accounts: {
            ...state.accounts,
            [id]: {
                ...current,
                readThrough: patch.readThrough == null ? current.readThrough : safeTimestamp(patch.readThrough),
                clearedThrough: patch.clearedThrough == null ? current.clearedThrough : safeTimestamp(patch.clearedThrough)
            }
        }
    };
}

export function notificationCenterAccountState(
    value: unknown,
    accountId: string | null | undefined
): NotificationCenterAccountState | null {
    const id = safeAccountId(accountId);
    if (!id) return null;
    return normalizeNotificationCenterState(value).accounts[id] ?? null;
}

export function setNotificationCenterMode(value: unknown, accountId: string, type: NotificationCenterType, mode: NotificationCenterMode, now = Date.now()): NotificationCenterState {
    const id = safeAccountId(accountId);
    const state = normalizeNotificationCenterState(value);
    if (!id || !NOTIFICATION_CENTER_TYPES.some(entry => entry.id === type) || !validMode(mode)) return state;
    const account = ensureNotificationCenterAccount(state, id, now).accounts[id];
    if (notificationCenterMode(account, type) === mode) return { ...state, accounts: { ...state.accounts, [id]: account } };
    const previous = account.modes?.[type] ?? [];
    const at = Math.max(safeTimestamp(now), previous.at(-1)?.at ?? 0);
    const modes = normalizeModes({ ...account.modes, [type]: [...previous, { at, mode }] });
    return { ...state, accounts: { ...state.accounts, [id]: { ...account, modes } } };
}

function normalizedCode(value: unknown): string {
    return String(value ?? "").trim().replace(/[.\-]+/g, "_").toUpperCase();
}

function eventDescription(event: EventLogEvent): string {
    const detailMessage = typeof event.detail?.message === "string" ? event.detail.message.trim() : "";
    const reason = typeof event.detail?.reason === "string" ? event.detail.reason.trim() : "";
    return detailMessage || reason || String(event.summary ?? "");
}

export function notificationCenterPresentation(event: EventLogEvent): {
    title: string;
    description: string;
    kind: NotificationCenterKind;
    tone: NotificationCenterTone;
    type: NotificationCenterType;
} | null {
    const code = normalizedCode(event.eventCode);
    if (!code) return null;

    const update = /^(QUESTUI|ORION)_UPDATE_(AVAILABLE|SUCCEEDED|FAILED)$/.exec(code);
    if (event.source === "questui" && update) {
        const label = update[1] === "QUESTUI" ? "QuestUI" : "OrionQuests";
        const outcome = update[2];
        return {
            title: label + (outcome === "AVAILABLE" ? " update available" : outcome === "SUCCEEDED" ? " update completed" : " update failed"),
            description: outcome === "FAILED" ? eventDescription(event)
                : outcome === "SUCCEEDED" && event.detail?.restartRequired === true ? "Restart Discord to apply the update." : "",
            type: outcome === "AVAILABLE" ? "updateAvailable" : outcome === "SUCCEEDED" ? "updateSucceeded" : "updateFailed",
            kind: "update",
            tone: outcome === "AVAILABLE" ? "info" : outcome === "SUCCEEDED" ? "success" : "error"
        };
    }

    // Notification Center is intentionally a small, user-facing event inbox rather than
    // a second Event Log. Only explicit Quest discovery/action outcomes and actionable
    // Quest/claim failures are admitted here.
    if (code === "QUEST_NEW_AVAILABLE") {
        return {
            type: "newQuest",
            title: "New quest available",
            description: String(event.summary ?? ""),
            kind: "quest",
            tone: "info"
        };
    }

    if (code === "QUEST_ACCEPT_SUCCEEDED") {
        if (event.detail?.storeConfirmed === false) return null;
        return {
            type: "accepted",
            title: "Quest accepted",
            description: String(event.summary ?? ""),
            kind: "quest",
            tone: "success"
        };
    }

    if (code === "QUEST_CLAIM_SUCCEEDED" || code === "ORION_CLAIM_SUCCEEDED" || code === "CLAIM_SUCCEEDED") {
        if (event.detail?.storeConfirmed === false) return null;
        return {
            type: "reward",
            title: "Reward claimed",
            description: String(event.summary ?? ""),
            kind: "reward",
            tone: "success"
        };
    }

    // Batch summaries stay in Event Log; confirmed rewards own their Center rows.
    if (code === "QUEST_CLAIM_ALL_SUCCEEDED") return null;

    if (code === "QUEST_ACCEPT_FAILED") {
        return {
            type: "acceptFailed",
            title: "Quest accept failed",
            description: eventDescription(event),
            kind: "problem",
            tone: "error"
        };
    }

    if (code === "QUEST_CLAIM_FAILED" || code === "ORION_CLAIM_FAILED" || code === "CLAIM_FAILED") {
        return {
            type: "claimFailed",
            title: "Claim failed",
            description: eventDescription(event),
            kind: "problem",
            tone: "error"
        };
    }

    if (code === "QUEST_CLAIM_ALL_STOPPED") {
        return {
            type: "batchStopped",
            title: event.severity === "warning" ? "Claim All needs attention" : "Claim All stopped",
            description: eventDescription(event),
            kind: "problem",
            tone: event.severity === "warning" ? "warning" : "error"
        };
    }

    if (code === "ORION_TASK_FAILED" || code === "TASK_FAILED" || code === "ORION_TASK_ABORTED" || code === "ORION_HEARTBEAT_TIMEOUT") {
        return {
            type: "taskFailed",
            title: "Quest failed",
            description: eventDescription(event),
            kind: "problem",
            tone: "error"
        };
    }

    if (code === "ORION_QUEST_BLOCKED" || code === "QUEST_BLOCKED") {
        return {
            type: "blocked",
            title: "Quest blocked",
            description: eventDescription(event),
            kind: "problem",
            tone: event.severity === "error" ? "error" : "warning"
        };
    }

    if (code === "ORION_AUTO_START_FAILED") {
        return {
            type: "startFailed",
            title: "Quest start failed",
            description: eventDescription(event),
            kind: "problem",
            tone: "warning"
        };
    }

    if (code === "ORION_CLAIM_CAPTCHA_REQUIRED" || code === "CLAIM_ACTION_REQUIRED") {
        return {
            type: "claimAttention",
            title: "Claim needs attention",
            description: eventDescription(event),
            kind: "problem",
            tone: "warning"
        };
    }

    return null;
}

export function notificationCenterItems(
    events: readonly EventLogEvent[],
    accountId: string,
    accountState: NotificationCenterAccountState,
    limit = 80
): NotificationCenterItem[] {
    const id = safeAccountId(accountId);
    if (!id) return [];

    const items: NotificationCenterItem[] = [];
    for (const event of events) {
        if (event.accountId !== id) continue;
        if (safeTimestamp(event.timestamp) <= accountState.clearedThrough) continue;
        const presentation = notificationCenterPresentation(event);
        if (!presentation) continue;
        const mode = notificationCenterMode(accountState, presentation.type, event.timestamp);
        if (mode === "disabled") continue;

        items.push({
            id: event.id,
            timestamp: event.timestamp,
            read: mode === "silent" || event.timestamp <= accountState.readThrough,
            ...(mode === "silent" ? { silent: true } : {}),
            tone: presentation.tone,
            kind: presentation.kind,
            title: presentation.title,
            description: presentation.description,
            source: event.source === "orion" ? "OrionQuests" : "QuestUI",
            questId: presentation.kind === "update" ? null : event.quest?.id ?? null,
            questName: presentation.kind === "update" ? null : event.quest?.name ?? null,
            eventCode: event.eventCode,
            event
        });
    }

    items.sort((left, right) => right.timestamp - left.timestamp);
    return items.slice(0, Math.max(1, limit));
}

export function unreadNotificationCenterCount(items: readonly NotificationCenterItem[]): number {
    return items.reduce((count, item) => count + Number(!item.read), 0);
}

export function notificationQuestMeta(
    item: NotificationCenterItem,
    liveQuest: { name: string; rewardLabel: string; } | null
): string {
    const parts: string[] = [];
    if (item.kind === "update") {
        const from = typeof item.event.detail?.fromVersion === "string" ? item.event.detail.fromVersion : "";
        const to = typeof item.event.detail?.toVersion === "string" ? item.event.detail.toVersion : "";
        return from && to ? `${from} → ${to}` : to || from || item.source;
    }
    const name = item.questName || liveQuest?.name;
    if (name) parts.push(name);
    const rewardLabel = item.event.quest?.rewardLabel || liveQuest?.rewardLabel;
    if (rewardLabel) parts.push(`Reward: ${rewardLabel}`);
    if (parts.length === 0) {
        const description = item.description.trim();
        parts.push(item.kind !== "problem" && description && description.toLocaleLowerCase() !== item.title.toLocaleLowerCase()
            ? description
            : item.source);
    }
    return parts.join(" · ");
}
