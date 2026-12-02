import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import * as ts from "typescript";
import { sampleGlassArtwork } from "../../src/themes/default/ultra/artwork";
import { glassPulseTransition } from "../../src/themes/default/ultra/depth";

assert.equal(sampleGlassArtwork(new Uint8ClampedArray([255,255,255,255,0,0,0,255])),null);
assert.deepEqual(sampleGlassArtwork(new Uint8ClampedArray([255,0,0,255])),[1,0,0]);
assert.equal(glassPulseTransition("quest-ui-card quest-ui-card-available","quest-ui-card quest-ui-card-in-progress"),true);
assert.equal(glassPulseTransition("quest-ui-card quest-ui-card-in-progress","quest-ui-card quest-ui-card-claimable"),true);
assert.equal(glassPulseTransition("quest-ui-card quest-ui-card-claimable","quest-ui-card quest-ui-card-claimed"),true);
assert.equal(glassPulseTransition("","quest-ui-card quest-ui-card-claimed"),false);
assert.equal(glassPulseTransition("quest-ui-card quest-ui-card-available","quest-ui-card quest-ui-card-expired"),false);
assert.equal(glassPulseTransition("quest-ui-card quest-ui-card-available","quest-ui-card quest-ui-card-available quest-ui-card-ignored"),false);

