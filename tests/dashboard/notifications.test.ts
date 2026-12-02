import assert from "node:assert/strict";

import {
    getDashboardNotice,
    pushDashboardNotice,
    resetDashboardNotices,
    startDashboardNotices,
    subscribeDashboardNotice
} from "../../src/dashboard/notifications";

const originalSetTimeout = globalThis.setTimeout;
const originalClearTimeout = globalThis.clearTimeout;

let scheduled: (() => void) | null = null;
let clearedTimer: unknown = null;
let notifications = 0;

(globalThis as any).setTimeout = (callback: () => void) => {
    scheduled = callback;
    return 12345;
};
(globalThis as any).clearTimeout = (timer: unknown) => {
    clearedTimer = timer;
    scheduled = null;
};

const unsubscribe = subscribeDashboardNotice(() => {
    notifications++;
});

try {
    startDashboardNotices();
    pushDashboardNotice({ tone: "info", text: "Update available", duration: 2400 });
    assert.deepEqual(getDashboardNotice(), {
        id: 1,
        tone: "info",
        text: "Update available"
    });
    assert.equal(notifications, 1);
    assert.equal(typeof scheduled, "function");

    resetDashboardNotices();
    assert.equal(getDashboardNotice(), null);
    assert.equal(clearedTimer, 12345);
    assert.equal(scheduled, null);
    assert.equal(notifications, 2);

    resetDashboardNotices();
    assert.equal(notifications, 2);

    pushDashboardNotice({ tone: "warning", text: "Stale", duration: 2400 });
    assert.equal(getDashboardNotice(), null);
    assert.equal(notifications, 2);
    assert.equal(scheduled, null);

    startDashboardNotices();
    pushDashboardNotice({ tone: "success", text: "Done", duration: 0 });
    assert.equal(getDashboardNotice()?.text, "Done");
    assert.equal(notifications, 3);
    assert.equal(scheduled, null);

    resetDashboardNotices();
    assert.equal(getDashboardNotice(), null);
    assert.equal(notifications, 4);
} finally {
    unsubscribe();
    resetDashboardNotices();
    globalThis.setTimeout = originalSetTimeout;
    globalThis.clearTimeout = originalClearTimeout;
}

console.log("QuestUI Dashboard notice lifecycle tests - PASS");

{
    let nextId = 0;
    const timers = new Map<number, () => void>();
    (globalThis as any).setTimeout = (callback: () => void) => { timers.set(++nextId, callback); return nextId; };
    (globalThis as any).clearTimeout = (id: number) => timers.delete(id);
    startDashboardNotices();
    let nested = false, received = 0;
    const throwing = subscribeDashboardNotice(() => { throw Error("view failed"); });
    const replacing = subscribeDashboardNotice(() => {
        if (!nested && getDashboardNotice()?.text === "outer") {
            nested = true;
            pushDashboardNotice({ text: "inner", duration: 500 });
        }
    });
    const observer = subscribeDashboardNotice(() => received++);
    try {
        pushDashboardNotice({ text: "outer", duration: 100 });
        assert.equal(getDashboardNotice()?.text, "inner");
        assert.equal(timers.size, 1, "reentrant replacement must own exactly one timer");
        assert.ok(received > 0, "throwing view must not block other subscribers");
        const stale = [...timers.values()][0];
        pushDashboardNotice({ text: "persistent", duration: 0 });
        assert.equal(timers.size, 0);
        stale();
        assert.equal(getDashboardNotice()?.text, "persistent");
        pushDashboardNotice({ text: "new", duration: 100 });
        stale();
        assert.equal(timers.size, 1);
        assert.equal(getDashboardNotice()?.text, "new");
        resetDashboardNotices();
        assert.equal(timers.size, 0);
        assert.equal(getDashboardNotice(), null);
    } finally {
        throwing(); replacing(); observer(); resetDashboardNotices();
        globalThis.setTimeout = originalSetTimeout;
        globalThis.clearTimeout = originalClearTimeout;
    }
}
