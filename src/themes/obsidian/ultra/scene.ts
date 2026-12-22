import { MAX_OBSIDIAN_PATCHES, OBSIDIAN_PROTECT_COUNT, MAX_OBSIDIAN_LIGHTS } from "./shader";
import type { EnergyImpulse } from "./physics";
import { OBSIDIAN_LIGHT_SOURCES, readObsidianLight } from "./lighting";

type Rect = readonly [number,number,number,number];
interface Patch { element: HTMLElement; bounds: Rect; clip: Rect; protect: Rect[]; color: readonly [number,number,number]; layer: number; shell: boolean; opacity:number; energy:number; }
const CARD=".quest-ui-card[data-obsidian-fracture]";
const CONTENT=".quest-ui-dashboard-content";
const CARD_PROTECT=[".quest-ui-artwork",".quest-ui-card-title-cluster",".quest-ui-card-status-line",".quest-ui-card-meta-row",".quest-ui-card-side"];
const GEOMETRY_NODES=[CARD,CONTENT,...CARD_PROTECT,".quest-ui-dashboard-shell",".quest-ui-dashboard-topbar",".quest-ui-dashboard-actionbar",".quest-ui-dashboard-header",".quest-ui-dashboard-display-title",".quest-ui-dashboard-header-tools"].join(",");
const SHELL_PROTECT=[".quest-ui-dashboard-display-title",".quest-ui-dashboard-header-tools",".quest-ui-dashboard-actionbar",".quest-ui-dashboard-header",CONTENT];
const ZERO:Rect=[0,0,0,0];
const valid=(r:Rect)=>r.every(Number.isFinite)&&r[2]>r[0]&&r[3]>r[1];
function intersect(a:Rect,b:Rect):Rect{return [Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])];}
function status(value:string|null){return value?.match(/(?:^|\s)quest-ui-card-(available|in-progress|claimable|claimed|expired)(?=\s|$)/)?.[1];}
export function rewardTransition(before:string|null,after:string|null):boolean{
    const a=status(before),b=status(after);
    return !!a&&a!==b&&(b==="in-progress"&&a==="available"||b==="claimable"&&a==="in-progress"||b==="claimed"&&a==="claimable");
}
export function cardEnergy(value:string):number{
    if(/(?:^|\s)quest-ui-card-ignored(?=\s|$)/.test(value))return .25;
    switch(status(value)){
        case "in-progress":return 1;
        case "claimable":return 1.18;
        case "claimed":return .52;
        case "expired":return .14;
        default:return .72;
    }
}
export function artworkTint(value:string):readonly [number,number,number]{
    const parts=value.trim().split(/\s+/).map(Number);
    return parts.length===3&&parts.every(x=>Number.isFinite(x)&&x>=0&&x<=255)?[parts[0]/255,parts[1]/255,parts[2]/255]:[143/255,130/255,205/255];
}

