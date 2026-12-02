import { captureAccountSession, isCurrentAccountSession } from "../plugin/accountSession";
import settings from "../plugin/settings";
import { ignoredQuestIds, isIgnoredQuestStateReady, subscribeIgnoredQuests } from "../quests/ignored/runtime";
import { getOrionControlSnapshot, invokeOrionQuestTaskControl, isOrionCommandReady, subscribeOrionControlState, syncOrionExclusions, revokeOrionExclusions } from "./integration";
import { ignoredActiveQuestIds } from "./ignorePolicy";

let generation = 0;
let started = false;
let busy = false;
let scheduled = false;
let timer: ReturnType<typeof setInterval> | undefined;
let release: (() => void) | undefined;
const attempts = new Map<string, number>();
const reportedPauseFailures = new Set<string>();

function schedule(): void {
    if (!started) return;
    if (!settings.store.orionIntegration) {
        revokeOrionExclusions();
        attempts.clear();
        reportedPauseFailures.clear();
        return;
    }
    if (scheduled || busy) return;
    scheduled = true;
    const epoch = generation;
    queueMicrotask(() => {
        if (epoch !== generation) return;
        scheduled = false;
        void reconcile(epoch).catch(error => console.warn("[QuestUI] Ignore reconciliation failed", error));
    });
}
async function reconcile(epoch: number): Promise<void> {
    if (!started || epoch !== generation || busy || !settings.store.orionIntegration || !isIgnoredQuestStateReady()) return;
    const session = captureAccountSession();
    if (!session || !isOrionCommandReady()) { syncOrionExclusions(false); return; }
    busy = true;
    try {
        if (syncOrionExclusions(false)) { attempts.clear(); reportedPauseFailures.clear(); return; }
        const ids = ignoredQuestIds(session.accountId);
        if (!ids.size) { attempts.clear(); reportedPauseFailures.clear(); return; }
        const active = ignoredActiveQuestIds(getOrionControlSnapshot(), ids);
        const keys = new Set(active.map(id => session.accountId + ":" + id));
        for (const key of attempts.keys()) if (!keys.has(key)) attempts.delete(key);
        for (const key of reportedPauseFailures) if (!keys.has(key)) reportedPauseFailures.delete(key);
        for (const id of active) {
            if (!started || epoch !== generation || !settings.store.orionIntegration || !isCurrentAccountSession(session)) break;
            if (!ignoredQuestIds(session.accountId).has(id) || !ignoredActiveQuestIds(getOrionControlSnapshot(), new Set([id])).length) continue;
            const key = session.accountId + ":" + id;
            const now = Date.now();
            if (now - (attempts.get(key) ?? -Infinity) < 1000) continue;
            attempts.set(key, now);
            try {
                await invokeOrionQuestTaskControl(id, "pause");
                reportedPauseFailures.delete(key);
            } catch (error) {
                if (started && epoch === generation && isCurrentAccountSession(session) && !reportedPauseFailures.has(key)) {
                    reportedPauseFailures.add(key);
                    console.warn("[QuestUI] Ignore enforcement could not pause an Orion Quest", error);
                }
            }
        }
    } finally { busy = false; }
}
export function notifyOrionIgnoreIntegrationChanged(): void {
    if (started) schedule();
}
export function startOrionIgnoreEnforcement(): void {
    if (started) return;
    started = true;
    generation++;
    const a = subscribeIgnoredQuests(schedule);
    const b = subscribeOrionControlState(schedule);
    release = () => { a(); b(); };
    timer = setInterval(schedule, 1000);
    schedule();
}
export function stopOrionIgnoreEnforcement(): void {
    started = false;
    generation++;
    scheduled = false;
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
    const errors: unknown[] = [];
    try { release?.(); release = undefined; } catch (error) { errors.push(error); }
    attempts.clear();
    reportedPauseFailures.clear();
    if (!revokeOrionExclusions()) errors.push(new Error("Orion exclusion policy revocation was not acknowledged."));
    if (errors.length) throw new AggregateError(errors, "Orion Ignore enforcement cleanup failed.");
}
