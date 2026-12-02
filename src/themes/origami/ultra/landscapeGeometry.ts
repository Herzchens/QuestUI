import { ORIGAMI_SCENE_DESIGN } from "../sceneDesign.mjs";
import type { OrigamiAnimal } from "../scene";
import { cross, length, sub, type Vec3 } from "./geometry";

type Point=readonly [number,number];
interface MeshVertex { readonly position:Vec3; readonly normal:Vec3; readonly layer:number; }
export const SCENE_WIDTH=800,SCENE_HEIGHT=200,SCENE_HINGE=202;
export function sceneCover(w:number,h:number){
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw new RangeError("Invalid Origami landscape dimensions.");
    const scale=Math.max(w/SCENE_WIDTH,h/SCENE_HEIGHT);
    return {scale,x:(w-SCENE_WIDTH*scale)/2,y:(h-SCENE_HEIGHT*scale)*.4};
}
export function curved(points:readonly Point[],x:number):number{
    let j=0;while(j<points.length-2&&x>points[j+1][0])j++;
    const a=points[j],b=points[j+1],p=points[Math.max(0,j-1)],q=points[Math.min(points.length-1,j+2)];
    const t=Math.max(0,Math.min(1,(x-a[0])/(b[0]-a[0])));
    return .5*(2*a[1]+(-p[1]+b[1])*t+(2*p[1]-5*a[1]+4*b[1]-q[1])*t*t+(-p[1]+3*a[1]-3*b[1]+q[1])*t*t*t);
}
/** Use the exact authored ridge silhouettes of the offline illustration.
 * Depth is a new relief interpretation, not recovered from a raster. */
export function landscapeMesh(name:OrigamiAnimal):Float32Array{
    const scene=ORIGAMI_SCENE_DESIGN[name],layers=scene.layers??scene.waves;
    if(!layers)throw Error("Missing Origami scene geometry.");
    const out:MeshVertex[]=[];
    function flat(a:Vec3,b:Vec3,c:Vec3,layer:number){
        const n=cross(sub(b,a),sub(c,a)),m=length(n);
        if(m<1e-8)return;
        const sign=n[2]<0?-1:1,normal:Vec3=[n[0]*sign/m,n[1]*sign/m,n[2]*sign/m];
        for(const position of [a,b,c])out.push({position,normal,layer});
    }
    flat([0,0,0],[800,0,0],[800,202,0],0);
    flat([0,0,0],[800,202,0],[0,202,0],0);
    for(const [index,points] of layers.entries()){
        const layer=index+1,base=layer*9;
        if(scene.layers){
            for(let j=0;j<points.length-1;j++){
                const a=points[j],b=points[j+1],dx=b[0]-a[0];
                const A:Vec3=[a[0],a[1],base+2],B:Vec3=[b[0],b[1],base+2];
                const foot:Vec3=[a[0]+dx*(j%3===0?.78:j%3===1?.28:.56),Math.min(212,Math.max(a[1],b[1])+40+index*12),base+5];
                const L:Vec3=[a[0],202,base],R:Vec3=[b[0],202,base];
                flat(A,B,foot,layer);flat(A,foot,L,layer);flat(foot,B,R,layer);flat(L,foot,R,layer);
            }
        }else{
            // Smooth parametric paper ribbons rather than miniature pyramids.
            const height=(x:number,t:number)=>base+(4+1.1*Math.sin(x*.016+index*1.3+t*2.1))*(1-t)*(1-t);
            const vertex=(x:number,t:number):MeshVertex=>{
                const e=curved(points,x),y=e+(202-e)*t,z=height(x,t);
                const lo=Math.max(0,x-.5),hi=Math.min(800,x+.5),slope=(curved(points,hi)-curved(points,lo))/(hi-lo);
                const dx:Vec3=[1,slope*(1-t),(height(hi,t)-height(lo,t))/(hi-lo)];
                const dt:Vec3=[0,202-e,(height(x,t+.001)-height(x,t-.001))/.002];
                const n=cross(dx,dt),m=length(n);
                return {position:[x,y,z],normal:[n[0]/m,n[1]/m,n[2]/m],layer};
            };
            const columns=100,rows=8;
            const grid=Array.from({length:columns+1},(_,i)=>Array.from({length:rows+1},(_,j)=>vertex(800*i/columns,j/rows)));
            for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
                const a=grid[i][j],b=grid[i+1][j],c=grid[i+1][j+1],d=grid[i][j+1];
                out.push(a,b,c,a,c,d);
            }
        }
    }
    const data=new Float32Array(out.length*7);
    for(const [i,v] of out.entries())data.set([...v.position,...v.normal,v.layer],i*7);
    return data;
}
