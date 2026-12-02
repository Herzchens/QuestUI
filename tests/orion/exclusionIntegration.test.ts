import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ts from "typescript";
import * as companion from "../../src/orion/companion";
import * as status from "../../src/orion/status";
import * as policy from "../../src/orion/ignorePolicy";
import * as subscriptions from "../../src/orion/controlSubscription";

let account = {accountId:"A"}, ready = true, enabled = true, integration = true, trackerActive = true;
let ids = new Set(["q2","q1"]), running = false;
let states: Record<string, "paused" | "running" | "queued" | "stopped"> = {q1:"paused",q2:"paused",q3:"paused"};
const calls: unknown[][] = [];
const command = {name:"orion",plugin:"OrionQuests",isVencordCommand:true,execute(){},
    options:[{name:"action",type:3,required:true,choices:["start","stop","pause","resume"].map(value=>({value}))}]};
const plugin: any = {
    started:true,version:"4.11.5",commands:[command],
    getEngineRunning:()=>running,subscribeEngineRunning:()=>()=>{},
    getControlSnapshot:()=>({running,quests:{...states}}),subscribeControlState:()=>()=>{},
    controlEngine(action:string){calls.push(["engine",action]);running=action==="start";return "ok";},
    controlAll(action:string){calls.push(["all",action]);return "ok";},
    controlQuest(id:string,action:string){calls.push(["quest",id,action]);return "ok";}
};
const plugins={OrionQuests:plugin};
const modules:Record<string,any>={
    "../quests/ignored/runtime":{ignoredQuestIds:(id:string)=>id===account.accountId?ids:new Set(),isIgnoredQuestStateReady:()=>ready},
    "../plugin/settings":{__esModule:true,default:{store:{get orionIntegration(){return integration;}}}},
    "./ignorePolicy":policy,"../plugin/accountSession":{captureAccountSession:()=>trackerActive?account:null,isCurrentAccountSession:(value:any)=>trackerActive&&value===account},
    "./controlSubscription":subscriptions,"@api/Commands":{ApplicationCommandOptionType:{STRING:3},commands:{orion:command}},
    "@api/PluginManager":{plugins,isPluginEnabled:()=>enabled},
    "./capabilities":{getOrionSchedulerCapabilitySource:()=>null},
    "./companion":companion,"./schedulerState":{normalizeOrionSchedulerSnapshot:()=>null},"./status":status
};
const src=readFileSync(new URL("../../src/orion/integration.ts",import.meta.url),"utf8");
const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const mod={exports:{} as any};
new Function("require","module","exports",js)((name:string)=>{assert.ok(Object.hasOwn(modules,name),name);return modules[name];},mod,mod.exports);
const {syncOrionExclusions:sync,revokeOrionExclusions:revoke,invokeOrionEngineControl:engine,invokeOrionGlobalTaskControl:global,invokeOrionQuestTaskControl:quest}=mod.exports;
async function main(){
    const acknowledge=function(this:any,id:string,excluded:readonly string[]){assert.equal(this,plugin);calls.push(["exclude",id,[...excluded]]);return true;};
    assert.equal(sync(),false);
    plugin.setExcludedQuests=acknowledge;
    await engine("start");
    assert.deepEqual(calls.splice(0),[["exclude","A",["q1","q2"]],["engine","start"]]);
    await global("resume");
    assert.deepEqual(calls.splice(0),[["exclude","A",["q1","q2"]],["exclude","A",["q1","q2"]],["all","resume"]]);
    await assert.rejects(quest("q1","resume"),/Unignore/);
    assert.equal(calls.length,0);
    ids=new Set();
    assert.equal(sync(),true);
    assert.deepEqual(calls.splice(0),[["exclude","A",[]]]);
    account={accountId:"B"};ids=new Set(["q2"]);
    assert.equal(sync(),true);assert.deepEqual(calls.splice(0),[["exclude","B",["q2"]]]);
    for(const invalid of [undefined,()=>false,()=>{throw Error("unsupported");},()=>Promise.resolve(true)]){
        plugin.setExcludedQuests=invalid;
        await global("resume");
        assert.deepEqual(calls.splice(0),[["quest","q1","resume"],["quest","q3","resume"]]);
    }
    plugin.setExcludedQuests=acknowledge;ready=false;assert.equal(sync(),false);await assert.rejects(global("resume"),/still loading/);
    ready=true;integration=false;assert.equal(sync(),false);integration=true;enabled=false;assert.equal(sync(),false);enabled=true;
    assert.equal(calls.length,0);
    plugin.setExcludedQuests=()=>{account={accountId:"C"};return true;};
    assert.equal(sync(),false);
    running=false;await assert.rejects(engine("start"),/account changed/);assert.equal(calls.length,0);
    account={accountId:"A"};ids=new Set(["q1"]);plugin.setExcludedQuests=()=>{ready=false;return true;};
    await assert.rejects(engine("start"),/still loading/);assert.equal(calls.length,0);
    ready=true;plugin.setExcludedQuests=acknowledge;
    assert.equal(sync(),true);calls.length=0;
    integration=false;ready=false;
    assert.equal(revoke(),true);
    assert.deepEqual(calls.splice(0),[["exclude","A",[]]]);
    assert.equal(revoke(),true);assert.equal(calls.length,0);
    await assert.rejects(engine("start"),/no longer enabled/);
    integration=true;ready=true;
    assert.equal(sync(),true);calls.length=0;
    integration=false;
    plugin.setExcludedQuests=undefined;
    assert.equal(revoke(),false);
    plugin.setExcludedQuests=acknowledge;
    assert.equal(revoke(),true);
    assert.deepEqual(calls.splice(0),[["exclude","A",[]]]);
    integration=true;
    plugin.setExcludedQuests=function(this:any,id:string,excluded:readonly string[]){
        calls.push(["exclude",id,[...excluded]]);
        if(excluded.length){integration=false;assert.equal(revoke(),false);}
        return true;
    };
    assert.equal(sync(),false);
    assert.deepEqual(calls.splice(0),[["exclude","A",["q1"]],["exclude","A",[]]]);
    assert.equal(revoke(),true);assert.equal(calls.length,0);
    integration=true;ready=true;let allowRevoke=false;
    plugin.setExcludedQuests=function(this:any,id:string,excluded:readonly string[]){
        calls.push(["exclude",id,[...excluded]]);
        return excluded.length>0 || allowRevoke;
    };
    assert.equal(sync(),true);calls.length=0;
    integration=false;ready=false;trackerActive=false;
    assert.equal(revoke(),false);
    assert.deepEqual(calls.splice(0),[["exclude","A",[]]]);
    allowRevoke=true;
    assert.equal(revoke(),true);
    assert.deepEqual(calls.splice(0),[["exclude","A",[]]]);
    assert.equal(revoke(),true);assert.equal(calls.length,0);
    trackerActive=true;integration=true;ready=true;
    assert.equal(sync(),true);calls.length=0;
    account={accountId:"B"};integration=false;
    assert.equal(revoke(),true);
    assert.equal(calls.length,0,"never revoke previous account through the current session");
    integration=true;
    ids=new Set(["q1","q2"]);
    plugin.setExcludedQuests=acknowledge;
    assert.equal(sync(false),true);
    assert.deepEqual(calls.splice(0),[["exclude","B",["q1","q2"]]]);
    for(let i=0;i<100;i++)assert.equal(sync(false),true);
    assert.equal(calls.length,0,"unchanged background policy does not send repeated native writes");
    assert.equal(sync(),true,"explicit controls still reassert policy");
    assert.deepEqual(calls.splice(0),[["exclude","B",["q1","q2"]]]);
    ids=new Set();
    assert.equal(sync(false),true);
    assert.deepEqual(calls.splice(0),[["exclude","B",[]]]);
    assert.equal(sync(false),true);
    assert.equal(calls.length,0,"empty policy is also acknowledged");
    account={accountId:"B"};
    assert.equal(sync(false),true);
    assert.deepEqual(calls.splice(0),[["exclude","B",[]]],"new session must reassert even for same account");
    plugin.started=false;
    assert.equal(sync(false),false);
    plugin.started=true;
    assert.equal(sync(false),true);
    assert.deepEqual(calls.splice(0),[["exclude","B",[]]],"unavailable plugin invalidates cached acknowledgment");
    console.log("Native exclusion integration: sync before Start/Resume, empty replacement, account guard, legacy fallback PASS");
}
void main().catch(error=>{console.error(error);process.exitCode=1;});
