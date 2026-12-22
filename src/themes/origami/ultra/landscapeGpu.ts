import type { OrigamiAnimal } from "../scene";
import { landscapeMesh, sceneCover } from "./landscapeGeometry";

const VERTEX=`#version 300 es
precision highp float;
layout(location=0) in vec3 a_position;
layout(location=1) in vec3 a_normal;
layout(location=2) in float a_layer;
uniform vec2 u_size;
uniform vec3 u_cover;
uniform vec3 u_angles;
uniform bool u_shadowPass;
out vec3 v_position;
out vec3 v_normal;
out vec2 v_material;
vec3 shadowPosition(vec3 p){
    // Orthographic projection along the fixed moonlight vector.
    return vec3((p.xy+vec2(.45,.55)/.86*p.z+vec2(16.0,16.0))/vec2(856.0,260.0),.5-p.z/100.0);
}
void main(){
    int layer=int(a_layer);
    float angle=layer==0?0.0:u_angles[layer-1],c=cos(angle),s=sin(angle);
    vec3 p=a_position,n=a_normal;
    vec2 hinge=vec2(202.0,a_layer*9.0);
    vec2 yz=p.yz-hinge;
    p.yz=hinge+mat2(c,s,-s,c)*yz;
    n.yz=mat2(c,s,-s,c)*n.yz;
    v_position=p;v_normal=n;v_material=a_position.xy;
    if(u_shadowPass){
        vec3 q=shadowPosition(p);
        gl_Position=vec4(2.0*q.x-1.0,1.0-2.0*q.y,2.0*q.z-1.0,1.0);
    }else{
        vec2 local=p.xy*u_cover.x+u_cover.yz;
        gl_Position=vec4(2.0*local.x/u_size.x-1.0,1.0-2.0*local.y/u_size.y,-p.z/50.0,1.0);
    }
}`;
const FRAGMENT=`#version 300 es
precision highp float;
in vec3 v_position;
in vec3 v_normal;
in vec2 v_material;
uniform bool u_shadowPass;
uniform sampler2D u_shadow;
uniform vec2 u_texel;
uniform vec2 u_shadowScale;
out vec4 color;
float visibility(){
    vec3 p=v_position;
    vec2 q=(p.xy+vec2(.45,.55)/.86*p.z+vec2(16.0,16.0))/vec2(856.0,260.0);
    q.y=1.0-q.y;q*=u_shadowScale;
    float depth=.5-p.z/100.0;
    float sum=0.0,weight=0.0;
    for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
        vec2 tap=clamp(q+vec2(float(x),float(y))*u_texel*1.65,u_texel*.5,u_shadowScale-u_texel*.5);
        float nearest=texture(u_shadow,tap).r;
        // Keep the contact edge sharp while filtering distant casters.
        float gap=depth-nearest;
        float kernel=1.0/(1.0+float(x*x+y*y)*(1.0-smoothstep(.003,.045,gap)));
        sum+=kernel*(1.0-smoothstep(.0014,.0036,gap));
        weight+=kernel;
    }
    return sum/weight;
}
float hash21(vec2 p){
    vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
}
void main(){
    if(u_shadowPass){color=vec4(0.0);return;}
    vec3 n=normalize(v_normal),l=normalize(vec3(-.45,-.55,.86));
    float shade=(.34+.66*max(0.0,dot(n,l))*visibility())/(.34+.66*l.z);
    // The original illustration keeps all authored pigments and small props.
    // Apply only depth-derived neutral shading, not an additional scene tint.
    float footprint=max(length(dFdx(v_material)),length(dFdy(v_material)));
    float grain=(hash21(floor(v_material*vec2(.9,2.5)))-.5)*.025*(1.0-smoothstep(.2,1.2,footprint));
    float delta=pow(max(0.0,shade+grain),1.0/2.2)-1.0;
    color=vec4(vec3(delta>0.0?1.0:0.0),clamp(abs(delta)*.70,0.0,.28));
}`;
interface Mesh { readonly buffer:WebGLBuffer; readonly vao:WebGLVertexArrayObject; readonly count:number; }

/** Shared context, independent shadow target and immutable scene geometry.
 * The 3x3 PCF map replaces per-fragment triangle searches on dense ribbons. */
