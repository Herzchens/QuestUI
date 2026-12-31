import { readFileSync } from "node:fs";
import * as ts from "typescript";
import * as centerLogic from "../../src/notifications/centerLogic";
import assert from "node:assert/strict";

import {
    ensureNotificationCenterAccount,
    notificationCenterAccountState,
    notificationCenterItems,
    notificationCenterPresentation,
    notificationQuestMeta,
    updateNotificationCenterAccount
} from "../../src/notifications/centerLogic";
import type { EventLogEvent } from "../../src/eventLog/types";
import { normalizePersistedEvent } from "../../src/eventLog/validation";
import { findQuestByIdentity, safeQuestArtworkUrl, taskTypeForKey } from "../../src/quests/presentationLogic";
import { formatQuestRewardLabel } from "../../src/orbs/rewards";
import { availableUpdateNoticeVersion, rememberUpdateNotice } from "../../src/updates/notificationLogic";

function event(overrides: Partial<EventLogEvent> = {}): EventLogEvent {
    return {
        schemaVersion: 1,
        id: "evt-1",
        timestamp: 200,
        accountId: "acct-a",
        accountUsername: "A",
        source: "questui",
        severity: "info",
        category: "quest",
        captureSource: "questui",
        eventCode: "QUEST_NEW_AVAILABLE",
        summary: "Quest One is available to accept",
        quest: { id: "q1", name: "Quest One", taskType: "PLAY_ON_DESKTOP" },
        detail: null,
        ...overrides
    };
}

assert.equal(notificationCenterPresentation(event())?.title, "New quest available");
assert.equal(notificationCenterPresentation(event({ severity: "success", eventCode: "QUEST_ACCEPT_SUCCEEDED", summary: "Quest accepted" }))?.title, "Quest accepted");
assert.equal(notificationCenterPresentation(event({ severity: "success", eventCode: "QUEST_CLAIM_SUCCEEDED", summary: "Quest reward claimed" }))?.title, "Reward claimed");
assert.equal(notificationCenterPresentation(event({ severity: "success", eventCode: "QUEST_CLAIM_ALL_SUCCEEDED", summary: "Claim all completed" })), null);
for (const eventCode of ["QUEST_ACCEPT_SUCCEEDED", "QUEST_CLAIM_SUCCEEDED", "CLAIM_SUCCEEDED"]) {
    assert.equal(notificationCenterPresentation(event({ eventCode, detail: { storeConfirmed: false } })), null);
}
assert.equal(notificationCenterPresentation(event({ eventCode: "QUEST_CLAIM_SUBMITTED" })), null);
assert.equal(notificationCenterPresentation(event({ eventCode: "QUEST_ACCEPT_SUBMITTED" })), null);
assert.equal(notificationCenterPresentation(event({ source: "orion", eventCode: "ORION_TASK_ABORTED", severity: "error" }))?.title, "Quest failed");
assert.equal(notificationCenterPresentation(event({ source: "orion", eventCode: "ORION_HEARTBEAT_TIMEOUT", severity: "error" }))?.title, "Quest failed");
assert.equal(notificationCenterPresentation(event({ source: "orion", eventCode: "heartbeat.give_up", severity: "error" })), null);
assert.equal(notificationCenterPresentation(event({ source: "orion", eventCode: "task.failed", severity: "error" }))?.title, "Quest failed");

assert.equal(notificationCenterPresentation(event({ source: "orion", severity: "success", eventCode: "task.started", summary: "Task started" })), null);
assert.equal(notificationCenterPresentation(event({ source: "orion", severity: "success", eventCode: "task.completed", summary: "Task completed" })), null);
assert.equal(notificationCenterPresentation(event({ severity: "success", eventCode: "QUEST_READY_TO_CLAIM", summary: "Ready to claim" })), null);
assert.equal(notificationCenterPresentation(event({ source: "orion", severity: "info", eventCode: "engine.stopped", summary: "Engine stopped" })), null);
for (const product of ["QUESTUI", "ORION"]) {
    for (const [outcome, tone] of [["AVAILABLE", "info"], ["SUCCEEDED", "success"], ["FAILED", "error"]]) {
        const item = notificationCenterPresentation(event({
            source: "questui", eventCode: product + "_UPDATE_" + outcome,
            detail: { fromVersion: "v1.0.0", toVersion: "v1.1.0", restartRequired: true, message: "Build failed" }
        }));
        assert.equal(item?.kind, "update");
        assert.equal(item?.tone, tone);
        assert.equal(item?.description, outcome === "SUCCEEDED" ? "Restart Discord to apply the update." : outcome === "FAILED" ? "Build failed" : "");
    }
}
assert.equal(notificationCenterPresentation(event({ eventCode: "QUESTUI_UPDATE_STARTED" })), null);
assert.equal(notificationCenterPresentation(event({ eventCode: "ORION_UPDATE_DECISION_REQUIRED" })), null);
assert.equal(notificationCenterPresentation(event({ eventCode: "ORION_UPDATE_KEPT" })), null);

