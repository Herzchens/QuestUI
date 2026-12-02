import type { PreparedShader } from "../../../graphics/shaderLayer";
// Stateful capillary-inspired surface model on one WebGL2 context.
// Units are simulation cells and fixed 1/120-second steps, not SI units.
// h and dh/dt form a damped wave; a biharmonic term penalizes curvature.
// xy is transported face flux; pressure projection approximates incompressible
// horizontal flow, coupled to a separate capillary-inspired surface.
import { createPressureProjection, fluidProgram, QUAD_VERTEX } from "./projection";
import { INPUT_CAP, packStrokes, type Stroke } from "./input";
export const STEP = 1 / 120;
// Intermediate viscous response: fade the residual over 800ms.
export function waveFade(age:number){return Math.max(0,Math.min(1,(3.2-age)/.8));}
export function fluidGrid(width: number, height: number): readonly [number, number] {
    if (![width,height].every(Number.isFinite) || width <= 0 || height <= 0) return [0,0];
    const scale = 512 / Math.max(width,height);
    return [Math.max(1, Math.round(width*scale)), Math.max(1, Math.round(height*scale))];
}
export function fluidSteps(debt: number, delta: number) {
    const total = Math.min(4*STEP, Math.max(0, Number.isFinite(debt) ? debt : 0) + Math.max(0, Math.min(.05, Number.isFinite(delta) ? delta : 0)));
    const count = Math.min(4, Math.floor((total + 1e-8)/STEP));
    return { count, debt: Math.max(0,total-count*STEP) };
}

