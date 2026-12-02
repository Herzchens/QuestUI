import type { OrigamiAnimal } from "../../scene";

interface JointMotion { readonly x:number; readonly y:number; readonly strength:number; readonly cycles:number; readonly phase:number; readonly response:number; }
interface SpeciesMotion { readonly duration:number; readonly joints:Readonly<Record<string,JointMotion>>; }
const j=(x:number,y:number,strength:number,cycles:number,phase:number,response:number):JointMotion=>({x,y,strength,cycles,phase,response});
/** Authored motion language for rigid paper sculptures, not animal anatomy
 * simulation. Every target remains within the collision-audited hinge limits. */
export const SPECIES_MOTION:Readonly<Record<OrigamiAnimal,SpeciesMotion>>={
    crane:{duration:1.9,joints:{wing:j(.9,-.45,.92,1.25,0,11),neck:j(.68,.52,.54,.75,.14,10),beak:j(.3,-.7,.28,1.5,.2,17),tail:j(-.62,.15,.46,1.25,.32,12)}},
    whale:{duration:2.8,joints:{tail:j(.88,.3,.91,1.5,0,8),flipper:j(-.55,.48,.62,1.5,.25,9),rearFlipper:j(.42,-.45,.48,1.5,.48,8)}},
    wolf:{duration:1.5,joints:{head:j(.8,.45,.83,1,0,15),tail:j(-.8,.25,.65,2,.2,13),frontLeg:j(.2,-.35,.27,1,.1,12)}},
    rabbit:{duration:1.35,joints:{earLeft:j(.85,-.45,.88,2,0,21),earRight:j(-.85,-.45,.92,2,.38,18),tail:j(.26,.1,.23,1,.1,15)}},
    fox:{duration:2.1,joints:{earLeft:j(.86,-.3,.52,1.4,.2,17),earRight:j(-.86,-.3,.61,1.4,.62,15),tail:j(.95,.12,.95,1.2,0,10)}},
    butterfly:{duration:1.6,joints:{leftWing:j(.22,-.9,.96,2,0,21),rightWing:j(-.22,.9,.96,2,.5,21),antenna:j(.72,.28,.37,2,.18,18)}},
    elephant:{duration:2.4,joints:{ear:j(.65,-.55,.64,1.5,.2,10),trunk:j(.92,.35,.92,1,0,9),frontLeg:j(.32,-.3,.22,1,.3,9),backLeg:j(-.32,.3,.22,1,.65,9)}},
    turtle:{duration:2.9,joints:{head:j(.65,.6,.69,.8,0,8),frontFlipper:j(-.65,.45,.74,1.2,.2,8),rearFlipper:j(.65,-.45,.65,1.2,.65,8),tail:j(.35,.3,.34,1.2,.3,8)}},
    koi:{duration:2.25,joints:{tail:j(.92,.3,.95,2,0,11),dorsal:j(-.4,.5,.43,2,.26,12),fin:j(.5,-.4,.68,2,.48,13)}},
    owl:{duration:1.8,joints:{brow:j(.9,.35,.8,.8,0,13),rightWing:j(.28,-.72,.67,1.2,.2,12),leftWing:j(-.28,.72,.67,1.2,.7,12),feet:j(.1,.25,.2,.8,.1,10)}}
};
const clamp=(x:number)=>Math.max(-1,Math.min(1,x));
export function motionDuration(name:string):number{
    return Object.prototype.hasOwnProperty.call(SPECIES_MOTION,name)?SPECIES_MOTION[name as OrigamiAnimal].duration:0;
}
export function motionTarget(name:string,id:string,range:readonly [number,number],hover:boolean,x:number,y:number,elapsed?:number):{target:number;frequency:number}{
    const species=Object.prototype.hasOwnProperty.call(SPECIES_MOTION,name)?SPECIES_MOTION[name as OrigamiAnimal]:undefined;
    const part=species?.joints[id];
    if(!part)return {target:0,frequency:14};
    let value=hover?clamp((x-.5)*2*part.x+(y-.5)*2*part.y):0;
    if(elapsed!==undefined&&species&&elapsed>=0&&elapsed<species.duration){
        const t=elapsed/species.duration,envelope=Math.sin(Math.PI*t)**2;
        value+=part.strength*envelope*Math.sin(2*Math.PI*(t*part.cycles+part.phase))*(hover?.3:1);
    }
    value=clamp(value);
    return {target:value*(value<0?-range[0]:range[1]),frequency:part.response};
}