export function createObsidianScene(root:HTMLElement,invalidate:()=>void,defer:(fn:()=>void)=>void,reduced:boolean){
    const doc=root.ownerDocument,win=doc.defaultView!;
    const bounds=new Float32Array(MAX_OBSIDIAN_PATCHES*4),clips=new Float32Array(bounds.length),tints=new Float32Array(bounds.length),meta=new Float32Array(bounds.length);
    const protect=new Float32Array(MAX_OBSIDIAN_PATCHES*OBSIDIAN_PROTECT_COUNT*4);
    const strengths=new Float32Array(MAX_OBSIDIAN_PATCHES),phases=new Float32Array(MAX_OBSIDIAN_PATCHES);
    const awakened=new WeakSet<HTMLElement>(),phaseByElement=new WeakMap<HTMLElement,number>();
    let phaseSequence=0;
    const lightBounds=new Float32Array(MAX_OBSIDIAN_LIGHTS*4),lightColor=new Float32Array(lightBounds.length);
    let lightCount=0;
    const pending=new WeakMap<HTMLElement,number>(),impulses=new WeakMap<HTMLElement,EnergyImpulse>();
    let patches:Patch[]=[],dirty=true,closed=false,lastRect:DOMRectReadOnly|undefined;
    const mark=()=>{if(!closed){dirty=true;invalidate();}};
    const observer=new ResizeObserver(mark);
    const observed=new Set<Element>();
    defer(()=>{closed=true;observer.disconnect();observed.clear();patches=[];});
    observer.observe(root);
    function cardOf(target:EventTarget|null):HTMLElement|null {
        if(!(target instanceof Element))return null;
        const card=target.closest<HTMLElement>(CARD);
        return card&&root.contains(card)?card:null;
    }
    function impulse(card:HTMLElement,strength:number){if(!reduced){pending.set(card,Math.max(pending.get(card)??0,strength));invalidate();}}
    const down=(e:PointerEvent)=>{const card=cardOf(e.target);if(card&&e.button===0)impulse(card,.75);};
    if(!reduced){root.addEventListener("pointerdown",down);defer(()=>root.removeEventListener("pointerdown",down));}
    const mutations=new MutationObserver(records=>{
        for(const record of records){
            if(record.type==="attributes"){
                const el=record.target as HTMLElement;
                if(el.matches(CARD)){
                    if(record.attributeName==="class"&&rewardTransition(record.oldValue,el.className))impulse(el,1);
                    mark();
                }else if(el.matches(GEOMETRY_NODES)||el.matches(OBSIDIAN_LIGHT_SOURCES)||el.matches(".quest-ui-progress-value,.quest-ui-progress-state-ring"))mark();
            }else if([...record.addedNodes,...record.removedNodes].some(n=>n.nodeType===1))mark();
        }
    });
    mutations.observe(root,{subtree:true,childList:true,attributes:true,attributeOldValue:true,attributeFilter:["class","style","data-obsidian-fracture","disabled","aria-disabled","stroke","stroke-dashoffset"]});
    defer(()=>mutations.disconnect());
    root.addEventListener("scroll",mark,{capture:true,passive:true});
    defer(()=>root.removeEventListener("scroll",mark,true));
    win.addEventListener("resize",mark);defer(()=>win.removeEventListener("resize",mark));

    function collect(rootRect:DOMRectReadOnly){
        const local=(el:Element):Rect=>{const r=el.getBoundingClientRect();return [r.left-rootRect.left,r.top-rootRect.top,r.right-rootRect.left,r.bottom-rootRect.top];};
        // Flex rows frequently occupy the entire card width even when their
        // foreground occupies only the left edge. Protect actual child paint
        // boxes; text-only/mixed rows keep the original conservative bounds.
        const foreground=(el:Element):Rect=>{
            if(!el.children.length||[...el.childNodes].some(n=>n.nodeType===3&&n.textContent?.trim()))return local(el);
            const children=[...el.children].map(local).filter(valid);
            if(!children.length)return local(el);
            return children.reduce<Rect>((a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])],children[0]);
        };
        const viewport:Rect=[0,0,rootRect.width,rootRect.height];
        const content=root.querySelector<HTMLElement>(CONTENT);
        const clip=content?intersect(viewport,local(content)):viewport;
        const next:Patch[]=[],nextObserved=new Set<Element>();
        if(content)nextObserved.add(content);
        for(const el of root.querySelectorAll<HTMLElement>(CARD)){
            if(next.length>=MAX_OBSIDIAN_PATCHES-1)break;
            const layer=Number(el.dataset.obsidianFracture);
            if(!Number.isInteger(layer)||layer<0||layer>=10)continue;
            const style=win.getComputedStyle(el);
            const opacity=Number(style.opacity);
            if(style.visibility==="hidden"||style.display==="none"||!Number.isFinite(opacity)||opacity<=.01)continue;
            const r=local(el),face:Rect=[r[0]+6,r[1]+3,r[2]-3,r[3]-3];
            if(!valid(face)||!valid(intersect(face,clip)))continue;
            const protectedRects=CARD_PROTECT.map(s=>el.querySelector(s)).map(e=>{if(!e)return ZERO;nextObserved.add(e);for(const child of e.children)nextObserved.add(child);return foreground(e);});
            next.push({element:el,bounds:face,clip,protect:protectedRects,color:artworkTint(style.getPropertyValue("--obsidian-artwork-rgb")),layer,shell:false,opacity:Math.min(1,opacity),energy:cardEnergy(el.className)});
            nextObserved.add(el);
        }
        const shell:Rect=[0,0,rootRect.width,180];
        const shellSelectors=root.querySelector(".quest-ui-dashboard-display-title")&&root.querySelector(".quest-ui-dashboard-header-tools")?SHELL_PROTECT:[".quest-ui-dashboard-topbar",".quest-ui-dashboard-actionbar",".quest-ui-dashboard-header",CONTENT];
        if(valid(shell))next.push({element:root,bounds:shell,clip:viewport,protect:shellSelectors.map(s=>root.querySelector(s)).map(e=>{if(!e)return ZERO;nextObserved.add(e);return local(e);}),color:[.73,.42,1],layer:10,shell:true,opacity:1,energy:.72});
        // Collect owned visible sources only after layout or presentation changes.
        lightCount=0;
        for(const node of root.querySelectorAll<HTMLElement>(OBSIDIAN_LIGHT_SOURCES)){
            if(lightCount>=MAX_OBSIDIAN_LIGHTS)break;
            const box=intersect(local(node),node.closest(CARD)?clip:viewport);
            if(!valid(box))continue;
            const color=readObsidianLight(node,win);
            if(!color)continue;
            lightBounds.set(box,lightCount*4);lightColor.set(color,lightCount*4);
            lightCount++;nextObserved.add(node);
        }
        for(const el of observed)if(!nextObserved.has(el))observer.unobserve(el);
        for(const el of nextObserved)if(!observed.has(el))observer.observe(el);
        observed.clear();for(const el of nextObserved)observed.add(el);
        patches=next;dirty=false;lastRect=rootRect;
    }
    let previousPatches: Patch[] | undefined;
    let previousReady = -1;
    function impulseActive(age: number) {
        return age >= 0 && age < 1.6;
    }

    function needsLayout(rect: DOMRectReadOnly) {
        return dirty||!lastRect||lastRect.width!==rect.width||lastRect.height!==rect.height||lastRect.left!==rect.left||lastRect.top!==rect.top;
    }
    function frame(rect:DOMRectReadOnly,elapsed:number,ready:readonly boolean[], hit?: HTMLElement){
        let hitIndex = -1;
        if (needsLayout(rect)) collect(rect);
        // collect replaces patches. A completed decode can also change the
        // packed indices without any layout or pointer change.
        let readyMask = 0;
        for (let i = 0; i < ready.length; i++) if (ready[i]) readyMask |= 1 << i;
        const changed = patches !== previousPatches || readyMask !== previousReady;
        previousPatches = patches;
        previousReady = readyMask;
        let count=0,animated=false;
        for(const patch of patches){
            if(!ready[patch.layer])continue;
            const i=count++,p=i*4;
            if (patch.element === hit) hitIndex = i;
            if (changed) {
                bounds.set(patch.bounds,p);clips.set(patch.clip,p);tints.set([...patch.color,patch.opacity],p);
                for(let k=0;k<OBSIDIAN_PROTECT_COUNT;k++)protect.set(patch.protect[k]??ZERO,(i*OBSIDIAN_PROTECT_COUNT+k)*4);
            }
            const living=patch.energy>.25;
            function writePhase() {
                // Phase belongs to the element, not its viewport index. Scrolling
                // or sorting must not synchronize or restart existing cards.
                let phase=phaseByElement.get(patch.element);
                if(phase===undefined){
                    phase=patch.shell?0:(patch.layer*.173+(++phaseSequence)*.61803398875)%1;
                    phaseByElement.set(patch.element,phase);
                }
                phases[i]=phase;
            }
            writePhase();

            function updateImpulse() {
                // A material may finish decoding after the quality switch. Wake
                // it on its first visible ready frame, not on an arbitrary timer.
                if(!reduced&&living&&!awakened.has(patch.element)){
                    awakened.add(patch.element);
                    impulses.set(patch.element,{startedAt:elapsed,strength:patch.shell?1:.85});
                }
                const strength=pending.get(patch.element);
                if(strength!==undefined){pending.delete(patch.element);impulses.set(patch.element,{startedAt:elapsed,strength});}
                const impulse=impulses.get(patch.element)??null;
                const age=impulse?elapsed-impulse.startedAt:-1;
                if(impulse&&age>=1.6)impulses.delete(patch.element);
                meta[p]=patch.layer; meta[p+1]=reduced?-1:age;
                meta[p+2]=patch.energy; meta[p+3]=patch.shell?1:0;
                const active = impulseActive(age);
                strengths[i] = !reduced && active && impulse ? impulse.strength : 0;
            }
            updateImpulse();

            if(!reduced&&(strengths[i]>0||living))animated=true;
        }
        return {hitIndex,changed,count,bounds,clips,tints,meta,strengths,phases,protect,lightCount,lightBounds,lightColor,animated};
    }
    return {frame};
}
