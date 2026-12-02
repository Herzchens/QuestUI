import { cross, length, sub, type Face, type Vec3, type Vertex } from "./geometry";
import { paperPigment } from "./animal";
import type { createPaperGpu } from "./paperGpu";

export function wreathMesh(w:number,h:number):Face[]{
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw new RangeError("Invalid paper wreath size.");
    const r=Math.min(w,h)*.47,inner=r*.76,count=16,cx=w/2,cy=h/2;
    const vertex=(radius:number,angle:number,z:number):Vertex=>{
        const x=cx+radius*Math.cos(angle),y=cy+radius*Math.sin(angle);
        return {position:[x,y,z],uv:[x,y]};
    };
    const outer:Vertex[]=[],inside:Vertex[]=[];
    for(let i=0;i<count;i++){
        const a=i*2*Math.PI/count-Math.PI/2;
        outer.push(vertex(r,a,0));inside.push(vertex(inner,a,0));
    }
    const faces:Face[]=[];
    function add(a:Vertex,b:Vertex,c:Vertex){
        const n=cross(sub(b.position,a.position),sub(c.position,a.position)),m=length(n);
        const normal:Vec3=[n[0]/m,n[1]/m,n[2]/m];
        faces.push({vertices:[a,b,c],normal,corner:null});
    }
    for(let i=0;i<count;i++){
        const j=(i+1)%count,a=(i+.5)*2*Math.PI/count-Math.PI/2;
        const crest=vertex(r*(i%2?.84:.89),a,r*.064);
        add(outer[i],outer[j],crest);add(outer[j],inside[j],crest);
        add(inside[j],inside[i],crest);add(inside[i],outer[i],crest);
    }
    return faces;
}
function colorFromComputed(value:string):readonly [number,number,number]|undefined{
    if(!value.startsWith("rgb"))return;
    const fields=value.match(/[-+]?\d+(?:\.\d+)?/g);
    if(!fields||fields.length<3)return;
    return paperPigment(fields.slice(0,3).join(" "));
}
interface RingLayer { readonly canvas:HTMLCanvasElement;readonly ctx:CanvasRenderingContext2D; }
export interface RingSurface {
    readonly host:HTMLElement;
    readonly empty:RingLayer;
    readonly filled:RingLayer;
    width:number;height:number;dpr:number;
    colorKey:string;
}
export function releaseRing(surface:RingSurface|undefined,owned:WeakSet<Node>){
    if(!surface)return;
    delete surface.host.dataset.questuiOrigamiWreath;
    for(const {canvas} of [surface.empty,surface.filled]){
        owned.add(canvas);canvas.width=1;canvas.height=1;canvas.remove();
    }
}
export function ringSurface(card:HTMLElement,existing:RingSurface|undefined,owned:WeakSet<Node>):RingSurface|undefined{
    const host=card.querySelector<HTMLElement>(".quest-ui-origami-ring-art");
    if(existing&&existing.host===host&&existing.empty.canvas.parentElement===host&&existing.filled.canvas.parentElement===host)return existing;
    releaseRing(existing,owned);if(!host)return;
    const make=(filled:boolean):RingLayer|undefined=>{
        const canvas=card.ownerDocument.createElement("canvas");canvas.width=1;canvas.height=1;
        canvas.className=filled?"quest-ui-origami-ultra-ring quest-ui-origami-ultra-ring-filled":"quest-ui-origami-ultra-ring";
        canvas.setAttribute("aria-hidden","true");
        const ctx=canvas.getContext("2d");return ctx?{canvas,ctx}:undefined;
    };
    const empty=make(false),filled=make(true);if(!empty||!filled)return;
    host.append(empty.canvas,filled.canvas);return {host,empty,filled,width:0,height:0,dpr:0,colorKey:""};
}
/** The continuous native progress variable is consumed by the CSS mask.
 * Geometry and both pigment layers are rendered only on size/color changes. */
export function updateRing(surface:RingSurface,gpu:ReturnType<typeof createPaperGpu>,dpr:number,measure:boolean){
    if(!measure&&surface.dpr===dpr&&surface.width&&surface.height)return;
    const w=surface.host.clientWidth,h=surface.host.clientHeight,win=surface.host.ownerDocument.defaultView!;
    const empty=colorFromComputed(win.getComputedStyle(surface.host,"::before").backgroundColor);
    const filled=colorFromComputed(win.getComputedStyle(surface.host,"::after").backgroundColor);
    if(!empty||!filled||w<2||h<2){delete surface.host.dataset.questuiOrigamiWreath;surface.width=0;surface.height=0;return;}
    const colorKey=[...empty,...filled].join(":");
    if(surface.width===w&&surface.height===h&&surface.dpr===dpr&&surface.colorKey===colorKey)return;
    const mesh=wreathMesh(w,h);
    gpu.drawModel(surface.empty.canvas,surface.empty.ctx,w,h,dpr,mesh,empty);
    gpu.drawModel(surface.filled.canvas,surface.filled.ctx,w,h,dpr,mesh,filled);
    surface.width=w;surface.height=h;surface.dpr=dpr;surface.colorKey=colorKey;
    surface.host.dataset.questuiOrigamiWreath="ready";
}
