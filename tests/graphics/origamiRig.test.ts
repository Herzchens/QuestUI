import assert from "node:assert/strict";
import { area, length, sub } from "../../src/themes/origami/ultra/geometry";
import { fitRigFaces, poseRig, validateRig } from "../../src/themes/origami/ultra/models/rig";
import { CRANE_RIG } from "../../src/themes/origami/ultra/models/crane";
import { PAPER_MODELS, paperModel } from "../../src/themes/origami/ultra/models/catalogue";
import { ORIGAMI_ANIMALS } from "../../src/themes/origami/scene";
validateRig(CRANE_RIG);
const rest=poseRig(CRANE_RIG),area0=rest.faces.reduce((s,f)=>s+area(f),0);
for(let i=0;i<=200;i++){
    const t=i/200*Math.PI*2;
    const pose=poseRig(CRANE_RIG,{neck:.12*Math.sin(t),beak:.11*Math.cos(t),tail:.14*Math.sin(2*t),wing:.18*Math.sin(t+.4)});
    assert.equal(pose.faces.length,rest.faces.length);
    assert.ok(Math.abs(pose.faces.reduce((s,f)=>s+area(f),0)-area0)<1e-6);
    for(let j=0;j<pose.faces.length;j++){
        const f=pose.faces[j],r=rest.faces[j];
        assert.ok(Math.abs(length(f.normal)-1)<1e-8);
        for(let k=0;k<3;k++){
            const a=f.vertices[k],b=f.vertices[(k+1)%3],ar=r.vertices[k],br=r.vertices[(k+1)%3];
            assert.ok(Math.abs(length(sub(a.position,b.position))-length(sub(ar.position,br.position)))<1e-8);
            assert.deepEqual(a.uv,ar.uv);
        }
    }
}
assert.throws(()=>validateRig({...CRANE_RIG,parts:[...CRANE_RIG.parts,{id:"broken",parent:0,hinge:[6,7],range:[-.1,.1],triangles:[[6,7,11]]}]}));
assert.deepEqual(poseRig(CRANE_RIG,{wing:Infinity}).faces,rest.faces);
const fitted=fitRigFaces(CRANE_RIG,rest,180,140);
const moved=fitRigFaces(CRANE_RIG,poseRig(CRANE_RIG,{wing:.18,neck:.12}),180,140);
assert.deepEqual(fitted[0],moved[0],"articulated movement must not shift the static body or projection");
assert.ok(fitted.every(f=>f.vertices.every(v=>v.position[0]>=0&&v.position[0]<=180&&v.position[1]>=0&&v.position[1]<=140)));
console.log("Origami articulated paper rig: fixed crease connectivity, area and edge invariants PASS");

assert.deepEqual(Object.keys(PAPER_MODELS),[...ORIGAMI_ANIMALS]);
assert.equal(paperModel("constructor"),undefined);
assert.equal(paperModel("unknown"),undefined);
for(const [name,model] of Object.entries(PAPER_MODELS)){
    validateRig(model);
    const rest=poseRig(model),sum=rest.faces.reduce((s,f)=>s+area(f),0);
    assert.ok(rest.faces.length<=48&&model.parts.length>1,name);
    for(let i=0;i<=64;i++){
        const phase=i/64*Math.PI*2;
        const angles=Object.fromEntries(model.parts.filter(p=>p.range).map((p,j)=>[p.id,Math.sin(phase+j)*(Math.sin(phase+j)<0?-p.range![0]:p.range![1])]));
        const posed=poseRig(model,angles);
        assert.ok(Math.abs(posed.faces.reduce((s,f)=>s+area(f),0)-sum)<1e-5,name+" material area");
        for(let j=0;j<rest.faces.length;j++)for(let k=0;k<3;k++){
            const a=rest.faces[j].vertices,b=posed.faces[j].vertices,next=(k+1)%3;
            assert.ok(Math.abs(length(sub(a[k].position,a[next].position))-length(sub(b[k].position,b[next].position)))<1e-7,name+" edge length");
        }
    }
}
console.log("Ten authored paper sculpture rigs: geometry and articulation invariants PASS");