const paths = {
    "./coverGlass":"themes/default/ultra/coverGlass.ts",
    "./artwork":"themes/default/ultra/artwork.ts",
    "./emitters":"themes/default/ultra/emitters.ts",
    "./depth":"themes/default/ultra/depth.ts",
    "./renderer":"themes/default/ultra/renderer.ts",
    "./hdrField":"themes/default/ultra/hdrField.ts",
    "./material":"themes/default/ultra/material.ts",
    "./refraction":"themes/default/ultra/refraction.ts",
    "./liquidRenderer":"themes/liquid-glass/ultra/renderer.ts",
    "./lensField":"themes/liquid-glass/ultra/lensField.ts",
    "./lensShader":"themes/liquid-glass/ultra/lensShader.ts",
    "./opticalField":"themes/liquid-glass/ultra/opticalField.ts",
    "./portals":"themes/liquid-glass/ultra/portals.ts",
    "./physics":"themes/liquid-glass/ultra/physics.ts",
    "./input":"themes/liquid-glass/ultra/input.ts",
    "./projection":"themes/liquid-glass/ultra/projection.ts",
    "./lighting":"themes/liquid-glass/ultra/lighting.ts",
    "./hdrLighting":"themes/liquid-glass/ultra/hdrLighting.ts",
    "./diagnostics":"themes/liquid-glass/ultra/diagnostics.ts",
    "./backdrop":"themes/liquid-glass/ultra/backdrop.ts",
    "./terminalRenderer":"themes/terminal/ultra/renderer.ts",
    "./crtShader":"themes/terminal/ultra/crtShader.ts",
    "./emissionField":"themes/terminal/ultra/emissionField.ts",
    "./phosphor":"themes/terminal/ultra/phosphor.ts",
    "./diffusion":"themes/terminal/ultra/diffusion.ts",
    "./workerRenderer":"themes/terminal/ultra/workerRenderer.ts",
    "../../../graphics/performance":"graphics/performance.ts",
    "./interference":"themes/terminal/ultra/interference.ts",
    "./artworkInterference":"themes/terminal/ultra/artworkInterference.ts",
    "../../../graphics/shaderLayer":"graphics/shaderLayer.ts",
    "./performance":"graphics/performance.ts",
    "../../artworkColorPool":"themes/artworkColorPool.ts"
};
const sources = Object.fromEntries(Object.entries(paths).map(([key,path])=>[key,ts.transpileModule(readFileSync(new URL("../../src/"+path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText]));
const script = "const sources="+JSON.stringify(sources).replace(/</g,"\\u003c")+";\n"+`
const loaded={};
function load(key) {
    if (key==="../../../quests/presentationLogic") return {safeQuestArtworkUrl:()=>null};
    if (loaded[key]) return loaded[key].exports;
    const module={exports:{}};loaded[key]=module;
    new Function("require","module","exports",sources[key])(load,module,module.exports);
    return module.exports;
}
const check=(ok,m)=>{if(!ok)throw Error(m)};
const root=document.getElementById("root");
const frames=new Map();let seq=0;
window.requestAnimationFrame=fn=>{frames.set(++seq,fn);return seq;};
window.cancelAnimationFrame=id=>frames.delete(id);
const native=HTMLCanvasElement.prototype.getContext;
let requested;
const warnings=[];
const warn=console.warn;
console.warn=(...args)=>{warnings.push(args.map(x=>String(x)).join(" "));warn(...args);};
HTMLCanvasElement.prototype.getContext=function(type,opts){
    if(type==="webgl"&&opts){
        requested=opts;
        this.addEventListener("webglcontextcreationerror",event=>warnings.push(event.statusMessage));
        return native.call(this,type,{...opts,failIfMajorPerformanceCaveat:false});
    }
    return native.call(this,type,opts);
};
const controller=new AbortController(), disposers=[];
const tick=(now=100)=>{const pending=[...frames.values()];frames.clear();for(const fn of pending)fn(now);};
const pixel=(gl,x,y)=>{const b=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,b);return [...b];};
(async()=>{try{
    load("./renderer").renderDefaultUltra({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:true,signal:controller.signal,defer:fn=>disposers.push(fn)});
    tick();
    // A size-change invalidation may request one additional static frame.
    tick();
    const canvas=root.querySelector(".quest-ui-default-cover-glass");
    check(canvas,"optical surface unavailable: "+warnings.join("; "));
    check(root.dataset.questuiUltraRenderer==="webgl","successful first frame must publish WebGL status");
    check(getComputedStyle(root.querySelector(".quest-ui-default-cover-fallback")).display==="none","static fallback must not double the live glass");
    check(getComputedStyle(canvas).zIndex==="40","live glass must be above the content");
    check(canvas.getAttribute("aria-hidden")==="true"&&canvas.style.pointerEvents==="none","overlay must be decorative");
    check(requested.powerPreference==="high-performance","Ultra must request high performance");
    const gl=canvas.getContext("webgl");
    check(gl&&gl.getError()===gl.NO_ERROR,"shader must compile and render");
    const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const center=pixel(gl,Math.floor(w/2),Math.floor(h/2)),corner=pixel(gl,0,0);
    const edges=[pixel(gl,2,Math.floor(h/2)),pixel(gl,w-3,Math.floor(h/2)),pixel(gl,Math.floor(w/2),2),pixel(gl,Math.floor(w/2),h-3)];
    const brightestEdge=Math.max(...edges.map(p=>p[3]));
    const chipX=Math.floor(w*60/320),chipY=Math.floor(h*(1-47/240));
    const purple=pixel(gl,chipX,chipY);
    // A rear-face reflection must visibly extend beyond the chip itself.
    const ghostX=Math.floor(w*72/320),ghostY=Math.floor(h*(1-68/240));
    const purpleGhost=pixel(gl,ghostX,ghostY);
    function farPatch(context){
        const data=new Uint8Array(48*20*4);
        context.readPixels(48,100,48,20,context.RGBA,context.UNSIGNED_BYTE,data);
        return data;
    }
    const farPurple=farPatch(gl);
    check(brightestEdge>center[3]&&corner[3]<brightestEdge,"curved edge and corner mask");
    const luma=p=>p[0]+p[1]+p[2];
    // Sample the entire curved section, not just the nearly vertical outer
    // cut where the reflection faces away from the virtual overhead light.
    const profiles=[[],[],[],[]];
    for(let depth=2;depth<=13;depth++){
        const dx=Math.round(depth*w/320),dy=Math.round(depth*h/240);
        [pixel(gl,dx,Math.floor(h/2)),pixel(gl,w-1-dx,Math.floor(h/2)),pixel(gl,Math.floor(w/2),dy),pixel(gl,Math.floor(w/2),h-1-dy)].forEach((p,i)=>profiles[i].push(luma(p)));
    }
    check(profiles.some((profile,i)=>profile.some((value,j)=>profiles.some((other,k)=>k!==i&&Math.abs(value-other[j])>15))),"polished bevel must respond to different reflected directions");
    check(center[3]<=35,"flat glass must preserve underlying readability");
    let strongest=0;
    const face=new Uint8Array((w-48)*(h-48)*4);
    gl.readPixels(24,24,w-48,h-48,gl.RGBA,gl.UNSIGNED_BYTE,face);
    for(let i=3;i<face.length;i+=4)strongest=Math.max(strongest,face[i]);
    check(strongest>=8&&strongest<=35,"glass face must reflect without a broad opaque veil");
    check(frames.size===0,"Reduced Motion must settle without a continuous loop");
    root.querySelector(".quest-ui-summary-chip").style.color="rgb(0,255,0)";
    await Promise.resolve();check(frames.size===1,"state changes must invalidate static glass");tick();
    const green=pixel(gl,chipX,chipY);
    check(green[1]>purple[1]&&green[0]<purple[0],"chip light must react to the actual semantic color");
    const greenGhost=pixel(gl,ghostX,ghostY);
    const farGreen=farPatch(gl);
    const nearDelta=Math.abs(greenGhost[1]-purpleGhost[1])+Math.abs(greenGhost[2]-purpleGhost[2]);
    let farDelta=0;
    for(let i=0;i<farGreen.length;i+=4)farDelta=Math.max(farDelta,Math.abs(farGreen[i+1]-farPurple[i+1])+Math.abs(farGreen[i+2]-farPurple[i+2]));
    check(nearDelta>=2,"local rear reflection must retain semantic color outside the chip");
    check(farDelta<=nearDelta+2&&farDelta<=12,"semantic color must decay rather than spread across the dashboard");
    check(frames.size===0,"state invalidation must settle under Reduced Motion");
    const sampleCard=document.createElement("div");sampleCard.className="quest-ui-card quest-ui-card-available";sampleCard.style.setProperty("--quest-ui-accent","red");
    sampleCard.style.cssText+=";position:absolute;left:150px;top:150px;width:130px;height:70px;--quest-ui-accent:red";
    sampleCard.innerHTML='<span class="quest-ui-card-backdrop"><img></span><span class="quest-ui-card-status-dot" style="display:inline-block;width:8px;height:8px;background:red"></span><button class="quest-ui-card-action quest-ui-card-action-enroll" style="background:blue">Accept</button><div class="quest-ui-progress-ring quest-ui-progress-claimed" style="position:absolute;right:6px;bottom:4px;width:36px;height:36px;--brand-500:blue"><svg></svg></div>';
    root.append(sampleCard);
    const cardStyle=getComputedStyle(sampleCard),buttonStyle=getComputedStyle(sampleCard.querySelector("button"));
    const ring=sampleCard.querySelector(".quest-ui-progress-ring");
    check(getComputedStyle(ring,"::before").borderRadius==="50%"&&getComputedStyle(ring,"::before").backgroundImage!=="none","claimed halo must be round, not a clipped SVG shadow");
    check(getComputedStyle(ring.querySelector("svg")).overflow==="visible","progress SVG must not clip its halo");
    const geometryDisposers=[];
    const geometry=load("./emitters").createGlassEmitters(root,()=>{},fn=>geometryDisposers.push(fn),false);
    const bounds=root.getBoundingClientRect();
    check(geometry.paint(bounds),"initial height field");
    check(geometry.diffusion!==geometry.field&&geometry.diffusion.width===geometry.field.width,"independent direct and diffuse radiance textures");
    const dctx=geometry.depth.getContext("2d");
    const heightAt=(x,y)=>dctx.getImageData(Math.floor(x*geometry.depth.width/bounds.width),Math.floor(y*geometry.depth.height/bounds.height),1,1).data[0];
    check(heightAt(160,200)>heightAt(140,200),"card is raised above the bare substrate");
    const buttonRect=sampleCard.querySelector("button").getBoundingClientRect();
    check(heightAt(buttonRect.left+buttonRect.width/2-bounds.left,buttonRect.top+buttonRect.height/2-bounds.top)>heightAt(160,200),"button height exceeds the card height");
    check(geometry.takePulse(bounds)===null,"mounting a card does not trigger a pulse");
    sampleCard.classList.replace("quest-ui-card-available","quest-ui-card-in-progress");
    await Promise.resolve();
    const origin=geometry.takePulse(bounds);
    check(origin&&origin.every(value=>value>=0&&value<=1),"observed state transition triggers a bounded pulse");
    check(geometry.takePulse(bounds)===null,"pulse is consumed only once");
    for(const dispose of geometryDisposers.reverse())dispose();
    check(cardStyle.backgroundImage!=="none"&&buttonStyle.boxShadow!=="none","Ultra substrate and CTA must receive illumination");
    root.classList.remove("quest-ui-quality-ultra");
    check(getComputedStyle(sampleCard).backgroundImage==="none"&&getComputedStyle(sampleCard.querySelector("button")).boxShadow==="none","Max must not receive Ultra substrate effects");
    check(getComputedStyle(ring,"::before").backgroundImage==="none","Max must not receive the Ultra ring halo");
    root.classList.add("quest-ui-quality-ultra");sampleCard.remove();
    controller.abort();for(const dispose of disposers.reverse())dispose();
    check(!root.querySelector("canvas")&&frames.size===0&&!root.dataset.questuiUltraRenderer,"dispose must remove canvas, status and scheduled work");
    // Normal-motion Default has fixed studio sources and a fixed view.
    // Compare the entire optical output as both pointer and time change.
    const fixedAbort=new AbortController(),fixedDisposers=[];
    load("./renderer").renderDefaultUltra({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:false,signal:fixedAbort.signal,defer:fn=>fixedDisposers.push(fn)});
    tick(100);tick(116);
    check(frames.size===0,"Default fixed optical field must sleep even with normal motion");
    const fixedGl=root.querySelector("canvas.quest-ui-default-cover-glass").getContext("webgl");
    check(fixedGl.getUniformLocation(fixedGl.getParameter(fixedGl.CURRENT_PROGRAM),"u_pointer")===null,"Default retains a pointer uniform");
    function fixedImage(){const pixels=new Uint8Array(fixedGl.drawingBufferWidth*fixedGl.drawingBufferHeight*4);fixedGl.readPixels(0,0,fixedGl.drawingBufferWidth,fixedGl.drawingBufferHeight,fixedGl.RGBA,fixedGl.UNSIGNED_BYTE,pixels);return pixels;}
    const originalGlass=fixedImage();
    const fixedBounds=root.getBoundingClientRect();
    for(let i=0;i<12;i++){
        root.dispatchEvent(new PointerEvent("pointermove",{clientX:fixedBounds.left+(i%2?300:10),clientY:fixedBounds.top+(i%3?220:10),isPrimary:true}));
        tick(216+i*100);
        check(frames.size===0,"cursor motion woke fixed Default glass");
        check(fixedImage().every((v,j)=>v===originalGlass[j]),"Default optical reflection moved with cursor or clock");
    }
    fixedAbort.abort();for(const dispose of fixedDisposers.reverse())dispose();
    check(!root.querySelector("canvas")&&frames.size===0,"fixed Default teardown failed");
    HTMLCanvasElement.prototype.getContext=function(type,opts){return type==="webgl"?null:native.call(this,type,opts);};
    const failed=new AbortController(), failureDisposers=[];
    load("./renderer").renderDefaultUltra({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:true,signal:failed.signal,defer:fn=>failureDisposers.push(fn)});
    const fallback=root.querySelector(".quest-ui-default-cover-fallback"), fallbackStyle=getComputedStyle(fallback);
    check(root.dataset.questuiUltraRenderer==="fallback"&&!root.querySelector("canvas"),"unavailable WebGL must report fallback");
    check(fallbackStyle.display!=="none"&&fallbackStyle.pointerEvents==="none"&&fallbackStyle.boxShadow!=="none"&&fallbackStyle.backgroundImage!=="none","fallback retains visible noninteractive glass");
    failed.abort();for(const dispose of failureDisposers.reverse())dispose();
    check(!root.dataset.questuiUltraRenderer&&frames.size===0,"fallback cleanup");
    const portal=document.createElement("div");
    portal.className="quest-ui-theme-default quest-ui-quality-ultra quest-ui-ultra-secondary quest-ui-update-panel quest-ui-update-panel-v16 quest-ui-reduced-motion";
    const legacy=document.createElement("style");
    legacy.textContent=".quest-ui-update-panel.quest-ui-update-panel-v16{background:#19191f!important;border:1px solid #333!important;box-shadow:0 18px 48px #000!important}";
    document.head.append(legacy);
    portal.innerHTML='<div class="quest-ui-update-product-entry is-available"><span class="quest-ui-update-row-version">Version</span></div>';
    document.body.append(portal);
    check(getComputedStyle(portal).backgroundImage!=="none"&&getComputedStyle(portal).boxShadow.includes("inset"),"Ultra portal overrides existing important material shorthands");
    check(getComputedStyle(portal).animationName==="none","Reduced Motion prevents portal animation");
    check(getComputedStyle(portal.querySelector(".quest-ui-update-row-version")).boxShadow!=="none","portal version chips emit light");
    portal.classList.remove("quest-ui-ultra-secondary");
    check(getComputedStyle(portal).backgroundImage==="none","non-dashboard portal must not receive Ultra material");
    portal.classList.add("quest-ui-ultra-secondary");
    portal.classList.replace("quest-ui-quality-ultra","quest-ui-quality-max");
    check(getComputedStyle(portal).backgroundImage==="none","Max portal unaffected");
    portal.classList.replace("quest-ui-quality-max","quest-ui-quality-ultra");
    portal.classList.replace("quest-ui-theme-default","quest-ui-theme-sakura");
    check(getComputedStyle(portal).backgroundImage==="none","other theme portal unaffected");
    portal.remove();legacy.remove();
    HTMLCanvasElement.prototype.getContext=function(type,opts){
        return (type==="webgl"||type==="webgl2")&&opts ? native.call(this,type,{...opts,failIfMajorPerformanceCaveat:false}) : native.call(this,type,opts);
    };
    root.className="quest-ui-theme-liquid-glass quest-ui-dashboard-shell quest-ui-quality-ultra";
    const chip=root.querySelector(".quest-ui-summary-chip");
    chip.style.borderRadius="12px";
    const runtimeLabel=document.createElement("span");runtimeLabel.className="quest-ui-orion-runtime-chip";runtimeLabel.textContent="Running";runtimeLabel.style.cssText="position:absolute;left:140px;top:35px;width:65px;height:25px";root.append(runtimeLabel);
    const liquidAbort=new AbortController(), liquidDisposers=[];
    load("./liquidRenderer").renderLiquidUltra({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:true,signal:liquidAbort.signal,defer:fn=>liquidDisposers.push(fn)});
    tick();tick();
    const liquid=root.querySelector(".quest-ui-liquid-ultra-lens");
    check(liquid&&root.dataset.questuiLiquidRenderer==="webgl2","Liquid Ultra real shader unavailable");
    const liquidGl=liquid.getContext("webgl2");
    check(liquidGl.getError()===liquidGl.NO_ERROR,"Liquid Ultra draw failed");
    check(liquid.style.pointerEvents==="none"&&liquid.getAttribute("aria-hidden")==="true","Liquid lens intercepted content");
    const mid=pixel(liquidGl,Math.floor(liquidGl.drawingBufferWidth/2),Math.floor(liquidGl.drawingBufferHeight/2));
    const lightBefore=pixel(liquidGl,chipX,chipY);
    chip.style.color="rgb(255,0,0)";await Promise.resolve();tick();tick();
    const lightAfter=pixel(liquidGl,chipX,chipY);
    check(lightAfter[3]<=22,"flat optical core must remain transparent over text");
    check(lightAfter[0]>lightBefore[0]&&lightAfter[1]<lightBefore[1],"semantic HDR light did not follow the actual chip color");
    check(mid[3]===0,"Liquid Glass must not paint a Default-style cover pane");
    check(pixel(liquidGl,Math.floor(liquidGl.drawingBufferWidth*170/320),chipY)[3]===0,"plain Orion runtime metadata acquired a lens");
    check(root.dataset.questuiLiquidStatus==="static-reduced-motion","static renderer status missing");
    root.dataset.questuiLiquidDiagnostics="true";await Promise.resolve();tick();tick();
    check(JSON.parse(root.dataset.questuiLiquidStats).samples>=1,"static diagnostics must return a sample without continuous animation");
    root.dataset.questuiLiquidDiagnostics="false";await Promise.resolve();tick();tick();
    runtimeLabel.remove();
    const nestedCard=document.createElement("div");nestedCard.className="quest-ui-card";nestedCard.style.cssText="position:absolute;left:110px;top:100px;width:160px;height:60px;border-radius:12px";
    const nestedAction=document.createElement("button");nestedAction.className="quest-ui-card-action";nestedAction.style.cssText="position:absolute;left:40px;top:15px;width:60px;height:30px;border-radius:8px";nestedCard.append(nestedAction);root.append(nestedCard);
    const solidText=document.createElement("span");solidText.textContent="Solid text";solidText.style.cssText="position:absolute;left:5px;top:2px;font:12px sans-serif";nestedCard.append(solidText);
    const geometryField=load("./lensField").createLensField(root,()=>{},fn=>liquidDisposers.push(fn));geometryField.paint(root.getBoundingClientRect());
    const geometryPixels=geometryField.canvas.getContext("2d").getImageData(0,0,320,240).data;
    const normalPixels=geometryField.normalCanvas.getContext("2d").getImageData(0,0,320,240).data;
    check(normalPixels[(125*320+175)*4]===128&&normalPixels[(125*320+175)*4+1]===128,"solid interior embossed an optical normal");
    const materialId=(x,y)=>geometryPixels[(y*320+x)*4+1];
    const occupancy=(x,y)=>geometryPixels[(y*320+x)*4+2];
    check(materialId(120,125)>0&&materialId(175,125)===materialId(120,125),"nested action changed parent identity");
    check(occupancy(175,125)===128&&occupancy(120,125)===255,"nested action must be a solid wall, not another lens");
    const textRect=solidText.getBoundingClientRect(),rootRect=root.getBoundingClientRect();
    check(occupancy(Math.floor(textRect.left-rootRect.left+textRect.width/2),Math.floor(textRect.top-rootRect.top+textRect.height/2))===64,"text must be a protected solid");
    await Promise.resolve();tick();tick();
    const tx=Math.floor(textRect.left-rootRect.left+textRect.width/2),ty=Math.floor(240-(textRect.top-rootRect.top+textRect.height/2));
    const textOptics=pixel(liquidGl,tx,ty);
    solidText.style.visibility="hidden";await Promise.resolve();tick();tick();
    const plainOptics=pixel(liquidGl,tx,ty);
    check(textOptics.every((v,i)=>Math.abs(v-plainOptics[i])<=1),"protected text created a visible optical rectangle");
    nestedCard.remove();await Promise.resolve();tick();tick();
    check(root.dataset.questuiLiquidRefraction==="off"&&!root.querySelector(".quest-ui-liquid-ultra-backdrop-preview"),"compositor experiment must be off by default");
    root.dataset.questuiLiquidRefractionPreview="true";await Promise.resolve();tick();tick();
    const canPreview=CSS.supports("backdrop-filter",'url("#questui-liquid-probe")')&&CSS.supports("mask-image","linear-gradient(black,transparent)");
    if(canPreview){
        const edgePreview=root.querySelector("div.quest-ui-liquid-ultra-backdrop-preview");
        check(root.dataset.questuiLiquidRefraction==="preview"&&edgePreview&&edgePreview.style.maskImage.includes("data:image/png"),"edge preview must own a generated mask");
        check(getComputedStyle(edgePreview).pointerEvents==="none"&&edgePreview.getAttribute("aria-hidden")==="true","preview must not intercept input");
    }else check(root.dataset.questuiLiquidRefraction==="unsupported","unsupported backdrop must fail closed");
    root.dataset.questuiLiquidRefractionPreview="false";await Promise.resolve();tick();tick();
    check(root.dataset.questuiLiquidRefraction==="off"&&!root.querySelector(".quest-ui-liquid-ultra-backdrop-preview"),"preview disable cleanup failed");
    check(frames.size===0,"Liquid reduced motion did not settle");
    liquidAbort.abort();for(const dispose of liquidDisposers.reverse())dispose();
    check(!root.querySelector("canvas")&&!root.dataset.questuiLiquidRenderer&&frames.size===0,"Liquid lens cleanup failed");
    const activeAbort=new AbortController(), activeDisposers=[];
    load("./liquidRenderer").renderLiquidUltra({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:false,signal:activeAbort.signal,defer:fn=>activeDisposers.push(fn)});
    tick(100);tick(116);
    const active=root.querySelector(".quest-ui-liquid-ultra-lens");
    check(active&&root.dataset.questuiLiquidRenderer==="webgl2","active fluid renderer missing");
    const activeGl=active.getContext("webgl2");
    // Test a patch of the lens, not one saturated/solid center pixel.
    function readMotionPatch(){
        const data=new Uint8Array(71*22*4);
        activeGl.readPixels(25,182,71,22,activeGl.RGBA,activeGl.UNSIGNED_BYTE,data);
        return data;
    }
    const before=readMotionPatch();
    const liquidBounds=root.getBoundingClientRect();
    root.dispatchEvent(new PointerEvent("pointermove",{isPrimary:true,clientX:liquidBounds.left+34,clientY:liquidBounds.top+47}));
    root.dispatchEvent(new PointerEvent("pointermove",{isPrimary:true,clientX:liquidBounds.left+85,clientY:liquidBounds.top+47}));
    // Burst of curved primary pointer events before the next physics tick.
    for(let i=0;i<64;i++){
        const angle=i*Math.PI*2/64;
        root.dispatchEvent(new PointerEvent("pointermove",{isPrimary:true,clientX:liquidBounds.left+60+20*Math.cos(angle),clientY:liquidBounds.top+47+8*Math.sin(angle)}));
    }
    tick(133);
    let difference=0;
    for(let i=0;i<6;i++){
        tick(150+i*17);
        const after=readMotionPatch();
        difference=Math.max(difference,after.reduce((sum,v,j)=>sum+Math.abs(v-before[j]),0));
    }
    check(difference>8,"pointer disturbance must change optical output across a material patch");
    check(activeGl.getError()===activeGl.NO_ERROR,"fluid ping-pong pass generated GL errors");
    // Test actual persistent state, not just an animated optical highlight.
    const grid=load("./physics").fluidGrid(liquidBounds.width,liquidBounds.height);
    const readback=activeGl.createFramebuffer();
    activeGl.activeTexture(activeGl.TEXTURE1);
    const stateTexture=activeGl.getParameter(activeGl.TEXTURE_BINDING_2D);
    activeGl.bindFramebuffer(activeGl.FRAMEBUFFER,readback);
    activeGl.framebufferTexture2D(activeGl.FRAMEBUFFER,activeGl.COLOR_ATTACHMENT0,activeGl.TEXTURE_2D,stateTexture,0);
    const data=new Float32Array(grid[0]*grid[1]*4);
    activeGl.readPixels(0,0,grid[0],grid[1],activeGl.RGBA,activeGl.FLOAT,data);
    check(activeGl.getError()===activeGl.NO_ERROR,"float state readback failed");
    let energy=0;
    for(let i=0;i<data.length;i+=4){check(Number.isFinite(data[i])&&Number.isFinite(data[i+2]),"nonfinite fluid state");energy+=Math.abs(data[i+2]);}
    check(energy>.01,"pointer must inject persistent surface energy");
    const empty=(Math.floor(grid[1]/2)*grid[0]+Math.floor(grid[0]/2))*4;
    check(data.slice(empty,empty+4).every(v=>v===0),"fluid must remain inside material mask");
    activeGl.bindFramebuffer(activeGl.FRAMEBUFFER,null);activeGl.deleteFramebuffer(readback);activeGl.activeTexture(activeGl.TEXTURE0);
    // Unrelated shape churn must not erase energy in a stable lens.
    const island=document.createElement("button");
    island.className="quest-ui-dashboard-notification-island";
    island.style.cssText="position:absolute;left:200px;top:30px;width:44px;height:44px;border-radius:22px";
    root.append(island);await Promise.resolve();tick(270);
    island.style.width="80px";await Promise.resolve();tick(287);
    const migrationFbo=activeGl.createFramebuffer();
    activeGl.activeTexture(activeGl.TEXTURE1);
    activeGl.bindFramebuffer(activeGl.FRAMEBUFFER,migrationFbo);
    activeGl.framebufferTexture2D(activeGl.FRAMEBUFFER,activeGl.COLOR_ATTACHMENT0,activeGl.TEXTURE_2D,activeGl.getParameter(activeGl.TEXTURE_BINDING_2D),0);
    const migrated=new Float32Array(data.length);
    activeGl.readPixels(0,0,grid[0],grid[1],activeGl.RGBA,activeGl.FLOAT,migrated);
    let preserved=0;
    for(let y=Math.floor(grid[1]*.73);y<Math.floor(grid[1]*.86);y++)for(let x=Math.floor(grid[0]*.07);x<Math.floor(grid[0]*.30);x++)preserved+=Math.abs(migrated[(y*grid[0]+x)*4+2]);
    check(preserved>.001,"island geometry churn erased an unrelated lens");
    check(activeGl.getError()===activeGl.NO_ERROR,"mask migration GL failure");
    activeGl.bindFramebuffer(activeGl.FRAMEBUFFER,null);activeGl.deleteFramebuffer(migrationFbo);activeGl.activeTexture(activeGl.TEXTURE0);
    island.remove();
    const outside=pixel(activeGl,Math.floor(activeGl.drawingBufferWidth/2),Math.floor(activeGl.drawingBufferHeight/2));
    check(outside[3]===0,"fluid escaped the lens region");
    // Verify the actual HDR texture before tone mapping, including values
    // exceeding 1.0 when multiple sources overlap.
    const hdrFbo=activeGl.createFramebuffer();
    activeGl.activeTexture(activeGl.TEXTURE5);
    activeGl.bindFramebuffer(activeGl.FRAMEBUFFER,hdrFbo);
    activeGl.framebufferTexture2D(activeGl.FRAMEBUFFER,activeGl.COLOR_ATTACHMENT0,activeGl.TEXTURE_2D,activeGl.getParameter(activeGl.TEXTURE_BINDING_2D),0);
    const hdrPixel=new Float32Array(4);
    activeGl.readPixels(60,193,1,1,activeGl.RGBA,activeGl.FLOAT,hdrPixel);
    check(hdrPixel[0]>1&&hdrPixel[0]>hdrPixel[1],"radiance must retain linear HDR energy above 1");
    check(activeGl.getError()===activeGl.NO_ERROR,"HDR readback failed");
    activeGl.bindFramebuffer(activeGl.FRAMEBUFFER,null);activeGl.deleteFramebuffer(hdrFbo);activeGl.activeTexture(activeGl.TEXTURE0);
    // Explicit superposition: overlapping sources must retain twice the
    // single-source linear energy, rather than clip at 1.
    const hdrModule=load("./hdrLighting"),hdrDisposers=[];
    const coverProgram=activeGl.getParameter(activeGl.CURRENT_PROGRAM);
    const splats=hdrModule.createHdrSplatField(activeGl,coverProgram,fn=>hdrDisposers.push(fn));
    const emitter={bounds:[16,16,5,5],clip:[0,0,32,32],energy:[1,.25,0]};
    const probe=activeGl.createFramebuffer();
    function readSplat(sources){
        splats.paint(sources,32,32,32,32,activeGl.drawingBufferWidth,activeGl.drawingBufferHeight);
        splats.bind();activeGl.activeTexture(activeGl.TEXTURE5);
        activeGl.bindFramebuffer(activeGl.FRAMEBUFFER,probe);
        activeGl.framebufferTexture2D(activeGl.FRAMEBUFFER,activeGl.COLOR_ATTACHMENT0,activeGl.TEXTURE_2D,activeGl.getParameter(activeGl.TEXTURE_BINDING_2D),0);
        const value=new Float32Array(4);activeGl.readPixels(16,16,1,1,activeGl.RGBA,activeGl.FLOAT,value);
        activeGl.bindFramebuffer(activeGl.FRAMEBUFFER,null);activeGl.activeTexture(activeGl.TEXTURE0);return value;
    }
    const singleLight=readSplat([emitter]),doubleLight=readSplat([emitter,emitter]),zeroLight=readSplat([]);
    check(singleLight[0]>1&&Math.abs(doubleLight[0]/singleLight[0]-2)<.01,"HDR accumulation must preserve linear superposition above 1");
    check(Math.abs(doubleLight[1]/doubleLight[0]-.25)<.01&&zeroLight.every(v=>v===0),"HDR channel ratio or clear failed");
    check(activeGl.getError()===activeGl.NO_ERROR,"HDR splat fixture GL failure");
    activeGl.deleteFramebuffer(probe);for(const dispose of hdrDisposers.reverse())dispose();
    // Isolated manufactured face-flux field: verify pressure projection numerically.
    // Both material regions have their own closed faces. A single flux impulse
    // creates equal and opposite divergence in region 1, none in region 2.
    const projModule=load("./projection"), projDisposers=[];
    const gl2=activeGl, pw=32, ph=16;
    const allocate=(format,channels)=>{
        const target=projModule.floatTarget(gl2,fn=>projDisposers.push(fn));
        projModule.allocateTarget(gl2,target,pw,ph,format,channels);
        return target;
    };
    const geom=gl2.createTexture();projDisposers.push(()=>gl2.deleteTexture(geom));
    gl2.activeTexture(gl2.TEXTURE0);gl2.bindTexture(gl2.TEXTURE_2D,geom);
    gl2.texParameteri(gl2.TEXTURE_2D,gl2.TEXTURE_MIN_FILTER,gl2.NEAREST);
    gl2.texParameteri(gl2.TEXTURE_2D,gl2.TEXTURE_MAG_FILTER,gl2.NEAREST);
    gl2.texParameteri(gl2.TEXTURE_2D,gl2.TEXTURE_WRAP_S,gl2.CLAMP_TO_EDGE);
    gl2.texParameteri(gl2.TEXTURE_2D,gl2.TEXTURE_WRAP_T,gl2.CLAMP_TO_EDGE);
    const mask=new Uint8Array(pw*ph*4);
    for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){
        const offset=(y*pw+x)*4;
        mask[offset]=220;mask[offset+1]=x<16?1:2;mask[offset+2]=x>=9&&x<=11&&y>=5&&y<=10?128:255;mask[offset+3]=255;
    }
    gl2.pixelStorei(gl2.UNPACK_FLIP_Y_WEBGL,false);
    gl2.texImage2D(gl2.TEXTURE_2D,0,gl2.RGBA8,pw,ph,0,gl2.RGBA,gl2.UNSIGNED_BYTE,mask);
    gl2.activeTexture(gl2.TEXTURE1);
    const inputTarget=allocate(gl2.RGBA16F,gl2.RGBA), outputTarget=allocate(gl2.RGBA16F,gl2.RGBA);
    const flux=new Float32Array(pw*ph*4);flux[(8*pw+7)*4]=.75;
    gl2.bindTexture(gl2.TEXTURE_2D,inputTarget.texture);
    gl2.texSubImage2D(gl2.TEXTURE_2D,0,0,0,pw,ph,gl2.RGBA,gl2.FLOAT,flux);
    const projection=projModule.createPressureProjection(gl2,fn=>projDisposers.push(fn));
    projection.reset(pw,ph);projection.project(inputTarget.texture,outputTarget.framebuffer);
    gl2.bindFramebuffer(gl2.FRAMEBUFFER,outputTarget.framebuffer);
    const projected=new Float32Array(flux.length);gl2.readPixels(0,0,pw,ph,gl2.RGBA,gl2.FLOAT,projected);
    check(gl2.getError()===gl2.NO_ERROR,"pressure fixture GL failure");
    function divergenceEnergy(values){
        let sum=0;
        for(let y=0;y<ph;y++)for(let x=0;x<16;x++){
            const i=(y*pw+x)*4;
            if(mask[i+2]!==255)continue;
            const open=(j)=>mask[j+2]===255&&mask[j+1]===1;
            const d=(x<15&&open(i+4)?values[i]:0)-(x>0&&open(i-4)?values[i-4]:0)+(y<ph-1&&open(i+pw*4)?values[i+1]:0)-(y>0&&open(i-pw*4)?values[i-pw*4+1]:0);
            sum+=d*d;
        }
        return sum;
    }
    check(divergenceEnergy(projected)<divergenceEnergy(flux)*.20,"pressure projection must reduce divergence energy by at least 80%");
    for(let y=0;y<ph;y++){
        check(projected[(y*pw+15)*4]===0,"closed lens face leaked flux");
        for(let x=16;x<pw;x++)check(projected.slice((y*pw+x)*4,(y*pw+x)*4+4).every(v=>v===0),"adjacent lens acquired pressure or motion");
    }
    gl2.bindFramebuffer(gl2.FRAMEBUFFER,null);
    // Sustained adversarial motion on a small two-material grid.
    const stressDisposers=[],stress=load("./physics").createFluidSurface(gl2,coverProgram,fn=>stressDisposers.push(fn));
    gl2.activeTexture(gl2.TEXTURE0);gl2.bindTexture(gl2.TEXTURE_2D,geom);
    stress.reset(pw,ph);
    const stressFbo=gl2.createFramebuffer();
    function readStress(){
        stress.restore(gl2.drawingBufferWidth,gl2.drawingBufferHeight);
        gl2.activeTexture(gl2.TEXTURE1);gl2.bindFramebuffer(gl2.FRAMEBUFFER,stressFbo);
        gl2.framebufferTexture2D(gl2.FRAMEBUFFER,gl2.COLOR_ATTACHMENT0,gl2.TEXTURE_2D,gl2.getParameter(gl2.TEXTURE_BINDING_2D),0);
        const values=new Float32Array(flux.length);gl2.readPixels(0,0,pw,ph,gl2.RGBA,gl2.FLOAT,values);
        gl2.bindFramebuffer(gl2.FRAMEBUFFER,null);gl2.activeTexture(gl2.TEXTURE0);
        return values;
    }
    for(let i=0;i<48;i++){
        const angle=i*.7,from=[.25+.10*Math.cos(angle),.5+.18*Math.sin(angle)],to=[.25+.10*Math.cos(angle+.7),.5+.18*Math.sin(angle+.7)];
        stress.step([{from,to,force:[Math.cos(angle),Math.sin(angle)],strength:1}]);
    }
    const stressed=readStress();
    let stressedHeight=0;
    for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){
        const offset=(y*pw+x)*4,cell=stressed.slice(offset,offset+4);
        check(cell.every(Number.isFinite),"stress produced nonfinite fluid");
        check(Math.abs(cell[2])<=1.001&&Math.abs(cell[3])<=.351,"stress escaped height bounds");
        if(x>=16||mask[offset+2]!==255)check(cell.every(v=>v===0),"stress leaked into adjacent lens or solid");
        else {
            if(x<15&&mask[offset+6]!==255)check(cell[0]===0,"solid right wall leaked flux");
            if(y<ph-1&&mask[offset+pw*4+2]!==255)check(cell[1]===0,"solid top wall leaked flux");
            stressedHeight+=Math.abs(cell[2]);
        }
    }
    check(stressedHeight>.01,"stress failed to create waves");
    for(let i=0;i<32;i++)stress.step([]);
    const settled=readStress();
    check(settled.every(Number.isFinite)&&gl2.getError()===gl2.NO_ERROR,"solver became invalid after release");
    gl2.deleteFramebuffer(stressFbo);for(const dispose of stressDisposers.reverse())dispose();
    for(const dispose of projDisposers.reverse())dispose();
    active.dispatchEvent(new Event("webglcontextlost",{cancelable:true}));
    check(root.dataset.questuiLiquidRenderer==="css"&&!root.querySelector("canvas")&&frames.size===0,"context loss did not fall back and cancel work");
    check(root.dataset.questuiLiquidStatus==="fallback"&&root.dataset.questuiLiquidError.includes("context lost"),"fallback cause not exposed");
    activeAbort.abort();for(const dispose of activeDisposers.reverse())dispose();
    check(!root.querySelector("canvas")&&frames.size===0&&!root.dataset.questuiLiquidRenderer,"active fluid cleanup failed");
    // Real detached portal ownership: at most one additional GPU layer.
    const portalAbort=new AbortController(),portalDisposers=[];
    load("./liquidRenderer").renderLiquidUltra({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:true,signal:portalAbort.signal,defer:fn=>portalDisposers.push(fn)});
    tick();tick();
    const makePortal=(type,left)=>{
        const el=document.createElement("div");
        el.className="quest-ui-theme-liquid-glass quest-ui-quality-ultra quest-ui-ultra-secondary "+type;
        el.style.cssText="position:absolute;top:20px;left:"+left+"px;width:160px;height:120px;border-radius:12px";
        const control=document.createElement("button");control.textContent="Filter";control.style.cssText="position:absolute;left:30px;top:30px;width:60px;height:30px;border-radius:8px";el.append(control);
        document.body.append(el);return el;
    };
    const foreign=makePortal("quest-ui-filter-list",350);
    foreign.classList.remove("quest-ui-theme-liquid-glass");foreign.classList.add("quest-ui-theme-default");
    await Promise.resolve();tick();tick();tick();
    check(!foreign.querySelector("canvas")&&!foreign.dataset.questuiLiquidRenderer,"foreign Ultra portal incorrectly acquired Liquid renderer");foreign.remove();
    const portalA=makePortal("quest-ui-filter-list",350);
    await Promise.resolve();tick();tick();tick();
    check(portalA.dataset.questuiLiquidRenderer==="webgl2","detached filter must use real optical renderer");
    const portalCanvas=portalA.querySelector("canvas");
    check(portalCanvas&&portalCanvas.style.pointerEvents==="none","portal overlay intercepted controls");
    const portalGl=portalCanvas.getContext("webgl2");
    check(pixel(portalGl,60,75)[3]<=6,"portal solid button must remain optically clear");
    const portalB=makePortal("quest-ui-dashboard-choice-list",530);
    await Promise.resolve();tick();tick();tick();
    check(!portalA.querySelector("canvas")&&portalB.dataset.questuiLiquidRenderer==="webgl2","portal switch exceeded one active portal renderer");
    const oldWarn=console.warn,detachWarnings=[];console.warn=(...args)=>{detachWarnings.push(args.map(String).join(" "));oldWarn(...args);};
    portalB.remove();tick();await Promise.resolve();tick();tick();tick();
    console.warn=oldWarn;
    check(!detachWarnings.some(s=>s.includes("Shader host detached")),"normal portal removal emitted a renderer failure");
    check(portalA.dataset.questuiLiquidRenderer==="webgl2","parent portal did not reacquire renderer");
    portalAbort.abort();for(const dispose of portalDisposers.reverse())dispose();
    check(!portalA.querySelector("canvas")&&!root.querySelector("canvas")&&frames.size===0,"portal or dashboard renderer leaked");
    portalA.remove();
    const realMedia=window.matchMedia.bind(window);
    let mediaReduced=false;
    const media=new EventTarget();
    Object.defineProperty(media,"matches",{get:()=>mediaReduced});
    window.matchMedia=query=>query==="(prefers-reduced-transparency: reduce)"?media:realMedia(query);
    const suspendAbort=new AbortController(),suspendDisposers=[];
    load("./liquidRenderer").renderLiquidUltra({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:false,signal:suspendAbort.signal,defer:fn=>suspendDisposers.push(fn)});
    tick(400);
    check(root.dataset.questuiLiquidRenderer==="webgl2"&&frames.size>0,"fresh renderer failed to start");
    mediaReduced=true;media.dispatchEvent(new Event("change"));
    check(root.dataset.questuiLiquidRenderer==="css"&&frames.size===0,"reduced transparency must suspend GPU scheduling");
    mediaReduced=false;media.dispatchEvent(new Event("change"));tick(500);
    check(root.dataset.questuiLiquidRenderer==="webgl2"&&frames.size>0,"renderer did not resume after transparency toggle");
    suspendAbort.abort();for(const dispose of suspendDisposers.reverse())dispose();
    window.matchMedia=realMedia;
    check(!root.querySelector("canvas")&&frames.size===0,"resume teardown leaked work");
    {
        // Terminal uses actual semantic emitter colors with an independent
        // residual field; native text and hit-testing remain authoritative.
        const terminalRoot=document.createElement("div");
        terminalRoot.className="quest-ui-theme-terminal quest-ui-dashboard-shell quest-ui-quality-ultra";
        terminalRoot.style.cssText="position:relative;width:320px;height:240px;border-radius:12px";
        const dot=document.createElement("span");
        dot.className="quest-ui-card-status-dot";
        dot.style.cssText="position:absolute;left:70px;top:90px;width:32px;height:24px;background:rgb(255,0,0)";
        terminalRoot.append(dot);document.body.append(terminalRoot);
        const terminalAbort=new AbortController(),terminalDisposers=[];
        const terminalContext={root:terminalRoot,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:false,signal:terminalAbort.signal,defer:fn=>terminalDisposers.push(fn)};
        const originalRandom=Math.random;
        const rolls=[0,.60,0,.4,.5,.5,.5,.5,.5,.5,.5];
        // The lottery captures the RNG during setup. Restore the global
        // immediately; only this fixture uses the deterministic sequence.
        Math.random=()=>rolls.shift()??.5;
        try { load("./terminalRenderer").renderTerminalUltra(terminalContext); }
        finally { Math.random=originalRandom; }
        tick(600);tick(616);
        const crt=terminalRoot.querySelector(".quest-ui-terminal-crt");
        check(crt&&terminalRoot.dataset.questuiTerminalRenderer==="webgl2","Terminal CRT shader failed: "+warnings.join("; "));
        check(crt.style.pointerEvents==="none"&&crt.getAttribute("aria-hidden")==="true"&&getComputedStyle(crt).zIndex==="40","CRT overlay must be decorative");
        const crtGl=crt.getContext("webgl2");
        const sx=Math.floor(crtGl.drawingBufferWidth*86/320),sy=Math.floor(crtGl.drawingBufferHeight*(1-102/240));
        const red=pixel(crtGl,sx,sy);
        check(red[0]>red[2]+8,"red semantic emission missing");
        const closeGlow=pixel(crtGl,Math.floor(crtGl.drawingBufferWidth*106/320),sy);
        const farGlow=pixel(crtGl,Math.floor(crtGl.drawingBufferWidth*144/320),sy);
        check(closeGlow[0]>closeGlow[2]+3&&closeGlow[0]>farGlow[0]+3,"continuous CRT diffusion missing outside the emitter");
        dot.remove();await Promise.resolve();tick(650);tick(667);
        const trail=pixel(crtGl,sx,sy);
        check(trail[0]>trail[2]+5,"outgoing phosphor must leave visible residual");
        for(let i=0;i<16;i++)tick(700+i*50);
        const faded=pixel(crtGl,sx,sy);
        check(trail[0]>faded[0]+5,"phosphor residual did not decay");
        const program=crtGl.getParameter(crtGl.CURRENT_PROGRAM);
        const glitchLoc=crtGl.getUniformLocation(program,"u_glitch"),hoverLoc=crtGl.getUniformLocation(program,"u_hover");
        check(glitchLoc&&hoverLoc,"interference uniforms missing");
        const hoverTarget=document.createElement("button");
        hoverTarget.style.cssText="position:absolute;left:180px;top:100px;width:36px;height:24px";
        terminalRoot.append(hoverTarget);
        const bounds=hoverTarget.getBoundingClientRect();
        hoverTarget.dispatchEvent(new PointerEvent("pointerover",{bubbles:true,pointerType:"mouse",clientX:bounds.x+18,clientY:bounds.y+12}));
        hoverTarget.dispatchEvent(new PointerEvent("pointermove",{bubbles:true,pointerType:"mouse",clientX:bounds.x+18,clientY:bounds.y+12}));
        await Promise.resolve();tick(1500);tick(1550);
        check(crtGl.getUniform(program,hoverLoc)>.4,"hover did not excite phosphor");
        terminalRoot.dispatchEvent(new PointerEvent("pointerleave",{pointerType:"mouse"}));
        tick(1650);tick(1750);tick(1850);
        check(crtGl.getUniform(program,hoverLoc)<.2,"hover did not decay");
        let seenGlitch=false,seenFinished=false;
        for(let i=0;i<34;i++){
            tick(1950+i*100);
            const g=crtGl.getUniform(program,glitchLoc);
            if(g[0]===1&&g[3]>.2)seenGlitch=true;
            if(seenGlitch&&g[0]===0)seenFinished=true;
        }
        check(seenGlitch&&seenFinished,"deterministic static burst did not appear and expire");
        hoverTarget.remove();
        // Compare actual shader pixels at a fixed clock and source field.
        // Event differences must be confined to their declared rectangle.
        const w=crtGl.drawingBufferWidth,h=crtGl.drawingBufferHeight;
        const U=(name)=>crtGl.getUniformLocation(program,name);
        crtGl.uniform1f(U("u_hover"),0);
        crtGl.uniform1f(U("u_glitchPhase"),.35);
        crtGl.uniform4f(U("u_glitchShape"),65,16,412,1);
        function captureEvent(kind,gain) {
            crtGl.uniform4f(glitchLoc,kind,.5,.5,gain);
            crtGl.drawArrays(crtGl.TRIANGLES,0,6);
            const data=new Uint8Array(w*h*4);
            crtGl.readPixels(0,0,w,h,crtGl.RGBA,crtGl.UNSIGNED_BYTE,data);
            return data;
        }
        const quiet=captureEvent(0,0);
        for(let kind=1;kind<=5;kind++){
            const data=captureEvent(kind,1);
            let changes=0;
            for(let y=0;y<h;y++)for(let x=0;x<w;x++){
                const i=(y*w+x)*4;
                const diff=Math.max(...[0,1,2,3].map(c=>Math.abs(data[i+c]-quiet[i+c])));
                if(diff>5){
                    changes++;
                    check(Math.abs((x+.5)*320/w-160)<=66&&Math.abs((y+.5)*240/h-120)<=17,"glitch escaped declared region");
                }
                check(Math.max(data[i],data[i+1],data[i+2])<=data[i+3]+1,"invalid premultiplied CRT output");
            }
            check(changes>10,"effect "+kind+" has no visible raster response");
        }
        crtGl.uniform1f(U("u_motion"),0);
        const still=captureEvent(0,0);
        crtGl.uniform1f(U("u_time"),100);
        crtGl.uniform1f(U("u_hover"),1);
        const motionOff=captureEvent(5,1);
        check(still.every((v,i)=>v===motionOff[i]),"system reduced motion changed CRT interference pixels");
        check(crtGl.getError()===crtGl.NO_ERROR,"Terminal GL error");
        crt.dispatchEvent(new Event("webglcontextlost",{cancelable:true}));
        check(!terminalRoot.querySelector("canvas")&&frames.size===0&&terminalRoot.dataset.questuiTerminalRenderer==="css","Terminal context loss must remove overlay and stop work");
        terminalAbort.abort();for(const dispose of terminalDisposers.reverse())dispose();
        check(!terminalRoot.dataset.questuiTerminalRenderer,"Terminal dataset leak");
        terminalRoot.append(dot);
        dot.style.backgroundColor="rgb(0,255,0)";
        const staticAbort=new AbortController(),staticDisposers=[];
        load("./terminalRenderer").renderTerminalUltra({...terminalContext,reducedMotion:true,signal:staticAbort.signal,defer:fn=>staticDisposers.push(fn)});
        tick(1600);tick(1616);
        const staticCrt=terminalRoot.querySelector(".quest-ui-terminal-crt");
        check(staticCrt&&frames.size===0,"Terminal reduced motion must settle");
        const staticContext=staticCrt.getContext("webgl2");
        const staticProgram=staticContext.getParameter(staticContext.CURRENT_PROGRAM);
        check(staticContext.getUniform(staticProgram,staticContext.getUniformLocation(staticProgram,"u_glitch"))[3]===0
            &&staticContext.getUniform(staticProgram,staticContext.getUniformLocation(staticProgram,"u_hover"))===0,"Reduced Motion must disable interference");
        const staticGl=staticCrt.getContext("webgl2");
        const green=pixel(staticGl,sx,sy);
        check(green[1]>green[0]+8,"green semantic emission missing");
        dot.style.backgroundColor="rgb(0,0,255)";await Promise.resolve();tick(1650);tick(1666);
        const blue=pixel(staticGl,sx,sy);
        check(blue[2]>blue[1]+8&&frames.size===0,"static Terminal must update without persistence or a continuous loop");
        staticAbort.abort();for(const dispose of staticDisposers.reverse())dispose();
        check(!terminalRoot.querySelector("canvas")&&frames.size===0,"Terminal teardown leaked work");
        // Exercise actual artwork displacement behind an interactive control.
        const list=document.createElement("div");
        list.className="quest-ui-dashboard-content";
        list.style.cssText="position:absolute;inset:0;overflow:auto";
        const card=document.createElement("div");
        card.className="quest-ui-card";
        card.style.cssText="position:relative;height:120px";
        const pano=document.createElement("span");
        pano.className="quest-ui-terminal-panorama";
        pano.style.cssText="position:absolute;inset:2px;overflow:hidden;pointer-events:none";
        const raster=document.createElement("canvas");
        raster.width=224;raster.height=32;
        const rc=raster.getContext("2d");
        rc.fillStyle="#77ff99";rc.fillRect(0,0,112,32);
        const image=document.createElement("img");
        image.style.cssText="position:absolute;inset:0;width:100%;height:100%;object-fit:cover";
        image.src=raster.toDataURL("image/png");
        pano.append(image);card.append(pano);
        const claim=document.createElement("button");
        claim.style.cssText="position:relative;z-index:1";
        claim.textContent="Claim";
        card.append(claim);list.append(card);terminalRoot.append(list);
        await image.decode();
        const artDisposers=[];
        const art=load("./artworkInterference").createArtworkInterference(terminalRoot,fn=>artDisposers.push(fn));
        const rootBounds=terminalRoot.getBoundingClientRect();
        const event={kind:3,x:.5,y:.75,width:80,height:9,seed:23,direction:1,strength:1,start:0,duration:.4};
        art.update(event,rootBounds,0);
        const strip=terminalRoot.querySelector(".quest-ui-terminal-signal-band");
        check(strip&&strip.parentElement===pano,"raster strip missing");
        await strip.querySelector("img").decode();
        check(art.update(event,rootBounds,.09)&&Number(strip.style.opacity)>.5,"raster strip did not recover visible geometry");
        check(strip.querySelector("img").style.transform!=="translateX(0px)"&&!image.style.transform,"source artwork mutated instead of isolated strip");
        check(getComputedStyle(strip).pointerEvents==="none"&&strip.getAttribute("aria-hidden")==="true","strip intercepted interaction");
        list.dispatchEvent(new Event("scroll"));
        check(!terminalRoot.querySelector(".quest-ui-terminal-signal-band")&&!art.update(event,rootBounds,.10),"scroll replayed stale band");
        const next={...event,start:1};
        art.update(next,rootBounds,1);
        check(terminalRoot.querySelector(".quest-ui-terminal-signal-band"),"second event missing");
        image.remove();
        art.update(next,rootBounds,1.09);
        check(!terminalRoot.querySelector(".quest-ui-terminal-signal-band"),"detached artwork leaked");
        for(const dispose of artDisposers.reverse())dispose();
        terminalRoot.remove();
    }

    {
        // Native-resolution parity: the same GPU packet must produce exactly
        // the same pixels on HTMLCanvasElement and OffscreenCanvas.
        const {createTerminalOffscreenRenderer}=load("./diffusion");
        const fragment=load("./crtShader").TERMINAL_CRT_SHADER;
        const ordinary=document.createElement("canvas"),offscreen=new OffscreenCanvas(96,64);
        ordinary.width=96;ordinary.height=64;
        const main=createTerminalOffscreenRenderer(ordinary,fragment,()=>{},true);
        const off=createTerminalOffscreenRenderer(offscreen,fragment,()=>{},true);
        const bytes=new Uint8Array(16*12*4),history=new Uint8Array(bytes.length);
        for(let i=0;i<bytes.length;i+=4){bytes[i]=(i*7)%256;bytes[i+1]=(i*13)%256;bytes[i+3]=255;history[i+2]=(i*3)%256;history[i+3]=255;}
        const packet={width:96,height:64,rect:{width:96,height:64},elapsed:1.25,fieldWidth:16,fieldHeight:12,current:bytes,history,residual:.4,motion:1,hover:.6,phase:.35,glitch:[1,.5,.5,.8],shape:[40,18,412,1]};
        const pointer=[.75,.25];
        function read(canvas){const gl=canvas.getContext("webgl2");const pixels=new Uint8Array(canvas.width*canvas.height*4);gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return pixels;}
        try{
            main.draw(packet,pointer);off.draw(packet,pointer);
            const a=read(ordinary),b=read(offscreen);
            check(a.some((v,i)=>i%4===3&&v>0),"CRT parity input was blank");
            check(a.every((v,i)=>v===b[i]),"Offscreen CRT first frame differs from native canvas");
            const next={...packet,current:undefined,history:undefined,elapsed:1.35,residual:.25};
            main.draw(next,pointer);off.draw(next,pointer);
            const c=read(ordinary),d=read(offscreen);
            check(c.every((v,i)=>v===d[i]),"Offscreen CRT retained texture frame differs");
        }finally{off.close();main.close();}
    }
    {
        // Deterministic transport/lifecycle test. No real driver or event
        // timing is assumed by this one-frame mailbox test.
        const {mountTerminalWorker}=load("./workerRenderer"),originalWorker=window.Worker;
        const root=document.createElement("div");root.style.cssText="position:relative;width:96px;height:64px";document.body.append(root);
        const controller=new AbortController(),disposers=[],requests=[];
        let instance,ready=0,fallback=0,captures=0,released=0;
        class MockWorker{
            constructor(){instance=this;}
            postMessage(request){requests.push(request);}
            terminate(){this.terminated=true;}
            reply(data){this.onmessage?.({data});}
        }
        window.Worker=MockWorker;
        const forced={matches:false,addEventListener(){},removeEventListener(){}};
        const context={root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:false,signal:controller.signal,defer:fn=>disposers.push(fn)};
        try{
            const started=mountTerminalWorker(context,"// local worker","fragment",forced,(_invalidate,defer)=>{
                defer(()=>released++);
                return frame=>{captures++;return {...frame,rect:{width:96,height:64},fieldWidth:1,fieldHeight:1,current:new Uint8Array(4),history:new Uint8Array(4),residual:0,motion:1,hover:0,phase:0,glitch:[0,0,0,0],shape:[1,1,0,1]};};
            },()=>ready++,()=>{},()=>fallback++);
            check(started&&requests[0].kind==="init"&&requests[0].canvas instanceof OffscreenCanvas,"worker must receive transferred canvas");
            instance.reply({kind:"ready",maxDimension:4096});tick(3000);
            check(captures===1&&requests[1].kind==="frame"&&frames.size===0,"one frame in flight");
            tick(3033);check(captures===1,"worker backpressure must not advance source");
            instance.reply({kind:"frame",id:requests[1].id});
            check(ready===1&&root.querySelector("canvas"),"first worker acknowledgement must mount canvas");
            tick(3050);check(captures===2,"worker did not resume after acknowledgement");
            instance.reply({kind:"error",message:"fixture"});
            check(fallback===1&&released===1&&instance.terminated&&!root.querySelector("canvas")&&frames.size===0,"worker failure must release before fallback");
            controller.abort();for(const close of disposers.reverse())close();
            check(released===1&&fallback===1,"worker cleanup is not idempotent");
        }finally{window.Worker=originalWorker;controller.abort();for(const close of disposers.reverse())close();root.remove();}
    }
    document.body.dataset.result="pass";
}catch(e){document.body.dataset.result="fail";document.getElementById("result").textContent=String(e.stack||e);}})();
`;
const chrome=process.env.CHROME_BIN||["google-chrome","chromium","chromium-browser"].find(name=>spawnSync(name,["--version"]).status===0);
assert.ok(chrome,"Chromium required");
const dir=mkdtempSync(join(tmpdir(),"questui-default-ultra-"));
try {
    const file=join(dir,"fixture.html");
    const themeCss=readFileSync(new URL("../../src/themes/default/dashboard.css",import.meta.url),"utf8");
    const glassCss=themeCss.slice(themeCss.indexOf("/* Default Ultra cover glass")) + readFileSync(new URL("../../src/themes/default/ultra/materials.css",import.meta.url),"utf8") + readFileSync(new URL("../../src/themes/liquid-glass/ultra/materials.css",import.meta.url),"utf8") + readFileSync(new URL("../../src/themes/terminal/ultra/materials.css",import.meta.url),"utf8");
    assert.ok(glassCss.includes("quest-ui-default-cover-fallback"));
    writeFileSync(file,'<!doctype html><meta charset="utf-8"><style>#root{position:relative;width:320px;height:240px;border-radius:18px;background:#121216}.quest-ui-summary-chip{position:absolute;left:20px;top:35px;width:80px;height:25px;color:#a970ff}'+glassCss+'</style><body data-result="pending"><div id="root" class="quest-ui-theme-default quest-ui-dashboard-shell quest-ui-quality-ultra"><span class="quest-ui-summary-chip">Ready</span><div class="quest-ui-default-cover-fallback" aria-hidden="true"></div></div><pre id="result"></pre><script>'+script+'</script>');
    // Catch fixture syntax failures before spawning Chromium, where they otherwise look like a timeout.
    new Function(script);
    const result=spawnSync(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--use-gl=angle","--use-angle=swiftshader-webgl","--enable-unsafe-swiftshader","--virtual-time-budget=2000","--dump-dom",pathToFileURL(file).href],{encoding:"utf8",timeout:90000,maxBuffer:1024*1024});
    assert.equal(result.status,0,result.stderr);
    assert.match(result.stdout, /<body data-result="pass"/, result.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1] || "Ultra fixture did not finish");
    console.log("Default Ultra: real GLSL, optical edge, static motion, invalidation and teardown PASS");
} finally {rmSync(dir,{recursive:true,force:true});}
