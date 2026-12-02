import { mountShaderLayer } from "../../../graphics/shaderLayer";
import type { ThemeRenderContext } from "../../rendering";
import { DEFAULT_COVER_GLASS } from "./coverGlass";
import { createGlassEmitters } from "./emitters";
import { createHdrField } from "./hdrField";
import { readOpticalMaterial, DEFAULT_OPTICAL_MATERIAL } from "./material";
import { mountRefractionPreview } from "./refraction";

/** Default Ultra's owned optical surface. Only the effective Ultra detent
 * mounts it; closing the Dashboard releases its resources, not the preference. */
export function renderDefaultUltra(context: ThemeRenderContext) {
    if (context.surface !== "dashboard" || context.signal.aborted) return;
    const root = context.root;
    root.dataset.questuiUltraRenderer = "initializing";
    context.defer(() => { delete root.dataset.questuiUltraRenderer; delete root.dataset.questuiUltraLighting; });
    mountRefractionPreview(context);
    let pulsing = false;
    mountShaderLayer(context, root, {
        profile: "ultra",
        animationFps: 60,
        // Fixed studio lights do not depend on elapsed time or cursor position.
        // Only a real quest transition needs a continuous animation clock.
        shouldAnimate: () => pulsing,
        canvasClass: "quest-ui-default-cover-glass",
        fragmentSource: DEFAULT_COVER_GLASS,
        setup(gl, program, invalidate, defer) {
            function createTexture(unit: number) {
                const texture = gl.createTexture();
                if (!texture) throw Error("Could not allocate optical field texture.");
                defer(() => gl.deleteTexture(texture));
                gl.activeTexture(unit);
                gl.bindTexture(gl.TEXTURE_2D, texture);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                return texture;
            }
            const texture = createTexture(gl.TEXTURE0);
            const depthTexture = createTexture(gl.TEXTURE1);
            const diffusionTexture = createTexture(gl.TEXTURE2);
            const cssSize = gl.getUniformLocation(program, "u_cssSize");
            const radius = gl.getUniformLocation(program, "u_radius");
            const emissive = gl.getUniformLocation(program, "u_emissive");
            const depth = gl.getUniformLocation(program, "u_depth");
            const diffusion = gl.getUniformLocation(program, "u_diffusion");
            const pulse = gl.getUniformLocation(program, "u_pulse");
            const materialLocation = gl.getUniformLocation(program, "u_material");
            const hdrSampler = gl.getUniformLocation(program, "u_hdrField");
            const hasHdr = gl.getUniformLocation(program, "u_hasHdr");
            const hdr = createHdrField(gl, program, defer);
            let hdrReady = false;
            let material: readonly [number, number, number, number] = DEFAULT_OPTICAL_MATERIAL;
            root.dataset.questuiUltraLighting = "ldr";
            const sources = createGlassEmitters(root, invalidate, defer, context.reducedMotion);
            let previousWidth = 0, previousHeight = 0, textureWidth = 0, textureHeight = 0, corner = 18;
            let activePulse: readonly [number, number, number] | null = null;
            return ({ rect, elapsed, width, height }) => {
                if (rect.width !== previousWidth || rect.height !== previousHeight) {
                    previousWidth = rect.width; previousHeight = rect.height;
                    const style = root.ownerDocument.defaultView!.getComputedStyle(root);
                    corner = Number.parseFloat(style.borderTopLeftRadius) || 18;
                    material = readOpticalMaterial(style);
                    sources.mark();
                }
                if (sources.paint(rect)) {
                    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
                    const resized = textureWidth !== sources.field.width || textureHeight !== sources.field.height;
                    const upload = (unit: number, target: WebGLTexture, canvas: HTMLCanvasElement) => {
                        gl.activeTexture(unit);
                        gl.bindTexture(gl.TEXTURE_2D, target);
                        if (resized) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
                        else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
                    };
                    upload(gl.TEXTURE0, texture, sources.field);
                    upload(gl.TEXTURE1, depthTexture, sources.depth);
                    upload(gl.TEXTURE2, diffusionTexture, sources.diffusion);
                    textureWidth = sources.field.width; textureHeight = sources.field.height;
                    hdrReady = hdr?.paint(textureWidth, textureHeight, width, height) ?? false;
                    root.dataset.questuiUltraLighting = hdrReady ? "rgba16f" : "ldr";
                    const origin = sources.takePulse(rect);
                    if (origin) activePulse = [origin[0], origin[1], elapsed];
                }
                if (activePulse && elapsed - activePulse[2] >= 0.85) activePulse = null;
                pulsing = activePulse !== null;
                gl.uniform4f(pulse, activePulse?.[0] ?? 0, activePulse?.[1] ?? 0, activePulse ? elapsed - activePulse[2] : 0, activePulse ? 1 : 0);
                gl.uniform1i(emissive, 0);
                gl.uniform1i(depth, 1);
                gl.uniform1i(diffusion, 2);
                // An unused sampler still needs a complete texture binding in WebGL.
                gl.uniform1i(hdrSampler, hdrReady ? 3 : 0);
                gl.uniform1i(hasHdr, hdrReady ? 1 : 0);
                gl.uniform4f(materialLocation, ...material);
                gl.uniform2f(cssSize, rect.width, rect.height);
                gl.uniform1f(radius, Math.min(corner, rect.width / 2, rect.height / 2));
            };
        },
        onReady: () => { root.dataset.questuiUltraRenderer = "webgl"; },
        onFallback: error => {
            root.dataset.questuiUltraRenderer = "fallback";
            root.dataset.questuiUltraLighting = "css";
            console.warn("[QuestUI] Default Ultra optical layer unavailable; using static glass.", error);
        }
    });
}
