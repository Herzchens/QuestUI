import type { UpdateSnapshot, UpdateRelease } from "../../updates/runtime";
import { notifyUpdateListeners, resolveUpdateSuppression, updateCheckHoursFromStep, selectLatestEligibleRelease, parseSemver } from "../../updates/logic";
import { preferences, showToast, subscribe } from "./controls";
import { record, recordQuestUIEvent } from "./events";
import { recordAvailableUpdate } from "../../updates/notificationEvents";
import { captureAccountSession, isCurrentAccountSession } from "./balanceHost";
import { QUESTUI_VERSION } from "../../plugin/version";

const releases = "https://github.com/Herzchens/QuestUI/releases";
const listeners = new Set<() => void>();
let pending: AbortController | undefined;
const initial: UpdateSnapshot = {
    checking: false, checkedAt: null, automaticChecksEnabled: false,
    questUIHealth: { lastSuccessfulCheckAt: null, error: null },
    orionHealth: { lastSuccessfulCheckAt: null, error: null },
    questUI: { kind: "idle", installed: QUESTUI_VERSION },
    orion: { kind: "not-installed", installed: null }
};
let state = initial;
export const getUpdateSnapshot = () => state;
let installedRelease: UpdateRelease | null = null;
export const getInstalledRelease = (product: string) => product === "questui" ? installedRelease : null;
export function subscribeUpdateState(fn: () => void) {
    listeners.add(fn);
    return () => { listeners.delete(fn); };
}
function publish(patch: Partial<UpdateSnapshot>) {
    state = { ...state, ...patch };
    notifyUpdateListeners(listeners);
}
let timer: ReturnType<typeof setInterval> | undefined;
let unsubscribe: (() => void) | undefined;
export function startUpdates() {
    if (unsubscribe) return;
    let previous = "";
    const schedule = () => {
        const { updateCheckStep, previews } = preferences();
        const key = updateCheckStep + "/" + previews;
        if (previous === key) return;
        const reset = !!previous;
        if (reset) {
            pending?.abort();
            pending = undefined;
            installedRelease = null;
        }
        previous = key;
        clearInterval(timer);
        const hours = updateCheckHoursFromStep(updateCheckStep);
        timer = hours ? setInterval(checkForUpdates, hours * 3600000) : undefined;
        publish({ ...(reset ? initial : {}), automaticChecksEnabled: hours > 0 });
    };
    unsubscribe = subscribe(schedule);
    schedule();
}
let installation: AbortController | undefined;
export function stopUpdates() {
    installedRelease = null;
    installation?.abort();
    unsubscribe?.();
    unsubscribe = undefined;
    clearInterval(timer);
    timer = undefined;
    pending?.abort();
    pending = undefined;
    publish(initial);
}
function packageReleaseCandidates(body: any[]): UpdateRelease[] {
    return body.filter(r => (preferences().previews || (!r?.prerelease && !String(r?.tag_name).includes("-"))) && !r?.draft && /^v[0-9A-Za-z.-]+$/.test(r?.tag_name) && parseSemver(r?.tag_name) && Array.isArray(r.assets)
        && r.assets.some((a: any) => a?.name === "QuestUI.plugin.js" && a.state === "uploaded"))
        .map((r): UpdateRelease => ({ tagName: r.tag_name, prerelease: r.prerelease === true, draft: false,
            name: r.name ?? null, publishedAt: r.published_at ?? null, htmlUrl: releases + "/tag/" + encodeURIComponent(r.tag_name) }));
}