const taskFailure = event({
    id: "evt-error",
    source: "orion",
    severity: "error",
    eventCode: "task.failed",
    summary: "Quest failed",
    detail: { message: "Failed to attach to quest session.", terminal: true }
});
assert.equal(notificationCenterPresentation(taskFailure)?.title, "Quest failed");
assert.equal(notificationCenterPresentation(taskFailure)?.description, "Failed to attach to quest session.");

assert.equal(notificationCenterPresentation(event({
    source: "orion",
    severity: "error",
    eventCode: "claim.failed",
    summary: "Claim failed",
    detail: { message: "Discord rejected the claim.", terminal: true }
}))?.title, "Claim failed");

assert.equal(notificationCenterPresentation(event({
    severity: "warning",
    eventCode: "QUEST_CLAIM_ALL_STOPPED",
    summary: "Claim all stopped for Discord verification",
    detail: { message: "Discord verification required." }
}))?.title, "Claim All needs attention");

assert.equal(notificationCenterPresentation(event({ severity: "error", eventCode: "QUEST_CLAIM_ALL_STOPPED", detail: { httpStatus: 429 } }))?.title, "Claim All stopped");

assert.equal(notificationCenterPresentation(event({
    severity: "error",
    category: "runtime",
    eventCode: "SOME_RUNTIME_ERROR",
    summary: "Internal runtime error",
    detail: { terminal: true }
})), null);

assert.equal(notificationCenterPresentation(event({
    source: "orion",
    severity: "warning",
    category: "network",
    eventCode: "network.retry",
    summary: "Retrying request",
    detail: { terminal: false, retryable: true }
})), null);


for (const eventCode of ["system.enrollment_blocked", "ORION_ENROLLMENT_BLOCKED"]) {
    for (const severity of ["warning", "error"] as const) {
        const item = notificationCenterPresentation(event({
            source: "orion", category: "runtime", eventCode, severity, quest: null,
            summary: "Discord is not letting this account accept new quests.",
            detail: { message: "New enrollments are blocked; accepted quests keep running." }
        }));
        assert.equal(item?.type, "blocked");
        assert.equal(item?.title, "Quest enrollment blocked");
        assert.equal(item?.tone, severity);
    }
}

let state = ensureNotificationCenterAccount(null, "acct-a", 150);
let account = notificationCenterAccountState(state, "acct-a");
assert.ok(account);
assert.equal(account.readThrough, 150);

let items = notificationCenterItems([
    event({ id: "new", timestamp: 200 }),
    event({ id: "old", timestamp: 100 }),
    event({ id: "other", timestamp: 250, accountId: "acct-b" })
], "acct-a", account);
assert.equal(items.length, 2);
assert.equal(items[0].id, "new");
assert.equal(items[0].read, false);
assert.equal(items[1].read, true);

state = updateNotificationCenterAccount(state, "acct-a", { readThrough: 250 });
account = notificationCenterAccountState(state, "acct-a")!;
items = notificationCenterItems([event({ id: "new", timestamp: 200 })], "acct-a", account);
assert.equal(items[0].read, true);

state = updateNotificationCenterAccount(state, "acct-a", { clearedThrough: 210, readThrough: 210 });
account = notificationCenterAccountState(state, "acct-a")!;
items = notificationCenterItems([
    event({ id: "hidden", timestamp: 200 }),
    event({ id: "future", timestamp: 220 })
], "acct-a", account);
assert.deepEqual(items.map(item => item.id), ["future"]);

