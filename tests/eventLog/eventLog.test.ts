import { sanitizeDiagnosticDetail } from "../../src/eventLog/redaction";
import { createOwnedTaskQueue } from "../../src/plugin/latestTask";
import { createOrderedReadBatch } from "../../src/eventLog/orderedReadBatch";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readLogText, replaceLogFile } from "../../src/eventLog/storage";
import { createPageSessionStore } from "../../src/eventLog/sessionStore";

import {
    collectEventAccountUsernames,
    eventBelongsToAccount,
    eventMatchesAccountScopes,
    eventVisibleForAccount,
    isLegacyUnscopedEvent,
    normalizeEventAccountId,
    sameEventAccountScope,
    UNAVAILABLE_ACCOUNT_SCOPE
} from "../../src/eventLog/account";
import {
    classifyConsoleEvent,
    consoleEventSource,
    consoleArgsToText,
    inferEventCategory,
    sanitizeEventText
} from "../../src/eventLog/logic";
import {
    compareEventLogOrder,
    cursorFromEvent,
    eventLogCursorStartIndex,
    pageSortedEventLogEvents,
    sortEventLogEvents
} from "../../src/eventLog/pagination";
import type { EventLogEvent, EventLogSeverity, EventLogSort } from "../../src/eventLog/types";
import { normalizePersistedEvent } from "../../src/eventLog/validation";
import { buildEventLogVirtualLayout, eventLogVirtualRange } from "../../src/eventLog/virtualization";

assert.equal(consoleEventSource(["%c Vencord %c %c OrionQuests ", "style", "", "style", '[Task] Aborted "Quest A": heartbeat watchdog timeout']), "orion");
assert.equal(consoleEventSource(["Discord random log"]), null);

const aborted = classifyConsoleEvent("orion", "error", '[OrionQuests] [Task] Aborted "Quest A": heartbeat watchdog timeout');
assert.equal(aborted.eventCode, "ORION_HEARTBEAT_TIMEOUT");
assert.equal(aborted.questName, "Quest A");
assert.equal(aborted.severity, "error");
assert.equal(aborted.category, "network");

const completed = classifyConsoleEvent("orion", "info", '[OrionQuests] [Task] Completed "Quest B"!');
assert.equal(completed.eventCode, "ORION_TASK_COMPLETED");
assert.equal(completed.severity, "success");
assert.equal(completed.category, "quest");

const cycle = classifyConsoleEvent("orion", "info", "[OrionQuests] [Cycle] Starting loop #3...");
assert.equal(cycle.eventCode, "ORION_CYCLE_STARTED");
assert.equal(cycle.category, "runtime");

const retry = classifyConsoleEvent("orion", "warn", "[OrionQuests] [Network] Retry 2/4 in 1.5s (HTTP 429)");
assert.equal(retry.eventCode, "ORION_NETWORK_RETRY");
assert.equal(retry.category, "network");
assert.equal(retry.detail.httpStatus, 429);

const enroll = classifyConsoleEvent("orion", "info", '[OrionQuests] [Enroll] Auto-enroll is off, waiting for you to accept "Quest C" in Discord.');
assert.equal(enroll.eventCode, "ORION_ENROLL_WAITING");
assert.equal(enroll.questName, "Quest C");
assert.equal(enroll.category, "quest");

const claim = classifyConsoleEvent("orion", "warn", '[OrionQuests] [Claim] Captcha required for "Quest D". Use Discord\'s UI button.');
assert.equal(claim.eventCode, "ORION_CLAIM_CAPTCHA_REQUIRED");
assert.equal(claim.category, "quest");

const bypass = classifyConsoleEvent("orion", "info", '[OrionQuests] [Bypass] Achievement OAuth bypass is off in settings; skipping "Quest E".');
assert.equal(bypass.eventCode, "ORION_BYPASS_SKIPPED");
assert.equal(bypass.category, "diagnostic");

const achievement = classifyConsoleEvent("orion", "warn", "[OrionQuests] [Achievement] Heartbeat rejected (HTTP 403). Falling back to bypass.");
assert.equal(achievement.eventCode, "ORION_ACHIEVEMENT_FALLBACK");
assert.equal(achievement.category, "quest");

const startup = classifyConsoleEvent("orion", "info", "[OrionQuests] [Startup] Discord has not sent its quest list yet. Waiting for it before the first cycle.");
assert.equal(startup.eventCode, "ORION_STARTUP_WAITING");
assert.equal(startup.category, "runtime");

