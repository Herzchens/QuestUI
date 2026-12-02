import {createPetalWorld,petalBudget,windAt} from "./wind";
import {canvasSurfaceRect, intersectSurface} from "./surfaceRect";

/** Atmospheric and near-petal passes share the lacquer scheduler.
 * All petals fly over the dashboard, with reduced opacity over native controls.
 * No additional RAF, WebGL context, timer, external asset, or global hook.
 */
export function mountSakuraEnvironment(root:HTMLElement,reducedMotion:boolean,defer:(dispose:()=>void)=>void,frontMask?:HTMLCanvasElement){
    const doc=root.ownerDocument,win=doc.defaultView;
    if(!win)return;
    const canvas=doc.createElement("canvas");
    const ctx=canvas.getContext("2d");
    if(!ctx)return;
    canvas.className="quest-ui-sakura-ultra-environment";
    canvas.setAttribute("aria-hidden","true");
    canvas.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;";
    // Visual palette belongs to the theme CSS; the renderer consumes it.
    const style=win.getComputedStyle(root);
    const palette={
        far:style.getPropertyValue("--quest-ui-sakura-ultra-petal-halo").trim(),light:style.getPropertyValue("--quest-ui-sakura-ultra-petal-light").trim(),mid:style.getPropertyValue("--quest-ui-sakura-ultra-petal-mid").trim(),
        shade:style.getPropertyValue("--quest-ui-sakura-ultra-petal-shade").trim(),dark:style.getPropertyValue("--quest-ui-sakura-ultra-petal-dark").trim(),rim:style.getPropertyValue("--quest-ui-sakura-ultra-petal-rim").trim(),
        vein:style.getPropertyValue("--quest-ui-sakura-ultra-petal-vein").trim(),sun:style.getPropertyValue("--quest-ui-sakura-ultra-sun").trim(),sunFade:style.getPropertyValue("--quest-ui-sakura-ultra-sun-fade").trim(),
        ray:style.getPropertyValue("--quest-ui-sakura-ultra-ray").trim(),water:style.getPropertyValue("--quest-ui-sakura-ultra-water").trim()
    };
    if(Object.values(palette).some(v=>!v||!win.CSS.supports("color",v)))return;
    const front=frontMask&&!reducedMotion?doc.createElement("canvas"):undefined;
    const frontCtx=front?.getContext("2d");
    if(front&&frontCtx){
        front.className="quest-ui-sakura-ultra-petals";
        front.setAttribute("aria-hidden","true");
        front.style.cssText=canvas.style.cssText;
    }
    const sprites:HTMLCanvasElement[]=[];
    let closed=false, lastTime=0, lastPaint=-Infinity, lastW=0,lastH=0, lastDpr=0, lastRect:DOMRectReadOnly|undefined;
    let pointer:{x:number;y:number;time:number}|undefined,pending:{x:number;y:number;time:number}|undefined;
    let click:{x:number;y:number}|undefined,scrollForce=0;
    const claims=new Set<HTMLElement>();
    let glow:CanvasGradient|undefined;
    let raySprite:HTMLCanvasElement|undefined,waterSprite:HTMLCanvasElement|undefined;
    const world=createPetalWorld();
    const listeners:Array<()=>void>=[];
    defer(()=>{
        closed=true;
        for(const remove of listeners.splice(0).reverse())remove();
        world.clear();claims.clear();glow=undefined;
        for(const sprite of [...sprites,raySprite,waterSprite])if(sprite)sprite.width=sprite.height=1;
        sprites.length=0;raySprite=waterSprite=undefined;
        canvas.width=canvas.height=1;canvas.remove();
        if(front){front.width=front.height=1;front.remove();}
    });
    function sprite(depth:number){
        const image=doc.createElement("canvas");image.width=image.height=64;
        const c=image.getContext("2d");
        if(!c)return image;
        c.translate(32,32);
        if(depth===0){c.shadowColor=palette.far;c.shadowBlur=4;}
        const color=c.createLinearGradient(-13,-20,18,22);
        color.addColorStop(0,palette.light);color.addColorStop(.43,palette.mid);color.addColorStop(.83,palette.shade);color.addColorStop(1,palette.dark);
        c.fillStyle=color;c.beginPath();
        // Single obovate petal, with the characteristic shallow apical notch.
        c.moveTo(0,24);c.bezierCurveTo(-8,13,-21,2,-19,-12);
        c.bezierCurveTo(-18,-25,-7,-29,0,-19);
        c.bezierCurveTo(7,-29,18,-25,19,-12);
        c.bezierCurveTo(21,2,8,13,0,24);c.closePath();c.fill();
        c.shadowBlur=0;c.strokeStyle=palette.rim;c.lineWidth=.8;c.stroke();
        c.strokeStyle=palette.vein;c.lineWidth=.8;c.beginPath();c.moveTo(0,21);c.quadraticCurveTo(-3,4,0,-14);c.stroke();
        return image;
    }
    if(!reducedMotion)for(let i=0;i<3;i++)sprites.push(sprite(i));
    // The gradient itself is static. Cache narrow soft-light sprites and
    // vary their transforms, not their rasterization, on each frame.
    function lightSprite(ray:boolean){
        const image=doc.createElement("canvas");
        image.width=ray?512:128;image.height=ray?64:8;
        const c=image.getContext("2d");
        if(!c)return;
        const g=c.createLinearGradient(0,0,image.width,0);
        g.addColorStop(0,ray?palette.ray:"transparent");
        if(!ray)g.addColorStop(.5,palette.water);
        g.addColorStop(1,"transparent");c.fillStyle=g;
        if(ray){
            c.beginPath();c.moveTo(0,30);c.lineTo(image.width,0);
            c.lineTo(image.width,image.height);c.lineTo(0,34);c.closePath();c.fill();
        }else c.fillRect(0,0,image.width,image.height);
        return image;
    }
    raySprite=lightSprite(true);waterSprite=lightSprite(false);
    function listen<K extends keyof HTMLElementEventMap>(name:K,fn:(e:HTMLElementEventMap[K])=>void,options?:AddEventListenerOptions){
        root.addEventListener(name,fn,options);
        listeners.push(()=>root.removeEventListener(name,fn,options?.capture));
    }
    let scrollNode:HTMLElement|undefined,scrollTop=0;
    const reset=()=>{pointer=pending=click=undefined;scrollForce=0;claims.clear();scrollNode=undefined;world.resetInput();};
    if(!reducedMotion){
        listen("pointermove",e=>{if(e.isPrimary)pending={x:e.clientX,y:e.clientY,time:e.timeStamp};},{passive:true});
        listen("pointerleave",()=>{pointer=pending=undefined;});
        listen("pointercancel",reset);
        listen("pointerdown",e=>{if(e.isPrimary&&e.button===0)click={x:e.clientX,y:e.clientY};},{passive:true});
        listen("scroll",e=>{
            const target=e.target;
            if(!(target instanceof HTMLElement)||!target.classList.contains("quest-ui-dashboard-content"))return;
            if(scrollNode===target)scrollForce=Math.max(-.8,Math.min(.8,scrollForce+(target.scrollTop-scrollTop)/100));
            scrollNode=target;scrollTop=target.scrollTop;
        },{passive:true,capture:true});
        // A reward burst follows only an observed rendered claimed transition.
        // No action interception, progress mutation, or Quest state access.
        const observer=new MutationObserver(records=>{
            if(closed||doc.hidden||!lastRect)return;
            // Queue only genuine claimed transitions. Never force layout from
            // a MutationObserver that also sees ordinary progress updates.
            for(const record of records){
                if(claims.size>=4)break;
                const target=record.target;
                if(target instanceof HTMLElement&&target.classList.contains("quest-ui-card")&&
                    target.classList.contains("quest-ui-card-claimed")&&
                    (record.oldValue??"").split(/\s+/).includes("quest-ui-card-claimable"))claims.add(target);
            }
        });
        listeners.push(()=>observer.disconnect());
        observer.observe(root,{subtree:true,attributes:true,attributeFilter:["class"],attributeOldValue:true});
        doc.addEventListener("visibilitychange",reset);listeners.push(()=>doc.removeEventListener("visibilitychange",reset));
    }
    root.appendChild(canvas);
    if(front&&frontCtx)root.appendChild(front);
    function drawPetals(c:CanvasRenderingContext2D,w:number,h:number,sx:number,sy:number,side:number){
        for(let depth=0;depth<3;depth++)for(const p of world.petals){
            if(Math.min(2,Math.floor(p.depth*3))!==depth)continue;
            const x=p.x*w,y=p.y*h,size=p.size*(.78+.5*p.depth);
            if(x<-size||x>w+size||y<-size||y>h+size)continue;
            const tilt=Math.cos(p.tilt);
            const nearLight=Math.exp(-((x-sx)**2+(y-sy)**2)/Math.max(1,side*side*.09));
            c.save();c.translate(x,y);c.rotate(p.roll);c.scale((tilt<0?-1:1)*Math.max(.16,Math.abs(tilt)),1);
            c.globalAlpha=(.24+.49*p.depth+.12*nearLight)*(p.burst?Math.min(1,p.life*1.8):1) ;
            c.drawImage(sprites[Math.min(2,Math.floor(p.depth*3))],-size,-size,size*2,size*2);c.restore();
        }
    }
    function paintFront(w:number,h:number,sx:number,sy:number,side:number){
        if(!front||!frontCtx||!frontMask)return;
        const scale=Math.min(win!.devicePixelRatio||1,1.5,Math.sqrt(900000/(w*h)),2048/w,2048/h);
        const fw=Math.max(1,Math.floor(w*scale)),fh=Math.max(1,Math.floor(h*scale));
        if(front.width!==fw)front.width=fw;
        if(front.height!==fh)front.height=fh;
        frontCtx.setTransform(fw/w,0,0,fh/h,0,0);frontCtx.clearRect(0,0,w,h);
        drawPetals(frontCtx,w,h,sx,sy,side);
        frontCtx.save();frontCtx.globalCompositeOperation="destination-in";
        frontCtx.drawImage(frontMask,0,0,w,h);frontCtx.restore();
    }
    function paint(rect:DOMRectReadOnly,elapsed:number,maskChanged=false){
        if(closed||rect.width<=0||rect.height<=0)return;
        lastRect=rect;
        const w=rect.width,h=rect.height;
        // Native resolution is preserved for the main lacquer pass. This
        // atmospheric layer is deliberately bandwidth-bounded.
        const scale=Math.min(win!.devicePixelRatio||1,1.5,Math.sqrt(1400000/(w*h)),2048/w,2048/h);
        const resized=w!==lastW||h!==lastH||scale!==lastDpr;
        const side=Math.max(w,h),ox=w-side,oy=(h-side)/2;
        const sx=ox+side*.79,sy=oy+side*.37;
        // The primary clearcoat remains native-resolution and display-rate.
        // Bound this CPU-painted secondary pass independently to 90 Hz.
        if(!resized&&(reducedMotion||elapsed-lastPaint<1/90-1e-5)){
            // Reclip immediately on scroll without advancing the world or sky.
            if(maskChanged)paintFront(w,h,sx,sy,side);
            return;
        }
        lastPaint=elapsed;
        if(resized){
            lastW=w;lastH=h;lastDpr=scale;
            canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
            world.resize(reducedMotion?0:petalBudget(w,h));reset();glow=undefined;
            scrollNode=root.querySelector<HTMLElement>(".quest-ui-dashboard-content")??undefined;
            scrollTop=scrollNode?.scrollTop??0;
        }
        if(!reducedMotion){
            // Only sample the current popout position when there is input.
            // A translation may not resize the root or invalidate its field.
            const inputRect=pending||click||claims.size?canvasSurfaceRect(root):rect;
            if(pending){
                if(pointer){
                    const dt=Math.max(.008,Math.min(.1,(pending.time-pointer.time)/1000));
                    if(pending.time-pointer.time<=150)world.stir({x:(pending.x-inputRect.left)/w,y:(pending.y-inputRect.top)/h,vx:(pending.x-pointer.x)/h/dt,vy:(pending.y-pointer.y)/h/dt,strength:Math.min(1,Math.hypot(pending.x-pointer.x,pending.y-pointer.y)/12)},"pointer");
                }
                pointer=pending;pending=undefined;
            }
            if(click){world.stir({x:(click.x-inputRect.left)/w,y:(click.y-inputRect.top)/h,vx:-.24,vy:-.5,strength:.85},"click");click=undefined;}
            if(Math.abs(scrollForce)>.01){world.stir({x:.5,y:.58,vx:-.15,vy:-scrollForce,strength:Math.min(.7,Math.abs(scrollForce))},"scroll");scrollForce=0;}
            if(claims.size){
                const list=root.querySelector<HTMLElement>(".quest-ui-dashboard-content");
                const viewport=list?intersectSurface(inputRect,canvasSurfaceRect(list)):inputRect;
                for(const target of claims){
                    if(!root.contains(target))continue;
                    const b=intersectSurface(target.getBoundingClientRect(),viewport);
                    if(b.width<6||b.height<6)continue;
                    world.burst((b.right-3-inputRect.left)/inputRect.width,(b.top+b.height*.45-inputRect.top)/inputRect.height);
                }
                claims.clear();
            }
            world.advance(Math.max(0,elapsed-lastTime),w/h);
        }
        lastTime=elapsed;
        const c=ctx!;
        c.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);c.clearRect(0,0,w,h);
        const t=reducedMotion?0:world.time();
        // The authored wallpaper is square, cover-sized and right aligned.
        // Anchor lighting and water shimmer to its sunset rather than the
        // viewport centre, including narrow or short popout geometries.
        const wind=windAt(.78,.16,t);
        if(!glow){
            glow=c.createRadialGradient(sx,sy,0,sx,sy,side*.54);
            glow.addColorStop(0,palette.sun);glow.addColorStop(.32,palette.sunFade);glow.addColorStop(1,"transparent");
        }
        c.fillStyle=glow;c.fillRect(0,0,w,h);
        c.save();c.translate(sx,sy);
        if(raySprite)for(let i=0;i<4;i++){
            const angle=2.35+i*.19+wind[0]*.22;
            c.save();c.rotate(angle);
            c.drawImage(raySprite,0,-side*.038,side*.8,side*.076);c.restore();
        }
        c.restore();
        // Reflected lantern/sunset bands are confined to the actual lake zone.
        c.save();c.translate(ox,oy);
        if(waterSprite)for(let i=0;i<18;i++){
            const y=side*(.445+i*.008),p=Math.sin(i*12.87+t*.77),x=side*(.81+p*.042);
            const width=side*(.012+i*.0015);
            c.globalAlpha=.45+.55*(.5+.5*p);c.drawImage(waterSprite,x-width,y,width*2,Math.max(.7,side*.0018));
        }
        c.restore();
        if(!reducedMotion&&!frontCtx)drawPetals(c,w,h,sx,sy,side);
        paintFront(w,h,sx,sy,side);
    }
    return {canvas,front:frontCtx?front:undefined,paint};
}