import { signedPolygonArea, triangulatePanel } from "../../src/themes/origami/ultra/models/triangulate";
import type { Vec3 } from "../../src/themes/origami/ultra/geometry";
const concave:Vec3[]=[[0,0,0],[10,0,0],[10,10,0],[5,3,0],[0,10,0]];
const ring=[0,1,2,3,4],expected=Math.abs(signedPolygonArea(concave,ring));
const triangles=triangulatePanel(concave,ring,[8,8,2]);
assert.equal(triangles.length,5);
assert.ok(Math.abs(triangles.reduce((sum,t)=>sum+Math.abs(signedPolygonArea(concave,t)),0)-expected)<1e-8);
const crossed:Vec3[]=[[0,0,0],[10,10,0],[0,10,0],[10,0,0]];
assert.throws(()=>triangulatePanel(crossed,[0,1,2,3],[5,5,1]),/Self-intersecting/);
console.log("Concave and self-intersecting paper outline regression PASS");

import { hasPaperCrossing } from "../../src/themes/origami/ultra/models/collision";
import type { PaperRig } from "../../src/themes/origami/ultra/models/rig";
function* extremePoses(rig:PaperRig,index=1,angles:Record<string,number>={}):Generator<Record<string,number>>{
    if(index>=rig.parts.length){yield angles;return;}
    const part=rig.parts[index],range=part.range!;
    for(const angle of [range[0],0,range[1]])yield* extremePoses(rig,index+1,{...angles,[part.id]:angle});
}
let checked=0;
for(const [name,rig] of Object.entries(PAPER_MODELS)){
    for(const pose of extremePoses(rig)){
        assert.ok(!hasPaperCrossing(rig,poseRig(rig,pose)),name+" inter-part crossing at "+JSON.stringify(pose));checked++;
    }
    for(let i=0;i<64;i++){
        const phase=i*Math.PI/32,pose=Object.fromEntries(rig.parts.filter(p=>p.range).map((p,j)=>[p.id,Math.sin(phase+j)*Math.min(-p.range![0],p.range![1])]));
        assert.ok(!hasPaperCrossing(rig,poseRig(rig,pose)),name+" inter-part crossing during sweep");checked++;
    }
}
console.log("Origami authored articulation crossing regression: "+checked+" sampled poses PASS");

import { motionDuration, motionTarget, SPECIES_MOTION } from "../../src/themes/origami/ultra/models/motion";
assert.deepEqual(Object.keys(SPECIES_MOTION),[...ORIGAMI_ANIMALS]);
let motionSamples=0;
for(const [name,rig] of Object.entries(PAPER_MODELS)){
    const duration=motionDuration(name);
    assert.ok(duration>=1&&duration<=3);
    const joints=rig.parts.filter(p=>p.range);
    assert.deepEqual(Object.keys(SPECIES_MOTION[name as keyof typeof SPECIES_MOTION].joints).sort(),joints.map(p=>p.id).sort());
    for(const [x,y] of [[0,0],[1,0],[0,1],[1,1],[.5,.5]])for(const hover of [false,true]){
        for(let i=0;i<=64;i++){
            const elapsed=duration*i/64;
            const pose=Object.fromEntries(joints.map(p=>{
                const m=motionTarget(name,p.id,p.range!,hover,x,y,elapsed);
                assert.ok(Number.isFinite(m.target)&&m.target>=p.range![0]&&m.target<=p.range![1]);
                return [p.id,m.target];
            }));
            assert.ok(!hasPaperCrossing(rig,poseRig(rig,pose)),name+" authored gesture crossing at "+elapsed);
            motionSamples++;
        }
    }
    for(const p of joints)assert.equal(motionTarget(name,p.id,p.range!,false,.5,.5,duration).target,0);
}
console.log("Species-specific motion profiles: "+motionSamples+" sampled hover/ambient poses PASS");