const patcher = classifyConsoleEvent("orion", "warn", "[OrionQuests] [Patcher] Could not restore showCurrentGame from a previous session: nope");
assert.equal(patcher.eventCode, "ORION_PATCHER_WARNING");
assert.equal(patcher.category, "runtime");

assert.equal(inferEventCategory({ source: "orion", eventCode: "ORION_NETWORK_HTTP", summary: "old row without category" }), "network");
assert.equal(inferEventCategory({ source: "orion", eventCode: "ORION_CLAIM_SUCCEEDED", summary: "old row without category" }), "quest");
assert.equal(inferEventCategory({ source: "questui", eventCode: "QUESTUI_EVENT_LOG_STARTED", summary: "old row without category" }), "diagnostic");

const sanitized = sanitizeEventText("Authorization: Bearer secret access_token=abc ?code=oauth-secret");
assert.ok(!sanitized.includes("secret"));
assert.ok(!sanitized.includes("abc"));
assert.ok(!sanitized.includes("oauth-secret"));
assert.ok(sanitized.includes("[REDACTED]"));

assert.equal(normalizeEventAccountId(" 123456789 "), "123456789");
assert.equal(normalizeEventAccountId("   "), null);
assert.equal(normalizeEventAccountId(null), null);
assert.equal(eventBelongsToAccount({ accountId: "111" }, "111"), true);
assert.equal(eventBelongsToAccount({ accountId: "111" }, "222"), false);
assert.equal(eventBelongsToAccount({}, "111"), false);
assert.equal(eventBelongsToAccount({ accountId: null }, UNAVAILABLE_ACCOUNT_SCOPE), false);
assert.equal(isLegacyUnscopedEvent({}), true);
assert.equal(isLegacyUnscopedEvent({ accountId: null }), true);
assert.equal(isLegacyUnscopedEvent({ accountId: "111" }), false);
assert.equal(eventVisibleForAccount({ accountId: "111" }, "111", true), true);
assert.equal(eventVisibleForAccount({ accountId: "222" }, "111", true), false);
assert.equal(eventVisibleForAccount({}, "111", true), true);
assert.equal(eventVisibleForAccount({}, "111", false), false);
assert.equal(eventVisibleForAccount({}, UNAVAILABLE_ACCOUNT_SCOPE, true), true);
assert.equal(sameEventAccountScope({}, { accountId: null }), true);
assert.equal(sameEventAccountScope({ accountId: "111" }, { accountId: "111" }), true);
assert.equal(sameEventAccountScope({ accountId: "111" }, { accountId: "222" }), false);
assert.equal(eventMatchesAccountScopes({ accountId: "111" }, "111", ["current"]), true);
assert.equal(eventMatchesAccountScopes({ accountId: "222" }, "111", ["current"]), false);
assert.equal(eventMatchesAccountScopes({ accountId: "222" }, "111", ["other"]), true);
assert.equal(eventMatchesAccountScopes({ accountId: "111" }, "111", ["other"]), false);
assert.equal(eventMatchesAccountScopes({}, "111", ["other"]), true);
assert.equal(eventMatchesAccountScopes({ accountId: "111" }, "111", ["current", "other"]), true);
assert.equal(eventMatchesAccountScopes({ accountId: "222" }, "111", ["current", "other"]), true);
assert.equal(eventMatchesAccountScopes({ accountId: "111" }, "111", []), false);

const accountNames = collectEventAccountUsernames([
    {
        schemaVersion: 1,
        id: "older-name",
        timestamp: 100,
        accountId: "111",
        accountUsername: "oldname",
        source: "questui",
        severity: "info",
        captureSource: "questui",
        eventCode: "TEST",
        summary: "old"
    },
    {
        schemaVersion: 1,
        id: "switch",
        timestamp: 300,
        accountId: "222",
        accountUsername: "pnuyn",
        source: "questui",
        severity: "info",
        captureSource: "questui",
        eventCode: "QUESTUI_ACCOUNT_CHANGED",
        summary: "Discord account changed",
        detail: { previousAccountId: "111", previousAccountUsername: "itzherzchen" }
    },
    {
        schemaVersion: 1,
        id: "newer-name",
        timestamp: 200,
        accountId: "111",
        accountUsername: "intermediate",
        source: "questui",
        severity: "info",
        captureSource: "questui",
        eventCode: "TEST",
        summary: "middle"
    }
]);
assert.equal(accountNames.get("111"), "itzherzchen");
assert.equal(accountNames.get("222"), "pnuyn");

