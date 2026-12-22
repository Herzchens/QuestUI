import { installCleavage } from "./cleave";
import { mountShaderLayer } from "../../../graphics/shaderLayer";
import type { ThemeRenderContext } from "../../rendering";
import { loadMaterial, MATERIAL_HEIGHT, MATERIAL_LAYERS, MATERIAL_WIDTH, readMaterialSources } from "./assets";
import { createObsidianScene } from "./scene";
import { OBSIDIAN_SHADER } from "./shader";

export function renderObsidianUltra(context:ThemeRenderContext){
    if(context.surface!=="dashboard"||context.signal.aborted)return;
    const root=context.root,win=root.ownerDocument.defaultView;
    if(!win)return;
    const forcedColors=win.matchMedia("(forced-colors: active)");
    const impact = context.reducedMotion ? undefined : installCleavage(root,context.defer);
    let animate=false;
    root.dataset.questuiObsidianRenderer="initializing";
    context.defer(()=>{delete root.dataset.questuiObsidianRenderer;});
    mountShaderLayer(context,root,{
        profile:"ultra",api:"webgl2",validateFrames:true,animationFps:60,shouldAnimate:()=>animate,suspendWhen:forcedColors,canvasClass:"quest-ui-obsidian-ultra-layer",fragmentSource:OBSIDIAN_SHADER,
        setup(api,program,invalidate,defer){
            const gl=api as WebGL2RenderingContext;
            if(gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)<MATERIAL_LAYERS||gl.getParameter(gl.MAX_TEXTURE_SIZE)<MATERIAL_WIDTH)throw Error("Obsidian texture array unavailable");
            const sources=readMaterialSources(root);
            const controller=new AbortController();
            defer(()=>controller.abort());
            const ready=Array<boolean>(MATERIAL_LAYERS).fill(false);
            function texture(unit:number,filter:number){
                const t=gl.createTexture();if(!t)throw Error("Obsidian texture allocation failed");
                defer(()=>gl.deleteTexture(t));
                gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D_ARRAY,t);
                gl.texStorage3D(gl.TEXTURE_2D_ARRAY,1,gl.RGBA8,MATERIAL_WIDTH,MATERIAL_HEIGHT,MATERIAL_LAYERS);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,filter);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,filter);
                gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
                return t;
            }
            const textures=[texture(0,gl.LINEAR),texture(1,gl.NEAREST)];
            if(gl.getError()!==gl.NO_ERROR)throw Error("Obsidian texture storage failed");
            const names=["u_emission","u_fissure"];
            const uniforms=Object.fromEntries(["u_opening","u_cssSize","u_count","u_bounds[0]","u_clip[0]","u_tint[0]","u_meta[0]","u_strength[0]","u_phase[0]","u_motion","u_protect[0]","u_lightCount","u_lightBounds[0]","u_lightColor[0]",...names].map(n=>[n,gl.getUniformLocation(program,n)]));
            const scene=createObsidianScene(root,invalidate,defer,context.reducedMotion);
            void (async()=>{
                let failed=false;
                // Prioritize the visible dashboard shell and initially visible
                // card variants; never wait for all eleven maps to wake Ultra.
                function visibleLayers() {
                    const visible=new Set<number>([MATERIAL_LAYERS-1]);
                    const content=root.querySelector(".quest-ui-dashboard-content");
                    const clip=content?.getBoundingClientRect();
                    if(clip)for(const card of root.querySelectorAll<HTMLElement>(".quest-ui-card[data-obsidian-fracture]")){
                        const layer=Number(card.dataset.obsidianFracture),rect=card.getBoundingClientRect();
                        if(Number.isInteger(layer)&&layer>=0&&layer<MATERIAL_LAYERS-1&&rect.bottom>clip.top&&rect.top<clip.bottom&&rect.right>clip.left&&rect.left<clip.right)visible.add(layer);
                    }
                    return visible;
                }
                const visible = visibleLayers();
                const order=[...visible,...sources.map((_,i)=>i).filter(i=>!visible.has(i))];
                for(const layer of order){
                    if(controller.signal.aborted||context.signal.aborted)return;
                    try{
                        const maps=await loadMaterial(root.ownerDocument,sources[layer],controller.signal);
                        if(controller.signal.aborted||context.signal.aborted||gl.isContextLost())return;
                        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
                        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
                        [maps.emission,maps.fissure].forEach((data,unit)=>{
                            gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D_ARRAY,textures[unit]);
                            gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,layer,MATERIAL_WIDTH,MATERIAL_HEIGHT,1,gl.RGBA,gl.UNSIGNED_BYTE,data);
                        });
                        if(gl.getError()!==gl.NO_ERROR)throw Error("Obsidian texture upload failed");
                        ready[layer]=true;invalidate();
                    }catch(error){
                        if(controller.signal.aborted||context.signal.aborted)return;
                        failed=true;console.warn("[QuestUI] Obsidian authored material unavailable; retaining CSS.",error);
                    }
                }
                if(!controller.signal.aborted&&!context.signal.aborted)root.dataset.questuiObsidianRenderer=failed?"partial":"webgl";
            })();
            return ({rect,elapsed})=>{
                const hit = impact?.();
                const data = scene.frame(rect, elapsed, ready, hit?.card);
                animate = data.animated || !!hit;
                // Follow the fragment timeline, even after a pause or a second strike.
                const progress = hit ? Number(hit.animation.currentTime) / hit.duration : 0;
                gl.uniform4f(uniforms.u_opening, hit?.x ?? 0, hit?.y ?? 0, progress, data.hitIndex);
                // The program retains scene uniforms between draws. Time and impulses stay live.
                if (data.changed) {
                    for(let i=0;i<textures.length;i++){
                        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D_ARRAY,textures[i]);gl.uniform1i(uniforms[names[i]],i);
                    }
                    gl.uniform1i(uniforms.u_motion,context.reducedMotion?0:1);
                    gl.uniform1fv(uniforms["u_phase[0]"],data.phases);
                    gl.uniform2f(uniforms.u_cssSize,rect.width,rect.height);
                    gl.uniform1i(uniforms.u_count,data.count);
                    gl.uniform4fv(uniforms["u_bounds[0]"],data.bounds);gl.uniform4fv(uniforms["u_clip[0]"],data.clips);
                    gl.uniform1i(uniforms.u_lightCount,data.lightCount);gl.uniform4fv(uniforms["u_lightBounds[0]"],data.lightBounds);gl.uniform4fv(uniforms["u_lightColor[0]"],data.lightColor);
                    gl.uniform4fv(uniforms["u_tint[0]"],data.tints);
                    gl.uniform4fv(uniforms["u_protect[0]"],data.protect);
                }
                gl.uniform4fv(uniforms["u_meta[0]"],data.meta);
                gl.uniform1fv(uniforms["u_strength[0]"],data.strengths);
            };
        },
        onReady:()=>{},
        onDetached:()=>{delete root.dataset.questuiObsidianRenderer;},
        onFallback:error=>{root.dataset.questuiObsidianRenderer="fallback";console.warn("[QuestUI] Obsidian Ultra unavailable; retaining authored CSS.",error);}
    });
}
