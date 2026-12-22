import { foldedSheet, stackedSheet, type Recipe, type EndFold, type Face, type PaperLayerFace } from "./geometry";
import { PAPER_FRAGMENT, PAPER_VERTEX } from "./paperShader";
import { buildPaperMesh } from "./paperMesh";
import { createLandscapeGpu } from "./landscapeGpu";
import type { OrigamiAnimal } from "../scene";

/** One scratch GPU context per dashboard. Present synchronously into DOM-local
 * canvases; this path deliberately measures copy cost before adopting a worker. */
export interface InnerPaper { readonly recipe: Recipe; readonly pigment: readonly [number,number,number]; readonly inset: number; }
export function createPaperGpu(doc: Document, defer: (dispose: () => void) => void, onLost: () => void) {
    const canvas=doc.createElement("canvas");
    const gl=canvas.getContext("webgl2",{alpha:true,antialias:true,depth:true,premultipliedAlpha:false,preserveDrawingBuffer:false,powerPreference:"high-performance",failIfMajorPerformanceCaveat:true});
    if(!gl) throw Error("Origami WebGL2 unavailable.");
    defer(()=>gl.getExtension("WEBGL_lose_context")?.loseContext());
    const lost=(e: Event)=>{e.preventDefault();onLost();};
    canvas.addEventListener("webglcontextlost",lost);
    defer(()=>canvas.removeEventListener("webglcontextlost",lost));
    function shader(type: number,source: string){
        const s=gl!.createShader(type); if(!s)throw Error("Origami shader allocation.");
        defer(()=>gl!.deleteShader(s));
        gl!.shaderSource(s,source);gl!.compileShader(s);
        if(!gl!.getShaderParameter(s,gl!.COMPILE_STATUS))throw Error(gl!.getShaderInfoLog(s)??"Origami shader compile.");
        return s;
    }
    const program=gl.createProgram();
    if(!program)throw Error("Origami program allocation.");
    defer(()=>gl.deleteProgram(program));
    gl.attachShader(program,shader(gl.VERTEX_SHADER,PAPER_VERTEX));
    gl.attachShader(program,shader(gl.FRAGMENT_SHADER,PAPER_FRAGMENT));gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)??"Origami shader link.");
    const buffer=gl.createBuffer(),vao=gl.createVertexArray();
    if(buffer)defer(()=>gl.deleteBuffer(buffer));
    if(vao)defer(()=>gl.deleteVertexArray(vao));
    if(!buffer||!vao)throw Error("Origami buffer allocation.");
    const depthScale=gl.getUniformLocation(program,"u_depthScale"),size=gl.getUniformLocation(program,"u_size"),light=gl.getUniformLocation(program,"u_light"),flaps=gl.getUniformLocation(program,"u_occluders[0]"),count=gl.getUniformLocation(program,"u_count"),pigment=gl.getUniformLocation(program,"u_pigment"),overlay=gl.getUniformLocation(program,"u_overlay"),overlayStrength=gl.getUniformLocation(program,"u_overlayStrength"),childPigment=gl.getUniformLocation(program,"u_childPigment");
    if(!depthScale||!size||!light||!flaps||!count||!pigment||!overlay||!overlayStrength||!childPigment)throw Error("Origami shader uniform missing.");
    const max=Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),gl.getParameter(gl.MAX_TEXTURE_SIZE),8192);
    const view=gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    // Transverse folds add central faces; keep a bounded reusable vertex buffer.
    const vertices=new Float32Array(512*3*15),occluders=new Float32Array(192*3);
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,vertices.byteLength,gl.DYNAMIC_DRAW);
    for(const [i,n,offset] of [[0,3,0],[1,3,12],[2,2,24],[3,1,32],[4,1,36],[5,1,40],[6,3,44],[7,1,56]]){
        gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,60,offset);
    }
    let capacityWidth=0,capacityHeight=0;
    function reserve(target:HTMLCanvasElement,w:number,h:number,dpr:number):readonly [number,number]{
        const pw=Math.ceil(w*dpr),ph=Math.ceil(h*dpr);
        if(!Number.isSafeInteger(pw)||!Number.isSafeInteger(ph)||pw<1||ph<1||pw>Math.min(max,view[0])||ph>Math.min(max,view[1])||pw*ph>16_777_216)throw Error("Origami native framebuffer exceeds safety limit.");
        // Reuse the scratch framebuffer across different-sized surfaces.
        // If the combined high-water marks would exceed the pixel cap, reset to this safe target.
        let cw=Math.max(capacityWidth,pw),ch=Math.max(capacityHeight,ph);
        if(cw*ch>16_777_216){cw=pw;ch=ph;}
        if(capacityWidth!==cw||capacityHeight!==ch){canvas.width=cw;canvas.height=ch;capacityWidth=cw;capacityHeight=ch;}
        if(target.width!==pw)target.width=pw;if(target.height!==ph)target.height=ph;
        return [pw,ph];
    }
    function present(target: HTMLCanvasElement,ctx: CanvasRenderingContext2D,w:number,h:number,dpr:number,faces: readonly PaperLayerFace[],lx:number,ly:number,material: readonly [number,number,number],neutralOverlay: boolean,child:readonly [number,number,number],strength=1){
        if(gl!.isContextLost())throw Error("Origami context lost.");
        const [pw,ph]=reserve(target,w,h,dpr);
        if(faces.length>64)throw Error("Origami mesh exceeds bounded face capacity.");
        const renderFaces=buildPaperMesh(faces,neutralOverlay?.26:.32);
        if(renderFaces.length>512)throw Error("Origami edge geometry exceeds bounded face capacity.");
        let offset=0,flapCount=0;occluders.fill(0);
        for(const {face,layer,distances,edge} of renderFaces){
            const id=edge?-1:flapCount++;
            for(let i=0;i<3;i++){
                const v=face.vertices[i];
                vertices.set([...v.position,...face.normal,...v.uv,face.corner??-1,id,layer,...distances[i],edge?1:0],offset);offset+=15;
                if(id>=0)occluders.set(v.position,id*9+i*3);
            }
        }
        gl!.viewport(0,capacityHeight-ph,pw,ph);gl!.enable(gl!.SCISSOR_TEST);gl!.scissor(0,capacityHeight-ph,pw,ph);gl!.enable(gl!.DEPTH_TEST);gl!.depthFunc(gl!.LEQUAL);
        gl!.disable(gl!.CULL_FACE);gl!.disable(gl!.BLEND);
        gl!.clearColor(0,0,0,0);gl!.clearDepth(1);gl!.clear(gl!.COLOR_BUFFER_BIT|gl!.DEPTH_BUFFER_BIT);
        gl!.useProgram(program);gl!.bindVertexArray(vao);gl!.bindBuffer(gl!.ARRAY_BUFFER,buffer);
        gl!.bufferSubData(gl!.ARRAY_BUFFER,0,vertices.subarray(0,offset));
        gl!.uniform2f(size,w,h);gl!.uniform1f(depthScale,Math.max(1,...faces.flatMap(({face})=>face.vertices.map(v=>Math.abs(v.position[2])+1))));gl!.uniform3f(light,lx,ly,0.86);
        gl!.uniform3fv(flaps,occluders);gl!.uniform1i(count,flapCount);gl!.uniform3f(pigment,...material);gl!.uniform3f(childPigment,...child);gl!.uniform1i(overlay,neutralOverlay?1:0);gl!.uniform1f(overlayStrength,strength);
        gl!.drawArrays(gl!.TRIANGLES,0,offset/15);
        // Copy before returning control to the browser; no readPixels or getError in the loop.
        ctx.clearRect(0,0,pw,ph);ctx.drawImage(canvas,0,0,pw,ph,0,0,pw,ph);
    }
    function draw(target:HTMLCanvasElement,ctx:CanvasRenderingContext2D,w:number,h:number,dpr:number,recipe:Recipe,lx:number,ly:number,material:readonly [number,number,number],neutralOverlay:boolean,end?:EndFold,inner?:InnerPaper){
        const faces=inner?stackedSheet(w,h,recipe,inner.recipe,inner.inset):foldedSheet(w,h,recipe,end).map(face=>({face,layer:0 as const}));
        present(target,ctx,w,h,dpr,faces,lx,ly,material,neutralOverlay,inner?.pigment??material);
    }
    // Identical resting stock is already presented at native resolution in a
    // live card. Reuse it without a second shader draw or any extra raster cache.
    // Never reuse a moving pose, resized raster or released canvas.
    const reliefKeys=new WeakMap<HTMLCanvasElement,string>();
    const reliefSources=new Map<string,HTMLCanvasElement>();
    function forgetRelief(target:HTMLCanvasElement){
        const key=reliefKeys.get(target);
        if(key!==undefined&&reliefSources.get(key)===target)reliefSources.delete(key);
        reliefKeys.delete(target);
    }
    defer(()=>reliefSources.clear());
    function drawCardRelief(target:HTMLCanvasElement,ctx:CanvasRenderingContext2D,w:number,h:number,dpr:number,recipe:Recipe,resting:boolean){
        const pw=Math.ceil(w*dpr),ph=Math.ceil(h*dpr);
        const key=resting?JSON.stringify([w,h,dpr,recipe.map(f=>[f.size,f.angle])]):undefined;
        if(key!==undefined&&reliefKeys.get(target)===key&&target.width===pw&&target.height===ph)return;
        forgetRelief(target);
        if(key!==undefined){
            const source=reliefSources.get(key);
            if(source&&source!==target&&reliefKeys.get(source)===key&&source.width===pw&&source.height===ph){
                if(target.width!==pw)target.width=pw;
                if(target.height!==ph)target.height=ph;
                ctx.clearRect(0,0,pw,ph);ctx.drawImage(source,0,0);
                reliefKeys.set(target,key);
                return;
            }
        }
        draw(target,ctx,w,h,dpr,recipe,-.45,-.55,[1,.88,.73],true);
        if(key!==undefined){
            if(reliefSources.size>=16)reliefSources.delete(reliefSources.keys().next().value!);
            reliefKeys.set(target,key);reliefSources.set(key,target);
        }
    }
    function drawModel(target:HTMLCanvasElement,ctx:CanvasRenderingContext2D,w:number,h:number,dpr:number,mesh:readonly Face[],material:readonly [number,number,number],lx=-.45,ly=-.55){
        present(target,ctx,w,h,dpr,mesh.map(face=>({face,layer:0 as const})),lx,ly,material,false,material);
    }
    function drawRelief(target:HTMLCanvasElement,ctx:CanvasRenderingContext2D,w:number,h:number,dpr:number,mesh:readonly Face[],strength:number){
        const white=[1,1,1] as const;
        present(target,ctx,w,h,dpr,mesh.map(face=>({face,layer:0 as const})),-.45,-.55,white,true,white,strength);
    }
    let landscape:ReturnType<typeof createLandscapeGpu>|undefined;
    function drawLandscape(target:HTMLCanvasElement,ctx:CanvasRenderingContext2D,name:OrigamiAnimal,w:number,h:number,dpr:number,hinges:readonly [number,number,number]){
        if(gl!.isContextLost())throw Error("Origami context lost.");
        const [pw,ph]=reserve(target,w,h,dpr);
        landscape??=createLandscapeGpu(gl!,defer);
        landscape.draw(name,w,h,dpr,pw,ph,capacityHeight,hinges);
        ctx.clearRect(0,0,pw,ph);ctx.drawImage(canvas,0,0,pw,ph,0,0,pw,ph);
    }
    return {draw,drawModel,drawRelief,drawLandscape,drawCardRelief,forgetRelief};
}
