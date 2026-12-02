import type { PreparedShader } from "../../../graphics/shaderLayer";
import { allocateTarget, floatTarget, fluidProgram, QUAD_VERTEX } from "./projection";
export const NORMAL_FIELD=`#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_geometry;
uniform sampler2D u_state;
uniform vec2 u_grid;
uniform vec2 u_css;
out vec4 result;
float idAt(ivec2 p){
    if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,ivec2(u_grid))))return 0.;
    vec4 g=texture(u_geometry,(vec2(p)+.5)/u_grid);
    return g.b>.99?floor(g.g*255.+.5):0.;
}
float heightAt(ivec2 p,float id,float fallback){return idAt(p)==id?texelFetch(u_state,p,0).z:fallback;}
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);float id=idAt(p);
    if(id<.5){result=vec4(0.);return;}
    vec4 c=texelFetch(u_state,p,0);
    vec2 slope=vec2(heightAt(p+ivec2(1,0),id,c.z)-heightAt(p-ivec2(1,0),id,c.z),
        heightAt(p+ivec2(0,1),id,c.z)-heightAt(p-ivec2(0,1),id,c.z))*min(vec2(2.),2.*u_grid/u_css);
    result=vec4(slope+c.xy*.035,c.z,length(c.xy));
}
`;
export function createOpticalField(gl:WebGL2RenderingContext,cover:WebGLProgram,defer:(fn:()=>void)=>void,prepared?:PreparedShader){
    const program=fluidProgram(gl,NORMAL_FIELD,defer,QUAD_VERTEX,prepared),target=floatTarget(gl,defer);
    const geometry=gl.getUniformLocation(program,"u_geometry"),state=gl.getUniformLocation(program,"u_state"),grid=gl.getUniformLocation(program,"u_grid"),css=gl.getUniformLocation(program,"u_css");
    let w=0,h=0;
    function paint(size:readonly[number,number],cssW:number,cssH:number,outputW:number,outputH:number,dirty:boolean){
        gl.activeTexture(gl.TEXTURE4);
        const resized=w!==size[0]||h!==size[1];
        if(resized){w=size[0];h=size[1];allocateTarget(gl,target,w,h,gl.RGBA16F,gl.RGBA);}
        if(dirty||resized){
            gl.bindFramebuffer(gl.FRAMEBUFFER,target.framebuffer);gl.viewport(0,0,w,h);gl.useProgram(program);
            gl.uniform1i(geometry,0);gl.uniform1i(state,1);gl.uniform2f(grid,w,h);gl.uniform2f(css,cssW,cssH);gl.drawArrays(gl.TRIANGLES,0,6);
            gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,outputW,outputH);gl.useProgram(cover);
        }
        gl.bindTexture(gl.TEXTURE_2D,target.texture);gl.activeTexture(gl.TEXTURE0);
    }
    return {paint};
}