import { SPRITE_FOLDS, spriteFoldGeometry } from "../../src/themes/origami/ultra/spriteFold";
assert.deepEqual(Object.keys(SPRITE_FOLDS),[...ORIGAMI_ANIMALS]);
for(const name of ORIGAMI_ANIMALS){
    for(const [w,h] of [[40,70],[250,55],[400,200]]){
        const g=spriteFoldGeometry(name,w,h)!;
        assert.ok(g.region.startsWith("polygon(")&&g.remainder.startsWith("polygon(evenodd,"));
        assert.ok(Math.abs(Math.hypot(...g.axis)-1)<1e-9);
        assert.ok(!g.origin.includes("NaN"));
    }
    assert.equal(spriteFoldGeometry(name,0,0),undefined);
}
console.log("Origami original texture fold coordinates and contain projection PASS");

import { SPRITE_ACTIONS, actionGeometry, actionPose, panelMotion, revealPose, REVEAL_DURATION } from "../../src/themes/origami/ultra/spriteActions";
assert.deepEqual(Object.keys(SPRITE_ACTIONS),[...ORIGAMI_ANIMALS]);
for(const name of ORIGAMI_ANIMALS){
    const d=SPRITE_ACTIONS[name];
    assert.ok(d.panels.length>=2&&d.panels.length<=3);
    const g=actionGeometry(name,200,80)!;
    assert.equal(g.panels.length,d.panels.length);
    assert.ok(g.panels.every(p=>Math.abs(Math.hypot(...p.axis)-1)<1e-9));
    for(let i=0;i<=128;i++){
        const pose=actionPose(name,d.duration*i/128,false,.5,.5);
        assert.equal(pose.length,3+d.panels.length);
        assert.ok(pose.every(Number.isFinite));
        assert.ok(pose.slice(3).every((v,j)=>Math.abs(v)<=d.panels[j].range));
    }
    assert.ok(actionPose(name,d.duration,false,.5,.5).every(n=>n===0));
    assert.ok(d.panels.every((_,j)=>d.beats.some((_,i)=>Math.abs(actionPose(name,d.beats[i][0]*d.duration,false,.5,.5)[3+j])>10)));
}
assert.equal(revealPose(0).animal,0);
assert.equal(revealPose(REVEAL_DURATION).animal,1);
assert.equal(revealPose(REVEAL_DURATION).paper,0);
console.log("Ten multi-panel authored action timelines and bounded one-shot reveal PASS");

function insidePanel(x:number,y:number,polygon:readonly (readonly [number,number])[]):boolean{
    let inside=false;
    for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
        const a=polygon[i],b=polygon[j];
        if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
    }
    return inside;
}
for(const name of ORIGAMI_ANIMALS){
    const d=SPRITE_ACTIONS[name];
    for(let y=.37;y<d.size[1];y+=1)for(let x=.37;x<d.size[0];x+=1){
        assert.ok(d.panels.filter(p=>insidePanel(x,y,p.polygon)).length<=1,name+" overlapping original artwork panels");
    }
    assert.ok(revealPose(.7,name).step>=4);
}
console.log("All original-art panel masks are disjoint on sampled material coordinates PASS");

import { revealBeats, revealFaces, REVEAL_PANEL_COUNT } from "../../src/themes/origami/ultra/revealMesh";
let revealSamples=0;
for(const name of ORIGAMI_ANIMALS){
    const beats=revealBeats(name);
    assert.equal(beats.length,27);
    assert.equal(new Set(beats.map(b=>b.hinge)).size,15);
    const states=Array<number>(15).fill(0);
    for(const beat of beats){assert.notEqual(states[beat.hinge],beat.angle);states[beat.hinge]=beat.angle;}
    const steps=new Set<number>();
    for(let i=0;i<=240;i++){
        const pose=revealPose(REVEAL_DURATION*i/240,name),faces=revealFaces(pose);
        steps.add(pose.step);assert.equal(faces.length,REVEAL_PANEL_COUNT);
        for(const f of faces){
            assert.ok(!f.points.includes("NaN")&&Number.isFinite(f.depth)&&Number.isFinite(f.shade));
            for(let j=0;j<4;j++){
                const a=f.vertices[j],b=f.vertices[(j+1)%4];
                assert.ok(Math.abs(Math.hypot(...a.map((n,k)=>n-b[k]))-.25)<1e-8,"rigid paper panel stretched");
            }
        }
        revealSamples++;
    }
    assert.equal(steps.size,28,"all 27 distinct fold operations must be sampled");
}
console.log("Origami rapid reveal: 27 operations, 15 crease axes, "+revealSamples+" rigid geometry samples PASS");

