import type { PreparedShader } from "../../../graphics/shaderLayer";
import { safeQuestArtworkUrl } from "../../../quests/presentationLogic";
import { createArtworkColorPool } from "../../artworkColorPool";
import { createHdrSplatField, srgbLinear, type LightEmitter } from "./hdrLighting";

const SOURCES=".quest-ui-card-backdrop,.quest-ui-summary-chip,.quest-ui-dashboard-orb-balance,.quest-ui-dashboard-boost-source-tag,.quest-ui-card-status-dot,.quest-ui-progress-ring,.quest-ui-card-action,.quest-ui-product-update-chip,.quest-ui-orion-status-dot,.quest-ui-dashboard-notification-unread-dot,.quest-ui-dashboard-primary-action,.quest-ui-type-badge,.quest-ui-card-orion-state,.quest-ui-card-ignored-state,.quest-ui-version-chip,.quest-ui-dashboard-notification-icon,.quest-ui-card-progress-current,.quest-ui-notification-center-current-chip,.quest-ui-notification-center-task-badge,.quest-ui-event-severity,.quest-ui-event-detail-category,.quest-ui-update-row-state-mark,.quest-ui-update-row-version,.quest-ui-update-row-target,.quest-ui-graphics-thumb,.quest-ui-graphics-gauge,.quest-ui-filter-list-box,.quest-ui-dashboard-choice-list-radio";
type RGB=readonly [number,number,number];
/** Read only already-loaded, validated artwork. Tainted images fail closed.
 * Never upload the image or DOM to GL; only its averaged emissive color. */
function sampleArtwork(doc:Document,img:HTMLImageElement):RGB|null{
    if(!safeQuestArtworkUrl(img.currentSrc||img.src)||!img.complete||!img.naturalWidth)return null;
    const canvas=doc.createElement("canvas");canvas.width=canvas.height=24;
    const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)return null;
    try{
        ctx.drawImage(img,0,0,24,24);
        const data=ctx.getImageData(0,0,24,24).data;
        let r=0,g=0,b=0,total=0;
        for(let i=0;i<data.length;i+=4){
            const hi=Math.max(data[i],data[i+1],data[i+2]),lo=Math.min(data[i],data[i+1],data[i+2]);
            if(hi<24||(lo>235&&hi-lo<12))continue;
            const weight=data[i+3]/255*(.15+(hi-lo)/255)*hi/255;
            r+=data[i]*weight;g+=data[i+1]*weight;b+=data[i+2]*weight;total+=weight;
        }
        return total?[r/total/255,g/total/255,b/total/255]:null;
    }catch{return null;}finally{canvas.width=canvas.height=1;}
}
/** Bounded CORS retry for an already visible, validated Quest artwork URL.
 * Never bypass CORS, use a proxy, or forward credentials/referrers. */
