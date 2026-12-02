/** SAK-U03/04: bounded deterministic 2.5D petal dynamics.
 * Positions and velocities are normalized to the scene, z is a depth proxy.
 * This is an analytic wind/drag model, not CFD or a rigid-body solver.
 */
export const STEP=1/120;
export const MAX_STEPS=12;
export const MAX_PETALS=128;
export const BURST_CAP=24;
const TAU=2*Math.PI;
const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
export interface Petal {
    x:number; y:number; vx:number; vy:number; depth:number; size:number;
    roll:number; spin:number; tilt:number; phase:number; mass:number;
    life:number; burst:boolean;
}
export interface WindImpulse {x:number;y:number;vx:number;vy:number;strength:number;}
export function windAt(x:number,y:number,t:number): readonly [number,number] {
    const a=x*7.1+y*4.6+t*.64,b=x*3.2-y*8.1-t*.43;
    return [-.071+.039*Math.sin(a)+.022*Math.cos(b),.012+.016*Math.cos(a)+.009*Math.sin(b)];
}
export function petalBudget(w:number,h:number): number {
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return 0;
    return Math.round(clamp(w*h/6200,32,MAX_PETALS));
}
export function createPetalWorld(seed=0x5a4b5552) {
    let state=seed>>>0, time=0, debt=0;
    const decay=Math.exp(-STEP*5.2);
    const petals:Petal[]=[];
    const impulses=new Map<"pointer"|"click"|"scroll",WindImpulse>();
    const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
    function petal(initial:boolean,burst=false,x=0,y=0):Petal{
        const depth=random(),phase=random()*TAU,mass=.7+random()*.6;
        return {x:burst?x:initial?random():1.045+random()*.18,
            y:burst?y:initial?random():random()*.88-.12,
            vx:burst?(random()-.5)*.58:-.045-random()*.07,
            vy:burst?-.12-random()*.24:.027+random()*.055,
            depth,size:3.6+depth*8.5+random()*2,roll:random()*TAU,
            spin:(random()-.5)*1.8,tilt:random()*TAU,phase,mass,
            life:burst?1.1+random()*.9:Infinity,burst};
    }
    function resize(count:number){
        const budget=clamp(Math.floor(Number.isFinite(count)?count:0),0,MAX_PETALS);
        let ordinary=petals.reduce((n,p)=>n+Number(!p.burst),0);
        for(let i=petals.length-1;i>=0&&ordinary>budget;i--)if(!petals[i].burst){petals.splice(i,1);ordinary--;}
        while(ordinary<budget){petals.push(petal(true));ordinary++;}
    }
    function stir(value:WindImpulse,source:"pointer"|"click"|"scroll"="pointer"){
        if(![value.x,value.y,value.vx,value.vy,value.strength].every(Number.isFinite))return;
        impulses.set(source,{x:clamp(value.x,0,1),y:clamp(value.y,0,1),vx:clamp(value.vx,-1.8,1.8),vy:clamp(value.vy,-1.8,1.8),strength:clamp(value.strength,0,1)});
    }
    function burst(x:number,y:number){
        if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)return;
        let count=petals.reduce((n,p)=>n+Number(p.burst),0);
        for(let i=0;i<12&&count<BURST_CAP;i++,count++)petals.push(petal(false,true,x,y));
    }
    function step(aspect:number){
        time+=STEP;
        for(let i=petals.length-1;i>=0;i--){
            const p=petals[i], wind=windAt(p.x,p.y,time);
            // Terminal velocity rises with depth/size; flutter modulates lift.
            let fx=wind[0]*(.7+.65*p.depth),fy=wind[1]+(.055+.045*p.depth)*(1+.18*Math.sin(p.tilt));
            for(const impulse of impulses.values()){
                const dx=(p.x-impulse.x)*aspect,dy=p.y-impulse.y;
                const d2=dx*dx+dy*dy;
                const weight=Math.exp(-d2/.016)*impulse.strength;
                fx+=(impulse.vx*.36-dy*.95)*weight;
                fy+=(impulse.vy*.36+dx*.95)*weight;
                p.spin+=weight*(dx*impulse.vy-dy*impulse.vx)*STEP*20;
            }
            const drag=2.2/p.mass;
            p.vx=clamp(p.vx+(fx-p.vx)*drag*STEP,-1.4,1.4);
            p.vy=clamp(p.vy+(fy-p.vy)*drag*STEP,-1.4,1.4);
            p.spin=clamp(p.spin+((Math.sin(time*1.8+p.phase)*.82)-p.spin)*STEP*1.5,-4,4);
            p.roll=(p.roll+p.spin*STEP)%TAU;
            p.tilt=(p.tilt+STEP*(1.7+1.8*p.depth+.8*Math.sin(time+p.phase)))%TAU;
            p.x+=p.vx*STEP/aspect;p.y+=p.vy*STEP;
            if(p.burst){p.life-=STEP;if(p.life<=0||p.x<-.2||p.x>1.2||p.y<-.2||p.y>1.2)petals.splice(i,1);}
            else if(p.x<-.12||p.x>1.3||p.y>1.12||p.y<-.25)petals[i]=petal(false);
        }
        for(const [source,impulse] of impulses){
            impulse.strength*=decay;
            if(impulse.strength<.003)impulses.delete(source);
        }
    }
    function advance(delta:number,aspect:number){
        if(!Number.isFinite(delta)||delta<=0||!Number.isFinite(aspect)||aspect<=0)return 0;
        debt=Math.min(debt+Math.min(delta,.1),STEP*MAX_STEPS);
        let steps=0;
        while(debt+1e-9>=STEP&&steps<MAX_STEPS){step(clamp(aspect,.25,4));debt=Math.max(0,debt-STEP);steps++;}
        return steps;
    }
    function resetInput(){impulses.clear();debt=0;}
    function clear(){resetInput();petals.length=0;}
    return {petals:petals as readonly Petal[],resize,stir,burst,advance,resetInput,clear,time:()=>time};
}
