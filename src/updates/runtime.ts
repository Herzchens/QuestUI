import { boundedTimerDelay, validSchedulerTimestamp } from "../plugin/scheduling";
import * as DataStore from "@api/DataStore";
import { plugins } from "@api/PluginManager";

import {
    isCurrentUpdateCheckRun,
    nextUpdateHealthTimestamps,
    normalizeUpdateCheckHours,
    normalizeUpdateHealthTimestamps,
    parseSemver,
    selectLatestEligibleRelease,
    shouldRunScheduledUpdateCheck,
    updateScheduleBaseline,
    type ReleaseLike
} from "./logic";
import { QUESTUI_VERSION } from "../plugin/version";
import { recordAvailableUpdate } from "./notificationEvents";
import { captureAccountSession, isCurrentAccountSession } from "../plugin/accountSession";
import { createSerialTaskQueue } from "./serialTaskQueue";
import { createLatestTask } from "../plugin/latestTask";

export type UpdateProduct = "questui" | "orion";
export type UpdateSuppression = "skipped" | "snoozed" | null;

export interface UpdateRelease extends ReleaseLike {
    tagName: string;
    name: string | null;
    htmlUrl: string;
    publishedAt: string | null;
    prerelease: boolean;
    draft: false;
}

export type PluginUpdateState =
    | { kind: "idle"; installed: string | null; }
    | { kind: "not-installed"; installed: null; }
    | { kind: "disabled"; installed: string | null; }
    | { kind: "custom-version"; installed: string | null; }
    | { kind: "up-to-date"; installed: string; }
    | { kind: "available"; installed: string; release: UpdateRelease; suppression: UpdateSuppression; snoozeUntil: number | null; }
    | { kind: "error"; installed: string | null; message: string; };

export interface ProductUpdateHealth {
    lastSuccessfulCheckAt: number | null;
    error: string | null;
}

export interface UpdateSnapshot {
    checking: boolean;
    checkedAt: number | null;
    automaticChecksEnabled: boolean;
    questUIHealth: ProductUpdateHealth;
    orionHealth: ProductUpdateHealth;
    questUI: PluginUpdateState;
    orion: PluginUpdateState;
}

export interface UpdatePreferences {
    checkHours: unknown;
    questUIIncludePrereleases: boolean;
    orionIncludePrereleases: boolean;
    checkOrion: boolean;
}

interface PersistedUpdateState {
    version: 2;
    questUILastSuccessfulCheckAt: number | null;
    orionLastSuccessfulCheckAt: number | null;
    skippedQuestUIVersion: string | null;
    skippedOrionVersion: string | null;
    snoozeQuestUIUntil: number | null;
    snoozeOrionUntil: number | null;
    questUIReleases: UpdateRelease[];
    orionReleases: UpdateRelease[];
}

const DATA_STORE_KEY = "QuestUI:update-state:v1";
const REQUEST_TIMEOUT_MS = 15_000;
const FAILED_RETRY_MS = 60 * 60 * 1000;
const MAX_RELEASES = 30;
const MAX_CACHED_RELEASES = 10;

const RELEASE_FEEDS: Record<UpdateProduct, string> = {
    questui: "https://api.github.com/repos/Herzchens/QuestUI/releases?per_page=30",
    orion: "https://api.github.com/repos/nyxxbit/discord-quest-completer/releases?per_page=30"
};

const RELEASE_URL_PREFIXES: Record<UpdateProduct, string> = {
    questui: "https://github.com/Herzchens/QuestUI/releases/",
    orion: "https://github.com/nyxxbit/discord-quest-completer/releases/"
};

