import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { inflateSync } from "node:zlib";
import * as ts from "typescript";
const names=["geometry","physics","frameBudget","paperShader","paperMesh","paperGpu","landscapeGeometry","landscapeGpu","landscape","ring","surfaces","renderer","models/rig","models/crane","models/catalogue","models/triangulate","models/collision","models/motion","animal","portals","sprite","spriteFold","spriteActions","revealMesh"];
const sources=Object.fromEntries(names.map(name=>["./"+name,ts.transpileModule(readFileSync(new URL("../../src/themes/origami/ultra/"+name+".ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText]));
sources["../scene"]=ts.transpileModule(readFileSync(new URL("../../src/themes/origami/scene.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
sources["../sceneDesign.mjs"]=ts.transpileModule(readFileSync(new URL("../../src/themes/origami/sceneDesign.mjs",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
sources["../../../graphics/performance"]=ts.transpileModule(readFileSync(new URL("../../src/graphics/performance.ts",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const script="const sources="+JSON.stringify(sources).replace(/</g,"\\u003c")+";\n"+`
const modules={};
function load(key){if(key==="../geometry")key="./geometry";if(key==="./rig")key="./models/rig";if(key==="./crane")key="./models/crane";if(key==="./triangulate")key="./models/triangulate";if(modules[key])return modules[key].exports;const m={exports:{}};modules[key]=m;new Function("require","module","exports",sources[key])(load,m,m.exports);return m.exports;}
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const root=document.getElementById("root"),card=root.querySelector("article"),button=card.querySelector("button"),animal=card.querySelector(".quest-ui-origami-card-animal"),island=root.querySelector(".quest-ui-dashboard-notification-island"),orion=root.querySelector(".quest-ui-orion-icon-button"),frames=new Map(),warnings=[];
let id=0,source=null,intersection,resizes,contexts=0;
const ambientTimers=new Map();
window.setTimeout=(fn,delay)=>{const key=++id;ambientTimers.set(key,{fn,delay});return key};
window.clearTimeout=key=>ambientTimers.delete(key);
Object.defineProperty(document,"hidden",{value:false,configurable:true});
window.requestAnimationFrame=f=>{frames.set(++id,f);return id};
window.cancelAnimationFrame=i=>frames.delete(i);
const tick=(t=100)=>{const a=[...frames.values()];frames.clear();for(const f of a)f(t)};
const settle=(start=100)=>{for(let i=0;i<480&&frames.size;i++)tick(start+i*16.7)};
window.ResizeObserver=class {constructor(cb){resizes=cb}observe(){}unobserve(){}disconnect(){}};
window.IntersectionObserver=class {constructor(cb){intersection=cb}observe(el){intersection([{target:el,isIntersecting:!el.hasAttribute("data-test-offscreen")}])}unobserve(){}disconnect(){}};
const getContext=HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext=function(type,options){if(type==="webgl2"){source=this;contexts++;return getContext.call(this,type,{...options,failIfMajorPerformanceCaveat:false})}return getContext.call(this,type,options)};
const warn=console.warn;console.warn=(...args)=>{warnings.push(args.map(String).join(" "));warn(...args)};
const {renderOrigamiUltra}=load("./renderer");
const wreathHost=card.querySelector(".quest-ui-origami-ring-art");
const controls=[button,...card.querySelectorAll(".quest-ui-card-action,.quest-ui-card-action-ignore"),orion,island];
const snapshot=(el,pseudo)=>{const s=getComputedStyle(el,pseudo);return [s.visibility,s.display,s.color,s.backgroundColor,s.borderImageSource,s.borderImageSlice,s.borderImageWidth,s.maskImage,s.clipPath,s.filter,s.boxShadow];};
const artwork=()=>[snapshot(animal,"::before"),snapshot(card,"::after"),snapshot(wreathHost,"::before"),snapshot(wreathHost,"::after"),...controls.flatMap(el=>[snapshot(el),snapshot(el,"::before")])];
root.classList.replace("quest-ui-quality-ultra","quest-ui-quality-max");
const baseline=artwork(),claimWidth=button.clientWidth,claimHeight=button.clientHeight;
check(getComputedStyle(animal,"::before").maskImage!=="none","fixture must load the actual approved animal asset");
check(getComputedStyle(wreathHost,"::before").maskImage!=="none","fixture must load the actual approved ring");
root.classList.replace("quest-ui-quality-max","quest-ui-quality-ultra");
const abort=new AbortController(),disposers=[];
(async()=>{try{
    renderOrigamiUltra({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:false,signal:abort.signal,defer:f=>disposers.push(f)});
    const concurrent=[];
    for(const name of ["whale","wolf","elephant"]){
        const el=document.createElement("article");el.className="quest-ui-card";el.dataset.origamiScene=name;
        el.innerHTML='<span class="quest-ui-origami-card-animal"></span>';root.append(el);concurrent.push(el);
    }
    check([card,...concurrent].every(el=>getComputedStyle(el.querySelector(".quest-ui-origami-card-animal"),"::before").opacity==="1"),"first paint must show completed animals");
    settle(100);
    check(!root.querySelector(".quest-ui-origami-ultra-reveal,.quest-ui-origami-ultra-crane"),"retired folding reveal mounted");
    concurrent.forEach(el=>el.remove());await Promise.resolve();settle(2200);
    const canvas=card.querySelector(":scope > .quest-ui-origami-ultra-paper");
    const terrainCanvas=card.querySelector(":scope > .quest-ui-origami-ultra-landscape");
    check(canvas&&card.dataset.questuiOrigamiPaper==="ready","first relief frame failed: "+warnings.join(";"));
    check(terrainCanvas&&terrainCanvas.width>1,"landscape relief missing");
    check(canvas.width===Math.ceil((card.clientWidth+2)*devicePixelRatio),"native resolution");
    check(contexts===1,"single GPU context");
    check(animal.dataset.questuiOrigamiAnimal==="sprite"&&!animal.querySelector("canvas"),"original sprite must be the live animal");
    check(getComputedStyle(animal,"::before").visibility==="visible","approved animal hidden");
    check(JSON.stringify(artwork())===JSON.stringify(baseline),"Ultra replaced an approved stock, mask, pigment or shadow");
    for(const [el,pseudo] of [[animal,"::before"],[wreathHost,"::before"],[wreathHost,"::after"],[card.querySelector(".quest-ui-origami-card-paper"),"::before"],[button,"::after"]])check(getComputedStyle(el,pseudo).backgroundImage.includes("data:image/svg+xml"),"missing static cellulose material");
    check(button.clientWidth===claimWidth&&button.clientHeight===claimHeight,"native layout changed");
    for(const el of card.querySelectorAll(".quest-ui-card-action-enroll,.quest-ui-card-action-ignore"))check(!getComputedStyle(el).transitionProperty.split(",").some(p=>["rotate","translate"].includes(p.trim())),"removed card control tilt still active");
    check(!getComputedStyle(wreathHost).transitionProperty.split(",").includes("transform"),"removed ring tilt still active");
    check(!controls.some(el=>el.querySelector("canvas"))&&!wreathHost.querySelector("canvas"),"replacement control/ring presentation mounted");
    check(canvas.getAttribute("aria-hidden")==="true"&&getComputedStyle(canvas).pointerEvents==="none","decorative surface");
    check((canvas.compareDocumentPosition(animal)&Node.DOCUMENT_POSITION_FOLLOWING)!==0&&(terrainCanvas.compareDocumentPosition(animal)&Node.DOCUMENT_POSITION_FOLLOWING)!==0,"relief must remain below the original animal");
    const read=()=>canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
    const before=read();check(before.some((v,i)=>i%4===3&&v>30),"neutral GPU relief blank");
    const pose=()=>getComputedStyle(animal,"::before").transform;
    const rest=pose();
    await Promise.resolve();settle(2300);
    check(frames.size===0&&ambientTimers.size===1,"idle renderer must sleep with one wake-up");
    const [timer,task]=ambientTimers.entries().next().value;
    ambientTimers.delete(timer);task.fn();
    for(let i=0;i<40;i++)tick(2400+i*16.7);
    check(pose()!==rest,"ambient gesture did not move original artwork");
    const panel=animal.querySelector(".quest-ui-origami-ultra-sprite-panel");
    check(animal.querySelectorAll(".quest-ui-origami-ultra-sprite-panel").length>=2&&panel&&animal.dataset.questuiOrigamiFold==="active"&&getComputedStyle(panel).maskImage===getComputedStyle(animal,"::before").maskImage&&getComputedStyle(panel).transform!=="none","articulation must use original masked artwork");
    check(getComputedStyle(animal,"::before").clipPath!=="none"&&getComputedStyle(panel).clipPath!=="none","complementary fold masks missing");
    settle(3100);check(frames.size===0&&!animal.querySelector(".quest-ui-origami-ultra-sprite-panel")&&pose()===rest,"ambient gesture must return to original pose: frames="+frames.size+" pose="+pose()+" rest="+rest);
    check(ambientTimers.size===1,"ambient wake-up leaked or missing");
    wreathHost.style.setProperty("--origami-ring-completion","61%");await Promise.resolve();
    check(frames.size===0,"native progress should not trigger GPU rendering");
    check(getComputedStyle(wreathHost,"::after").visibility==="visible","progress mask hidden");
    orion.className="quest-ui-orion-icon-button is-stop";
    await Promise.resolve();settle(5400);
    root.classList.replace("quest-ui-quality-ultra","quest-ui-quality-max");
    const stopStock=snapshot(orion);
    root.classList.replace("quest-ui-quality-max","quest-ui-quality-ultra");
    check(JSON.stringify(snapshot(orion))===JSON.stringify(stopStock),"state-specific stop stock changed");
    const rect=card.getBoundingClientRect();
    card.dispatchEvent(new PointerEvent("pointermove",{clientX:rect.left+3,clientY:rect.top+3}));
    tick(5500);check(!animal.dataset.questuiOrigamiReveal,"hover replayed reveal");
    settle(5517);
    check(!animal.querySelector(".quest-ui-origami-ultra-reveal")&&!animal.dataset.questuiOrigamiReveal,"reveal did not restore original art");
    check(read().some((v,i)=>v!==before[i]),"hover did not alter GPU relief");
    check(pose()!==rest&&animal.dataset.questuiOrigamiFold==="active"&&getComputedStyle(animal,"::before").visibility==="visible","hover must move the original animal without hiding it");
    card.dispatchEvent(new PointerEvent("pointerleave"));settle(9700);
    check(!animal.querySelector(".quest-ui-origami-ultra-sprite-wrapper")&&pose()===rest,"hover action did not return to exact approved artwork");
    card.dispatchEvent(new PointerEvent("pointermove",{clientX:rect.left+3,clientY:rect.top+3}));tick(14000);
    check(!animal.dataset.questuiOrigamiReveal,"reveal replayed for the same card");
    settle(14017);
    card.dispatchEvent(new PointerEvent("pointercancel"));settle(22500);
    check(frames.size===0&&!animal.querySelector(".quest-ui-origami-ultra-sprite-wrapper")&&pose()===rest,"pointer cancellation must settle relief and sprite");
    const originalMask=getComputedStyle(animal,"::before").maskImage;
    intersection([{target:card,isIntersecting:false}]);settle(7800);
    check(!canvas.isConnected&&!terrainCanvas.isConnected&&!animal.dataset.questuiOrigamiAnimal&&!card.dataset.questuiOrigamiPaper&&frames.size===0,"offscreen graphics not released");
    check(getComputedStyle(animal,"::before").maskImage===originalMask&&getComputedStyle(animal,"::before").visibility==="visible","offscreen release lost original artwork");
    intersection([{target:card,isIntersecting:true}]);settle(7900);
    check(card.querySelector(":scope > .quest-ui-origami-ultra-paper")?.width>1&&animal.dataset.questuiOrigamiAnimal==="sprite","visible surface did not recover");
    card.dataset.origamiScene="fox";await Promise.resolve();settle(8000);
    check(animal.dataset.questuiOrigamiAnimal==="sprite"&&getComputedStyle(animal,"::before").maskImage!==originalMask,"species change failed");
    const portal=document.createElement("div");
    portal.className="quest-ui-theme quest-ui-theme-origami quest-ui-quality-ultra quest-ui-ultra-secondary quest-ui-notification-center-panel";
    portal.innerHTML='<div class="quest-ui-notification-center-actions"><button class="quest-ui-notification-center-action">Read</button></div>';
    document.body.append(portal);await Promise.resolve();settle(8100);
    const action=portal.querySelector("button");
    portal.classList.replace("quest-ui-quality-ultra","quest-ui-quality-max");const portalStock=snapshot(action);
    portal.classList.replace("quest-ui-quality-max","quest-ui-quality-ultra");
    check(JSON.stringify(snapshot(action))===JSON.stringify(portalStock)&&!action.querySelector("canvas")&&contexts===1,"portal stock was replaced");
    portal.remove();
    const stress=document.createElement("section");
    for(let i=0;i<36;i++){
        const row=document.createElement("article");row.className="quest-ui-card";row.dataset.origamiScene=i%2?"rabbit":"whale";row.setAttribute("data-test-offscreen","");
        row.innerHTML='<span class="quest-ui-origami-card-animal"></span>';stress.append(row);
    }
    root.append(stress);await Promise.resolve();settle(8200);
    check(!stress.querySelector("canvas")&&contexts===1&&frames.size===0,"offscreen rows allocated GPU presentations");
    const sampleRow=stress.firstElementChild;
    sampleRow.removeAttribute("data-test-offscreen");intersection([{target:sampleRow,isIntersecting:true}]);settle(8300);
    check(sampleRow.querySelector(".quest-ui-origami-card-animal").dataset.questuiOrigamiAnimal==="sprite"&&sampleRow.querySelector(".quest-ui-origami-ultra-landscape"),"visible row failed to materialize");
    intersection([{target:sampleRow,isIntersecting:false}]);settle(8400);
    check(!sampleRow.querySelector("canvas"),"offscreen row retained graphics resources");
    stress.remove();await Promise.resolve();settle(8500);
    source.dispatchEvent(new Event("webglcontextlost",{cancelable:true}));
    check(!root.querySelector("canvas")&&!card.dataset.questuiOrigamiPaper&&root.dataset.questuiOrigamiRenderer==="fallback"&&frames.size===0,"context loss fallback");
    check(getComputedStyle(animal,"::before").visibility==="visible"&&getComputedStyle(wreathHost,"::before").visibility==="visible"&&getComputedStyle(island,"::before").visibility==="visible","fallback hid approved artwork");
    abort.abort();for(const f of disposers.reverse())f();
    check(!root.dataset.questuiOrigamiRenderer&&!root.dataset.questuiOrigamiFailure&&!root.dataset.questuiOrigamiStatus&&ambientTimers.size===0,"fallback diagnostic cleanup");
    const reduced=new AbortController(),cleanup=[];
    renderOrigamiUltra({root,surface:"dashboard",graphics:{id:"ultra"},reducedMotion:true,signal:reduced.signal,defer:f=>cleanup.push(f)});
    settle(8600);
    check(card.dataset.questuiOrigamiPaper==="ready"&&frames.size===0&&root.dataset.questuiOrigamiStatus==="static-reduced-motion","Reduce Motion static frame");
    card.dispatchEvent(new PointerEvent("pointermove",{clientX:rect.left+3,clientY:rect.top+3}));
    check(frames.size===0&&ambientTimers.size===0,"Reduce Motion scheduled work");
    reduced.abort();for(const f of cleanup.reverse())f();
    check(!root.querySelector("canvas")&&!card.dataset.questuiOrigamiPaper&&frames.size===0,"teardown failed");
    const modelCanvas=document.createElement("canvas"),modelContext=modelCanvas.getContext("2d"),modelDisposers=[];
    const modelGpu=load("./paperGpu").createPaperGpu(document,f=>modelDisposers.push(f),()=>{});
    const cacheA=document.createElement("canvas"),cacheB=document.createElement("canvas");
    const cacheCtxA=cacheA.getContext("2d"),cacheCtxB=cacheB.getContext("2d"),recipe=load("./geometry").CARD_FOLDS;
    modelGpu.drawCardRelief(cacheA,cacheCtxA,200,90,2,recipe,true);
    const cachePixels=cacheCtxA.getImageData(0,0,400,180).data;
    modelGpu.drawCardRelief(cacheB,cacheCtxB,200,90,2,recipe,true);
    check(cacheCtxB.getImageData(0,0,400,180).data.every((v,i)=>v===cachePixels[i]),"reused resting relief differs from exact native pixels");
    modelGpu.forgetRelief(cacheA);cacheA.width=cacheA.height=1;
    modelGpu.drawCardRelief(cacheB,cacheCtxB,200,90,2,recipe,false);
    check(cacheCtxB.getImageData(0,0,400,180).data.every((v,i)=>v===cachePixels[i]),"fresh relief differs after source disposal");
    modelGpu.forgetRelief(cacheB);
    const {CRANE_RIG}=load("./models/crane"),{validateRig,poseRig,fitRigFaces}=load("./models/rig");
    validateRig(CRANE_RIG);
    const modelFrame=angles=>{
        const mesh=fitRigFaces(CRANE_RIG,poseRig(CRANE_RIG,angles),180,140);
        modelGpu.drawModel(modelCanvas,modelContext,180,140,2,mesh,[.45,.16,.22]);
        return modelContext.getImageData(0,0,modelCanvas.width,modelCanvas.height).data;
    };
    const resting=modelFrame({}),posed=modelFrame({wing:.18,tail:-.14,neck:.12,beak:.1});
    const restingAgain=modelFrame({});check(restingAgain.every((v,i)=>v===resting[i]),"paper fibers must remain fixed in material coordinates");
    check(resting.some((v,i)=>i%4===3&&v>200),"crane mesh did not rasterize");
    check(posed.some((v,i)=>v!==resting[i]),"crane pose did not alter the GPU image");
    const terrainFrame=(name,hinges)=>{
        modelGpu.drawLandscape(modelCanvas,modelContext,name,250,100,2,hinges);
        return modelContext.getImageData(0,0,modelCanvas.width,modelCanvas.height).data;
    };
    const terrain=terrainFrame("crane",[0,0,0]),tilted=terrainFrame("crane",[.012,-.01,.016]);
    check(terrain.some((v,i)=>i%4===3&&v>5),"real landscape depth pass is blank");
    check(tilted.some((v,i)=>v!==terrain[i]),"landscape hinge does not alter shading");
    const waves=terrainFrame("whale",[0,0,0]);check(waves.some((v,i)=>i%4===3&&v>5),"smooth landscape ribbons blank");
    for(const [name,rig] of Object.entries(load("./models/catalogue").PAPER_MODELS)){
        const mesh=fitRigFaces(rig,poseRig(rig),100,80);modelGpu.drawModel(modelCanvas,modelContext,100,80,2,mesh,[.4,.2,.1]);
        const pixels=modelContext.getImageData(0,0,modelCanvas.width,modelCanvas.height).data;
        check(pixels.some((v,i)=>i%4===3&&v>200),name+" model produced no visible paper");
    }
    // Pigment contrast and texture variation on a large flat swatch.
    const swatch=load("./geometry").foldedSheet(128,96,[{size:0,angle:0},{size:0,angle:0},{size:0,angle:0},{size:0,angle:0}]);
    modelGpu.drawModel(modelCanvas,modelContext,128,96,2,swatch,[.035,.09,.24]);
    const material=modelContext.getImageData(0,0,256,192).data;
    let lo=255,hi=0,redSum=0,blueSum=0,count=0;
    for(let y=24;y<168;y++)for(let x=24;x<232;x++){const p=(y*256+x)*4;lo=Math.min(lo,material[p+2]);hi=Math.max(hi,material[p+2]);redSum+=material[p];blueSum+=material[p+2];count++;}
    check(hi-lo>=2&&hi-lo<65,"microfiber variation outside a matte-paper range");
    check(blueSum-redSum>count*20,"paper optics washed out the navy pigment");
    for(const release of modelDisposers.reverse())release();
    document.body.dataset.result="pass";
}catch(e){document.body.dataset.result="fail";document.getElementById("result").textContent=String(e.stack||e);}})();
`;

// Chromium screenshot pixels, not isolated canvas readback. Compare the
// approved asset in both qualities and a deliberately hidden negative control.
function decodeScreenshot(png:Buffer){
    assert.equal(png.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
    let width=0,height=0,channels=0;
    const chunks:Buffer[]=[];
    for(let offset=8;offset+12<=png.length;){
        const size=png.readUInt32BE(offset),type=png.toString("ascii",offset+4,offset+8),bytes=png.subarray(offset+8,offset+8+size);
        if(type==="IHDR"){
            width=bytes.readUInt32BE(0);height=bytes.readUInt32BE(4);
            assert.equal(bytes[8],8);assert.equal(bytes[12],0);
            channels=bytes[9]===2?3:bytes[9]===6?4:0;
        }else if(type==="IDAT")chunks.push(bytes);
        else if(type==="IEND")break;
        offset+=size+12;
    }
    assert.ok(width&&height&&channels&&width*height<4_000_000);
    const raw=inflateSync(Buffer.concat(chunks)),stride=width*channels,data=Buffer.alloc(stride*height);
    assert.equal(raw.length,(stride+1)*height);
    const paeth=(a:number,b:number,c:number)=>{
        const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
        return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
    };
    for(let y=0;y<height;y++){
        const filter=raw[y*(stride+1)];assert.ok(filter<=4);
        for(let x=0;x<stride;x++){
            const i=y*stride+x,a=x>=channels?data[i-channels]:0,b=y?data[i-stride]:0,c=y&&x>=channels?data[i-stride-channels]:0;
            data[i]=(raw[y*(stride+1)+1+x]+[0,a,b,Math.floor((a+b)/2),paeth(a,b,c)][filter])&255;
        }
    }
    return {width,height,channels,data};
}

const chrome=process.env.CHROME_BIN||["google-chrome","chromium","chromium-browser"].find(name=>spawnSync(name,["--version"]).status===0);
assert.ok(chrome,"Chromium required");
const dir=mkdtempSync(join(tmpdir(),"questui-origami-ultra-"));
try{
    const file=join(dir,"fixture.html");
    const registry=readFileSync(new URL("../../src/themes/registry.ts",import.meta.url),"utf8");
    const imports=new Map([...registry.matchAll(/import\s+(\w+)\s+from\s+"\.\/(origami\/[^"]+\.css)\?managed";/g)].map(m=>[m[1],m[2]]));
    const order=registry.match(/id: "origami",[\s\S]*?styles:\s*\[([\s\S]*?)\]/)?.[1].split(",").map(s=>s.trim()).filter(Boolean);
    assert.ok(order?.length&&order.every(n=>imports.has(n)),"actual Origami registry style order");
    const css=order.map(n=>readFileSync(new URL("../../src/themes/"+imports.get(n),import.meta.url),"utf8")).join("\n");
    writeFileSync(file,'<!doctype html><meta charset="utf-8"><style>article{position:relative;width:320px;height:110px;background:#fff0de}.quest-ui-progress-ring{position:relative;width:56px;height:56px;--quest-ui-ring:#078d4c}.quest-ui-dashboard-notification-island{position:relative;height:44px;width:44px}.quest-ui-dashboard-actionbar{position:relative}'+css+'</style><body data-result="pending"><div id="root" class="quest-ui-theme quest-ui-theme-origami quest-ui-quality-ultra"><article class="quest-ui-card" data-origami-scene="crane"><span class="quest-ui-origami-card-paper" aria-hidden="true"></span><span class="quest-ui-origami-card-animal" aria-hidden="true"></span><div class="quest-ui-card-main"><button class="quest-ui-card-action quest-ui-card-action-claim">Claim</button><button class="quest-ui-card-action quest-ui-card-action-enroll">Accept Quest</button><button class="quest-ui-card-action quest-ui-card-action-ignore">Ignore</button></div><div class="quest-ui-progress-ring"><div class="quest-ui-origami-ring-art" style="--origami-ring-completion:25%"></div></div></article><div class="quest-ui-dashboard-actionbar"><button class="quest-ui-orion-icon-button is-start">Start</button></div><button class="quest-ui-dashboard-notification-island is-idle" aria-label="Notifications"></button></div><pre id="result"></pre><script>'+script+'</script>');
    new Function(script);
    const result=spawnSync(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--use-gl=angle","--use-angle=swiftshader-webgl","--enable-unsafe-swiftshader","--force-device-scale-factor=2","--virtual-time-budget=2000","--dump-dom",pathToFileURL(file).href],{encoding:"utf8",timeout:90000,maxBuffer:32*1024*1024});
    assert.equal(result.status,0,result.stderr);
    assert.ok(result.stdout.includes('<body data-result="pass"'),result.stdout.slice(result.stdout.indexOf('<pre id="result">'),result.stdout.indexOf("</pre>"))||"Origami fixture did not finish");
    console.log("Origami Ultra WebGL2: native geometry, local composition, interaction, sleep, fallback and teardown PASS");
    const species=["crane","whale","wolf","rabbit","fox","butterfly","elephant","turtle","koi","owl"];
    const columns=["max","ultra","ultra","ultra","ultra"].map((quality,index)=>{
        const rows=species.map(name=>'<article class="quest-ui-card" data-origami-scene="'+name+'"><span class="quest-ui-origami-card-paper"></span><span class="quest-ui-origami-card-animal"'+(index===1?' data-questui-origami-animal="sprite"':'')+'></span><div class="quest-ui-card-main"><button class="quest-ui-card-action">Accept Quest</button></div><div class="quest-ui-card-side"><div class="quest-ui-progress-ring" style="--quest-ui-ring:#8545c9"><div class="quest-ui-origami-ring-art" style="--origami-ring-completion:50%"></div></div></div></article>').join("");
        return '<section class="quest-ui-theme quest-ui-theme-origami quest-ui-quality-'+quality+' proof-column '+(index===2?'proof-hidden':index===3?'proof-folded':index===4?'proof-plain':'')+'" style="left:'+(10+index*340)+'px">'+rows+'</section>';
    }).join("");
    const proof=join(dir,"proof.html"),shot=join(dir,"proof.png");
    const proofStyle='body{margin:0;background:#fff;overflow:hidden}#proof .proof-column{position:absolute;top:10px;width:320px;display:flex;flex-direction:column;gap:10px}#proof .quest-ui-card{width:320px!important;height:90px!important;min-height:90px!important;max-height:90px!important;box-sizing:border-box;margin:0!important;flex:none}#proof .quest-ui-progress-ring{position:relative;width:56px;height:56px}#proof .proof-hidden .quest-ui-origami-card-animal::before{visibility:hidden}#proof .proof-plain{--origami-ultra-cellulose:linear-gradient(transparent,transparent)}#proof *,#proof *::before,#proof *::after{animation:none!important;transition:none!important}';
    const poseProof="const sources="+JSON.stringify(sources).replace(/</g,"\\u003c")+";\n"+`
const modules={};
function load(key){
    if(key==="../geometry")key="./geometry";if(key==="./rig")key="./models/rig";if(key==="./crane")key="./models/crane";
    if(key==="./triangulate")key="./models/triangulate";
    if(modules[key])return modules[key].exports;
    const m={exports:{}};modules[key]=m;new Function("require","module","exports",sources[key])(load,m,m.exports);return m.exports;
}
const {spriteSurface,updateSprite}=load("./sprite");
for(const card of document.querySelectorAll(".proof-folded article")){
    const sprite=spriteSurface(card);
    for(let i=0;i<42;i++)updateSprite(sprite,1/60,true,.5,0,false,i===0);
    const panel=sprite.host.querySelector(".quest-ui-origami-ultra-sprite-panel");
    if(sprite.name==="elephant"){
        const ear=sprite.host.querySelector('[data-questui-origami-part="head-ear"]');
        if(!ear||!sprite.host.querySelector(".quest-ui-origami-ultra-sprite-backing"))throw Error("Elephant ear root/inner stock missing");
    }
    if(sprite.name==="owl"){
        const wings=[...sprite.host.querySelectorAll('[data-questui-origami-part$="-wing"]')];
        if(wings.length!==2||sprite.host.querySelectorAll(".quest-ui-origami-ultra-sprite-backing").length!==2)throw Error("Owl shoulder rig missing");
        if(!wings.every(w=>Math.abs(parseFloat(w.style.getPropertyValue("--origami-ultra-fold-swing")))>1))throw Error("Owl wings only foreshorten instead of opening");
    }
    if(sprite.host.querySelectorAll(".quest-ui-origami-ultra-sprite-panel").length<2||!panel||getComputedStyle(panel).transform==="none"||getComputedStyle(sprite.host,"::before").clipPath==="none")throw Error("Missing original-art fold: "+sprite.name);
}

`;
    writeFileSync(proof,'<!doctype html><meta charset="utf-8"><style>'+css+proofStyle+'</style><body><div id="proof">'+columns+'</div><script>'+poseProof+'</script></body>');
    const raster=spawnSync(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--hide-scrollbars","--force-device-scale-factor=1","--window-size=1720,1120","--virtual-time-budget=1500","--screenshot="+shot,pathToFileURL(proof).href],{encoding:"utf8",timeout:90000,maxBuffer:1024*1024});
    assert.equal(raster.status,0,raster.stderr);
    const image=decodeScreenshot(readFileSync(shot));
    assert.ok(image.width>=1690&&image.height>=1010);
    function pixelDiff(row:number,left:number,right:number,threshold=12){
        let changed=0;
        for(let y=18+row*100;y<94+row*100;y++)for(let x=8;x<312;x++){
            const a=(y*image.width+10+left*340+x)*image.channels,b=(y*image.width+10+right*340+x)*image.channels;
            const delta=Math.max(...[0,1,2].map(i=>Math.abs(image.data[a+i]-image.data[b+i])));
            if(delta>threshold)changed++;
        }
        return changed;
    }
    for(const [row,name] of species.entries()){
        assert.ok(pixelDiff(row,0,2)>35,name+" approved artwork is not visible in Max screenshot");
        assert.ok(pixelDiff(row,1,2)>35,name+" approved artwork is not visible in Ultra screenshot");
        assert.ok(pixelDiff(row,0,1,65)<240,name+" material destroyed approved resting contrast");
        assert.ok(pixelDiff(row,1,4,3)>100,name+" static cellulose texture is not visible in composited output");
        assert.ok(pixelDiff(row,1,3)>12,name+" active articulated pose did not change the composited image");
        assert.ok(pixelDiff(row,2,3)>35,name+" active articulated animal disappeared");

    }
    console.log("Origami actual composited screenshot: all ten approved resting and articulated animals preserved in Ultra PASS");
    // Isolate the added grain from all other Ultra visual differences.
    // Native markup is used for both colored stamps and nine-slice buttons.
    const sampleControls=[
        ["summary",'<div class="quest-ui-dashboard-summary"><button class="quest-ui-summary-chip is-available">Available <span class="quest-ui-summary-chip-count">2</span></button></div>'],
        ["version",'<div class="quest-ui-default-status-strip"><span class="quest-ui-version-chip is-stable">v4.11.6</span></div>'],
        ["current",'<div class="quest-ui-default-status-strip"><span class="quest-ui-product-update-chip is-current">Up to date</span></div>'],
        ["filter",'<div class="quest-ui-dashboard-filter-tools"><button class="quest-ui-dashboard-filter-control">Filter <span class="quest-ui-filter-count-badge">2</span></button></div>'],
        ["orbs",'<div class="quest-ui-dashboard-header-tools"><button class="quest-ui-dashboard-orb-balance">74710</button></div>'],
        ["accept",'<button class="quest-ui-card-action quest-ui-card-action-enroll">Accept Quest</button>'],
        ["ignore",'<button class="quest-ui-card-action quest-ui-card-action-ignore">Ignore</button>'],
        ["claim",'<button class="quest-ui-card-action quest-ui-card-action-claim">Claim</button>'],
        ["start",'<div class="quest-ui-dashboard-actionbar"><button class="quest-ui-orion-icon-button is-start">Start</button></div>'],
        ["notice",'<button class="quest-ui-notification-center-action">Read all</button>']
    ];
    const controlProof=join(dir,"controls.html"),controlShot=join(dir,"controls.png");
    const controlCss='body{margin:0;background:#102942}#controls .control-column{position:absolute;top:0;width:240px}#controls .sample{width:240px;height:48px;display:grid;place-items:center;box-sizing:border-box}#controls .sample button,#controls .sample span{min-height:22px}#controls .control-plain{--origami-ultra-cellulose:linear-gradient(transparent,transparent)}#controls *,#controls *::before,#controls *::after{animation:none!important;transition:none!important}';
    const controlColumns=["ultra","ultra"].map((q,i)=>'<section class="quest-ui-theme quest-ui-theme-origami quest-ui-quality-'+q+' control-column '+(i?'control-plain':'')+'" style="left:'+(i*260)+'px">'+sampleControls.map(([name,html])=>'<div class="sample" data-control="'+name+'">'+html+'</div>').join("")+'</section>').join("");
    writeFileSync(controlProof,'<!doctype html><meta charset="utf-8"><style>'+css+controlCss+'</style><body><div id="controls">'+controlColumns+'</div></body>');
    const controlRaster=spawnSync(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--hide-scrollbars","--force-device-scale-factor=1","--window-size=540,580","--virtual-time-budget=1000","--screenshot="+controlShot,pathToFileURL(controlProof).href],{encoding:"utf8",timeout:90000,maxBuffer:1024*1024});
    assert.equal(controlRaster.status,0,controlRaster.stderr);
    const ci=decodeScreenshot(readFileSync(controlShot));
    for(let row=0;row<sampleControls.length;row++){
        let changed=0;
        for(let y=row*48;y<(row+1)*48;y++)for(let x=0;x<240;x++){
            const a=(y*ci.width+x)*ci.channels,b=(y*ci.width+x+260)*ci.channels;
            if(Math.max(...[0,1,2].map(i=>Math.abs(ci.data[a+i]-ci.data[b+i])))>3)changed++;
        }
        assert.ok(changed>12,sampleControls[row][0]+" paper texture failed to composite over control stock: "+changed);
    }
    console.log("Origami Ultra control material: colored chips and folded buttons retain visible cellulose PASS");
}finally{rmSync(dir,{recursive:true,force:true});}
