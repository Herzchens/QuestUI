import { mountShaderLayer, type ShaderFrame } from "../../../graphics/shaderLayer";
import type { ThemeRenderContext } from "../../rendering";
import { TERMINAL_CRT_SHADER } from "./crtShader";
import { createTerminalEmission } from "./emissionField";
import { phosphorRetention } from "./phosphor";
import { createTerminalGpu, CRT_DIFFUSION_FRAGMENT, CRT_DIFFUSION_VERTEX, type TerminalGpuFrame } from "./diffusion";
import { createInterferenceLottery, interferenceEnvelope, interferenceHover } from "./interference";
import { createArtworkInterference } from "./artworkInterference";
import { mountTerminalWorker } from "./workerRenderer";

/** Sample the native DOM and effects once. Both GPU backends consume the
 * identical frame payload, including phosphor history and interference. */
function createTerminalFrameSource(context:ThemeRenderContext, forcedColors:MediaQueryList, invalidate:()=>void, defer:(fn:()=>void)=>void){
    const root=context.root;
    const field = createTerminalEmission(root, invalidate, defer, context.reducedMotion);
    forcedColors.addEventListener("change", field.clearHistory);
    defer(() => forcedColors.removeEventListener("change", field.clearHistory));
    const lottery = createInterferenceLottery();
    const artwork = context.reducedMotion ? null : createArtworkInterference(root, defer);
    let hovering = false, hoverEnergy = 0, previousElapsed = 0;
    const targets = "button:not(:disabled):not([aria-disabled=true]),[role=button]:not([aria-disabled=true]),.quest-ui-card,.quest-ui-card-title,.quest-ui-progress-ring,.quest-ui-terminal-panorama,.quest-ui-artwork";
    const updateHover = (target: EventTarget | null) => {
        hovering = target instanceof Element && !!target.closest(targets)
            && root.contains(target) && !target.closest(":disabled,[aria-disabled=true]");
    };
    const onOver = (event: PointerEvent) => { if (event.pointerType !== "touch") updateHover(event.target); };
    const onOut = (event: PointerEvent) => { if (event.pointerType !== "touch") updateHover(event.relatedTarget); };
    const onLeave = () => { hovering = false; };
    const reset = () => { lottery.reset(); artwork?.reset(); hovering = false; hoverEnergy = 0; };
    if (!context.reducedMotion) {
        root.addEventListener("pointerover", onOver, { passive: true });
        root.addEventListener("pointermove", onOver, { passive: true });
        root.addEventListener("pointerout", onOut, { passive: true });
        root.addEventListener("pointerleave", onLeave);
        root.addEventListener("pointercancel", onLeave);
        root.ownerDocument.addEventListener("visibilitychange", reset);
        forcedColors.addEventListener("change", reset);
        defer(() => {
            root.removeEventListener("pointerover", onOver);
            root.removeEventListener("pointermove", onOver);
            root.removeEventListener("pointerout", onOut);
            root.removeEventListener("pointerleave", onLeave);
            root.removeEventListener("pointercancel", onLeave);
            root.ownerDocument.removeEventListener("visibilitychange", reset);
            forcedColors.removeEventListener("change", reset);
            reset();
        });
    }
    let lastW=0,lastH=0;
    return (frame:ShaderFrame):TerminalGpuFrame=>{
        const {rect,elapsed}=frame;
        if(rect.width!==lastW||rect.height!==lastH){
            lastW=rect.width;lastH=rect.height;field.clearHistory();artwork?.cancel();
        }
        const changed=field.paint(rect,elapsed);
        const residual=!context.reducedMotion&&field.hasResidual?phosphorRetention(elapsed-field.historyAt):0;
        const event=context.reducedMotion?null:lottery.update(elapsed);
        hoverEnergy=context.reducedMotion?0:interferenceHover(hoverEnergy,hovering,elapsed-previousElapsed);
        previousElapsed=elapsed;
        const region=artwork?.update(event,rect,elapsed);
        const phase=event?Math.max(0,Math.min(1,(elapsed-event.start)/event.duration)):0;
        return {width:frame.width,height:frame.height,rect:{width:rect.width,height:rect.height},elapsed,
            fieldWidth:field.width,fieldHeight:field.height,...(changed?{current:field.current,history:field.history}:{}),
            residual,motion:context.reducedMotion?0:1,hover:hoverEnergy,phase,
            glitch:[event?.kind??0,region?.[0]??event?.x??.5,region?.[1]??event?.y??.5,event?interferenceEnvelope(event,elapsed):0],
            shape:[region?.[2]??event?.width??1,region?.[3]??event?.height??1,event?.seed??0,event?.direction??1]};
    };
}
export function renderTerminalUltra(context: ThemeRenderContext, workerSource?:string): void {
    if (context.surface !== "dashboard" || context.graphics.id !== "ultra" || context.signal.aborted) return;
    const root=context.root,win=root.ownerDocument.defaultView;
    if(!win)return;
    root.dataset.questuiTerminalRenderer="initializing";
    context.defer(()=>{delete root.dataset.questuiTerminalRenderer;delete root.dataset.questuiTerminalBackend;});
    const forcedColors=win.matchMedia("(forced-colors: active)");
    let ready=false,failed=false;
    const sync=()=>{root.dataset.questuiTerminalRenderer=forcedColors.matches||failed?"css":ready?"webgl2":"initializing";};
    forcedColors.addEventListener("change",sync);
    context.defer(()=>forcedColors.removeEventListener("change",sync));
    sync();
    function onReady(){ready=true;sync();}
    function onDetached(){delete root.dataset.questuiTerminalRenderer;delete root.dataset.questuiTerminalBackend;}
    function main(){
        if(context.signal.aborted||!root.isConnected)return;
        ready=false;root.dataset.questuiTerminalBackend="main";sync();
        mountShaderLayer(context,root,{
            profile:"ultra",api:"webgl2",validateFrames:true,suspendWhen:forcedColors,animationFps:60,
            canvasClass:"quest-ui-terminal-crt",fragmentSource:TERMINAL_CRT_SHADER,
            auxiliaryShaders:[{vertex:CRT_DIFFUSION_VERTEX,fragment:CRT_DIFFUSION_FRAGMENT}],
            setup(contextGl,program,invalidate,defer,prepared){
                const paint=createTerminalGpu(contextGl as WebGL2RenderingContext,program,defer,prepared);
                const capture=createTerminalFrameSource(context,forcedColors,invalidate,defer);
                return frame=>paint(capture(frame));
            },
            onReady,onDetached,
            onFallback:error=>{failed=true;sync();console.warn("[QuestUI] Terminal Ultra CRT unavailable; using static optics.",error);}
        });
    }
    // Until real Electron acceptance, opt in to the identical worker path
    // explicitly. No persisted setting, CSP change or silent quality downgrade.
    if(workerSource&&root.ownerDocument.documentElement.dataset.questuiWebglWorker==="true"){
        root.dataset.questuiTerminalBackend="worker";
        if(mountTerminalWorker(context,workerSource,TERMINAL_CRT_SHADER,forcedColors,
            (invalidate,defer)=>createTerminalFrameSource(context,forcedColors,invalidate,defer),
            onReady,onDetached,()=>main()))return;
    }
    main();
}