const listeners = new Set<() => void>();
let persisted: PersistedUpdateState = defaultPersistedState();
let persistedReady = false;
let loadPromise: Promise<void> | null = null;
const enqueuePersistedMutation = createSerialTaskQueue();
const noticeTasks = { questui: createLatestTask(), orion: createLatestTask() };
let preferenceReader: (() => UpdatePreferences) | null = null;
let lastPreferences: UpdatePreferences | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let activeCheck: {
    generation: number;
    controller: AbortController;
    promise: Promise<UpdateSnapshot>;
    checksOrion: boolean;
    followUpOrion: boolean;
} | null = null;
let lifecycleGeneration = 0;
let lastAttemptAt = 0;
let lastAttemptFailed = false;
let started = false;
let cachedQuestUIReleases: UpdateRelease[] | null = null;
let cachedOrionReleases: UpdateRelease[] | null = null;

let snapshot: UpdateSnapshot = {
    checking: false,
    checkedAt: null,
    automaticChecksEnabled: true,
    questUIHealth: { lastSuccessfulCheckAt: null, error: null },
    orionHealth: { lastSuccessfulCheckAt: null, error: null },
    questUI: { kind: "idle", installed: QUESTUI_VERSION },
    orion: { kind: "not-installed", installed: null }
};

function defaultPersistedState(): PersistedUpdateState {
    return {
        version: 2,
        questUILastSuccessfulCheckAt: null,
        orionLastSuccessfulCheckAt: null,
        skippedQuestUIVersion: null,
        skippedOrionVersion: null,
        snoozeQuestUIUntil: null,
        snoozeOrionUntil: null,
        questUIReleases: [],
        orionReleases: []
    };
}

function finiteTimestamp(value: unknown): number | null {
    if (value == null || value === "") return null;
    const numeric = Number(value);
    return Number.isFinite(numeric) && numeric >= 0 ? numeric : null;
}

function normalizedString(value: unknown): string | null {
    return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeCachedRelease(value: unknown, product: UpdateProduct): UpdateRelease | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const raw = value as Record<string, unknown>;
    const tagName = normalizedString(raw.tagName);
    const htmlUrl = normalizedString(raw.htmlUrl);
    if (!tagName || !parseSemver(tagName) || !htmlUrl?.startsWith(RELEASE_URL_PREFIXES[product])) return null;

    return {
        tagName,
        name: normalizedString(raw.name),
        htmlUrl,
        publishedAt: normalizedString(raw.publishedAt),
        prerelease: raw.prerelease === true,
        draft: false
    };
}

function normalizeCachedReleaseList(value: unknown, product: UpdateProduct): UpdateRelease[] {
    if (!Array.isArray(value)) return [];
    return value
        .slice(0, MAX_CACHED_RELEASES)
        .map(entry => normalizeCachedRelease(entry, product))
        .filter((release): release is UpdateRelease => release !== null);
}

function normalizePersistedState(value: unknown): PersistedUpdateState {
    if (!value || typeof value !== "object" || Array.isArray(value)) return defaultPersistedState();
    const raw = value as Record<string, unknown>;
    const health = normalizeUpdateHealthTimestamps(raw);
    return {
        version: 2,
        questUILastSuccessfulCheckAt: health.questUI,
        orionLastSuccessfulCheckAt: health.orion,
        skippedQuestUIVersion: normalizedString(raw.skippedQuestUIVersion),
        skippedOrionVersion: normalizedString(raw.skippedOrionVersion),
        snoozeQuestUIUntil: finiteTimestamp(raw.snoozeQuestUIUntil),
        snoozeOrionUntil: finiteTimestamp(raw.snoozeOrionUntil),
        questUIReleases: normalizeCachedReleaseList(raw.questUIReleases, "questui"),
        orionReleases: normalizeCachedReleaseList(raw.orionReleases, "orion")
    };
}

function hydrateCachesFromPersisted(): void {
    cachedQuestUIReleases = persisted.questUIReleases.length > 0 ? [...persisted.questUIReleases] : null;
    cachedOrionReleases = persisted.orionReleases.length > 0 ? [...persisted.orionReleases] : null;
}

