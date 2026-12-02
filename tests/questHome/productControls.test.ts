import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ts from "typescript";

type Node = {type:any;props:Record<string,any>};
const jsx=(type:any,props:Record<string,any>):Node=>({type,props});
let health={kind:"connected",installedVersion:"4.11.5"},snapshot:any={running:true};
let integration=true,reads=0,healthReads=0,subscriptions=0,unsubscribes=0;
let cleanup:(()=>void)|undefined,previousDeps:readonly unknown[]|undefined;
const modules:Record<string,any>={
    "react/jsx-runtime":{jsx,jsxs:jsx,Fragment:"fragment"},
    "@api/Settings":{useSettings:()=>{}},
    "@webpack/common":{
        useState:()=>[0,()=>{}],
        useEffect:(effect:()=>undefined|(()=>void),deps:readonly unknown[])=>{
            if(previousDeps&&deps.every((x,i)=>x===previousDeps?.[i]))return;
            cleanup?.();cleanup=effect()||undefined;previousDeps=deps;
        }
    },
    "../plugin/settings":{__esModule:true,default:{use:()=>({orionIntegration:integration})}},
    "../plugin/version":{QUESTUI_VERSION:"v1.6.0-beta3"},
    "../orion/integration":{
        getOrionControlSnapshot:()=>{reads++;return snapshot;},
        getOrionIntegrationHealth:(enabled:boolean)=>{healthReads++;return enabled?health:{...health,kind:"integration-off"};},
        subscribeOrionControlState:()=>{subscriptions++;return ()=>{unsubscribes++;};}
    },
    "../orion/OrionControls":{OrionGlobalControls:"shared-orion-control"},
    "../updates/UpdateCenter":{DashboardProductUpdateNotice:"shared-update"},
    "../dashboard/DashboardToolbar":{QuestPluginSettingsControl:"plugin-settings"}
};
const source=readFileSync(new URL("../../src/questHome/ProductControls.tsx",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const mod={exports:{} as any};
new Function("require","module","exports",code)((name:string)=>{assert.ok(Object.hasOwn(modules,name),name);return modules[name];},mod,mod.exports);
function all(node:any,pred:(n:Node)=>boolean):Node[]{
    if(Array.isArray(node))return node.flatMap(x=>all(x,pred));
    if(!node||typeof node!=="object"||!node.props)return [];
    return [...(pred(node)?[node]:[]),...all(node.props.children,pred)];
}
const render=(orion=true,preview=false)=>mod.exports.HomeProductControls({orion,preview});
let ui=render();
const composed=mod.exports.HomeProductControls({orion:true,preview:false,overall:jsx("overall-probe",{}),actions:jsx("actions-probe",{})});
const primary=all(composed,n=>n.props.className==="quest-ui-home-primary")[0];
assert.ok(primary);
assert.equal(all(primary,n=>n.type==="overall-probe").length,1);
assert.equal(all(primary,n=>n.props.className==="quest-ui-home-identity").length,0);
assert.equal(all(primary,n=>n.type==="actions-probe").length,1);
assert.equal(all(composed,n=>n.props.className==="quest-ui-home-secondary").length,0);
assert.equal(all(ui,n=>n.type==="shared-orion-control").length,1);
assert.equal(all(ui,n=>n.type==="shared-update"||n.type==="plugin-settings").length,0);
assert.equal(all(ui,n=>n.type==="fieldset")[0].props.disabled,false);
assert.equal(all(ui,n=>n.type==="span"&&n.props.children==="Running").length,1);
ui=render(true,true);
assert.equal(all(ui,n=>n.type==="fieldset")[0].props.disabled,true);
assert.equal(subscriptions,1);
snapshot={running:false};
const idle=mod.exports.HomeProductControls({orion:true,preview:false,overall:jsx("overall-probe",{})});
assert.equal(all(idle,n=>n.type==="span"&&n.props.children==="IDLE").length,1);
assert.equal(all(idle,n=>n.type==="overall-probe").length,0);
assert.equal(all(idle,n=>n.type==="strong"&&n.props.children==="Orion Quest Control").length,1);
integration=false;const before=reads;ui=render();
assert.equal(reads,before);assert.equal(all(ui,n=>n.type==="shared-orion-control").length,0);
assert.equal(all(ui,n=>n.type==="span"&&n.props.children==="Integration off").length,1);
const healthBefore=healthReads;ui=render(false);
assert.equal(healthReads,healthBefore);assert.equal(unsubscribes,1);
assert.equal(all(ui,n=>n.type==="shared-orion-control").length,0);
console.log("Quest Home compact dock, preview gate and subscription teardown PASS");
