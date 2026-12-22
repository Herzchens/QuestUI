import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import * as ts from "typescript";

const paths = {
    "./cleave": "themes/obsidian/ultra/cleave.ts",
    "./material": "themes/obsidian/ultra/material.ts",
    "./physics": "themes/obsidian/ultra/physics.ts",
    "./shader": "themes/obsidian/ultra/shader.ts",
    "./assets": "themes/obsidian/ultra/assets.ts",
    "./scene": "themes/obsidian/ultra/scene.ts",
    "./lighting": "themes/obsidian/ultra/lighting.ts",
    "./renderer": "themes/obsidian/ultra/renderer.ts",
    "../../../graphics/shaderLayer": "graphics/shaderLayer.ts",
    "./performance": "graphics/performance.ts"
};
const sources = Object.fromEntries(Object.entries(paths).map(([key,path])=>[key,ts.transpileModule(readFileSync(new URL("../../src/"+path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText]));
const script = "const sources="+JSON.stringify(sources).replace(/</g,"\\u003c")+";\n"+`
(function browserFixture(){
 const root=document.querySelector("#root"),result=document.querySelector("#result");
 const check=(v,m)=>{if(!v)throw Error(m)};
 const loaded={};function load(key){if(loaded[key])return loaded[key].exports;const module={exports:{}};loaded[key]=module;new Function("require","module","exports",sources[key])(load,module,module.exports);return module.exports;}
 const frames=new Map();let seq=0;
 window.requestAnimationFrame=fn=>{frames.set(++seq,fn);return seq;};
 window.cancelAnimationFrame=id=>frames.delete(id);
 const native=HTMLCanvasElement.prototype.getContext, warnings=[];
 console.warn=(...args)=>warnings.push(args.map(String).join(" "));
 HTMLCanvasElement.prototype.getContext=function(type,opts){return native.call(this,type,type==="webgl2"&&opts?{...opts,failIfMajorPerformanceCaveat:false}:opts);};
 const controller=new AbortController(),disposers=[];
 const tick=now=>{const list=[...frames.values()];frames.clear();for(const fn of list)fn(now);};
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 (async()=>{try{
    const materials=load("./assets").readMaterialSources(root);
    check(materials.length===11&&materials.every(m=>m.surface.startsWith("data:image/jpeg;")&&m.mask.startsWith("data:image/png;")),"original authored material source contract");
    const card=root.querySelector("article");
    const ultraSurface=getComputedStyle(card,"::before").backgroundImage;
    const ultraShell=getComputedStyle(root).backgroundImage;
    const ultraCore=getComputedStyle(card,"::after").backgroundImage;
    root.classList.remove("quest-ui-quality-ultra");
    const maxMaterials=load("./assets").readMaterialSources(root);
    check(maxMaterials.every((m,i)=>m.surface===materials[i].surface&&m.mask===materials[i].mask&&m.core.join()===materials[i].core.join()),"Ultra must refine the exact Max artwork and mask");
    check(getComputedStyle(card,"::before").backgroundImage===ultraSurface&&getComputedStyle(root).backgroundImage===ultraShell,"surface and crop must not change across quality");
    check(getComputedStyle(card,"::after").backgroundImage!==ultraCore,"Ultra fallback should visibly refine core illumination");
    root.classList.add("quest-ui-quality-ultra");
    const direct=getComputedStyle(card,"::after"),stone=getComputedStyle(card,"::before");
    check(direct.clipPath===stone.clipPath,"direct light and stone share clip geometry");
    check(direct.maskImage.includes(materials[0].mask),"original aligned card fissures");
    check(getComputedStyle(root,"::before").maskImage.includes(materials[10].mask),"original aligned shell fissures");
    check(direct.mixBlendMode==="screen"&&getComputedStyle(root,"::before").mixBlendMode==="screen","positive static light only");
    check(new Set(materials.map(m=>m.mask)).size===11&&new Set(materials.map(m=>m.surface)).size===11,"all eleven distinct authored material pairs");
    const dot=document.createElement("span");
    dot.className="quest-ui-card-status-dot";
    dot.style.cssText="position:absolute;left:400px;top:16px;width:8px;height:8px;background:rgb(0,255,0)";
    card.appendChild(dot);
    const hiddenDot=dot.cloneNode(true);
    root.querySelectorAll("article")[2].appendChild(hiddenDot);
    const disabled=document.createElement("button");
    disabled.className="quest-ui-dashboard-orb-balance";
    disabled.disabled=true;disabled.style.cssText="position:absolute;right:10px;top:12px;color:rgb(255,0,0);width:25px;height:25px";
    root.querySelector(".quest-ui-dashboard-topbar").appendChild(disabled);
    const ring=document.createElement("div");
    ring.className="quest-ui-progress-ring";
    ring.style.cssText="position:absolute;left:440px;top:16px;width:30px;height:30px";
    ring.innerHTML='<svg><path class="quest-ui-progress-value" stroke="blue" stroke-dashoffset="100"/></svg>';
    card.appendChild(ring);
    const sceneDisposers=[];
    const ready=Array(11).fill(true);
    const scene=load("./scene").createObsidianScene(root,()=>{},f=>sceneDisposers.push(f),true);
    const staticScene=scene.frame(root.getBoundingClientRect(),0,ready);
    check(staticScene.count===3,"visible card count and shell: "+staticScene.count);
    check(staticScene.lightCount===1&&staticScene.lightColor[1]===1&&staticScene.lightColor[0]===0,"only visible enabled semantic emitters may contribute");
    check(staticScene.meta[0]===0&&staticScene.meta[1]===-1&&staticScene.meta[2]===1&&staticScene.strengths[0]===0&&!staticScene.animated,"static scene motion");
    card.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,button:0}));
    check(scene.frame(root.getBoundingClientRect(),1,ready).meta[1]===-1,"reduced motion ignored interaction");
    const arc=ring.querySelector("path");
    arc.setAttribute("stroke-dashoffset","75");
    await Promise.resolve();
    const progressScene=scene.frame(root.getBoundingClientRect(),1,ready);
    check(progressScene.lightCount===2,"visible nonzero progress must emit light");
    check(progressScene.lightColor[7]>0&&progressScene.lightColor[7]<.2,"ring radiance must scale with progress");
    arc.setAttribute("stroke-dashoffset","100");
    card.style.opacity="0";
    await Promise.resolve();
    const hiddenScene=scene.frame(root.getBoundingClientRect(),1,ready);
    check(hiddenScene.count===2&&hiddenScene.lightCount===0,"transparent card must not receive or emit light");
    card.style.removeProperty("opacity");
    for(const dispose of sceneDisposers.reverse())dispose();
    const motionDisposers=[];
    const motionScene=load("./scene").createObsidianScene(root,()=>{},f=>motionDisposers.push(f),false);
    check(!motionScene.frame(root.getBoundingClientRect(),0,Array(11).fill(false)).animated,"unready materials must not request useless animation");
    const awake=motionScene.frame(root.getBoundingClientRect(),0,ready);
    check(awake.animated&&awake.count===3,"visible original materials need animation");
    check(awake.strengths[0]>.8&&awake.strengths[1]>.8&&awake.strengths[2]===1,"first ready frame awakens available, active and shell materials");
    check(awake.phases[0]!==awake.phases[1]&&awake.phases[2]===0,"card phases must differ from each other and remain anchored");
    const phase=awake.phases[0];
    const steady=motionScene.frame(root.getBoundingClientRect(),2,ready);
    check(steady.strengths[0]===0&&steady.animated&&steady.phases[0]===phase,"ambient light must outlive awakening without replaying it");
    card.style.opacity="0";await Promise.resolve();
    check(motionScene.frame(root.getBoundingClientRect(),3,ready).animated,"available card and shell animate without an active quest");
    card.style.removeProperty("opacity");await Promise.resolve();
    const again=motionScene.frame(root.getBoundingClientRect(),4,ready);
    check(again.strengths[0]===0&&again.phases[0]===phase,"reappearing card must not replay awakening or change phase");
    for(const dispose of motionDisposers.reverse())dispose();
    load("./renderer").renderObsidianUltra({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:false,signal:controller.signal,defer:fn=>disposers.push(fn)});
    let now=100;
    for(let i=0;i<500&&root.dataset.questuiObsidianRenderer==="initializing";i++){
        tick(now);now+=16;await wait(20);
    }
    check(root.dataset.questuiObsidianRenderer==="webgl","renderer did not load all authored maps: "+root.dataset.questuiObsidianRenderer+" "+warnings.join("; "));
    tick(now+=16);
    const canvas=root.querySelector(".quest-ui-obsidian-ultra-layer");
    check(canvas&&root.querySelectorAll("canvas").length===1,"one canvas per dashboard");
    check(canvas.getAttribute("aria-hidden")==="true"&&canvas.style.pointerEvents==="none","decorative input contract");
    const gl=canvas.getContext("webgl2");
    check(gl&&gl.getError()===gl.NO_ERROR,"WebGL2 compile and draw");
    check(gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM),"u_pointer")===null,"Obsidian must not have pointer lighting");
    const program=gl.getParameter(gl.CURRENT_PROGRAM);
    check(gl.getUniformLocation(program,"u_photoLayers")===null,"replacement texture path must not remain in the renderer");
    check(gl.getUniform(program,gl.getUniformLocation(program,"u_motion"))===1,"ambient motion must be enabled");
    check(getComputedStyle(canvas).mixBlendMode==="screen","positive light-only composition");
    check(gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM),"u_surface")===null&&gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM),"u_relief")===null,"baked JPEG must not enter shader");
    check(getComputedStyle(card,"::before").filter==="none","baked stone must remain unfiltered");
    const buffer=()=>{const data=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,data);return data;};
    let sampled=buffer();
    function pixel(x,y){const i=(Math.floor((520-y)*gl.drawingBufferHeight/520)*gl.drawingBufferWidth+Math.floor(x*gl.drawingBufferWidth/600))*4;return sampled.subarray(i,i+4);}
    check(pixel(5,250)[3]===0,"outside card affected");
    check(pixel(60,245)[3]===0,"text protection failed");
    check(pixel(480,470)[3]===0,"scroll clip leaked");
    let lit=0,red=0,blue=0,clear=0,examined=0;
    for(let y=216;y<320;y+=3)for(let x=260;x<550;x+=3){
        const p=pixel(x,y);examined++;if(p[3]<=3)clear++;if(p[3]>8)lit++;
        if(p[0]>p[2]+5)red++;
    }
    for(let y=351;y<415;y+=3)for(let x=260;x<550;x+=3){const p=pixel(x,y);if(p[2]>p[0]+5)blue++;}
    check(lit>12,"localized emission missing");
    check(clear>examined*.30,"intact stone covered by a broad light veil: "+clear+"/"+examined);
    check(red>2&&blue>2,"artwork tint missing: "+red+"/"+blue);
    root.dispatchEvent(new PointerEvent("pointermove",{bubbles:true,clientX:80,clientY:240}));
    card.dispatchEvent(new PointerEvent("pointerover",{bubbles:true}));
    root.dispatchEvent(new Event("scroll"));
    tick(now);tick(now);
    let initial=buffer();
    check(initial.every((v,i)=>v===sampled[i]),"cursor movement or hover changed fixed material light");
    // Let initial awakening finish, then compare idle pixels at two distinct
    // times. Both available card and header must move without user input.
    for(let j=0;j<20;j++)tick(now+=100);
    const idleBefore=buffer();
    for(let j=0;j<8;j++)tick(now+=100);
    initial=buffer();
    function regionChanges(before,after,x0,y0,x1,y1){
        let count=0;
        for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){
            const i=(Math.floor((520-y)*gl.drawingBufferHeight/520)*gl.drawingBufferWidth+Math.floor(x*gl.drawingBufferWidth/600))*4;
            if(Math.abs(before[i]-after[i])+Math.abs(before[i+1]-after[i+1])+Math.abs(before[i+2]-after[i+2])>5)count++;
        }
        return count;
    }
    check(regionChanges(idleBefore,initial,260,351,550,410)>5,"available card does not exhibit ambient fracture movement");
    check(regionChanges(idleBefore,initial,260,65,550,174)>5,"shell does not exhibit ambient fracture movement");
    // Anchor the semantic-emitter fixture to real illuminated pixels of
    // the original authored mask rather than assuming a particular crop.
    let targetX=0,targetY=0,best=0;
    for(let y=222;y<300;y+=3)for(let x=270;x<530;x+=3){
        const i=(Math.floor((520-y)*gl.drawingBufferHeight/520)*gl.drawingBufferWidth+Math.floor(x*gl.drawingBufferWidth/600))*4;
        if(initial[i+3]>best){best=initial[i+3];targetX=x;targetY=y;}
    }
    check(best>8,"no illuminated source for semantic light fixture");
    const cardRect=card.getBoundingClientRect(),rootRect=root.getBoundingClientRect();
    dot.style.left=(targetX+rootRect.left-cardRect.left-4)+"px";
    dot.style.top=(targetY+rootRect.top-cardRect.top-4)+"px";
    await Promise.resolve();tick(now);initial=buffer();
    dot.style.backgroundColor="rgb(255,0,0)";
    await Promise.resolve();tick(now);
    const relit=buffer();let changedLight=0;
    for(let i=0;i<relit.length;i+=4)if(Math.abs(initial[i]-relit[i])+Math.abs(initial[i+1]-relit[i+1])+Math.abs(initial[i+2]-relit[i+2])>2)changedLight++;
    check(changedLight>10,"semantic emitter color did not affect local light");
    // With motion disabled the same material must be invariant to time.
    gl.uniform1i(gl.getUniformLocation(program,"u_motion"),0);
    gl.uniform1fv(gl.getUniformLocation(program,"u_strength[0]"),new Float32Array(16));
    gl.uniform1f(gl.getUniformLocation(program,"u_time"),1);
    gl.drawArrays(gl.TRIANGLES,0,6);const reducedA=buffer();
    gl.uniform1f(gl.getUniformLocation(program,"u_time"),9);
    gl.drawArrays(gl.TRIANGLES,0,6);const reducedB=buffer();
    check(reducedA.every((v,i)=>v===reducedB[i]),"Reduced Motion GPU output must not vary over time");
    check(reducedA.some((v,i)=>i%4===3&&v>8),"Reduced Motion must retain static Ultra lighting");
    root.dispatchEvent(new Event("scroll"));tick(now);
    const hit=()=>card.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,button:0,clientX:370,clientY:270}));
    hit();
    const stage=card.querySelector(".quest-ui-obsidian-cleave");
    check(stage&&stage.children.length>10,"missing cut fragments");
    hit();
    const shape=el=>Array.from(el.children).map(child=>child.style.clipPath).join("|");
    check(shape(stage)!==shape(card.querySelector(".quest-ui-obsidian-cleave")),"same impact repeated fracture pattern");
    check(!stage.isConnected&&card.querySelectorAll(".quest-ui-obsidian-cleave").length===1,"repeated impact leaked fragments");
    const opening=gl.getUniformLocation(program,"u_opening");
    const curtain=card.querySelector(".quest-ui-obsidian-cleave").getAnimations()[0];
    const fragments=Array.from(card.querySelector(".quest-ui-obsidian-cleave").children).slice(1);
    const endings=new Set();
    for(const shard of fragments){
        const frames=shard.getAnimations()[0].effect.getKeyframes();
        const last=frames[frames.length-1];
        endings.add(last.computedOffset);
        check(last.transform.includes("scale(0)"),"fragment did not collapse into the core");
    }
    check(endings.size>1,"fragments collapsed simultaneously");
    curtain.pause();curtain.currentTime=870;tick(now+=60);
    const active=gl.getUniform(program,opening);
    check(active[3]>=0&&active[2]>.3&&active[2]<.5,"opening lost its fragment timeline");
    const px=(Math.floor((520-targetY)*gl.drawingBufferHeight/520)*gl.drawingBufferWidth+Math.floor(targetX*gl.drawingBufferWidth/600))*4+3;
    const drawAt=t=>{
        gl.uniform4f(opening,targetX+rootRect.left-cardRect.left-6,targetY+rootRect.top-cardRect.top-3,t,active[3]);
        gl.drawArrays(gl.TRIANGLES,0,6);
        return buffer()[px];
    };
    const intact=drawAt(0);
    check(intact>0&&drawAt(.4)===0&&drawAt(1)===intact,"fracture must clear and restore the impact centre");
    curtain.currentTime=0;curtain.play();tick(now+=60);
    const before=buffer();
    card.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,button:0}));
    tick(now+=50);tick(now+=100);tick(now+=100);tick(now+=100);
    const after=buffer();let changes=0;
    for(let i=0;i<after.length;i+=4)if(Math.abs(before[i]-after[i])+Math.abs(before[i+1]-after[i+1])+Math.abs(before[i+2]-after[i+2])>8)changes++;
    check(changes>20,"pulse failed to modify actual rendered pixels");
    const content=root.querySelector(".quest-ui-dashboard-content");
    content.scrollTop=160;content.dispatchEvent(new Event("scroll"));tick(now+=16);sampled=buffer();
    check(pixel(480,470)[3]===0,"scroll clip leaked after scrolling");
    check(frames.size===1,"visible shell and available material should continue ambient animation");
    content.scrollTop=0;content.dispatchEvent(new Event("scroll"));tick(now+=16);
    check(frames.size===1,"scrolling retains exactly one owned animation loop");
    canvas.dispatchEvent(new Event("webglcontextlost",{cancelable:true}));
    check(!root.querySelector("canvas")&&root.dataset.questuiObsidianRenderer==="fallback"&&frames.size===0,"context-loss fallback failed");
    hit();
    controller.abort();for(const dispose of disposers.reverse())dispose();
    check(!root.querySelector("canvas")&&frames.size===0&&!root.dataset.questuiObsidianRenderer,"renderer cleanup failed");
    check(!card.querySelector(".quest-ui-obsidian-cleave"),"renderer cleanup left broken glass");
    const detached=root.cloneNode(true);
    document.body.appendChild(detached);
    const detachAbort=new AbortController(),detachDisposers=[];
    load("./renderer").renderObsidianUltra({root:detached,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:false,signal:detachAbort.signal,defer:fn=>detachDisposers.push(fn)});
    const warningsBefore=warnings.length;
    detached.remove();tick(now+=16);await Promise.resolve();
    check(!detached.querySelector("canvas")&&!detached.dataset.questuiObsidianRenderer&&frames.size===0,"normal detach must dispose immediately");
    check(warnings.length===warningsBefore,"normal detach must not emit GPU warnings");
    detachAbort.abort();for(const dispose of detachDisposers.reverse())dispose();
    document.body.dataset.result="pass";
    result.textContent="lit "+lit+" red "+red+" blue "+blue+" pulse "+changes;
 }catch(e){document.body.dataset.result="fail";result.textContent=String(e.stack||e)+" "+warnings.join("; ");}})();
})();
`;
const chrome=process.env.CHROME_BIN||["google-chrome","chromium","chromium-browser"].find(name=>spawnSync(name,["--version"]).status===0);
assert.ok(chrome,"Chromium required");
const dir=mkdtempSync(join(tmpdir(),"questui-obsidian-ultra-"));
try {
    for(const path of ["fracture-assets.css","fractures.css","ultra/materials.css"]){
        writeFileSync(join(dir,path.replace("/","-")),readFileSync(new URL("../../src/themes/obsidian/"+path,import.meta.url),"utf8"));
    }
    // Import the exact two production shell paint rules without pulling the
    // entire dashboard layout into the fixed-size browser fixture.
    const dashboard=readFileSync(new URL("../../src/themes/obsidian/dashboard.css",import.meta.url),"utf8");
    const marker=dashboard.indexOf("/* Obsidian shell and control surfaces. */");
    const end=dashboard.indexOf(".quest-ui-theme-obsidian .quest-ui-dashboard,",marker);
    assert.ok(marker>=0&&end>marker,"production shell paint contract");
    writeFileSync(join(dir,"shell-base.css"),dashboard.slice(marker,end));
    const file=join(dir,"fixture.html");
    writeFileSync(file,'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="fracture-assets.css"><link rel="stylesheet" href="fractures.css"><link rel="stylesheet" href="shell-base.css"><link rel="stylesheet" href="ultra-materials.css">'+'<style>'+"#root{position:relative;width:600px;height:520px;background:#090910}.quest-ui-dashboard-topbar{position:absolute;inset:0 0 auto;height:60px}.quest-ui-dashboard-content{position:absolute;left:20px;top:205px;width:560px;height:210px;overflow:auto}.quest-ui-card{box-sizing:border-box;position:relative;margin:0 0 15px;width:540px;height:120px;background:#181824}.quest-ui-card-title-cluster{position:absolute;left:20px;top:20px;width:190px;height:45px;color:white;z-index:1}"+'</style><body data-result="pending">'+"<div id=\"root\" class=\"quest-ui-theme-obsidian quest-ui-quality-ultra quest-ui-dashboard-shell\"><div class=\"quest-ui-dashboard-topbar\">Quest Dashboard</div><div class=\"quest-ui-dashboard-content\"><article class=\"quest-ui-card quest-ui-card-in-progress\" data-obsidian-fracture=\"0\" style=\"--obsidian-artwork-rgb:255 40 40\"><div class=\"quest-ui-card-title-cluster\">Quest title</div></article><article class=\"quest-ui-card\" data-obsidian-fracture=\"1\" style=\"--obsidian-artwork-rgb:40 90 255\"><div class=\"quest-ui-card-title-cluster\">Quest title</div></article><article class=\"quest-ui-card\" data-obsidian-fracture=\"2\"><div class=\"quest-ui-card-title-cluster\">Quest title</div></article></div></div><pre id=\"result\"></pre>"+'<script>'+script+'</script>');
    new Function(script);
    const result=spawnSync(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--use-gl=angle","--use-angle=swiftshader-webgl","--enable-unsafe-swiftshader","--virtual-time-budget=15000","--dump-dom",pathToFileURL(file).href],{encoding:"utf8",timeout:90000,maxBuffer:4*1024*1024});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout, /<body data-result="pass"/, result.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1] || "Obsidian fixture did not finish");
    console.log("Obsidian Ultra: authored assets, WebGL2 pixels, tint, pulse, clipping and cleanup PASS");
} finally {rmSync(dir,{recursive:true,force:true});}
