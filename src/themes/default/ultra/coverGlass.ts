// One continuous smoked cover, rendered over the readable DOM. The optical
// model uses a rounded cross-section, finite virtual light sources and a
// separate emissive field. It does not claim to refract real DOM pixels.
export const DEFAULT_COVER_GLASS = `
precision highp float;
uniform vec2 u_resolution;
uniform vec2 u_cssSize;
uniform float u_radius;
uniform sampler2D u_emissive;
uniform sampler2D u_depth;
uniform sampler2D u_diffusion;
uniform vec4 u_pulse;
uniform vec4 u_material;
uniform sampler2D u_hdrField;
uniform bool u_hasHdr;

float roundedBox(vec2 p, vec2 halfSize, float radius) {
    vec2 q = abs(p) - halfSize + radius;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}
float fresnel(float cosine) {
    float ratio = (u_material.x - 1.0) / (u_material.x + 1.0);
    float f0 = ratio * ratio;
    return f0 + (1.0 - f0) * pow(1.0 - clamp(cosine, 0.0, 1.0), 5.0);
}
float gaussian(float value, float width) {
    return exp(-value * value / (width * width));
}
// Studio lighting is a finite rectangular luminous panel, not a
// screen-space Gaussian stripe. Project the reflected ray onto a plane in
// front of the glass. The panel's dark divider makes the reflection readable
// as a reflected object. Units are fractions of the longest screen dimension.
float softSource(vec2 p, vec2 center, vec2 size, float feather) {
    vec2 d = abs(p - center) - size;
    float sd = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
    return 1.0 - smoothstep(-feather, feather, sd);
}
vec3 environmentRadiance(vec3 ray, vec2 surface) {
    float front = smoothstep(0.08, 0.55, ray.z);
    vec2 hit = surface + ray.xy * (0.72 / max(ray.z, 0.12));
    vec2 q = vec2(dot(hit, vec2(0.84, 0.543)), dot(hit, vec2(-0.543, 0.84)));
    // The virtual studio source is fixed in panel space, not cursor space.
    vec2 center = vec2(0.12, 0.08);
    float mainPanel = softSource(q, center, vec2(0.12, 0.44), 0.115);
    float strip = softSource(q, center + vec2(0.16, 0.015), vec2(0.012, 0.36), 0.065);
    float panelRoll = mix(0.52, 1.0, smoothstep(-0.46, 0.42, q.y));
    float topLight = pow(max(dot(ray, normalize(vec3(0.10, 0.96, 0.26))), 0.0), 8.0);
    float sideLight = pow(max(dot(ray, normalize(vec3(-0.92, -0.10, 0.37))), 0.0), 12.0);
    float fillLight = pow(max(dot(ray, normalize(vec3(0.72, -0.55, 0.35))), 0.0), 6.0);
    return vec3(0.98, 0.97, 1.0) * (front * (mainPanel * panelRoll * 3.8 + strip * 0.65) + topLight * 3.0)
        + vec3(0.72, 0.82, 1.0) * sideLight * 3.5
        + vec3(0.67, 0.46, 0.87) * fillLight * 1.8
        + vec3(0.18, 0.18, 0.22);
}
vec3 field(vec2 uv) {
    // Optional half-float precomposite retains values above 1.0; otherwise
    // preserve the equivalent independent LDR inputs in shader arithmetic.
    if (u_hasHdr) return texture2D(u_hdrField, uv).rgb;
    return texture2D(u_emissive, uv).rgb + texture2D(u_diffusion, uv).rgb * 0.80;
}
// Hue-preserving shoulder instead of abruptly clipping bright reflections.
vec3 opticalShoulder(vec3 light, float ceiling) {
    float peak = max(light.r, max(light.g, light.b));
    float knee = ceiling * 0.82;
    if (peak <= knee) return light;
    float span = ceiling - knee;
    float mapped = knee + span * (1.0 - exp(-(peak - knee) / span));
    return light * mapped / max(peak, 0.001);
}
float heightAt(vec2 uv) {
    return texture2D(u_depth, uv).r;
}
// Screen-space height proxy, with bounded taps and smooth penumbrae. Occlusion
// only affects lower receivers; no dark halo is applied over an equal surface.
float contactOcclusion(vec2 uv, vec2 px, vec2 toLight) {
    float base = heightAt(uv);
    float blocker = 0.0;
    for (int i = 1; i <= 4; i++) {
        float distancePx = float(i * i + 2);
        float rise = heightAt(uv + toLight * px * distancePx) - base;
        blocker = max(blocker, smoothstep(0.035, 0.14, rise - distancePx * 0.012) * (1.0 - float(i - 1) * 0.14));
    }
    float nearby = max(max(heightAt(uv + vec2(4.0, 0.0) * px), heightAt(uv - vec2(4.0, 0.0) * px)),
        max(heightAt(uv + vec2(0.0, 4.0) * px), heightAt(uv - vec2(0.0, 4.0) * px)));
    return min(0.055, blocker * 0.036 + smoothstep(0.045, 0.20, nearby - base) * 0.019);
}
void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = (uv - 0.5) * u_cssSize;
    vec2 halfSize = max(u_cssSize * 0.5 - 0.8, vec2(1.0));
    float radius = min(u_radius, min(halfSize.x, halfSize.y));
    float d = roundedBox(p, halfSize, radius);
    float pixel = max(u_cssSize.x / u_resolution.x, u_cssSize.y / u_resolution.y);
    float mask = 1.0 - smoothstep(-pixel * 0.7, pixel * 0.7, d);
    float inside = max(-d, 0.0);
    vec2 gradient = vec2(
        roundedBox(p + vec2(0.5, 0.0), halfSize, radius) - roundedBox(p - vec2(0.5, 0.0), halfSize, radius),
        roundedBox(p + vec2(0.0, 0.5), halfSize, radius) - roundedBox(p - vec2(0.0, 0.5), halfSize, radius));
    vec2 direction = gradient / max(length(gradient), 0.001);
    // Elliptical polished bevel: normal turns continuously from the face
    // toward the sidewall. No pair of painted neon strokes.
    float bevelWidth = min(9.0, radius * 0.65);
    float curve = clamp(1.0 - inside / max(bevelWidth, 1.0), 0.0, 0.999);
    float slope = 0.77 * curve / sqrt(max(1.0 - curve * curve, 0.001));
    float bevel = smoothstep(0.0, 0.92, curve);
    // Slight continuous crown on the optical face.
    vec2 face = p / max(halfSize, vec2(1.0));
    vec2 crown = face * vec2(0.021, 0.013) * (1.0 - bevel);
    vec3 normal = normalize(vec3(direction * slope + crown, 1.0));
    float extent = max(u_cssSize.x, u_cssSize.y);
    vec3 view = normalize(vec3(-p / extent * 0.58, 1.0));
    vec3 reflected = reflect(-view, normal);
    float f = fresnel(dot(view, normal));
    vec3 radiance = environmentRadiance(reflected, p / extent);
    vec3 reflectedLight = radiance * f;
    // A thin polished outer cut catches grazing light only where the virtual
    // room illuminates it. A dark sidewall remains on the opposite side.
    float cut = gaussian(inside - 0.9, 1.0);
    // The outer polished cut is the brightest thin silhouette on illuminated
    // sides. Unlike a constant border, the key and fill differ by direction.
    float keyEdge = max(dot(direction, normalize(vec2(-0.64, 0.77))), 0.0);
    float fillEdge = max(dot(direction, normalize(vec2(0.8, -0.6))), 0.0);
    reflectedLight += cut * (vec3(0.84, 0.88, 1.0) * (0.10 + keyEdge * 0.70)
        + vec3(0.65, 0.48, 0.90) * fillEdge * 0.27);
    // The broad curved face still reflects the room; preserve its specular
    // energy instead of letting Schlick's low face reflectance erase it.
    reflectedLight += radiance * bevel * 0.055;

    vec2 px = 1.0 / max(u_cssSize, vec2(1.0));
    // The rear glass surface gives a soft displaced secondary image of the
    // light emitters. It is an optical approximation, not a DOM screenshot.
    vec3 transmitted = refract(-view, normal, 1.0 / u_material.x);
    vec2 shift = -transmitted.xy / max(abs(transmitted.z), 0.25) * u_material.y * (1.0 + bevel * 3.0) * px;
    vec2 sampleUv = uv + shift;
    float scatter = 6.0 * u_material.z / 0.22;
    vec3 local = field(sampleUv) * 0.38;
    local += (field(sampleUv + vec2(scatter, 0.0) * px) + field(sampleUv - vec2(scatter, 0.0) * px)
        + field(sampleUv + vec2(0.0, scatter) * px) + field(sampleUv - vec2(0.0, scatter) * px)) * 0.155;
    vec2 inward = direction * px;
    vec3 gathered = field(uv - inward * 9.0) * 0.30
        + field(uv - inward * 22.0) * 0.42
        + field(uv - inward * 44.0) * 0.20
        + field(uv - inward * 72.0) * 0.08;
    // A displaced rear-face echo lands outside the original emitter. Preserve
    // its chroma, rather than mixing it into the neutral studio reflection.
    vec2 echo = sampleUv + vec2(-13.0, 16.0) * px;
    vec3 ghost = field(echo) * 0.40;
    ghost += (field(echo + vec2(12.0, 0.0) * px) + field(echo - vec2(12.0, 0.0) * px)
        + field(echo + vec2(0.0, 12.0) * px) + field(echo - vec2(0.0, 12.0) * px)) * 0.15;
    // Wide reflection from the prefiltered light field. It follows visible
    // emitters and their color, not the neutral external softbox.
    vec3 innerReflection = local * 0.16 + ghost * 0.22 + gathered * bevel * (0.85 + f * 0.55);
    // Different wavelengths bend slightly differently at the curved edge.
    // The source is the owned emissive texture, never actual DOM pixels.
    vec2 dispersion = inward * (2.8 * bevel);
    vec3 dispersed = vec3(field(sampleUv + dispersion).r, field(sampleUv).g, field(sampleUv - dispersion).b);
    float focalBand = gaussian(curve - 0.48, 0.16);
    vec3 focused = field(uv - inward * (14.0 + 36.0 * curve));
    innerReflection += (focused * 0.42 + dispersed * 0.18) * focalBand;
    // Subtle interference tint on bright grazing reflections only.
    vec3 coating = 0.5 + 0.5 * cos(vec3(0.0, 2.094, 4.188) + f * 5.0);
    reflectedLight *= mix(vec3(1.0), 0.82 + coating * 0.27, bevel * 0.68);
    if (u_pulse.w > 0.5) {
        float age = clamp(u_pulse.z / 0.85, 0.0, 1.0);
        float distancePx = length((uv - u_pulse.xy) * u_cssSize);
        float wave = gaussian(distancePx - age * 125.0, 7.0 + 16.0 * age);
        vec3 pulseColor = field(u_pulse.xy);
        innerReflection += pulseColor * wave * (1.0 - age) * 0.12;
    }
    // Preserve semantic hue without subtracting the neutral component.
    float luminance=dot(innerReflection,vec3(0.2126,0.7152,0.0722));
    innerReflection=mix(innerReflection,vec3(luminance),0.18);
    innerReflection = opticalShoulder(innerReflection, mix(0.055, 0.23, bevel));
    reflectedLight = opticalShoulder(reflectedLight, mix(0.105, 0.72, bevel));
    // Composite the colored rear reflection and neutral front reflection as
    // separate premultiplied surfaces. Keep the center readable.
    vec3 light = innerReflection + reflectedLight * (1.0 - max(innerReflection.r, max(innerReflection.g, innerReflection.b)));
    float limit = mix(0.135, 0.78, bevel);
    light = opticalShoulder(light, limit);
    float alpha = max(light.r, max(light.g, light.b));
    // Absorption along the thicker curved section supplies the dark optical
    // depth between the polished edge and flat face, rather than a drawn seam.
    float absorption = 1.0 - exp(-u_material.w * curve * curve);
    // Darken the lower substrate, not the emissive highlights. The same
    // stable virtual key direction drives glass and contact shadow.
    float shade = contactOcclusion(uv, px, normalize(vec2(-0.64, 0.77)));
    float opacity = min(limit, alpha + (1.0 - alpha) * shade);
    gl_FragColor = vec4(light * mask, (opacity + (1.0 - opacity) * absorption) * mask);
}
`;
