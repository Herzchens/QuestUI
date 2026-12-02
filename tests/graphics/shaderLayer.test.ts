import { summarizeFrameSamples } from "../../src/graphics/performance";
import { createGlassPaintSnapshot } from "../../src/themes/default/ultra/depth";
import * as workerModule from "../../src/graphics/offscreenWorker";
import assert from "node:assert/strict";
import "./obsidianUltraMaterial.test";
import { boundedFramebuffer, ultraFramebuffer, mountShaderLayer } from "../../src/graphics/shaderLayer";
import { graphicsQualityPolicy } from "../../src/graphics/policy";
import { afterSurfacePaint, createThemeRendering } from "../../src/themes/rendering";
import { DEFAULT_OPTICAL_MATERIAL, readOpticalMaterial } from "../../src/themes/default/ultra/material";
import { glassDisplacementMap } from "../../src/themes/default/ultra/refraction";
import { createHdrField } from "../../src/themes/default/ultra/hdrField";
import { fluidGrid, fluidSteps, STEP, waveFade } from "../../src/themes/liquid-glass/ultra/physics";
import { PRESSURE_ITERATIONS } from "../../src/themes/liquid-glass/ultra/projection";
import { createStrokeQueue, INPUT_CAP, packStrokes } from "../../src/themes/liquid-glass/ultra/input";
import { packEmitters, srgbLinear, MAX_EMITTERS } from "../../src/themes/liquid-glass/ultra/hdrLighting";
import { rasterSolids, roundedDistance, bevelProfile, FLUID, RIGID, TEXT } from "../../src/themes/liquid-glass/ultra/lensField";
import { liquidDisplacementMap } from "../../src/themes/liquid-glass/ultra/backdrop";

assert.deepEqual(boundedFramebuffer(100, 50, 1.25), [125, 62]);
assert.deepEqual(boundedFramebuffer(100, 50, 4), [200, 100]);
assert.deepEqual(boundedFramebuffer(0, 50, 1), [0, 0]);
assert.deepEqual(boundedFramebuffer(Infinity, 50, 1), [0, 0]);
assert.deepEqual(ultraFramebuffer(1920, 1080, 2, 8192), [3840, 2160]);
assert.deepEqual(ultraFramebuffer(100, 50, 4, 8192), [400, 200]);
assert.deepEqual(ultraFramebuffer(0, 50, 1, 8192), [0, 0]);
assert.throws(() => ultraFramebuffer(1920, 1080, 4, 8192), /allocation limit/);
assert.throws(() => ultraFramebuffer(8000, 100, 1, 4096), /allocation limit/);
for (const [w,h] of [[10000,10000],[20000,10],[1920,1080],[100,40000]]) {
    const [x,y] = boundedFramebuffer(w,h,3);
    assert.ok(x*y <= 2_000_000 && x <= 4096 && y <= 4096);
}

