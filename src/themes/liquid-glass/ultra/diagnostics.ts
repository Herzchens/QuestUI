// Local, opt-in runtime counters. Never log or transmit Quest/account data.
export function createLiquidDiagnostics(root:HTMLElement,gl:WebGL2RenderingContext,defer:(fn:()=>void)=>void,invalidate:()=>void){
    const win=root.ownerDocument.defaultView!;
    const ext=gl.getExtension("EXT_disjoint_timer_query_webgl2") as {TIME_ELAPSED_EXT:number;GPU_DISJOINT_EXT:number}|null;
    let query:WebGLQuery|null=null;
    const pending:WebGLQuery[]=[];
    let frames=0,steps=0,geometry=0,emitters=0,strokes=0,cpu=0,gpu=0,gpuSamples=0,previous:number|null=null,start=0,windowStart=0;
    let intervals:number[]=[];
    function clear(){
        if(query&&ext){gl.endQuery(ext.TIME_ELAPSED_EXT);gl.deleteQuery(query);query=null;}
        for(const q of pending)gl.deleteQuery(q);
        pending.length=0;frames=steps=geometry=emitters=strokes=cpu=gpu=gpuSamples=0;previous=null;windowStart=0;intervals=[];
    }
    defer(()=>{clear();delete root.dataset.questuiLiquidStats;root.removeAttribute("data-questui-liquid-diagnostics");});
    // DevTools focus/visibility changes reset the measurement window, not
    // the last report. Otherwise the act of reading it can erase it.
    const reset=()=>{clear();};
    const observer=new MutationObserver(()=>{
        if(root.dataset.questuiLiquidDiagnostics==="true"){
            if(!root.dataset.questuiLiquidStats)root.dataset.questuiLiquidStats=JSON.stringify({status:root.dataset.questuiLiquidStatus??"initializing",samples:0});
            invalidate();
        }else{reset();delete root.dataset.questuiLiquidStats;}
    });
    observer.observe(root,{attributes:true,attributeFilter:["data-questui-liquid-diagnostics"]});
    defer(()=>observer.disconnect());
    root.ownerDocument.addEventListener("visibilitychange",reset);
    defer(()=>root.ownerDocument.removeEventListener("visibilitychange",reset));
    function begin(){
        if(root.dataset.questuiLiquidDiagnostics!=="true"){
            if(windowStart||pending.length||query){reset();delete root.dataset.questuiLiquidStats;}
            return false;
        }
        start=win.performance.now();
        if(!windowStart)windowStart=start;
        if(previous!==null){const dt=start-previous;if(dt>0&&dt<1000)intervals.push(dt);}
        previous=start;
        if(ext){
            const disjoint=Boolean(gl.getParameter(ext.GPU_DISJOINT_EXT));
            if(disjoint){
                for(const q of pending)gl.deleteQuery(q);pending.length=0;gpu=gpuSamples=0;
            }else{
                while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
                    const q=pending.shift()!;
                    const ns=Number(gl.getQueryParameter(q,gl.QUERY_RESULT));
                    if(Number.isFinite(ns)&&ns>=0){gpu+=ns/1e6;gpuSamples++;}
                    gl.deleteQuery(q);
                }
            }
            if(!disjoint&&frames%8===0&&pending.length<4){query=gl.createQuery();if(query)gl.beginQuery(ext.TIME_ELAPSED_EXT,query);}
        }
        return true;
    }
    function finish(active:boolean,ticks:number,changes:boolean,lightCount:number,inputCount:number,grid:readonly[number,number]){
        if(!active)return;
        if(query&&ext){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(query);query=null;}
        const now=win.performance.now();frames++;steps+=ticks;geometry+=Number(changes);emitters=lightCount;strokes+=inputCount;cpu+=Math.max(0,now-start);
        if(now-windowStart<1000){
            if(!root.dataset.questuiLiquidStats||frames===1&&root.dataset.questuiLiquidStats.includes('"samples":0'))root.dataset.questuiLiquidStats=JSON.stringify({status:root.dataset.questuiLiquidStatus??"initializing",samples:frames,grid,emitters:lightCount});
            return;
        }
        const sorted=intervals.slice().sort((a,b)=>a-b),p95=sorted[Math.max(0,Math.ceil(sorted.length*.95)-1)]??0;
        const seconds=(now-windowStart)/1000,round=(v:number)=>Math.round(v*100)/100;
        root.dataset.questuiLiquidStats=JSON.stringify({status:root.dataset.questuiLiquidStatus??"active",samples:frames,fps:round(frames/seconds),p95FrameMs:round(p95),simulationHz:round(steps/seconds),geometryUpdates:geometry,emitters,strokes,grid,preCompositeCpuMs:round(cpu/frames),preCompositeGpuMs:gpuSamples?round(gpu/gpuSamples):null,gpuSamples});
        frames=steps=geometry=strokes=cpu=gpu=gpuSamples=0;intervals=[];windowStart=now;
    }
    return {begin,finish,reset};
}