assert.ok(SPRITE_ACTIONS.elephant.panels[0].backing,"elephant compound head/ear must retain an inner skull layer");
assert.ok(actionGeometry("elephant",354,252)?.panels[0].backing?.startsWith("polygon("));

import { craneBakeInfo, sampleCrane, CRANE_FOLD_TIME } from "../../src/themes/origami/ultra/bakedCrane";
const baked=craneBakeInfo();
assert.equal(baked.operations,40);
assert.equal(baked.frames,2834);
assert.equal(baked.sourceSha256,"a929fd12bac4d89bd050f643d66408cb8421d94842cf13dbc1e4bdde215c9995");
assert.ok(baked.maxRelativeEdgeError<.0015);
const actualOperations=new Set<number>();
for(let i=0;i<=400;i++){
    const frame=sampleCrane(CRANE_FOLD_TIME*i/400);actualOperations.add(frame.operation);
    assert.ok(frame.positions.every(Number.isFinite));
    let area=0;
    for(const [a,b,c] of frame.faces){
        const u=[0,1,2].map(k=>frame.positions[3*b+k]-frame.positions[3*a+k]);
        const v=[0,1,2].map(k=>frame.positions[3*c+k]-frame.positions[3*a+k]);
        area+=Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])/2;
    }
    assert.ok(Math.abs(area/22500-1)<.005,"baked crane material area changed");
}
assert.equal(actualOperations.size,40);
console.log("Resolved FoldLab crane: 40 operations, 2834 baked poses and sampled material area PASS");

const ear=SPRITE_ACTIONS.elephant.panels[0],trunk=SPRITE_ACTIONS.elephant.panels[1];
assert.ok(insidePanel(169,66,ear.polygon)&&!insidePanel(85,80,ear.polygon),"ear must contain the actual ear, not the eye/cheek");
assert.ok(!insidePanel(155,200,ear.polygon)&&insidePanel(26,166,trunk.polygon),"leg must stay fixed; trunk must be its own fold");
assert.ok(panelMotion(ear,ear.range).roll < -45,"ear fans toward the viewer");
assert.equal(panelMotion(ear,ear.range).swing,0,"both points of the head-side crease must remain fixed");
assert.deepEqual(ear.backing,ear.polygon,"the complete resting ear footprint needs skull stock");
const [near,far]=SPRITE_ACTIONS.owl.panels;
assert.ok(insidePanel(174,133,near.polygon)&&insidePanel(185,218,near.polygon),"near wing must include its feather layers");
assert.ok(!insidePanel(76,50,near.polygon)&&!insidePanel(83,180,near.polygon)&&!insidePanel(86,257,near.polygon),"owl head, chest and feet must stay fixed");
assert.ok(insidePanel(18,132,far.polygon)&&!insidePanel(44,200,far.polygon),"far wing must not include belly");
assert.ok(near.backing&&far.backing,"wing spread must expose a paper underlayer, not the landscape");
assert.ok(near.root&&far.root,"both shoulders need stationary overlapping root stock");
assert.ok(actionGeometry("owl",218,284)?.panels.every(p=>p.root?.startsWith("polygon(")),"root stock must follow contain projection");
assert.ok(panelMotion(near,near.range).swing < -60&&panelMotion(far,far.range).swing > 50,"wing tips must sweep upward on opposed sides");
assert.equal(panelMotion(near,-30).swing,0,"near wing must not swing through torso");
assert.equal(panelMotion(far,-30).swing,0,"far wing must not swing through torso");
for(const p of [ear,trunk,near,far])assert.deepEqual(panelMotion(p,0),{roll:0,swing:0});
for(const name of ["elephant","owl"] as const)assert.ok(actionPose(name,SPRITE_ACTIONS[name].duration,true,.9,.1).every(n=>n===0),"hovered gestures must settle to the exact resting pose");
console.log("Origami elephant ear and owl shoulder articulation landmarks PASS");