function fixture() {
    const counts = { draw:0, deletedShader:0, deletedProgram:0, deletedBuffer:0, lost:0 };
    const pointerUniforms: number[][] = [];
    let geometryReads = 0, contextAttributes: WebGLContextAttributes | undefined;
    const frames = new Map<number, FrameRequestCallback>();
    let next = 0;
    const canvas = Object.assign(new EventTarget(), {
        style: { cssText: "" }, width:0, height:0, setAttribute() {},
        remove() { host.children.delete(canvas); },
        getContext(_kind: string, attributes: WebGLContextAttributes) { contextAttributes = attributes; return available ? gl : null; }
    });
    let available = true, compile = true, link = true, failDelete = false, parallel = false, completed = false;
    let statusReads = 0;
    const gl = {
        VERTEX_SHADER:1, FRAGMENT_SHADER:2, COMPILE_STATUS:3, LINK_STATUS:4, ARRAY_BUFFER:5,
        STATIC_DRAW:6, FLOAT:7, TRIANGLES:8, MAX_RENDERBUFFER_SIZE:9,
        createShader:()=>({}), shaderSource(){}, compileShader(){}, getShaderParameter:()=>{statusReads++;return compile;}, getShaderInfoLog:()=>"fixture compiler diagnostic",
        createProgram:()=>({}), attachShader(){}, linkProgram(){}, getProgramParameter:(_p:unknown,param:number)=>param===99?completed:(statusReads++,link), getProgramInfoLog:()=>"fixture linker diagnostic",
        getAttribLocation:()=>0, getUniformLocation:(_p:unknown,name:string)=>name, createBuffer:()=>({}), bindBuffer(){}, bufferData(){},
        isContextLost:()=>false, getParameter:()=>4096, viewport(){}, useProgram(){}, enableVertexAttribArray(){},
        vertexAttribPointer(){}, uniform2f(name:string,x:number,y:number){if(name==="u_pointer")pointerUniforms.push([x,y]);}, uniform1f(){}, drawArrays(){counts.draw++;},
        deleteShader(){if(failDelete)throw Error("delete");counts.deletedShader++;}, deleteProgram(){counts.deletedProgram++;},
        deleteBuffer(){counts.deletedBuffer++;}, getExtension:(name:string)=>name==="KHR_parallel_shader_compile"?(parallel?{COMPLETION_STATUS_KHR:99}:null):({loseContext(){counts.lost++;}})
    };
    const document = Object.assign(new EventTarget(), {
        hidden:false,
        defaultView:Object.assign(new EventTarget(),{devicePixelRatio:2, requestAnimationFrame(cb:FrameRequestCallback){frames.set(++next,cb);return next;},cancelAnimationFrame(id:number){frames.delete(id);}}),
        createElement:()=>canvas
    });
    const host = Object.assign(new EventTarget(), {
        ownerDocument:document, isConnected:true, children:new Set(), contains(value:unknown){return value===host;},
        getBoundingClientRect:()=>{ geometryReads++; return {width:100,height:80,left:0,top:0}; },
        appendChild(value:unknown){host.children.add(value);}
    });
    const errors:unknown[]=[];
    const rendering = createThemeRendering(error=>errors.push(error));
    rendering.start();
    const context = { root:host as unknown as HTMLElement, surface:"dashboard" as const, graphics:graphicsQualityPolicy("3"), reducedMotion:false };
    const mount = (reducedMotion=false, options: Partial<Parameters<typeof mountShaderLayer>[2]> = {}) => rendering.attach(ctx=>mountShaderLayer(ctx,context.root,{fragmentSource:"void main(){}",onFallback:error=>errors.push(error),...options}),{...context,reducedMotion});
    function tick(now=100){const entries=[...frames];frames.clear();for(const [,cb] of entries)cb(now);}
    return {counts,frames,canvas,host,document,errors,rendering,mount,tick,pointerUniforms,get geometryReads(){return geometryReads;},get contextAttributes(){return contextAttributes;},setAvailable(v:boolean){available=v;},setCompile(v:boolean){compile=v;},setLink(v:boolean){link=v;},setFailDelete(v:boolean){failDelete=v;},setParallel(v:boolean){parallel=v;},setCompleted(v:boolean){completed=v;},get statusReads(){return statusReads;}};
}
{
    const f=fixture();const dispose=f.mount();
    assert.equal(f.host.children.size,1); assert.equal(f.frames.size,1);
    f.tick();assert.equal(f.counts.draw,1);assert.equal(f.frames.size,1);
    f.document.hidden=true;f.document.dispatchEvent(new Event("visibilitychange"));assert.equal(f.frames.size,0);
    f.document.hidden=false;f.document.dispatchEvent(new Event("visibilitychange"));assert.equal(f.frames.size,1);
    dispose();dispose();assert.equal(f.frames.size,0);assert.equal(f.host.children.size,0);
    assert.deepEqual(f.counts,{draw:1,deletedShader:2,deletedProgram:1,deletedBuffer:1,lost:1});
    f.rendering.stop();assert.equal(f.errors.length,0);
}
{
    const f=fixture();f.mount(true);f.tick();assert.equal(f.counts.draw,1);assert.equal(f.frames.size,0);
    f.rendering.stop();assert.equal(f.host.children.size,0);
}
for(const mode of ["unavailable","compile","link","context-lost"]){
    const f=fixture();
    if(mode==="unavailable")f.setAvailable(false);
    if(mode==="compile")f.setCompile(false);
    if(mode==="link")f.setLink(false);
    f.mount();
    if(mode==="context-lost")f.canvas.dispatchEvent(new Event("webglcontextlost",{cancelable:true}));
    assert.equal(f.errors.length,1,mode);assert.equal(f.frames.size,0,mode);assert.equal(f.host.children.size,0,mode);
    if(mode==="compile") assert.match(String(f.errors[0]),/fixture compiler diagnostic/);
    if(mode==="link") assert.match(String(f.errors[0]),/fixture linker diagnostic/);
    f.rendering.stop();assert.equal(f.errors.length,1,mode);
}
console.log("QuestUI shader layer: framebuffer budget, motion, visibility, fallback and cleanup PASS");

{
    const f=fixture();
    f.mount();
    f.setFailDelete(true);
    assert.throws(f.rendering.stop,/cleanup incomplete/);
    assert.equal(f.host.children.size,0);
    assert.equal(f.frames.size,0);
    assert.equal(f.counts.deletedBuffer,1);
    assert.equal(f.counts.deletedProgram,1);
    f.setFailDelete(false);
    f.rendering.stop();
    assert.equal(f.counts.deletedShader,2);
    assert.equal(f.counts.deletedBuffer,1);
    assert.equal(f.counts.deletedProgram,1);
}
{
    const f=fixture();
    f.mount(true);
    f.tick();
    f.document.defaultView.dispatchEvent(new Event("resize"));
    assert.equal(f.frames.size,1);
    f.tick();assert.equal(f.counts.draw,2);assert.equal(f.frames.size,0);
    f.rendering.stop();
    f.document.defaultView.dispatchEvent(new Event("resize"));
    assert.equal(f.frames.size,0);
}

