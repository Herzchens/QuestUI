// Optical response from the static lens geometry and stateful surface.
export const LIQUID_LENS_SHADER = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 u_resolution;
uniform vec2 u_cssSize;
uniform vec2 u_pointer;
uniform float u_time;
uniform sampler2D u_lens;
uniform sampler2D u_bevel;
uniform sampler2D u_optics;
uniform sampler2D u_radiance;
uniform vec2 u_grid;
uniform bool u_motion;
uniform float u_waveFade;
out vec4 result;
vec4 geometry(vec2 uv){return texture(u_lens,uv);}
vec4 opticalState(vec2 uv,float id){
    vec2 p=uv*u_grid-.5;ivec2 q=ivec2(floor(p));vec2 f=fract(p);
    vec4 value=vec4(0.);
    for(int i=0;i<4;i++){
        ivec2 cell=clamp(q+ivec2(i%2,i/2),ivec2(0),ivec2(u_grid)-1);
        vec2 at=(vec2(cell)+.5)/u_grid;vec4 g=geometry(at);
        float weight=(i%2==0?1.-f.x:f.x)*(i/2==0?1.-f.y:f.y);
        if(abs(g.g-id)<.001&&g.b>.99)value+=texelFetch(u_optics,cell,0)*weight;
    }
    // Missing samples are zero, not renormalized: motion gently fades
    // into the solid wall rather than jumping at a nearest-mask texel.
    return value*u_waveFade;
}
void main(){
    vec2 uv=gl_FragCoord.xy/u_resolution,px=1./max(u_cssSize,vec2(1.));
    vec4 g=geometry(uv),bevel=texture(u_bevel,uv);
    vec2 grad=(bevel.rg*255.-128.)/127.;
    float edge=smoothstep(.045,.44,length(grad))*bevel.b;
    vec4 optics=opticalState(uv,g.g);
    vec2 dynamic=optics.xy;
    // Soft limit high local slopes around obstacles. Preserve motion without
    // drawing a bright irregular outline around each solid control.
    dynamic/=1.+length(dynamic)*2.8;
    float center=optics.z,speed=optics.w;
    // Glass is a mostly flat optical body. Capillary motion modulates a
    // narrow reflection, rather than painting a wave across its entire core.
    vec2 p=uv*u_cssSize;
    vec2 micro=vec2(0.);
    if(u_motion){
        for(int i=0;i<5;i++){
            float band=float(i),k=.09*pow(1.65,band),omega=1.25*pow(k/.09,1.5);
            vec2 dir=vec2(cos(band*2.39996),sin(band*2.39996));
            float amp=.0032*pow(.62,band)*min(1.,abs(center)*2.+speed)*(.25+.75*edge);
            micro+=dir*cos(dot(p,dir)*k+omega*u_time+band*1.7)*amp;
        }
    }
    vec3 n=normalize(vec3(-grad*3.8-dynamic*(4.5+edge*3.0)-micro,1.));
    vec3 view=normalize(vec3((u_pointer-.5)*.18,1.));
    vec3 key=normalize(vec3(-.52,.67,.46)),fill=normalize(vec3(.72,-.55,.32));
    float spec=pow(max(dot(reflect(-key,n),view),0.),12.);
    float lower=pow(max(dot(reflect(-fill,n),view),0.),6.);
    float fresnel=.045+.955*pow(1.-max(0.,dot(n,view)),5.);
    float activity=smoothstep(.004,.13,length(dynamic)*1.6+abs(center)*.55+speed*.38);
    float coverage=max(edge,activity*(.13+.30*edge)+length(micro)*.35);
    vec3 light=(vec3(.78,.92,1.)*spec*.62+vec3(.49,.74,1.)*lower*.30+vec3(.72,.56,1.)*fresnel*.31)*coverage;
    // Each color samples a distinct refracted ray through the moving normal.
    // This is owned light-field refraction, not a capture of Discord pixels.
    vec3 rayR=refract(-view,n,1./1.485),rayG=refract(-view,n,1./1.50),rayB=refract(-view,n,1./1.525);
    vec2 thickness=px*(6.+17.*edge+activity*8.);
    vec2 rayUV=uv-rayG.xy*thickness/max(.2,abs(rayG.z));
    // Screen-space area compression of the refracted lookup. This is a
    // bounded caustic approximation, not a forward photon-tracing solver.
    vec2 jx=dFdx(rayUV)*u_resolution.x,jy=dFdy(rayUV)*u_resolution.y;
    float determinant=abs(jx.x*jy.y-jx.y*jy.x);
    float focus=smoothstep(0.,.65,max(0.,1.-determinant));
    float defocus=smoothstep(1.08,2.4,determinant);
    // A solid is a hydrodynamic boundary, not a hole in the optical pane.
    // Static reflection is continuous across protected text and controls.
    if(g.b<.01){result=vec4(0.);return;}
    vec3 dispersed=vec3(texture(u_radiance,uv-rayR.xy*thickness/max(.2,abs(rayR.z))).r,
        texture(u_radiance,rayUV).g,
        texture(u_radiance,uv-rayB.xy*thickness/max(.2,abs(rayB.z))).b);
    vec2 reflectedOffset=reflect(-view,n).xy*px*(22.+activity*8.);
    vec3 reflected=texture(u_radiance,uv+reflectedOffset).rgb;
    vec3 radiance=dispersed*(.006+edge*.09+activity*.022+focus*activity*activity*.018)+reflected*(fresnel*(.05+.07*edge)+edge*.045);
    // A broad moving light ribbon makes normal changes readable even on a
    // nearly uniform artwork. Troughs defocus and darken, crests reflect.
    float ribbon=pow(max(dot(reflect(-normalize(vec3(-.36,.45,.82)),n),view),0.),14.);
    vec3 localLight=texture(u_radiance,uv).rgb;
    vec3 hue=normalize(vec3(.45,.54,.70)+localLight);
    light+=hue*ribbon*activity*.085;
    light+=radiance*exp(-vec3(.12,.08,.045)*(1.+edge));
    float peak=max(light.r,max(light.g,light.b));
    // Map linear HDR to a display-referred sRGB overlay. Keep the text-bearing
    // core transparent, even if several bright emitters overlap underneath.
    float mapped=.28*(1.-exp(-peak*.78/.28));
    light*=mapped/max(peak,.001);
    light=mix(light*12.92,1.055*pow(max(light,vec3(0.)),vec3(1./2.4))-.055,step(vec3(.0031308),light));
    float alpha=max(light.r,max(light.g,light.b));
    // Reserve headroom for actual movement. A fixed saturated alpha cap
    // made the previous ripple invisible even with nonzero solver state.
    float ceiling=mix(.018+.060*activity,.23+.035*activity,edge);
    light*=min(1.,ceiling/max(alpha,.001));
    alpha=max(light.r,max(light.g,light.b));
    float mask=bevel.b;
    float shade=activity*.009*defocus*ribbon;
    result=vec4(light*mask,min(.30,alpha+edge*(1.-spec)*.007+shade)*mask);
}
`;
