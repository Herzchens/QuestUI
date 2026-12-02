import type { ThemeRenderContext } from "../../rendering";
import { createGraphicsDiagnostics } from "../../../graphics/performance";
import { CARD_FOLDS, type Recipe } from "./geometry";
import { stepHinge, type HingeState } from "./physics";
import { PaperFrameBudget } from "./frameBudget";
import { createPaperGpu } from "./paperGpu";
import { landscapeSurface, releaseLandscape, updateLandscape, type LandscapeSurface } from "./landscape";
import { spriteSurface, releaseSprite, startSpriteGesture, updateSprite, type SpriteSurface } from "./sprite";

const SELECTOR=".quest-ui-card[data-origami-scene]";
interface Card {
    readonly el:HTMLElement;
    canvas?:HTMLCanvasElement;
    ctx?:CanvasRenderingContext2D;
    landscape?:LandscapeSurface;
    sprite?:SpriteSurface;
    spriteTick:number;
    spriteMoving:boolean;
    hinges:HingeState[];
    width:number;height:number;lastTick:number;foldScale:number;
    dirty:boolean;measure:boolean;moving:boolean;hover:boolean;
    x:number;y:number;
    pointer?:readonly [number,number];
    dispose():void;
}
/** Preserve the approved Max stock, masks, pigments and folds. Ultra is an
 * additive relief pass plus bounded motion of the original animal artwork.
 * Experimental replacement meshes are not mounted in production. */