{
    const f=fixture();
    let invalidate=()=>{}, disposed=0, frames=0;
    f.mount(false,{profile:"ultra",setup(_gl,_program,refresh,defer){
        invalidate=refresh;
        defer(()=>disposed++);
        return frame=>{ assert.equal(frame.width,200); frames++; };
    }});
    assert.equal(f.contextAttributes?.powerPreference,"high-performance");
    f.tick();f.tick();f.tick();
    assert.equal(frames,3);assert.equal(f.geometryReads,1);
    invalidate();f.tick();assert.equal(f.geometryReads,2);
    f.rendering.stop();assert.equal(disposed,1);
    invalidate();assert.equal(f.frames.size,0);
}
{
    const f=fixture();
    let invalidate=()=>{}, disposed=0;
    f.mount(true,{profile:"ultra",setup(_gl,_program,refresh,defer){
        invalidate=refresh;defer(()=>disposed++);return ()=>{};
    }});
    f.tick();assert.equal(f.frames.size,0);
    invalidate();invalidate();assert.equal(f.frames.size,1);
    f.tick();assert.equal(f.frames.size,0);
    f.canvas.dispatchEvent(new Event("webglcontextlost",{cancelable:true}));
    assert.equal(disposed,1);invalidate();assert.equal(f.frames.size,0);
    f.rendering.stop();assert.equal(disposed,1);
}

{
    const f=fixture();f.mount(false,{profile:"ultra"});f.tick(100);
    const move=Object.assign(new Event("pointermove"),{clientX:100,clientY:40});
    f.host.dispatchEvent(move);f.tick(116);
    const first=f.pointerUniforms.at(-1)![0];
    assert.ok(first>.5&&first<1,"Ultra reflection must ease toward the pointer");
    f.tick(132);const second=f.pointerUniforms.at(-1)![0];assert.ok(second>first&&second<1);
    f.host.dispatchEvent(new Event("pointerleave"));f.tick(148);assert.ok(f.pointerUniforms.at(-1)![0]<second);
    f.rendering.stop();
}
{
    const f=fixture();f.mount(true,{profile:"ultra"});f.tick(100);
    f.host.dispatchEvent(Object.assign(new Event("pointermove"),{clientX:100,clientY:40}));
    assert.deepEqual(f.pointerUniforms,[[.5,.5]]);assert.equal(f.frames.size,0);
    f.rendering.stop();
}

{
    assert.deepEqual(readOpticalMaterial({ getPropertyValue: () => "" }), DEFAULT_OPTICAL_MATERIAL);
    const values: Record<string, string> = { "--quest-ui-optical-ior": "99", "--quest-ui-optical-thickness": "-1", "--quest-ui-optical-roughness": "NaN", "--quest-ui-optical-absorption": "0" };
    assert.deepEqual(readOpticalMaterial({ getPropertyValue: name => values[name] ?? "" }), [2, 1, .22, 0]);
    const map = glassDisplacementMap(200, 100, 18);
    const pixel = (x: number, y: number) => [...map.pixels.slice((y * map.width + x) * 4, (y * map.width + x) * 4 + 4)];
    assert.deepEqual(pixel(100, 50), [128, 128, 128, 255]);
    assert.ok(pixel(0, 50)[0] > 220 && pixel(199, 50)[0] < 35);
    assert.ok(pixel(100, 0)[1] > 220 && pixel(100, 99)[1] < 35);
    const large = glassDisplacementMap(3840, 2160, 18);
    assert.equal(large.width, 512); assert.equal(large.height, 288);
    assert.throws(() => glassDisplacementMap(0, 10, 3), /geometry/);
    const noExtensions = { getExtension: () => null } as unknown as WebGLRenderingContext;
    assert.equal(createHdrField(noExtensions, {} as WebGLProgram, () => { throw Error("allocated without support"); }), null);
}

assert.deepEqual(fluidGrid(1920,1080),[512,288]);
assert.deepEqual(fluidGrid(0,1080),[0,0]);
assert.deepEqual(fluidSteps(0,STEP/2),{count:0,debt:STEP/2});
assert.equal(fluidSteps(STEP/2,STEP/2).count,1);
assert.equal(fluidSteps(0,10).count,4);
assert.equal(fluidSteps(0,NaN).count,0);

assert.equal(PRESSURE_ITERATIONS,24);