export async function checkForUpdates() {
    if (pending) return;
    const session = captureAccountSession();
    const request = pending = new AbortController();
    const timeout = setTimeout(() => request.abort(), 15000);
    request.signal.addEventListener("abort", () => clearTimeout(timeout), { once: true });
    try {
        publish({ checking: true });
        if (request !== pending) return;
        const response = await fetch("https://api.github.com/repos/Herzchens/QuestUI/releases?per_page=100", {
            credentials: "omit", redirect: "error", signal: request.signal
        });
        if (!response.ok) throw new Error();
        const body = await response.json();
        if (!Array.isArray(body)) throw new Error();
        const candidates = packageReleaseCandidates(body);
        const next = selectLatestEligibleRelease(candidates, QUESTUI_VERSION, preferences().previews);
        if (pending !== request) return;
        installedRelease = candidates.find(r => r.tagName === QUESTUI_VERSION) ?? null;
        const installed = QUESTUI_VERSION;
        const now = Date.now();
        const saved = (globalThis as any).BdApi.Data.load("QuestUI", "releasePreference");
        const until = saved?.tag === next?.tagName && Number.isFinite(saved?.until) ? saved.until : null;
        const { suppression } = resolveUpdateSuppression(next?.tagName ?? "", saved?.skip === true ? saved.tag : null, until, now);
        publish({ checking: false, checkedAt: now, questUIHealth: { error: null, lastSuccessfulCheckAt: now },
            questUI: next ? { kind: "available", installed, release: next, suppression, snoozeUntil: suppression === "snoozed" ? saved.until : null }
                : { kind: "up-to-date", installed } });
        if (session && isCurrentAccountSession(session)) {
            // Reuse Vencord's account-scoped durable notice deduplication.
            const published = state.questUI;
            if (published.kind === "available" && published.suppression === null) {
                await recordAvailableUpdate("questui", published, session.accountId, () =>
                    pending === request && isCurrentAccountSession(session)
                    && state.questUI.kind === "available" && state.questUI.release.tagName === published.release.tagName
                    && state.questUI.suppression === null).catch(() => {});
            }
            if (pending === request && isCurrentAccountSession(session)) record("updates.checked", "Release check completed", next?.tagName ?? "No newer eligible BetterDiscord package found.", "success");
        }
    } catch {
        if (pending !== request) return;
        const message = "Could not load GitHub releases.";
        publish({ checking: false, questUIHealth: { ...state.questUIHealth, error: message }, questUI: { kind: "error", installed: QUESTUI_VERSION, message } });
        if (session && isCurrentAccountSession(session)) record("updates.failed", "Release check failed", "GitHub releases could not be loaded.", "warning");
    } finally {
        clearTimeout(timeout);
        if (pending === request) pending = undefined;
    }
}

export async function installReleasePackage(tag: string) {
    if (installation || state.questUI.kind !== "available" || state.questUI.release.tagName !== tag) return;
    const session = captureAccountSession();
    if (!session) throw new Error("Account unavailable.");
    const request = installation = new AbortController();
    const recordOutcome = (eventCode: string, summary: string, severity: "info" | "success" | "warning", message: string) => {
        if (!isCurrentAccountSession(session)) return;
        // Diagnostics cannot prevent or misrepresent a verified package installation.
        try {
            recordQuestUIEvent({ eventCode, summary, severity, category: "diagnostic",
                accountId: session.accountId, detail: { product: "questui", fromVersion: QUESTUI_VERSION, toVersion: tag, message } });
        } catch {}
    };
    recordOutcome("QUESTUI_UPDATE_STARTED", "QuestUI update started", "info", "Installing the signed BetterDiscord package.");
    let installed = false;
    try {
        const { installVerifiedPackage } = await import("./packageInstaller");
        const api = (globalThis as any).BdApi;
        await installVerifiedPackage(api.Plugins.folder, tag, QUESTUI_VERSION, request.signal,
            () => isCurrentAccountSession(session) && state.questUI.kind === "available" && state.questUI.release.tagName === tag);
        installed = true;
        if (!request.signal.aborted) {
            recordOutcome("QUESTUI_UPDATE_SUCCEEDED", "QuestUI update completed", "success", "Verified package installed. Reloading QuestUI.");
            // BetterDiscord reports a refused reload by returning false, not throwing.
            if (await api.Plugins.reload("QuestUI.plugin.js") === false) throw new Error("BetterDiscord refused the reload.");
        }
    } catch (error) {
        console.warn("[QuestUI] BetterDiscord update failed", error);
        if (!request.signal.aborted) {
            const message = installed ? "The signed package was installed, but reload failed. Restart Discord to apply it."
                : "Could not install the signed package. Check your connection, the signed tag and release files.";
            recordOutcome(installed ? "QUESTUI_PACKAGE_RELOAD_FAILED" : "QUESTUI_UPDATE_FAILED",
                installed ? "QuestUI reload failed" : "QuestUI update stopped", "warning", message);
            throw new Error(message);
        }
    } finally { installation = undefined; }
}
export const managedNative = null;
export function toastFailure(text: string) { showToast({ text }); }
function unsupported(): never { throw new Error("Managed source installation requires Vencord desktop."); }
export const relaunch = unsupported;
export const runManagedReleaseUpdate = unsupported;
export const runOrionUpdateDecision = unsupported;
export const recordOfficialPreflight = unsupported;
function suppress(skip: boolean) {
    const item = state.questUI;
    if (item.kind !== "available") return;
    const until = skip ? null : Date.now() + 86400000;
    try {
        (globalThis as any).BdApi.Data.save("QuestUI", "releasePreference", { tag: item.release.tagName, skip, until });
        publish({ questUI: { ...item, suppression: skip ? "skipped" : "snoozed", snoozeUntil: until } });
    } catch { toastFailure("Could not save the update preference."); }
}
export function saveSkippedUpdate() { suppress(true); }
export function saveUpdateReminder() { suppress(false); }
