import { readFileSync } from "node:fs";
import * as ts from "typescript";
import * as scheduling from "../../src/plugin/scheduling";
import * as autoLogic from "../../src/quests/reload/autoLogic";
import assert from "node:assert/strict";

import {
    DEFAULT_QUEST_AUTO_RELOAD_MINUTES,
    DEFAULT_QUEST_AUTO_RELOAD_STEP,
    isCurrentQuestAutoReloadRun,
    nextQuestAutoReloadDelay,
    normalizeQuestAutoReloadMinutes,
    normalizeQuestAutoReloadStep,
    questAutoReloadMarkerLabel,
    questAutoReloadMinutesFromStep,
    QUEST_AUTO_RELOAD_MINUTES
} from "../../src/quests/reload/autoLogic";

assert.deepEqual([...QUEST_AUTO_RELOAD_MINUTES], [10, 20, 30, 60, 120, 240, 300, 720, 1440]);
assert.equal(DEFAULT_QUEST_AUTO_RELOAD_MINUTES, 300);
assert.equal(DEFAULT_QUEST_AUTO_RELOAD_STEP, 6);
assert.equal(normalizeQuestAutoReloadStep(999), 6);
assert.equal(questAutoReloadMinutesFromStep(0), 10);
assert.equal(questAutoReloadMinutesFromStep(6), 300);
assert.equal(questAutoReloadMinutesFromStep(8), 1440);
assert.equal(questAutoReloadMarkerLabel(0), "10m");
assert.equal(questAutoReloadMarkerLabel(1), "20m");
assert.equal(questAutoReloadMarkerLabel(2), "30m");
assert.equal(questAutoReloadMarkerLabel(3), "1h");
assert.equal(questAutoReloadMarkerLabel(4), "2h");
assert.equal(questAutoReloadMarkerLabel(5), "4h");
assert.equal(questAutoReloadMarkerLabel(6), "5h");
assert.equal(questAutoReloadMarkerLabel(7), "12h");
assert.equal(questAutoReloadMarkerLabel(8), "24h");
assert.equal(normalizeQuestAutoReloadMinutes(999), 300);

assert.equal(isCurrentQuestAutoReloadRun(true, 4, 4, "user-a", "user-a"), true);
assert.equal(isCurrentQuestAutoReloadRun(false, 4, 4, "user-a", "user-a"), false);
assert.equal(isCurrentQuestAutoReloadRun(true, 4, 5, "user-a", "user-a"), false);
assert.equal(isCurrentQuestAutoReloadRun(true, 4, 4, "user-a", "user-b"), false);
assert.equal(isCurrentQuestAutoReloadRun(true, 4, 4, "user-a", null), false);

const minute = 60 * 1000;
assert.equal(nextQuestAutoReloadDelay(null, null, 1_000, 300), 0);
assert.equal(nextQuestAutoReloadDelay(1_000, null, 1_000 + 299 * minute, 300), minute);
assert.equal(nextQuestAutoReloadDelay(1_000, null, 1_000 + 300 * minute, 300), 0);
assert.equal(nextQuestAutoReloadDelay(1_000, 1_000 + 100 * minute, 1_000 + 200 * minute, 300), 200 * minute);
assert.equal(nextQuestAutoReloadDelay(null, 1_000, 1_000 + 9 * minute, 10), minute);
assert.equal(nextQuestAutoReloadDelay(null, 1_000, 1_000 + 10 * minute, 10), 0);

console.log("QuestUI background Quest reload scheduling tests - PASS");

assert.equal(nextQuestAutoReloadDelay(8e15, null, 1700000000000, 10), 0);