async function ensurePersistedState(): Promise<void> {
    if (persistedReady) return;
    if (loadPromise) return loadPromise;

    loadPromise = DataStore.get(DATA_STORE_KEY)
        .then(value => { persisted = normalizePersistedState(value); })
        .catch(() => { persisted = defaultPersistedState(); })
        .then(() => {
            persistedReady = true;
            loadPromise = null;
            hydrateCachesFromPersisted();
            snapshot = {
                ...snapshot,
                questUIHealth: {
                    lastSuccessfulCheckAt: persisted.questUILastSuccessfulCheckAt,
                    error: null
                },
                orionHealth: {
                    lastSuccessfulCheckAt: persisted.orionLastSuccessfulCheckAt,
                    error: null
                }
            };
            notify();
        });
    return loadPromise;
}

function mutatePersistedState(
    mutate: (current: PersistedUpdateState) => PersistedUpdateState,
    isCurrent: () => boolean = () => true
): Promise<void> {
    return enqueuePersistedMutation(async () => {
        if (!isCurrent()) return;
        let committed: PersistedUpdateState | null = null;
        await DataStore.update<PersistedUpdateState>(DATA_STORE_KEY, stored => {
            if (!isCurrent()) return stored ?? persisted;
            committed = mutate(normalizePersistedState(stored ?? persisted));
            return committed;
        });
        // Publish only a successfully committed mutation. A following task
        // never derives its snapshot from a failed optimistic write.
        if (committed) persisted = committed;
    });
}

function notify(): void {
    for (const listener of [...listeners]) {
        try { listener(); } catch { /* A view cannot interrupt updater state publication. */ }
    }
}

function readPreferences(): UpdatePreferences {
    const raw = preferenceReader?.() ?? {
        checkHours: 6,
        questUIIncludePrereleases: false,
        orionIncludePrereleases: false,
        checkOrion: true
    };
    return {
        checkHours: normalizeUpdateCheckHours(raw.checkHours),
        questUIIncludePrereleases: raw.questUIIncludePrereleases === true,
        orionIncludePrereleases: raw.orionIncludePrereleases === true,
        checkOrion: raw.checkOrion !== false
    };
}

function installedOrionVersion(): string | null {
    const current = (plugins as any)?.OrionQuests;
    if (!current) return null;
    return normalizedString(current.version);
}

function orionInstalled(): boolean {
    return Boolean((plugins as any)?.OrionQuests);
}

function normalizeApiRelease(value: unknown, product: UpdateProduct): UpdateRelease | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const raw = value as Record<string, unknown>;
    const tagName = normalizedString(raw.tag_name);
    const htmlUrl = normalizedString(raw.html_url);
    if (!tagName || !parseSemver(tagName) || !htmlUrl?.startsWith(RELEASE_URL_PREFIXES[product])) return null;
    if (raw.draft === true) return null;

    return {
        tagName,
        name: normalizedString(raw.name),
        htmlUrl,
        publishedAt: normalizedString(raw.published_at),
        prerelease: raw.prerelease === true,
        draft: false
    };
}

