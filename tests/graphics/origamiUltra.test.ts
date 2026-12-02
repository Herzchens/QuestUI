import assert from "node:assert/strict";
import { area, CARD_FOLDS, BUTTON_FOLDS, START_FOLDS, PAUSE_FOLDS, STOP_FOLDS, SEGMENT_FOLDS, ISLAND_PARENT_FOLDS, ISLAND_CHILD_FOLDS, stackedSheet, foldedSheet, length, sub, type Recipe } from "../../src/themes/origami/ultra/geometry";
import { stepHinge } from "../../src/themes/origami/ultra/physics";

for(const [w,h] of [[640,110],[80,32],[15,12],[320,60]]) {
    for(const recipe of [CARD_FOLDS,BUTTON_FOLDS]) {
        for(const angle of [0,.4,1.5,2.7,3.05]) {
            const faces=foldedSheet(w,h,recipe.map(f=>({...f,angle})) as unknown as Recipe);
            assert.ok(Math.abs(faces.reduce((sum,f)=>sum+area(f),0)-w*h)<1e-7);
            for(const face of faces) {
                assert.ok(Math.abs(length(face.normal)-1)<1e-10);
                for(let i=0;i<3;i++){
                    const a=face.vertices[i],b=face.vertices[(i+1)%3];
                    assert.ok(Math.abs(length(sub(a.position,b.position))-Math.hypot(a.uv[0]-b.uv[0],a.uv[1]-b.uv[1]))<1e-8);
                }
            }
            if(angle===0) assert.ok(faces.every(f=>f.normal[2]>0));
        }
    }
}
for(const [w,h] of [[80,32],[34,34],[17,12],[320,45]]){
    for(const recipe of [START_FOLDS,PAUSE_FOLDS,STOP_FOLDS,SEGMENT_FOLDS]){
        for(const angle of [0,.1,.4,-.2]){
            const faces=foldedSheet(w,h,recipe,{position:.2,angle});
            assert.ok(Math.abs(faces.reduce((sum,f)=>sum+area(f),0)-w*h)<1e-7,"end hinge preserves material area");
            const seen=new Map<string,readonly number[]>();
            for(const face of faces)for(let i=0;i<3;i++){
                const a=face.vertices[i],b=face.vertices[(i+1)%3],key=a.uv.map(n=>n.toFixed(9)).join(":");
                const prior=seen.get(key);if(prior)assert.ok(Math.hypot(...a.position.map((n,j)=>n-prior[j]))<1e-8,"shared material vertices must coincide");
                seen.set(key,a.position);
                assert.ok(Math.abs(length(sub(a.position,b.position))-Math.hypot(a.uv[0]-b.uv[0],a.uv[1]-b.uv[1]))<1e-8,"end hinge preserves edges");
            }
        }
    }
}
for(const w of [44,90,320]){
    const faces=stackedSheet(w,44,ISLAND_PARENT_FOLDS,ISLAND_CHILD_FOLDS);
    assert.ok(faces.length<=32);
    const sum=(layer:number)=>faces.filter(f=>f.layer===layer).reduce((s,f)=>s+area(f.face),0);
    assert.ok(Math.abs(sum(0)-w*44)<1e-7);
    assert.ok(Math.abs(sum(1)-(w-10)*34)<1e-7);
    assert.ok(faces.filter(f=>f.layer===1).every(f=>f.face.vertices.every(v=>v.position[2]>=.9-1e-8)));
}
assert.throws(()=>foldedSheet(NaN,100,CARD_FOLDS));
const limits={min:2.4,max:3,frequency:18};
let state={angle:2.7,velocity:0},seed=12345;
for(let i=0;i<100000;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    state=stepHinge(state,2.4+.6*seed/4294967296,[1/240,1/120,1/60,.25][i%4],limits);
    assert.ok(Number.isFinite(state.angle)&&Number.isFinite(state.velocity)&&state.angle>=2.4&&state.angle<=3);
}
assert.deepEqual(stepHinge({angle:NaN,velocity:0},2.8,.1,limits),{angle:2.8,velocity:0});
assert.deepEqual(stepHinge({angle:2.4,velocity:0},3,3,limits),{angle:3,velocity:0});
console.log("Origami Ultra geometry and analytic hinge invariants: PASS");

