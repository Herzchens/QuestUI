import { boundedTimerDelay, validSchedulerTimestamp } from "../../plugin/scheduling";
import * as DataStore from "@api/DataStore";
import { UserStore } from "@webpack/common";

import { recordQuestUIEvent } from "../../eventLog/runtime";
import { isIgnoredQuestStateReady } from "../ignored/runtime";
import { isCurrentQuestAutoReloadRun, nextQuestAutoReloadDelay, normalizeQuestAutoReloadMinutes } from "./autoLogic";
import { reloadQuestList } from "./native";
import { captureAccountSession, isCurrentAccountSession, type AccountSession } from "../../plugin/accountSession";

interface QuestAutoReloadPreferences {
    enabled: boolean;
    intervalMinutes: number;
}

interface PersistedQuestAutoReloadState {
    version: 1;
    lastSuccessfulReloadAt: number | null;
}

const DATA_STORE_KEY = "QuestUI:quest-auto-reload:v1";
const READY_RETRY_MS = 1_000;

let preferenceReader: (() => QuestAutoReloadPreferences) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;
let lifecycleGeneration = 0;
let loadPromise: Promise<void> | null = null;
let persistedReady = false;
let lastSuccessfulReloadAt: number | null = null;
let lastAutoAttemptAt: number | null = null;
let currentAccountId: string | null = null;
let userStoreSubscribed = false;
let activeRun: { generation: number; } | null = null;

function normalizePersistedState(value: unknown): PersistedQuestAutoReloadState {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        return { version: 1, lastSuccessfulReloadAt: null };
    }
    const raw = value as Record<string, unknown>;
    return { version: 1, lastSuccessfulReloadAt: validSchedulerTimestamp(raw.lastSuccessfulReloadAt, Date.now()) };
}

async function ensurePersistedState(): Promise<void> {
    if (persistedReady) return;
    if (loadPromise) return loadPromise;

    loadPromise = DataStore.get(DATA_STORE_KEY)
        .then(value => {
            const stored = normalizePersistedState(value).lastSuccessfulReloadAt;
            if (stored != null && (lastSuccessfulReloadAt == null || stored > lastSuccessfulReloadAt)) lastSuccessfulReloadAt = stored;
        })
        .catch(() => undefined)
        .then(() => {
            persistedReady = true;
            loadPromise = null;
        });

    return loadPromise;
}

function readPreferences(): QuestAutoReloadPreferences {
    const raw = preferenceReader?.() ?? { enabled: true, intervalMinutes: 300 };
    return {
        enabled: raw.enabled !== false,
        intervalMinutes: normalizeQuestAutoReloadMinutes(raw.intervalMinutes)
    };
}

function accountId(): string | null {
    try {
        const id = UserStore?.getCurrentUser?.()?.id;
        return typeof id === "string" && id.trim() ? id : null;
    } catch {
        return null;
    }
}

function clearTimer(): void {
    if (timer != null) clearTimeout(timer);
    timer = null;
}

function scheduleAfter(delayMs: number): void {
    clearTimer();
    if (!started || !readPreferences().enabled) return;
    const generation = lifecycleGeneration;
    const handle = setTimeout(() => {
        if (timer !== handle || generation !== lifecycleGeneration) return;
        timer = null;
        void runScheduledReload();
    }, boundedTimerDelay(delayMs));
    timer = handle;
}

function scheduleNext(): void {
    clearTimer();
    if (!started || !preferenceReader || activeRun?.generation === lifecycleGeneration) return;

    const preferences = readPreferences();
    if (!preferences.enabled) return;

    scheduleAfter(nextQuestAutoReloadDelay(
        lastSuccessfulReloadAt,
        lastAutoAttemptAt,
        Date.now(),
        preferences.intervalMinutes
    ));
}

