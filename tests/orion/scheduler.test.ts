import assert from "node:assert/strict";

import { normalizeOrionSchedulerSnapshot } from "../../src/orion/schedulerState";

const snapshot = normalizeOrionSchedulerSnapshot({
    lanes: {
        game: { limit: 2, running: 1, waiting: 2 },
        video: { limit: 1, running: 1, waiting: 0 }
    },
    quests: {
        "q-video": { lane: "video", state: "running" },
        "q-wait-2": { lane: "game", state: "waiting" },
        "q-run": { lane: "game", state: "running" },
        "q-wait-1": { lane: "game", state: "waiting" }
    }
});
assert.ok(snapshot);
assert.deepEqual(snapshot.lanes.game, { limit: 2, running: 1, waiting: 2 });
assert.deepEqual(snapshot.lanes.video, { limit: 1, running: 1, waiting: 0 });
assert.deepEqual(snapshot.quests["q-run"], { lane: "game", state: "running" });
assert.deepEqual(snapshot.quests["q-wait-1"], { lane: "game", state: "waiting" });
assert.deepEqual(snapshot.quests["q-video"], { lane: "video", state: "running" });

assert.equal(normalizeOrionSchedulerSnapshot({
    lanes: { game: { limit: null, running: 1, waiting: 0 }, video: { limit: null, running: 0, waiting: 0 } },
    quests: { q: { lane: "game", state: "running" } }
}), null);
assert.equal(normalizeOrionSchedulerSnapshot({
    lanes: { game: { limit: 1, running: 0, waiting: 0 }, video: { limit: null, running: 0, waiting: 0 } },
    quests: { q: { lane: "game", state: "running" } }
}), null);
assert.equal(normalizeOrionSchedulerSnapshot({
    lanes: { game: { limit: 1, running: 2, waiting: 0 }, video: { limit: null, running: 0, waiting: 0 } },
    quests: {}
}), null);

// Orion v4.12.0 schedulerMetadata.test.ts: quests of one game share a slot.
const sharedGame = {
    lanes: {
        game: { limit: 1, running: 1, waiting: 2 },
        video: { limit: null, running: 0, waiting: 0 }
    },
    quests: {
        a1: { lane: "game", state: "running" },
        a2: { lane: "game", state: "waiting" },
        b1: { lane: "game", state: "waiting" },
        b2: { lane: "game", state: "waiting" },
        c: { lane: "game", state: "waiting" }
    }
};
assert.deepEqual(normalizeOrionSchedulerSnapshot(sharedGame), sharedGame);

// Every quest can be waiting or running in the same session without an extra slot.
const oneSession = {
    lanes: {
        game: { limit: 1, running: 1, waiting: 0 },
        video: { limit: null, running: 0, waiting: 0 }
    },
    quests: {
        a1: { lane: "game", state: "running" },
        a2: { lane: "game", state: "running" },
        a3: { lane: "game", state: "waiting" }
    }
};
assert.deepEqual(normalizeOrionSchedulerSnapshot(oneSession), oneSession);
const waitingSession = {
    lanes: {
        ...oneSession.lanes,
        game: { limit: 1, running: 0, waiting: 1 }
    },
    quests: {
        a1: { lane: "game", state: "waiting" },
        a2: { lane: "game", state: "waiting" }
    }
};
assert.deepEqual(normalizeOrionSchedulerSnapshot(waitingSession), waitingSession);

for (const game of [
    { limit: 1, running: 0, waiting: 1 },
    { limit: 2, running: 2, waiting: 2 },
    { limit: 1, running: 1, waiting: 5 }
]) {
    assert.equal(normalizeOrionSchedulerSnapshot({
        ...sharedGame,
        lanes: { ...sharedGame.lanes, game }
    }), null);
}
assert.equal(normalizeOrionSchedulerSnapshot({
    ...waitingSession,
    lanes: { ...waitingSession.lanes, game: { limit: 1, running: 0, waiting: 0 } }
}), null);
assert.equal(normalizeOrionSchedulerSnapshot({
    lanes: {
        game: { limit: null, running: 0, waiting: 0 },
        video: { limit: 1, running: 1, waiting: 0 }
    },
    quests: {
        a1: { lane: "video", state: "running" },
        a2: { lane: "video", state: "running" }
    }
}), null);

console.log("Orion scheduler metadata logic tests passed.");
