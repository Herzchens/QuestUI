import assert from "node:assert/strict";
import { readFileSync,writeFileSync,mkdtempSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const registry=read("../../src/themes/registry.ts");
const imports=new Map([...registry.matchAll(/import\s+(\w+)\s+from\s+"\.\/([^"]+)\?managed";/g)].map(m=>[m[1],m[2]]));
const chrome=process.env.CHROME_BIN||["google-chrome","chromium","chromium-browser"].find(n=>spawnSync(n,["--version"],{encoding:"utf8"}).status===0);
assert.ok(chrome,"Chromium missing");
const icon='<svg class="quest-ui-update-flight-icon" data-status="pass" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="m7.5 12 3 3.1 6-6.3"/></svg>';
const row='<div class="quest-ui-update-flight-row">'+icon+'<span class="quest-ui-update-flight-row-copy"><strong>Official release authentication</strong><span>'+("f643ca9".repeat(10))+'</span></span><span class="quest-ui-update-flight-tag" data-status="pass">PASS</span></div>';
const categories=["Environment Check","Repository Check","Release Verification","Working Tree & Safety","Recovery Readiness"].map(label=>'<section class="quest-ui-update-flight-category" data-status="pass"><button class="quest-ui-update-flight-category-head"><span class="quest-ui-update-flight-category-name">'+label+'<small>4/5 passed</small></span><span class="quest-ui-update-flight-roll"><span class="quest-ui-update-flight-in">Long current check name</span></span>'+icon+'<svg class="quest-ui-update-flight-chevron" viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg></button><div class="quest-ui-update-flight-details">'+row.repeat(4)+'</div></section>').join("");
const script=[
'const errors=[],check=(ok,m)=>{if(!ok)errors.push(m)};',
'const rect=e=>e.getBoundingClientRect();',
'for(const panel of document.querySelectorAll(".quest-ui-update-panel")){',
' const scroll=panel.querySelector(".quest-ui-update-flight-scroll"),reference=panel.querySelector(".quest-ui-notification-center-list");',
' const css=getComputedStyle(scroll);',
' check(css.scrollbarWidth==="auto"&&css.scrollbarColor==="auto","standard scrollbar props must remain auto");',
' for(const [pseudo,props] of [["::-webkit-scrollbar",["width","height"]],["::-webkit-scrollbar-thumb",["backgroundColor","borderRadius","minHeight"]],["::-webkit-scrollbar-button",["display","width","height"]]]){',
'    const a=getComputedStyle(scroll,pseudo),b=getComputedStyle(reference,pseudo);',
'    for(const prop of props)check(a[prop]===b[prop],pseudo+" "+prop+" differs from canonical Notification Center");',
'    if(pseudo.endsWith("button"))check(a.display==="none"&&a.width==="0px"&&a.height==="0px","native arrows remain enabled");',
' }',
' check(scroll.scrollHeight>scroll.clientHeight,"fixture must really scroll");',
' check(scroll.scrollWidth<=scroll.clientWidth+1,"preflight horizontal overflow");',
' if(panel.classList.contains("quest-ui-theme-obsidian")){',
'    const parent=panel.querySelector(".quest-ui-update-product-entry"),row=parent.querySelector(".quest-ui-update-product-row"),actions=parent.querySelector(".quest-ui-update-card-actions");',
'    for(const node of [parent,...actions.querySelectorAll("button"),...parent.querySelectorAll(".quest-ui-update-decision-actions > button")]){',
'       const outer=getComputedStyle(node,"::before"),inner=getComputedStyle(node,"::after");',
'       check(outer.clipPath.startsWith("polygon(")&&inner.clipPath.startsWith("polygon("),"Obsidian parent/action missing faceted rim");',
'       check(outer.pointerEvents==="none"&&inner.pointerEvents==="none","stone planes intercept interaction");',
'    }',
'    check(rect(parent).left<rect(row).left&&rect(parent).right>rect(row).right&&rect(parent).bottom>rect(actions).bottom,"available island does not enclose header and actions");',
'    check(getComputedStyle(parent.querySelector(".quest-ui-update-channel")).clipPath.startsWith("polygon("),"channel badge is rectangular");',
' }',
' const track=panel.querySelector(".quest-ui-update-flight-track");',
' check(rect(track).height===12&&parseFloat(getComputedStyle(track).borderTopLeftRadius)>=6,"progress pill geometry");',
' for(const head of panel.querySelectorAll(".quest-ui-update-flight-category-head")){',
'    const r=rect(head),last=rect(head.lastElementChild);check(last.right<=r.right+1,"header status/chevron clipped");',
'    check(parseFloat(getComputedStyle(head.firstElementChild).fontSize)>=13,"category font too small");',
' }',
' for(const copy of panel.querySelectorAll(".quest-ui-update-flight-row-copy"))check(parseFloat(getComputedStyle(copy.firstElementChild).fontSize)>=13&&parseFloat(getComputedStyle(copy.lastElementChild).fontSize)>=12,"detail font too small");',
'}',
'document.body.dataset.result=errors.length?"fail":"pass";',
'document.querySelector("#result").textContent=JSON.stringify(errors);'
].join("\n");
const dir=mkdtempSync(join(tmpdir(),"questui-updater-theme-"));
try{
 for(const theme of ["default","liquid-glass","obsidian","sakura","terminal","origami"]){
    const id=theme==="default"?"DEFAULT_DASHBOARD_THEME_ID":'"'+theme+'"';
    const order=registry.match(new RegExp("id:\\s*"+id+"[\\s\\S]*?styles:\\s*\\[([\\s\\S]*?)\\]"))?.[1].split(",").map(s=>s.trim()).filter(Boolean);
    assert.ok(order?.length&&order.every(n=>imports.has(n)),theme+" registry order");
    writeFileSync(join(dir,"theme.css"),order.map(n=>read("../../src/themes/"+imports.get(n))).join("\n"));
    const markup=["max","ultra"].map(quality=>'<div class="quest-ui-theme quest-ui-theme-'+theme+' quest-ui-quality-'+quality+' quest-ui-ultra-secondary quest-ui-update-panel quest-ui-update-panel-v16 quest-ui-update-surface"><div class="quest-ui-update-product-list"><div class="quest-ui-update-product-entry is-available"><div class="quest-ui-update-product-row"><div>QuestUI</div><div>Update available</div><button class="quest-ui-update-github-button">Git</button></div><div class="quest-ui-update-product-expanded"><div class="quest-ui-update-card"><div class="quest-ui-update-card-heading"><strong>QuestUI</strong><span class="quest-ui-update-channel">Stable</span></div><div class="quest-ui-update-preflight"><div class="quest-ui-update-flight-meter"><div class="quest-ui-update-flight-scale"><span>0%</span><strong>100%</strong></div><div class="quest-ui-update-flight-track"><div class="quest-ui-update-flight-fill" style="width:100%"></div></div></div><div class="quest-ui-update-flight-scroll">'+categories+'</div><div class="quest-ui-notification-center-list" style="width:20px;height:20px;overflow:auto"><div style="height:60px"></div></div></div><div class="quest-ui-update-decision"><div class="quest-ui-update-decision-actions"><button>Keep</button><button class="is-destructive">Discard &amp; update</button></div></div><div class="quest-ui-update-card-actions"><button class="quest-ui-update-install">Update now</button><button>Remind me later</button><button>Skip v1.6.1</button></div></div></div></div></div></div>').join("");
    writeFileSync(join(dir,"fixture.html"),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="theme.css"><style>html{--font-primary:Arial,sans-serif;--font-code:monospace;--text-normal:#eee;--text-muted:#bbb;--interactive-muted:#777;--interactive-normal:#aaa;--interactive-active:#ddd}body{margin:0;font-family:Arial,sans-serif}button{font-family:inherit}</style><body data-result="pending">'+markup+'<pre id="result"></pre><script>'+script+'</script>');
    const proc=spawnSync(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-background-networking","--allow-file-access-from-files","--window-size=520,900","--force-device-scale-factor=1","--virtual-time-budget=2000","--dump-dom",pathToFileURL(join(dir,"fixture.html")).href],{encoding:"utf8",timeout:45000,maxBuffer:2*1024*1024});
    assert.equal(proc.status,0,proc.error?.message||proc.stderr);
    assert.ok(proc.stdout.includes('data-result="pass"'),theme+": "+proc.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]);
    console.log(theme+": canonical scrollbar, progress geometry and Max/Ultra layout PASS");
 }
}finally{rmSync(dir,{recursive:true,force:true});}
