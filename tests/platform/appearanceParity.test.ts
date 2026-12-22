import assert from "node:assert/strict";
import { createBetterDiscordAppearance } from "../../src/platform/betterdiscord/appearanceHost";
import { createAccountSessionTracker } from "../../src/plugin/accountSessionState";
import { createAccountAppearance } from "../../src/plugin/appearanceLogic";

let id: string | null = "100";
const tracker = createAccountSessionTracker(() => id);
tracker.start();
const values = new Map<string, unknown>([
    ["appearance-ptb", { id: "default", quality: "3", top: true }],
    ["appearance-ptb-100", { id: "sakura", quality: "4:reduced" }],
    ["appearance-ptb-200", { id: "terminal", quality: "light" }]
]);
const host = { load: (_: string, key: string) => values.get(key), save: (_: string, key: string, value: unknown) => { values.set(key, value); } };
const bd = createBetterDiscordAppearance(tracker.capture, () => host);
let canonical = "{}";
const reference = createAccountAppearance({
    capture: tracker.capture, read: () => canonical, write: value => { canonical = value; },
    legacy: session => session?.accountId === "100" ? { theme: "sakura", graphics: "4:reduced" } :
        session?.accountId === "200" ? { theme: "terminal", graphics: "light" } : { theme: "default", graphics: "3" }
});
bd.start(); reference.start();
const verify = () => assert.deepEqual(bd.getSnapshot(), reference.getSnapshot());
verify();
assert.equal(bd.getSnapshot().graphics, "4");
const first = tracker.capture();
assert.equal(bd.update(first, { theme: "christmas", graphics: "2" }), true);
assert.equal(reference.update(first, { theme: "christmas", graphics: "2" }), true);
verify();
function move(next: string | null) { id = next; tracker.observe(); bd.refresh(); reference.refresh(); verify(); }
move("200");
assert.equal(bd.getSnapshot().graphics, "light");
assert.equal(bd.update(first, { theme: "origami" }), false);
const second = tracker.capture();
assert.equal(bd.update(second, { graphics: "4:reduced" }), true);
assert.equal(reference.update(second, { graphics: "4:reduced" }), true);
verify();
move("100");
assert.equal(bd.getSnapshot().theme, "christmas");
assert.equal(bd.update(first, { theme: "origami" }), false);
assert.deepEqual(JSON.parse(String(values.get("account-appearance-v1"))), JSON.parse(canonical));
assert.deepEqual(values.get("appearance-ptb-100"), { id: "sakura", quality: "4:reduced" });
move(null);
assert.equal(bd.getSnapshot().ready, false);
bd.stop(); reference.stop(); verify();
console.log("Shared appearance model: legacy compatibility, account isolation, canonical persistence and Ultra policy PASS");
