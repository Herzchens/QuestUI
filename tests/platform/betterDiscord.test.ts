import assert from "node:assert/strict";
import { readBetterDiscordQuests } from "../../src/platform/betterdiscord/readHost";
const fixture = { id:"quest", config:{messages:{questName:"Test"}, expiresAt:"2030-01-01",taskConfig:{tasks:{WATCH_VIDEO:{target:60}}}},userStatus:{enrolledAt:"2026-01-01",progress:{WATCH_VIDEO:{value:12}}}};
let account: string | null = "A";
let reads = 0, switchDuringRead = false;
let available = true;
const store = {quests:new Map([["quest",fixture]]),getQuest(){if(switchDuringRead)account="B";return fixture;}};
const host = { Webpack:{ getStore(name:string){
    if(name==="UserStore")return {getCurrentUser(){reads++;return account?{id:account}:null;}};
    if(name==="QuestsStore"&&available)return store;
    return undefined;
}}};
const snapshot=readBetterDiscordQuests(host);
assert.equal(snapshot.kind,"ready");
assert.equal(snapshot.quests[0].progress,20);
assert.equal(snapshot.quests[0].rawQuest,null);
assert.equal(reads,2);
switchDuringRead=true;
assert.equal(readBetterDiscordQuests(host).kind,"unavailable");
switchDuringRead=false;account=null;
assert.equal(readBetterDiscordQuests(host).kind,"unavailable");
account="A";available=false;
assert.equal(readBetterDiscordQuests(host).kind,"unavailable");
assert.equal(readBetterDiscordQuests({Webpack:{getStore(){throw Error("host missing");}}}).kind,"unavailable");


import { createPreviewSession } from "../../src/platform/betterdiscord/session";
{
    account="A";available=true;switchDuringRead=false;
    const callbacks = new Set<() => void>();
    const accountListeners = new Set<() => void>();
    const monitoredHost = {Webpack:{getStore(name:string){
        if(name==="UserStore") return {getCurrentUser:()=>account?{id:account}:null,addChangeListener:(fn:()=>void)=>accountListeners.add(fn),removeChangeListener:(fn:()=>void)=>accountListeners.delete(fn)};
        return host.Webpack.getStore(name);
    }}};
    const session=createPreviewSession(()=>monitoredHost,{start(fn){callbacks.add(fn);return fn;},stop(handle){callbacks.delete(handle as ()=>void);}});
    session.start();assert.equal(callbacks.size,0);
    const unsub=session.subscribe(()=>{});
    assert.equal(callbacks.size,1);assert.equal(accountListeners.size,1);assert.equal(session.getSnapshot().kind,"ready");
    account="B";for(const fn of accountListeners)fn();
    assert.equal(session.getSnapshot().kind,"unavailable");
    for(const fn of callbacks)fn();
    assert.equal(session.getSnapshot().kind,"unavailable","poll cannot re-expose stale catalogue after account switch");
    session.refresh();assert.equal(session.getSnapshot().kind,"ready");
    const stale=[...callbacks][0];
    unsub();assert.equal(callbacks.size,0);assert.equal(accountListeners.size,0);
    stale();assert.equal(session.getSnapshot().kind,"unavailable");
    const again=session.subscribe(()=>{});
    assert.equal(callbacks.size,1);
    session.stop();assert.equal(callbacks.size,0);assert.equal(accountListeners.size,0);
    stale();assert.equal(session.getSnapshot().kind,"unavailable");
    session.start();assert.equal(callbacks.size,1);again();session.stop();
    assert.equal(callbacks.size,0);
}

{
    account="A";available=true;switchDuringRead=false;
    let activeTimer: (()=>void) | undefined;
    let releaseCalls=0;
    const immediateHost={Webpack:{getStore(name:string){
        if(name==="UserStore")return {getCurrentUser:()=>({id:"A"}),addChangeListener(fn:()=>void){fn();},removeChangeListener(){releaseCalls++;}};
        return host.Webpack.getStore(name);
    }}};
    const session=createPreviewSession(()=>immediateHost,{start(fn){activeTimer=fn;return fn;},stop(){activeTimer=undefined;}});
    session.start();
    const unsub=session.subscribe(()=>{session.stop();});
    assert.equal(activeTimer,undefined,"reentrant stop must not start a timer");
    assert.equal(session.isRunning(),false);
    assert.equal(releaseCalls,1);
    unsub();
}

import { resolveQuestOrbMultiplier } from "../../src/orbs/eligibility";
import { formatQuestRewardLabel } from "../../src/orbs/rewards";

for (const [user, expected] of [
    [{ premiumType: 2 }, 840],
    [{ premiumType: 1 }, 700],
    [{ premiumType: 0 }, 700],
    [{ premiumType: 2, isFractionalPremiumWithNoStandardSub: () => true }, 700],
    [{ perks: { configByPerk: { 25: { source: [2] } } } }, 840]
] as const) {
    const quest = { ...fixture, config: { ...fixture.config, rewardsConfig: {
        rewards: [{ orbQuantity: 700, premiumOrbQuantity: 840 }]
    } } };
    const preview = readBetterDiscordQuests({ Webpack: { getStore(name) {
        if (name === "UserStore") return { getCurrentUser: () => ({ id: "A", ...user }) };
        if (name === "QuestsStore") return { quests: [quest] };
        return undefined;
    } } });
    assert.equal(preview.kind, "ready");
    assert.equal(formatQuestRewardLabel(preview.quests[0].reward, preview.receivesBoost), expected + " Orbs");
}
assert.equal(resolveQuestOrbMultiplier({ premiumType: 2 }, () => "INELIGIBLE").receivesBoost, false);
assert.equal(resolveQuestOrbMultiplier({}, () => "XBOX_GAME_PASS").receivesBoost, true);

