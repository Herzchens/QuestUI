/** A bounded, geometry-only lacquer height/roughness/coverage field.
 * DOM coordinates are measured on invalidation, never sampled as pixels.
 * Existing shoulders remain the authoritative card silhouette.
 */
 import { canvasSurfaceRect, intersectSurface } from "./surfaceRect";

const OWNED_LAYERS=".quest-ui-sakura-ultra-coat,.quest-ui-sakura-ultra-environment,.quest-ui-sakura-ultra-petals";
const SURFACES = ".quest-ui-card,.quest-ui-default-status-product,.quest-ui-dashboard-actionbar-primary,.quest-ui-dashboard-actionbar-destinations,.quest-ui-dashboard-notification-island";
const PROTECTED = ".quest-ui-artwork,.quest-ui-card-main,.quest-ui-card-side,.quest-ui-default-status-identity-row,.quest-ui-default-status-state,button,a,input";
const CAP = 96;
const OBSERVER_CAP = 768;

export function lacquerFieldSize(width: number, height: number): readonly [number, number] {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return [0, 0];
    const scale = Math.min(1, 1200 / Math.max(width, height));
    return [Math.max(1, Math.ceil(width * scale)), Math.max(1, Math.ceil(height * scale))];
}

/** Match the authored safe-inset shoulder in art-direction.css, not a rounded rectangle. */
function shoulder(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    const sx = Math.min(1, w / 30), sy = Math.min(1, h / 26);
    const left = [[13,0],[8,2],[5,6],[5,9],[0,12]];
    ctx.beginPath();
    ctx.moveTo(x+13*sx,y);
    for (const [a,b] of left) ctx.lineTo(x+w-a*sx,y+b*sy);
    for (const [a,b] of [...left].reverse()) ctx.lineTo(x+w-a*sx,y+h-b*sy);
    for (const [a,b] of left) ctx.lineTo(x+a*sx,y+h-b*sy);
    for (const [a,b] of [...left].reverse()) ctx.lineTo(x+a*sx,y+b*sy);
    ctx.closePath();
}

