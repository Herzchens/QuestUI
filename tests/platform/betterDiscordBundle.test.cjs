const assert = require("node:assert/strict");
const { readFileSync, statSync } = require("node:fs");
const { basename, resolve } = require("node:path");
const { test } = require("node:test");

const file = resolve(process.argv[2]);
function loadFresh() {
    delete require.cache[require.resolve(file)];
    return require(file);
}
const Plugin = loadFresh();

test("load the exact desktop artifact as CommonJS", () => {
    assert.equal(basename(file), "QuestUI.plugin.js");
    assert.ok(statSync(file).size <= 16 * 1024 * 1024, "exceeds updater limit");
    const header = readFileSync(file).subarray(0, 1024).toString().split("*/")[0];
    assert.match(header, /^\/\*\*/);
    assert.equal(header.match(/@name\b/g)?.length, 1);
    assert.equal(header.match(/@version\b/g)?.length, 1);
    assert.equal(typeof Plugin, "function");
    assert.equal(typeof new Plugin().getSettingsPanel, "function");
});

test("Non-Discord and lookalike hosts never query stores or write settings", () => {
    let calls = 0;
    const unexpected = () => { calls++; throw Error("inactive host"); };
    globalThis.BdApi = {
        React: { createElement: unexpected, useSyncExternalStore: unexpected },
        Webpack: { getStore: unexpected },
        Data: { load: unexpected, save: unexpected }
    };
    try {
        for (const hostname of ["discord.com.invalid", "ptb.discord.com.invalid", "canary.discord.com.invalid", "example.com", ""]) {
            globalThis.location = { hostname };
            // Bind the inactive host before evaluating the exact distributed file.
            const plugin = new (loadFresh())();
            plugin.start();
            plugin.start();
            plugin.stop();
            plugin.stop();
        }
        assert.equal(calls, 0);
    } finally {
        delete globalThis.location;
        delete globalThis.BdApi;
    }
});

for (const hostname of ["discord.com", "ptb.discord.com", "canary.discord.com"]) {
    test(`missing host APIs on ${hostname} fail clearly and stop remains safe`, () => {
        globalThis.location = { hostname };
        try {
            const React = { createElement() {}, useSyncExternalStore() {} };
            const Webpack = { getStore() { throw Error("must not read stores before host validation"); } };
            const ReactDOM = { createRoot() { throw Error("must not mount before host validation"); } };
            for (const [api, expected] of [
                [undefined, /BetterDiscord React and Webpack APIs/],
                [{}, /BetterDiscord React and Webpack APIs/],
                [{ React, ReactDOM }, /BetterDiscord React and Webpack APIs/],
                [{ Webpack, ReactDOM }, /BetterDiscord React and Webpack APIs/],
                [{ React, Webpack }, /BetterDiscord ReactDOM API/]
            ]) {
                globalThis.BdApi = api;
                const plugin = new (loadFresh())();
                assert.throws(() => plugin.start(), expected);
                plugin.stop();
            }
        } finally {
            delete globalThis.location;
            delete globalThis.BdApi;
        }
    });
}
