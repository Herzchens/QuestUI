import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ts from "typescript";
import * as runtimeVersion from "../../src/plugin/version";
import * as scheduling from "../../src/plugin/scheduling";
import * as logic from "../../src/updates/logic";
import * as queue from "../../src/updates/serialTaskQueue";
import * as latestTask from "../../src/plugin/latestTask";

const source = readFileSync(new URL("../../src/updates/runtime.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
}).outputText;

const flush = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };

function fixture() {
    const preferences = {
        checkHours: 0, questUIIncludePrereleases: false, orionIncludePrereleases: false, checkOrion: false
    };
    let stored: unknown;
    const calls: string[] = [];
    const pending: Array<{ product: string; resolve: (value: unknown) => void; }> = [];
    let timer = 0;
    const timers = new Set<number>();
    const modules: Record<string, unknown> = {
        "../plugin/scheduling": scheduling,
        "@api/DataStore": {
            get: async () => stored,
            update: async (_key: string, updater: (value: unknown) => unknown) => { stored = updater(stored); }
        },
        "@api/PluginManager": { plugins: { OrionQuests: { version: "4.11.5" } } },
        "./logic": logic,
        "../plugin/version": { QUESTUI_VERSION: "1.6.0" },
        "./notificationEvents": { recordAvailableUpdate: async () => { throw Error("unexpected account notification"); } },
        "../plugin/accountSession": { captureAccountSession: () => null, isCurrentAccountSession: () => false },
        "./serialTaskQueue": queue,
        "../plugin/latestTask": latestTask
    };
    const fakeFetch = (url: string) => {
        const product = url.includes("discord-quest-completer") ? "orion" : "questui";
        calls.push(product);
        return new Promise(resolve => pending.push({ product, resolve }));
    };
    function finish(product: string) {
        const i = pending.findIndex(item => item.product === product);
        assert.ok(i >= 0, "Missing request: " + product);
        pending.splice(i, 1)[0].resolve({ ok: true, json: async () => [] });
    }
    const mod = { exports: {} as typeof import("../../src/updates/runtime") };
    new Function("require", "module", "exports", "fetch", "setTimeout", "clearTimeout", js)(
        (name: string) => { assert.ok(Object.hasOwn(modules, name), name); return modules[name]; },
        mod, mod.exports, fakeFetch,
        () => { const id = ++timer; timers.add(id); return id; },
        (id: number) => timers.delete(id)
    );
    const runtime = mod.exports;
    runtime.startUpdateChecks(() => preferences);
    const enable = (value: boolean) => {
        preferences.checkOrion = value;
        runtime.notifyUpdateSettingsChanged();
    };
    return { runtime, calls, pending, finish, enable, timers };
}

async function main() {
    // Explicit enablement must survive an active QuestUI-only manual check.
    const a = fixture();
    await flush();
    assert.deepEqual(a.calls, []);
    const first = a.runtime.checkForUpdates();
    await flush();
    assert.deepEqual(a.calls, ["questui"]);
    a.enable(true);
    a.enable(false);
    a.enable(true);
    await flush();
    assert.deepEqual(a.calls, ["questui"]);
    a.finish("questui");
    await first;
    await flush();
    assert.deepEqual(a.calls, ["questui", "questui", "orion"]);
    a.finish("questui");
    a.finish("orion");
    await flush();
    assert.equal(a.runtime.getUpdateSnapshot().orion.kind, "up-to-date");
    assert.equal(a.runtime.getUpdateSnapshot().checking, false);
    assert.equal(a.pending.length, 0);
    assert.equal(a.timers.size, 0);
    a.runtime.stopUpdateChecks();

    // A later disable cancels the deferred request.
    const b = fixture();
    await flush();
    const second = b.runtime.checkForUpdates();
    await flush();
    b.enable(true);
    b.enable(false);
    b.finish("questui");
    await second;
    await flush();
    assert.deepEqual(b.calls, ["questui"]);
    assert.equal(b.runtime.getUpdateSnapshot().orion.kind, "disabled");
    assert.equal(b.timers.size, 0);
    b.runtime.stopUpdateChecks();

    // Stop invalidates the deferred request, even if a late response arrives.
    const c = fixture();
    await flush();
    const third = c.runtime.checkForUpdates();
    await flush();
    c.enable(true);
    c.runtime.stopUpdateChecks();
    c.finish("questui");
    await third;
    await flush();
    assert.deepEqual(c.calls, ["questui"]);
    assert.equal(c.runtime.getUpdateSnapshot().checking, false);
    assert.equal(c.timers.size, 0);

    // An in-flight check already containing Orion satisfies enablement.
    const d = fixture();
    await flush();
    d.enable(true);
    await flush();
    assert.deepEqual(d.calls, ["questui", "orion"]);
    d.enable(false);
    d.enable(true);
    await flush();
    d.finish("questui");
    d.finish("orion");
    await flush();
    assert.deepEqual(d.calls, ["questui", "orion"]);
    assert.equal(d.runtime.getUpdateSnapshot().orion.kind, "up-to-date");
    assert.equal(d.timers.size, 0);
    d.runtime.stopUpdateChecks();
    console.log("QuestUI updater runtime regression tests - PASS");
}