export const FLUID_VERTEX = `#version 300 es
layout(location=0) in vec2 a_position;
void main(){ gl_Position=vec4(a_position,0.,1.); }
`;
export const FLUID_STEP = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_state;
uniform sampler2D u_geometry;
uniform vec2 u_grid;
const int STROKE_CAP=${INPUT_CAP};
uniform int u_strokeCount;
uniform vec4 u_strokes[STROKE_CAP]; // previous xy, current xy
uniform vec3 u_forces[STROKE_CAP]; // velocity xy, pressure weight
out vec4 result;
vec2 centerUV(ivec2 p){return (vec2(p)+.5)/u_grid;}
float identity(ivec2 p){
    if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,ivec2(u_grid))))return 0.;
    vec4 g=texture(u_geometry,centerUV(p));
    return g.b>.99 ? floor(g.g*255.+.5) : 0.;
}
float ownerAt(ivec2 p){
    if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,ivec2(u_grid))))return 0.;
    return floor(texture(u_geometry,centerUV(p)).g*255.+.5);
}
vec4 sampleCell(ivec2 p, float id, vec4 fallback){
    if(identity(p)!=id)return fallback;
    return texelFetch(u_state,p,0);
}
float lap(ivec2 p,float id,vec4 c){
    return sampleCell(p+ivec2(1,0),id,c).z+sampleCell(p-ivec2(1,0),id,c).z
        +sampleCell(p+ivec2(0,1),id,c).z+sampleCell(p-ivec2(0,1),id,c).z-4.*c.z;
}
float curlAt(ivec2 p,float id){
    if(identity(p)!=id)return 0.;
    vec4 q=texelFetch(u_state,p,0);
    return .5*(sampleCell(p+ivec2(1,0),id,q).y-sampleCell(p-ivec2(1,0),id,q).y
        -sampleCell(p+ivec2(0,1),id,q).x+sampleCell(p-ivec2(0,1),id,q).x);
}
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);
    float id=identity(p);
    if(id<.5){result=vec4(0.);return;}
    vec4 c=texelFetch(u_state,p,0);
    ivec2 X=ivec2(1,0),Y=ivec2(0,1);
    vec4 l=sampleCell(p-X,id,c),r=sampleCell(p+X,id,c),b=sampleCell(p-Y,id,c),t=sampleCell(p+Y,id,c);
    float L=lap(p,id,c);
    float bi=(identity(p-X)==id?lap(p-X,id,l):L)+(identity(p+X)==id?lap(p+X,id,r):L)
        +(identity(p-Y)==id?lap(p-Y,id,b):L)+(identity(p+Y)==id?lap(p+Y,id,t):L)-4.*L;
    // Semi-Lagrangian flow proxy. Manually interpolate, respecting material IDs.
    vec2 back=vec2(p)-clamp(c.xy,vec2(-.8),vec2(.8));
    ivec2 q=ivec2(floor(back));vec2 f=fract(back);
    vec2 adv=mix(mix(sampleCell(q,id,c).xy,sampleCell(q+X,id,c).xy,f.x),
                 mix(sampleCell(q+Y,id,c).xy,sampleCell(q+X+Y,id,c).xy,f.x),f.y);
    // No-slip approximation: tangential velocity loses energy at solid
    // walls; height uses a reflective Neumann boundary instead.
    float walls=float(identity(p-X)!=id)+float(identity(p+X)!=id)+float(identity(p-Y)!=id)+float(identity(p+Y)!=id);
    vec2 v=(adv+.15*(l.xy+r.xy+b.xy+t.xy-4.*c.xy)-.055*vec2(r.z-l.z,t.z-b.z))*(.95-.022*walls);
    float curl=curlAt(p,id);
    vec2 curlGradient=vec2(abs(curlAt(p+X,id))-abs(curlAt(p-X,id)),abs(curlAt(p+Y,id))-abs(curlAt(p-Y,id)));
    vec2 vortex=curlGradient/max(length(curlGradient),.001);
    v+=vec2(vortex.y,-vortex.x)*curl*.075;
    // A moving segment deposits signed pressure and momentum, not a cursor-following glow.
    vec2 point=vec2(p)+.5,momentum=vec2(0.);
    float weight=0.,pressure=0.;
    for(int i=0;i<STROKE_CAP;i++){
        if(i>=u_strokeCount)break;
        vec2 a=u_strokes[i].xy*u_grid,z=u_strokes[i].zw*u_grid,d=z-a;
        vec2 nearest=a+d*clamp(dot(point-a,d)/max(dot(d,d),.001),0.,1.);
        vec2 off=point-nearest;
        float dist2=dot(off,off);
        if(dist2>324.)continue;
        ivec2 contact=ivec2(floor(nearest));
        bool open=identity(contact)==id;
        // A stroke landing on an obstacle transfers momentum only into
        // the immediately adjacent liquid of the same owning lens.
        if(!open&&(ownerAt(contact)!=id||dist2>49.||walls<.5))continue;
        if(open&&identity(ivec2(floor((nearest+point)*.5)))!=id)continue;
        float wake=exp(-dist2/38.)*u_forces[i].z*(open?1.:.78);
        weight+=wake;momentum+=u_forces[i].xy*wake;
        pressure+=wake*(dot(off,u_forces[i].xy)*.020+.023);
    }
    // A high-polling mouse can generate many overlapping samples. Normalize
    // accumulated energy rather than amplifying the same path by event count.
    float normalization=max(1.,weight);
    v+=momentum/normalization*.19;
    float divergence=c.x-(identity(p-X)==id?l.x:0.)+c.y-(identity(p-Y)==id?b.y:0.);
    float kick=clamp(pressure/normalization,-.105,.105);
    float rate=(c.w+.105*L-.021*bi-.022*divergence-.006*c.z+kick)*(.94-.012*walls);
    // No normal transport across a distinct lens boundary.
    if(identity(p+X)!=id)v.x=0.;
    if(identity(p+Y)!=id)v.y=0.;
    rate=clamp(rate,-.35,.35);
    result=vec4(clamp(v,vec2(-.8),vec2(.8)),clamp(c.z+rate,-1.,1.),rate);
}
`;


// Keep only overlapping cells of the same live material. Clear closed faces
// before the next simulation pass so an expanding island cannot inherit flux
// from a neighboring control or an offscreen quest.
export const REMAP = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_oldGeometry;
uniform sampler2D u_geometry;
uniform sampler2D u_state;
uniform vec2 u_grid;
out vec4 result;
float idAt(sampler2D mask,ivec2 p){
    if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,ivec2(u_grid))))return 0.;
    vec4 g=texture(mask,(vec2(p)+.5)/u_grid);
    return g.b>.99?floor(g.g*255.+.5):0.;
}
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);
    float id=idAt(u_geometry,p);
    if(id<.5||idAt(u_oldGeometry,p)!=id){result=vec4(0.);return;}
    vec4 v=texelFetch(u_state,p,0);
    if(idAt(u_geometry,p+ivec2(1,0))!=id||idAt(u_oldGeometry,p+ivec2(1,0))!=id)v.x=0.;
    if(idAt(u_geometry,p+ivec2(0,1))!=id||idAt(u_oldGeometry,p+ivec2(0,1))!=id)v.y=0.;
    result=v;
}
`;

