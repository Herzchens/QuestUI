import { mountShaderLayer } from "../../../graphics/shaderLayer";
import type { ThemeRenderContext } from "../../rendering";
import { createLensField } from "./lensField";
import { LIQUID_LENS_SHADER } from "./lensShader";
import { createFluidSurface, fluidGrid, fluidSteps, waveFade, FLUID_STEP, FLUID_VERTEX, REMAP } from "./physics";
import { createLiquidRadiance } from "./lighting";
import { createStrokeQueue, type Point } from "./input";
import { createLiquidBackdrop } from "./backdrop";
import { createLiquidDiagnostics } from "./diagnostics";
import { createOpticalField, NORMAL_FIELD } from "./opticalField";
import { DIVERGENCE, JACOBI, PROJECT, QUAD_VERTEX } from "./projection";
import { SPLAT_VERTEX, SPLAT_FRAGMENT } from "./hdrLighting";
import { mountLiquidPortals } from "./portals";

export function renderLiquidUltra(context: ThemeRenderContext) {
    if (context.surface !== "dashboard" || context.signal.aborted) return;
    renderLiquidSurface(context,false);
}
function renderLiquidSurface(context:ThemeRenderContext,portal:boolean){
    if(context.signal.aborted)return;
    const root = context.root, win = root.ownerDocument.defaultView;
    if (!win) return;
    if(portal){
        if(win.getComputedStyle(root).position==="static")root.dataset.questuiLiquidPortalHost="relative";
        context.defer(()=>{delete root.dataset.questuiLiquidPortalHost;});
    }
    root.dataset.questuiLiquidRenderer = "initializing";
    context.defer(() => { delete root.dataset.questuiLiquidRenderer; delete root.dataset.questuiLiquidStatus; delete root.dataset.questuiLiquidError; });
    const transparency=win.matchMedia("(prefers-reduced-transparency: reduce)");
    if(transparency.matches)root.dataset.questuiLiquidRenderer="css";
    let ready=false, failed=false, stopPortals:(()=>void)|undefined;
    const syncTransparency=()=>{
        if(failed)return;
        root.dataset.questuiLiquidRenderer=transparency.matches?"css":ready?"webgl2":"initializing";
        root.dataset.questuiLiquidStatus=transparency.matches?"reduced-transparency":root.ownerDocument.hidden?"hidden":!ready?"initializing":context.reducedMotion?"static-reduced-motion":"active";
    };
    syncTransparency();
    root.ownerDocument.addEventListener("visibilitychange",syncTransparency);
    context.defer(()=>root.ownerDocument.removeEventListener("visibilitychange",syncTransparency));
    mountShaderLayer(context, root, {
        profile: "ultra",
        animationFps: 60,
        api: "webgl2",
        validateFrames: true,
        suspendWhen: transparency,
        canvasClass: "quest-ui-liquid-ultra-lens",
        fragmentSource: LIQUID_LENS_SHADER,
        auxiliaryShaders: [
            {vertex:FLUID_VERTEX,fragment:FLUID_STEP},
            ...[REMAP,DIVERGENCE,JACOBI,PROJECT,NORMAL_FIELD].map(fragment=>({vertex:QUAD_VERTEX,fragment})),
            {vertex:SPLAT_VERTEX,fragment:SPLAT_FRAGMENT}
        ],
        setup(contextGl, program, invalidate, defer, prepared) {
            const gl = contextGl as WebGL2RenderingContext;
            const textures=[0,1].map(()=>{
                const texture=gl.createTexture();if(!texture)throw Error("Liquid lens texture allocation failed.");
                defer(()=>gl.deleteTexture(texture));
                gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
                return texture;
            });
            const bevel=gl.createTexture();if(!bevel)throw Error("Liquid bevel texture unavailable.");
            defer(()=>gl.deleteTexture(bevel));
            gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,bevel);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
            gl.activeTexture(gl.TEXTURE0);
            let front=0, hasGeometry=false, bevelW=0,bevelH=0;
            const lens = gl.getUniformLocation(program, "u_lens"),bevelLoc=gl.getUniformLocation(program,"u_bevel"), size = gl.getUniformLocation(program, "u_cssSize");
            const field = createLensField(root, invalidate, defer,portal);
            const backdrop=portal?null:createLiquidBackdrop(root,field.canvas,transparency,context.reducedMotion,invalidate,defer);
            const fluid = createFluidSurface(gl, program, defer, prepared);
            const optics=createOpticalField(gl,program,defer,prepared);
            const radiance = createLiquidRadiance(root,gl,program,invalidate,defer,prepared);
            const diagnostics=createLiquidDiagnostics(root,gl,defer,invalidate);
            transparency.addEventListener("change",diagnostics.reset);defer(()=>transparency.removeEventListener("change",diagnostics.reset));
            const radianceLocation=gl.getUniformLocation(program,"u_radiance");
            const gridLocation = gl.getUniformLocation(program, "u_grid"), stateLocation = gl.getUniformLocation(program, "u_optics"), fadeLocation=gl.getUniformLocation(program,"u_waveFade"), motionLocation = gl.getUniformLocation(program, "u_motion");
            let grid: readonly [number,number] = [0,0], elapsedBefore = 0, debt = 0, lastStroke=-Infinity, sleeping=true;
            transparency.addEventListener("change",syncTransparency);defer(()=>transparency.removeEventListener("change",syncTransparency));
            const strokes=createStrokeQueue();
            let islandEdge:Point|null=null, island:Element|null=null, pointerRect:DOMRectReadOnly|null=null;
            let layer:HTMLCanvasElement|null=null,lastScrollX=-1,lastScrollY=-1;
            function onMove(event:PointerEvent){
                const rect=pointerRect??root.getBoundingClientRect();
                if(rect.width<=0||rect.height<=0||transparency.matches||root.ownerDocument.hidden||!event.isPrimary)return;
                const events=event.getCoalescedEvents?.()??[];
                for(const sample of events.length?events:[event]){
                    const p=[Math.max(0,Math.min(1,(sample.clientX-rect.left)/rect.width)),Math.max(0,Math.min(1,1-(sample.clientY-rect.top)/rect.height))] as const;
                    strokes.move(p,grid);
                }
            }
            const onLeave=()=>strokes.leave(), resetPointer=()=>{strokes.clear();islandEdge=null;};
            if(!context.reducedMotion){
                root.addEventListener("pointermove",onMove,{passive:true});root.addEventListener("pointerleave",onLeave);root.addEventListener("pointercancel",resetPointer);
                defer(()=>{root.removeEventListener("pointermove",onMove);root.removeEventListener("pointerleave",onLeave);root.removeEventListener("pointercancel",resetPointer);strokes.clear();});
                root.ownerDocument.addEventListener("visibilitychange",resetPointer);defer(()=>root.ownerDocument.removeEventListener("visibilitychange",resetPointer));
                root.addEventListener("scroll",resetPointer,true);defer(()=>root.removeEventListener("scroll",resetPointer,true));
                transparency.addEventListener("change",resetPointer);defer(()=>transparency.removeEventListener("change",resetPointer));
            }
            const textureSizes=[[0,0],[0,0]];
            let lastW = 0, lastH = 0, lastIslandWidth=0;
            return ({ rect, elapsed, width, height }) => {
                pointerRect=rect;
                if(portal){
                    layer??=root.querySelector<HTMLCanvasElement>(":scope > .quest-ui-liquid-ultra-lens");
                    const x=root.scrollLeft,y=root.scrollTop;
                    if(layer&&(x!==lastScrollX||y!==lastScrollY)){layer.style.translate=x+"px "+y+"px";lastScrollX=x;lastScrollY=y;}
                }
                const measuring=diagnostics.begin();
                let ticks=0,inputCount=0,cleared=false;
                const resized=lastW!==rect.width||lastH!==rect.height;
                if(resized){lastW=rect.width;lastH=rect.height;field.mark();radiance.mark();strokes.clear();islandEdge=null;}
                if(!portal&&!context.reducedMotion){
                    const nextIsland=root.querySelector(".quest-ui-dashboard-notification-island");
                    if(nextIsland!==island){island=nextIsland;islandEdge=null;lastIslandWidth=0;}
                    if(island){
                        const b=island.getBoundingClientRect();
                        // Track the actual animated edge, not a simulated layout transform.
                        // The leading edge acts as a moving source of surface momentum.
                        const nextEdge=[Math.max(0,Math.min(1,(b.right-4-rect.left)/rect.width)),Math.max(0,Math.min(1,1-(b.top+b.height/2-rect.top)/rect.height))] as const;
                        if(Math.abs(b.width-lastIslandWidth)>.1){
                            field.mark();radiance.mark();
                            if(islandEdge&&lastIslandWidth>0)strokes.morph(islandEdge,nextEdge,grid);
                            lastIslandWidth=b.width;
                        }
                        islandEdge=nextEdge;
                    }
                }
                const changed=field.paint(rect);
                if(changed){
                    radiance.mark();
                    const previous=textures[front];front=1-front;
                    const texture=textures[front],{canvas}=field;
                    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);
                    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
                    const [tw,th]=textureSizes[front];
                    if(tw!==canvas.width||th!==canvas.height)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
                    else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
                    textureSizes[front]=[canvas.width,canvas.height];
                    gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,bevel);
                    const normal=field.normalCanvas;
                    if(bevelW!==normal.width||bevelH!==normal.height)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE,normal);
                    else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,normal);
                    bevelW=normal.width;bevelH=normal.height;gl.activeTexture(gl.TEXTURE0);
                    const next=fluidGrid(rect.width,rect.height);
                    if(!hasGeometry||resized||changed.reset||next[0]!==grid[0]||next[1]!==grid[1]){grid=next;fluid.reset(...grid);debt=0;}
                    else fluid.remap(previous);
                    hasGeometry=true;
                }
                if(!context.reducedMotion){
                    if(strokes.size()){lastStroke=elapsed;sleeping=false;}
                    if(!sleeping&&waveFade(elapsed-lastStroke)===0){fluid.reset(...grid);sleeping=true;cleared=true;debt=0;}
                    const tick=sleeping?{count:0,debt:0}:fluidSteps(debt,elapsed-elapsedBefore);debt=tick.debt;ticks=tick.count;
                    for(let i=0;i<tick.count;i++){
                        // Drain once on the first available fixed tick. Never
                        // leave a 120 Hz backlog behind a 1-8 kHz pointer.
                        const batch=i===0?strokes.drain():[];inputCount+=batch.length;fluid.step(batch);
                    }
                }
                elapsedBefore=elapsed;
                backdrop?.update(rect,elapsed,!!changed);
                fluid.restore(width,height);
                optics.paint(grid,rect.width,rect.height,width,height,!!changed||ticks>0||cleared);
                const lightCount=radiance.paint(rect,width,height);radiance.bind();
                gl.uniform1i(radianceLocation,5);
                gl.uniform2f(gridLocation,...grid);gl.uniform1i(stateLocation,4);gl.uniform1f(fadeLocation,sleeping?0:waveFade(elapsed-lastStroke));gl.uniform1i(motionLocation,context.reducedMotion?0:1);
                gl.uniform1i(lens, 0);gl.uniform1i(bevelLoc,7);
                gl.uniform2f(size, rect.width, rect.height);
                diagnostics.finish(measuring,ticks,!!changed,lightCount,inputCount,grid);
            };
        },
        onDetached: () => {
            failed=true;stopPortals?.();
            delete root.dataset.questuiLiquidRenderer;delete root.dataset.questuiLiquidStatus;delete root.dataset.questuiLiquidError;
        },
        onReady: () => {
            ready=true;syncTransparency();
            if(!portal&&!stopPortals)stopPortals=mountLiquidPortals(context,child=>renderLiquidSurface(child,true));
        },
        onFallback: error => { failed=true;stopPortals?.();root.dataset.questuiLiquidRenderer = "css"; root.dataset.questuiLiquidStatus="fallback"; root.dataset.questuiLiquidError=error instanceof Error?error.message.slice(0,400):"Renderer initialization failed."; console.warn("[QuestUI] Liquid Ultra optical renderer unavailable; using static glass.", error); }
    });
}