import { buildPaperMesh } from "../../src/themes/origami/ultra/paperMesh";
const plain=foldedSheet(40,30,[{size:0,angle:0},{size:0,angle:0},{size:0,angle:0},{size:0,angle:0}]);
const flatMesh=buildPaperMesh(plain.map(face=>({face,layer:0})),.19);
assert.equal(flatMesh.filter(f=>!f.edge).length,2);
assert.equal(flatMesh.filter(f=>f.edge).length,8,"only four open boundaries have sidewalls");
assert.ok(flatMesh.filter(f=>!f.edge).every(f=>f.distances.every(v=>v.every(d=>d>1000))),"coplanar triangulation diagonal cannot become a crease");
const folded=buildPaperMesh(foldedSheet(80,32,BUTTON_FOLDS).map(face=>({face,layer:0})),.19);
assert.ok(folded.some(f=>!f.edge&&f.distances.some(v=>v.some(d=>d===0))),"connected folded edges must have a crease field");
assert.ok(folded.filter(f=>f.edge).every(f=>f.face.vertices.every(v=>v.position.every(Number.isFinite))));
console.log("Origami physical paper edge walls and connected crease fields PASS");

import { landscapeMesh, sceneCover, curved } from "../../src/themes/origami/ultra/landscapeGeometry";
import { ORIGAMI_ANIMALS } from "../../src/themes/origami/scene";
import { ORIGAMI_SCENE_DESIGN } from "../../src/themes/origami/sceneDesign.mjs";
assert.deepEqual(sceneCover(800,200),{scale:1,x:0,y:0});
assert.deepEqual(sceneCover(200,200),{scale:1,x:-300,y:0});
assert.deepEqual(sceneCover(800,100),{scale:1,x:0,y:-40});
for(const name of ORIGAMI_ANIMALS){
    const mesh=landscapeMesh(name);
    assert.ok(mesh.length>42&&mesh.length%21===0&&mesh.every(Number.isFinite),name);
    const levels=new Set<number>();
    for(let i=0;i<mesh.length;i+=7){levels.add(mesh[i+6]);assert.ok(Math.abs(Math.hypot(mesh[i+3],mesh[i+4],mesh[i+5])-1)<1e-6);}
    assert.deepEqual([...levels],[0,1,2,3]);
    for(const row of ORIGAMI_SCENE_DESIGN[name].waves??[])for(const p of row)assert.ok(Math.abs(curved(row,p[0])-p[1])<1e-8);
}
console.log("Origami exact authored landscape silhouettes and 3D relief meshes PASS");

import { wreathMesh } from "../../src/themes/origami/ultra/ring";
const wreath=wreathMesh(56,56);
assert.equal(wreath.length,64);
assert.ok(wreath.every(f=>area(f)>0&&f.vertices.every(v=>Math.hypot(v.position[0]-28,v.position[1]-28)>19)));
const ringSides=buildPaperMesh(wreath.map(face=>({face,layer:0})),.19);
assert.equal(ringSides.filter(f=>f.edge).length,64,"inner and outer edges only");
console.log("Origami continuous 3D folded wreath mesh PASS");

import { PaperFrameBudget, mayHitPaper } from "../../src/themes/origami/ultra/frameBudget";
for(const hz of [60,120,144,165,240]){
    const budget=new PaperFrameBudget();
    let result=0;
    for(let i=1;i<=40;i++)result=budget.observe(i*1000/hz);
    assert.ok(Math.abs(result-Math.min(5,300/hz))<1e-8,"refresh-sensitive budget");
    assert.ok(budget.observe(100000)<=2.5,"long idle must not increase budget");
}
let broadSeed=918273,passed=0,rejected=0;
const random=()=>((broadSeed=(Math.imul(broadSeed,1664525)+1013904223)>>>0)/4294967296);
for(let i=0;i<100000;i++){
    const vector=()=>[(random()-.5)*1000,(random()-.5)*1000,(random()-.5)*50] as const;
    const a=vector(),b=vector(),c=vector(),ray=[random()-.5,random()-.5,.1+random()] as const;
    const u=random(),v=random()*(1-u),distance=random()*50+.01;
    const point=a.map((n,j)=>n+(b[j]-n)*u+(c[j]-n)*v);
    const origin=point.map((n,j)=>n-ray[j]*distance);
    assert.ok(mayHitPaper(origin,ray,a,b,c),"broad phase rejected a constructed true intersection");passed++;
    if(!mayHitPaper(vector(),ray,a,b,c))rejected++;
}
assert.ok(rejected>20000);
console.log("Origami frame budgets 60-240Hz and conservative ray rejection: "+passed+" guaranteed hits, "+rejected+" random candidates rejected");
