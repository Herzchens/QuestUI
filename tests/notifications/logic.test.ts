import { createProblemScanScheduler } from "../../src/notifications/problemScanScheduler";
import { createSharedRefresh } from "../../src/notifications/sharedRefresh";
import assert from "node:assert/strict";
import { createLatestTask } from "../../src/plugin/latestTask";

import {
    completedQuestTransitions,
    isActionableProblemEvent,
    newAvailableQuestTransitions,
    problemNotificationKey,
    type QuestNotificationSnapshot
} from "../../src/notifications/logic";

const quest = (
    id: string,
    status: QuestNotificationSnapshot["status"],
    name = `Quest ${id}`,
    rewardLabel = "100 Orbs"
): QuestNotificationSnapshot => ({ id, status, name, rewardLabel });

assert.deepEqual(
    completedQuestTransitions(
        [quest("a", "in-progress"), quest("b", "claimable"), quest("c", "available")],
        [quest("a", "claimable"), quest("b", "claimable"), quest("c", "in-progress")]
    ),
    [{ questId: "a", questName: "Quest a", rewardLabel: "100 Orbs" }]
);
assert.deepEqual(completedQuestTransitions([], [quest("a", "claimable")]), []);
assert.deepEqual(completedQuestTransitions([quest("a", "claimable")], [quest("a", "claimed")]), []);

assert.deepEqual(
    newAvailableQuestTransitions(
        new Set(["a", "b"]),
        [quest("a", "available"), quest("b", "claimable"), quest("c", "available"), quest("d", "in-progress")]
    ),
    [{ questId: "c", questName: "Quest c", rewardLabel: "100 Orbs" }]
);
assert.deepEqual(newAvailableQuestTransitions(new Set(), [quest("a", "claimable")]), []);
assert.deepEqual(newAvailableQuestTransitions(new Set(["a"]), [quest("a", "available")]), []);
assert.deepEqual(newAvailableQuestTransitions(new Set(["a"]), [quest("a", "expired"), quest("b", "claimed")]), []);

const genericProblem = (severity: "info" | "warning" | "error", detail: Record<string, unknown> | null) => ({
    source: "questui" as const,
    eventCode: "QUESTUI_TEST_PROBLEM",
    severity,
    detail
});

assert.equal(isActionableProblemEvent(genericProblem("error", null)), true);
assert.equal(isActionableProblemEvent(genericProblem("warning", { terminal: true })), true);
assert.equal(isActionableProblemEvent(genericProblem("warning", { terminal: false })), false);
assert.equal(isActionableProblemEvent(genericProblem("warning", { retryable: true })), false);
assert.equal(isActionableProblemEvent(genericProblem("info", null)), false);

const real403NetworkFailure = {
    source: "orion" as const,
    eventCode: "network.failed",
    severity: "warning" as const,
    detail: {
        terminal: true,
        retryable: false,
        attempt: 1,
        maxAttempts: 1,
        httpStatus: 403,
        upstreamCode: 260000,
        reason: "User is not enrolled in the given quest"
    }
};
const real403TaskFailure = {
    source: "orion" as const,
    eventCode: "task.failed",
    severity: "error" as const,
    detail: {
        terminal: true,
        retryable: false,
        attempt: null,
        maxAttempts: null,
        httpStatus: 403,
        upstreamCode: 260000,
        reason: "Client Error 403"
    }
};
assert.equal(isActionableProblemEvent(real403NetworkFailure), false);
assert.equal(isActionableProblemEvent(real403TaskFailure), true);
assert.equal(isActionableProblemEvent({ ...real403NetworkFailure, severity: "error" }), false);
assert.equal(isActionableProblemEvent({
    source: "orion", eventCode: "system.enrollment_blocked", severity: "warning", detail: null
}), false);
assert.equal(isActionableProblemEvent({
    source: "orion", eventCode: "system.enrollment_blocked", severity: "error", detail: null
}), true);

const keyA = problemNotificationKey({
    source: "orion",
    eventCode: "ORION_TASK_FAILED",
    summary: "Quest failed",
    quest: { id: "q1" }
});
const keyB = problemNotificationKey({
    source: "orion",
    eventCode: "ORION_TASK_FAILED",
    summary: "Quest failed",
    quest: { id: "q1" }
});
const keyC = problemNotificationKey({
    source: "orion",
    eventCode: "ORION_TASK_FAILED",
    summary: "Different failure",
    quest: { id: "q1" }
});
assert.equal(keyA, keyB);
assert.notEqual(keyA, keyC);

console.log("QuestUI notification logic tests - PASS");

