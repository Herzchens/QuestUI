/** Detached surfaces explicitly marked as dashboard Ultra by the native
 * popout owners. Never acquire a second WebGL context for a portal. */
const TYPES=".quest-ui-filter-list,.quest-ui-dashboard-choice-list,.quest-ui-graphics-menu,.quest-ui-notification-center-panel,.quest-ui-update-panel,.quest-ui-event-log-panel,.quest-ui-event-detail,.quest-ui-event-sort-menu,.quest-ui-event-filter-menu";
const SELECTOR=TYPES.split(",").map(t=>".quest-ui-quality-ultra.quest-ui-ultra-secondary"+t).join(",");
export function watchPaperPortals(root:HTMLElement,changed:()=>void){
    const doc=root.ownerDocument,win=doc.defaultView!,roots=new Set<HTMLElement>();
    const add=(el:Element)=>{
        if(el instanceof win.HTMLElement&&!root.contains(el)&&el.matches(SELECTOR)&&!roots.has(el)){roots.add(el);return true;}
        return false;
    };
    const scan=(el:Element)=>{
        let dirty=add(el);
        for(const p of el.querySelectorAll(SELECTOR))dirty=add(p)||dirty;
        return dirty;
    };
    const observer=new win.MutationObserver(records=>{
        let dirty=false;
        for(const p of roots)if(!p.isConnected||!p.matches(SELECTOR)){roots.delete(p);dirty=true;}
        for(const record of records){
            if(record.type==="attributes"){
                if(record.target instanceof win.Element&&record.target.matches(TYPES))dirty=add(record.target)||dirty;
            }else for(const node of record.addedNodes){
                if(node instanceof win.Element&&!root.contains(node)&&!node.matches("canvas"))dirty=scan(node)||dirty;
            }
        }
        if(dirty)changed();
    });
    observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
    scan(doc.body);
    return {roots,dispose(){observer.disconnect();roots.clear();}};
}