export function createLacquerField(root: HTMLElement, invalidate: () => void, defer: (dispose: () => void) => void, motion = true) {
    const doc = root.ownerDocument;
    const win = doc.defaultView;
    const canvas = doc.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false });
     const frontMask=motion?doc.createElement("canvas"):undefined;
    const frontCtx=frontMask?.getContext("2d");
    if (!ctx || !win) throw Error("Sakura lacquer field unavailable.");
    let closed = false, dirty = true, lastSignature = "";
    let currentRect: DOMRectReadOnly | undefined;
    const mark = () => { if (!closed) { dirty = true; invalidate(); } };
     const resize = new ResizeObserver(mark);
    const observed = new Set<HTMLElement>();
    defer(() => { closed = true; resize.disconnect(); observed.clear(); canvas.width = canvas.height = 1; if(frontMask)frontMask.width=frontMask.height=1; });
    resize.observe(root);
    const mutation = new MutationObserver(records => {
        if (records.some(record => {
            if (record.target instanceof Element && record.target.closest(OWNED_LAYERS)) return false;
            if (record.type !== "childList") return true;
            return [...record.addedNodes, ...record.removedNodes].some(node => !(node instanceof Element && node.matches(OWNED_LAYERS)));
        })) mark();
    });
    defer(() => mutation.disconnect());
    mutation.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "style", "hidden", "data-sakura-ornament"] });
    for (const event of ["scroll", "transitionend", "transitioncancel", "animationend", "animationcancel"] as const) {
        root.addEventListener(event, mark, true);
        defer(() => root.removeEventListener(event, mark, true));
    }
    function paint(_frameRect: DOMRectReadOnly) {
        if (closed || !dirty) return false;
        dirty = false;
        // The shared scheduler may have cached the old popout position. All
        // DOM measurements must use the same current coordinate space.
        const rect = currentRect = canvasSurfaceRect(root);
        const [width,height] = lacquerFieldSize(rect.width,rect.height);
        if (!width || !height) return false;
        const list = root.querySelector<HTMLElement>(".quest-ui-dashboard-content");
        const viewport = list ? intersectSurface(rect, canvasSurfaceRect(list)) : rect;
        const bounds = (b: DOMRectReadOnly) => [b.left-rect.left,b.top-rect.top,b.width,b.height] as const;
        const inside = (b: DOMRectReadOnly,c: DOMRectReadOnly) => b.width>4 && b.height>4 && b.right>c.left && b.bottom>c.top && b.left<c.right && b.top<c.bottom;
        const panels: {box: readonly [number,number,number,number]; clip: readonly [number,number,number,number]; protected: Array<readonly [number,number,number,number]>; card: boolean}[] = [];
        const nextObserved = new Set<HTMLElement>();
        function observe(node: HTMLElement) {
            if (nextObserved.size >= OBSERVER_CAP || nextObserved.has(node)) return;
            nextObserved.add(node);
            if (!observed.has(node)) resize.observe(node);
        }
        if (list) observe(list);
        for (const node of root.querySelectorAll<HTMLElement>(SURFACES)) {
            const card = node.classList.contains("quest-ui-card"), clip = card ? viewport : rect;
            const actual=node.getBoundingClientRect();
            const notification=node.classList.contains("quest-ui-dashboard-notification-island");
            // The parent is the actual ::after cover, whose used dimensions
            // follow the same child width at each expansion frame.
            const pseudo=notification?win!.getComputedStyle(node,"::after"):null;
            const px=pseudo?Number.parseFloat(pseudo.left):0,py=pseudo?Number.parseFloat(pseudo.top):0;
            const pw=pseudo?Number.parseFloat(pseudo.width):actual.width,ph=pseudo?Number.parseFloat(pseudo.height):actual.height;
            const b=notification&&[px,py,pw,ph].every(Number.isFinite)&&pw>0&&ph>0?
                new DOMRect(actual.left+px,actual.top+py,pw,ph):actual;
            if (!inside(b,clip)) continue;
            const style = win!.getComputedStyle(node);
            if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) === 0) continue;
            if (panels.length >= CAP) break;
            const protectedBoxes: Array<readonly [number,number,number,number]> = notification?[bounds(actual)]:[];
            for (const child of node.querySelectorAll<HTMLElement>(PROTECTED)) {
                const q = child.getBoundingClientRect();
                if (inside(q,clip)) {
                    protectedBoxes.push(bounds(q));
                    observe(child);
                }
            }
            panels.push({box:bounds(b),clip:bounds(clip),protected:protectedBoxes,card});
            observe(node);
        }
        for (const node of observed) if (!nextObserved.has(node)) resize.unobserve(node);
        observed.clear();
        for (const node of nextObserved) observed.add(node);
        const radius = Math.max(0, Math.min(rect.width/2,rect.height/2,(Number.parseFloat(win!.getComputedStyle(root).borderTopLeftRadius)||0)-root.clientLeft));
        // Protect controls and foreground in the stationary shell as well as
        // inside cards. The decorative overlay must not tint focus rings.
        const fixedProtected: Array<readonly [number,number,number,number]> = [];
        for (const node of root.querySelectorAll<HTMLElement>(".quest-ui-dashboard-topbar, .quest-ui-dashboard-filter-tools, .quest-ui-dashboard-summary")) {
            for (const child of node.querySelectorAll<HTMLElement>(PROTECTED + ",strong,svg,[role=button],[role=slider]")) {
                const q = child.getBoundingClientRect();
                if (inside(q,rect)) fixedProtected.push(bounds(q));
            }
        }
        const signature = JSON.stringify([width,height,rect.width,rect.height,radius,panels,fixedProtected]);
        if (lastSignature === signature) return false;
        lastSignature = signature;
        if (canvas.width !== width) canvas.width=width;
        if (canvas.height !== height) canvas.height=height;
         if(frontMask&&frontCtx){
            if(frontMask.width!==width)frontMask.width=width;
            if(frontMask.height!==height)frontMask.height=height;
            frontCtx.setTransform(width/rect.width,0,0,height/rect.height,0,0);
            frontCtx.clearRect(0,0,rect.width,rect.height);
            // Petals travel across the entire dashboard, not just card art.
            frontCtx.save();frontCtx.beginPath();frontCtx.roundRect(0,0,rect.width,rect.height,radius);frontCtx.clip();
            frontCtx.fillStyle="white";frontCtx.fillRect(0,0,rect.width,rect.height);frontCtx.restore();
        }
         const c = ctx!;
        c.setTransform(width/rect.width,0,0,height/rect.height,0,0);
        c.fillStyle="black";
        c.fillRect(0,0,rect.width,rect.height);
        // Height rises continuously across each beveled edge. The transparent
        // center of the shell is not coated: the painted landscape stays intact.
        function coat(x:number,y:number,w:number,h:number,edge:number,roughness:number,face:number) {
            const e = Math.min(edge,w/3,h/3);
            // These are encoded geometry channels, not presentation colors.
            const pixel=(height:number,coverage:number)=>"color(srgb "+[height/255,roughness/255,coverage/255].join(" ")+")";
            c.fillStyle=pixel(230,face);
            c.fillRect(x,y,w,h);
            for(const [x0,y0,x1,y1,rx,ry,rw,rh] of [
                [x,y,x,y+e,x,y,w,e], [x,y+h,x,y+h-e,x,y+h-e,w,e],
                [x,y,x+e,y,x,y,e,h], [x+w,y,x+w-e,y,x+w-e,y,e,h]
            ]) {
                const g=c.createLinearGradient(x0,y0,x1,y1);
                g.addColorStop(0,pixel(18,0));
                g.addColorStop(.28,pixel(95,255));
                g.addColorStop(.70,pixel(205,165));
                g.addColorStop(1,pixel(230,face));
                c.fillStyle=g;c.fillRect(rx,ry,rw,rh);
            }
        }
        c.save();c.beginPath();c.roundRect(0,0,rect.width,rect.height,radius);c.clip();
        coat(0,0,rect.width,rect.height,12,78,0);
        for(const panel of panels){
            const [x,y,w,h]=panel.box;
            c.save();c.beginPath();c.rect(...panel.clip);c.clip();
            const inset = Math.min(3,w/8,h/8);
            shoulder(c,x+inset,y+inset,w-2*inset,h-2*inset);c.clip();
            coat(x+inset,y+inset,w-2*inset,h-2*inset,panel.card?10:7,panel.card?64:60,0);
            // Clear reflection from real controls, thumbnail, and text blocks;
            // never tint the semantic foreground or change the hit target.
            c.fillStyle="black";
            for(const [px,py,pw,ph] of panel.protected)c.fillRect(px-1,py-1,pw+2,ph+2);
            c.restore();
            // Keep a continuous foreground flight path. Attenuate over
            // foreground text/controls, instead of cutting holes in petals.
            if(frontCtx){
                frontCtx.save();frontCtx.beginPath();frontCtx.rect(...panel.clip);frontCtx.clip();
                frontCtx.globalCompositeOperation="destination-out";frontCtx.globalAlpha=.76;
                // Protected groups overlap their buttons; paint the union once.
                frontCtx.beginPath();
                for(const [px,py,pw,ph] of panel.protected)frontCtx.rect(px-2,py-2,pw+4,ph+4);
                frontCtx.fill();frontCtx.restore();
            }
        }
        c.restore();
        for (const [x,y,w,h] of fixedProtected) {
            c.fillStyle = "black"; c.fillRect(x-3,y-3,w+6,h+6);

        }
        if(frontCtx){
            frontCtx.save();frontCtx.globalCompositeOperation="destination-out";frontCtx.globalAlpha=.76;
            frontCtx.beginPath();
            for(const [x,y,w,h] of fixedProtected)frontCtx.rect(x-3,y-3,w+6,h+6);
            frontCtx.fill();frontCtx.restore();
        }
        return true;
    }
    return {canvas,frontMask:frontCtx?frontMask:undefined,paint,mark,rect:()=>currentRect};
}
