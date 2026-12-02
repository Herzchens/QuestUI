import type { ThemeRenderContext } from "../../rendering";

const TYPES=".quest-ui-filter-list,.quest-ui-dashboard-choice-list,.quest-ui-graphics-menu,.quest-ui-notification-center-panel,.quest-ui-update-panel,.quest-ui-event-log-panel,.quest-ui-event-detail,.quest-ui-event-sort-menu,.quest-ui-event-filter-menu";
const SELECTOR=TYPES.split(",").map(type=>".quest-ui-quality-ultra.quest-ui-ultra-secondary"+type).join(",");
type Mount=(context:ThemeRenderContext)=>void;

/** Only the currently selected detached portal owns a renderer. A nested
 * dropdown replaces the parent's GPU session; all other portals keep CSS.
 * No global style changes, context sharing hacks, or permanent DOM polling. */
export function mountLiquidPortals(context:ThemeRenderContext,mount:Mount){
    const doc=context.root.ownerDocument,win=doc.defaultView!;
    const candidates=new Set<HTMLElement>();
    let active:HTMLElement|null=null,preferred:HTMLElement|null=null,close:(()=>void)|undefined,frame:number|null=null,closed=false;
    const resize=new ResizeObserver(schedule);
    function track(node:Element){
        if(!(node instanceof HTMLElement)||!node.matches(SELECTOR)||candidates.has(node))return;
        candidates.add(node);resize.observe(node);preferred=node;schedule();
    }
    function untrack(node:HTMLElement){candidates.delete(node);resize.unobserve(node);if(preferred===node)preferred=null;}
    function visible(node:HTMLElement){
        if(!node.isConnected||!node.matches(SELECTOR)||!node.getClientRects().length)return false;
        const b=node.getBoundingClientRect(),style=win.getComputedStyle(node);
        return b.width>8&&b.height>8&&b.right>0&&b.bottom>0&&b.left<win.innerWidth&&b.top<win.innerHeight&&style.visibility!=="hidden"&&style.display!=="none"&&style.getPropertyValue("--quest-ui-glass-ultra-lens").trim()!=="";
    }
    function release(){
        const dispose=close;close=undefined;active=null;dispose?.();
    }
    function select(){
        frame=null;
        if(closed||context.signal.aborted||!context.root.isConnected){release();return;}
        for(const candidate of candidates)if(!candidate.isConnected||!candidate.matches(SELECTOR))untrack(candidate);
        const next=preferred&&visible(preferred)?preferred:active&&visible(active)?active:[...candidates].reverse().find(visible)??null;
        preferred=null;
        if(next===active)return;
        release();
        if(!next)return;
        active=next;
        const controller=new AbortController(),disposers:Array<()=>void>=[];
        close=()=>{
            controller.abort();
            for(const dispose of disposers.splice(0).reverse())try{dispose();}catch(error){console.warn("[QuestUI] Liquid portal cleanup failed.",error);}
        };
        try{
            mount(Object.freeze({...context,root:next,signal:controller.signal,defer:(dispose:()=>void)=>disposers.push(dispose)}));
        }catch(error){
            release();
            console.warn("[QuestUI] Liquid portal renderer unavailable.",error);
        }
    }
    function schedule(){
        if(closed||context.signal.aborted||frame!==null)return;
        frame=win.requestAnimationFrame(select);
    }
    function onInteraction(event:Event){
        const node=event.target instanceof Element?event.target.closest<HTMLElement>(SELECTOR):null;
        if(node&&node!==active){track(node);preferred=node;schedule();}
    }
    const observer=new MutationObserver(records=>{
        for(const record of records){
            if(record.type==="attributes"){
                const node=record.target;
                if(node instanceof HTMLElement&&(candidates.has(node)||node.matches(TYPES))){
                    if(node.matches(SELECTOR))track(node);else if(candidates.has(node))untrack(node);
                    schedule();
                }
                continue;
            }
            for(const node of record.addedNodes){
                if(!(node instanceof Element)||node.matches(".quest-ui-liquid-ultra-lens,.quest-ui-liquid-ultra-backdrop-preview"))continue;
                track(node);
                for(const child of node.querySelectorAll(SELECTOR))track(child);
            }
        }
        if(active&&!active.isConnected)release();
        for(const node of candidates)if(!node.isConnected){untrack(node);schedule();}
        if(!active&&candidates.size)schedule();
    });
    observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class","style","hidden"]});
    for(const node of doc.querySelectorAll(SELECTOR))track(node);
    doc.addEventListener("pointerover",onInteraction,true);doc.addEventListener("focusin",onInteraction,true);
    function dispose(){
        if(closed)return;
        closed=true;observer.disconnect();resize.disconnect();
        if(frame!==null)win.cancelAnimationFrame(frame);
        frame=null;candidates.clear();preferred=null;
        doc.removeEventListener("pointerover",onInteraction,true);doc.removeEventListener("focusin",onInteraction,true);
        release();
    }
    context.defer(dispose);
    return dispose;
}