{
    const q=createStrokeQueue(),grid=[512,384] as const;
    q.move([.1,.1],grid);q.move([.2,.1],grid);q.move([.2,.2],grid);q.move([.1,.2],grid);
    assert.equal(q.size(),3);const path=q.drain();assert.ok(path[0].force[0]>0);assert.ok(path[1].force[1]>0);assert.ok(path[2].force[0]<0);assert.equal(q.size(),0);
    q.move([.3,.2],grid);q.leave();assert.equal(q.size(),1);
    q.move([.9,.9],grid);assert.equal(q.size(),1,"no phantom stroke across pointer re-entry");
    for(let i=0;i<10000;i++)q.move([i%2,.5],grid);
    assert.equal(q.size(),INPUT_CAP);
    const batch=q.drain();assert.equal(batch.length,INPUT_CAP);assert.equal(q.size(),0);
    const positions=new Float32Array(INPUT_CAP*4),forces=new Float32Array(INPUT_CAP*3);
    assert.equal(packStrokes(batch,positions,forces),INPUT_CAP);
    for(let i=0;i<INPUT_CAP;i++)assert.ok(Math.hypot(forces[i*3],forces[i*3+1])<=1.000001);
    assert.equal(packStrokes([{from:[0,0],to:[1,1],force:[NaN,1],strength:1}],positions,forces),0);
    assert.equal(packStrokes([{from:[-1,0],to:[2,1],force:[100,0],strength:2}],positions,forces),1);
    assert.deepEqual([...positions.slice(0,4)],[0,0,1,1]);assert.deepEqual([...forces.slice(0,3)],[1,0,1]);
    q.move([NaN,0],grid);q.clear();assert.equal(q.size(),0);assert.deepEqual(q.drain(),[]);
}

// Geometry-only displacement is neutral off-material and in flat lens cores.
{
    const source=new Uint8ClampedArray(12*8*4);
    for(let y=0;y<8;y++)for(let x=0;x<12;x++){
        const i=(y*12+x)*4;source[i+3]=255;
        if(x>=2&&x<=9&&y>=1&&y<=6){source[i]=Math.min(240,40+200*Math.min(x-2,9-x,y-1,6-y));source[i+1]=7;source[i+2]=255;}
    }
    const map=liquidDisplacementMap(source,12,8),at=(x:number,y:number)=>(y*12+x)*4;
    assert.equal(map.mask[at(0,0)+3],0);assert.equal(map.displacement[at(0,0)],128);
    assert.ok(map.mask[at(2,3)+3]>0);assert.ok(map.displacement[at(2,3)]>128);
    assert.ok(map.displacement[at(9,3)]<128);
    assert.equal(map.mask[at(5,3)+3],0);
    assert.throws(()=>liquidDisplacementMap(source,13,8));
}

{
    assert.equal(srgbLinear(0),0);assert.equal(srgbLinear(1),1);
    assert.ok(Math.abs(srgbLinear(.5)-.21404114)<1e-6);
    assert.equal(srgbLinear(NaN),0);
    const packed=new Float32Array(MAX_EMITTERS*12);
    const light={bounds:[10,10,4,4],clip:[0,0,20,20],energy:[3,0,2]} as const;
    assert.equal(packEmitters([light],packed),1);assert.equal(packed[8],3);
    assert.equal(packEmitters(Array.from({length:MAX_EMITTERS+10},()=>light),packed),MAX_EMITTERS);
    assert.equal(packEmitters([{...light,bounds:[NaN,0,1,1]},{...light,clip:[1,1,0,0]},{...light,bounds:[Number.MAX_VALUE,1,1,1]}],packed),0);
}

assert.equal(waveFade(0),1);assert.ok(Math.abs(waveFade(2.4)-1)<1e-6);assert.ok(Math.abs(waveFade(2.8)-.5)<1e-6);assert.equal(waveFade(3.2),0);assert.equal(waveFade(Infinity),0);

// Obstacles share the enclosing material identity, and never create fluid in
// another lens. Overlap gives rigid precedence over protected text.
{
    const w=24,h=18,data=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=(y*w+x)*4;data[i]=242;data[i+1]=x<12?1:2;data[i+2]=FLUID;data[i+3]=255;
    }
    const original=data.slice();
    const obstacles=[{id:1,x:4,y:4,w:9,h:7,r:2,kind:RIGID,clip:[0,0,24,18]},
        {id:1,x:1,y:2,w:7,h:6,r:0,kind:TEXT,clip:[2,3,24,18]}] as const;
    rasterSolids(data,w,h,1,1,obstacles);
    const at=(x:number,y:number)=>(y*w+x)*4;
    assert.equal(data[at(5,5)+2],RIGID);assert.equal(data[at(2,4)+2],TEXT);
    assert.equal(data[at(1,4)+2],FLUID);assert.equal(data[at(12,6)+2],FLUID);
    assert.equal(data[at(3,9)],original[at(3,9)]);assert.equal(data[at(5,5)+1],1);
    assert.equal(roundedDistance(5,5,0,0,10,10,5),-5);
    for(let i=0;i<data.length;i+=4){assert.equal(data[i],original[i],"solid occupancy must not emboss optical height");assert.equal(data[i+1],original[i+1]);assert.equal(data[i+3],255);}
}

