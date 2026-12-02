// Optional WebGL 1 half-float emissive accumulation. No second GL context,
// no full-resolution HDR allocation. The ordinary two-texture path remains
// available if half-float renderability or linear filtering is unavailable.
export const HDR_FIELD_VERTEX = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() { v_uv = a_position * .5 + .5; gl_Position = vec4(a_position, 0., 1.); }
`;
export const HDR_FIELD_FRAGMENT = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_direct;
uniform sampler2D u_diffuse;
void main() {
    gl_FragColor = vec4(texture2D(u_direct, v_uv).rgb + texture2D(u_diffuse, v_uv).rgb * .80, 1.);
}
`;

export function createHdrField(gl: WebGLRenderingContext, cover: WebGLProgram, defer: (dispose: () => void) => void) {
    const half = gl.getExtension("OES_texture_half_float");
    if (!half || !gl.getExtension("OES_texture_half_float_linear") || !gl.getExtension("EXT_color_buffer_half_float")
        || gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < 4) return null;
    const resources: Array<() => void> = [];
    const release = () => { for (const dispose of resources.splice(0).reverse()) dispose(); };
    function compile(type: number, source: string) {
        const shader = gl.createShader(type);
        if (!shader) throw Error("HDR shader allocation failed.");
        resources.push(() => gl.deleteShader(shader));
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error("HDR shader compilation failed.");
        return shader;
    }
    try {
        const vertex = compile(gl.VERTEX_SHADER, HDR_FIELD_VERTEX);
        const fragment = compile(gl.FRAGMENT_SHADER, HDR_FIELD_FRAGMENT);
        const program = gl.createProgram();
        if (!program) throw Error("HDR program allocation failed.");
        resources.push(() => gl.deleteProgram(program));
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        // Reuse the existing fullscreen quad and its attribute binding.
        const position = gl.getAttribLocation(cover, "a_position");
        gl.bindAttribLocation(program, position, "a_position");
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("HDR program link failed.");
        const direct = gl.getUniformLocation(program, "u_direct"), diffuse = gl.getUniformLocation(program, "u_diffuse");
        const texture = gl.createTexture();
        if (!texture) throw Error("HDR texture allocation failed.");
        resources.push(() => gl.deleteTexture(texture));
        const framebuffer = gl.createFramebuffer();
        if (!framebuffer) throw Error("HDR framebuffer allocation failed.");
        resources.push(() => gl.deleteFramebuffer(framebuffer));
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        // Keep the sampler complete even before the first field upload.
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        let width = 0, height = 0, failed = false;
        defer(release);
        return {
            paint(w: number, h: number, outputWidth: number, outputHeight: number): boolean {
                if (failed) return false;
                // The source maps are already bounded to 1024 on either axis.
                if (w < 1 || h < 1 || w > 1024 || h > 1024) return false;
                // Errors from source uploads are not HDR capability failures.
                if (gl.getError() !== gl.NO_ERROR) throw Error("Optical source texture upload failed.");
                try {
                    gl.activeTexture(gl.TEXTURE3);
                    gl.bindTexture(gl.TEXTURE_2D, texture);
                    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
                    if (w !== width || h !== height) {
                        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, half.HALF_FLOAT_OES, null);
                        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
                        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("HDR framebuffer incomplete.");
                        width = w; height = h;
                    }
                    gl.viewport(0, 0, w, h);
                    gl.useProgram(program);
                    gl.uniform1i(direct, 0);
                    gl.uniform1i(diffuse, 2);
                    gl.drawArrays(gl.TRIANGLES, 0, 6);
                    if (gl.getError() !== gl.NO_ERROR) throw Error("HDR field draw failed.");
                    return true;
                } catch {
                    // Do not retry unsupported allocations on every frame.
                    failed = true;
                    release();
                    // Discard only errors from this optional pass, not prior
                    // source uploads. Keep a lost context on the main failure path.
                    if (gl.isContextLost()) throw Error("WebGL context lost.");
                    for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++) { /* bounded drain */ }
                    return false;
                } finally {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                    gl.viewport(0, 0, outputWidth, outputHeight);
                    gl.useProgram(cover);
                    gl.activeTexture(gl.TEXTURE0);
                }
            }
        };
    } catch {
        release();
        gl.activeTexture(gl.TEXTURE0);
        return null;
    }
}
