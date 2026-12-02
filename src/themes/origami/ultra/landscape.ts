import { ORIGAMI_ANIMALS, type OrigamiAnimal } from "../scene";
import type { createPaperGpu } from "./paperGpu";
import { stepHinge, type HingeState } from "./physics";

export interface LandscapeSurface {
    readonly canvas:HTMLCanvasElement;
    readonly ctx:CanvasRenderingContext2D;
    readonly host:HTMLElement;
    readonly name:OrigamiAnimal;
    hinges:HingeState[];
    width:number;
    height:number;
    dpr:number;
    dirty:boolean;
}
export function releaseLandscape(surface:LandscapeSurface|undefined,owned:WeakSet<Node>){
    if(!surface)return;
    owned.add(surface.canvas);surface.canvas.width=1;surface.canvas.height=1;surface.canvas.remove();
}
export function landscapeSurface(card:HTMLElement,existing:LandscapeSurface|undefined,owned:WeakSet<Node>):LandscapeSurface|undefined{
    const host=card.querySelector<HTMLElement>(":scope > .quest-ui-origami-card-animal"),name=card.dataset.origamiScene as OrigamiAnimal|undefined;
    if(existing&&existing.host===host&&existing.name===name&&existing.canvas.parentElement===card)return existing;
    releaseLandscape(existing,owned);
    if(!host||!name||!ORIGAMI_ANIMALS.includes(name))return;
    const canvas=card.ownerDocument.createElement("canvas");
    canvas.width=1;canvas.height=1;canvas.className="quest-ui-origami-ultra-landscape";
    canvas.setAttribute("aria-hidden","true");
    const ctx=canvas.getContext("2d");if(!ctx)return;
    card.insertBefore(canvas,host);
    return {canvas,ctx,host,name,hinges:[0,1,2].map(()=>({angle:0,velocity:0})),width:0,height:0,dpr:0,dirty:true};
}
export function updateLandscape(surface:LandscapeSurface,gpu:ReturnType<typeof createPaperGpu>,dt:number,dpr:number,hover:boolean,x:number,y:number,reduced:boolean,measure:boolean):boolean{
    if(measure||surface.dpr!==dpr||!surface.width||!surface.height){
        const w=surface.host.clientWidth,h=surface.host.clientHeight;
        if(w<2||h<2)return false;
        surface.dirty ||= w!==surface.width||h!==surface.height||dpr!==surface.dpr;
        surface.width=w;surface.height=h;surface.dpr=dpr;
    }
    const direction=Math.max(-1,Math.min(1,(x-.5)*.8+(y-.5)*1.2));
    let moving=false;
    for(let i=0;i<3;i++){
        const old=surface.hinges[i],target=hover&&!reduced?direction*(.008+i*.004):0;
        const next=reduced?{angle:0,velocity:0}:stepHinge(old,target,dt,{min:-.018,max:.018,frequency:9+i*2});
        moving ||= next.angle!==target||next.velocity!==0;
        surface.dirty ||= old.angle!==next.angle;surface.hinges[i]=next;
    }
    if(surface.dirty){
        const angles=surface.hinges.map(h=>h.angle) as unknown as readonly [number,number,number];
        gpu.drawLandscape(surface.canvas,surface.ctx,surface.name,surface.width,surface.height,dpr,angles);
        surface.dirty=false;
    }
    return moving;
}