{
    const f=fixture();let detached=0;
    f.mount(false,{validateFrames:true,onDetached:()=>detached++});
    f.host.isConnected=false;f.tick();
    assert.equal(detached,1);assert.equal(f.errors.length,0);assert.equal(f.frames.size,0);
    assert.equal(f.host.children.size,0);assert.equal(f.counts.lost,1);
    f.rendering.stop();assert.equal(f.counts.lost,1);
}
for(const edge of [1,3.5,5.5,7]){
    let previous=0;
    for(let i=0;i<=1000;i++){
        const p=bevelProfile(edge*i/1000,edge);
        assert.ok(p.height>=previous&&p.slope>=0&&p.slope<=.68&&p.coverage>=0&&p.coverage<=1);previous=p.height;
    }
    assert.equal(bevelProfile(0,edge).slope,0);assert.equal(bevelProfile(edge,edge).slope,0);
    assert.equal(bevelProfile(0,edge).coverage,0);
}

// Opt-in animation cadence does not alter any existing theme's render rate.
{
    const f=fixture();let active=true,invalidate=()=>{};
    f.mount(false,{profile:"ultra",animationFps:60,shouldAnimate:()=>active,setup(_gl,_program,refresh){invalidate=refresh;return ()=>{};}});
    for(let i=0;i<=240;i++)f.tick(i*1000/240);
    assert.ok(f.counts.draw>=60&&f.counts.draw<=61,"240 Hz host must render near 60 Hz");
    active=false;invalidate();f.tick(1004);
    assert.equal(f.frames.size,0,"idle animation sleeps");
    const count=f.counts.draw;
    invalidate();f.tick(1008);assert.equal(f.counts.draw,count+1,"idle invalidation renders immediately");
    assert.equal(f.frames.size,0);
    active=true;invalidate();f.tick(1012);assert.equal(f.frames.size,1);
    f.rendering.stop();assert.equal(f.frames.size,0);
}
{
    const f=fixture();f.mount(false,{profile:"ultra",animationFps:60});
    for(let i=0;i<=144;i++)f.tick(i*1000/144);
    assert.ok(f.counts.draw>=59&&f.counts.draw<=61,"144 Hz host retains fractional cadence");
    f.rendering.stop();
}

import { crtFieldSize, phosphorRetention, encodeLinearEmission, capturePhosphorTail, encodePhosphorTail, CRT_TAIL_HALF_LIFE } from "../../src/themes/terminal/ultra/phosphor";
import { supportsUltra } from "../../src/dashboard/graphicsLogic";

assert.equal(supportsUltra("terminal"), true);
assert.deepEqual(crtFieldSize(820, 410), [384, 192]);
assert.deepEqual(crtFieldSize(0, 100), [0, 0]);
assert.deepEqual(crtFieldSize(Infinity, 100), [0, 0]);
assert.equal(phosphorRetention(0), 1);
assert.equal(phosphorRetention(CRT_TAIL_HALF_LIFE), .5);
assert.equal(phosphorRetention(CRT_TAIL_HALF_LIFE * 3), .125);
assert.equal(phosphorRetention(NaN), 0);
assert.ok(Math.abs(phosphorRetention(.016) * phosphorRetention(.034) - phosphorRetention(.05)) < 1e-12);
const crtInput = new Uint8ClampedArray([255, 128, 0, 255, 0, 0, 255, 255]);
const crtCurrent = new Uint8Array(8), crtHistory = new Float32Array(8), crtUpload = new Uint8Array(8);
const dark = new Uint8Array(8);
encodeLinearEmission(crtInput, crtCurrent);
assert.deepEqual([...crtCurrent], [255, 55, 0, 255, 0, 0, 255, 255]);
capturePhosphorTail(crtHistory, crtCurrent, 0);
assert.equal(encodePhosphorTail(crtHistory, crtCurrent, crtUpload), false);
assert.deepEqual(crtUpload, crtCurrent);
capturePhosphorTail(crtHistory, dark, CRT_TAIL_HALF_LIFE);
assert.equal(encodePhosphorTail(crtHistory, dark, crtUpload), true);
assert.deepEqual([...crtUpload], [128, 28, 0, 255, 0, 0, 128, 255]);
for (let i = 0; i < 100; i++) capturePhosphorTail(crtHistory, crtCurrent, .01);
encodePhosphorTail(crtHistory, crtCurrent, crtUpload);
assert.deepEqual(crtUpload, crtCurrent, "stationary excitation must not accumulate");
for (let i = 0; i < 100; i++) capturePhosphorTail(crtHistory, dark, .033);
assert.equal(encodePhosphorTail(crtHistory, dark, crtUpload), false, "quantization must not trap a residual");
assert.throws(() => capturePhosphorTail(new Float32Array(1), crtCurrent, 0), /Invalid/);
console.log("Terminal Ultra: bounded linear emission and frame-independent phosphor tail PASS");