const matching = [{ id: "q1", name: "Same name" }, { id: "q2", name: "Same name" }, { id: "q3", name: "Unique" }];
assert.equal(findQuestByIdentity({ id: "q2", name: "Same name" }, matching)?.id, "q2");
assert.equal(findQuestByIdentity({ id: "missing", name: "Unique" }, matching), null);
assert.equal(findQuestByIdentity({ name: "Same name" }, matching), null);
assert.equal(findQuestByIdentity({ name: " unique " }, matching)?.id, "q3");
assert.equal(taskTypeForKey("PLAY_ON_DESKTOP"), "play");
assert.equal(taskTypeForKey("WATCH_VIDEO"), "video");

const artwork = "https://cdn.discordapp.com/quests/123/game_tile.png";
assert.equal(safeQuestArtworkUrl(artwork + "?token=secret#fragment"), artwork);
for (const unsafe of ["https://evil.example/quests/123/a.png", "https://cdn.discordapp.com.evil.example/quests/123/a.png", "http://cdn.discordapp.com/quests/123/a.png", "https://user:pass@cdn.discordapp.com/quests/123/a.png", "https://cdn.discordapp.com/attachments/123/a.png", "javascript:alert(1)"]) {
    assert.equal(safeQuestArtworkUrl(unsafe), null);
}
const reward = { kind: "orbs", label: "200 Orbs", orbQuantity: 200, boostedOrbQuantity: 240 };
assert.equal(formatQuestRewardLabel(reward, true), "240 Orbs");
assert.equal(formatQuestRewardLabel(reward, false), "200 Orbs");

const historical = normalizePersistedEvent(event({
    id: "batch-reward",
    timestamp: 300,
    severity: "success",
    eventCode: "QUEST_CLAIM_SUCCEEDED",
    quest: { id: "q1", name: "Quest One", taskType: "PLAY_ON_DESKTOP", rewardLabel: "240 Orbs", artworkDark: artwork + "?token=secret", artworkLight: "https://evil.example/a.png" },
    detail: { storeConfirmed: true, claimMode: "batch" }
}))!;
assert.equal(historical.quest?.artworkDark, artwork);
assert.equal(historical.quest?.artworkLight, undefined);
const rewardItems = notificationCenterItems([
    historical,
    event({ id: "batch-summary", timestamp: 301, eventCode: "QUEST_CLAIM_ALL_SUCCEEDED", quest: null }),
    event({ id: "unconfirmed", timestamp: 302, eventCode: "QUEST_CLAIM_SUCCEEDED", detail: { storeConfirmed: false } }),
    event({ id: "foreign", timestamp: 303, accountId: "acct-b", eventCode: "QUEST_CLAIM_SUCCEEDED" })
], "acct-a", account);
assert.equal(rewardItems.length, 1);
assert.equal(notificationQuestMeta(rewardItems[0], null), "Quest One · Reward: 240 Orbs");
assert.equal(notificationQuestMeta(rewardItems[0], { name: "Changed", rewardLabel: "200 Orbs" }), "Quest One · Reward: 240 Orbs");

const updateRow = notificationCenterItems([
    event({ id: "update", timestamp: 304, eventCode: "ORION_UPDATE_AVAILABLE", quest: null,
        detail: { fromVersion: "v4.10.7", toVersion: "v4.11.0" } }),
    event({ id: "other-update", timestamp: 305, accountId: "acct-b", eventCode: "QUESTUI_UPDATE_SUCCEEDED" })
], "acct-a", account);
assert.equal(updateRow.length, 1);
assert.equal(notificationQuestMeta(updateRow[0], null), "v4.10.7 → v4.11.0");
let history = rememberUpdateNotice(null, "123", "questui", "v1.6.0-beta3");
assert.equal(history.added, true);
history = rememberUpdateNotice(history.history, "123", "questui", "v1.6.0-beta3");
assert.equal(history.added, false);
history = rememberUpdateNotice(history.history, "123", "orion", "v1.6.0-beta3");
assert.equal(history.added, true);
history = rememberUpdateNotice(history.history, "456", "questui", "v1.6.0-beta3");
assert.equal(history.added, true);
assert.equal(rememberUpdateNotice(history.history, "123", "questui", "v1.6.0-beta3").added, false);
assert.equal(rememberUpdateNotice({}, "123", "questui", "invalid").added, false);
assert.equal(availableUpdateNoticeVersion({ kind: "up-to-date", installed: "v1.0.0" }), null);
const available = { kind: "available" as const, installed: "v1.0.0", release: {
    tagName: "v1.1.0", name: null, htmlUrl: "https://github.com/Herzchens/QuestUI/releases/tag/v1.1.0",
    publishedAt: null, prerelease: false, draft: false as const
}, suppression: null, snoozeUntil: null };
assert.equal(availableUpdateNoticeVersion(available), "v1.1.0");
assert.equal(availableUpdateNoticeVersion({ ...available, suppression: "skipped" }), null);
assert.equal(availableUpdateNoticeVersion({ ...available, suppression: "snoozed" }), null);


