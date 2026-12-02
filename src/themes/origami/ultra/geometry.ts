/** Origami runtime thin-sheet geometry in CSS pixels, +z toward the viewer.
 * Preserve material-space coordinates independently of the folded position. */
export type Vec3 = readonly [number, number, number];
export type Vec2 = readonly [number, number];
export type Corner = 0 | 1 | 2 | 3;
export interface EndFold { readonly position: number; readonly angle: number; }
export interface Fold { readonly size: number; readonly angle: number; }
export type Recipe = readonly [Fold, Fold, Fold, Fold];
export interface Vertex { readonly position: Vec3; readonly uv: Vec2; }
export interface Face { readonly vertices: readonly [Vertex, Vertex, Vertex]; readonly normal: Vec3; readonly corner: Corner | null; }

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot = (a: Vec3,b: Vec3) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const length = (v: Vec3) => Math.hypot(...v);
function unit(v: Vec3): Vec3 {
    const n = length(v);
    if (!(n > 1e-10) || !Number.isFinite(n)) throw new RangeError("Degenerate Origami vector.");
    return [v[0]/n,v[1]/n,v[2]/n];
}
export function rotateAround(p: Vec3,a: Vec3,b: Vec3,angle: number): Vec3 {
    if (![...p,...a,...b,angle].every(Number.isFinite)) throw new RangeError("Nonfinite fold.");
    const k=unit(sub(b,a)),v=sub(p,a),q=cross(k,v),c=Math.cos(angle),s=Math.sin(angle),d=dot(k,v)*(1-c);
    return [a[0]+v[0]*c+q[0]*s+k[0]*d,a[1]+v[1]*c+q[1]*s+k[1]*d,a[2]+v[2]*c+q[2]*s+k[2]*d];
}
const f = (size: number, degrees: number): Fold => Object.freeze({size,angle:degrees*Math.PI/180});
export const CARD_FOLDS: Recipe = Object.freeze([f(17,161),f(17,156),f(17,165),f(17,158)] as const);
export const CLAIM_FOLDS: Recipe = Object.freeze([f(0,0),f(3,46),f(9,158),f(0,0)] as const);
export const START_FOLDS: Recipe = Object.freeze([f(12,154),f(6,55),f(11,159),f(5,48)] as const);
export const PAUSE_FOLDS: Recipe = Object.freeze([f(4,48),f(8,155),f(11,157),f(0,0)] as const);
export const STOP_FOLDS: Recipe = Object.freeze([f(4,42),f(12,151),f(3,46),f(9,157)] as const);
export const SEGMENT_FOLDS: Recipe = Object.freeze([f(3,52),f(6,153),f(3,47),f(5,151)] as const);
export const RIGHT_PAIR_FOLDS: Recipe = Object.freeze([f(0,0),f(8,151),f(8,159),f(0,0)] as const);
export const BOTTOM_LEFT_FOLDS: Recipe = Object.freeze([f(3,44),f(0,0),f(0,0),f(9,154)] as const);
export const ISLAND_PARENT_FOLDS: Recipe = Object.freeze([f(5,155),f(4,48),f(5,158),f(3,42)] as const);
export const ISLAND_CHILD_FOLDS: Recipe = Object.freeze([f(3,44),f(0,0),f(0,0),f(5,154)] as const);
export const BUTTON_FOLDS: Recipe = Object.freeze([f(7,154),f(3,48),f(6,157),f(3,42)] as const);
/** Preserve the corner proportions on small controls without overlapping hinges. */
export function fitRecipe(w: number,h: number,recipe: Recipe): Recipe {
    if (!(w>0&&h>0&&Number.isFinite(w)&&Number.isFinite(h))) throw new RangeError("Invalid sheet size.");
    if (!recipe.every(v=>Number.isFinite(v.size)&&v.size>=0&&Number.isFinite(v.angle)&&v.angle>=0&&v.angle<Math.PI)) throw new RangeError("Invalid fold recipe.");
    const [a,b,c,d]=recipe.map(v=>v.size);
    const scale=Math.min(1,w*.94/Math.max(a+b,c+d,1),h*.94/Math.max(a+d,b+c,1));
    return recipe.map(v=>({size:v.size*scale,angle:v.angle})) as unknown as Recipe;
}
export function foldedSheet(w: number,h: number,recipe: Recipe,end?: EndFold): Face[] {
    let folds=fitRecipe(w,h,recipe);
    if(end){
        if(!Number.isFinite(end.position)||end.position<=0||end.position>=1||!Number.isFinite(end.angle)||Math.abs(end.angle)>=Math.PI/2)throw new RangeError("Invalid end fold.");
        // Leave a real corridor for the transverse crease even when opposite
        // corner maxima occur on different edges of a small control.
        const span=Math.max(folds[0].size,folds[3].size)+Math.max(folds[1].size,folds[2].size);
        const s=Math.min(1,w*.9/Math.max(span,1e-10));
        folds=folds.map(f=>({...f,size:f.size*s})) as unknown as Recipe;
    }
    const [a,b,c,d]=folds.map(v=>v.size);
    const hinge=end?Math.min(w-Math.max(b,c)-w*.01,Math.max(Math.max(a,d)+w*.01,w*end.position)):0;
    const transform=(p: Vec3,left:boolean): Vec3=>end&&left?rotateAround(p,[hinge,0,0],[hinge,h,0],end.angle):p;
    const points: Vec2[]=[[a,0],[w-b,0],[w,b],[w,h-c],[w-c,h],[d,h],[0,h-d],[0,a]];
    const faces: Face[]=[];
    const vertex=(p: Vec2,left: boolean): Vertex=>({position:transform([p[0],p[1],0],left),uv:p});
    function add(v0: Vertex,v1: Vertex,v2: Vertex,corner: Corner|null) {
        const n=cross(sub(v1.position,v0.position),sub(v2.position,v0.position));
        if(length(n)>1e-9) faces.push({vertices:[v0,v1,v2],normal:unit(n),corner});
    }
    function split(left:boolean): Vec2[]{
        if(!end)return points;
        const out:Vec2[]=[];
        for(let i=0;i<points.length;i++){
            const a=points[i],b=points[(i+1)%points.length],inside=(p:Vec2)=>left?p[0]<=hinge:p[0]>=hinge;
            if(inside(a))out.push(a);
            if(inside(a)!==inside(b)){const t=(hinge-a[0])/(b[0]-a[0]);out.push([hinge,a[1]+(b[1]-a[1])*t]);}
        }
        return out;
    }
    for(const left of end?[true,false]:[false]){
        const poly=split(left);
        for(let i=1;i<poly.length-1;i++)add(vertex(poly[0],left),vertex(poly[i],left),vertex(poly[i+1],left),null);
    }
    for(const i of [0,1,2,3] as const){
        const {size,angle}=folds[i];
        if(!size) continue;
        const right=i===1||i===2,bottom=i>=2;
        const map=(p: Vec3): Vec3=>[right?w-p[0]:p[0],bottom?h-p[1]:p[1],p[2]];
        const aa: Vec3=[size,0,0],bb: Vec3=[0,size,0];
        const A=map(aa),B=map(bb),tip=map([0,0,0]),P=map(rotateAround([0,0,0],aa,bb,angle));
        const va: Vertex={position:transform(A,!right),uv:[A[0],A[1]]},vb: Vertex={position:transform(B,!right),uv:[B[0],B[1]]},vp: Vertex={position:transform(P,!right),uv:[tip[0],tip[1]]};
        // Consistent front winding at zero angle; a returned flap reverses naturally.
        if(right!==bottom) add(vb,va,vp,i); else add(va,vb,vp,i);
    }
    return faces;
}
export function area(face: Face): number {
    const [a,b,c]=face.vertices.map(v=>v.position);
    return length(cross(sub(b,a),sub(c,a)))/2;
}

export interface PaperLayerFace { readonly face: Face; readonly layer: 0|1; }
/** Parent flaps stay inside the narrow frame. The inner sheet sits above
 * the parent with independent hinges and an actual depth discontinuity. */
export function stackedSheet(w:number,h:number,outer:Recipe,inner:Recipe,inset=5,lift=.9):PaperLayerFace[]{
    if(!Number.isFinite(inset)||inset<=0||!Number.isFinite(lift)||lift<=0||w<=2*inset||h<=2*inset)throw new RangeError("Invalid stacked paper dimensions.");
    const frame=outer.map(f=>({...f,size:Math.min(f.size,inset*.95)})) as unknown as Recipe;
    const faces:PaperLayerFace[]=foldedSheet(w,h,frame).map(face=>({face,layer:0}));
    for(const face of foldedSheet(w-2*inset,h-2*inset,inner)){
        const vertices=face.vertices.map(v=>({position:[v.position[0]+inset,v.position[1]+inset,v.position[2]+lift] as Vec3,uv:v.uv})) as unknown as Face["vertices"];
        faces.push({face:{...face,vertices},layer:1});
    }
    return faces;
}
