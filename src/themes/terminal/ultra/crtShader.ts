/** Original decorative CRT optics. Signal distortion is applied to owned
 * emission data and a separate artwork strip, never captured DOM pixels. */
export const TERMINAL_CRT_SHADER = `#version 300 es
precision highp float;
uniform vec2 u_resolution;
uniform vec2 u_cssSize;
uniform vec2 u_pointer;
uniform float u_time;
uniform float u_tail;
uniform float u_motion;
uniform float u_hover;
uniform vec4 u_glitch;
uniform vec4 u_glitchShape;
uniform float u_glitchPhase;
uniform sampler2D u_current;
uniform sampler2D u_history;
uniform sampler2D u_bloom;
uniform sampler2D u_halo;
out vec4 fragColor;

vec3 emission(vec2 uv) {
    vec2 p = vec2(uv.x, 1.0 - uv.y);
    return max(texture(u_current, p).rgb, texture(u_history, p).rgb * u_tail);
}
float peak(vec3 c) { return max(c.r, max(c.g, c.b)); }
vec3 toDisplay(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
float gaussian(float x, float sigma) { return exp(-0.5 * x * x / (sigma * sigma)); }
float signalHash(vec2 p, float seed) {
    vec3 h = fract(vec3(p.xyx) * .1031 + seed * .0137);
    h += dot(h, h.yzx + 33.33);
    return fract((h.x + h.y) * h.z);
}
float localMask(vec2 d, vec2 extent) {
    vec2 q = abs(d) / max(extent, vec2(1.0));
    return (1.0 - smoothstep(.60, 1.0, q.x)) * (1.0 - smoothstep(.55, 1.0, q.y));
}
// Smooth time interpolation avoids abruptly replacing a noise image every tick.
float temporalNoise(vec2 cell, float clock) {
    float frame = floor(clock);
    return mix(signalHash(cell, mod(frame, 4096.0)), signalHash(cell, mod(frame+1.0,4096.0)), smoothstep(0.0,1.0,fract(clock)));
}

void main() {
    vec2 uv = gl_FragCoord.xy / u_resolution;
    vec2 p = (uv - 0.5) * 2.0;
    float distanceToEdge = min(min(uv.x, 1.0-uv.x)*u_cssSize.x, min(uv.y, 1.0-uv.y)*u_cssSize.y);
    float bevel = 1.0 - smoothstep(0.0, 20.0, distanceToEdge);
    vec2 outward = p * pow(abs(p), vec2(4.0));
    outward /= max(length(outward), .0001);
    vec3 normal = normalize(vec3(p * vec2(.32, .24) + outward * bevel * 1.25, 1.0));
    float f = .04 + .96 * pow(1.0 - normal.z, 5.0);
    float corner = pow(abs(p.x), 6.0) + pow(abs(p.y), 6.0);
    float rim = smoothstep(.73, 1.12, corner);
    float inner = smoothstep(.46, 1.20, corner);
    float edge = 1.0 - smoothstep(0.0, 1.1, distanceToEdge);
    vec3 direct = emission(uv);
    vec2 fieldUv = vec2(uv.x, 1.0-uv.y);
    vec3 bloom = texture(u_bloom, fieldUv).rgb;
    vec3 halo = texture(u_halo, fieldUv).rgb;
    float pitch = 3.0;
    vec2 css = uv * u_cssSize;
    float rasterY = css.y / pitch;
    float aa = smoothstep(.95, 1.9, u_resolution.y / u_cssSize.y * pitch);
    // Brighter phosphors broaden the beam; mask contrast is limited at low DPR.
    float beamWidth = mix(.19,.32,sqrt(clamp(peak(direct),0.0,1.0)));
    float line = mix(.5, gaussian(fract(rasterY)-.5, beamWidth), aa);
    float spot = gaussian(fract(css.x / pitch)-.5, .30);
    float spotAA = smoothstep(.95, 1.9, u_resolution.x / u_cssSize.x * pitch);
    float grain = (.85 + .15 * line) * (1.0 - .06 * (1.0-spot) * spotAA);
    float sweep = gaussian(uv.y - (1.08 - fract(u_time * .18) * 1.16), .035) * u_motion;
    // Fine snow plus horizontally correlated receiver noise. Signed, zero-mean
    // modulation avoids tinting the entire dashboard green on every frame.
    float noise = temporalNoise(floor(css / vec2(2.0,1.5)), u_time*8.0);
    float rowNoise = temporalNoise(vec2(floor(css.x/28.0),floor(css.y/2.0)), u_time*3.0);
    float signedNoise = ((noise-.5)*.056 + (rowNoise-.5)*.025) * u_motion;
    float drift = gaussian(fract(uv.y - u_time*.075)-.5, .075);
    float crawl = gaussian(fract(rasterY + u_time*.19)-.5, .20);
    vec2 pointerDelta = (uv-u_pointer) * u_cssSize;
    vec2 pointerN = pointerDelta / vec2(76.0,42.0);
    float pointerField = exp(-dot(pointerN,pointerN)*1.7) * u_hover * u_motion;
    vec3 light = direct * (.20 + .08*line + .07*sweep + .30*pointerField + .055*crawl*u_motion) * grain
        + bloom * (.43 + .40*pointerField) + halo * (.32 + .23*pointerField);
    light *= 1.0 + signedNoise + .10*drift*u_motion;
    float kind = u_glitch.x;
    float eventGain = u_glitch.w * u_motion;
    vec2 d = (uv-u_glitch.yz) * u_cssSize;
    vec2 extent = max(u_glitchShape.xy,vec2(1.0));
    float mask = localMask(d,extent) * eventGain;
    float artifact = 0.0, dropout = 0.0;
    if (mask > .001) {
        float phase = clamp(u_glitchPhase,0.0,1.0);
        float seed = u_glitchShape.z;
        float direction = u_glitchShape.w;
        float row = floor(css.y/2.0);
        float rowPhase = signalHash(vec2(row,0.0),seed);
        float packet = signalHash(vec2(floor(css.x/19.0),row),seed);
        float fine = signalHash(floor(css/vec2(2.0,2.0)),seed);
        float packetY = d.y - (phase-.40)*extent.y*.85;
        float strip = gaussian(packetY, max(1.2,extent.y*.19));
        if (kind < 1.5) {
            // Impulse noise: grouped struck scanlines, dark dropouts and
            // bright recovery edges rather than a rectangular noise tile.
            float struck = smoothstep(.40,.82,rowPhase);
            artifact = mask * struck * (.30+.70*strip) * smoothstep(.35,.90,packet);
            dropout = mask * struck * (1.0-smoothstep(.20,.70,packet)) * .19;
        } else if (kind < 2.5) {
            float excitation = sqrt(clamp(peak(direct+bloom),0.0,1.0));
            artifact = mask * smoothstep(.91,.99,fine) * (.32+.68*excitation);
        } else if (kind < 3.5 || kind > 4.5) {
            // Horizontal timing error varies per scanline, with a damped
            // recovery. A matching displaced raster strip lives below text.
            float response = exp(-phase*1.45)*cos(phase*3.6);
            float shift = direction * response * (kind > 4.5 ? 64.0 : 54.0) * (.70+.30*rowPhase);
            vec2 offset = vec2(shift/max(u_cssSize.x,1.0),0.0);
            vec3 shifted = emission(clamp(uv+offset,0.0,1.0));
            float band = mask * (.36+.64*strip);
            light += shifted * band * .95;
            artifact = band * (.30+.70*smoothstep(.28,.85,packet)) * (.38+.62*line);
            dropout = band * .16;
        } else {
            // Damped ringing at the receiving edge, distinct from snow.
            float ring = .5+.5*cos(d.x*.48 + rowPhase*.8 - phase*5.0);
            artifact = mask * ring * exp(-abs(d.x)/max(8.0,extent.x*.60)) * (.28+.72*line);
            dropout = mask * (1.0-ring) * .09;
        }
    }
    light *= vec3(.96, 1.0, .91);
    vec3 glow = toDisplay(light);
    float energy = clamp(peak(glow) * .34, 0.0, .23);
    vec3 glowColor = glow / max(peak(glow), .0001);
    vec2 view = (u_pointer-.5)*.11*u_motion;
    vec3 reflected = reflect(normalize(vec3(view, -1.0)), normal);
    float panel = gaussian(reflected.x + .24 + reflected.y*.20, .15)
        * smoothstep(-.22, .34, reflected.y);
    float glass = clamp(panel*.025 + f*.24 + rim*.030 + bevel*.025, 0.0, .095);
    float shade = clamp(inner*.18 + edge*.06 + (1.0-line)*.018*aa, 0.0, .22);
    vec3 rgb = glowColor * energy;
    float alpha = energy;
    rgb = rgb * (1.0-glass) + vec3(.67,.89,.77)*glass;
    alpha = alpha*(1.0-glass)+glass;
    rgb *= 1.0-shade;
    alpha = alpha*(1.0-shade)+shade;
    // Local signal excursions, not a full-panel color wash. Black and light
    // modulation are individually bounded and retain premultiplied alpha.
    float ambient = max(0.0,signedNoise) * .68 + .012*drift*u_motion;
    float hoverSpark = smoothstep(.68,.98,noise)*pointerField*.075;
    float signal = clamp(ambient + hoverSpark + artifact*.35,0.0,.30);
    vec3 tint = mix(vec3(.48,.68,.55),vec3(.79,1.0,.86),clamp(artifact+pointerField*.25,0.0,1.0));
    rgb = rgb*(1.0-signal) + tint*signal;
    alpha = alpha*(1.0-signal)+signal;
    float darkness = clamp(max(0.0,-signedNoise)*.75 + dropout,0.0,.19);
    rgb *= 1.0-darkness;
    alpha = alpha*(1.0-darkness)+darkness;
    fragColor = vec4(rgb, alpha);
}
`;
