import type { ShaderFrame, PreparedShader } from "../../../graphics/shaderLayer";

/** Separable, low-resolution linear-light convolution. The native-resolution
 * cover shader reads two finished fields instead of sampling a sparse blur
 * around each full-resolution fragment. No independent animation scheduler. */
export const CRT_DIFFUSION_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D u_source;
uniform sampler2D u_previous;
uniform vec2 u_size;
uniform vec2 u_step;
uniform float u_tail;
uniform bool u_combine;
out vec4 fragColor;
vec3 readLight(vec2 uv) {
    vec3 current = texture(u_source, uv).rgb;
    if (u_combine) current = max(current, texture(u_previous, uv).rgb * u_tail);
    return current;
}
void main() {
    vec2 uv = gl_FragCoord.xy / u_size;
    // Nine discrete Gaussian taps combined through bilinear interpolation.
    vec3 light = readLight(uv) * .227027027;
    light += (readLight(uv + u_step * 1.384615385) + readLight(uv - u_step * 1.384615385)) * .316216216;
    light += (readLight(uv + u_step * 3.230769231) + readLight(uv - u_step * 3.230769231)) * .070270270;
    fragColor = vec4(light, 1.0);
}`;

export const CRT_DIFFUSION_VERTEX = "#version 300 es\nin vec2 a_position; void main(){gl_Position=vec4(a_position,0.0,1.0);}";

export function createCrtDiffusion(gl: WebGL2RenderingContext, cover: WebGLProgram, defer: (dispose: () => void) => void, prepared?: PreparedShader) {
    function compile(kind: number, source: string) {
        const shader = gl.createShader(kind);
        if (!shader) throw Error("Could not allocate CRT diffusion shader.");
        defer(() => gl.deleteShader(shader));
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error("CRT diffusion shader: " + gl.getShaderInfoLog(shader));
        return shader;
    }
    function link() {
        const vertex = compile(gl.VERTEX_SHADER, CRT_DIFFUSION_VERTEX);
        const fragment = compile(gl.FRAGMENT_SHADER, CRT_DIFFUSION_FRAGMENT);
        const program = gl.createProgram();
        if (!program) throw Error("Could not allocate CRT diffusion program.");
        defer(() => gl.deleteProgram(program));
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        // The shared WebGL2 quad binds its position to attribute zero.
        gl.bindAttribLocation(program, 0, "a_position");
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("CRT diffusion link: " + gl.getProgramInfoLog(program));
        return program;
    }
    const program = prepared?.(CRT_DIFFUSION_FRAGMENT, CRT_DIFFUSION_VERTEX) ?? link();
    const sourceLocation = gl.getUniformLocation(program, "u_source");
    const previousLocation = gl.getUniformLocation(program, "u_previous");
    const size = gl.getUniformLocation(program, "u_size");
    const step = gl.getUniformLocation(program, "u_step");
    const tailLocation = gl.getUniformLocation(program, "u_tail");
    const combine = gl.getUniformLocation(program, "u_combine");

    function makeTarget() {
        const texture = gl.createTexture();
        if (!texture) throw Error("Could not allocate CRT diffusion texture.");
        defer(() => gl.deleteTexture(texture));
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        const framebuffer = gl.createFramebuffer();
        if (!framebuffer) throw Error("Could not allocate CRT diffusion framebuffer.");
        defer(() => gl.deleteFramebuffer(framebuffer));
        return { texture, framebuffer };
    }
    const scratch = makeTarget(), bloom = makeTarget(), halo = makeTarget();
    let width = 0, height = 0;
    function bind(unit: number, texture: WebGLTexture) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
    }
    function paint(frame: Pick<ShaderFrame, "width" | "height"> & { rect: Pick<DOMRectReadOnly, "width" | "height"> }, w: number, h: number, input: readonly WebGLTexture[], tail: number) {
        try {
            if (width !== w || height !== h) {
                for (const target of [scratch, bloom, halo]) {
                    bind(4, target.texture);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
                    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
                    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
                    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error("Incomplete CRT diffusion framebuffer.");
                }
                width = w; height = h;
            }
            gl.viewport(0, 0, w, h);
            gl.useProgram(program);
            gl.uniform1i(sourceLocation, 0);
            gl.uniform1i(previousLocation, 1);
            gl.uniform2f(size, w, h);
            gl.uniform1f(tailLocation, tail);
            bind(1, input[1]);
            const pass = (source: WebGLTexture, target: typeof scratch, dx: number, dy: number, blend: boolean) => {
                gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
                bind(0, source);
                gl.uniform2f(step, dx, dy);
                gl.uniform1i(combine, blend ? 1 : 0);
                gl.drawArrays(gl.TRIANGLES, 0, 6);
            };
            // Kernel radius expressed in CSS pixels, stable across field sizes.
            const px = 1 / frame.rect.width, py = 1 / frame.rect.height;
            pass(input[0], scratch, 2.5 * px, 0, true);
            pass(scratch.texture, bloom, 0, 2.5 * py, false);
            pass(bloom.texture, scratch, 8.0 * px, 0, false);
            pass(scratch.texture, halo, 0, 8.0 * py, false);
        } finally {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(0, 0, frame.width, frame.height);
            gl.useProgram(cover);
            bind(0, input[0]); bind(1, input[1]);
            bind(2, bloom.texture); bind(3, halo.texture);
            gl.activeTexture(gl.TEXTURE0);
        }
    }
    return { paint };
}

/** Pure GPU input: no DOM, account identity, remote artwork or live store data.
 * The same implementation is used by the renderer and the dedicated worker. */
export interface TerminalGpuFrame {
    readonly width: number; readonly height: number;
    readonly rect: Pick<DOMRectReadOnly, "width" | "height">;
    readonly elapsed: number;
    readonly fieldWidth: number; readonly fieldHeight: number;
    readonly current?: Uint8Array; readonly history?: Uint8Array;
    readonly residual: number; readonly motion: number; readonly hover: number;
    readonly phase: number;
    readonly glitch: readonly [number,number,number,number];
    readonly shape: readonly [number,number,number,number];
}
export function createTerminalGpu(gl: WebGL2RenderingContext, program: WebGLProgram, defer: (dispose: () => void) => void, prepared?: PreparedShader) {
    const textures = [0, 1].map(unit => {
        const texture = gl.createTexture();
        if (!texture) throw Error("Could not allocate CRT emission texture.");
        defer(() => gl.deleteTexture(texture));
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return texture;
    });
    const diffusion = createCrtDiffusion(gl, program, defer, prepared);
    const current = gl.getUniformLocation(program, "u_current");
    const history = gl.getUniformLocation(program, "u_history");
    const tail = gl.getUniformLocation(program, "u_tail");
    const bloom = gl.getUniformLocation(program, "u_bloom");
    const halo = gl.getUniformLocation(program, "u_halo");
    const size = gl.getUniformLocation(program, "u_cssSize");
    const motion = gl.getUniformLocation(program, "u_motion");
    const glitch = gl.getUniformLocation(program, "u_glitch");
    const glitchPhase = gl.getUniformLocation(program, "u_glitchPhase");
    const shape = gl.getUniformLocation(program, "u_glitchShape");
    const hover = gl.getUniformLocation(program, "u_hover");
    let tw = 0, th = 0, lastDiffuseTail = -1;
    return (data: TerminalGpuFrame) => {
        if (data.current && data.history) {
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            const resized = tw !== data.fieldWidth || th !== data.fieldHeight;
            for (const [unit, bytes] of [data.current, data.history].entries()) {
                gl.activeTexture(gl.TEXTURE0 + unit);
                gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
                if (resized) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, data.fieldWidth, data.fieldHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
                else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, data.fieldWidth, data.fieldHeight, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
            }
            tw = data.fieldWidth; th = data.fieldHeight;
        }
        const residual = data.residual, diffuseTail = residual < 1 / 255 ? 0 : residual;
        if (data.current || Math.abs(diffuseTail - lastDiffuseTail) >= .018 || (diffuseTail === 0 && lastDiffuseTail !== 0)) {
            diffusion.paint(data, data.fieldWidth, data.fieldHeight, textures, diffuseTail);
            lastDiffuseTail = diffuseTail;
        }
        gl.uniform1i(current, 0); gl.uniform1i(history, 1);
        gl.uniform1i(bloom, 2); gl.uniform1i(halo, 3);
        gl.uniform1f(tail, residual); gl.uniform1f(motion, data.motion);
        gl.uniform1f(hover, data.hover); gl.uniform1f(glitchPhase, data.phase);
        gl.uniform4f(glitch, ...data.glitch); gl.uniform4f(shape, ...data.shape);
        gl.uniform2f(size, data.rect.width, data.rect.height);
    };
}

/** Standalone worker module. Vencord embeds this exact source after TS
 * transpilation; shader strings originate only from checked-in theme code. */
export function createTerminalOffscreenRenderer(canvas: OffscreenCanvas | HTMLCanvasElement, fragmentSource: string, onLost: () => void, allowSoftware = false) {
    const gl = canvas.getContext("webgl2", { alpha:true, antialias:false, depth:false, stencil:false,
        preserveDrawingBuffer:false, premultipliedAlpha:true, powerPreference:"high-performance",
        failIfMajorPerformanceCaveat:!allowSoftware });
    if (!gl) throw Error("Offscreen WebGL2 unavailable");
    const resources: Array<() => void> = [];
    const defer = (fn: () => void) => resources.push(fn);
    let closed = false;
    const close = () => {
        if (closed) return;
        closed = true;
        for (const release of resources.reverse()) { try { release(); } catch { /* Context may already be lost. */ } }
        resources.length = 0;
    };
    defer(() => gl.getExtension("WEBGL_lose_context")?.loseContext());
    try {
        const lost = (event: Event) => { event.preventDefault(); if (!closed) onLost(); };
        canvas.addEventListener("webglcontextlost", lost);
        defer(() => canvas.removeEventListener("webglcontextlost", lost));
        const program = gl.createProgram();
        if (!program) throw Error("Offscreen CRT program allocation failed");
        defer(() => gl.deleteProgram(program));
        for (const [kind,source] of [[gl.VERTEX_SHADER, CRT_DIFFUSION_VERTEX],[gl.FRAGMENT_SHADER, fragmentSource]] as const) {
            const shader = gl.createShader(kind);
            if (!shader) throw Error("Offscreen CRT shader allocation failed");
            defer(() => gl.deleteShader(shader));
            gl.shaderSource(shader,source);gl.compileShader(shader);
            if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) ?? "Offscreen CRT compile failed");
            gl.attachShader(program,shader);
        }
        gl.bindAttribLocation(program,0,"a_position");gl.linkProgram(program);
        if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program) ?? "Offscreen CRT link failed");
        const buffer=gl.createBuffer();
        if (!buffer) throw Error("Offscreen CRT buffer allocation failed");
        defer(() => gl.deleteBuffer(buffer));
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);
        const resolution=gl.getUniformLocation(program,"u_resolution"),time=gl.getUniformLocation(program,"u_time"),mouse=gl.getUniformLocation(program,"u_pointer");
        const maxDimension=Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
        const paint=createTerminalGpu(gl,program,defer);
        let lastValidation=-Infinity;
        function draw(frame: TerminalGpuFrame, pointer: readonly [number,number]) {
            if (closed || gl!.isContextLost()) throw Error("Offscreen CRT context lost");
            const {width,height}=frame;
            if (!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||
                width>Math.min(8192,maxDimension)||height>Math.min(8192,maxDimension)||width*height>16_777_216)
                throw Error("Offscreen CRT framebuffer exceeds safety limit");
            if(canvas.width!==width)canvas.width=width;if(canvas.height!==height)canvas.height=height;
            gl!.viewport(0,0,width,height);gl!.useProgram(program);gl!.bindBuffer(gl!.ARRAY_BUFFER,buffer);
            gl!.enableVertexAttribArray(0);gl!.vertexAttribPointer(0,2,gl!.FLOAT,false,0,0);
            gl!.uniform2f(resolution,width,height);gl!.uniform1f(time,frame.elapsed);gl!.uniform2f(mouse,...pointer);
            paint(frame);gl!.drawArrays(gl!.TRIANGLES,0,6);
            const now=performance.now();
            if(now-lastValidation>=1000){lastValidation=now;const error=gl!.getError();if(error!==gl!.NO_ERROR)throw Error("Offscreen CRT frame failed ("+error+")");}
        }
        return {draw,close,maxDimension};
    } catch(error) { close(); throw error; }
}
export type TerminalWorkerRequest =
    | {kind:"init";canvas:OffscreenCanvas;fragment:string}
    | {kind:"frame";id:number;frame:TerminalGpuFrame;pointer:readonly[number,number]};
export type TerminalWorkerReply =
    | {kind:"ready";maxDimension:number}
    | {kind:"frame";id:number}
    | {kind:"error";message:string};

if(typeof document==="undefined"&&typeof OffscreenCanvas!=="undefined"&&typeof globalThis.postMessage==="function"){
    const worker=globalThis as unknown as {
        onmessage:((event:MessageEvent<TerminalWorkerRequest>)=>void)|null;
        postMessage(value:TerminalWorkerReply):void;
    };
    let renderer:ReturnType<typeof createTerminalOffscreenRenderer>|undefined;
    function fail(error:unknown){
        renderer?.close();renderer=undefined;
        worker.postMessage({kind:"error",message:error instanceof Error?error.message:String(error)});
    }
    worker.onmessage=event=>{
        try{
            const request=event.data;
            if(request.kind==="init"){
                if(renderer)throw Error("Duplicate CRT initialization");
                renderer=createTerminalOffscreenRenderer(request.canvas,request.fragment,()=>fail(Error("Offscreen CRT context lost")));
                worker.postMessage({kind:"ready",maxDimension:renderer.maxDimension});
            }else{
                if(!renderer)throw Error("CRT worker not initialized");
                renderer.draw(request.frame,request.pointer);
                worker.postMessage({kind:"frame",id:request.id});
            }
        }catch(error){fail(error);}
    };
}
