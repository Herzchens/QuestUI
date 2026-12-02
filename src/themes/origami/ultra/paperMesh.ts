import { cross, length, sub, type Face, type PaperLayerFace, type Vec3, type Vertex } from "./geometry";

export interface RenderPaperFace extends PaperLayerFace {
    readonly distances: readonly [Vec3,Vec3,Vec3];
    readonly edge: boolean;
}
const FAR=4096;
const dot=(a:Vec3,b:Vec3)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const key=(p:Vec3)=>p.map(n=>Math.round(n*1e6)).join(":");
const pairKey=(a:Vec3,b:Vec3)=>[key(a),key(b)].sort().join("|");
interface EdgeRef { readonly face:number; readonly opposite:number; }
function normal(a:Vertex,b:Vertex,c:Vertex):Vec3{
    const n=cross(sub(b.position,a.position),sub(c.position,a.position)),m=length(n);
    return [n[0]/m,n[1]/m,n[2]/m];
}
/** Recognize genuine creases from connected 3D faces. A triangulation diagonal
 * between coplanar facets is never painted as an artificial paper fold.
 * Open boundaries receive physical thin sidewalls, not a CSS outline. */
export function buildPaperMesh(input:readonly PaperLayerFace[],thickness:number):RenderPaperFace[]{
    const edges=new Map<string,EdgeRef[]>(),masks=input.map(()=>[false,false,false]);
    for(let i=0;i<input.length;i++){
        const face=input[i].face;
        for(let j=0;j<3;j++){
            const a=face.vertices[(j+1)%3].position,b=face.vertices[(j+2)%3].position,k=pairKey(a,b);
            const refs=edges.get(k)??[];refs.push({face:i,opposite:j});edges.set(k,refs);
        }
    }
    for(const refs of edges.values()){
        if(refs.length!==2)continue;
        const [a,b]=refs;
        if(dot(input[a.face].face.normal,input[b.face].face.normal)<.995){
            masks[a.face][a.opposite]=true;masks[b.face][b.opposite]=true;
        }
    }
    const result:RenderPaperFace[]=input.map((f,i)=>{
        const v=f.face.vertices;
        const twiceArea=length(cross(sub(v[1].position,v[0].position),sub(v[2].position,v[0].position)));
        const altitude=v.map((_,j)=>twiceArea/Math.max(1e-8,length(sub(v[(j+1)%3].position,v[(j+2)%3].position))));
        const distances=v.map((_,j)=>masks[i].map((crease,k)=>crease?(j===k?altitude[k]:0):FAR) as unknown as Vec3) as unknown as RenderPaperFace["distances"];
        return {...f,distances,edge:false};
    });
    if(!(thickness>0&&Number.isFinite(thickness)))return result;
    const distances=[[FAR,FAR,FAR],[FAR,FAR,FAR],[FAR,FAR,FAR]] as const;
    for(const refs of edges.values()){
        if(refs.length!==1)continue;
        const ref=refs[0],{face,layer}=input[ref.face],a=face.vertices[(ref.opposite+1)%3],b=face.vertices[(ref.opposite+2)%3],n=face.normal;
        const sign=n[2]<0?-1:1;
        const back=(v:Vertex):Vertex=>({uv:v.uv,position:[v.position[0]-n[0]*thickness*sign,v.position[1]-n[1]*thickness*sign,v.position[2]-n[2]*thickness*sign]});
        const aa=back(a),bb=back(b);
        for(const vertices of [[a,b,bb],[a,bb,aa]] as const){
            const side:Face={vertices,normal:normal(...vertices),corner:null};
            result.push({face:side,layer,distances,edge:true});
        }
    }
    return result;
}