import { createInterferenceLottery, interferenceKind, interferenceEnvelope, interferenceHover } from "../../src/themes/terminal/ultra/interference";

assert.deepEqual([0,.549999,.55,.749999,.75,.869999,.87,.949999,.95,.989999,.99,1].map(interferenceKind),[0,0,1,1,2,2,3,3,4,4,5,5]);
for (const [roll,kind] of [[.60,1],[.80,2],[.90,3],[.97,4],[.995,5]] as const) {
    const values=[0,roll,0,.4,.5,.5,.5,.5,.5,.5,.5];
    let draws=0;
    const lottery=createInterferenceLottery(()=>{draws++;return values.shift()??.5;});
    assert.equal(lottery.update(0),null);
    for(let i=1;i<300;i++)assert.equal(lottery.update(i/100),null);
    assert.equal(draws,1,"quiet frames must not roll again");
    const event=lottery.update(3)!;
    assert.equal(event.kind,kind);
    assert.ok(event.x>=0&&event.x<=1&&event.y>=0&&event.y<=1);
    assert.ok(event.duration>=.35&&event.duration<=.95&&event.strength<=1);
    assert.equal(interferenceEnvelope(event,3),0);
    assert.ok(interferenceEnvelope(event,3+event.duration*.5)>.6);
    assert.equal(interferenceEnvelope(event,3+event.duration),0);
    const before=draws;
    assert.equal(lottery.update(3+event.duration*.5),event);
    assert.equal(lottery.update(3+event.duration+.001),null);
    assert.equal(draws,before,"active/finished event must not spawn another");
    lottery.reset();
    assert.equal(lottery.update(200),null,"reset must not replay past rolls");
    assert.equal(lottery.update(201),null);
}
{
    const lottery=createInterferenceLottery(()=>0);
    assert.equal(lottery.update(0),null);
    assert.equal(lottery.update(3),null,"quiet outcome");
    assert.equal(lottery.update(10000),null,"long gap must not replay missed lotteries");
    assert.equal(lottery.update(-1),null,"clock rollback starts a new quiet interval");
}
assert.equal(interferenceHover(0,false,.016),0);
assert.ok(interferenceHover(0,true,.05)>.5);
assert.ok(interferenceHover(1,false,.1)<.5);
assert.equal(interferenceHover(0,true,NaN),0);
console.log("Terminal Ultra: weighted interference, bounded envelope, no catch-up and hover easing PASS");

import { artworkDisplacement } from "../../src/themes/terminal/ultra/artworkInterference";
{
    const e={kind:3 as const,x:.5,y:.5,width:120,height:9,seed:23,direction:1,strength:1,start:0,duration:.4};
    assert.equal(artworkDisplacement(e,0),0);
    assert.equal(artworkDisplacement(e,.4),0);
    assert.ok(artworkDisplacement(e,.09)>8);
    assert.ok(artworkDisplacement({...e,direction:-1},.09)<-8);
    for(let i=0;i<=1000;i++)assert.ok(Math.abs(artworkDisplacement(e,i*.0004))<=54);
}

import { rasterAnalogPanorama } from "../../src/themes/terminal/ultra/analogRaster";
import { rasterTerminalPanorama } from "../../src/themes/terminal/panoramaRaster";
import { TERMINAL_ARTWORK_SIZES } from "../../src/themes/terminal/pixelArtwork";
{
    const side = TERMINAL_ARTWORK_SIZES.dashboard;
    const white = new Uint8ClampedArray(side*side*4).fill(255);
    const analog = rasterAnalogPanorama(white);
    const max = rasterTerminalPanorama(white);
    assert.equal(analog.length, 896*128*4);
    assert.deepEqual(analog,rasterAnalogPanorama(white),"analog raster must be deterministic");
    assert.notDeepEqual(analog,max,"Ultra must replace the source raster rather than tint Max");
    const p = (x:number,y:number) => (y*896+x)*4;
    assert.ok(analog[p(0,1)]>analog[p(0,1)+1],"red phosphor slot");
    assert.ok(analog[p(2,1)+1]>analog[p(2,1)],"green phosphor slot");
    assert.ok(analog[p(4,1)+2]>analog[p(4,1)],"blue phosphor slot");
    assert.equal(analog[p(6,1)+3],0,"inter-slot gap");
    assert.ok(analog[p(0,1)+3]>analog[p(0,0)+3],"beam intensity");
    assert.notEqual(analog[p(6,5)+3],0,"slot row staggering");
    assert.equal(rasterAnalogPanorama(new Uint8ClampedArray(white.length)).some(Boolean),false);
    assert.throws(()=>rasterAnalogPanorama(new Uint8ClampedArray(3)),RangeError);
}