export function renderOrigamiUltra(context:ThemeRenderContext){
    if(context.surface!=="dashboard"||context.signal.aborted)return;
    const {root,reducedMotion}=context,doc=root.ownerDocument,win=doc.defaultView;
    if(!win)return;
    const diagnostics=createGraphicsDiagnostics(root,"origami");
    const cards=new Map<HTMLElement,Card>(),visible=new Set<Card>(),owned=new WeakSet<Node>();
    const resources:Array<()=>void>=[],budget=new PaperFrameBudget();
    let gpu:ReturnType<typeof createPaperGpu>,resize:ResizeObserver|undefined,intersection:IntersectionObserver|undefined;
    let disposed=false,raf=0,timer=0,sequence=0,structure=true,lastDpr=0,lastServed:Card|undefined;
    const resetHinges=()=>CARD_FOLDS.map(f=>({angle:f.angle,velocity:0}));
    function release(card:Card){
        delete card.el.dataset.questuiOrigamiPaper;
        if(card.canvas){gpu?.forgetRelief(card.canvas);owned.add(card.canvas);card.canvas.width=1;card.canvas.height=1;card.canvas.remove();}
        card.canvas=undefined;card.ctx=undefined;
        releaseLandscape(card.landscape,owned);card.landscape=undefined;
        releaseSprite(card.sprite);card.sprite=undefined;
    }
    function remove(card:Card){
        visible.delete(card);if(lastServed===card)lastServed=undefined;
        card.dispose();release(card);cards.delete(card.el);
    }
    function clearAmbient(){if(timer){win!.clearTimeout(timer);timer=0;}}
    function cleanup(){
        if(disposed)return;disposed=true;diagnostics?.close();
        if(raf)win!.cancelAnimationFrame(raf);raf=0;clearAmbient();
        for(const card of [...cards.values()])remove(card);
        for(const dispose of resources.splice(0).reverse())try{dispose();}catch(error){console.warn("[QuestUI] Origami disposal",error);}
        delete root.dataset.questuiOrigamiRenderer;delete root.dataset.questuiOrigamiStatus;delete root.dataset.questuiOrigamiFailure;
    }
    context.defer(()=>{cleanup();delete root.dataset.questuiOrigamiRenderer;delete root.dataset.questuiOrigamiStatus;delete root.dataset.questuiOrigamiFailure;});
    function fail(error:unknown){
        cleanup();root.dataset.questuiOrigamiRenderer="fallback";root.dataset.questuiOrigamiStatus="fallback";
        root.dataset.questuiOrigamiFailure=(error instanceof Error?error.message:String(error)).slice(0,180);
        console.warn("[QuestUI] Origami Ultra unavailable; retaining approved artwork.",error);
    }
    function schedule(){if(!disposed&&!context.signal.aborted&&!doc.hidden&&!raf)raf=win!.requestAnimationFrame(frame);}
    function candidates(){return [...visible].filter(c=>c.sprite&&!c.hover&&c.sprite.gestureElapsed===undefined);}
    function ambient(){
        if(disposed||reducedMotion||doc.hidden||!candidates().length){clearAmbient();return;}
        if(timer)return;
        timer=win!.setTimeout(()=>{
            timer=0;if(disposed||context.signal.aborted||doc.hidden||reducedMotion)return;
            const list=candidates(),card=list[sequence++%Math.max(1,list.length)];
            if(card?.sprite&&startSpriteGesture(card.sprite)){card.moving=true;card.lastTick=0;schedule();}
        },4200+(sequence*1297+1733)%3900);
    }
    function presentation(card:Card):readonly [HTMLCanvasElement,CanvasRenderingContext2D]{
        if(card.canvas&&card.ctx&&card.canvas.parentElement===card.el)return [card.canvas,card.ctx];
        const canvas=doc.createElement("canvas");canvas.width=1;canvas.height=1;
        canvas.className="quest-ui-origami-ultra-paper";canvas.setAttribute("aria-hidden","true");
        const ctx=canvas.getContext("2d");if(!ctx)throw Error("Origami relief presentation unavailable.");
        // Keep all decorative passes below the original animal and native content.
        card.el.insertBefore(canvas,card.el.querySelector(":scope > .quest-ui-origami-card-animal"));
        card.canvas=canvas;card.ctx=ctx;return [canvas,ctx];
    }
    function consumePointer(card:Card){
        if(!card.pointer)return;
        const [x,y]=card.pointer,r=card.el.getBoundingClientRect();
        card.pointer=undefined;
        if(r.width&&r.height){card.x=Math.min(1,Math.max(0,(x-r.left)/r.width));card.y=Math.min(1,Math.max(0,(y-r.top)/r.height));}
    }
    function frame(now:number){
        raf=0;if(disposed||context.signal.aborted||doc.hidden)return;
        const began=diagnostics?.begin();
        try{
            if(structure){structure=false;reconcile();}
            const dpr=win!.devicePixelRatio||1;
            if(dpr!==lastDpr){lastDpr=dpr;for(const c of visible){c.dirty=true;c.measure=true;}}
            // Animate only visible original paper sculptures independently of relief draws.
            let spritesActive=false;
            for(const c of visible){
                if(!c.sprite)c.sprite=spriteSurface(c.el,c.sprite);
                if(!c.sprite)continue;
                if(!c.dirty&&!c.moving&&!c.spriteMoving&&c.sprite.gestureElapsed===undefined&&!c.sprite.wasHovered)continue;
                const dt=c.spriteTick?Math.min(.1,Math.max(0,(now-c.spriteTick)/1000)):1/60;
                c.spriteTick=now;
                consumePointer(c);
                const moving=updateSprite(c.sprite,dt,c.hover,c.x,c.y,reducedMotion,c.measure);
                c.spriteMoving=moving;spritesActive ||= moving;
                if(!moving)c.spriteTick=0;
            }
            const order=[...visible],start=lastServed?(order.indexOf(lastServed)+1)%Math.max(1,order.length):0;
            const limit=budget.observe(now),begin=win!.performance.now();let count=0,active=spritesActive;
            for(let i=0;i<order.length;i++){
                const card=order[(start+i)%order.length];
                if(!card.dirty&&!card.moving&&!card.pointer)continue;
                if(count&&win!.performance.now()-begin>=limit){active=true;break;}
                count++;lastServed=card;
                consumePointer(card);
                const dt=card.lastTick?Math.min(.1,Math.max(0,(now-card.lastTick)/1000)):1/60;card.lastTick=now;
                if(card.width<=0||card.height<=0)continue;
                const measure=card.measure;card.measure=false;
                if(measure){
                    const fold=Number.parseFloat(win!.getComputedStyle(card.el).getPropertyValue("--origami-fold-size"));
                    card.foldScale=Number.isFinite(fold)&&fold>0?fold/34:1;
                }
                let moving=false;
                const recipe=CARD_FOLDS.map((f,j)=>{
                    const x=j===1||j===2?1:0,y=j>=2?1:0;
                    const proximity=Math.max(0,1-Math.hypot(x-card.x,y-card.y));
                    const goal=f.angle-(card.hover&&!reducedMotion?proximity*.12:0);
                    const old=card.hinges[j],next=reducedMotion?{angle:f.angle,velocity:0}:stepHinge(old,goal,dt,{min:f.angle-.15,max:f.angle+.04,frequency:18});
                    card.hinges[j]=next;moving ||= next.angle!==goal||next.velocity!==0;
                    card.dirty ||= next.angle!==old.angle;
                    return {size:f.size*card.foldScale,angle:next.angle};
                }) as unknown as Recipe;
                if(card.dirty){
                    const [canvas,ctx]=presentation(card);
                    const resting=recipe.every((f,j)=>f.angle===CARD_FOLDS[j].angle);
                    gpu.drawCardRelief(canvas,ctx,card.width,card.height,dpr,recipe,resting);
                    card.el.dataset.questuiOrigamiPaper="ready";root.dataset.questuiOrigamiRenderer="webgl2-preview";card.dirty=false;
                }
                card.landscape=landscapeSurface(card.el,card.landscape,owned);
                if(card.landscape)moving=updateLandscape(card.landscape,gpu,dt,dpr,card.hover,card.x,card.y,reducedMotion,measure)||moving;
                card.moving=moving;if(!moving)card.lastTick=0;active ||= moving;
            }
            root.dataset.questuiOrigamiStatus=reducedMotion?"static-reduced-motion":active?"active":"idle";
            if(began!==undefined)diagnostics?.frame(now,began);
            if(active)schedule();ambient();
        }catch(error){fail(error);}
    }
    function reconcile(){
        for(const c of [...cards.values()])if(!root.contains(c.el)||!c.el.matches(SELECTOR))remove(c);
        for(const el of root.querySelectorAll<HTMLElement>(SELECTOR)){
            const existing=cards.get(el);
            if(existing){
                const host=el.querySelector(":scope > .quest-ui-origami-card-animal");
                if(existing.canvas&&existing.canvas.parentElement!==el||existing.sprite&&(existing.sprite.host!==host||existing.sprite.name!==el.dataset.origamiScene)||existing.landscape&&(existing.landscape.host!==host||existing.landscape.name!==el.dataset.origamiScene||existing.landscape.canvas.parentElement!==el)){
                    release(existing);existing.dirty=true;existing.measure=true;
                }
                continue;
            }
            const card:Card={el,hinges:resetHinges(),width:el.clientWidth+2,height:el.clientHeight+2,lastTick:0,spriteTick:0,spriteMoving:false,foldScale:1,dirty:true,measure:true,moving:false,hover:false,x:.5,y:.5,dispose(){
                el.removeEventListener("pointermove",move);el.removeEventListener("pointerleave",leave);el.removeEventListener("pointercancel",leave);resize?.unobserve(el);intersection?.unobserve(el);
            }};
            function move(e:PointerEvent){if(reducedMotion)return;card.pointer=[e.clientX,e.clientY];card.hover=true;card.moving=true;schedule();}
            function leave(){if(!card.hover)return;card.hover=false;card.pointer=undefined;card.moving=true;schedule();}
            cards.set(el,card);if(!intersection)visible.add(card);
            el.addEventListener("pointermove",move,{passive:true});el.addEventListener("pointerleave",leave);el.addEventListener("pointercancel",leave);
            resize?.observe(el);intersection?.observe(el);
        }
    }
    try{
        gpu=createPaperGpu(doc,f=>resources.push(f),()=>fail(Error("Origami GPU context lost.")));
        if(typeof win.ResizeObserver!=="undefined"){
            resize=new win.ResizeObserver(entries=>{for(const entry of entries){const c=cards.get(entry.target as HTMLElement);if(c){c.width=c.el.clientWidth+2;c.height=c.el.clientHeight+2;c.dirty=true;c.measure=true;}}schedule();});
            resources.push(()=>resize?.disconnect());
        }
        if(typeof win.IntersectionObserver!=="undefined"){
            intersection=new win.IntersectionObserver(entries=>{for(const entry of entries){const c=cards.get(entry.target as HTMLElement);if(!c)continue;
                if(entry.isIntersecting){visible.add(c);c.dirty=true;c.measure=true;}
                else{visible.delete(c);c.hover=false;c.pointer=undefined;c.moving=false;c.lastTick=0;c.spriteTick=0;c.spriteMoving=false;c.hinges=resetHinges();release(c);}
            }schedule();});resources.push(()=>intersection?.disconnect());
        }
        const observer=new win.MutationObserver(records=>{
            let changed=false;
            for(const record of records){
                if(record.type==="attributes"&&record.target instanceof win!.HTMLElement){
                    const c=cards.get(record.target);
                    if(c){c.dirty=true;c.measure=true;changed=true;}
                    else if(record.attributeName!=="style"&&record.target.matches(SELECTOR))changed=true;
                }else if(record.type==="childList"){
                    const nodes=[...record.addedNodes,...record.removedNodes];
                    if(nodes.some(n=>n instanceof win!.Element&&(n.matches(SELECTOR)||!!n.querySelector(SELECTOR)||n.matches(".quest-ui-origami-card-animal")||n.matches(".quest-ui-origami-ultra-paper,.quest-ui-origami-ultra-landscape")&&!n.isConnected&&!owned.has(n)))){
                        const parent=record.target instanceof win!.Element?record.target.closest<HTMLElement>(SELECTOR):null,c=parent?cards.get(parent):undefined;
                        if(c){c.dirty=true;c.measure=true;}changed=true;
                    }
                }
            }
            if(changed){structure=true;schedule();}
        });observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:["class","data-origami-scene","style"]});resources.push(()=>observer.disconnect());
        const onVisibility=()=>{if(doc.hidden){clearAmbient();budget.reset();diagnostics?.reset();if(raf)win.cancelAnimationFrame(raf);raf=0;for(const c of visible){c.lastTick=0;c.spriteTick=0;}root.dataset.questuiOrigamiStatus="hidden";}else schedule();};
        const onResize=()=>{for(const c of cards.values()){c.width=c.el.clientWidth+2;c.height=c.el.clientHeight+2;c.measure=true;c.dirty=true;}schedule();};
        doc.addEventListener("visibilitychange",onVisibility);resources.push(()=>doc.removeEventListener("visibilitychange",onVisibility));
        win.addEventListener("resize",onResize);resources.push(()=>win.removeEventListener("resize",onResize));
        root.dataset.questuiOrigamiRenderer="initializing";root.dataset.questuiOrigamiStatus="initializing";schedule();
    }catch(error){fail(error);}
}