async function fetchReleaseFeed(product: UpdateProduct, owner: AbortSignal): Promise<UpdateRelease[]> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (owner.aborted) abort();
    else owner.addEventListener("abort", abort, { once: true });
    const timeout = setTimeout(abort, REQUEST_TIMEOUT_MS);
    try {
        const response = await fetch(RELEASE_FEEDS[product], {
            cache: "no-store",
            headers: { Accept: "application/vnd.github+json" },
            signal: controller.signal
        });
        if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}.`);
        const payload = await response.json();
        if (!Array.isArray(payload)) throw new Error("GitHub returned an invalid release feed.");
        return payload
            .slice(0, MAX_RELEASES)
            .map(value => normalizeApiRelease(value, product))
            .filter((release): release is UpdateRelease => release !== null);
    } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw new Error("GitHub release check timed out.");
        throw error;
    } finally {
        clearTimeout(timeout);
        owner.removeEventListener("abort", abort);
    }
}

function suppressionFor(product: UpdateProduct, version: string, now: number): { suppression: UpdateSuppression; snoozeUntil: number | null; } {
    const skipped = product === "questui" ? persisted.skippedQuestUIVersion : persisted.skippedOrionVersion;
    const snoozeUntil = product === "questui" ? persisted.snoozeQuestUIUntil : persisted.snoozeOrionUntil;
    if (skipped === version) return { suppression: "skipped", snoozeUntil };
    if (snoozeUntil != null && snoozeUntil > now) return { suppression: "snoozed", snoozeUntil };
    return { suppression: null, snoozeUntil };
}

function resolvePluginState(
    product: UpdateProduct,
    installed: string | null,
    releases: readonly UpdateRelease[],
    includePrereleases: boolean,
    now: number
): PluginUpdateState {
    if (!installed || !parseSemver(installed)) return { kind: "custom-version", installed };
    const release = selectLatestEligibleRelease(releases, installed, includePrereleases);
    if (!release) return { kind: "up-to-date", installed };

    const suppression = suppressionFor(product, release.tagName, now);
    return {
        kind: "available",
        installed,
        release,
        suppression: suppression.suppression,
        snoozeUntil: suppression.snoozeUntil
    };
}

function recomputeCachedPolicy(now = Date.now()): void {
    const preferences = readPreferences();
    snapshot = {
        ...snapshot,
        automaticChecksEnabled: normalizeUpdateCheckHours(preferences.checkHours) > 0
    };

    if (cachedQuestUIReleases) {
        snapshot = {
            ...snapshot,
            questUI: resolvePluginState("questui", QUESTUI_VERSION, cachedQuestUIReleases, preferences.questUIIncludePrereleases, now)
        };
    }

    if (!orionInstalled()) {
        snapshot = {
            ...snapshot,
            orion: { kind: "not-installed", installed: null },
            orionHealth: { ...snapshot.orionHealth, error: null }
        };
    } else if (!preferences.checkOrion) {
        snapshot = {
            ...snapshot,
            orion: { kind: "disabled", installed: installedOrionVersion() },
            orionHealth: { ...snapshot.orionHealth, error: null }
        };
    } else if (cachedOrionReleases) {
        snapshot = {
            ...snapshot,
            orion: resolvePluginState("orion", installedOrionVersion(), cachedOrionReleases, preferences.orionIncludePrereleases, now)
        };
    } else {
        snapshot = { ...snapshot, orion: { kind: "idle", installed: installedOrionVersion() } };
    }
    notify();
}

function clearTimer(): void {
    if (timer) clearTimeout(timer);
    timer = null;
}

function nextScheduledDelay(now = Date.now()): number | null {
    const preferences = readPreferences();
    const hours = normalizeUpdateCheckHours(preferences.checkHours);
    if (hours === 0) return null;

    const interval = hours * 60 * 60 * 1000;
    const lastSuccessful = validSchedulerTimestamp(updateScheduleBaseline({
        questUI: persisted.questUILastSuccessfulCheckAt,
        orion: persisted.orionLastSuccessfulCheckAt
    }, preferences.checkOrion && orionInstalled()), now);
    const dueAt = lastSuccessful == null ? now : lastSuccessful + interval;
    let delay = Math.max(0, dueAt - now);

    const attempt = validSchedulerTimestamp(lastAttemptAt, now);
    if (lastAttemptFailed && attempt !== null && attempt > 0) {
        delay = Math.max(delay, attempt + FAILED_RETRY_MS - now);
    }
    return boundedTimerDelay(delay);
}

function scheduleNextCheck(): void {
    clearTimer();
    if (!started || !preferenceReader || activeCheck) return;
    const delay = nextScheduledDelay();
    if (delay == null) return;
    timer = setTimeout(() => { void checkForUpdates(false); }, delay);
}

export function subscribeUpdateState(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function getUpdateSnapshot(): UpdateSnapshot {
    return snapshot;
}

function normalizedReleaseVersion(value: string | null): string | null {
    if (!value) return null;
    return value.trim().toLowerCase().replace(/^v/, "");
}

export function getInstalledRelease(product: UpdateProduct): UpdateRelease | null {
    const installed = product === "questui" ? QUESTUI_VERSION : installedOrionVersion();
    const key = normalizedReleaseVersion(installed);
    if (!key) return null;

    const releases = product === "questui" ? cachedQuestUIReleases : cachedOrionReleases;
    return releases?.find(release => normalizedReleaseVersion(release.tagName) === key) ?? null;
}

type ReleaseFetchResult =
    | { ok: true; value: UpdateRelease[]; }
    | { ok: false; error: unknown; };

async function settleReleaseFeed(product: UpdateProduct, owner: AbortSignal): Promise<ReleaseFetchResult> {
    try {
        return { ok: true, value: await fetchReleaseFeed(product, owner) };
    } catch (error) {
        return { ok: false, error };
    }
}

function applyQuestUIReleaseResult(
    result: ReleaseFetchResult,
    preferences: UpdatePreferences,
    checkedAt: number
): void {
    if (result.ok) {
        cachedQuestUIReleases = result.value;
        snapshot = {
            ...snapshot,
            questUI: resolvePluginState("questui", QUESTUI_VERSION, result.value, preferences.questUIIncludePrereleases, checkedAt),
            questUIHealth: { lastSuccessfulCheckAt: checkedAt, error: null }
        };
        return;
    }

    snapshot = {
        ...snapshot,
        questUIHealth: {
            ...snapshot.questUIHealth,
            error: result.error instanceof Error ? result.error.message : "QuestUI update check failed."
        }
    };
}

function applyOrionReleaseResult(
    result: ReleaseFetchResult | null,
    preferences: UpdatePreferences,
    checkedAt: number
): void {
    if (!orionInstalled()) {
        snapshot = {
            ...snapshot,
            orion: { kind: "not-installed", installed: null },
            orionHealth: { ...snapshot.orionHealth, error: null }
        };
        return;
    }
    if (!preferences.checkOrion) {
        snapshot = {
            ...snapshot,
            orion: { kind: "disabled", installed: installedOrionVersion() },
            orionHealth: { ...snapshot.orionHealth, error: null }
        };
        return;
    }
    if (result?.ok) {
        cachedOrionReleases = result.value;
        snapshot = {
            ...snapshot,
            orion: resolvePluginState("orion", installedOrionVersion(), result.value, preferences.orionIncludePrereleases, checkedAt),
            orionHealth: { lastSuccessfulCheckAt: checkedAt, error: null }
        };
        return;
    }

    snapshot = {
        ...snapshot,
        orionHealth: {
            ...snapshot.orionHealth,
            error: result?.error instanceof Error ? result.error.message : "Orion update check failed."
        }
    };
}

async function persistUpdateCheck(
    questResult: ReleaseFetchResult,
    orionResult: ReleaseFetchResult | null,
    wantsOrion: boolean,
    checkedAt: number,
    isCurrent: () => boolean
): Promise<void> {
    lastAttemptFailed = !questResult.ok || (wantsOrion && orionResult?.ok !== true);
    try {
        await mutatePersistedState(current => {
            const nextHealth = nextUpdateHealthTimestamps({
                questUI: current.questUILastSuccessfulCheckAt,
                orion: current.orionLastSuccessfulCheckAt
            }, checkedAt, questResult.ok, wantsOrion, orionResult?.ok === true);
            return {
                ...current,
                questUILastSuccessfulCheckAt: nextHealth.questUI,
                orionLastSuccessfulCheckAt: nextHealth.orion,
                questUIReleases: questResult.ok ? questResult.value.slice(0, MAX_CACHED_RELEASES) : current.questUIReleases,
                orionReleases: orionResult?.ok ? orionResult.value.slice(0, MAX_CACHED_RELEASES) : current.orionReleases
            };
        }, isCurrent);
    } catch {
        // Keep the fresh in-memory feed but avoid tight retries when durable
        // metadata is unavailable. A failed write cannot poison preferences.
        if (isCurrent()) lastAttemptFailed = true;
    }
}

/** Match the existing 780ms spinner for manual checks only. Abort clears
 * the presentation timer immediately; scheduled checks never wait for it. */
function minimumCheckPresentation(ms: number, signal: AbortSignal): Promise<void> {
    if (signal.aborted || !Number.isFinite(ms) || ms <= 0) return Promise.resolve();
    return new Promise(resolve => {
        const finish = () => { clearTimeout(timer); signal.removeEventListener("abort", finish); resolve(); };
        const timer = setTimeout(finish, Math.min(2340, ms));
        signal.addEventListener("abort", finish, {once:true});
    });
}

async function runUpdateCheck(
    preferences: UpdatePreferences,
    startedAt: number,
    generation: number,
    owner: AbortSignal,
    minimumDisplayMs: number
): Promise<UpdateSnapshot> {
    if (!isCurrentUpdateCheckRun(started, generation, lifecycleGeneration)) return snapshot;

    const accountSession = captureAccountSession();
    const accountId = accountSession?.accountId;
    lastAttemptAt = startedAt;
    snapshot = { ...snapshot, checking: true };
    notify();

    const wantsOrion = preferences.checkOrion && orionInstalled();
    const [questResult, orionResult] = await Promise.all([
        settleReleaseFeed("questui", owner),
        wantsOrion ? settleReleaseFeed("orion", owner) : Promise.resolve(null),
        minimumCheckPresentation(minimumDisplayMs, owner)
    ]);

    if (!isCurrentUpdateCheckRun(started, generation, lifecycleGeneration)) return snapshot;

    const checkedAt = Date.now();
    applyQuestUIReleaseResult(questResult, preferences, checkedAt);
    applyOrionReleaseResult(orionResult, preferences, checkedAt);
    await persistUpdateCheck(questResult, orionResult, wantsOrion, checkedAt,
        () => isCurrentUpdateCheckRun(started, generation, lifecycleGeneration) && !owner.aborted);

    if (!isCurrentUpdateCheckRun(started, generation, lifecycleGeneration)) return snapshot;

    // Settings can change while the network requests are in flight. Re-apply the
    // cached releases through the current policy so a stale prerelease/checkOrion
    // snapshot cannot overwrite the user's latest choice when this check settles.
    recomputeCachedPolicy(checkedAt);

    snapshot = {
        ...snapshot,
        checking: false,
        checkedAt
    };
    notify();

    // Only successful fresh checks may introduce availability notifications.
    // Do not emit from cache hydration, failed feeds or stale account transitions.
    if (accountId) {
        const isCurrent = () => isCurrentUpdateCheckRun(started, generation, lifecycleGeneration)
            && isCurrentAccountSession(accountSession);
        const publish = (product: UpdateProduct, state: PluginUpdateState) => {
            const stillEligible = () => {
                const current = product === "questui" ? snapshot.questUI : snapshot.orion;
                return isCurrent() && current.kind === "available" && current.suppression === null
                    && state.kind === "available" && current.release.tagName === state.release.tagName;
            };
            noticeTasks[product].request(async () => {
                if (stillEligible()) await recordAvailableUpdate(product, state, accountId, stillEligible);
            });
        };
        if (questResult.ok) publish("questui", snapshot.questUI);
        if (orionResult?.ok) publish("orion", snapshot.orion);
    }
    return snapshot;
}

export async function checkForUpdates(manual = true, minimumDisplayMs = 0): Promise<UpdateSnapshot> {
    const generation = lifecycleGeneration;
    await ensurePersistedState();
    if (!isCurrentUpdateCheckRun(started, generation, lifecycleGeneration)) return snapshot;
    if (activeCheck?.generation === generation) return activeCheck.promise;

    const preferences = readPreferences();
    const now = Date.now();
    const scheduleBaseline = updateScheduleBaseline({
        questUI: persisted.questUILastSuccessfulCheckAt,
        orion: persisted.orionLastSuccessfulCheckAt
    }, preferences.checkOrion && orionInstalled());
    if (!manual && !shouldRunScheduledUpdateCheck(scheduleBaseline, now, preferences.checkHours)) {
        scheduleNextCheck();
        return snapshot;
    }

    const entry = {
        generation,
        controller: new AbortController(),
        promise: Promise.resolve(snapshot),
        checksOrion: preferences.checkOrion && orionInstalled(),
        followUpOrion: false
    };
    // Publish ownership before entering user/host callbacks in runUpdateCheck.
    entry.promise = Promise.resolve().then(() => runUpdateCheck(preferences, now, generation, entry.controller.signal, manual ? minimumDisplayMs : 0)).finally(() => {
        if (activeCheck !== entry) return;
        activeCheck = null;
        if (!isCurrentUpdateCheckRun(started, generation, lifecycleGeneration)) return;
        // An in-flight QuestUI-only check cannot satisfy explicit Orion enablement.
        // Re-read policy to discard a subsequent disable or stop.
        if (entry.followUpOrion && readPreferences().checkOrion && orionInstalled() && cachedOrionReleases == null) {
            void checkForUpdates(true);
        } else {
            scheduleNextCheck();
        }
    });
    activeCheck = entry;
    return entry.promise;
}

export async function snoozeUpdate(product: UpdateProduct, hours = 24): Promise<void> {
    await ensurePersistedState();
    const until = Date.now() + Math.max(1, Math.min(24 * 30, hours)) * 60 * 60 * 1000;
    await mutatePersistedState(current => product === "questui"
        ? { ...current, snoozeQuestUIUntil: until }
        : { ...current, snoozeOrionUntil: until });
    if (started) recomputeCachedPolicy();
}

export async function skipUpdate(product: UpdateProduct, version: string): Promise<void> {
    await ensurePersistedState();
    const normalizedVersion = version.trim();
    if (!normalizedVersion) return;
    await mutatePersistedState(current => product === "questui"
        ? { ...current, skippedQuestUIVersion: normalizedVersion, snoozeQuestUIUntil: null }
        : { ...current, skippedOrionVersion: normalizedVersion, snoozeOrionUntil: null });
    if (started) recomputeCachedPolicy();
}

export function notifyUpdateSettingsChanged(): void {
    const nextPreferences = readPreferences();
    const needsFreshOrion = nextPreferences.checkOrion
        && lastPreferences?.checkOrion === false
        && orionInstalled()
        && cachedOrionReleases == null;
    lastPreferences = nextPreferences;
    recomputeCachedPolicy();
    scheduleNextCheck();
    if (started && needsFreshOrion) {
        if (activeCheck?.generation === lifecycleGeneration && !activeCheck.checksOrion) {
            activeCheck.followUpOrion = true;
        } else {
            void checkForUpdates(true);
        }
    }
}

export function startUpdateChecks(read: () => UpdatePreferences): void {
    if (started) stopUpdateChecks();
    preferenceReader = read;
    lastPreferences = readPreferences();
    started = true;
    const generation = ++lifecycleGeneration;
    void ensurePersistedState().then(async () => {
        if (!isCurrentUpdateCheckRun(started, generation, lifecycleGeneration)) return;
        recomputeCachedPolicy();
        const preferences = readPreferences();
        const wantsOrion = preferences.checkOrion && orionInstalled();
        const needsOrionSeed = wantsOrion && cachedOrionReleases == null;
        const scheduleBaseline = updateScheduleBaseline({
            questUI: persisted.questUILastSuccessfulCheckAt,
            orion: persisted.orionLastSuccessfulCheckAt
        }, wantsOrion);
        if (needsOrionSeed || shouldRunScheduledUpdateCheck(scheduleBaseline, Date.now(), preferences.checkHours)) {
            await checkForUpdates(false);
        } else {
            scheduleNextCheck();
        }
    });
}

export function stopUpdateChecks(): void {
    started = false;
    lifecycleGeneration++;
    const previous = activeCheck;
    activeCheck = null;
    previous?.controller.abort();
    noticeTasks.questui.cancelPending();
    noticeTasks.orion.cancelPending();
    clearTimer();
    preferenceReader = null;
    lastPreferences = null;
    if (snapshot.checking) {
        snapshot = { ...snapshot, checking: false };
        notify();
    }
}
