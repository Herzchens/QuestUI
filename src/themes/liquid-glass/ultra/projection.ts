import type { PreparedShader } from "../../../graphics/shaderLayer";
// Finite-volume pressure projection. xy stores outgoing right/top face flux.
// Backward divergence and forward pressure gradient form a consistent
// discrete Laplacian. Closed faces have exactly zero normal flux.
export const PRESSURE_ITERATIONS = 24;
const COMMON = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D u_geometry;
uniform sampler2D u_state;
uniform sampler2D u_pressure;
uniform vec2 u_grid;
out vec4 result;
const ivec2 X=ivec2(1,0),Y=ivec2(0,1);
float idAt(ivec2 p){
    if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,ivec2(u_grid))))return 0.;
    vec4 g=texture(u_geometry,(vec2(p)+.5)/u_grid);
    return g.b>.99?floor(g.g*255.+.5):0.;
}
bool same(ivec2 p,float id){return idAt(p)==id;}
vec4 cell(ivec2 p){return texelFetch(u_state,p,0);}
`;
export const DIVERGENCE = COMMON+`
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);float id=idAt(p);
    if(id<.5){result=vec4(0.);return;}
    vec2 c=cell(p).xy;
    float div=(same(p+X,id)?c.x:0.)-(same(p-X,id)?cell(p-X).x:0.)
             +(same(p+Y,id)?c.y:0.)-(same(p-Y,id)?cell(p-Y).y:0.);
    result=vec4(0.,div,0.,1.);
}
`;
export const JACOBI = COMMON+`
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);float id=idAt(p);
    if(id<.5){result=vec4(0.);return;}
    vec2 c=texelFetch(u_pressure,p,0).xy;
    float sum=0.,count=0.;
    if(same(p-X,id)){sum+=texelFetch(u_pressure,p-X,0).r;count+=1.;}
    if(same(p+X,id)){sum+=texelFetch(u_pressure,p+X,0).r;count+=1.;}
    if(same(p-Y,id)){sum+=texelFetch(u_pressure,p-Y,0).r;count+=1.;}
    if(same(p+Y,id)){sum+=texelFetch(u_pressure,p+Y,0).r;count+=1.;}
    // Weighted Jacobi also suppresses checkerboard modes in closed regions.
    float pressure=count>0.?mix(c.r,(sum-c.g)/count,.80):0.;
    result=vec4(pressure,c.g,0.,1.);
}
`;
export const PROJECT = COMMON+`
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);float id=idAt(p);
    if(id<.5){result=vec4(0.);return;}
    vec4 c=cell(p);float pressure=texelFetch(u_pressure,p,0).r;
    c.x=same(p+X,id)?c.x-(texelFetch(u_pressure,p+X,0).r-pressure):0.;
    c.y=same(p+Y,id)?c.y-(texelFetch(u_pressure,p+Y,0).r-pressure):0.;
    result=c;
}
`;
export const QUAD_VERTEX = `#version 300 es
layout(location=0) in vec2 a_position;
void main(){gl_Position=vec4(a_position,0.,1.);}
`;
export function fluidProgram(gl:WebGL2RenderingContext, source:string, defer:(fn:()=>void)=>void,vertex=QUAD_VERTEX,prepared?:PreparedShader){
    const cached=prepared?.(source,vertex);if(cached)return cached;
    const program=gl.createProgram();if(!program)throw Error("Liquid program allocation failed.");
    defer(()=>gl.deleteProgram(program));
    for(const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,source]] as const){
        const shader=gl.createShader(type);if(!shader)throw Error("Liquid shader allocation failed.");
        defer(()=>gl.deleteShader(shader));gl.shaderSource(shader,code);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader)||"Liquid shader compilation failed.");
        gl.attachShader(program,shader);
    }
    gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||"Liquid shader link failed.");
    return program;
}
export function floatTarget(gl:WebGL2RenderingContext,defer:(fn:()=>void)=>void){
    const texture=gl.createTexture();if(!texture)throw Error("Liquid target texture unavailable.");
    defer(()=>gl.deleteTexture(texture));
    const framebuffer=gl.createFramebuffer();if(!framebuffer)throw Error("Liquid target framebuffer unavailable.");
    defer(()=>gl.deleteFramebuffer(framebuffer));
    return {texture,framebuffer};
}
export function allocateTarget(gl:WebGL2RenderingContext,target:ReturnType<typeof floatTarget>,w:number,h:number,internal:number,format:number,linear=false){
    gl.bindTexture(gl.TEXTURE_2D,target.texture);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,linear?gl.LINEAR:gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,linear?gl.LINEAR:gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,internal,w,h,0,format,gl.HALF_FLOAT,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,target.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,target.texture,0);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error("Liquid float framebuffer incomplete.");
    gl.clearBufferfv(gl.COLOR,0,new Float32Array(4));
}
export function createPressureProjection(gl:WebGL2RenderingContext,defer:(fn:()=>void)=>void,prepared?:PreparedShader){
    const targets=[floatTarget(gl,defer),floatTarget(gl,defer)];
    const passes=[DIVERGENCE,JACOBI,PROJECT].map(source=>{
        const program=fluidProgram(gl,source,defer,QUAD_VERTEX,prepared);
        return {program,geometry:gl.getUniformLocation(program,"u_geometry"),state:gl.getUniformLocation(program,"u_state"),pressure:gl.getUniformLocation(program,"u_pressure"),grid:gl.getUniformLocation(program,"u_grid")};
    });
    let width=0,height=0,uniformsDirty=true;
    function reset(w:number,h:number){
        if(w===width&&h===height)return;
        width=w;height=h;uniformsDirty=true;gl.activeTexture(gl.TEXTURE2);
        for(const target of targets)allocateTarget(gl,target,w,h,gl.RG16F,gl.RG);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.activeTexture(gl.TEXTURE0);
    }
    function project(input:WebGLTexture,output:WebGLFramebuffer){
        gl.viewport(0,0,width,height);
        gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,input);
        function select(index:number){
            const pass=passes[index];gl.useProgram(pass.program);
            // Uniforms are program-local and do not change between physics steps.
            if(uniformsDirty){gl.uniform1i(pass.geometry,0);gl.uniform1i(pass.state,1);gl.uniform1i(pass.pressure,2);gl.uniform2f(pass.grid,width,height);}
        }
        // Divergence writes p=0 and div together. No sampling from its target.
        gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,null);
        select(0);gl.bindFramebuffer(gl.FRAMEBUFFER,targets[0].framebuffer);gl.drawArrays(gl.TRIANGLES,0,6);
        let front=0;select(1);
        for(let i=0;i<PRESSURE_ITERATIONS;i++){
            gl.bindTexture(gl.TEXTURE_2D,targets[front].texture);gl.bindFramebuffer(gl.FRAMEBUFFER,targets[1-front].framebuffer);
            gl.drawArrays(gl.TRIANGLES,0,6);front=1-front;
        }
        gl.bindTexture(gl.TEXTURE_2D,targets[front].texture);select(2);gl.bindFramebuffer(gl.FRAMEBUFFER,output);gl.drawArrays(gl.TRIANGLES,0,6);
        uniformsDirty=false;
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.activeTexture(gl.TEXTURE0);
    }
    return {reset,project};
}