function loadArtworkColor(doc:Document,source:string,signal:AbortSignal):Promise<RGB|null>{
    return new Promise(resolve=>{
        const url=safeQuestArtworkUrl(source);
        if(!url||signal.aborted){resolve(null);return;}
        const img=doc.createElement("img");
        let settled=false;
        const finish=(color:RGB|null)=>{
            if(settled)return;
            settled=true;clearTimeout(timeout);signal.removeEventListener("abort",abort);
            img.onload=img.onerror=null;img.removeAttribute("src");resolve(color);
        };
        const abort=()=>finish(null),timeout=setTimeout(abort,5000);
        signal.addEventListener("abort",abort,{once:true});
        img.crossOrigin="anonymous";img.referrerPolicy="no-referrer";
        img.onload=()=>finish(sampleArtwork(doc,img));img.onerror=abort;
        try{img.src=url;}catch{finish(null);}
    });
}
export function createLiquidRadiance(root:HTMLElement,gl:WebGL2RenderingContext,cover:WebGLProgram,invalidate:()=>void,defer:(fn:()=>void)=>void,prepared?:PreparedShader){
    const doc=root.ownerDocument,win=doc.defaultView!;
    const colorCanvas=doc.createElement("canvas");colorCanvas.width=colorCanvas.height=1;
    const colors=colorCanvas.getContext("2d",{willReadFrequently:true});if(!colors)throw Error("Liquid color resolver unavailable.");
    const hdr=createHdrSplatField(gl,cover,defer,prepared);
    const palette=new Map<string,readonly [number,number,number,number]>();
    function resolveColor(value:string){
        const cached=palette.get(value);if(cached)return cached;
        if(!win.CSS.supports("color",value))return null;
        colors!.clearRect(0,0,1,1);colors!.fillStyle=value;colors!.fillRect(0,0,1,1);
        const p=colors!.getImageData(0,0,1,1).data;
        const result=[srgbLinear(p[0]/255),srgbLinear(p[1]/255),srgbLinear(p[2]/255),p[3]/255] as const;
        if(palette.size>=256)palette.clear();palette.set(value,result);return result;
    }
    let dirty=true,closed=false,lightCount=0;
    const cache=new WeakMap<HTMLImageElement,{url:string;color:RGB|null}>();
    const pool=createArtworkColorPool<RGB>((url,signal)=>loadArtworkColor(doc,url,signal),64,4,32);
    const requests=new Map<string,ReturnType<typeof pool.acquire>>();
    defer(()=>{for(const request of requests.values())request.release();requests.clear();pool.stop();});
    function mark(){if(!closed){dirty=true;invalidate();}}
    const observer=new MutationObserver(records=>{
        const owned=(node:Node)=>node instanceof Element&&!!node.closest(".quest-ui-liquid-ultra-lens,.quest-ui-liquid-ultra-backdrop-preview");
        if(records.some(r=>!owned(r.target)&&(r.type!=="childList"||[...r.addedNodes,...r.removedNodes].some(node=>!owned(node)))))mark();
    });
    defer(()=>{closed=true;observer.disconnect();palette.clear();colorCanvas.width=colorCanvas.height=1;});
    observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:["class","style","src","disabled","aria-disabled","stroke-dashoffset"]});
    for(const type of ["scroll","load","pointerover","pointerout","focusin","focusout","transitionend","transitioncancel"] as const){
        root.addEventListener(type,mark,true);defer(()=>root.removeEventListener(type,mark,true));
    }
    function paint(rect:DOMRectReadOnly,outputWidth:number,outputHeight:number){
        if(!dirty)return lightCount;
        dirty=false;
        const scale=Math.min(1,1024/Math.max(rect.width,rect.height)),w=Math.max(1,Math.ceil(rect.width*scale)),h=Math.max(1,Math.ceil(rect.height*scale));
        const sources:LightEmitter[]=[];
        const viewport=root.querySelector(".quest-ui-dashboard-content")?.getBoundingClientRect();
        let count=0;
        const active=new Set<string>();
        for(const node of root.querySelectorAll<HTMLElement>(SOURCES)){
            const b=node.getBoundingClientRect(),card=node.closest(".quest-ui-card"),clip=card&&viewport?viewport:rect;
            if(b.width<=0||b.height<=0||b.right<=clip.left||b.left>=clip.right||b.bottom<=clip.top||b.top>=clip.bottom)continue;
            const style=win.getComputedStyle(node);
            if(style.display==="none"||style.visibility==="hidden"||Number(style.opacity)===0)continue;
            if(++count>192)break;
            const artwork=node.classList.contains("quest-ui-card-backdrop"),ring=node.classList.contains("quest-ui-progress-ring");
            const solid=node.matches(".quest-ui-card-action,.quest-ui-card-status-dot,.quest-ui-orion-status-dot,.quest-ui-dashboard-notification-unread-dot,.quest-ui-dashboard-primary-action,.quest-ui-dashboard-boost-source-tag");
            let color=solid?style.backgroundColor:style.color, intensity=solid ? .58 : .50;
            if(artwork){
                const img=node.querySelector("img");
                if(img&&img.complete&&img.naturalWidth){
                    const url=img.currentSrc||img.src;let sample=cache.get(img);
                    if(!sample||sample.url!==url){sample={url,color:sampleArtwork(doc,img)};cache.set(img,sample);}
                    const validated=safeQuestArtworkUrl(url);
                    if(!sample.color&&validated&&(active.has(validated)||active.size<64)){
                        active.add(validated);
                        if(!requests.has(validated)){
                            const request=pool.acquire(validated);requests.set(validated,request);
                            void request.promise.then(()=>{if(!closed&&requests.get(validated)===request)mark();});
                        }
                    }
                    const sampled=sample.color??(validated?pool.peek(validated):null);
                    if(sampled)color="color(srgb "+sampled.join(" ")+")";
                    else color=card?.querySelector(".quest-ui-card-status-dot")?win.getComputedStyle(card.querySelector(".quest-ui-card-status-dot")!).backgroundColor:"transparent";
                }else color=card?.querySelector(".quest-ui-card-status-dot")?win.getComputedStyle(card.querySelector(".quest-ui-card-status-dot")!).backgroundColor:"transparent";
                intensity=.30;
            }
            if(ring){
                if(node.classList.contains("quest-ui-progress-expired"))continue;
                const arc=node.querySelector(".quest-ui-progress-value,.quest-ui-progress-state-ring");if(!arc)continue;
                color=win.getComputedStyle(arc).stroke;
                if(arc.classList.contains("quest-ui-progress-value")&&Number(arc.getAttribute("stroke-dashoffset"))>=100)continue;
            }
            const channels=resolveColor(color);if(!channels||!channels[3])continue;
            if(node.closest(":disabled,[aria-disabled=true]"))intensity*=.12;
            if(node.matches(":hover,:focus-visible"))intensity*=1.15;
            const gain=Math.min(1,intensity)*Number(style.opacity)*(card?Number(win.getComputedStyle(card).opacity):1)*channels[3];
            if(!Number.isFinite(gain)||gain<=0)continue;
            const l=Math.max(b.left,clip.left,rect.left),r=Math.min(artwork?b.left+b.width*.48:b.right,clip.right,rect.right);
            const top=Math.max(b.top,clip.top,rect.top),bottom=Math.min(b.bottom,clip.bottom,rect.bottom);
            if(r<=l||bottom<=top)continue;
            sources.push({
                bounds:[(l+r)/2-rect.left,rect.bottom-(top+bottom)/2,Math.max(.5,(r-l)*.37),Math.max(.5,(bottom-top)*.425)],
                clip:[Math.max(clip.left,rect.left)-rect.left,rect.bottom-Math.min(clip.bottom,rect.bottom),Math.min(clip.right,rect.right)-rect.left,rect.bottom-Math.max(clip.top,rect.top)],
                energy:[channels[0]*gain,channels[1]*gain,channels[2]*gain]
            });
        }
        for(const [url,request] of requests)if(!active.has(url)){request.release();requests.delete(url);}
        lightCount=hdr.paint(sources,rect.width,rect.height,w,h,outputWidth,outputHeight);
        return lightCount;
    }
    const bind=()=>hdr.bind();
    return {paint,mark,bind};
}
