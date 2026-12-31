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

type CenterPresentation = {
    title: string;
    description: string;
    kind: NotificationCenterKind;
    tone: NotificationCenterTone;
    type: NotificationCenterType;
};
type StaticCenterPresentation = Omit<CenterPresentation, "description">;

const CENTER_PRESENTATIONS = new Map<string, StaticCenterPresentation>([
    ["QUEST_NEW_AVAILABLE", { type: "newQuest", title: "New quest available", kind: "quest", tone: "info" }],
    ["QUEST_ACCEPT_SUCCEEDED", { type: "accepted", title: "Quest accepted", kind: "quest", tone: "success" }],
    ...["QUEST_CLAIM_SUCCEEDED", "ORION_CLAIM_SUCCEEDED", "CLAIM_SUCCEEDED"].map(code => [code, { type: "reward", title: "Reward claimed", kind: "reward", tone: "success" }] satisfies [string, StaticCenterPresentation]),
    ["QUEST_ACCEPT_FAILED", { type: "acceptFailed", title: "Quest accept failed", kind: "problem", tone: "error" }],
    ...["QUEST_CLAIM_FAILED", "ORION_CLAIM_FAILED", "CLAIM_FAILED"].map(code => [code, { type: "claimFailed", title: "Claim failed", kind: "problem", tone: "error" }] satisfies [string, StaticCenterPresentation]),
    ...["ORION_TASK_FAILED", "TASK_FAILED", "ORION_TASK_ABORTED", "ORION_HEARTBEAT_TIMEOUT"].map(code => [code, { type: "taskFailed", title: "Quest failed", kind: "problem", tone: "error" }] satisfies [string, StaticCenterPresentation]),
    ["ORION_AUTO_START_FAILED", { type: "startFailed", title: "Quest start failed", kind: "problem", tone: "warning" }],
    ...["ORION_CLAIM_CAPTCHA_REQUIRED", "CLAIM_ACTION_REQUIRED"].map(code => [code, { type: "claimAttention", title: "Claim needs attention", kind: "problem", tone: "warning" }] satisfies [string, StaticCenterPresentation])
]);

const UPDATE_OUTCOMES = {
    AVAILABLE: { suffix: " update available", type: "updateAvailable", tone: "info" },
    SUCCEEDED: { suffix: " update completed", type: "updateSucceeded", tone: "success" },
    FAILED: { suffix: " update failed", type: "updateFailed", tone: "error" }
} as const;

function updateCenterPresentation(event: EventLogEvent, code: string): CenterPresentation | null {
    const update = /^(QUESTUI|ORION)_UPDATE_(AVAILABLE|SUCCEEDED|FAILED)$/.exec(code);
    if (event.source !== "questui" || !update) return null;
    const label = update[1] === "QUESTUI" ? "QuestUI" : "OrionQuests";
    const outcome = update[2] as keyof typeof UPDATE_OUTCOMES;
    const { suffix, type, tone } = UPDATE_OUTCOMES[outcome];
    const description = outcome === "FAILED" ? eventDescription(event)
        : outcome === "SUCCEEDED" && event.detail?.restartRequired === true ? "Restart Discord to apply the update." : "";
    return { title: label + suffix, description, type, kind: "update", tone };
}

function severityCenterPresentation(event: EventLogEvent, code: string): CenterPresentation | null {
    if (code === "QUEST_CLAIM_ALL_STOPPED") {
        const warning = event.severity === "warning";
        return { type: "batchStopped", title: warning ? "Claim All needs attention" : "Claim All stopped", description: eventDescription(event), kind: "problem", tone: warning ? "warning" : "error" };
    }
    if (event.source === "orion" && (code === "SYSTEM_ENROLLMENT_BLOCKED" || code === "ORION_ENROLLMENT_BLOCKED")) {
        return { type: "blocked", title: "Quest enrollment blocked", description: eventDescription(event), kind: "problem", tone: event.severity === "error" ? "error" : "warning" };
    }
    if (code === "ORION_QUEST_BLOCKED" || code === "QUEST_BLOCKED") {
        return { type: "blocked", title: "Quest blocked", description: eventDescription(event), kind: "problem", tone: event.severity === "error" ? "error" : "warning" };
    }
    return null;
}

// The Center is an explicit projection of actionable events, not a second Event Log.
export function notificationCenterPresentation(event: EventLogEvent): CenterPresentation | null {
    const code = normalizedCode(event.eventCode);
    if (!code) return null;
    const definition = CENTER_PRESENTATIONS.get(code);
    if (!definition) return updateCenterPresentation(event, code) ?? severityCenterPresentation(event, code);
    if ((definition.type === "accepted" || definition.type === "reward") && event.detail?.storeConfirmed === false) return null;
    const description = definition.kind === "problem" ? eventDescription(event) : String(event.summary ?? "");
    return { ...definition, description };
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