{
    const f=fixture();f.setParallel(true);
    const dispose=f.mount(false,{profile:"ultra"});
    assert.equal(f.statusReads,0,"initialization must not synchronously query shader status");
    assert.equal(f.host.children.size,0);
    f.tick(1);assert.equal(f.statusReads,0);assert.equal(f.frames.size,1);
    f.setCompleted(true);f.tick(2);
    assert.equal(f.statusReads,1);assert.equal(f.host.children.size,1);
    f.tick(3);assert.equal(f.counts.draw,1);
    dispose();assert.equal(f.frames.size,0);
}
{
    const f=fixture();f.setParallel(true);const dispose=f.mount(false,{profile:"ultra"});
    dispose();f.tick();assert.equal(f.statusReads,0);assert.equal(f.host.children.size,0);assert.equal(f.frames.size,0);
}
{
    const f=fixture();let mounts=0,closes=0;
    const win=f.document.defaultView;
    const close=afterSurfacePaint(win,()=>{mounts++;return ()=>{closes++;};});
    f.tick(1);assert.equal(mounts,0);f.tick(2);assert.equal(mounts,1);
    close();close();assert.equal(closes,1);
    const cancel=afterSurfacePaint(win,()=>{mounts++;});f.tick(3);cancel();f.tick(4);
    assert.equal(mounts,1);assert.equal(f.frames.size,0);
    const reentrant=afterSurfacePaint(win,()=>{mounts++;reentrant();return ()=>{closes++;};});
    f.tick(5);f.tick(6);reentrant();
    assert.equal(mounts,2);assert.equal(closes,2,"mount canceled synchronously must still release its acquired resource");
}
console.log("Ultra deferred mount and non-blocking shader completion lifecycle PASS");

void (async () => {
    const { createOffscreenWorker } = workerModule;
    const g = globalThis as unknown as Record<string, unknown>;
    const oldWorker = g.Worker, oldCanvas = g.OffscreenCanvas;
    const instances: MockWorker[] = [];
    class MockWorker {
        onmessage?: (event: { data: { id: number; value?: number } }) => void;
        onerror?: (event: { preventDefault(): void }) => void;
        onmessageerror?: () => void;
        terminated = false;
        messages: { id: number; input: number }[] = [];
        constructor() { instances.push(this); }
        postMessage(message: { id: number; input: number }) { this.messages.push(message); }
        terminate() { this.terminated = true; }
        reply(index: number, value: number) { this.onmessage?.({ data: { id: this.messages[index].id, value } }); }
    }
    try {
        g.Worker = MockWorker; g.OffscreenCanvas = class {};
        assert.throws(()=>createOffscreenWorker<number,number>("",NaN),/capacity/);
        assert.throws(()=>createOffscreenWorker<number,number>("",0),/capacity/);
        const backend = createOffscreenWorker<number, number>("", 2);
        const a = new AbortController(), b = new AbortController();
        const one = backend.request(1, a.signal), two = backend.request(2, b.signal);
        assert.equal(instances.length, 1);
        assert.equal(await backend.request(3, b.signal), undefined);
        a.abort(); assert.equal(await one, undefined);
        assert.equal(await backend.request(4, b.signal), undefined, "cancelled queued work still occupies its worker slot");
        instances[0].reply(0, 1); instances[0].reply(1, 2);
        assert.equal(await two, 2);
        const three = backend.request(3, b.signal);
        backend.stop(); assert.equal(await three, undefined); assert.ok(instances[0].terminated);
        const four = backend.request(4, b.signal);
        instances[1].onerror?.({ preventDefault() {} });
        assert.equal(await four, undefined); assert.ok(instances[1].terminated);
        assert.equal(backend.available(), false);
        backend.stop();
        const malformed=backend.request(5,b.signal);
        instances[2].onmessage?.({data:null as unknown as {id:number}});
        assert.equal(await malformed,undefined);assert.ok(instances[2].terminated);
        assert.equal(backend.available(),false);
        backend.stop();
    } finally {
        if (oldWorker === undefined) delete g.Worker; else g.Worker = oldWorker;
        if (oldCanvas === undefined) delete g.OffscreenCanvas; else g.OffscreenCanvas = oldCanvas;
    }
    console.log("Offscreen artwork worker: bounded queue, cancellation, fallback and teardown PASS");
})().catch(error => { console.error(error); process.exitCode = 1; });

{
    let reads=0,styles=0,parents=0;
    const card={} as Element;
    const node={getBoundingClientRect(){reads++;return {width:100};},closest(){parents++;return card;}} as unknown as Element;
    const root={ownerDocument:{defaultView:{getComputedStyle(){styles++;return {};}}},querySelector(){return null;}} as unknown as HTMLElement;
    const first=createGlassPaintSnapshot(root);
    for(let i=0;i<10;i++){assert.equal(first.rect(node).width,100);first.style(node);assert.equal(first.card(node),card);}
    assert.deepEqual([reads,styles,parents],[1,1,1]);
    const second=createGlassPaintSnapshot(root);
    second.rect(node);second.style(node);second.card(node);
    assert.deepEqual([reads,styles,parents],[2,2,2],"next paint must sample new layout/style");
}
console.log("Default Ultra per-paint layout/style deduplication PASS");