async function testAutoReloadRuntime() {
    const source = readFileSync(new URL("../../src/quests/reload/auto.ts", import.meta.url), "utf8");
    const js = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
    }).outputText;
    let now = 1700000000000, serial = 0, calls = 0, logs = 0, writes = 0;
    let session = { accountId: "A", generation: 1 };
    let stored: unknown;
    let preferences = { enabled: true, intervalMinutes: 10 };
    const timers = new Map<number, { callback: () => void; delay: number; }>();
    const listeners = new Set<() => void>();
    const completions: Array<{ resolve: () => void; reject: (error: Error) => void; }> = [];
    class Clock extends Date { static now() { return now; } }
    const modules: Record<string, unknown> = {
        "../../plugin/scheduling": scheduling,
        "@api/DataStore": {
            get: async () => stored,
            update: async (_key: string, fn: (old: unknown) => unknown) => { writes++; stored = fn(stored); }
        },
        "@webpack/common": { UserStore: {
            getCurrentUser: () => ({ id: session.accountId }),
            addChangeListener: (fn: () => void) => listeners.add(fn),
            removeChangeListener: (fn: () => void) => listeners.delete(fn)
        } },
        "../../eventLog/runtime": { recordQuestUIEvent: () => { logs++; } },
        "../ignored/runtime": { isIgnoredQuestStateReady: () => true },
        "./autoLogic": autoLogic,
        "./native": { reloadQuestList: () => { calls++; return new Promise<void>((resolve, reject) => completions.push({ resolve, reject })); } },
        "../../plugin/accountSession": { captureAccountSession: () => session, isCurrentAccountSession: (s: unknown) => s === session }
    };
    const mod = { exports: {} as typeof import("../../src/quests/reload/auto") };
    new Function("require", "module", "exports", "Date", "setTimeout", "clearTimeout", js)(
        (name: string) => { assert.ok(Object.hasOwn(modules, name), name); return modules[name]; }, mod, mod.exports, Clock,
        (callback: () => void, delay: number) => { const id = ++serial; timers.set(id, { callback, delay }); return id; },
        (id: number) => timers.delete(id)
    );
    const r = mod.exports;
    const flush = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
    function fire() {
        assert.equal(timers.size, 1);
        const [id, task] = [...timers][0];
        timers.delete(id);
        now += task.delay;
        task.callback();
    }
    r.startQuestAutoReload(() => preferences);
    await flush();
    fire(); await flush();
    assert.equal(calls, 1);
    // A setting change after the old interval has elapsed must not add a
    // second observer to the same native operation or duplicate its log.
    now += 20 * minute;
    for (let i = 0; i < 50; i++) r.notifyQuestAutoReloadSettingsChanged();
    await flush();
    assert.equal(timers.size, 0);
    assert.equal(calls, 1);
    completions.shift()!.resolve(); await flush();
    assert.equal(writes, 1);
    assert.equal(timers.size, 1);
    // An old timer delivered after replacement cannot clear the new owner.
    const stale = [...timers.values()][0].callback;
    preferences = { enabled: true, intervalMinutes: 20 };
    r.notifyQuestAutoReloadSettingsChanged(); await flush();
    stale(); await flush();
    assert.equal(calls, 1);
    assert.equal(timers.size, 1);
    fire(); await flush();
    assert.equal(calls, 2);
    preferences.enabled = false;
    r.notifyQuestAutoReloadSettingsChanged(); await flush();
    completions.shift()!.reject(Error("failed")); await flush();
    assert.equal(logs, 1);
    assert.equal(timers.size, 0);
    preferences.enabled = true;
    r.notifyQuestAutoReloadSettingsChanged(); await flush();
    fire(); await flush();
    assert.equal(calls, 3);
    session = { accountId: "B", generation: 2 };
    for (const listener of [...listeners]) listener();
    fire(); await flush();
    assert.equal(calls, 4);
    completions.shift()!.reject(Error("stale account")); await flush();
    assert.equal(logs, 1);
    assert.equal(timers.size, 0);
    completions.shift()!.resolve(); await flush();
    assert.equal(writes, 2);
    assert.equal(timers.size, 1);
    r.stopQuestAutoReload();
    assert.equal(timers.size, 0);
    assert.equal(listeners.size, 0);
    console.log("QuestUI auto-reload timer and in-flight ownership regression - PASS");
}
void testAutoReloadRuntime().catch(error => { console.error(error); process.exitCode = 1; });
