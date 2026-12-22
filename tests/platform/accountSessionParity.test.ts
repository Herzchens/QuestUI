import assert from "node:assert/strict";
import { createAccountSessionLifecycle } from "../../src/plugin/accountSessionState";
import * as bd from "../../src/platform/betterdiscord/balanceHost";

function fixture() {
    let id: string | null = "100";
    const listeners = new Set<() => void>();
    const store = {
        getCurrentUser: () => id ? { id } : null,
        addChangeListener: (fn: () => void) => { listeners.add(fn); },
        removeChangeListener: (fn: () => void) => { listeners.delete(fn); }
    };
    return { store, listeners, set(next: string | null) { id = next; for (const listener of listeners) listener(); } };
}
const globalHost = globalThis as unknown as { BdApi?: unknown; };
const previous = globalHost.BdApi;
try {
    for (const platform of ["vencord-shaped host", "betterdiscord"]) {
        const f = fixture();
        const native = createAccountSessionLifecycle(() => f.store);
        globalHost.BdApi = { Webpack: { getStore: () => f.store } };
        const api = platform === "betterdiscord" ? { start: bd.startAccountSession, stop: bd.stopAccountSession, invalidate: bd.invalidateAccountSession, capture: bd.captureAccountSession, isCurrent: bd.isCurrentAccountSession } : native;
        assert.equal(api.capture(), null, platform);
        api.start(); api.start();
        assert.equal(f.listeners.size, 1, platform);
        const first = api.capture(); assert.ok(first); assert.ok(api.isCurrent(first));
        f.set("200"); f.set("100");
        assert.ok(!api.isCurrent(first), "A-B-A must invalidate the first token even without intermediate reads");
        const second = api.capture(); assert.ok(second); assert.ok(api.isCurrent(second));
        f.set(null); assert.equal(api.capture(), null); assert.ok(!api.isCurrent(second));
        f.set("100"); const third = api.capture(); assert.ok(third);
        api.invalidate(); assert.equal(api.capture(), null); assert.ok(!api.isCurrent(third));
        api.stop(); assert.equal(f.listeners.size, 0);
        api.start(); assert.ok(api.capture()); assert.ok(!api.isCurrent(third));
        api.stop(); api.stop(); assert.equal(f.listeners.size, 0);
    }
    const f = fixture();
    const fail = createAccountSessionLifecycle(() => ({ ...f.store, addChangeListener(fn) { f.store.addChangeListener(fn); throw Error("partial registration"); } }));
    assert.throws(fail.start, /partial registration/);
    assert.equal(fail.capture(), null); assert.equal(f.listeners.size, 0);
} finally { bd.stopAccountSession(); globalHost.BdApi = previous; }
console.log("Shared account session lifecycle: both host adapters, A-B-A, restart, rollback and listener teardown PASS");