async function persistSuccessfulReload(timestamp: number): Promise<void> {
    try {
        await DataStore.update<PersistedQuestAutoReloadState>(
            DATA_STORE_KEY,
            stored => ({ version: 1, lastSuccessfulReloadAt: Math.max(timestamp, normalizePersistedState(stored).lastSuccessfulReloadAt ?? 0) })
        );
    } catch {
        // Persistence is scheduling metadata only. Do not turn a successful native fetch into failure.
    }
}

export async function markQuestReloadSuccessful(timestamp = Date.now(), session: AccountSession | null = captureAccountSession()): Promise<void> {
    const normalized = validSchedulerTimestamp(timestamp, Date.now());
    if (normalized == null || !isCurrentAccountSession(session)) return;

    const generation = lifecycleGeneration;
    lastSuccessfulReloadAt = Math.max(normalized, lastSuccessfulReloadAt ?? 0);
    await persistSuccessfulReload(normalized);
    if (started && generation === lifecycleGeneration && isCurrentAccountSession(session)) scheduleNext();
}

async function runScheduledReload(): Promise<void> {
    if (!started || activeRun?.generation === lifecycleGeneration) return;

    const generation = lifecycleGeneration;
    const reloadAccountId = accountId();
    const session = captureAccountSession();
    const preferences = readPreferences();
    if (!preferences.enabled) return;

    if (!reloadAccountId || session?.accountId !== reloadAccountId || !isIgnoredQuestStateReady()) {
        scheduleAfter(READY_RETRY_MS);
        return;
    }

    const owner = { generation };
    activeRun = owner;
    lastAutoAttemptAt = Date.now();

    try {
        await reloadQuestList();
        if (!isCurrentAccountSession(session) || !isCurrentQuestAutoReloadRun(started, generation, lifecycleGeneration, reloadAccountId, accountId())) return;
        await markQuestReloadSuccessful(Date.now(), session);
    } catch (error) {
        if (!isCurrentAccountSession(session) || !isCurrentQuestAutoReloadRun(started, generation, lifecycleGeneration, reloadAccountId, accountId())) return;

        void recordQuestUIEvent({
            severity: "error",
            eventCode: "QUEST_AUTO_RELOAD_FAILED",
            summary: "Background Quest list refresh failed",
            detail: {
                message: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack ?? null : null
            }
        });
    } finally {
        if (activeRun === owner) {
            activeRun = null;
            if (started && generation === lifecycleGeneration) scheduleNext();
        }
    }
}

function onAccountChanged(): void {
    const next = accountId();
    if (next === currentAccountId) return;
    currentAccountId = next;
    lifecycleGeneration++;
    clearTimer();

    if (!started || !readPreferences().enabled || next == null) return;
    lastAutoAttemptAt = null;
    scheduleAfter(READY_RETRY_MS);
}

export function notifyQuestAutoReloadSettingsChanged(): void {
    if (!started) return;
    const generation = lifecycleGeneration;
    void ensurePersistedState().then(() => {
        if (started && generation === lifecycleGeneration) scheduleNext();
    });
}

export function startQuestAutoReload(readPreferences: () => QuestAutoReloadPreferences): void {
    if (started) return;
    preferenceReader = readPreferences;
    lifecycleGeneration++;
    started = true;
    currentAccountId = accountId();
    lastAutoAttemptAt = null;

    if (!userStoreSubscribed && typeof (UserStore as any)?.addChangeListener === "function") {
        try {
            (UserStore as any).addChangeListener(onAccountChanged);
            userStoreSubscribed = true;
        } catch { }
    }

    const generation = lifecycleGeneration;
    void ensurePersistedState().then(() => {
        if (started && generation === lifecycleGeneration) scheduleNext();
    });
}

export function stopQuestAutoReload(): void {
    started = false;
    lifecycleGeneration++;
    clearTimer();

    if (userStoreSubscribed) {
        try { (UserStore as any)?.removeChangeListener?.(onAccountChanged); } catch { }
    }
    userStoreSubscribed = false;

    preferenceReader = null;
    currentAccountId = null;
    lastAutoAttemptAt = null;
    activeRun = null;
}
