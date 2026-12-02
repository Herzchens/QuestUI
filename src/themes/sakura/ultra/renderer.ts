import { mountShaderLayer } from "../../../graphics/shaderLayer";
import type { ThemeRenderContext } from "../../rendering";
import { createLacquerField } from "./geometry";
import { mountSakuraEnvironment } from "./environment";
import { SAKURA_LACQUER_SHADER } from "./lacquerShader";

/** SAK-U01: opaque lacquer, independently owned by the Dashboard surface. */
export function renderSakuraUltra(context: ThemeRenderContext) {
    if (context.surface !== "dashboard" || context.graphics.id !== "ultra" || context.signal.aborted) return;
    const root = context.root;
    root.dataset.questuiSakuraRenderer = "initializing";
    context.defer(() => { delete root.dataset.questuiSakuraRenderer; });
    mountShaderLayer(context, root, {
        profile: "ultra",
        animationFps: 60,
        validateFrames: true,
        suspendWhen: root.ownerDocument.defaultView?.matchMedia("(forced-colors: active)"),
        canvasClass: "quest-ui-sakura-ultra-coat",
        fragmentSource: SAKURA_LACQUER_SHADER,
        setup(gl, program, invalidate, defer) {
            const texture = gl.createTexture();
            if (!texture) throw Error("Sakura lacquer texture allocation failed.");
            defer(() => gl.deleteTexture(texture));
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D,texture);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
            const geometry = createLacquerField(root,invalidate,defer,!context.reducedMotion);
            const environment=mountSakuraEnvironment(root,context.reducedMotion,defer,geometry.frontMask);
            const field = gl.getUniformLocation(program,"u_surface");
            const size = gl.getUniformLocation(program,"u_cssSize");
            const fieldSize = gl.getUniformLocation(program,"u_fieldSize");
            let w=0,h=0,lastWidth=0,lastHeight=0;
            return ({rect,elapsed}) => {
                if(rect.width!==lastWidth || rect.height!==lastHeight){
                    lastWidth=rect.width;lastHeight=rect.height;geometry.mark();
                }
                const changed=geometry.paint(rect);
                if(changed){
                    const canvas=geometry.canvas;
                    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);
                    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
                    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
                    if(w!==canvas.width || h!==canvas.height)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
                    else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
                    w=canvas.width;h=canvas.height;
                }
                const surface=geometry.rect()??rect;
                environment?.paint(surface,elapsed,changed);
                gl.uniform1i(field,0);
                gl.uniform2f(size,Math.max(1,surface.width),Math.max(1,surface.height));
                gl.uniform2f(fieldSize,Math.max(1,w),Math.max(1,h));
            };
        },
        onReady: () => { root.dataset.questuiSakuraRenderer = "webgl"; },
        onFallback: error => {
            root.dataset.questuiSakuraRenderer = "css";
            console.warn("[QuestUI] Sakura Ultra lacquer unavailable; using static material.",error);
        }
    });
}