{
    // The flat-core fast path must be numerically identical to the original SDF.
    for(const radius of [0,1,3.5,12,25])for(let y=-5;y<60;y+=.625)for(let x=-5;x<90;x+=.625){
        const qx=Math.abs(x-1.25-80/2)-80/2+radius;
        const qy=Math.abs(y-2.5-50/2)-50/2+radius;
        const reference=Math.hypot(Math.max(qx,0),Math.max(qy,0))+Math.min(Math.max(qx,qy),0)-radius;
        assert.ok(roundedDistance(x,y,1.25,2.5,80,50,radius)===reference);
    }
}
console.log("Liquid flat-core SDF matches original distance exactly");

{
    const f=fixture();f.setParallel(true);
    let setup=0;
    const extra={vertex:"aux vertex",fragment:"aux fragment"};
    const close=f.mount(false,{profile:"ultra",auxiliaryShaders:[extra],setup(_gl,_program,_invalidate,_defer,prepared){
        setup++;assert.ok(prepared(extra.fragment,extra.vertex));assert.equal(prepared("missing",extra.vertex),undefined);
        return ()=>{};
    }});
    assert.equal(f.statusReads,0);f.tick(1);assert.equal(setup,0);
    f.setCompleted(true);f.tick(2);assert.equal(setup,1);assert.equal(f.statusReads,2);
    close();assert.equal(f.counts.deletedProgram,2);assert.equal(f.counts.deletedShader,4);
}
console.log("Auxiliary shader parallel compile and lifecycle PASS");

{
    const f=fixture();f.setParallel(true);
    f.mount(false,{profile:"ultra",auxiliaryShaders:[{vertex:"shared",fragment:"one"},{vertex:"shared",fragment:"two"}]});
    f.setCompleted(true);f.tick(1);f.rendering.stop();
    assert.equal(f.counts.deletedProgram,3);assert.equal(f.counts.deletedShader,5,"share identical auxiliary vertex shaders within one context");
}

{
    const f=fixture();f.mount(false,{profile:"ultra"});f.tick(100);
    for(let i=0;i<1000;i++)f.host.dispatchEvent(Object.assign(new Event("pointermove"),{clientX:i%101,clientY:40}));
    assert.equal(f.geometryReads,1,"pointer events must not force layout");
    f.tick(116);assert.equal(f.geometryReads,2,"one geometry read for the final pointer sample");
    f.tick(132);assert.equal(f.geometryReads,2);
    f.rendering.stop();
}
console.log("High-rate pointer events coalesced at render cadence PASS");

assert.deepEqual(summarizeFrameSamples([10,20,30,40],[1,2,4,8,16]),{samples:5,fps:40,p95FrameMs:40,p95CpuSubmitMs:16});
assert.deepEqual(summarizeFrameSamples([],[]),{samples:0,fps:null,p95FrameMs:null,p95CpuSubmitMs:null});

{
    const f = fixture();
    let released = 0;
    f.mount(false, {
        profile: "ultra",
        setup(_gl, _program, _invalidate, defer) {
            defer(() => released++);
            // A synchronous host callback can clear the surface while the
            // setup function is still on the stack.
            f.rendering.clear();
            defer(() => released++);
            return () => { throw Error("cancelled renderer drew a frame"); };
        }
    });
    assert.equal(released, 2);
    assert.equal(f.host.children.size, 0, "cancelled setup must not reattach its canvas");
    assert.equal(f.frames.size, 0);
    assert.equal(f.counts.deletedProgram, 1);
    assert.equal(f.counts.lost, 1);
    f.rendering.stop();
    assert.equal(released, 2);
    assert.equal(f.errors.length, 0);
}
{
    const f = fixture();
    f.mount(false, {
        setup() { return () => f.rendering.clear(); }
    });
    f.tick();
    assert.equal(f.counts.draw, 0, "a cancelled beforeDraw must not submit to a lost context");
    assert.equal(f.frames.size, 0);
    assert.equal(f.host.children.size, 0);
    assert.equal(f.errors.length, 0);
    f.rendering.stop();
}
{
    const f = fixture();
    let attempts = 0;
    f.mount(false, {
        setup(_gl, _program, _invalidate, defer) {
            f.rendering.clear();
            defer(() => { if (++attempts < 2) throw Error("retry late cleanup"); });
            return () => {};
        }
    });
    assert.equal(f.host.children.size, 0);
    f.rendering.stop();
    assert.equal(attempts, 2, "late cleanup failure must retain a retry owner");
}
console.log("QuestUI shader synchronous cancellation regression - PASS");
