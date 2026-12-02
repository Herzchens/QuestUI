import type { PreparedShader } from "../../../graphics/shaderLayer";
import { allocateTarget, floatTarget, fluidProgram } from "./projection";

export const MAX_EMITTERS=192;
type Vec4=readonly [number,number,number,number];
export interface LightEmitter {
    /** CSS pixels, bottom-up. Sigma is the source's Gaussian spread. */
    readonly bounds:Vec4;
    readonly clip:Vec4;
    /** Linear RGB with intensity already applied; not display RGB. */
    readonly energy:readonly [number,number,number];
}

export function srgbLinear(value:number){
    const v=Math.max(0,Math.min(1,Number.isFinite(value)?value:0));
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
}

export function packEmitters(sources:readonly LightEmitter[],output:Float32Array){
    const limit=Math.min(MAX_EMITTERS,Math.floor(output.length/12));
    let count=0;
    for(const source of sources){
        if(count===limit)break;
        if(![...source.bounds,...source.clip,...source.energy].every(Number.isFinite))continue;
        const [x,y,sx,sy]=source.bounds,[l,b,r,t]=source.clip;
        if(sx<=0||sy<=0||l>=r||b>=t||source.bounds.some(v=>Math.abs(v)>32768)||source.clip.some(v=>Math.abs(v)>32768))continue;
        const energy=source.energy.map(v=>Math.max(0,Math.min(8,v)));
        if(!energy.some(v=>v>0))continue;
        output.set([x,y,Math.max(.5,sx),Math.max(.5,sy),l,b,r,t,...energy,0],count*12);count++;
    }
    return count;
}

export const SPLAT_VERTEX=`#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec2 a_position;
uniform sampler2D u_sources;
uniform vec2 u_cssSize;
out vec2 v_position;
flat out vec4 v_bounds;
flat out vec4 v_clip;
flat out vec3 v_energy;
void main(){
    int id=gl_InstanceID;
    v_bounds=texelFetch(u_sources,ivec2(0,id),0);
    v_clip=texelFetch(u_sources,ivec2(1,id),0);
    v_energy=texelFetch(u_sources,ivec2(2,id),0).rgb;
    vec2 extent=3.5*sqrt(v_bounds.zw*v_bounds.zw+vec2(52.*52.));
    v_position=v_bounds.xy+a_position*extent;
    gl_Position=vec4(v_position/u_cssSize*2.-1.,0.,1.);
}
`;
export const SPLAT_FRAGMENT=`#version 300 es
precision highp float;
in vec2 v_position;
flat in vec4 v_bounds;
flat in vec4 v_clip;
flat in vec3 v_energy;
out vec4 result;
float lobe(vec2 delta,vec2 sigma,float radius){
    vec2 spread=sqrt(sigma*sigma+vec2(radius*radius));
    vec2 p=delta/spread;
    float area=sigma.x*sigma.y/(spread.x*spread.y);
    return exp(-.5*dot(p,p))*area;
}
void main(){
    vec2 delta=v_position-v_bounds.xy,sigma=v_bounds.zw;
    float inside=step(v_clip.x,v_position.x)*step(v_clip.y,v_position.y)*step(v_position.x,v_clip.z)*step(v_position.y,v_clip.w);
    float direct=lobe(delta,sigma,0.)*inside;
    // Diffuse lobes transport light outside the immediate source, with
    // energy-conserving Gaussian broadening. All sums remain linear HDR.
    float diffuse=.55*lobe(delta,sigma,7.)+.72*lobe(delta,sigma,22.)+.62*lobe(delta,sigma,52.);
    result=vec4(v_energy*(direct*3.2+diffuse*2.1),0.);
}
`;
export function createHdrSplatField(gl:WebGL2RenderingContext,cover:WebGLProgram,defer:(fn:()=>void)=>void,prepared?:PreparedShader){
    const program=fluidProgram(gl,SPLAT_FRAGMENT,defer,SPLAT_VERTEX,prepared);
    const target=floatTarget(gl,defer),sourceTexture=gl.createTexture();
    if(!sourceTexture)throw Error("Liquid emitter texture unavailable.");
    defer(()=>gl.deleteTexture(sourceTexture));
    gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,sourceTexture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,3,MAX_EMITTERS,0,gl.RGBA,gl.FLOAT,null);
    gl.activeTexture(gl.TEXTURE0);
    const sourceLoc=gl.getUniformLocation(program,"u_sources"),sizeLoc=gl.getUniformLocation(program,"u_cssSize");
    const packed=new Float32Array(MAX_EMITTERS*12);
    let w=0,h=0;
    function paint(sources:readonly LightEmitter[],cssW:number,cssH:number,width:number,height:number,outputW:number,outputH:number){
        const count=packEmitters(sources,packed);
        gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,sourceTexture);
        // Geometry upload uses FLIP_Y; packed numeric rows must never inherit it.
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
        if(count)gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,3,count,gl.RGBA,gl.FLOAT,packed,0);
        gl.activeTexture(gl.TEXTURE5);
        if(w!==width||h!==height){allocateTarget(gl,target,width,height,gl.RGBA16F,gl.RGBA,true);w=width;h=height;}
        gl.bindFramebuffer(gl.FRAMEBUFFER,target.framebuffer);gl.viewport(0,0,w,h);
        gl.clearBufferfv(gl.COLOR,0,new Float32Array(4));
        gl.useProgram(program);gl.uniform1i(sourceLoc,3);gl.uniform2f(sizeLoc,cssW,cssH);
        // RGBA16F supports additive blending. Do not blend into RGBA32F,
        // which may require a separate EXT_float_blend extension.
        gl.enable(gl.BLEND);gl.blendEquation(gl.FUNC_ADD);gl.blendFunc(gl.ONE,gl.ONE);
        try{if(count)gl.drawArraysInstanced(gl.TRIANGLES,0,6,count);}
        finally{
            gl.disable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ZERO);
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,outputW,outputH);gl.useProgram(cover);gl.activeTexture(gl.TEXTURE0);
        }
        return count;
    }
    function bind(){gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,target.texture);gl.activeTexture(gl.TEXTURE0);}
    return {paint,bind};
}