async function testBackpressure(): Promise<void> {
    const queue = createLatestTask();
    const seen: number[] = [];
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    queue.request(async () => { seen.push(0); await gate; });
    for (let i = 1; i <= 10_000; i++) queue.request(async () => { seen.push(i); });
    assert.deepEqual(seen, [0]);
    release();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(seen, [0, 10_000]);
    let releaseNext!: () => void;
    const nextGate = new Promise<void>(resolve => { releaseNext = resolve; });
    queue.request(async () => { seen.push(10_001); await nextGate; });
    await Promise.resolve();
    await Promise.resolve();
    queue.request(async () => { seen.push(10_002); });
    queue.cancelPending();
    releaseNext();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(seen, [0, 10_000, 10_001]);
}

void testBackpressure().then(() => console.log("Notification backpressure regression - PASS")).catch(error => {
    console.error(error);
    process.exitCode = 1;
});

async function testSharedRefresh() {
    const key = {};
    let calls = 0;
    const gates: Array<(value: number) => void> = [];
    const hub = createSharedRefresh(() => {
        calls++;
        return new Promise<number>(resolve => gates.push(resolve));
    }, candidate => candidate === key);
    const values: number[] = [];
    let off = hub.subscribe(key, v => values.push(v));
    for (let i = 0; i < 50; i++) { off(); off = hub.subscribe(key, v => values.push(v)); }
    assert.equal(calls, 1);
    for (let i = 0; i < 500; i++) hub.request(key);
    gates.shift()!(1);
    await Promise.resolve(); await Promise.resolve();
    assert.deepEqual(values, [1]);
    assert.equal(calls, 2);
    off(); gates.shift()!(2);
    await Promise.resolve(); await Promise.resolve();
    assert.deepEqual(values, [1]);
    assert.equal(calls, 2);
}
void testSharedRefresh().catch(error => { console.error(error); process.exitCode = 1; });

async function testDisposedSharedInitialization() {
    const key = {};
    let release!: () => void, queries = 0;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const hub = createSharedRefresh<object, number>(async (_, hasConsumers) => {
        await gate;
        if (!hasConsumers()) throw new Error("disposed");
        queries++;
        return 1;
    }, () => true);
    const off = hub.subscribe(key, () => { throw new Error("unexpected publication"); });
    off();
    release();
    for (let i = 0; i < 5; i++) await Promise.resolve();
    assert.equal(queries, 0);
}
void testDisposedSharedInitialization().catch(error => { console.error(error); process.exitCode = 1; });

function testProblemScanScheduling() {
    let now = 0, nextId = 0;
    const timers = new Map<number, { at: number; run: () => void; }>();
    const scans: number[] = [];
    const scheduler = createProblemScanScheduler(
        () => scans.push(now),
        (run, delay) => { const id = ++nextId; timers.set(id, { at: now + delay, run }); return id; },
        id => { timers.delete(id); },
        200, 1200
    );
    function advance(to: number) {
        for (;;) {
            const next = [...timers.entries()].filter(([, task]) => task.at <= to).sort((a, b) => a[1].at - b[1].at)[0];
            if (!next) break;
            const [id, task] = next;
            now = task.at;
            timers.delete(id);
            task.run();
        }
        now = to;
    }
    // An isolated event gets an early scan and one settled scan.
    scheduler.request();
    advance(199);
    assert.deepEqual(scans, []);
    advance(200);
    assert.deepEqual(scans, [200]);
    advance(1200);
    assert.deepEqual(scans, [200, 1200]);
    assert.equal(timers.size, 0);
    // Continuous changes must not starve either scan or introduce a hot poll.
    for (let at = 2000; at <= 5500; at += 50) {
        advance(at);
        scheduler.request();
        assert.ok(timers.size <= 2);
    }
    assert.deepEqual(scans, [200, 1200, 2200, 3200, 4400]);
    advance(8000);
    assert.deepEqual(scans, [200, 1200, 2200, 3200, 4400, 5600, 6800]);
    assert.equal(timers.size, 0);
    // A cancelled owner cannot publish, even if the host delivers a late timer.
    scheduler.request();
    const stale = [...timers.values()].map(task => task.run);
    scheduler.cancel();
    scheduler.request();
    stale.forEach(run => run());
    assert.equal(timers.size, 2);
    assert.equal(scans.length, 7);
    scheduler.cancel();
    advance(10000);
    assert.equal(timers.size, 0);
    assert.equal(scans.length, 7);
}
testProblemScanScheduling();
console.log("Notification scan starvation regression - PASS");
