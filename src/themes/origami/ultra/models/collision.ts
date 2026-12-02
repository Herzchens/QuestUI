import { cross, sub, type Face, type Vec3 } from "../geometry";
import type { PaperRig, RigPose } from "./rig";

const EPS=1e-6;
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
type Triangle=readonly [Vec3,Vec3,Vec3];
interface Bounds { readonly min:Vec3; readonly max:Vec3; }
function bounds(t:Triangle):Bounds{
    return {min:[Math.min(t[0][0],t[1][0],t[2][0]),Math.min(t[0][1],t[1][1],t[2][1]),Math.min(t[0][2],t[1][2],t[2][2])],max:[Math.max(t[0][0],t[1][0],t[2][0]),Math.max(t[0][1],t[1][1],t[2][1]),Math.max(t[0][2],t[1][2],t[2][2])]};
}
function overlap(a:Bounds,b:Bounds):boolean{
    return a.min.every((v,i)=>v<=b.max[i]+EPS&&b.min[i]<=a.max[i]+EPS);
}
/** Strict segment/triangle penetration, excluding common boundary contacts.
 * Coplanar touching layers are legal in this zero-thickness paper model. */
function penetrates(p:Vec3,q:Vec3,t:Triangle):boolean{
    const [a,b,c]=t,d=sub(q,p),e=sub(b,a),f=sub(c,a),h=cross(d,f),det=dot(e,h);
    if(Math.abs(det)<1e-8)return false;
    const s=sub(p,a),u=dot(s,h)/det,k=cross(s,e),v=dot(d,k)/det,z=dot(f,k)/det;
    return z>EPS&&z<1-EPS&&u>EPS&&v>EPS&&u+v<1-EPS;
}
export function paperFacesCross(a:Face,b:Face):boolean{
    const A=a.vertices.map(v=>v.position) as unknown as Triangle,B=b.vertices.map(v=>v.position) as unknown as Triangle;
    if(!overlap(bounds(A),bounds(B)))return false;
    return A.some((p,i)=>penetrates(p,A[(i+1)%3],B))||B.some((p,i)=>penetrates(p,B[(i+1)%3],A));
}
/** Rigid parts cannot change their internal topology. Only compare faces
 * belonging to distinct articulated parts; reject inter-part crossings. */
export function hasPaperCrossing(rig:PaperRig,pose:RigPose):boolean{
    const faces=pose.faces.map(face=>{
        const triangle=face.vertices.map(v=>v.position) as unknown as Triangle;
        return {face,box:bounds(triangle)};
    });
    let start=0;
    for(const part of rig.parts){
        const end=start+part.triangles.length;
        for(let i=start;i<end;i++)for(let j=end;j<faces.length;j++){
            if(overlap(faces[i].box,faces[j].box)&&paperFacesCross(faces[i].face,faces[j].face))return true;
        }
        start=end;
    }
    return false;
}
