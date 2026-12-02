// R is lens thickness; G is the owning material ID; B is occupancy.
// Retain the parent ID through solid holes, never create a second lens.
export const FLUID=255, RIGID=128, TEXT=64;
export const SOLID_SELECTOR="button,svg,img,a[href],input,select,textarea,[role=button],[role=checkbox],[role=radio],.quest-ui-artwork,.quest-ui-type-badge,.quest-ui-progress-ring,.quest-ui-achievement-progress-segments,.quest-ui-card-orion-state,.quest-ui-card-ignored-state,.quest-ui-version-chip,.quest-ui-product-update-chip,.quest-ui-orb-glyph,.quest-ui-graphics-gauge,.quest-ui-graphics-thumb,.quest-ui-notification-center-avatar,.quest-ui-notification-center-row-artwork,.quest-ui-event-severity,.quest-ui-event-detail-hero-icon,.quest-ui-filter-list-box,.quest-ui-dashboard-choice-list-radio,.quest-ui-dashboard-notification-icon";
type Clip=readonly[number,number,number,number];
export interface SolidObstacle {id:number;x:number;y:number;w:number;h:number;r:number;kind:number;clip:Clip;}
export function roundedDistance(px:number,py:number,x:number,y:number,w:number,h:number,r:number){
    const qx=Math.abs(px-x-w/2)-w/2+r,qy=Math.abs(py-y-h/2)-h/2+r;
    // In the flat interior the hypot term is exactly zero.
    if(qx<=0&&qy<=0)return Math.max(qx,qy)-r;
    return Math.hypot(Math.max(qx,0),Math.max(qy,0))+Math.min(Math.max(qx,qy),0)-r;
}
export function rasterSolids(data:Uint8ClampedArray,w:number,h:number,sx:number,sy:number,solids:readonly SolidObstacle[]){
    // Occupancy and optical thickness are independent. Do not emboss a
    // rectangular text box or a permanent moat around a solid. Only the
    // moving fluid normal is attenuated by the occupancy at composite time.
    for(const s of solids){
        const x0=Math.max(0,Math.floor(Math.max(s.x,s.clip[0])*sx)),x1=Math.min(w,Math.ceil(Math.min(s.x+s.w,s.clip[2])*sx));
        const y0=Math.max(0,Math.floor(Math.max(s.y,s.clip[1])*sy)),y1=Math.min(h,Math.ceil(Math.min(s.y+s.h,s.clip[3])*sy));
        for(let y=y0;y<y1;y++){
            const py=(y+.5)/sy;
            if(py<s.clip[1]||py>=s.clip[3])continue;
            const row=y*w*4;
            for(let x=x0;x<x1;x++){
                const px=(x+.5)/sx;
                if(px<s.clip[0]||px>=s.clip[2])continue;
                const i=row+x*4;if(data[i+1]!==s.id||data[i+2]===0)continue;
                if(roundedDistance(px,py,s.x,s.y,s.w,s.h,s.r)<=0){data[i+2]=data[i+2]===RIGID||s.kind===RIGID?RIGID:TEXT;}
            }
        }
    }
}
// Continuous bevel profile: height and slope vanish smoothly at the two
// ends of the bevel. Coverage fades only along the outer material edge.
export function bevelProfile(depth:number,edge:number){
    const t=Math.max(0,Math.min(1,depth/Math.max(.001,edge)));
    const coverage=Math.max(0,Math.min(1,depth/1.4));
    return {height:32+210*t*t*(3-2*t),slope:Math.min(.68,(210/255)*6*t*(1-t)*3.2/Math.max(.001,edge)),coverage:coverage*coverage*(3-2*coverage)};
}
function radius(style:CSSStyleDeclaration,b:DOMRectReadOnly){
    const raw=style.borderTopLeftRadius;
    return Math.min(b.width/2,b.height/2,Math.max(0,(Number.parseFloat(raw)||0)*(raw.endsWith("%")?Math.min(b.width,b.height)/100:1)));
}
function clipObstacle(node:Element,owner:HTMLElement,rect:DOMRectReadOnly,initial:Clip,win:Window,cache:Map<Element,Clip>):Clip{
    const parent=node.parentElement;
    if(!parent||parent===owner||!owner.contains(parent))return initial;
    const hit=cache.get(parent);if(hit)return hit;
    let [l,t,r,b]=clipObstacle(parent,owner,rect,initial,win,cache);
    const style=win.getComputedStyle(parent);
    if(/auto|scroll|hidden|clip/.test(style.overflowX+" "+style.overflowY)){
        const q=parent.getBoundingClientRect();
        if(/auto|scroll|hidden|clip/.test(style.overflowX)){l=Math.max(l,q.left-rect.left);r=Math.min(r,q.right-rect.left);}
        if(/auto|scroll|hidden|clip/.test(style.overflowY)){t=Math.max(t,q.top-rect.top);b=Math.min(b,q.bottom-rect.top);}
    }
    const result=[l,t,r,b] as const;cache.set(parent,result);return result;
}
export function collectSolids(owner:HTMLElement,id:number,rect:DOMRectReadOnly,clip:Clip,limit:number){
    const doc=owner.ownerDocument,win=doc.defaultView!,result:SolidObstacle[]=[];
    const rigid=new Set<Element>(),clips=new Map<Element,Clip>();
    const own=(node:Element)=>{const parent=node.closest(".quest-ui-ultra-secondary");return !parent||parent===owner||!owner.contains(parent);};
    const append=(b:DOMRectReadOnly,r:number,kind:number,node:Element)=>{
        if(result.length>=limit||b.width<1||b.height<1)return;
        const x=b.left-rect.left,y=b.top-rect.top,cl=clipObstacle(node,owner,rect,clip,win,clips);
        if(x+b.width<=cl[0]||x>=cl[2]||y+b.height<=cl[1]||y>=cl[3])return;
        result.push({id,x,y,w:b.width,h:b.height,r,kind,clip:cl});
    };
    for(const node of owner.querySelectorAll<HTMLElement>(SOLID_SELECTOR)){
        if(result.length>=limit)break;
        if(!own(node))continue;
        if(node.closest(".quest-ui-liquid-ultra-lens,.quest-ui-liquid-ultra-backdrop-preview,.quest-ui-card-backdrop,.quest-ui-default-cover-fallback"))continue;
        const ancestor=node.parentElement?.closest(SOLID_SELECTOR);
        if(ancestor&&rigid.has(ancestor)&&!node.matches(".quest-ui-type-badge"))continue;
        const b=node.getBoundingClientRect(),style=win.getComputedStyle(node);
        if(style.visibility==="hidden"||style.display==="none"||Number(style.opacity)===0)continue;
        // A transparent full-width option is a row, not a giant solid slab.
        // Its actual text and icon below are still protected.
        if(node.matches("button,[role=button]")&&b.width>owner.clientWidth*.82&&b.height<70&&!node.matches(".quest-ui-card-action"))continue;
        const count=result.length;append(b,node.matches(".quest-ui-progress-ring,.quest-ui-graphics-thumb")?Math.min(b.width,b.height)/2:radius(style,b),RIGID,node);if(result.length>count)rigid.add(node);
    }
    const walker=doc.createTreeWalker(owner,NodeFilter.SHOW_TEXT),range=doc.createRange();
    let visited=0;
    while(result.length<limit&&visited++<1600&&walker.nextNode()){
        const text=walker.currentNode,parent=text.parentElement;
        if(!parent||!own(parent)||!text.textContent?.trim()||parent.closest("svg,style,script,.quest-ui-card-backdrop,.quest-ui-liquid-ultra-lens,.quest-ui-liquid-ultra-backdrop-preview"))continue;
        const ancestor=parent.closest(SOLID_SELECTOR);if(ancestor&&rigid.has(ancestor))continue;
        const style=win.getComputedStyle(parent);if(style.visibility==="hidden"||style.display==="none"||Number(style.opacity)===0)continue;
        range.selectNodeContents(text);
        for(const b of range.getClientRects()){
            if(result.length>=limit)break;
            append(b,Math.min(1,b.height/2,b.width/2),TEXT,parent);
        }
    }
    return result;
}

