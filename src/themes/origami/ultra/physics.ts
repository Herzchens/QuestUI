/** Exact critically damped response for a constant target over one step. */
export interface HingeState { readonly angle: number; readonly velocity: number; }
export interface HingeLimits { readonly min: number; readonly max: number; readonly frequency: number; }
export function stepHinge(state: HingeState,target: number,dt: number,limits: HingeLimits): HingeState {
    const {min,max,frequency:w}=limits;
    if (![min,max,w].every(Number.isFinite)||min>max||w<=0) throw new RangeError("Invalid hinge limits.");
    const clamp=(x: number)=>Math.min(max,Math.max(min,x));
    const goal=clamp(Number.isFinite(target)?target:min);
    if(!Number.isFinite(state.angle)||!Number.isFinite(state.velocity)) return {angle:goal,velocity:0};
    if(!(dt>0)||!Number.isFinite(dt)) return {angle:clamp(state.angle),velocity:0};
    const y=clamp(state.angle)-goal,b=state.velocity+w*y;
    const e=Math.exp(-w*dt);
    const a=goal+(y+b*dt)*e,v=(state.velocity-w*b*dt)*e;
    if(!Number.isFinite(a)||!Number.isFinite(v)) return {angle:goal,velocity:0};
    if(a<min) return {angle:min,velocity:Math.max(0,v)};
    if(a>max) return {angle:max,velocity:Math.min(0,v)};
    return Math.abs(a-goal)<1e-5&&Math.abs(v)<1e-4?{angle:goal,velocity:0}:{angle:a,velocity:v};
}
