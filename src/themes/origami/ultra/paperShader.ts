/** Two-sided paper with stable material-space fibers and analytic local area shadows.
 * This is a physically inspired shader, not a measured paper BSDF. */
export const PAPER_VERTEX = `#version 300 es
precision highp float;
layout(location=0) in vec3 a_position;
layout(location=1) in vec3 a_normal;
layout(location=2) in vec2 a_uv;
layout(location=3) in float a_corner;
layout(location=4) in float a_face;
layout(location=5) in float a_layer;
layout(location=6) in vec3 a_crease;
layout(location=7) in float a_edge;
uniform vec2 u_size;
uniform float u_depthScale;
out vec3 v_position;
out vec3 v_normal;
out vec2 v_uv;
out vec3 v_crease;
flat out int v_edge;
flat out int v_corner;
flat out int v_face;
flat out int v_layer;
void main(){
    v_position=a_position; v_normal=a_normal; v_uv=a_uv; v_corner=int(a_corner);v_face=int(a_face);v_layer=int(a_layer);v_crease=a_crease;v_edge=int(a_edge);
    gl_Position=vec4(2.0*a_position.x/u_size.x-1.0,1.0-2.0*a_position.y/u_size.y,-a_position.z/u_depthScale,1.0);
}`;
export const PAPER_FRAGMENT = `#version 300 es
precision highp float;
in vec3 v_position;
in vec3 v_normal;
in vec2 v_uv;
in vec3 v_crease;
flat in int v_edge;
flat in int v_corner;
flat in int v_face;
flat in int v_layer;
uniform vec3 u_occluders[192];
uniform int u_count;
uniform vec3 u_light;
uniform vec3 u_pigment;
uniform vec3 u_childPigment;
uniform bool u_overlay;
uniform float u_overlayStrength;
out vec4 color;
float hit(vec3 origin,vec3 ray,vec3 a,vec3 b,vec3 c){
    // Conservative broad phase. Reject only rays that cannot intersect
    // this triangle; keep the original exact intersection for survivors.
    if(ray.z>0.0001){
        float top=max(a.z,max(b.z,c.z));
        if(top+0.001<origin.z)return 0.0;
        vec2 end=origin.xy+ray.xy*max(0.0,(top-origin.z)/ray.z);
        vec2 lo=min(a.xy,min(b.xy,c.xy)),hi=max(a.xy,max(b.xy,c.xy));
        if(any(lessThan(max(origin.xy,end)+0.001,lo))||any(greaterThan(min(origin.xy,end)-0.001,hi)))return 0.0;
    }
    vec3 e=b-a,f=c-a,p=cross(ray,f); float det=dot(e,p);
    if(abs(det)<0.00001)return 0.0;
    vec3 s=origin-a; float u=dot(s,p)/det;
    if(u<0.0||u>1.0)return 0.0;
    vec3 q=cross(s,e); float v=dot(ray,q)/det;
    return v>=0.0&&u+v<=1.0&&dot(f,q)/det>0.035?1.0:0.0;
}
float visibility(vec3 ray,vec3 n){
    for(int i=0;i<64;i++){
        if(i>=u_count)break;
        if(v_face==i)continue;
        if(hit(v_position+n*0.025,ray,u_occluders[3*i],u_occluders[3*i+1],u_occluders[3*i+2])>0.5)return 0.0;
    }
    return 1.0;
}
float hash21(vec2 p){
    vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);
}
// Value and analytic UV gradient. The texture is attached to the paper,
 // not the screen, so creases and moving panels retain the same fibers.
vec3 noiseGradient(vec2 p){
    vec2 i=floor(p),f=fract(p),t=f*f*(3.0-2.0*f),dt=6.0*f*(1.0-f);
    float a=hash21(i),b=hash21(i+vec2(1.0,0.0)),c=hash21(i+vec2(0.0,1.0)),d=hash21(i+1.0);
    return vec3(mix(mix(a,b,t.x),mix(c,d,t.x),t.y),
        mix(b-a,d-c,t.y)*dt.x,mix(c-a,d-b,t.x)*dt.y);
}
vec3 fiberField(vec2 p){
    vec2 dx=dFdx(p),dy=dFdy(p);
    float footprint=max(length(dx),length(dy));
    mat2 rotation=mat2(0.91,-0.41,0.41,0.91);
    vec2 q=rotation*p;
    vec2 fineScale=vec2(2.1,9.5),coarseScale=vec2(.65,3.1),pulpScale=vec2(.18,.36);
    vec3 fine=noiseGradient(q*fineScale),coarse=noiseGradient(q*coarseScale),pulp=noiseGradient(q*pulpScale);
    float f=1.0-smoothstep(.12,.65,footprint),c=1.0-smoothstep(.24,1.2,footprint);
    float grain=(fine.x-.5)*.085*f+(coarse.x-.5)*.055*c+(pulp.x-.5)*.033;
    // A tiny height field in CSS-pixel units, independent of pigment grain.
    vec2 slope=transpose(rotation)*(fine.yz*fineScale*.006*f+coarse.yz*coarseScale*.019*c+pulp.yz*pulpScale*.035);
    // Long bast fibres cross the shorter pulp grain in sheet coordinates.
    // The same density field drives pigment and surface height.
    mat2 bias=mat2(.80,.60,-.60,.80);
    vec2 scale=vec2(.085,.74);
    vec3 strand=noiseGradient(bias*p*scale);
    float coverage=1.0-smoothstep(.85,2.1,footprint);
    float thread=smoothstep(.55,.90,strand.x);
    grain+=coverage*((thread-.22)*.050+(pulp.x-.5)*.027);
    slope+=transpose(bias)*(strand.yz*scale)*(.065*coverage);
    return vec3(grain,slope);
}
vec3 fiberNormal(vec3 n,vec2 slope){
    vec3 dx=dFdx(v_position),dy=dFdy(v_position);
    vec2 uvx=dFdx(v_uv),uvy=dFdy(v_uv);
    vec3 r1=cross(dy,n),r2=cross(n,dx);
    float det=dot(dx,r1);
    if(abs(det)<0.0000001)return n;
    vec3 gradient=(r1*dot(slope,uvx)+r2*dot(slope,uvy))/det;
    return normalize(n-gradient);
}
float roughDiffuse(vec3 n,vec3 l){
    float nl=max(0.0,dot(n,l)),nv=max(0.0,n.z);
    if(nl<=0.0||nv<=0.0)return 0.0;
    const float s=0.27415568; // 30 degree roughness for matte Ultra stock.
    float A=1.0-0.5*s/(s+0.33),B=0.45*s/(s+0.09);
    vec3 tl=l-n*nl,tv=vec3(0.0,0.0,1.0)-n*nv;
    float sl=length(tl),sv=length(tv);
    float az=sl*sv>0.000001?max(0.0,dot(tl,tv)/(sl*sv)):0.0;
    return nl*(A+B*az*max(sl,sv)*min(sl/max(nl,0.0001),sv/max(nv,0.0001)));
}
vec3 encodeDisplay(vec3 x){
    x=clamp(x,0.0,1.0);
    return mix(12.92*x,1.055*pow(x,vec3(1.0/2.4))-0.055,step(vec3(0.0031308),x));
}
void main(){
    vec3 n=normalize(v_normal); bool back=n.z<0.0;
    if(back)n=-n;
    vec3 geometricNormal=n,stock=fiberField(v_uv);
    n=fiberNormal(n,stock.yz);
    vec3 l=normalize(u_light),refN=vec3(0.0,0.0,1.0);
    float direct=0.0,reference=0.0;
    // Deterministic area-light samples, no mouse-following source or global glow.
    for(int i=0;i<5;i++){
        vec2 offset=i==0?vec2(0.0):vec2(cos(float(i)*1.5707963),sin(float(i)*1.5707963))*0.22;
        vec3 ray=normalize(l+vec3(offset,0.0));
        direct+=roughDiffuse(n,ray)*visibility(ray,geometricNormal);
        reference+=roughDiffuse(refN,ray);
    }
    direct*=0.2;reference*=0.2;
    float ao=0.0;
    for(int i=0;i<5;i++){
        vec2 offset=i==0?vec2(0.0):vec2(cos(float(i)*1.5707963),sin(float(i)*1.5707963))*0.6;
        ao+=visibility(normalize(vec3(offset,1.0)),geometricNormal);
    }
    ao*=0.2;
    float creaseDistance=min(v_crease.x,min(v_crease.y,v_crease.z));
    float width=max(0.12,0.5*fwidth(creaseDistance));
    float ridge=1.0-smoothstep(0.06,0.28+width,creaseDistance);
    float creaseWear=(1.0-smoothstep(0.0,0.85+width,creaseDistance))*0.10;
    // Round the shoulder on both sides of the fold. A signed base to
    // GLSL pow is undefined, including when the exponent is 2.0.
    float shoulder=(creaseDistance-.82)/(.42+width*.48);
    vec2 across=vec2(dFdx(creaseDistance),-dFdy(creaseDistance));
    float facing=dot(across,l.xy)/max(length(across),.001);
    float creaseCompression=exp(-shoulder*shoulder)*(.055-.095*facing);
    float contact=(1.0-ao)*.085;
    float shade=(0.38*(0.78+0.22*ao)+0.62*direct)/max(0.38+0.62*reference,0.01)+stock.x+ridge*0.085-creaseCompression-contact;
    if(u_overlay){
        // Like the approved baked wrap, neutral paint preserves scene colors.
        // Geometry drives the local highlights/shadows; no full-card tint.
        float ref=0.88;
        float actual=encodeDisplay(vec3(0.7484141*max(0.0,shade)*(back?0.93:1.0))).r;
        float delta=actual-ref;
        float alpha=delta>=0.0?delta/(1.0-ref):-delta/ref;
        color=vec4(vec3(delta>=0.0?1.0:0.0),clamp(alpha*u_overlayStrength,0.0,0.58));
    }else{
        vec3 base=v_layer==1?u_childPigment:u_pigment;
        vec3 pigment=back?mix(base,vec3(1.0,0.88,0.73),0.18):base;
        pigment=mix(pigment,vec3(0.94,0.88,0.77),creaseWear);
        if(v_edge==1)pigment=mix(base,vec3(0.94,0.88,0.77),clamp(.60+stock.x*1.8,.38,.79));
        // A bounded thin-layer approximation inspired by measured paper
        // appearance: diffuse body, broad surface sheen, retroreflection and
        // pigment-dependent forward transmission. No metallic specular peak.
        float mu=dot(geometricNormal,l),viewCos=max(0.0,geometricNormal.z);
        float opticalDepth=mix(2.0,1.25,ridge)+stock.x*2.0;
        float transmitted=exp(-opticalDepth/max(.15,abs(mu)))*max(0.0,-mu);
        vec3 absorption=pow(max(pigment,vec3(.015)),vec3(.65));
        float grazing=pow(1.0-viewCos,3.0);
        float retro=pow(max(0.0,l.z),8.0);
        float sheen=(.002+.007*grazing+.004*retro)*max(0.0,dot(n,l))*ao;
        vec3 lit=pigment*max(0.0,shade)+absorption*(.16*transmitted)+vec3(sheen);
        color=vec4(encodeDisplay(lit),1.0);
    }
}`;