// The native classifier must take precedence over fallback premium/perk fields.
for (const [eligibility, user, expected] of [
    ["INELIGIBLE", { premiumType: 2 }, false],
    ["NITRO", { premiumType: 0 }, true],
    ["XBOX_GAME_PASS", { premiumType: 0 }, true],
    [undefined, { premiumType: 2 }, true]
] as const) {
    const currentUser = { id: "A", ...user };
    const preview = readBetterDiscordQuests({ Webpack: {
        getStore(name) {
            if (name === "UserStore") return { getCurrentUser: () => currentUser };
            if (name === "QuestsStore") return { quests: [fixture] };
        },
        getByStrings(...keys) {
            if (keys[0] !== "canUseMoreQuestOrbs") return undefined;
            assert.deepEqual(keys.slice(0, 3), ["canUseMoreQuestOrbs", "XBOX_GAME_PASS", "isFractionalPremiumWithNoStandardSub"]);
            return (actual: unknown) => { assert.equal(actual, currentUser); return eligibility; };
        }
    } });
    assert.equal(preview.kind, "ready");
    assert.equal(preview.receivesBoost, expected);
    if (eligibility === "XBOX_GAME_PASS") assert.equal(preview.source, "xbox_game_pass");
}

{
    account = "A";
    const changes = new Set<() => void>();
    const live = { ...store, addChangeListener: (fn: () => void) => changes.add(fn), removeChangeListener: (fn: () => void) => changes.delete(fn) };
    const session = createPreviewSession(() => ({ Webpack: { getStore: name => name === "QuestsStore" ? live : host.Webpack.getStore(name) } }));
    let updates = 0;
    session.start();
    const off = session.subscribe(() => updates++);
    const second = session.subscribe(() => {});
    assert.equal(changes.size, 1, "one catalogue listener across views");
    const [notify] = changes;
    const before = updates;
    notify();
    assert.equal(updates, before + 1, "QuestStore change refreshes without waiting for a poll");
    account = "B";
    notify();
    assert.equal(session.getSnapshot().kind, "unavailable");
    off();
    second();
    assert.equal(changes.size, 0);
    notify();
    assert.equal(session.getSnapshot().kind, "unavailable");
    session.stop();
}

// Use the real storage adapter and account lifecycle. Only the unrelated host
// reload and companion discovery modules require Discord's webpack bindings.
async function checkEventStorage() {
    const paths = ["../../src/quests/reload/auto", "../../src/orion/capabilities"].map(path => require.resolve(path));
    const cached = paths.map(path => require.cache[path]);
    const previous = (globalThis as any).BdApi;
    const accountHost = require("../../src/platform/betterdiscord/balanceHost");
    const data = new Map<string, unknown>();
    let failSave = false, failLoad = false;
    (globalThis as any).BdApi = { ...host, Data: {
        load(_: string, key: string) { if (failLoad) throw Error("read"); return data.get(key); },
        save(_: string, key: string, value: unknown) { if (failSave) throw Error("write"); data.set(key, structuredClone(value)); }
    }};
    account = "A";
    try {
        for (const path of paths) require.cache[path] = { exports: {} } as NodeModule;
        const events = require("../../src/platform/betterdiscord/events");
        accountHost.startAccountSession();
        const session = accountHost.captureAccountSession();
        const input = { eventCode: "QUEST_NEW_AVAILABLE", summary: "A", category: "quest", severity: "info",
            quest: { id: "1", name: "Local game" }, detail: { message: "ok", nested: "test" } };
        events.recordQuestUIEvent({ ...input, accountId: null });
        assert.equal(data.has("events-A"), false, "explicit unscoped data must not be reassigned");
        events.recordQuestUIEvent(input);
        assert.equal((await events.queryEventLog({})).events[0].quest.name, "Local game");
        events.record("demo", "test", "password=example-private-value");
        assert.ok(!JSON.stringify(data.get("events-A")).includes("example-private-value"));
        const result = await events.queryEventLog({ sort: "oldest", limit: 1 });
        assert.equal(result.total, 2);
        assert.equal(result.events.length, 1);
        assert.equal(result.hasMore, true);
        failSave = true;
        await assert.rejects(events.clearEventLog(session));
        assert.equal((await events.queryEventLog({})).total, 2);
        failSave = false;
        events.resetLog();
        failLoad = true;
        const before = data.get("events-A");
        events.record("temporary", "new", "new");
        assert.deepEqual(data.get("events-A"), before, "failed read must not overwrite persisted history");
        failLoad = false;
        events.record("recovered", "new", "new");
        assert.equal((await events.queryEventLog({})).total, 4);
        const [row] = data.get("events-A") as any[];
        const legacy = { ...row, accountId: null, id: "legacy" };
        const other = { ...row, accountId: "B", id: "foreign" };
        data.set("events-A", [row, legacy, other]);
        events.resetLog();
        assert.equal((await events.queryEventLog({})).total, 1);
        await events.clearEventLog(session);
        assert.deepEqual((data.get("events-A") as any[]).map(e => e.id), ["legacy", "foreign"]);
        account = "B";
        await assert.rejects(events.clearEventLog(session));
        assert.equal((await events.queryEventLog({})).total, 0);
        events.resetLog();
    } finally {
        accountHost.stopAccountSession();
        paths.forEach((path,i) => { if (cached[i]) require.cache[path] = cached[i]; else delete require.cache[path]; });
        (globalThis as any).BdApi = previous;
    }
}
void checkEventStorage().then(() => console.log("BetterDiscord adapter and Event Log PASS")).catch(error => { console.error(error); process.exitCode = 1; });