export function createLandscapeGpu(gl:WebGL2RenderingContext,defer:(f:()=>void)=>void){
    function compile(type:number,source:string){
        const shader=gl.createShader(type);if(!shader)throw Error("Origami terrain shader allocation failed.");
        defer(()=>gl.deleteShader(shader));
        gl.shaderSource(shader,source);gl.compileShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader)??"Origami terrain shader compile.");
        return shader;
    }
    const program=gl.createProgram();if(!program)throw Error("Origami terrain program allocation failed.");
    defer(()=>gl.deleteProgram(program));
    gl.attachShader(program,compile(gl.VERTEX_SHADER,VERTEX));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,FRAGMENT));gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)??"Origami terrain program link.");
    const depthProgram=gl.createProgram();if(!depthProgram)throw Error("Origami terrain depth program allocation failed.");
    defer(()=>gl.deleteProgram(depthProgram));
    gl.attachShader(depthProgram,compile(gl.VERTEX_SHADER,VERTEX));gl.attachShader(depthProgram,compile(gl.FRAGMENT_SHADER,"#version 300 es\nprecision highp float;\nvoid main(){}"));gl.linkProgram(depthProgram);
    if(!gl.getProgramParameter(depthProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(depthProgram)??"Origami terrain depth link.");
    const depthAngles=gl.getUniformLocation(depthProgram,"u_angles"),depthPass=gl.getUniformLocation(depthProgram,"u_shadowPass"),depthSize=gl.getUniformLocation(depthProgram,"u_size"),depthCover=gl.getUniformLocation(depthProgram,"u_cover");
    if(!depthAngles||!depthPass)throw Error("Origami terrain depth uniforms missing.");
    const size=gl.getUniformLocation(program,"u_size"),cover=gl.getUniformLocation(program,"u_cover"),angles=gl.getUniformLocation(program,"u_angles"),pass=gl.getUniformLocation(program,"u_shadowPass"),shadow=gl.getUniformLocation(program,"u_shadow"),texel=gl.getUniformLocation(program,"u_texel"),shadowScale=gl.getUniformLocation(program,"u_shadowScale");
    if(!size||!cover||!angles||!pass||!shadow||!texel||!shadowScale)throw Error("Origami terrain uniforms missing.");
    const framebuffer=gl.createFramebuffer(),depth=gl.createTexture();
    if(framebuffer)defer(()=>gl.deleteFramebuffer(framebuffer));
    if(depth)defer(()=>gl.deleteTexture(depth));
    if(!framebuffer||!depth)throw Error("Origami terrain shadow allocation failed.");
    const max=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),8192);
    let shadowWidth=0,shadowHeight=0;
    const meshes=new Map<OrigamiAnimal,Mesh>();
    function meshFor(name:OrigamiAnimal):Mesh{
        const cached=meshes.get(name);if(cached)return cached;
        const buffer=gl.createBuffer(),vao=gl.createVertexArray();
        if(buffer)defer(()=>gl.deleteBuffer(buffer));
        if(vao)defer(()=>gl.deleteVertexArray(vao));
        if(!buffer||!vao)throw Error("Origami terrain mesh allocation failed.");
        const data=landscapeMesh(name);
        gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
        for(const [i,n,offset] of [[0,3,0],[1,3,12],[2,1,24]]){gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,n,gl.FLOAT,false,28,offset);}
        const mesh={buffer,vao,count:data.length/7};meshes.set(name,mesh);return mesh;
    }
    function draw(name:OrigamiAnimal,w:number,h:number,dpr:number,pw:number,ph:number,capacityHeight:number,hinges:readonly [number,number,number]){
        const projection=sceneCover(w,h),mesh=meshFor(name);
        const sw=Math.ceil(856*projection.scale*dpr),sh=Math.ceil(260*projection.scale*dpr);
        if(sw<1||sh<1||sw>max||sh>max||sw*sh>16_777_216)throw Error("Origami landscape native shadow allocation exceeds safety bounds.");
        gl.activeTexture(gl.TEXTURE0);
        // Never sample from the texture attached to the current draw FBO.
        gl.bindTexture(gl.TEXTURE_2D,null);
        gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
        try{
            let cw=Math.max(sw,shadowWidth),ch=Math.max(sh,shadowHeight);
            if(cw*ch>16_777_216){cw=sw;ch=sh;}
            if(cw!==shadowWidth||ch!==shadowHeight){
                gl.bindTexture(gl.TEXTURE_2D,depth);
                gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,cw,ch,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
                gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
                gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
                if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error("Origami terrain depth framebuffer incomplete.");
                gl.bindTexture(gl.TEXTURE_2D,null);shadowWidth=cw;shadowHeight=ch;
            }
            gl.useProgram(depthProgram);gl.bindVertexArray(mesh.vao);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);
            gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.depthFunc(gl.LEQUAL);gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,sw,sh);
            gl.viewport(0,0,sw,sh);gl.clearDepth(1);gl.clear(gl.DEPTH_BUFFER_BIT);
            gl.uniform2f(depthSize,w,h);gl.uniform3f(depthCover,projection.scale,projection.x,projection.y);gl.uniform3f(depthAngles,...hinges);
            gl.uniform1i(depthPass,1);
            gl.drawArrays(gl.TRIANGLES,0,mesh.count);
        }finally{gl.bindFramebuffer(gl.FRAMEBUFFER,null);}
        gl.useProgram(program);gl.bindVertexArray(mesh.vao);gl.bindTexture(gl.TEXTURE_2D,depth);
        gl.uniform2f(size,w,h);gl.uniform3f(cover,projection.scale,projection.x,projection.y);gl.uniform3f(angles,...hinges);gl.uniform1i(shadow,0);
        gl.viewport(0,capacityHeight-ph,pw,ph);gl.enable(gl.SCISSOR_TEST);gl.scissor(0,capacityHeight-ph,pw,ph);
        gl.clearColor(0,0,0,0);gl.clearDepth(1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.uniform1i(pass,0);gl.uniform2f(texel,1/shadowWidth,1/shadowHeight);gl.uniform2f(shadowScale,sw/shadowWidth,sh/shadowHeight);
        gl.drawArrays(gl.TRIANGLES,0,mesh.count);
        gl.bindTexture(gl.TEXTURE_2D,null);
    }
    return {draw};
}