const validPersistedLegacy = normalizePersistedEvent({
    schemaVersion: 1,
    id: " legacy-1 ",
    timestamp: 123,
    source: "questui",
    severity: "info",
    captureSource: "questui",
    eventCode: "LEGACY_OK",
    summary: "legacy row",
    category: "not-a-category",
    quest: { id: 42, name: "Quest", taskType: null }
});
assert.ok(validPersistedLegacy);
assert.equal(validPersistedLegacy.id, "legacy-1");
assert.equal(validPersistedLegacy.accountId, undefined);
assert.equal(validPersistedLegacy.category, undefined);
assert.deepEqual(validPersistedLegacy.quest, { id: null, name: "Quest", taskType: null });

const validPersistedAccountOwner = normalizePersistedEvent({
    schemaVersion: 1,
    id: "owned-1",
    timestamp: 456,
    accountId: "222",
    accountUsername: "itzherzchen",
    source: "questui",
    severity: "info",
    captureSource: "questui",
    eventCode: "OWNED_OK",
    summary: "owned row"
});
assert.ok(validPersistedAccountOwner);
assert.equal(validPersistedAccountOwner.accountId, "222");
assert.equal(validPersistedAccountOwner.accountUsername, "itzherzchen");
assert.equal(normalizePersistedEvent({}), null);
assert.equal(normalizePersistedEvent({ id: "bad", timestamp: Number.NaN, source: "questui", severity: "info", captureSource: "questui", eventCode: "BAD", summary: "bad" }), null);
assert.equal(normalizePersistedEvent({ id: "bad", timestamp: 123, source: "discord", severity: "info", captureSource: "questui", eventCode: "BAD", summary: "bad" }), null);
assert.equal(normalizePersistedEvent({ id: "bad", timestamp: 123, source: "questui", severity: "info", captureSource: "questui", summary: "missing code" }), null);

function fakeEvent(id: string, timestamp: number, severity: EventLogSeverity = "info"): EventLogEvent {
    return {
        schemaVersion: 1,
        id,
        timestamp,
        source: "questui",
        severity,
        category: "diagnostic",
        captureSource: "questui",
        eventCode: `TEST_${id}`,
        summary: id
    };
}

const paginationFixture = [
    fakeEvent("e", 500),
    fakeEvent("d", 400),
    fakeEvent("c2", 300),
    fakeEvent("c1", 300),
    fakeEvent("b", 200),
    fakeEvent("a", 100)
];

const newest = sortEventLogEvents(paginationFixture, "newest");
assert.deepEqual(newest.map(event => event.id), ["e", "d", "c1", "c2", "b", "a"]);
const newestPage1 = pageSortedEventLogEvents(newest, "newest", 2);
assert.deepEqual(newestPage1.events.map(event => event.id), ["e", "d"]);
assert.equal(newestPage1.hasMore, true);
assert.ok(newestPage1.nextCursor);
const newestPage2 = pageSortedEventLogEvents(newest, "newest", 2, newestPage1.nextCursor);
assert.deepEqual(newestPage2.events.map(event => event.id), ["c1", "c2"]);
const newestPage3 = pageSortedEventLogEvents(newest, "newest", 2, newestPage2.nextCursor);
assert.deepEqual(newestPage3.events.map(event => event.id), ["b", "a"]);
assert.equal(newestPage3.hasMore, false);
assert.equal(newestPage3.nextCursor, null);

const oldest = sortEventLogEvents(paginationFixture, "oldest");
assert.deepEqual(oldest.map(event => event.id), ["a", "b", "c1", "c2", "d", "e"]);
const oldestPage1 = pageSortedEventLogEvents(oldest, "oldest", 2);
const oldestPage2 = pageSortedEventLogEvents(oldest, "oldest", 2, oldestPage1.nextCursor);
const oldestPage3 = pageSortedEventLogEvents(oldest, "oldest", 2, oldestPage2.nextCursor);
assert.deepEqual([...oldestPage1.events, ...oldestPage2.events, ...oldestPage3.events].map(event => event.id), ["a", "b", "c1", "c2", "d", "e"]);
assert.equal(oldestPage3.hasMore, false);