// Geometry-only height texture: no captured DOM pixels, no artwork requests.
// A single bounded field describes the independent rounded liquid lenses.
export function createLensField(root: HTMLElement, invalidate: () => void, defer: (dispose: () => void) => void, portal=false) {
    const doc = root.ownerDocument, win = doc.defaultView!;
    const canvas = doc.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
    const normalCanvas=doc.createElement("canvas"),normalCtx=normalCanvas.getContext("2d",{alpha:false});
    if (!ctx||!normalCtx) throw Error("Liquid lens field unavailable.");
    const selectors = ".quest-ui-card,.quest-ui-dashboard-actionbar-primary,.quest-ui-dashboard-actionbar-destinations,.quest-ui-default-status-product,.quest-ui-dashboard-notification-island,.quest-ui-dashboard-palette-button,.quest-ui-dashboard-orb-balance,.quest-ui-summary-chip,.quest-ui-dashboard-filter-control";
    let dirty = true, closed = false;
    const mark = () => { if (!closed) { dirty = true; invalidate(); } };
    const observer = new MutationObserver(records => {
        if (records.some(record => {
            if (record.target instanceof Element && record.target.closest(".quest-ui-liquid-ultra-lens,.quest-ui-liquid-ultra-backdrop-preview")) return false;
            if (record.type !== "childList") return true;
            return [...record.addedNodes, ...record.removedNodes].some(node => !(node instanceof Element && node.matches(".quest-ui-liquid-ultra-lens,.quest-ui-liquid-ultra-backdrop-preview")));
        })) mark();
    });
    defer(() => { closed = true; observer.disconnect(); canvas.width = canvas.height = normalCanvas.width = normalCanvas.height = 1; });
    observer.observe(root, { childList: true, subtree: true, attributes: true, characterData:true, attributeFilter: ["class", "style", "disabled", "aria-disabled"] });
    for (const event of ["scroll", "load", "transitionend", "transitioncancel", "animationend", "animationcancel"] as const) {
        root.addEventListener(event, mark, true);
        defer(() => root.removeEventListener(event, mark, true));
    }
    doc.fonts?.addEventListener("loadingdone",mark);
    defer(()=>doc.fonts?.removeEventListener("loadingdone",mark));
    const resize = new ResizeObserver(mark);
    defer(() => resize.disconnect());
    resize.observe(root);
    const observed = new Set<HTMLElement>();
    let previousGeometry = "";
    let pixels:ImageData|undefined,normalPixels:ImageData|undefined;
    defer(()=>{pixels=normalPixels=undefined;});
    let identities = new Map<HTMLElement,number>();
    defer(() => identities.clear());
    defer(() => observed.clear());
    function paint(rect: DOMRectReadOnly) {
        if (closed || !dirty) return false;
        dirty = false;
        const scale = Math.min(1, 1024 / Math.max(rect.width, rect.height));
        const w = Math.max(1, Math.ceil(rect.width * scale)), h = Math.max(1, Math.ceil(rect.height * scale));
        const surfaces: Array<{id:number;x:number;y:number;w:number;h:number;r:number;edge:number;strength:number;clip:readonly [number,number,number,number]}> = [];
        const solids:SolidObstacle[]=[];
        const owners:HTMLElement[]=[];
        const viewport = root.querySelector(".quest-ui-dashboard-content")?.getBoundingClientRect();
        let visible = 0;
        let reset = false;
        const nextIds = new Map<HTMLElement,number>(), occupied = new Set(identities.values());
        const nextObserved = new Set<HTMLElement>();
        const nodes = portal?[root]:[...root.querySelectorAll<HTMLElement>(selectors)];
        // Reuse a live identity, but do not recycle an ID from the previous mask.
        for (const node of nodes) {
            if(!portal&&node.parentElement?.closest(selectors))continue;
            const b = node.getBoundingClientRect();
            const card = node.closest(".quest-ui-card");
            const clip = card && viewport ? viewport : rect;
            if (b.width < 6 || b.height < 6 || b.right <= clip.left || b.left >= clip.right || b.bottom <= clip.top || b.top >= clip.bottom) continue;
            const style = win.getComputedStyle(node);
            if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) continue;
            if (++visible > 160) break;
            let id = identities.get(node);
            if (id === undefined) {
                for (let candidate=1;candidate<=254;candidate++) if (!occupied.has(candidate)) { id=candidate;occupied.add(candidate);break; }
                if (id === undefined) { reset=true;id=visible; }
            }
            nextIds.set(node,id);
            nextObserved.add(node);
            if (!observed.has(node)) resize.observe(node);
            const x = b.left - rect.left, y = b.top - rect.top;
            const cornerRadius=radius(style,b);
            const edge = Math.min(node.matches(".quest-ui-card")?5.5:3.5, b.width / 5, b.height / 5);
            const strength = node.matches(":disabled,[aria-disabled=true]") ? .48 : card?.classList.contains("quest-ui-card-expired") ? .64 : 1;
            owners.push(node);
            surfaces.push({id,x,y,w:b.width,h:b.height,r:cornerRadius,edge,strength,clip:[clip.left-rect.left,clip.top-rect.top,clip.right-rect.left,clip.bottom-rect.top]});
        }
        for (const node of observed) if (!nextObserved.has(node)) resize.unobserve(node);
        observed.clear();
        for (const node of nextObserved) observed.add(node);
        if(reset){
            // Extreme catalogue churn can exhaust the one-frame ID quarantine.
            // Renumber everything and explicitly discard old physical state.
            let id=0;
            for(const node of nextIds.keys())nextIds.set(node,++id);
            surfaces.forEach((surface,i)=>{surface.id=i+1;});
        }
        identities=nextIds;
        for(let i=0;i<surfaces.length&&solids.length<768;i++){
            // Even a small standalone lens can contain protected text.
            solids.push(...collectSolids(owners[i],surfaces[i].id,rect,surfaces[i].clip,Math.min(192,768-solids.length)));
        }
        const signature = JSON.stringify([w,h,rect.width,rect.height,surfaces,solids]);
        if (!reset && signature === previousGeometry) return false;
        previousGeometry = signature;
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        if(!pixels||pixels.width!==w||pixels.height!==h)pixels=ctx!.createImageData(w,h);
        else pixels.data.fill(0);
        const data=pixels;
        if(normalCanvas.width!==w)normalCanvas.width=w;
        if(normalCanvas.height!==h)normalCanvas.height=h;
        if(!normalPixels||normalPixels.width!==w||normalPixels.height!==h)normalPixels=normalCtx!.createImageData(w,h);
        const normals=normalPixels.data;
        for(let i=0;i<normals.length;i+=4){normals[i]=normals[i+1]=128;normals[i+2]=0;normals[i+3]=255;}
        const sx = w/rect.width, sy = h/rect.height;
        // Evaluate the rounded-rectangle signed distance at pixel centers.
        // No blended IDs: an antialiased RGB mask could invent a third lens.
        for (const s of surfaces) {
            const x0 = Math.max(0,Math.floor(Math.max(s.x,s.clip[0])*sx));
            const x1 = Math.min(w,Math.ceil(Math.min(s.x+s.w,s.clip[2])*sx));
            const y0 = Math.max(0,Math.floor(Math.max(s.y,s.clip[1])*sy));
            const y1 = Math.min(h,Math.ceil(Math.min(s.y+s.h,s.clip[3])*sy));
            const flatHeight=Math.round(242*s.strength),flatDepth=Math.max(1.4,s.edge);
            for(let y=y0;y<y1;y++){
                const py=(y+.5)/sy;
                if(py<s.clip[1]||py>=s.clip[3])continue;
                const qy=Math.abs(py-s.y-s.h/2)-s.h/2+s.r,row=y*w*4;
                for(let x=x0;x<x1;x++){
                const px=(x+.5)/sx;
                if(px<s.clip[0]||px>=s.clip[2])continue;
                const qx=Math.abs(px-s.x-s.w/2)-s.w/2+s.r;
                const d=qx<=0&&qy<=0?Math.max(qx,qy)-s.r:Math.hypot(Math.max(qx,0),Math.max(qy,0))+Math.min(Math.max(qx,qy),0)-s.r;
                if(d>0)continue;
                const i=row+x*4;
                // Most texels are flat core. Avoid allocating a profile or
                // computing another corner normal there.
                if(-d>=flatDepth){
                    data.data[i]=flatHeight;data.data[i+1]=s.id;data.data[i+2]=255;
                    normals[i]=normals[i+1]=128;normals[i+2]=255;continue;
                }
                const profile=bevelProfile(-d,s.edge);
                data.data[i]=Math.round(profile.height*s.strength);
                data.data[i+1]=s.id;data.data[i+2]=255;
                // Analytic gradient of the rounded rectangle, directed
                // inward. No finite differences of quantized mask IDs.
                const ox=Math.max(qx,0),oy=Math.max(qy,0),len=Math.hypot(ox,oy);
                const nx=len>0?ox/len:qx>qy?1:0,ny=len>0?oy/len:qx>qy?0:1;
                const signX=px<s.x+s.w/2?1:-1,signY=py<s.y+s.h/2?-1:1;
                normals[i]=128+127*nx*signX*profile.slope*s.strength;
                normals[i+1]=128+127*ny*signY*profile.slope*s.strength;
                normals[i+2]=255*profile.coverage;
                }
            }
        }
        rasterSolids(data.data,w,h,sx,sy,solids);
        // Opaque upload preserves exact integer channel values.
        for(let i=3;i<data.data.length;i+=4)data.data[i]=255;
        ctx!.putImageData(data,0,0);normalCtx!.putImageData(normalPixels,0,0);
        return {reset};
    }
    return { canvas, normalCanvas, paint, mark };
}
