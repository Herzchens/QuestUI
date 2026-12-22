import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import * as ts from "typescript";

function compile(file: string) {
    return ts.transpileModule(readFileSync(new URL("../../src/questHome/" + file, import.meta.url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
    }).outputText;
}

const presentation = JSON.stringify(compile("nativePresentation.ts")).replace(/</g, "\\u003c");
const logic = JSON.stringify(compile("presentationLogic.ts")).replace(/</g, "\\u003c");
const nativeLabels = JSON.stringify(compile("nativeLabels.ts")).replace(/</g, "\\u003c");
const script = [
    "const nativeLabelsSource=" + nativeLabels + ";",
    "const presentationSource=" + presentation + ";",
    "const logicSource=" + logic + ";",
    "const check=(ok,message)=>{if(!ok)throw Error(message);};",
    "const host=document.getElementById('host'),grid=document.getElementById('grid');",
    "const frames=new Map();let frameId=0,release,notify,tag='started',owns=true,hostQueries=0,geometryReads=0;",
    "const nativeQuery=host.querySelectorAll.bind(host);host.querySelectorAll=(selector)=>{hostQueries++;return nativeQuery(selector);};",
    "const nativeStyle=window.getComputedStyle.bind(window);window.getComputedStyle=(...args)=>{geometryReads++;return nativeStyle(...args);};",
    "const nativeRect=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){geometryReads++;return nativeRect.call(this);};",
    "const nativeBBox=SVGGraphicsElement.prototype.getBBox;SVGGraphicsElement.prototype.getBBox=function(){geometryReads++;return nativeBBox.call(this);};",
    "window.requestAnimationFrame=cb=>{const id=++frameId;frames.set(id,cb);return id;};window.cancelAnimationFrame=id=>frames.delete(id);",
    "function load(code,modules){const module={exports:{}};new Function('require','module','exports',code)(name=>{if(!(name in modules))throw Error(name);return modules[name];},module,module.exports);return module.exports;}",
    "const logic=load(logicSource,{});",
    "const localized=load(nativeLabelsSource,{}).createHomeNativeLabelMatcher((key,values)=>({Jt6u7B:'Empfohlen',kUQLMJ:'Quest annehmen',cfY4PE:'Belohnung abholen',LLLLPD:'Mehr erfahren',DEoVWZ:'Weitere Optionen',gBfXPZ:'Vorgeschlagen'})[key]??(key==='CEfkXl'?'Filter: '+values.numSelectedFilters:undefined));",
    "const mod=load(presentationSource,{'@webpack/common':{useEffect:fn=>{release=fn();}},'../plugin/settings':{__esModule:true,default:{use:()=>({orionIntegration:true})}},'../plugin/accountSession':{isCurrentAccountSession:()=>owns},'../orion/integration':{getOrionControlSnapshot:()=>({tag}),getOrionIntegrationHealth:()=>({kind:'connected'}),subscribeOrionControlState:cb=>{notify=cb;return ()=>{notify=undefined;};}},'../orion/controls':{orionQuestTagState:s=>s?.tag??null},'./presentationLogic':logic,'./nativeLabelsRuntime':{getHomeNativeLabels:()=>localized}});",
    "async function drain(){for(let i=0;i<16;i++){await Promise.resolve();if(!frames.size){await Promise.resolve();if(!frames.size)return;}const pending=[...frames.values()];frames.clear();for(const cb of pending)cb(0);}throw Error('observer did not settle');}",
    "function tile(state,id){const node=document.createElement('article');node.className='quest-ui-home-tile quest-ui-home-tile-'+state;node.dataset.questuiHomeCardState=state;node.dataset.questuiHomeTask='Watching';node.dataset.questuiHomeOrionId=id;node.innerHTML='<div><span>Featured</span><button aria-label=\"More Options\">...</button></div><div><span class=\"progress\">10%</span><button class=\"nitro\">Unlock 1.2x</button></div><div class=\"actions\"><button>Play Now</button><button>Claim Reward</button></div>';return node;}",
    "(async()=>{try{",
    "const first=tile('claimable','1'),second=tile('in-progress','2');grid.append(first,second);",
    "let mounts=[];mod.useHomeNativePresentation(host,true,{accountId:'1',generation:1},next=>{mounts=next;});await drain();",
    "check(grid.classList.contains('quest-ui-home-density-grid-native'),'native grid must be marked');",
    "check(first.querySelector('.quest-ui-home-native-secondary-action')?.textContent==='Play Now','primary CTA selection');",
    "check(first.querySelector('.quest-ui-home-native-overflow-menu'),'overflow control detection');",
    "check(first.querySelector('.quest-ui-home-native-nitro-upsell'),'Nitro control detection');",
    "check(second.querySelector('.quest-ui-home-tile-orion-chip')?.textContent==='Started','initial Orion chip');",
    "hostQueries=geometryReads=0;tag='paused';notify();await drain();",
    "check(second.querySelector('.quest-ui-home-tile-orion-chip')?.textContent==='Paused','Orion chip update');",
    "check(hostQueries===0&&geometryReads===0,'Orion-only update must not rescan or measure native DOM');",
    "hostQueries=geometryReads=0;second.querySelector('.progress').firstChild.data='11%';await drain();",
    "check(hostQueries===0&&geometryReads===0,'progress text must not trigger a structural scan');",
    "const tab=document.createElement('button');tab.setAttribute('role','tab');tab.textContent='Claimed (0)';host.prepend(tab);await drain();",
    "hostQueries=geometryReads=0;tab.firstChild.data='Claimed (3)';await drain();check(hostQueries===0&&geometryReads===0,'tab count changes must not rescan native grid');",
    "first.dataset.questuiHomeCardState='in-progress';first.querySelector('.actions button:last-child').textContent='Download';await drain();",
    "check(first.querySelectorAll('.quest-ui-home-native-secondary-action').length===2,'promotional CTAs remain suppressed even without a native primary');",
    "check(!first.querySelector('.quest-ui-home-native-primary-action'),'old primary mark must be removed');",
    "check(hostQueries===0,'a single tile mutation must not rescan the host');",
    "const video=tile('available','9');video.dataset.questuiHomeQuestId='9';video.dataset.questuiHomeRealState='available';video.dataset.questuiHomeCampaignAction='Discover the Game';video.querySelector('.actions').innerHTML='<button>Discover the Game</button><button>Watch 30s+</button>';grid.append(video);await drain();",
    "check(video.querySelector('.quest-ui-home-native-primary-action')?.textContent==='Watch 30s+','duration-specific enrollment CTA');check(video.querySelector('.quest-ui-home-native-secondary-action')?.textContent==='Discover the Game','configured campaign CTA');",
    "check(mounts.length===1&&mounts[0].hasNativePrimary&&mounts[0].target.parentElement===video.querySelector('.actions'),'enroll portal belongs to native action row');",
    "video.querySelector('.actions').innerHTML='<button>Learn More</button><button>Download</button><button>Play Now</button><button>Select a platform</button>';await drain();",
    "check(video.querySelectorAll('.quest-ui-home-native-secondary-action').length===3,'all known promo CTAs without primary');check(![...video.querySelectorAll('.actions > button')].find(button=>button.textContent==='Select a platform').classList.contains('quest-ui-home-native-secondary-action'),'unknown required native controls preserved');",
    "check(mounts.length===1&&!mounts[0].hasNativePrimary&&mounts[0].target.parentElement===video.querySelector('.actions'),'promo-only row must not suppress manual fallback');",
    "video.dataset.questuiHomeRealState='in-progress';video.dataset.questuiHomeTask='Playing';video.querySelector('.actions').innerHTML='<button disabled>Quest Accepted</button>';await drain();check(video.querySelector('.quest-ui-home-native-secondary-action')?.textContent==='Quest Accepted','accepted acknowledgement is redundant');check(mounts.length===1&&!mounts[0].hasNativePrimary&&mounts[0].target.parentElement===video.querySelector('.actions'),'executing readout must use the native action row');",
    "video.querySelector('.actions').innerHTML='<button>Check For Launches</button>';await drain();check(mounts[0].target.parentElement===video.querySelector('.actions')&&!mounts[0].hasNativePrimary&&!video.querySelector('.quest-ui-home-native-secondary-action'),'console launch checker shares the footer without hiding a control');",
    "video.querySelector('.actions').innerHTML='<button>Learn More</button><button>See Code</button>';video.dataset.questuiHomeRealState='claimed';await drain();check(video.querySelector('.quest-ui-home-native-primary-action')?.textContent==='See Code','preserve native reward action');check(mounts.length===0&&!video.querySelector('.quest-ui-home-card-actions-host'),'claimed transition must dispose injected actions');video.remove();await drain();",

    "const localizedTile=tile('available','42');localizedTile.dataset.questuiHomeQuestId='42';localizedTile.dataset.questuiHomeRealState='available';localizedTile.querySelector('.actions').innerHTML='<button>Mehr erfahren</button><button class=\"quest-ui-native-home-enroll\">30 Sekunden ansehen</button>';localizedTile.querySelector('span').textContent='Empfohlen';localizedTile.querySelector('button').setAttribute('aria-label','Weitere Optionen');grid.append(localizedTile);await drain();",
    "check(localizedTile.querySelector('.quest-ui-home-native-primary-action')?.textContent==='30 Sekunden ansehen','semantic native CTA wins over localized duration text');check(localizedTile.querySelector('.quest-ui-home-native-secondary-action')?.textContent==='Mehr erfahren','localized promo recognized');check(localizedTile.querySelector('.quest-ui-home-tile-featured-replaced'),'localized featured badge recognized');check(localizedTile.querySelector('.quest-ui-home-native-overflow-menu'),'localized menu recognized');localizedTile.remove();await drain();",
    "const row=second.querySelector('.quest-ui-home-tile-chips');row.remove();await drain();",
    "check(second.contains(row),'native removal of chip row must recover the same node');",
    "const third=tile('claimable','3');grid.append(third);await drain();",
    "check(third.querySelector('.quest-ui-home-tile-chips'),'new native tile must be discovered');",
    "hostQueries=0;host.dataset.questuiHomeHideNitro='false';await drain();check(!third.querySelector('.quest-ui-home-native-nitro-upsell'),'disabled option must restore native marker');check(hostQueries===0,'local option must not rescan host');",
    "const genericMenu=document.createElement('button');genericMenu.setAttribute('aria-haspopup','menu');genericMenu.innerHTML='<svg viewBox=\"0 0 24 24\"><rect width=\"10\" height=\"10\" /></svg>';third.firstElementChild.append(genericMenu);",
    "const dots=document.createElement('button');dots.innerHTML='<svg viewBox=\"0 0 24 24\"><circle cx=\"4\" cy=\"12\" r=\"2\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/><circle cx=\"20\" cy=\"12\" r=\"2\"/></svg>';third.firstElementChild.append(dots);await drain();",
    "check(!genericMenu.classList.contains('quest-ui-home-native-overflow-menu'),'unrelated popup preserved');check(dots.classList.contains('quest-ui-home-native-overflow-menu'),'native ellipsis geometry recognized');",
    "const bulk=Array.from({length:128},(_,i)=>tile('in-progress',String(100+i)));grid.append(...bulk);await drain();const rows=bulk.map(card=>card.querySelector('.quest-ui-home-tile-chips'));",
    "hostQueries=geometryReads=0;for(let i=0;i<40;i++){tag=i%2?'paused':'started';notify();await drain();}check(hostQueries===0&&geometryReads===0,'large Orion update stress: no host scans or geometry reads');check(bulk.every((card,i)=>card.querySelector('.quest-ui-home-tile-chips')===rows[i]),'large stress: chip nodes remain stable');",
    "for(const card of bulk)card.remove();await drain();check(!bulk.some(card=>card.querySelector('.quest-ui-home-tile-chips')),'removed cards must be cleaned up');",
    "host.dataset.questuiHomeStatus='claimed';await drain();",
    "check(!host.querySelector('.quest-ui-home-tile-chips')&&!grid.classList.contains('quest-ui-home-density-grid-native'),'claimed route must restore native structure');",
    "host.dataset.questuiHomeStatus='all';await drain();check(third.querySelector('.quest-ui-home-tile-chips'),'return to All restores enhancements');",
    "owns=false;notify();await drain();check(!host.querySelector('.quest-ui-home-tile-chips'),'stale account must remove decorations');",
    "release();grid.append(tile('claimable','4'));await drain();check(frames.size===0&&!notify,'unmount must release observer and subscription');",
    "const fixture=document.createElement('div');fixture.className='quest-ui-home-enhanced';fixture.innerHTML='<div class=quest-ui-home-tile style=\"display:flex;flex-direction:column;height:350px;width:335px\"><div style=height:190px></div><div class=quest-ui-home-native-action-row><button style=height:44px>Check For Launches</button><span class=quest-ui-home-card-actions-host><span class=quest-ui-home-card-actions><button>Play</button><span class=quest-ui-home-execution>Stopped</span></span></span></div></div>';document.body.append(fixture);",
    "const tileBox=fixture.firstChild.getBoundingClientRect(),readout=fixture.querySelector('.quest-ui-home-execution').getBoundingClientRect(),cta=fixture.querySelector('button').getBoundingClientRect();check(Math.abs(tileBox.bottom-readout.bottom)<1&&readout.top>=cta.bottom&&cta.top>=tileBox.top+190,'console footer must align to bottom without overlap');",
    "document.body.dataset.result='pass';}catch(e){document.body.dataset.result='fail';document.getElementById('result').textContent=String(e.stack||e);}})();"
].join("\n");
const homeCss = readFileSync(new URL("../../src/questHome/home.css", import.meta.url), "utf8");
const html = '<!doctype html><meta charset="utf-8"><style>' + homeCss + '</style><body data-result="pending"><div id="host" data-questui-home-status="all" data-questui-home-hide-nitro="true" data-questui-home-less-clutter="true"><div id="grid" style="display:grid"></div></div><pre id="result"></pre><script>' + script + '</script></body>';
const chrome = process.env.CHROME_BIN || ["google-chrome", "chromium", "chromium-browser"].find(name => spawnSync(name, ["--version"]).status === 0);
assert.ok(chrome, "Chromium is required for the native presentation fixture");
const dir = mkdtempSync(join(tmpdir(), "questui-native-presentation-"));
try {
    const file = join(dir, "fixture.html");
    writeFileSync(file, html);
    const result = spawnSync(chrome, ["--headless", "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking", "--virtual-time-budget=2000", "--dump-dom", pathToFileURL(file).href], { encoding: "utf8", timeout: 45000, maxBuffer: 1024 * 1024 });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /<body data-result="pass"/, result.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1] || "Native presentation fixture did not finish");
    console.log("Quest Home native DOM lifecycle and localized updates - PASS");
} finally {
    rmSync(dir, { recursive: true, force: true });
}
