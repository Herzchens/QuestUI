import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const source = path => readFileSync(new URL("../../src/"+path,import.meta.url),"utf8");
const compile = file => ts.transpileModule(source(file),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const modules = {
    "../../../graphics/shaderLayer":compile("graphics/shaderLayer.ts"),
    "./performance":compile("graphics/performance.ts"),
    "./renderer":compile("themes/sakura/ultra/renderer.ts"),
    "./surfaceRect":compile("themes/sakura/ultra/surfaceRect.ts"),
    "./geometry":compile("themes/sakura/ultra/geometry.ts"),
    "./lacquerShader":compile("themes/sakura/ultra/lacquerShader.ts"),
    "./wind":compile("themes/sakura/ultra/wind.ts"),
    "./environment":compile("themes/sakura/ultra/environment.ts"),
     geometry:compile("themes/sakura/ultra/geometry.ts"),
    shader:compile("themes/sakura/ultra/lacquerShader.ts")
};
const loadPure=name=>{const module={exports:{}};new Function("require","module","exports",modules[name])(loadPure,module,module.exports);return module.exports;};
const {createPetalWorld,petalBudget,MAX_PETALS,BURST_CAP,MAX_STEPS}=loadPure("./wind");
assert.equal(petalBudget(Infinity,20),0);
assert.equal(petalBudget(99999,99999),MAX_PETALS);
const a=createPetalWorld(),b=createPetalWorld();
a.resize(80);b.resize(80);
for(let i=0;i<600;i++){a.advance(1/60,1.2);b.advance(1/120,1.2);b.advance(1/120,1.2);}
assert.deepEqual(a.petals,b.petals,"fixed timestep depends on display refresh");
const before=JSON.stringify(a.petals);
a.stir({x:.5,y:.5,vx:1,vy:-1,strength:1});a.advance(1/60,1.2);b.advance(1/60,1.2);
assert.notEqual(JSON.stringify(a.petals),JSON.stringify(b.petals),"pointer vortex has no effect");
assert.notEqual(JSON.stringify(a.petals),before);
for(let i=0;i<100;i++)a.burst(.5,.5);
assert.ok(a.petals.length<=80+BURST_CAP);
assert.ok(a.advance(99,1.2)<=MAX_STEPS);
for(let i=0;i<3600;i++){a.advance(1/60,1.2);if(i%30===0)a.stir({x:.5,y:.5,vx:Infinity,vy:0,strength:1});}
assert.equal(a.petals.length,80,"burst particles fail to expire");
assert.ok(a.petals.every(p=>[p.x,p.y,p.vx,p.vy,p.roll,p.tilt].every(Number.isFinite)),"physics became nonfinite");
a.resize(0);assert.equal(a.petals.length,0);
a.burst(.5,.5);a.clear();assert.equal(a.petals.length,0,"clear retains burst particles");
for(const rate of [30,60,120,144,240]){
    const stress=createPetalWorld(rate);stress.resize(MAX_PETALS);
    for(let f=0;f<rate*10;f++){
        if(f%9===0)stress.stir({x:.5,y:.5,vx:1e9,vy:-1e9,strength:1e9},"pointer");
        if(f%27===0)stress.burst(.5,.5);
        stress.advance(1/rate,rate%2===0?.25:4);
        assert.ok(stress.petals.length<=MAX_PETALS+BURST_CAP);
    }
    assert.ok(stress.petals.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.abs(p.vx)<=1.4&&Math.abs(p.vy)<=1.4));
    stress.clear();assert.equal(stress.petals.length,0);
}
const ornaments=[...source("themes/sakura/ornaments.css").matchAll(/--quest-ui-sakura-ornament-(\d+): url\("([^"]+)"\)/g)];
assert.equal(ornaments.length,10);
 const actualOrnament=ornaments.find(x=>x[1]==="8")[2];
const css = source("themes/sakura/ultra/materials.css")+"\n"+source("themes/sakura/ultra/component-materials.css");
const chrome = [process.env.CHROME_BIN,process.env.CHROME_PATH,process.env.CHROMIUM_PATH,"chromium","chromium-browser","google-chrome"].filter(Boolean).find(bin=>spawnSync(bin,["--version"],{encoding:"utf8"}).status===0);
assert.ok(chrome,"Chromium not found");
const dir = mkdtempSync(join(tmpdir(),"questui-sakura-ultra-"));
try {
    writeFileSync(join(dir,"material.css"),css);
    const test = `
const modules=${JSON.stringify(modules).replace(/</g,"\\u003c")};
const load=name=>{const module={exports:{}};new Function("require","module","exports",modules[name])(load,module,module.exports);return module.exports;};
 const {createLacquerField,lacquerFieldSize}=load("geometry");
const {SAKURA_LACQUER_SHADER}=load("shader");
const root=document.querySelector("#root"), card=document.querySelector(".quest-ui-card"), list=document.querySelector(".quest-ui-dashboard-content");
const check=(ok,message)=>{if(!ok)throw Error(message);};
const result=document.querySelector("#result");
const clean=[];let invalidations=0;
window.addEventListener("load",()=>{
try {
    const actual=document.querySelector("#owned-ornament");
    check(actual.complete&&actual.naturalWidth===1120&&actual.naturalHeight===180,"authored bitmap failed to decode");
    actual.remove();
    root.classList.replace("quest-ui-quality-max","quest-ui-quality-ultra");
    const {mountSakuraEnvironment}=load("./environment");
    const motionClean=[];
    const scene=mountSakuraEnvironment(root,false,fn=>motionClean.push(fn));
    check(scene&&scene.canvas.getAttribute("aria-hidden")==="true"&&scene.canvas.style.pointerEvents==="none","scene is interactive");
    const sceneRect=root.getBoundingClientRect();
    scene.paint(sceneRect,0);
    const pixels0=scene.canvas.getContext("2d").getImageData(0,0,scene.canvas.width,scene.canvas.height).data;
    scene.paint(sceneRect,.1);
    const pixels1=scene.canvas.getContext("2d").getImageData(0,0,scene.canvas.width,scene.canvas.height).data;
    check(pixels0.some((v,i)=>v!==pixels1[i]),"living scene is static");
    for(const dispose of motionClean.reverse())dispose();
    check(!scene.canvas.isConnected&&scene.canvas.width===1,"scene disposal leaked");
    const staticClean=[];
    const staticScene=mountSakuraEnvironment(root,true,fn=>staticClean.push(fn));
    staticScene.paint(sceneRect,0);
    // Chromium may switch accelerated Canvas2D readback paths between
    // successive getImageData calls. Assert the actual paint invariant.
    const staticCtx=staticScene.canvas.getContext("2d");
    const clear=staticCtx.clearRect.bind(staticCtx);
    let repaints=0;
    staticCtx.clearRect=(...args)=>{repaints++;return clear(...args);};
    const staticWidth=staticScene.canvas.width,staticHeight=staticScene.canvas.height;
    check(staticCtx.getImageData(0,0,staticWidth,staticHeight).data.some(v=>v>0),"Reduced Motion static scene is empty");
    staticScene.paint(sceneRect,1);
    check(repaints===0&&staticScene.canvas.width===staticWidth&&staticScene.canvas.height===staticHeight,"Reduced Motion scene repainted");
    for(const dispose of staticClean.reverse())dispose();
    root.classList.replace("quest-ui-quality-ultra","quest-ui-quality-max");
    check(lacquerFieldSize(0,10)[0]===0&&lacquerFieldSize(Infinity,10)[0]===0,"invalid geometry not rejected");
    check(lacquerFieldSize(3840,2160)[0]===1200,"field exceeds independent texture budget");
    const base=getComputedStyle(root).getPropertyValue("--quest-ui-sakura-frame-card");
    root.classList.replace("quest-ui-quality-max","quest-ui-quality-ultra");
    const ultra=getComputedStyle(root).getPropertyValue("--quest-ui-sakura-frame-card");
    for(const token of ["island-frame","notification-medallion","seal","segment-filled","row-success","orb-frame","choice-on"]){
        check(getComputedStyle(root).getPropertyValue("--quest-ui-sakura-"+token).includes("data:image/svg+xml"),"missing Ultra component "+token);
    }
    const portal=document.createElement("div");portal.className="quest-ui-theme-sakura quest-ui-ultra-secondary quest-ui-quality-ultra";document.body.append(portal);
    check(getComputedStyle(portal).getPropertyValue("--quest-ui-sakura-row-success").includes("data:image/svg+xml"),"secondary material missing");
    portal.classList.replace("quest-ui-quality-ultra","quest-ui-quality-max");
    check(!getComputedStyle(portal).getPropertyValue("--quest-ui-sakura-row-success").trim(),"Max secondary inherited Ultra");
    portal.remove();
    check(base.trim()==="original"&&ultra.includes("data:image/svg+xml"),"Ultra material is not isolated from Max");
    root.classList.replace("quest-ui-quality-ultra","quest-ui-quality-max");
    check(getComputedStyle(root).getPropertyValue("--quest-ui-sakura-frame-card").trim()==="original","Max changed after toggling Ultra");
    root.classList.replace("quest-ui-quality-max","quest-ui-quality-ultra");
    const field=createLacquerField(root,()=>invalidations++,fn=>clean.push(fn));
    const bounds=root.getBoundingClientRect();
    check(field.paint(bounds),"initial material field not painted");
    check(!field.paint(bounds),"geometry rebuilt without invalidation");
    const at=(x,y)=>field.canvas.getContext("2d").getImageData(Math.floor(x*field.canvas.width/bounds.width),Math.floor(y*field.canvas.height/bounds.height),1,1).data;
    const b=card.getBoundingClientRect(),x=b.left-bounds.left,y=b.top-bounds.top;
    check(at(x+180,y+7)[2]>100,"lacquer bevel missing");
    check(at(x+180,y+40)[2]===0,"text block coated");
    check(at(x+30,y+35)[2]===0,"thumbnail coated");
    check(at(x+1,y+1)[2]===0,"material escaped shoulder silhouette");
    check(at(200,44)[2]===0,"environment wallpaper incorrectly coated");
    check(at(200,4)[2]>100,"shell bevel missing");
    const frontAt=(x,y)=>field.frontMask.getContext("2d").getImageData(Math.floor(x*field.frontMask.width/bounds.width),Math.floor(y*field.frontMask.height/bounds.height),1,1).data[3];
    check(frontAt(x+180,y+12)>220,"art must receive foreground petals");
    check(frontAt(x+180,y+40)>0&&frontAt(x+180,y+40)<90&&frontAt(x+30,y+35)>0&&frontAt(x+30,y+35)<90,"foreground petal attenuation missing");
    check(frontAt(200,44)>220,"petals must cross empty header");
    const canvas=document.createElement("canvas");canvas.width=420;canvas.height=300;
    const gl=canvas.getContext("webgl",{alpha:true,premultipliedAlpha:true,failIfMajorPerformanceCaveat:false,preserveDrawingBuffer:true});
    check(gl,"WebGL unavailable");
    function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);check(gl.getShaderParameter(s,gl.COMPILE_STATUS),gl.getShaderInfoLog(s));return s;}
    const vertex=shader(gl.VERTEX_SHADER,"attribute vec2 a_position;void main(){gl_Position=vec4(a_position,0.0,1.0);}");
    const frag=shader(gl.FRAGMENT_SHADER,SAKURA_LACQUER_SHADER), program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,frag);gl.linkProgram(program);check(gl.getProgramParameter(program,gl.LINK_STATUS),gl.getProgramInfoLog(program));gl.useProgram(program);
    const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);const pos=gl.getAttribLocation(program,"a_position");gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
    const texture=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,texture);for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,param,gl.LINEAR);for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,param,gl.CLAMP_TO_EDGE);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,field.canvas);
    const set=(name,a,b)=>gl.uniform2f(gl.getUniformLocation(program,name),a,b);
    set("u_resolution",420,300);set("u_cssSize",420,300);set("u_fieldSize",field.canvas.width,field.canvas.height);gl.uniform1i(gl.getUniformLocation(program,"u_surface"),0);gl.viewport(0,0,420,300);
    function frame(px,py){set("u_pointer",px,py);gl.drawArrays(gl.TRIANGLES,0,6);check(gl.getError()===gl.NO_ERROR,"shader draw error");const pixels=new Uint8Array(420*300*4);gl.readPixels(0,0,420,300,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return pixels;}
    const first=frame(.2,.8),second=frame(.85,.25);
    function alpha(p,x,y){return p[(Math.floor(x)+(299-Math.floor(y))*420)*4+3];}
    check(alpha(first,x+180,y+40)===0&&alpha(first,x+30,y+35)===0,"shader tinted protected content");
    let maximum=0,changed=0,nonzero=0;
    for(let i=0;i<first.length;i+=4){const a=first[i+3];maximum=Math.max(maximum,a);if(a>0)nonzero++;if(Math.abs(a-second[i+3])>2)changed++;check(first[i]<=a+1&&first[i+1]<=a+1&&first[i+2]<=a+1,"invalid premultiplied color");}
    check(maximum>=35&&maximum<=150,"clearcoat is invisible or over-bright: "+maximum);
    check(changed>100,"pointer light does not move: "+changed);
    check(nonzero>1000&&nonzero<420*300*.35,"coverage not bounded: "+nonzero);
    // The broad face is deliberately static CSS below foreground; only
    // shaped edges may receive a fullscreen reflection.
    check(alpha(first,x+180,y+15)===0&&alpha(first,x+180,y+70)===0,"rectangular face glaze returned");
    const art=card.querySelector(".quest-ui-sakura-card-art");
    const inlay=getComputedStyle(art,"::after").backgroundImage;
    check(inlay.includes("data:image/svg+xml"),"missing authored inlay");
    card.dataset.sakuraOrnament="3";
    check(getComputedStyle(art,"::after").backgroundImage!==inlay,"gold and shell use identical motif");
    root.classList.add("quest-ui-reduced-motion");
    check(getComputedStyle(art,"::after").backgroundImage.includes("data:image/svg+xml"),"Reduced Motion removed static inlay");
    root.classList.replace("quest-ui-quality-ultra","quest-ui-quality-max");
    check(getComputedStyle(art,"::after").backgroundImage==="none","Max inherited inlay");
    root.classList.replace("quest-ui-quality-max","quest-ui-quality-ultra");
    root.classList.remove("quest-ui-reduced-motion");card.dataset.sakuraOrnament="8";
    list.scrollTop=52;list.dispatchEvent(new Event("scroll"));
    check(field.paint(bounds),"scroll did not update the geometry field");
    const clipY=list.getBoundingClientRect().top-bounds.top;
    check(at(180,clipY-2)[2]===0&&frontAt(180,clipY-2)>220,"scroll clipped geometry leaks into header");
    field.mark();check(!field.paint(bounds),"unchanged invalidation repainted field");
    // Reposition the popout without resizing it, then invalidate via scroll.
    // A cached frame rectangle must not shift the decorative field.
    root.style.left="37px";root.style.top="23px";
    field.mark();check(!field.paint(bounds),"translated shell changed relative geometry");
    check(field.rect().left===37&&field.rect().top===23,"stale popout origin");
    root.style.left="0";root.style.top="0";
    list.style.border="2px solid transparent";
    field.mark();check(field.paint(bounds),"scrollport border change not observed");
    const viewport=load("./surfaceRect").canvasSurfaceRect(list);
    check(at(180,viewport.top-1)[2]===0&&frontAt(180,viewport.top-1)>220,"effects cross scrollport border");
    list.style.border="0";field.mark();field.paint(bounds);
    for(const dispose of clean.splice(0).reverse())dispose();
    const previous=invalidations;list.dispatchEvent(new Event("scroll"));field.mark();check(invalidations===previous&&field.canvas.width===1&&field.canvas.height===1&&field.frontMask.width===1,"field leaks after cleanup");
    gl.deleteTexture(texture);gl.deleteBuffer(buffer);gl.deleteProgram(program);gl.deleteShader(frag);gl.deleteShader(vertex);gl.getExtension("WEBGL_lose_context")?.loseContext();
    // Exercise the production renderer, not just its standalone shader.
    const nativeRAF=window.requestAnimationFrame,nativeCancel=window.cancelAnimationFrame;
    const nativeContext=HTMLCanvasElement.prototype.getContext;
    const frames=new Map();let frameId=0;
    window.requestAnimationFrame=fn=>{frames.set(++frameId,fn);return frameId;};
    window.cancelAnimationFrame=id=>frames.delete(id);
    HTMLCanvasElement.prototype.getContext=function(type,options){
        return nativeContext.call(this,type,type==="webgl"&&options?{...options,failIfMajorPerformanceCaveat:false}:options);
    };
    const tick=now=>{const queue=[...frames.values()];frames.clear();for(const fn of queue)fn(now);};
    const render=load("./renderer").renderSakuraUltra;
    const session=new AbortController(),owned=[];
    try{
        render({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:true,signal:session.signal,defer:fn=>owned.push(fn)});
        tick(100);tick(116);tick(132);
        const coat=root.querySelector(".quest-ui-sakura-ultra-coat");
        check(root.dataset.questuiSakuraRenderer==="webgl"&&coat,"production renderer failed");
        check(root.querySelector(".quest-ui-sakura-ultra-environment"),"production scene missing");
        check(!root.querySelector(".quest-ui-sakura-ultra-petals"),"Reduced Motion mounted foreground particles");
        check(frames.size===0,"Reduced Motion keeps requesting frames");
        coat.dispatchEvent(new Event("webglcontextlost",{cancelable:true}));
        check(root.dataset.questuiSakuraRenderer==="css","lost context did not select CSS fallback");
        check(!root.querySelector(".quest-ui-sakura-ultra-coat,.quest-ui-sakura-ultra-environment")&&frames.size===0,"context-loss leaks");
    }finally{
        session.abort();for(const dispose of owned.reverse())dispose();
        window.requestAnimationFrame=nativeRAF;window.cancelAnimationFrame=nativeCancel;
        HTMLCanvasElement.prototype.getContext=nativeContext;
    }
    check(!root.dataset.questuiSakuraRenderer,"unmount retained renderer marker");
    const motionOwned=[],motionSession=new AbortController();
    try{
        HTMLCanvasElement.prototype.getContext=function(type,options){
            return nativeContext.call(this,type,type==="webgl"&&options?{...options,failIfMajorPerformanceCaveat:false}:options);
        };
        window.requestAnimationFrame=fn=>{frames.set(++frameId,fn);return frameId;};
        window.cancelAnimationFrame=id=>frames.delete(id);
        render({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:false,signal:motionSession.signal,defer:fn=>motionOwned.push(fn)});
        tick(200);tick(216);tick(232);
        check(root.dataset.questuiSakuraRenderer==="webgl"&&root.querySelector(".quest-ui-sakura-ultra-petals"),"normal motion missing foreground scene");
        const petals=root.querySelector(".quest-ui-sakura-ultra-petals"),coat=root.querySelector(".quest-ui-sakura-ultra-coat");
        check(Number(getComputedStyle(petals).zIndex)>Number(getComputedStyle(coat).zIndex)&&getComputedStyle(petals).pointerEvents==="none","petals not above lacquer or intercept input");
        check(frames.size===1,"multiple render schedulers");
    }finally{
        motionSession.abort();for(const dispose of motionOwned.reverse())dispose();
        window.requestAnimationFrame=nativeRAF;window.cancelAnimationFrame=nativeCancel;
        HTMLCanvasElement.prototype.getContext=nativeContext;
    }
    check(frames.size===0&&!root.querySelector(".quest-ui-sakura-ultra-coat,.quest-ui-sakura-ultra-environment,.quest-ui-sakura-ultra-petals"),"motion renderer cleanup failed");
    result.textContent=JSON.stringify({maximum,changed,nonzero});document.body.dataset.result="pass";
} catch(error){result.textContent=String(error.stack||error);document.body.dataset.result="fail";}
finally {for(const dispose of clean.splice(0).reverse())dispose();}
},{once:true});
`;
    writeFileSync(join(dir,"fixture.html"),`<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;background:#25121e}#root{position:relative;width:420px;height:300px;border-radius:18px;overflow:hidden}.quest-ui-theme-sakura{--quest-ui-sakura-frame-card:original}.quest-ui-dashboard-content{position:absolute;left:0;top:60px;width:420px;height:220px;overflow:auto;padding:20px}.quest-ui-card{position:relative;width:380px;height:90px;margin:0 0 20px}.quest-ui-sakura-card-art{position:absolute;inset:3px}.quest-ui-card-main{position:absolute;left:95px;top:22px;right:60px;height:40px}.quest-ui-artwork{position:absolute;left:12px;top:18px;width:68px;height:56px}.quest-ui-card-side{position:absolute;right:8px;top:18px;width:45px;height:60px}.spacer{height:220px}
</style><link rel="stylesheet" href="material.css"><body data-result="pending"><img id="owned-ornament" src="${actualOrnament}" hidden><div id="root" class="quest-ui-theme-sakura quest-ui-dashboard-shell quest-ui-quality-max"><div class="quest-ui-dashboard-content"><div class="quest-ui-card" data-sakura-ornament="8"><div class="quest-ui-sakura-card-art"></div><div class="quest-ui-artwork"></div><div class="quest-ui-card-main">Title</div><div class="quest-ui-card-side">50%</div></div><div class="spacer"></div></div></div><pre id="result"></pre><script>${test}</script>`);
    const proc=spawnSync(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--allow-file-access-from-files","--virtual-time-budget=5000","--dump-dom",pathToFileURL(join(dir,"fixture.html")).href],{encoding:"utf8",timeout:90000,maxBuffer:4*1024*1024});
    assert.equal(proc.status,0,proc.error?.message||proc.stderr);
    const result=proc.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
    assert.ok(proc.stdout.includes('data-result="pass"'),"Sakura Ultra browser failed: "+result);
    console.log("Sakura Ultra material: "+result);
} finally {rmSync(dir,{recursive:true,force:true});}