const severityFixture = [
    fakeEvent("info-new", 500, "info"),
    fakeEvent("error-old", 100, "error"),
    fakeEvent("warning", 300, "warning"),
    fakeEvent("error-new", 400, "error"),
    fakeEvent("success", 200, "success")
];
const severityOrdered = sortEventLogEvents(severityFixture, "severity");
assert.deepEqual(severityOrdered.map(event => event.id), ["error-new", "error-old", "warning", "success", "info-new"]);
const severityPage1 = pageSortedEventLogEvents(severityOrdered, "severity", 2);
const severityPage2 = pageSortedEventLogEvents(severityOrdered, "severity", 2, severityPage1.nextCursor);
const severityPage3 = pageSortedEventLogEvents(severityOrdered, "severity", 2, severityPage2.nextCursor);
assert.deepEqual([...severityPage1.events, ...severityPage2.events, ...severityPage3.events].map(event => event.id), severityOrdered.map(event => event.id));

const cursor = cursorFromEvent(newest[1], "newest");
assert.equal(eventLogCursorStartIndex(newest, cursor, "newest"), 2);
assert.ok(compareEventLogOrder(newest[0], newest[1], "newest") < 0);
assert.equal(pageSortedEventLogEvents(newest, "oldest", 2, cursor).stale, true);

function traverseAll(events: EventLogEvent[], sort: EventLogSort, pageSize: number): EventLogEvent[] {
    const sorted = sortEventLogEvents(events, sort);
    const traversed: EventLogEvent[] = [];
    let cursor = null as ReturnType<typeof cursorFromEvent> | null;
    for (;;) {
        const page = pageSortedEventLogEvents(sorted, sort, pageSize, cursor);
        assert.equal(page.stale, false);
        traversed.push(...page.events);
        if (!page.hasMore) break;
        assert.ok(page.nextCursor);
        cursor = page.nextCursor;
    }
    return traversed;
}

const largeFixture = Array.from({ length: 10_538 }, (_, index) =>
    fakeEvent(`large-${index.toString().padStart(5, "0")}`, Math.floor(index / 3), index % 17 === 0 ? "error" : "info")
);
for (const sort of ["newest", "oldest"] as const) {
    const expected = sortEventLogEvents(largeFixture, sort);
    const traversed = traverseAll(largeFixture, sort, 250);
    assert.equal(traversed.length, 10_538);
    assert.equal(new Set(traversed.map(event => event.id)).size, 10_538);
    assert.equal(traversed[0].id, expected[0].id);
    assert.equal(traversed[traversed.length - 1].id, expected[expected.length - 1].id);
    assert.deepEqual(traversed.map(event => event.id), expected.map(event => event.id));
}

const virtualLayout = buildEventLogVirtualLayout(5, index => [30, 64, 64, 78, 64][index]);
assert.equal(virtualLayout.totalHeight, 300);
assert.deepEqual(virtualLayout.metrics.map(metric => metric.top), [0, 30, 94, 158, 236]);
assert.deepEqual(eventLogVirtualRange(virtualLayout, 0, 100, 0), { start: 0, end: 3 });
assert.deepEqual(eventLogVirtualRange(virtualLayout, 90, 80, 0), { start: 1, end: 4 });
assert.deepEqual(eventLogVirtualRange(virtualLayout, 236, 64, 0), { start: 4, end: 5 });
assert.deepEqual(eventLogVirtualRange(virtualLayout, 100, 40, 0), { start: 2, end: 3 });
assert.deepEqual(eventLogVirtualRange(virtualLayout, 100, 40, 80), { start: 0, end: 4 });
const safeVirtualLayout = buildEventLogVirtualLayout(3, index => [0, Number.NaN, 20][index]);
assert.deepEqual(safeVirtualLayout.metrics.map(metric => metric.height), [1, 1, 20]);
assert.equal(safeVirtualLayout.totalHeight, 22);

async function testLogReplacement(): Promise<void> {
    const root = await mkdtemp(join(tmpdir(), "questui-event-log-test-"));
    const path = join(root, "events.jsonl");
    try {
        assert.equal(await readLogText(path), "");
        const original = "account A\naccount B\n";
        await writeFile(path, original);
        const readError = Object.assign(new Error("injected EIO"), { code: "EIO" });
        await assert.rejects(readLogText(path, (async () => { throw readError; }) as typeof readFile), error => error === readError);
        const renameError = Object.assign(new Error("injected EPERM"), { code: "EPERM" });
        await assert.rejects(replaceLogFile(path, "", async () => { throw renameError; }), error => error === renameError);
        assert.equal(await readFile(path, "utf8"), original);
        assert.deepEqual(await readdir(root), ["events.jsonl"]);
        await replaceLogFile(path, "account B\n");
        assert.equal(await readLogText(path), "account B\n");
        assert.deepEqual(await readdir(root), ["events.jsonl"]);
    } finally {
        await rm(root, { recursive: true, force: true });
    }
}

