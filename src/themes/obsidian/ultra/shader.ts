// Authored reflected light and direct emission over the static stone image.
export const MAX_OBSIDIAN_PATCHES = 16;
export const OBSIDIAN_PROTECT_COUNT = 5;
export const MAX_OBSIDIAN_LIGHTS = 12;
export const OBSIDIAN_SHADER = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform vec2 u_resolution;
uniform vec2 u_cssSize;
uniform int u_count;
uniform vec4 u_bounds[16];
uniform vec4 u_clip[16];
uniform vec4 u_tint[16];
uniform vec4 u_meta[16];
uniform float u_strength[16];
uniform float u_phase[16];
uniform int u_motion;
uniform vec4 u_protect[80];
uniform int u_lightCount;
uniform vec4 u_lightBounds[12];
uniform vec4 u_lightColor[12];
uniform vec4 u_opening; // card-local centre, normalized time, packed card index
uniform sampler2DArray u_emission;
uniform sampler2DArray u_fissure;
uniform float u_time;
out vec4 outColor;
vec3 linearColor(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
vec3 displayColor(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-.055,step(vec3(.0031308),c));}
float inside(vec2 p,vec4 r){return min(min(p.x-r.x,p.y-r.y),min(r.z-p.x,r.w-p.y));}
float rectDistance(vec2 p,vec4 r){return max(max(r.x-p.x,p.x-r.z),max(r.y-p.y,p.y-r.w));}
float rockEdge(vec2 p,vec2 s){
    return min(min(min(p.x,p.y),min(s.x-p.x,s.y-p.y)),
        min(min((p.x+p.y-17.25)*.7071,(s.x-p.x+p.y-10.25)*.7071),
            min((s.x-p.x+s.y-p.y-20.25)*.7071,(p.x+s.y-p.y-7.25)*.7071)));
}
float graphDistance(vec4 f){return (round(f.g*255.0)*256.0+round(f.b*255.0))/65535.0;}
float pulseAt(vec4 fissure,float age){
    if(age<0.0||age>=1.6||fissure.a<.5)return 0.0;
    float travel=graphDistance(fissure);
    float delta=(travel-age/1.1)/.085;
    return exp(-delta*delta-1.35*age)*(1.0-max(0.0,(age-1.1)/.5));
}
float livingWave(vec4 fissure,float phase,float period){
    if(fissure.a<.5)return 0.0;
    float wave=u_time/period+phase-graphDistance(fissure)*.78;
    float crest=pow(max(0.0,.5+.5*cos(6.2831853*wave)),9.0);
    float tail=pow(max(0.0,.5+.5*cos(6.2831853*(wave-.11))),3.0);
    return .78*crest+.22*tail;
}
void main(){
    vec2 p=vec2(gl_FragCoord.x/u_resolution.x,1.0-gl_FragCoord.y/u_resolution.y)*u_cssSize;
    outColor=vec4(0.0);
    int id=-1;
    for(int i=0;i<16;i++){
        if(i>=u_count)break;
        if(inside(p,u_bounds[i])>=0.0&&inside(p,u_clip[i])>=0.0){id=i;break;}
    }
    if(id<0)return;
    vec4 rect=u_bounds[id],meta=u_meta[id];
    vec2 size=max(rect.zw-rect.xy,vec2(1.0)),local=p-rect.xy;
    float edge=meta.w>.5?min(inside(p,rect),180.0-local.y):rockEdge(local,size);
    float coverage=smoothstep(.4,2.5,edge)*smoothstep(0.0,2.0,inside(p,u_clip[id]));
    if(meta.w>.5)coverage*=1.0-smoothstep(.75,1.0,local.y/size.y);
    for(int j=0;j<5;j++){
        vec4 r=u_protect[id*5+j];
        if(r.z>r.x&&r.w>r.y)coverage*=smoothstep(2.0,8.0,rectDistance(p,r));
    }
    if(coverage<=.001)return;
    if(float(id)==u_opening.w){
        // Withdraw along both sides of the fracture, then reconnect from the outside in.
        float t=u_opening.z;
        float opening=smoothstep(0.0,.36,t)*(1.0-smoothstep(.77,1.0,t));
        float d=length((local-u_opening.xy)*vec2(1.0,1.42));
        float radius=155.0*opening;
        coverage*=smoothstep(radius-65.0,radius,d);
        if(coverage<=.001)return;
    }
    float layer=meta.x;
    vec2 uv=local/size;
    vec4 field=texture(u_emission,vec3(uv,layer));
    // Skip intact black stone before graph sampling or local-light work.
    if(max(field.r,max(field.g,field.b))<=.00001)return;
    vec4 fissure=texture(u_fissure,vec3(uv,layer));
    vec3 tint=linearColor(u_tint[id].rgb);
    // The CSS core is still the static fallback. Boost its centre without
    // whitening the entire branch or creating any new crack geometry.
    float core=field.a;
    float energy=min(1.18,meta.z);
    float pulse=pulseAt(fissure,meta.y)*u_strength[id];
    bool moving=u_motion!=0&&energy>.25;
    float phase=u_phase[id],period=4.8+1.4*phase;
    float flow=moving?livingWave(fissure,phase,period):0.0;
    // Disconnected emissive pixels can breathe in place, but can never
    // receive a propagating wave that jumps across intact stone.
    float heartbeat=moving?pow(max(0.0,.5+.5*cos(6.2831853*(u_time/(period*1.27)+phase))),6.0):0.0;
    float reflectedFlow=flow,reflectedPulse=pulse;
    if(field.g>.003&&fissure.a<.5&&(moving||u_strength[id]>0.0)){
        vec2 px=1.5/vec2(textureSize(u_fissure,0).xy);
        vec4 f=texture(u_fissure,vec3(uv+vec2(px.x,0),layer));
        if(moving)reflectedFlow+=f.r*livingWave(f,phase,period);
        reflectedPulse+=f.r*pulseAt(f,meta.y)*u_strength[id];
        f=texture(u_fissure,vec3(uv-vec2(px.x,0),layer));
        if(moving)reflectedFlow+=f.r*livingWave(f,phase,period);
        reflectedPulse+=f.r*pulseAt(f,meta.y)*u_strength[id];
        f=texture(u_fissure,vec3(uv+vec2(0,px.y),layer));
        if(moving)reflectedFlow+=f.r*livingWave(f,phase,period);
        reflectedPulse+=f.r*pulseAt(f,meta.y)*u_strength[id];
        f=texture(u_fissure,vec3(uv-vec2(0,px.y),layer));
        if(moving)reflectedFlow+=f.r*livingWave(f,phase,period);
        reflectedPulse+=f.r*pulseAt(f,meta.y)*u_strength[id];
        reflectedFlow=min(1.0,reflectedFlow);
        reflectedPulse=min(1.0,reflectedPulse);
    }
    // Positive light on the original material, never a replacement surface.
    // Static Ultra retains a stronger core under Reduced Motion.
    float direct=field.r*(.105+.32*core+.98*flow+.42*heartbeat*(.25+.75*core)+1.75*pulse)*energy;
    float near=field.g*(.65+.60*reflectedFlow+.19*heartbeat*core+.85*reflectedPulse)*(1.0-.60*field.r)*energy;
    float halo=field.b*(.07+.03*heartbeat)*(1.0-field.r)*energy;
    vec3 hot=mix(tint,vec3(1.0),.35*core*core);
    // Nearby semantic lights can tint the existing fissure halo, not repaint
    // intact stone. Keep the accepted CSS control lighting independent.
    vec3 bounce=vec3(0.0);
    for(int j=0;j<12;j++){
        if(j>=u_lightCount)break;
        float d=max(0.0,rectDistance(p,u_lightBounds[j]));
        if(d>=48.0)continue;
        vec4 c=u_lightColor[j];
        bounce+=linearColor(c.rgb)*c.a*exp(-d/13.0)*(1.0-smoothstep(30.0,48.0,d))*.035;
    }
    vec3 radiance=hot*direct+tint*(near+halo)+min(bounce,vec3(.035))*max(field.r,field.g);
    // Compress intensity independently of chromaticity. The screen blend
    // receives premultiplied display RGB; zero radiation stays transparent.
    float peak=max(radiance.r,max(radiance.g,radiance.b));
    if(peak<=.00001)return;
    float alpha=(1.0-exp(-peak))*coverage*u_tint[id].a;
    vec3 chroma=displayColor(clamp(radiance/peak,0.0,1.0));
    outColor=vec4(chroma*alpha,alpha);
}
`;
