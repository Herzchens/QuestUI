import type { OrigamiAnimal } from "../scene";

type Vec=readonly [number,number,number];
type Rect=readonly [number,number,number,number];
interface Hinge { readonly axis:0|1; readonly at:number; }
interface Leaf { readonly rect:Rect; readonly chain:readonly number[]; }
export interface FoldBeat { readonly hinge:number; readonly angle:number; readonly duration:number; }
export const REVEAL_PANEL_COUNT=16;
export const REVEAL_DURATION=3.35;
const FOLD_TIME=3.02;
const hinges:Hinge[]=[],leaves:Leaf[]=[];
/** A single square subdivided by a binary crease tree. A child rotation
 * carries its entire already-folded subtree, including its hinge axes.
 * This is an authored folding vignette, not a solved animal crease pattern. */
function divide(rect:Rect,level:number,chain:readonly number[]){
    if(level===4){leaves.push({rect,chain});return;}
    const [x,y,w,h]=rect,axis=level%2 as 0|1,at=axis===0?x+w/2:y+h/2;
    const index=hinges.push({axis,at})-1;
    if(axis===0){
        divide([x,y,w/2,h],level+1,chain);
        divide([at,y,w/2,h],level+1,[index,...chain]);
    }else{
        divide([x,y,w,h/2],level+1,chain);
        divide([x,at,w,h/2],level+1,[index,...chain]);
    }
}
divide([-.5,-.5,1,1],0,[]);
const variants:Readonly<Record<OrigamiAnimal,number>>={
    crane:0,whale:1,wolf:2,rabbit:3,fox:4,butterfly:5,elephant:6,turtle:7,koi:8,owl:9
};
const smooth=(n:number)=>{const t=Math.max(0,Math.min(1,n));return t*t*(3-2*t);};
/** Six precreases are made and reopened, followed by fifteen nested folds.
 * These are 27 actual angle-changing operations, not interpolation samples. */
export function revealBeats(name:OrigamiAnimal):readonly FoldBeat[]{
    const v=variants[name],pre=[0,1,8,2,9,4],shift=v%pre.length;
    const order=[...pre.slice(shift),...pre.slice(0,shift)];
    const beats:FoldBeat[]=[];
    for(const [i,h] of order.entries()){
        beats.push({hinge:h,angle:(i+v)%2===0?114:-114,duration:1.15},{hinge:h,angle:0,duration:.72});
    }
    // Leaves first, then enclosing folds. Reverse/rotate sibling order by
    // species without changing the hierarchy or introducing detached panels.
    for(const group of [[3,4,6,7,10,11,13,14],[2,5,9,12],[1,8],[0]]){
        const k=v%group.length,ordered=[...group.slice(k),...group.slice(0,k)];
        if(v%2)ordered.reverse();
        for(const h of ordered){
            const depth=h===0?0:h===1||h===8?1:[2,5,9,12].includes(h)?2:3;
            const angle=(depth===0?118:depth===1?102:depth===2?148:158)-(v+h)%4*7;
            beats.push({hinge:h,angle:(v+h)%2===0?angle:-angle,duration:depth===0?1.65:1});
        }
    }
    return beats;
}
const totalWeight=(beats:readonly FoldBeat[])=>beats.reduce((n,b)=>n+b.duration,0);
const sequences=Object.fromEntries(Object.keys(variants).map(name=>{
    const beats=revealBeats(name as OrigamiAnimal),sum=totalWeight(beats);
    return [name,{beats,sum}];
})) as Record<OrigamiAnimal,{beats:readonly FoldBeat[];sum:number}>;
export function revealPose(elapsed:number,name:OrigamiAnimal="crane"){
    const t=Math.max(0,Math.min(REVEAL_DURATION,elapsed)),{beats,sum}=sequences[name];
    let progress=t/FOLD_TIME*sum;
    const folds=Array<number>(hinges.length).fill(0);
    let step=0;
    for(const b of beats){
        const fraction=Math.min(1,Math.max(0,progress/b.duration));
        folds[b.hinge]+=(b.angle-folds[b.hinge])*smooth(fraction);
        if(fraction<1)break;
        progress-=b.duration;step++;
    }
    const fade=smooth((t-FOLD_TIME)/.33);
    return {folds,step,turn:18*Math.sin(t*2.2)+t*23,scale:1-.16*smooth(t/FOLD_TIME),paper:1-fade,animal:fade};
}
function rotate(v:Vec,h:Hinge,degrees:number):Vec{
    const a=degrees*Math.PI/180,c=Math.cos(a),s=Math.sin(a),[x,y,z]=v;
    if(h.axis===0){const d=x-h.at;return [h.at+d*c+z*s,y,-d*s+z*c];}
    const d=y-h.at;return [x,h.at+d*c-z*s,d*s+z*c];
}
function view(v:Vec,turn:number):Vec{
    const a=turn*Math.PI/180,c=Math.cos(a),s=Math.sin(a),x=v[0]*c-v[1]*s,y=v[0]*s+v[1]*c;
    return [x,y*.88-v[2]*.475,y*.475+v[2]*.88];
}
const sub=(a:Vec,b:Vec):Vec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a:Vec,b:Vec):Vec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export interface RevealFace { readonly points:string;readonly shade:number;readonly depth:number;readonly vertices:readonly Vec[]; }
export function revealFaces(pose:ReturnType<typeof revealPose>):RevealFace[]{
    const faces=leaves.map((leaf,i)=>{
        const [x,y,w,h]=leaf.rect,raw:Vec[]=[[x,y,0],[x+w,y,0],[x+w,y+h,0],[x,y+h,0]];
        const vertices=raw.map(v=>leaf.chain.reduce((p,j)=>rotate(p,hinges[j],pose.folds[j]),v));
        const projected=vertices.map(v=>view(v,pose.turn)),n=cross(sub(projected[1],projected[0]),sub(projected[3],projected[0]));
        const length=Math.hypot(...n),light=(-.32*n[0]-.45*n[1]+.83*n[2])/length;
        // Two paper faces, matte diffuse, stable per-panel grain tone.
        const shade=Math.max(-.38,Math.min(.24,.42*(Math.abs(light)-.65)+(n[2]<0?-.055:0)+((i%3)-1)*.012));
        return {points:projected.map(v=>(50+v[0]*64*pose.scale).toFixed(3)+","+(50+v[1]*64*pose.scale).toFixed(3)).join(" "),shade,depth:projected.reduce((z,v)=>z+v[2],0)/4,vertices};
    });
    return faces.sort((a,b)=>a.depth-b.depth);
}