export function createFluidSurface(gl: WebGL2RenderingContext, cover: WebGLProgram, defer: (dispose: () => void) => void, prepared?: PreparedShader) {
    if (!gl.getExtension("EXT_color_buffer_float")) throw Error("Liquid Ultra requires renderable float textures.");
    const program=fluidProgram(gl,FLUID_STEP,defer,FLUID_VERTEX,prepared);
    const textures: WebGLTexture[] = [], buffers: WebGLFramebuffer[] = [];
    for(let i=0;i<2;i++){
        const tex=gl.createTexture();if(!tex)throw Error("Fluid texture allocation failed.");
        textures.push(tex);defer(()=>gl.deleteTexture(tex));
        const fbo=gl.createFramebuffer();if(!fbo)throw Error("Fluid framebuffer allocation failed.");
        buffers.push(fbo);defer(()=>gl.deleteFramebuffer(fbo));
    }
    const state=gl.getUniformLocation(program,"u_state"), geometry=gl.getUniformLocation(program,"u_geometry"), grid=gl.getUniformLocation(program,"u_grid");
    const strokeCount=gl.getUniformLocation(program,"u_strokeCount"),stroke=gl.getUniformLocation(program,"u_strokes[0]"),force=gl.getUniformLocation(program,"u_forces[0]");
    const positions=new Float32Array(INPUT_CAP*4),forces=new Float32Array(INPUT_CAP*3);
    const projection=createPressureProjection(gl,defer,prepared);
    const remapProgram=fluidProgram(gl,REMAP,defer,QUAD_VERTEX,prepared);
    const oldGeometry=gl.getUniformLocation(remapProgram,"u_oldGeometry"),newGeometry=gl.getUniformLocation(remapProgram,"u_geometry"),remapState=gl.getUniformLocation(remapProgram,"u_state"),remapGrid=gl.getUniformLocation(remapProgram,"u_grid");
    let w=0,h=0,front=0;
    function reset(width:number,height:number){
        const resized=w!==width||h!==height;w=width;h=height;front=0;
        gl.activeTexture(gl.TEXTURE1);
        for(let i=0;i<2;i++){
            gl.bindTexture(gl.TEXTURE_2D,textures[i]);
            if(resized){
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
                gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER,buffers[i]);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,textures[i],0);
            if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error("Fluid framebuffer incomplete.");
            gl.clearBufferfv(gl.COLOR,0,new Float32Array(4));
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        projection.reset(w,h);
    }
    function remap(previous:WebGLTexture){
        gl.useProgram(remapProgram);gl.viewport(0,0,w,h);
        gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,textures[front]);
        gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,previous);
        gl.uniform1i(oldGeometry,6);gl.uniform1i(newGeometry,0);gl.uniform1i(remapState,1);gl.uniform2f(remapGrid,w,h);
        gl.bindFramebuffer(gl.FRAMEBUFFER,buffers[1-front]);gl.drawArrays(gl.TRIANGLES,0,6);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.activeTexture(gl.TEXTURE0);front=1-front;
    }
    function step(batch:readonly Stroke[]){
        gl.useProgram(program);gl.viewport(0,0,w,h);
        gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,textures[front]);
        gl.bindFramebuffer(gl.FRAMEBUFFER,buffers[1-front]);
        gl.uniform1i(state,1);gl.uniform1i(geometry,0);gl.uniform2f(grid,w,h);
        const count=packStrokes(batch,positions,forces);
        gl.uniform1i(strokeCount,count);
        if(count){gl.uniform4fv(stroke,positions,0,count*4);gl.uniform3fv(force,forces,0,count*3);}
        gl.drawArrays(gl.TRIANGLES,0,6);
        projection.project(textures[1-front],buffers[front]);
    }
    function restore(width:number,height:number){
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,width,height);gl.useProgram(cover);
        gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,textures[front]);gl.activeTexture(gl.TEXTURE0);
    }
    return {reset,remap,step,restore};
}
