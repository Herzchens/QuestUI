/** PBR-inspired dielectric clear coat over opaque pigmented lacquer.
 * The RGB geometry field encodes height, perceptual roughness and coverage.
 * Only the reflected lobe is composited over the existing authored surface;
 * no refraction, DOM readback or replacement of native artwork is involved.
 */
export const SAKURA_LACQUER_SHADER = `
precision highp float;
uniform vec2 u_resolution;
uniform vec2 u_cssSize;
uniform vec2 u_fieldSize;
uniform vec2 u_pointer;
uniform sampler2D u_surface;
 uniform float u_time;
const float PI = 3.14159265359;
float saturate(float x) { return clamp(x, 0.0, 1.0); }
float fresnel(float cosine) {
    float x = 1.0 - saturate(cosine);
    return 0.04 + 0.96 * x*x*x*x*x;
}
float ggx(float NoH, float roughness) {
    float a = roughness * roughness;
    float a2 = a*a;
    float d = NoH*NoH*(a2-1.0)+1.0;
    return a2 / max(PI*d*d, 0.0001);
}
float coat(vec3 N, vec3 V, vec3 L, float roughness) {
    vec3 H = normalize(V+L);
    float NoL = saturate(dot(N,L));
    float NoH = saturate(dot(N,H));
    float LoH = max(0.1, dot(L,H));
    return ggx(NoH,roughness)*fresnel(LoH)*NoL/(4.0*LoH*LoH);
}
void main() {
    vec2 uv = gl_FragCoord.xy/u_resolution;
    vec3 m = texture2D(u_surface,uv).rgb;
    if (m.b < 0.002) { gl_FragColor=vec4(0.0); return; }
    vec2 stepUV = 1.0/u_fieldSize;
    float hx = texture2D(u_surface,uv+vec2(stepUV.x,0.0)).r - texture2D(u_surface,uv-vec2(stepUV.x,0.0)).r;
    float hy = texture2D(u_surface,uv+vec2(0.0,stepUV.y)).r - texture2D(u_surface,uv-vec2(0.0,stepUV.y)).r;
    vec2 physical = uv*u_cssSize;
    // Continuous, subpixel-scale polishing waviness; not random frame noise.
    vec2 polish = vec2(sin(physical.y*.081+sin(physical.x*.025)),cos(physical.x*.067+sin(physical.y*.031)))*.018;
    vec2 slope = -vec2(hx,hy)*u_fieldSize/u_cssSize*3.2+polish;
    vec3 N = normalize(vec3(slope,1.0));
    vec3 V = vec3(0.0,0.0,1.0);
    float roughness = clamp(m.g,.24,.72);
    // Two optical depths: dark pigmented substrate, narrow polished top coat.
    float bevel = smoothstep(.18,.90,m.b);
    vec2 centered = (uv-vec2(.78+.018*sin(u_time*.32),.64+.012*cos(u_time*.26)))*vec2(u_cssSize.x/max(u_cssSize.y,1.0),1.0);
    vec3 key = normalize(vec3(-centered*.75, .62));
    vec3 fill = normalize(vec3(.47,-.32,.72));
    vec3 moving = normalize(vec3((u_pointer-uv)*vec2(1.5,1.0),.82));
    float keyCoat = coat(N,V,key,roughness);
    float fillCoat = coat(N,V,fill,min(.76,roughness+.12));
    float movingCoat = coat(N,V,moving,min(.76,roughness+.13));
    vec3 R = reflect(-V,N);
    // Broad environment lobe from the stationary warm sky; lower rose bounce.
    float sky = smoothstep(-.24,.44,R.y)*(.48+.52*uv.y);
    // Soft branch-shaped occlusion in the same sunset-driven scene. A
    // projected canopy is an approximation, not a shadow map of the DOM.
    vec2 canopy=(uv-vec2(.84,.78))*vec2(u_cssSize.x/max(u_cssSize.y,1.0),1.0);
    canopy.x+=.012*sin(u_time*.64+canopy.y*7.0);
    float trunk=abs(canopy.y-.55*canopy.x-.025*sin(canopy.x*12.0));
    float twig=abs(canopy.y+canopy.x*.92-.13-.02*sin(canopy.x*18.0));
    float shadow=max(1.0-smoothstep(.014,.072,trunk),.65*(1.0-smoothstep(.008,.042,twig)));
    shadow*=1.0-smoothstep(.14,.65,length(canopy));
    sky*=1.0-.38*shadow;
    float rim = fresnel(dot(N,V));
    // Reflect a long, stationary softbox in the lacquer. Its narrow bright
    // edge and wider shoulder read as polished opaque material even at t=0.
    float reflectedBand=R.y+.16*R.x-.28;
    float narrowBand=reflectedBand/.075,wideBand=reflectedBand/.25;
    float strip=exp(-narrowBand*narrowBand);
    float shoulderLight=exp(-wideBand*wideBand);
    vec3 radiance = vec3(1.0,.91,.85)*(keyCoat*2.6+sky*rim*.75+bevel*(strip*.95+shoulderLight*.13))
                  + vec3(.72,.26,.38)*(fillCoat*1.25+rim*.45)
                  + vec3(1.0,.91,.80)*movingCoat*3.4;
    // Tone map before compositing a bounded, premultiplied highlight.
    vec3 mapped = radiance/(1.0+radiance);
    float intensity = max(mapped.r,max(mapped.g,mapped.b));
    float coverage = m.b;
    float alpha = min(.48, coverage*(.025+intensity*1.08));
    vec3 color = pow(clamp(mapped/max(intensity,.001),0.0,1.0),vec3(1.0/2.2));
    // A restrained, neutral reflection belongs to the polished bevel.
    // The static pigmented substrate and decorative inlay are below native
    // content in CSS; never paint a translucent rectangular face over it.
    gl_FragColor = vec4(color*alpha,alpha);
}`;
