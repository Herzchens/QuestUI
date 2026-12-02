import { ORIGAMI_ANIMALS, type OrigamiAnimal } from "../scene";
import { stepHinge, type HingeState } from "./physics";
import { SPRITE_ACTIONS, actionGeometry, actionPose, panelMotion } from "./spriteActions";

export interface SpriteSurface {
    readonly host:HTMLElement;
    readonly name:OrigamiAnimal;
    states:HingeState[];
    panels:HTMLElement[];
    backings:HTMLElement[];
    roots?:HTMLElement[];
    wrapper?:HTMLElement;
    geometry?:ReturnType<typeof actionGeometry>;
    appliedGeometry?:ReturnType<typeof actionGeometry>;
    gestureElapsed?:number;
    hoverElapsed?:number;
    wasHovered:boolean;
}
const zero=():HingeState=>({angle:0,velocity:0});
const vars=["--origami-ultra-sprite-angle","--origami-ultra-sprite-lift","--origami-ultra-sprite-travel","--origami-ultra-sprite-remainder"];
function clearPanels(s:SpriteSurface){
    delete s.host.dataset.questuiOrigamiFold;
    s.host.style.removeProperty(vars[3]);
    s.wrapper?.remove();s.wrapper=undefined;s.panels=[];s.backings=[];s.roots=[];s.appliedGeometry=undefined;
}
export function releaseSprite(s:SpriteSurface|undefined){
    if(!s)return;
    clearPanels(s);delete s.host.dataset.questuiOrigamiAnimal;
    for(const name of vars)s.host.style.removeProperty(name);
}
export function spriteSurface(card:HTMLElement,previous:SpriteSurface|undefined):SpriteSurface|undefined{
    const host=card.querySelector<HTMLElement>(":scope > .quest-ui-origami-card-animal"),name=card.dataset.origamiScene as OrigamiAnimal|undefined;
    if(previous&&previous.host===host&&previous.name===name)return previous;
    releaseSprite(previous);
    if(!host||!name||!ORIGAMI_ANIMALS.includes(name))return;
    host.dataset.questuiOrigamiAnimal="sprite";
    return {host,name,states:Array.from({length:3+SPRITE_ACTIONS[name].panels.length},zero),panels:[],backings:[],wasHovered:false};
}
export function startSpriteGesture(s:SpriteSurface):boolean{
    if(s.gestureElapsed!==undefined||s.wasHovered)return false;
    s.gestureElapsed=0;return true;
}
function settle(state:HingeState,target:number):HingeState{
    return Math.abs(state.angle-target)<.001&&Math.abs(state.velocity)<.01?{angle:target,velocity:0}:state;
}
export function updateSprite(s:SpriteSurface,dt:number,hover:boolean,x:number,y:number,reduced:boolean,measure=false):boolean{
    if(measure)s.geometry=undefined;
    const d=SPRITE_ACTIONS[s.name];
    if(reduced){s.gestureElapsed=undefined;s.hoverElapsed=undefined;}
    else if(hover){
        if(!s.wasHovered){s.hoverElapsed=0;s.gestureElapsed=undefined;}
        s.hoverElapsed=Math.min(d.duration,(s.hoverElapsed??0)+dt);
    }else{
        s.hoverElapsed=undefined;
        if(s.gestureElapsed!==undefined){s.gestureElapsed+=dt;if(s.gestureElapsed>=d.duration)s.gestureElapsed=undefined;}
    }
    s.wasHovered=hover&&!reduced;
    const t=hover?s.hoverElapsed:s.gestureElapsed;
    const goals=reduced||t===undefined?s.states.map(()=>0):actionPose(s.name,t,hover,x,y);
    const limits=[...d.body,...d.panels.map(p=>p.range)];
    let moving=false;
    const old=s.states;
    s.states=goals.map((target,i)=>{
        const next=reduced?zero():settle(stepHinge(old[i],target,dt,{min:-limits[i],max:limits[i],frequency:i<3?17:22}),target);
        moving ||= next.angle!==target||next.velocity!==0;
        return next;
    });
    for(let i=0;i<3;i++)if(old[i].angle!==s.states[i].angle)s.host.style.setProperty(vars[i],(i===1?-s.states[i].angle:s.states[i].angle)+(i===0?"deg":"px"));
    const active=s.states.slice(3).some(h=>Math.abs(h.angle)>.025);
    if(active){
        if(!s.geometry){
            const style=s.host.ownerDocument.defaultView!.getComputedStyle(s.host,"::before");
            s.geometry=actionGeometry(s.name,Number.parseFloat(style.width),Number.parseFloat(style.height));
        }
        const g=s.geometry;
        if(g){
            if(!s.wrapper||s.wrapper.parentElement!==s.host){
                clearPanels(s);
                const doc=s.host.ownerDocument,wrap=doc.createElement("span");wrap.className="quest-ui-origami-ultra-sprite-wrapper";wrap.setAttribute("aria-hidden","true");
                s.backings=g.panels.filter(p=>p.backing).map(p=>{
                    const el=doc.createElement("span");el.className="quest-ui-origami-ultra-sprite-backing";
                    el.style.clipPath=p.backing!;wrap.appendChild(el);return el;
                });
                s.panels=g.panels.map(()=>{const el=doc.createElement("span");el.className="quest-ui-origami-ultra-sprite-panel";wrap.appendChild(el);return el;});
                s.roots=g.panels.filter(p=>p.root).map(p=>{
                    const el=doc.createElement("span");el.className="quest-ui-origami-ultra-sprite-root";
                    el.style.clipPath=p.root!;wrap.appendChild(el);return el;
                });
                s.host.appendChild(wrap);s.wrapper=wrap;
            }
            const geometryChanged=s.appliedGeometry!==g;
            if(geometryChanged)s.host.style.setProperty(vars[3],g.remainder);
            let backingIndex=0,rootIndex=0;
            g.panels.forEach((p,i)=>{
                if(p.backing){
                    const el=s.backings[backingIndex++];
                    if(geometryChanged)el.style.clipPath=p.backing;
                    if(geometryChanged||old[i+3].angle!==s.states[i+3].angle){
                        const motion=panelMotion(d.panels[i],s.states[i+3].angle);
                        el.style.setProperty("--origami-ultra-backing-shadow",String(.08+.23*Math.abs(Math.sin((motion.roll+motion.swing)*Math.PI/180))));
                    }
                }
                if(p.root&&s.roots){
                    const el=s.roots[rootIndex++];
                    if(geometryChanged)el.style.clipPath=p.root;
                }
            });
            s.panels.forEach((el,i)=>{
                const geom=g.panels[i],angle=s.states[i+3].angle;
                if(geometryChanged){
                    el.style.clipPath=geom.region;el.style.transformOrigin=geom.origin;
                    el.style.setProperty("--origami-ultra-fold-axis",geom.axis.join(",")+",0");
                    el.dataset.questuiOrigamiPart=d.panels[i].id;
                }
                if(geometryChanged||old[i+3].angle!==angle){
                    const motion=panelMotion(d.panels[i],angle);
                    el.style.setProperty("--origami-ultra-fold-angle",motion.roll+"deg");
                    el.style.setProperty("--origami-ultra-fold-swing",motion.swing+"deg");
                    el.style.setProperty("--origami-ultra-fold-light",String(1-.16*Math.abs(Math.sin(angle*Math.PI/180))));
                }
            });
            if(geometryChanged){s.appliedGeometry=g;s.host.dataset.questuiOrigamiFold="active";}
        }else clearPanels(s);
    }else if(s.wrapper)clearPanels(s);
    return moving||s.gestureElapsed!==undefined||s.hoverElapsed!==undefined&&s.hoverElapsed<d.duration;
}