function testArtworkLifecycle() {
    const source = readFileSync(new URL("../../src/notifications/NotificationCenter.tsx", import.meta.url), "utf8");
    const ast = ts.createSourceFile("NotificationCenter.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const declaration = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "NotificationArtworkImage");
    assert.ok(declaration);
    const code = ts.transpileModule(declaration.getText(ast), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText;
    type Node = { type: unknown; props: Record<string, any>; };
    const jsx = (type: unknown, props: Record<string, any>): Node => ({ type, props });
    let status = "loading";
    const render = new Function("require", "exports", "useState", "NotificationFallbackIcon", code + "\nreturn NotificationArtworkImage;")(
        () => ({ jsx, jsxs: jsx, Fragment: "fragment" }),
        {},
        () => [status, (value: string) => { status = value; }],
        "fallback-icon"
    ) as (props: { displayUrl: string | null; pixel: boolean; item: unknown; }) => Node;
    const children = (displayUrl: string | null, pixel = false): Node[] =>
        (render({ displayUrl, pixel, item: {} }).props.children as Node[]).filter(Boolean);
    assert.deepEqual(children(null).map(node => node.type), ["span"]);
    for (const pixel of [false, true]) {
        status = "loading";
        const loading = children("test.png", pixel);
        assert.deepEqual(loading.map(node => node.type), ["span", "img"]);
        assert.equal(loading[1].props.style.visibility, "hidden");
        assert.equal(loading[1].props["data-terminal-pixel"], pixel ? "true" : undefined);
        loading[1].props.onLoad();
        const loaded = children("test.png", pixel);
        assert.deepEqual(loaded.map(node => node.type), ["img"]);
        assert.equal(loaded[0].props.style, undefined);
        loaded[0].props.onError();
        assert.deepEqual(children("test.png", pixel).map(node => node.type), ["span"]);
    }
    // URL identity remounts the child, so failed artwork cannot poison a new URL.
    assert.ok(source.includes('key={displayUrl ?? ""} displayUrl={displayUrl}'));
    assert.ok(source.includes("{(quest || savedTask) && ("));
}
testArtworkLifecycle();

// Preferences are effective for future events only, not retroactive filters.
let prefs = ensureNotificationCenterAccount(null, "acct-a", 100);
prefs = centerLogic.setNotificationCenterMode(prefs, "acct-a", "reward", "silent", 200);
prefs = centerLogic.setNotificationCenterMode(prefs, "acct-a", "reward", "disabled", 300);
prefs = centerLogic.setNotificationCenterMode(prefs, "acct-a", "reward", "notify", 400);
const claims = [150, 250, 350, 450].map(timestamp => event({ id: String(timestamp), timestamp, eventCode: "QUEST_CLAIM_SUCCEEDED" }));
const selectedAccount = notificationCenterAccountState(prefs, "acct-a")!;
assert.deepEqual(notificationCenterItems(claims, "acct-a", selectedAccount).map(x => [x.id, x.read]), [["450", false], ["250", true], ["150", false]]);
assert.equal(centerLogic.notificationCenterMode(selectedAccount, "reward"), "notify");
assert.equal(centerLogic.notificationCenterMode(selectedAccount, "accepted"), "notify");
assert.equal(centerLogic.notificationCenterMode(notificationCenterAccountState(prefs, "acct-b"), "reward"), "notify");
const markedUnread = updateNotificationCenterAccount(prefs, "acct-a", { readThrough: 0 });
assert.equal(notificationCenterItems(claims, "acct-a", notificationCenterAccountState(markedUnread, "acct-a")!).find(x => x.id === "250")?.read, true);
assert.equal(notificationCenterItems(claims, "acct-a", notificationCenterAccountState(JSON.parse(JSON.stringify(prefs)), "acct-a")!).length, 3);
assert.equal(centerLogic.notificationCenterMode({ initializedAt: 0, readThrough: 0, clearedThrough: 0 }, "reward"), "notify");
assert.equal(centerLogic.NOTIFICATION_CENTER_TYPES.length, new Set(centerLogic.NOTIFICATION_CENTER_TYPES.map(x => x.id)).size);

console.log("QuestUI Notification Center logic tests - PASS");

async function testCenterPersistence() {
    let stored = centerLogic.ensureNotificationCenterAccount(null, "acct-a", 100);
    let reads = 0, writes = 0, failRead = true, failWrite = false, blockWrite = false;
    let releaseWrite: () => void = () => {};
    const source = readFileSync(new URL("../../src/notifications/centerRuntime.ts", import.meta.url), "utf8");
    const js = ts.transpileModule(source, {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
    }).outputText;
    const modules: Record<string, unknown> = {
        "./centerLogic": centerLogic,
        "@api/DataStore": {
            get: async () => { reads++; if (failRead) throw Error("read failed"); return structuredClone(stored); },
            update: async (_key: string, update: (value: unknown) => typeof stored) => {
                writes++;
                const next = update(structuredClone(stored));
                if (blockWrite) await new Promise<void>(resolve => { releaseWrite = resolve; });
                if (failWrite) throw Error("aborted");
                stored = next;
            }
        }
    };
    const mod = { exports: {} as typeof import("../../src/notifications/centerRuntime") };
    new Function("require", "module", "exports", js)(
        (name: string) => { assert.ok(Object.hasOwn(modules, name)); return modules[name]; }, mod, mod.exports
    );
    const r = mod.exports;
    const flush = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
    r.preloadNotificationCenterState();
    await flush();
    assert.equal(reads, 1);
    assert.equal(r.getNotificationCenterAccountState("acct-a"), null);
    await assert.rejects(r.ensureNotificationCenterAccountState("acct-a", 900), /read failed/);
    assert.equal(writes, 0);
    failRead = false;
    await Promise.all([r.ensureNotificationCenterAccountState("acct-a", 900), r.ensureNotificationCenterAccountState("acct-a", 900)]);
    assert.equal(reads, 3);
    assert.equal(writes, 0);
    assert.equal(r.getNotificationCenterAccountState("acct-a")?.readThrough, 100);
    blockWrite = true;
    failRead = true;
    const mark = r.markNotificationCenterAllRead("acct-a", 200);
    await flush();
    assert.equal(r.getNotificationCenterAccountState("acct-a")?.readThrough, 100);
    blockWrite = false;
    releaseWrite();
    await mark;
    assert.equal(r.getNotificationCenterAccountState("acct-a")?.readThrough, 200);
    assert.equal(reads, 3);
    failWrite = true;
    await assert.rejects(r.clearNotificationCenter("acct-a", 300), /persist/);
    assert.equal(r.getNotificationCenterAccountState("acct-a")?.clearedThrough, 0);
    assert.equal(r.getNotificationCenterAccountState("acct-a")?.readThrough, 200);
    failWrite = false;
    await r.clearNotificationCenter("acct-a", 400);
    assert.equal(r.getNotificationCenterAccountState("acct-a")?.clearedThrough, 400);
    assert.deepEqual(r.getNotificationCenterAccountState("acct-a"), stored.accounts["acct-a"]);
    await r.saveNotificationCenterMode("acct-a", "reward", "silent");
    await r.saveNotificationCenterMode("acct-b", "reward", "disabled");
    assert.equal(centerLogic.notificationCenterMode(r.getNotificationCenterAccountState("acct-a"), "reward"), "silent");
    assert.equal(centerLogic.notificationCenterMode(r.getNotificationCenterAccountState("acct-b"), "reward"), "disabled");
    failWrite = true;
    await assert.rejects(r.saveNotificationCenterMode("acct-a", "reward", "disabled"), /persist/);
    assert.equal(centerLogic.notificationCenterMode(r.getNotificationCenterAccountState("acct-a"), "reward"), "silent");
    console.log("Notification Center durable state regression - PASS");
}
void testCenterPersistence().catch(error => { console.error(error); process.exitCode = 1; });