void testLogReplacement().then(() => console.log("Event Log logic and storage tests passed.")).catch(error => {
    console.error(error);
    process.exitCode = 1;
});

// Session capacity, explicit release and idle expiry are independent of paging.
{
    let now = 0;
    const store = createPageSessionStore<string>(2, 1000, () => now);
    store.set("a", "A"); store.set("b", "B");
    assert.equal(store.get("a"), "A");
    store.set("c", "C");
    assert.equal(store.get("b"), undefined);
    store.delete("a");
    assert.equal(store.get("a"), undefined);
    now = 1000;
    assert.equal(store.get("c"), undefined);
    store.set("d", "D"); store.clear();
    assert.equal(store.get("d"), undefined);
}

async function testOrderedReadBatch() {
    let tail = Promise.resolve();
    let reads = 0, revision = 0;
    const enqueue = <T>(work: () => Promise<T>) => {
        const result = tail.then(work);
        tail = result.then(() => {}, () => {});
        return result;
    };
    const batch = createOrderedReadBatch(enqueue, async () => { reads++; return revision; });
    const before = Array.from({ length: 200 }, () => batch.read());
    batch.invalidate();
    const mutation = enqueue(async () => { revision++; });
    const after = batch.read();
    assert.deepEqual(await Promise.all(before), Array(200).fill(0));
    await mutation;
    assert.equal(await after, 1);
    assert.equal(reads, 2);
    assert.equal(await batch.read(), 1);
    assert.equal(reads, 3);
}
void testOrderedReadBatch().catch(error => { console.error(error); process.exitCode = 1; });

async function testOwnedReadQueue() {
    const q = createOwnedTaskQueue<object>(), a = {}, b = {}, c = {};
    const seen: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    q.request(a, async () => { seen.push("a"); await gate; });
    q.request(b, async () => { seen.push("old b"); });
    q.request(b, async () => { seen.push("b"); });
    q.request(c, async () => { seen.push("c"); });
    q.cancel(c);
    release();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    assert.deepEqual(seen, ["a", "b"]);
}
void testOwnedReadQueue().catch(error => { console.error(error); process.exitCode = 1; });

{
    const secret = "SYNTHETIC_SECRET_FOR_TESTS_ONLY";
    for (const input of [
        "Authorization: Bearer " + secret,
        "Authorization: Basic " + secret,
        "Cookie: other=example; session=" + secret,
        "https://example.invalid/?token=" + secret,
        JSON.stringify({ authorization: "Bearer " + secret }),
        JSON.stringify({ access_token: secret }),
        JSON.stringify({ headers: { "Set-Cookie": "x=" + secret } }),
        { nested: [{ clientSecret: secret }] },
        { body: JSON.stringify({ refresh_token: secret }) }
    ]) assert.ok(!sanitizeEventText(input).includes(secret));
    let invoked = false;
    const payload = { headers: { Authorization: secret }, toString() { invoked = true; return secret; },
        get unsafe() { invoked = true; return secret; } };
    assert.ok(!JSON.stringify(sanitizeDiagnosticDetail(payload)).includes(secret));
    assert.equal(invoked, false);
    assert.equal(consoleEventSource(["[OtherPlugin] related to QuestUI", payload]), null);
    assert.equal(consoleEventSource(["%c Vencord %c %c OrionQuests ", payload]), "orion");
    assert.equal(normalizePersistedEvent({ id: "bad", timestamp: 1e20, source: "questui", severity: "info", captureSource: "questui", eventCode: "BAD", summary: "bad" }), null);
}

{
    const duplicateRows = [fakeEvent("duplicate", 500), { ...fakeEvent("duplicate", 500), summary: "second" }];
    const first = pageSortedEventLogEvents(duplicateRows, "newest", 1);
    const second = pageSortedEventLogEvents(duplicateRows, "newest", 1, first.nextCursor);
    assert.equal(second.events.length, 1);
    assert.equal(second.events[0].summary, "second");
}

