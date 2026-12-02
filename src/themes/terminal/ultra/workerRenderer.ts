import { ultraFramebuffer, type ShaderFrame } from "../../../graphics/shaderLayer";
import { createGraphicsDiagnostics } from "../../../graphics/performance";
import type { ThemeRenderContext } from "../../rendering";
import type { TerminalGpuFrame, TerminalWorkerReply, TerminalWorkerRequest } from "./diffusion";

/** One in-flight frame. Do not advance the DOM/physics sampler until the
 * worker can consume it, so no texture update can be dropped or reordered. */
export function mountTerminalWorker(context:ThemeRenderContext, source:string, fragment:string, forcedColors:MediaQueryList,
    setup:(invalidate:()=>void,defer:(fn:()=>void)=>void)=>(frame:ShaderFrame)=>TerminalGpuFrame,
    onReady:()=>void,onDetached:()=>void,onFallback:()=>void):boolean {
    const root=context.root,doc=root.ownerDocument,win=doc.defaultView;
    if(!win||context.signal.aborted||typeof Worker!=="function"||typeof OffscreenCanvas!=="function"||typeof HTMLCanvasElement.prototype.transferControlToOffscreen!=="function")return false;
    const canvas=doc.createElement("canvas");
    canvas.className="quest-ui-terminal-crt";canvas.setAttribute("aria-hidden","true");
    canvas.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;";
    const disposers:Array<()=>void>=[];
    let worker:Worker|undefined,url:string|undefined,closed=false,raf=0,watchdog=0,maxDimension=0,sequence=0,inFlight=0;
    let dirty=true,shown=false,elapsed=0,lastTime:number|undefined,nextDrawAt=0,rect:DOMRectReadOnly|undefined;
    let capture:ReturnType<typeof setup>|undefined,pendingPointer:readonly[number,number]|undefined;
    const pointer:[number,number]=[.5,.5],target:[number,number]=[.5,.5];
    const diagnostics=createGraphicsDiagnostics(root,"terminal-worker");
    const defer=(fn:()=>void)=>{if(closed)fn();else disposers.push(fn);};
    function suspended(){return doc.hidden||forcedColors.matches;}
    function stopFrame(){if(raf)win!.cancelAnimationFrame(raf);raf=0;lastTime=undefined;nextDrawAt=0;pendingPointer=undefined;diagnostics?.reset();}
    function clearWatchdog(){if(watchdog)win!.clearTimeout(watchdog);watchdog=0;}
    function cleanup(){
        if(closed)return;closed=true;stopFrame();clearWatchdog();
        const previous=worker,previousUrl=url;worker=undefined;url=undefined;
        if(previous){previous.onmessage=previous.onerror=previous.onmessageerror=null;try{previous.terminate();}catch(error){console.warn("[QuestUI] CRT worker termination",error);}}
        if(previousUrl!==undefined)try{URL.revokeObjectURL(previousUrl);}catch(error){console.warn("[QuestUI] CRT worker URL cleanup",error);}
        for(const release of disposers.reverse())try{release();}catch(error){console.warn("[QuestUI] CRT worker cleanup",error);}
        disposers.length=0;canvas.remove();diagnostics?.close();
    }
    function fail(){
        if(closed)return;cleanup();
        if(!context.signal.aborted&&root.isConnected)onFallback();
    }
    function arm(){
        clearWatchdog();if(!closed&&!suspended()&&(!maxDimension||inFlight))watchdog=win!.setTimeout(fail,5000);
    }
    function schedule(){
        if(!closed&&!context.signal.aborted&&!suspended()&&maxDimension&&!inFlight&&!raf)raf=win!.requestAnimationFrame(draw);
    }
    function invalidate(){dirty=true;schedule();}
    function visibility(){if(suspended()){stopFrame();clearWatchdog();}else{dirty=true;arm();schedule();}}
    function onMove(event:PointerEvent){if(!context.reducedMotion)pendingPointer=[event.clientX,event.clientY];}
    function onLeave(){pendingPointer=undefined;target[0]=target[1]=.5;}
    function draw(now:number){
        raf=0;if(closed||context.signal.aborted||suspended()||inFlight||!worker||!capture)return;
        if(!root.isConnected){cleanup();onDetached();return;}
        try{
            const invalidated=dirty;
            if(!context.reducedMotion&&!invalidated&&lastTime!==undefined&&now+.25<nextDrawAt){schedule();return;}
            const began=diagnostics?.begin();
            if(dirty||!rect||pendingPointer)rect=root.getBoundingClientRect();
            dirty=false;
            const [width,height]=ultraFramebuffer(rect.width,rect.height,win!.devicePixelRatio,maxDimension);
            if(!width||!height){lastTime=undefined;return;}
            if(pendingPointer){
                target[0]=Math.max(0,Math.min(1,(pendingPointer[0]-rect.left)/rect.width));
                target[1]=Math.max(0,Math.min(1,1-(pendingPointer[1]-rect.top)/rect.height));pendingPointer=undefined;
            }
            const delta=lastTime===undefined?0:Math.min(100,Math.max(0,now-lastTime));
            if(!context.reducedMotion){elapsed+=delta/1000;const blend=1-Math.exp(-delta/85);pointer[0]+=(target[0]-pointer[0])*blend;pointer[1]+=(target[1]-pointer[1])*blend;}
            const interval=1000/60;
            nextDrawAt=invalidated||lastTime===undefined||now-nextDrawAt>interval?now+interval:nextDrawAt+interval;lastTime=now;
            const frame=capture({rect,width,height,elapsed});
            // EmissionField owns its history arrays; transfer a snapshot only
            // on changed frames, never detach the source of the next tail.
            const current=frame.current?.slice(),history=frame.history?.slice();
            const packet:TerminalGpuFrame={...frame,current,history};
            const transfer:Transferable[]=[];
            if(current)transfer.push(current.buffer);if(history)transfer.push(history.buffer);
            inFlight=++sequence;
            const request:TerminalWorkerRequest={kind:"frame",id:inFlight,frame:packet,pointer:context.reducedMotion?[.5,.5]:pointer};
            worker.postMessage(request,transfer);arm();
            if(began!==undefined)diagnostics?.frame(now,began);
        }catch{fail();}
    }
    try{
        url=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
        worker=new Worker(url,{type:"module",name:"QuestUI CRT"});
        const offscreen=canvas.transferControlToOffscreen();
        worker.onmessage=(event:MessageEvent<TerminalWorkerReply>)=>{
            if(closed||context.signal.aborted)return;
            if(!root.isConnected){cleanup();onDetached();return;}
            try{
                const reply=event.data;
                if(reply.kind==="error"){fail();return;}
                if(reply.kind==="ready"){
                    if(maxDimension||!Number.isFinite(reply.maxDimension)||reply.maxDimension<1){fail();return;}
                    maxDimension=reply.maxDimension;clearWatchdog();
                    capture=setup(invalidate,defer);schedule();return;
                }
                if(reply.kind!=="frame"||!inFlight||reply.id!==inFlight){fail();return;}
                inFlight=0;clearWatchdog();
                if(!shown){shown=true;root.appendChild(canvas);onReady();}
                if(!context.reducedMotion||dirty)schedule();
                else lastTime=undefined;
            }catch{fail();}
        };
        worker.onerror=event=>{event.preventDefault();fail();};
        worker.onmessageerror=fail;
        doc.addEventListener("visibilitychange",visibility);defer(()=>doc.removeEventListener("visibilitychange",visibility));
        forcedColors.addEventListener("change",visibility);defer(()=>forcedColors.removeEventListener("change",visibility));
        win.addEventListener("resize",invalidate);defer(()=>win.removeEventListener("resize",invalidate));
        if(typeof ResizeObserver!=="undefined"){const observer=new ResizeObserver(invalidate);observer.observe(root);defer(()=>observer.disconnect());}
        if(!context.reducedMotion){
            root.addEventListener("pointermove",onMove,{passive:true});root.addEventListener("pointerleave",onLeave);root.addEventListener("pointercancel",onLeave);
            defer(()=>{root.removeEventListener("pointermove",onMove);root.removeEventListener("pointerleave",onLeave);root.removeEventListener("pointercancel",onLeave);});
        }
        context.defer(cleanup);
        const request:TerminalWorkerRequest={kind:"init",canvas:offscreen,fragment};
        worker.postMessage(request,[offscreen]);arm();return true;
    }catch{cleanup();return false;}
}
