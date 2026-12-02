import { CRANE_PACKED_JSON } from "./craneBakedData";

type Triple=readonly [number,number,number];
interface Mesh { readonly vertices:number; readonly faces:readonly Triple[]; }
interface Operation {
    readonly mesh:number;
    readonly ms:number;
    readonly times:readonly number[];
    readonly xyz:string;
    readonly layers?:readonly (readonly number[]|null)[];
}
interface Packed {
    readonly version:number;
    readonly sha256:string;
    readonly quantization:number;
    readonly meshes:readonly Mesh[];
    readonly ops:readonly Operation[];
    readonly maxRelativeEdgeError:number;
}
interface Model { readonly packed:Packed; readonly ends:readonly number[]; readonly duration:number; }
export const CRANE_FOLD_TIME=4.55;
let model:Model|undefined;
function getModel():Model{
    if(model)return model;
    const packed=JSON.parse(CRANE_PACKED_JSON) as Packed;
    if(packed.version!==1||packed.ops.length!==40||packed.quantization!==1000||packed.maxRelativeEdgeError>.005)throw Error("Invalid baked crane geometry.");
    let duration=0;
    const ends=packed.ops.map(o=>duration+=o.ms);
    return model={packed,ends,duration};
}
export function craneBakeInfo(){
    const {packed,duration}=getModel();
    return {sourceSha256:packed.sha256,operations:packed.ops.length,frames:packed.ops.reduce((n,o)=>n+o.times.length,0),maxRelativeEdgeError:packed.maxRelativeEdgeError,sourceDuration:duration};
}
// Cache at most three operations, not every expanded frame of the source.
const decoded=new Map<number,Float32Array>();
function decode(index:number):Float32Array{
    const cached=decoded.get(index);
    if(cached){decoded.delete(index);decoded.set(index,cached);return cached;}
    const {packed}=getModel(),op=packed.ops[index],stride=packed.meshes[op.mesh].vertices*3;
    const bytes=atob(op.xyz),prior=new Int32Array(stride),out=new Float32Array(stride*op.times.length);
    let cursor=0;
    for(let k=0;k<out.length;k++){
        let z=0,shift=0,byte:number;
        do{
            if(cursor>=bytes.length||shift>28)throw Error("Invalid crane delta stream.");
            byte=bytes.charCodeAt(cursor++);z|=(byte&127)<<shift;shift+=7;
        }while(byte&128);
        const i=k%stride;
        prior[i]+=(z>>>1)^-(z&1);out[k]=prior[i]/packed.quantization;
    }
    if(cursor!==bytes.length)throw Error("Extra bytes in crane delta stream.");
    decoded.set(index,out);
    if(decoded.size>3)decoded.delete(decoded.keys().next().value!);
    return out;
}
function upperBound(values:readonly number[],target:number){
    let lo=0,hi=values.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(values[mid]<=target)lo=mid+1;else hi=mid;}
    return lo;
}
export interface CraneSample {
    readonly operation:number;
    readonly positions:Float32Array;
    readonly faces:readonly Triple[];
    readonly ranks?:readonly number[];
}
export function sampleCrane(elapsed:number):CraneSample{
    if(!Number.isFinite(elapsed))throw Error("Invalid crane time.");
    const {packed,ends,duration}=getModel(),t=Math.min(1,Math.max(0,elapsed/CRANE_FOLD_TIME))*duration;
    const index=Math.min(ends.length-1,upperBound(ends,t)),op=packed.ops[index],mesh=packed.meshes[op.mesh];
    const p=Math.min(1,Math.max(0,(t-(index?ends[index-1]:0))/op.ms));
    const hi=Math.min(op.times.length-1,upperBound(op.times,p)),lo=Math.max(0,hi-1);
    const f=hi===lo?0:(p-op.times[lo])/(op.times[hi]-op.times[lo]);
    const stride=mesh.vertices*3,frames=decode(index),positions=new Float32Array(stride);
    for(let i=0;i<stride;i++){const a=frames[lo*stride+i],b=frames[hi*stride+i];positions[i]=a+(b-a)*f;}
    const ranks=op.layers?.[f<.5?lo:hi]??undefined;
    return {operation:index,positions,faces:mesh.faces,ranks};
}
// The source display camera, rather than an invented rotating camera.
const RIGHT=[.7452413135250993,.6667948594698258,0] as const;
const UP=[-.3699204734985091,.413440529204216,.8320010649620446] as const;
const FORWARD=[.5547740331901119,-.6200415665065956,.5547740331901119] as const;
const dot=(a:Triple,b:Triple)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a:Triple,b:Triple):Triple=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a:Triple,b:Triple):Triple=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const smooth=(v:number)=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);};
interface PaintedFace { readonly ids:Triple; readonly depth:number; readonly rank:number; readonly shade:number; }
interface Projected {
    readonly operation:number;
    readonly vertices:readonly Triple[];
    readonly faces:readonly PaintedFace[];
    readonly bounds:readonly [number,number,number,number];
}
let lastTime=-1,lastFrame:Projected|undefined;
function projection(elapsed:number):Projected{
    const time=Math.min(elapsed,CRANE_FOLD_TIME);
    if(time===lastTime&&lastFrame)return lastFrame;
    const sample=sampleCrane(time),v=sample.positions,vertices:Triple[]=[];
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(let i=0;i<v.length;i+=3){
        const p:Triple=[v[i],v[i+1],v[i+2]],x=dot(p,RIGHT),y=-dot(p,UP);
        vertices.push([x,y,dot(p,FORWARD)]);minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
    }
    const faces=sample.faces.map((ids,i)=>{
        const [a,b,c]=ids.map(id=>vertices[id]),n=cross(sub(b,a),sub(c,a)),length=Math.hypot(...n);
        const diffuse=length>1e-8?Math.abs(dot(n,[-.28,-.46,.842]))/length:.55;
        const shade=.60+.38*diffuse+(n[2]<0?.035:0);
        return {ids,depth:Math.round((a[2]+b[2]+c[2])/3*20),rank:sample.ranks?.[i]??i,shade};
    }).sort((a,b)=>a.depth-b.depth||a.rank-b.rank);
    lastTime=time;return lastFrame={operation:sample.operation,vertices,faces,bounds:[minX,minY,maxX,maxY]};
}
export interface CraneSurface {
    readonly canvas:HTMLCanvasElement;
    readonly ctx:CanvasRenderingContext2D;
    width:number;height:number;dpr:number;
    pigment:string;shadow:string;
}
export function createCraneSurface(doc:Document):CraneSurface|undefined{
    const canvas=doc.createElement("canvas");canvas.className="quest-ui-origami-ultra-reveal-sheet quest-ui-origami-ultra-crane";canvas.setAttribute("aria-hidden","true");
    const ctx=canvas.getContext("2d");if(!ctx)return;
    return {canvas,ctx,width:0,height:0,dpr:0,pigment:"",shadow:""};
}
export function releaseCraneSurface(surface:CraneSurface|undefined){
    if(!surface)return;
    surface.canvas.width=1;surface.canvas.height=1;surface.canvas.remove();
}
export function paintCrane(surface:CraneSurface,host:HTMLElement,elapsed:number,measure:boolean){
    const win=host.ownerDocument.defaultView!,dpr=win.devicePixelRatio||1;
    if(measure||!surface.width||surface.dpr!==dpr){
        const w=surface.canvas.clientWidth,h=surface.canvas.clientHeight;
        if(w<1||h<1)return {step:0,paper:1,animal:0};
        if(surface.width!==w||surface.height!==h||surface.dpr!==dpr){
            surface.canvas.width=Math.ceil(w*dpr);surface.canvas.height=Math.ceil(h*dpr);
            surface.width=w;surface.height=h;surface.dpr=dpr;
        }
        const style=win.getComputedStyle(surface.canvas);
        surface.pigment=style.color;
        surface.shadow=style.getPropertyValue("--quest-ui-origami-crane-shadow").trim();
    }
    const f=projection(elapsed),{ctx,width:w,height:h}=surface,[minX,minY,maxX,maxY]=f.bounds;
    // Orthographic reframing keeps the single sheet inside its original
    // staging box while it becomes smaller through real folds.
    const scale=.90*Math.min(w/Math.max(75,maxX-minX),h/Math.max(75,maxY-minY));
    const cx=(minX+maxX)/2,cy=(minY+maxY)/2;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.lineJoin="round";ctx.lineWidth=.32;
    for(const face of f.faces){
        const [a,b,c]=face.ids.map(i=>f.vertices[i]);
        ctx.beginPath();
        ctx.moveTo(w/2+(a[0]-cx)*scale,h/2+(a[1]-cy)*scale);
        ctx.lineTo(w/2+(b[0]-cx)*scale,h/2+(b[1]-cy)*scale);
        ctx.lineTo(w/2+(c[0]-cx)*scale,h/2+(c[1]-cy)*scale);ctx.closePath();
        ctx.globalAlpha=1;ctx.fillStyle=surface.pigment;ctx.strokeStyle=ctx.fillStyle;ctx.fill();ctx.stroke();
        ctx.globalAlpha=Math.max(0,Math.min(1,1-face.shade));ctx.fillStyle=surface.shadow;ctx.fill();
    }
    ctx.globalAlpha=1;
    const fade=smooth((elapsed-4.85)/.25);
    return {step:elapsed>=CRANE_FOLD_TIME?40:f.operation,paper:1-fade,animal:fade};
}
