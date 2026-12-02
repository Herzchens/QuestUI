import type { Vec3 } from "../geometry";
import type { Triangle } from "./rig";

const EPS=1e-7;
function orient(a:Vec3,b:Vec3,c:Vec3):number{
    return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
}
function onSegment(a:Vec3,b:Vec3,p:Vec3):boolean{
    return Math.abs(orient(a,b,p))<=EPS&&p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS;
}
function intersects(a:Vec3,b:Vec3,c:Vec3,d:Vec3):boolean{
    const p=orient(a,b,c),q=orient(a,b,d),r=orient(c,d,a),s=orient(c,d,b);
    return (p*q<0&&r*s<0)||onSegment(a,b,c)||onSegment(a,b,d)||onSegment(c,d,a)||onSegment(c,d,b);
}
function inside(a:Vec3,b:Vec3,c:Vec3,p:Vec3,sign:number,strict=false):boolean{
    const limit=strict?EPS:-EPS;
    return orient(a,b,p)*sign>=limit&&orient(b,c,p)*sign>=limit&&orient(c,a,p)*sign>=limit;
}
export function signedPolygonArea(points:readonly Vec3[],ring:readonly number[]):number{
    return ring.reduce((sum,i,j)=>{
        const a=points[i],b=points[ring[(j+1)%ring.length]];
        return sum+a[0]*b[1]-a[1]*b[0];
    },0)/2;
}
/** Ear clipping in the authored rest projection prevents a concave panel
 * from creating overlapping triangles or bleeding past its silhouette. */
export function triangulatePanel(points:Vec3[],ring:readonly number[],ridge:Vec3):Triangle[]{
    if(ring.length<3||new Set(ring).size!==ring.length)throw Error("Invalid panel outline.");
    for(let i=0;i<ring.length;i++)for(let j=i+2;j<ring.length;j++){
        if(i===0&&j===ring.length-1)continue;
        if(intersects(points[ring[i]],points[ring[(i+1)%ring.length]],points[ring[j]],points[ring[(j+1)%ring.length]]))throw Error("Self-intersecting paper panel.");
    }
    const signed=signedPolygonArea(points,ring),sign=Math.sign(signed);
    if(Math.abs(signed)<EPS)throw Error("Degenerate panel outline.");
    // Preserve all authored ridge faces where the projection is star-shaped.
    if(ring.every((v,i)=>orient(points[v],points[ring[(i+1)%ring.length]],ridge)*sign>EPS)){
        const center=points.push(ridge)-1;
        return ring.map((v,i)=>[v,ring[(i+1)%ring.length],center]);
    }
    const remaining=[...ring],triangles:Triangle[]=[];
    while(remaining.length>3){
        let found=false;
        for(let j=0;j<remaining.length;j++){
            const a=remaining[(j+remaining.length-1)%remaining.length],b=remaining[j],c=remaining[(j+1)%remaining.length];
            if(orient(points[a],points[b],points[c])*sign<=EPS)continue;
            if(remaining.some(v=>v!==a&&v!==b&&v!==c&&inside(points[a],points[b],points[c],points[v],sign)))continue;
            triangles.push([a,b,c]);remaining.splice(j,1);found=true;break;
        }
        if(!found)throw Error("Paper panel cannot be triangulated.");
    }
    triangles.push([remaining[0],remaining[1],remaining[2]]);
    // Keep relief even when the authored ridge is outside the panel kernel.
    // If outside the silhouette, place it within the largest valid face.
    let i=triangles.findIndex(([a,b,c])=>inside(points[a],points[b],points[c],ridge,sign,true));
    let center=ridge;
    if(i<0){
        i=triangles.reduce((best,t,j)=>Math.abs(orient(points[t[0]],points[t[1]],points[t[2]]))>Math.abs(orient(points[triangles[best][0]],points[triangles[best][1]],points[triangles[best][2]]))?j:best,0);
        const [a,b,c]=triangles[i].map(v=>points[v]);
        center=[(a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3,ridge[2]];
    }
    const [a,b,c]=triangles[i],v=points.push(center)-1;
    triangles.splice(i,1,[a,b,v],[b,c,v],[c,a,v]);
    const total=triangles.reduce((sum,[a,b,c])=>sum+Math.abs(orient(points[a],points[b],points[c]))/2,0);
    if(Math.abs(total-Math.abs(signed))>EPS*Math.max(1,total))throw Error("Projected paper area is not conserved.");
    return triangles;
}
