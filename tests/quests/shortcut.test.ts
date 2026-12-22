import { createSnapshotSource } from "../../src/quests/snapshotSource";
import assert from "node:assert/strict";

import { sameQuestShortcutSnapshot } from "../../src/quests/shortcut";

function quest(overrides: Partial<any> = {}) {
    return {
        id: "quest-1",
        status: "in-progress",
        expiresAt: 2_000_000_000_000,
        reward: { kind: "orbs" },
        tasks: [{ type: "video" }],
        progress: 10,
        rawQuest: { revision: 1 },
        ...overrides
    };
}

const baseline = [quest()];

assert.equal(
    sameQuestShortcutSnapshot(baseline, [quest({ progress: 80, rawQuest: { revision: 2 } })]),
    true,
    "progress/raw identity changes must not force the shortcut to re-render"
);

assert.equal(
    sameQuestShortcutSnapshot(baseline, [quest({ status: "claimable" })]),
    false,
    "status changes must update the shortcut immediately"
);

assert.equal(
    sameQuestShortcutSnapshot(baseline, [quest({ expiresAt: 2_000_000_060_000 })]),
    false,
    "expiry changes must update shortcut copy"
);

assert.equal(
    sameQuestShortcutSnapshot(baseline, [quest({ reward: { kind: "non-orbs" } })]),
    false,
    "reward-category changes must update detailed shortcut filtering"
);

assert.equal(
    sameQuestShortcutSnapshot(baseline, [quest({ tasks: [{ type: "play" }] })]),
    false,
    "task-type changes must update detailed shortcut filtering"
);

assert.equal(
    sameQuestShortcutSnapshot(baseline, [quest(), quest({ id: "quest-2" })]),
    false,
    "quest-list changes must update counts"
);

console.log("Quest shortcut snapshot logic - PASS");

{
    const originalSetInterval = globalThis.setInterval, originalClearInterval = globalThis.clearInterval;
    const timers = new Map<number, () => void>();
    const callbacks = new Set<() => void>();
    let serial = 0, reads = 0, deliveries = 0, restart = true, failRemove = false, failRead = false;
    (globalThis as any).setInterval = (fn: () => void) => { timers.set(++serial, fn); return serial; };
    (globalThis as any).clearInterval = (id: number) => timers.delete(id);
    const store = {
        addChangeListener(callback: () => void) {
            if (restart) {
                restart = false;
                source.stop();
                source.start();
            }
            callbacks.add(callback);
        },
        removeChangeListener(callback: () => void) {
            if (failRemove) throw Error("remove failed");
            callbacks.delete(callback);
        }
    };
    const source = createSnapshotSource(() => { if (failRead) throw Error("read failed"); return ++reads; }, () => store, 100);
    try {
        source.subscribe(() => deliveries++);
        source.start();
        assert.equal(callbacks.size, 1, "old registration must not replace the restarted owner");
        assert.equal(timers.size, 1);
        const before = deliveries;
        [...callbacks][0]();
        assert.equal(deliveries, before + 1);
        const stale = [...timers.values()][0];
        source.setIntervalMs(200);
        stale();
        assert.equal(deliveries, before + 1, "superseded interval cannot force a stale snapshot");
        [...timers.values()][0]();
        assert.equal(deliveries, before + 2);
        failRead = true;
        assert.doesNotThrow(() => [...timers.values()][0]());
        failRead = false;
        const release = source.subscribe(() => { throw Error("view"); });
        release();
        failRemove = true;
        assert.throws(() => source.stop(), /remove failed/);
        assert.equal(timers.size, 0);
        assert.equal(callbacks.size, 1);
        [...callbacks][0]();
        assert.equal(deliveries, before + 2);
        failRemove = false;
        source.start();
        assert.equal(callbacks.size, 1, "restart must recover the retired listener");
        source.stop();
        assert.equal(callbacks.size, 0);
        assert.equal(timers.size, 0);
    } finally {
        failRemove = false;
        source.stop();
        globalThis.setInterval = originalSetInterval;
        globalThis.clearInterval = originalClearInterval;
    }
}
console.log("Quest snapshot reentrant lifecycle regression - PASS");

{
    const originalSetInterval = globalThis.setInterval, originalClearInterval = globalThis.clearInterval;
    let tick: (() => void) | undefined, fail = true, errors = 0, deliveries = 0;
    (globalThis as any).setInterval = (fn: () => void) => { tick = fn; return 1; };
    (globalThis as any).clearInterval = () => { tick = undefined; };
    const source = createSnapshotSource(() => { if (fail) throw Error("snapshot"); return 1; }, () => null, 250, () => errors++);
    const release = source.subscribe(() => deliveries++);
    try {
        source.start();
        for (let i = 0; i < 100; i++) tick?.();
        assert.equal(errors, 1);
        assert.equal(deliveries, 0);
        fail = false;
        tick?.();
        assert.equal(deliveries, 1);
        fail = true;
        tick?.();
        assert.equal(errors, 2, "new failure streak after recovery must be visible");
    } finally {
        release(); source.stop();
        globalThis.setInterval = originalSetInterval;
        globalThis.clearInterval = originalClearInterval;
    }
}

{
    let deliveries = 0;
    let stopInRead = false;
    const source = createSnapshotSource(() => {
        if (stopInRead) source.stop();
        return 1;
    }, () => null, 1000);
    source.subscribe(() => {});
    source.start();
    stopInRead = true;
    source.subscribe(() => deliveries++);
    assert.equal(deliveries, 0, "a late subscriber must not receive a snapshot after a reentrant stop");
}

{
    const callbacks = new Set<() => void>();
    let blocked = true;
    const handles = new Set<unknown>();
    const source = createSnapshotSource(() => 1, () => store, 100, undefined, {
        start(fn) { handles.add(fn); return fn; },
        stop(handle) { if (blocked) throw Error("timer stop failed"); handles.delete(handle); }
    });
    const store = { addChangeListener(fn: () => void) { callbacks.add(fn); }, removeChangeListener(fn: () => void) { callbacks.delete(fn); } };
    source.subscribe(() => {});
    source.start();
    assert.throws(() => source.stop());
    assert.equal(callbacks.size, 0, "a failing timer must not prevent listener cleanup");
    blocked = false;
    source.start();
    assert.equal(callbacks.size, 1);
    assert.equal(handles.size, 1);
    source.stop();
    assert.equal(handles.size, 0);
}