async function betterDiscordLifecycle() {
    const source = readFileSync(new URL("../../src/platform/betterdiscord/updates.ts", import.meta.url), "utf8");
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const timers = new Set<() => void>();
    const runtime = {} as typeof import("../../src/platform/betterdiscord/updates");
    let account: { accountId: string } | null = null;
    let releases: unknown[] = [];
    const events: string[] = [];
    let installs = 0;
    let reloads = 0;
    const deps: Record<string, unknown> = {
        "../../updates/logic": logic,
        "../../plugin/version": runtimeVersion,
        "./controls": { preferences: () => ({ updateCheckStep: 1, previews: false }), subscribe: () => () => {} },
        "./balanceHost": { captureAccountSession: () => account, isCurrentAccountSession: (session: unknown) => account !== null && session === account },
        "../../updates/notificationEvents": { recordAvailableUpdate: async () => {} },
        "./events": { record() {}, recordQuestUIEvent: (event: { eventCode: string }) => { events.push(event.eventCode); } },
        "./packageInstaller": { installVerifiedPackage: async () => { installs++; } }
    };
    let checks = 0;
    const schedule = (fn: () => void) => { timers.add(fn); return fn; };
    const cancel = (fn: () => void) => timers.delete(fn);
    const fetch = async () => { checks++; return { ok: true, json: async () => releases }; };
    const host = { BdApi: { Data: { load: () => undefined },
        Plugins: { folder: "mock-plugins", reload: (file: string) => { assert.equal(file, "QuestUI.plugin.js"); reloads++; return false; } } } };
    new Function("exports", "require", "setInterval", "clearInterval", "setTimeout", "clearTimeout", "fetch", "globalThis", code)(
        runtime, (key: string) => { assert.ok(key in deps, key); return deps[key]; }, schedule, cancel, schedule, cancel, fetch, host
    );
    const unmount = runtime.subscribeUpdateState(() => {
        if (runtime.getUpdateSnapshot().automaticChecksEnabled) runtime.stopUpdates();
    });
    runtime.startUpdates();
    unmount();
    assert.equal(timers.size, 0, "stop during schedule publication must not strand an interval");
    runtime.startUpdates();
    const broken = runtime.subscribeUpdateState(() => { throw Error("unmounted panel"); });
    await runtime.checkForUpdates();
    broken();
    assert.equal(runtime.getUpdateSnapshot().questUI.kind, "up-to-date");
    await runtime.checkForUpdates();
    assert.equal(checks, 2, "a stale subscriber cannot lock subsequent requests");
    // A host refusal is not an installation failure: the verified bytes already changed.
    account = { accountId: "A" };
    releases = [{ tag_name: "v999.0.0", draft: false, prerelease: false, assets: [{ name: "QuestUI.plugin.js", state: "uploaded" }] }];
    await runtime.checkForUpdates();
    assert.equal(runtime.getUpdateSnapshot().questUI.kind, "available");
    await assert.rejects(runtime.installReleasePackage("v999.0.0"), /installed, but reload failed/);
    assert.equal(installs, 1);
    assert.equal(reloads, 1);
    assert.deepEqual(events, ["QUESTUI_UPDATE_STARTED", "QUESTUI_UPDATE_SUCCEEDED", "QUESTUI_PACKAGE_RELOAD_FAILED"]);
    runtime.stopUpdates();
    assert.equal(timers.size, 0);
}

void main().then(betterDiscordLifecycle).catch(error => { console.error(error); process.exitCode = 1; });