{
    const secret = "SYNTHETIC_ONLY_NOT_A_REAL_SECRET";
    const inputs: unknown[] = [
        [["Authorization", secret], ["Accept", "application/json"]],
        { headers: [["x-api-key", secret]] },
        "response: {\"authorization\": {\"value\": \"" + secret + "\"}}",
        "Authorization: Basic example\r\n " + secret,
        "https://example.invalid/?access%5ftoken=" + secret,
        "https://example.invalid/?access%255Ftoken=" + secret,
        "https://example.invalid/?access%25255Ftoken=" + secret,
        "https://example.invalid/?access%5Ftoken=" + secret + "&bad=%ZZ",
        "https://example.invalid/?bad=%FF&access%255Ftoken=" + secret,
        "https://example.invalid/?access%252525255Ftoken=" + secret,
        "Bearer%20" + secret,
        "https://user%3A" + secret + "%40example.invalid/",
        { "access%25255Ftoken": secret },
        { "access%252525255Ftoken": secret },
        { headers: [["x%25252Dapi%25252Dkey", secret]] },
        JSON.stringify({ "access%25255Ftoken": secret }),
        { xAuthToken: secret, passphrase: secret },
        { "x-refresh-token": secret, "x-private-key": secret, "access%5Ftoken": secret, "access%255Ftoken": secret },
    ];
    for (const input of inputs) assert.ok(!sanitizeEventText(input).includes(secret), "Synthetic secret was not redacted");
    assert.ok(!consoleArgsToText(["[QuestUI]", "access_token", secret]).includes(secret));
    assert.ok(sanitizeEventText("Normal quest update succeeded").includes("Normal quest update succeeded"));
    assert.equal(sanitizeEventText("progress 100%25"), "progress 100%25");
    assert.equal(sanitizeEventText("https://example.invalid/?name=%E6%97%A5"), "https://example.invalid/?name=%E6%97%A5");
    assert.equal(sanitizeEventText("bad=%ZZ&value=%FF"), "bad=%ZZ&value=%FF");
    assert.ok(sanitizeEventText({ "display%2520name": "Quest UI" }).includes("Quest UI"));
}


{
    // Use constructed, synthetic values only; never real GitHub credentials.
    const body = "A".repeat(36);
    const tokens = [
        ...["p", "o", "u", "s", "r"].map(kind => "gh" + kind + "_" + body),
        "github" + "_pat_" + body + "_" + body,
        "gh" + "s_" + "123456_" + "eyJ" + body + "." + body + "." + body
    ];
    for (const token of tokens) {
        for (const input of [
            "Git operation failed " + token,
            "https://example.invalid/" + token + "/info",
            { output: token },
            "encoded " + token.replace("_", "%5F")
        ]) assert.ok(!sanitizeEventText(input).includes(token.slice(4)), "GitHub credential was not fully redacted");
    }
    const secret = "SYNTHETIC_ONLY_NOT_A_REAL_SECRET";
    for (const input of [
        "GITHUB_TOKEN=" + secret,
        "GH_TOKEN=" + secret,
        { GITHUB_TOKEN: secret },
        { headers: [["X-GitHub-Token", secret]] },
        "https://example.invalid/?GITHUB%5fTOKEN=" + secret
    ]) assert.ok(!sanitizeEventText(input).includes(secret));
    assert.equal(sanitizeEventText("github_pat_ prefix in documentation"), "github_pat_ prefix in documentation");
}

{
    const secret = "SYNTHETIC_WEBHOOK_OR_CHALLENGE_SECRET";
    const path = "/webhooks/123456789012345678/" + secret;
    for (const input of [
        "https://discord.com/api" + path,
        "https://discord.com/api/v10" + path + "/messages/123",
        path,
        "https://discord.com/api" + path.replace("/webhooks/", "/%77ebhooks/"),
        "https://cdn.discordapp.com/attachments/123/456/image.png?ex=123&is=456&hm=" + secret,
        "https://cdn.discordapp.com/attachments/123/456/image.png?%68m=" + secret,
        ...["captcha_key", "captcha_rqtoken", "captcha_rqdata", "captcha_session_id"].flatMap(key => [
            { [key]: secret }, JSON.stringify({ [key]: secret }), key + "=" + secret,
            { headers: [[key.replace("_", "%5F"), secret]] }
        ])
    ]) assert.ok(!sanitizeEventText(input).includes(secret), "Challenge, webhook or CDN credential was not redacted");
    assert.equal(sanitizeEventText("GET /api/webhooks/123456789012345678"), "GET /api/webhooks/123456789012345678");
    assert.equal(sanitizeEventText("https://example.invalid/?ex=123&is=456"), "https://example.invalid/?ex=123&is=456");
}
