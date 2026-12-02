import { cross, length, rotateAround, sub, type Face, type Vec3, type Vertex } from "../geometry";
export type Triangle = readonly [number,number,number];
export interface RigPart {
    readonly id: string;
    readonly parent: number | null;
    readonly hinge?: readonly [number,number];
    readonly range?: readonly [number,number];
    readonly triangles: readonly Triangle[];
}
export interface PaperRig { readonly points: readonly Vec3[]; readonly parts: readonly RigPart[]; }
type Transform=(p:Vec3)=>Vec3;

function pointOnAxis(p:Vec3,a:Vec3,b:Vec3):boolean {
    return length(cross(sub(p,a),sub(b,a)))/length(sub(b,a))<1e-7;
}
/** Validate authored rigid parts before GPU upload. A rig is a paper
 * sculpture mechanism, not a claim of a flat-foldable one-sheet pattern. */
export function validateRig(rig:PaperRig):void{
    if(!rig.points.length||!rig.parts.length||rig.points.some(p=>!p.every(Number.isFinite)))throw Error("Invalid paper rig points.");
    const used=rig.parts.map(part=>new Set(part.triangles.flatMap(t=>[...t])));
    const ids=new Set<string>(),triangles=new Set<string>();
    for(let i=0;i<rig.parts.length;i++){
        const part=rig.parts[i];
        if(!part.id||ids.has(part.id)||!part.triangles.length)throw Error("Invalid paper rig part.");
        ids.add(part.id);
        if(i===0){if(part.parent!==null||part.hinge||part.range)throw Error("Root cannot have a hinge.");}
        else{
            const {parent,hinge,range}=part;
            if(parent===null||!Number.isInteger(parent)||parent<0||parent>=i||!hinge||!range||!range.every(Number.isFinite)||range[0]>0||range[1]<0||range[0]>range[1])throw Error("Invalid paper rig hinge.");
            const [a,b]=hinge;
            if(!rig.points[a]||!rig.points[b]||length(sub(rig.points[a],rig.points[b]))<1e-8||!used[parent].has(a)||!used[parent].has(b)||!used[i].has(a)||!used[i].has(b))throw Error("Disconnected paper rig hinge.");
            for(const j of used[i])if(used[parent].has(j)&&!pointOnAxis(rig.points[j],rig.points[a],rig.points[b]))throw Error("Shared vertices off hinge.");
        }
        for(const t of part.triangles){
            if(t.some(j=>!Number.isInteger(j)||!rig.points[j])||new Set(t).size!==3)throw Error("Invalid rig triangle.");
            const key=[...t].sort((a,b)=>a-b).join(":");
            if(triangles.has(key))throw Error("Duplicate rig triangle.");triangles.add(key);
            if(length(cross(sub(rig.points[t[1]],rig.points[t[0]]),sub(rig.points[t[2]],rig.points[t[0]])))<1e-8)throw Error("Degenerate rig triangle.");
        }
    }
}
export interface RigPose { readonly faces: readonly Face[]; readonly joints: ReadonlyMap<number,Vec3>; }
/** Rigid transforms compose from root to child in rest material coordinates.
 * Shared hinge endpoints remain coincident without skin-weight interpolation. */
export function poseRig(rig:PaperRig,angles:Readonly<Record<string,number>>={}):RigPose {
    const transforms:Transform[]=[],faces:Face[]=[],joints=new Map<number,Vec3>();
    for(let i=0;i<rig.parts.length;i++){
        const part=rig.parts[i];
        if(part.parent===null)transforms.push(p=>p);
        else{
            const [a,b]=part.hinge!,[lo,hi]=part.range!,parent=transforms[part.parent];
            const requested=angles[part.id]??0,angle=Math.max(lo,Math.min(hi,Number.isFinite(requested)?requested:0));
            const A=rig.points[a],B=rig.points[b];
            transforms.push(p=>parent(rotateAround(p,A,B,angle)));
        }
        const transform=transforms[i];
        const vertex=(j:number):Vertex=>{
            const p=rig.points[j],position=transform(p),prior=joints.get(j);
            if(prior&&length(sub(prior,position))>1e-6)throw Error("Paper rig tore a shared vertex.");
            joints.set(j,position);
            return {position,uv:[p[0],p[1]]};
        };
        for(const t of part.triangles){
            const vertices=t.map(vertex) as unknown as readonly [Vertex,Vertex,Vertex];
            const n=cross(sub(vertices[1].position,vertices[0].position),sub(vertices[2].position,vertices[0].position)),m=length(n);
            faces.push({vertices,normal:[n[0]/m,n[1]/m,n[2]/m],corner:null});
        }
    }
    return {faces,joints};
}

/** Fixed rest-frame projection: moving a hinge must not rescale or recenter
 * the model. The caller supplies a local presentation size in CSS pixels. */
export function fitRigFaces(rig:PaperRig,pose:RigPose,w:number,h:number):Face[]{
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)throw Error("Invalid rig presentation dimensions.");
    const xs=rig.points.map(p=>p[0]),ys=rig.points.map(p=>p[1]),minX=Math.min(...xs),minY=Math.min(...ys),bw=Math.max(...xs)-minX,bh=Math.max(...ys)-minY;
    if(!(bw>0&&bh>0))throw Error("Invalid rig projection bounds.");
    const scale=.9*Math.min(w/bw,h/bh),ox=(w-bw*scale)/2-minX*scale,oy=(h-bh*scale)/2-minY*scale;
    return pose.faces.map(face=>{
        const vertices=face.vertices.map(v=>({position:[v.position[0]*scale+ox,v.position[1]*scale+oy,v.position[2]*scale] as Vec3,uv:[v.uv[0]*scale,v.uv[1]*scale] as const})) as unknown as Face["vertices"];
        return {...face,vertices};
    });
}
