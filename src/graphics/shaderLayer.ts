import type { ThemeRenderContext } from "../themes/rendering";

/** Conservative backing-store limits per decorative layer. */
export function boundedFramebuffer(width: number, height: number, dpr: number, maxDimension = 4096): readonly [number, number] {
    if (![width, height, dpr, maxDimension].every(Number.isFinite)
        || width <= 0 || height <= 0 || dpr <= 0 || maxDimension < 1) return [0, 0];
    const scale = Math.min(dpr, 2, maxDimension / width, maxDimension / height, Math.sqrt(2_000_000 / width / height));
    return [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))];
}

/** Native-resolution Ultra is explicit: reject unsafe allocations, never silently
 * lower the requested resolution. Keep the original conservative path for Max. */
export function ultraFramebuffer(width: number, height: number, dpr: number, maxDimension: number): readonly [number, number] {
    if (![width, height, dpr, maxDimension].every(Number.isFinite)
        || width <= 0 || height <= 0 || dpr <= 0 || maxDimension < 1) return [0, 0];
    const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
    if (w > Math.min(8192, maxDimension) || h > Math.min(8192, maxDimension) || w * h > 16_777_216)
        throw new Error("Ultra framebuffer exceeds the safe allocation limit.");
    return [w, h];
}

export interface ShaderFrame {
    readonly rect: DOMRectReadOnly;
    readonly width: number;
    readonly height: number;
    readonly elapsed: number;
}
interface ShaderLayerOptions {
    readonly fragmentSource: string;
    readonly profile?: "ultra";
    readonly canvasClass?: string;
    readonly onFallback?: (error: unknown) => void;
    readonly setup?: (gl: WebGLRenderingContext, program: WebGLProgram, invalidate: () => void, defer: (dispose: () => void) => void) => (frame: ShaderFrame) => void;
}

const VERTEX_SOURCE = "attribute vec2 a_position; void main(){gl_Position=vec4(a_position,0.0,1.0);}";

/** A decorative full-screen quad, not a general graphics engine. The theme
 * supplies its own positioned host and fragment shader. No Quest state is read.
 * A failed/lost context removes the layer; existing CSS remains the fallback. */
export function mountShaderLayer(context: ThemeRenderContext, host: HTMLElement, options: ShaderLayerOptions): void {
    if (context.signal.aborted || !context.root.contains(host)) return;
    const canvas = host.ownerDocument.createElement("canvas");
    const doc = host.ownerDocument;
    const win = doc.defaultView;
    if (!win) return;
    canvas.setAttribute("aria-hidden", "true");
    if (options.canvasClass) canvas.className = options.canvasClass;
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;display:block;";
    let gl: WebGLRenderingContext | null = null;
    let frame: number | null = null;
    let closed = false;
    let cleaning = false;
    let cleanupTasks: Array<() => void> | undefined;
    let observer: ResizeObserver | undefined;
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    const shaders: WebGLShader[] = [];
    const pointer = [0.5, 0.5];
    let elapsed = 0, lastTime: number | null = null;
    let cachedRect: DOMRectReadOnly | undefined;
    let geometryDirty = true;
    let maxDimension = 0;
    let beforeDraw: ((frame: ShaderFrame) => void) | undefined;
    const extensionDisposers: Array<() => void> = [];
    const ultra = options.profile === "ultra";

    function stopFrame() {
        if (frame !== null) win!.cancelAnimationFrame(frame);
        frame = null;
        lastTime = null;
    }
    function cleanup() {
        if (cleaning) return;
        closed = true;
        cleaning = true;
        if (!cleanupTasks) {
            const owned = gl;
            const ownedProgram = program;
            const ownedBuffer = buffer;
            cleanupTasks = [
                stopFrame,
                () => observer?.disconnect(),
                () => win!.removeEventListener("resize", invalidate),
                () => host.removeEventListener("pointerleave", onLeave),
                ...extensionDisposers.splice(0).reverse(),
                () => doc.removeEventListener("visibilitychange", visibility),
                () => host.removeEventListener("pointermove", onPointer),
                () => canvas.removeEventListener("webglcontextlost", lost),
                () => canvas.remove(),
                ...shaders.map(shader => () => owned?.deleteShader(shader)),
                () => { if (ownedBuffer) owned?.deleteBuffer(ownedBuffer); },
                () => { if (ownedProgram) owned?.deleteProgram(ownedProgram); },
                () => { owned?.getExtension("WEBGL_lose_context")?.loseContext(); }
            ];
            shaders.length = 0;
            gl = null;
            buffer = null;
            program = null;
        }
        const failures: unknown[] = [];
        const retry: Array<() => void> = [];
        try {
            for (const task of cleanupTasks) {
                try { task(); } catch (error) { failures.push(error); retry.push(task); }
            }
            cleanupTasks = retry;
        } finally { cleaning = false; }
        if (failures.length) throw new AggregateError(failures, "Shader layer cleanup failed.");
    }
    function fail(error: unknown) {
        if (closed) return;
        let failure = error;
        try { cleanup(); } catch (cleanupError) { failure = new AggregateError([error, cleanupError], "Shader layer failed."); }
        try { options.onFallback?.(failure); } catch { /* Cosmetic failure must not escape into the dashboard. */ }
    }
    function lost(event: Event) {
        // Do not restore automatically: use CSS until the next renderer mount.
        event.preventDefault();
        fail(new Error("WebGL context lost."));
    }
    function compile(type: number, source: string): WebGLShader {
        const shader = gl!.createShader(type);
        if (!shader) throw new Error("Could not allocate shader.");
        shaders.push(shader);
        gl!.shaderSource(shader, source);
        gl!.compileShader(shader);
        if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) throw new Error("Shader compilation failed.");
        return shader;
    }
    let position = -1;
    let resolution: WebGLUniformLocation | null = null;
    let time: WebGLUniformLocation | null = null;
    let mouse: WebGLUniformLocation | null = null;
    function draw(now: number) {
        frame = null;
        if (closed || context.signal.aborted || doc.hidden || !gl) return;
        try {
            if (!context.root.contains(host)) throw new Error("Shader host detached.");
            if (gl.isContextLost()) throw new Error("WebGL context lost.");
            const rect = !ultra || geometryDirty || !cachedRect ? host.getBoundingClientRect() : cachedRect;
            cachedRect = rect;
            geometryDirty = false;
            const [width, height] = (ultra ? ultraFramebuffer : boundedFramebuffer)(rect.width, rect.height, win!.devicePixelRatio, maxDimension);
            if (!width || !height) { lastTime = null; return; }
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            if (!context.reducedMotion && lastTime !== null) elapsed += Math.min(100, Math.max(0, now - lastTime)) / 1000;
            lastTime = now;
            gl.viewport(0, 0, width, height);
            gl.useProgram(program);
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.enableVertexAttribArray(position);
            gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
            gl.uniform2f(resolution, width, height);
            gl.uniform1f(time, elapsed);
            gl.uniform2f(mouse, context.reducedMotion ? 0.5 : pointer[0], context.reducedMotion ? 0.5 : pointer[1]);
            beforeDraw?.({ rect, width, height, elapsed });
            gl.drawArrays(gl.TRIANGLES, 0, 6);
            if (!context.reducedMotion) schedule();
        } catch (error) { fail(error); }
    }
    function schedule() {
        if (closed || context.signal.aborted || doc.hidden || frame !== null) return;
        frame = win!.requestAnimationFrame(draw);
    }
    function invalidate() { geometryDirty = true; schedule(); }
    function visibility() { if (doc.hidden) stopFrame(); else invalidate(); }
    function onLeave() { pointer[0] = pointer[1] = .5; }
    function onPointer(event: PointerEvent) {
        if (context.reducedMotion) return;
        const rect = host.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        pointer[0] = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
        pointer[1] = Math.max(0, Math.min(1, 1 - (event.clientY - rect.top) / rect.height));
    }

    context.defer(cleanup);
    try {
        gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false,
            preserveDrawingBuffer: false, premultipliedAlpha: true,
            powerPreference: ultra ? "high-performance" : "low-power", failIfMajorPerformanceCaveat: true });
        if (!gl) throw new Error("WebGL unavailable.");
        maxDimension = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
        const vertex = compile(gl.VERTEX_SHADER, VERTEX_SOURCE);
        const fragment = compile(gl.FRAGMENT_SHADER, options.fragmentSource);
        program = gl.createProgram();
        if (!program) throw new Error("Could not allocate shader program.");
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Shader link failed.");
        position = gl.getAttribLocation(program, "a_position");
        if (position < 0) throw new Error("Shader position attribute missing.");
        resolution = gl.getUniformLocation(program, "u_resolution");
        time = gl.getUniformLocation(program, "u_time");
        mouse = gl.getUniformLocation(program, "u_pointer");
        buffer = gl.createBuffer();
        if (!buffer) throw new Error("Could not allocate shader buffer.");
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
        canvas.addEventListener("webglcontextlost", lost);
        doc.addEventListener("visibilitychange", visibility);
        win.addEventListener("resize", invalidate);
        if (!context.reducedMotion) {
            host.addEventListener("pointermove", onPointer, { passive: true });
            if (ultra) host.addEventListener("pointerleave", onLeave);
        }
        if (typeof ResizeObserver !== "undefined") {
            observer = new ResizeObserver(invalidate);
            observer.observe(host);
        }
        if (closed || context.signal.aborted) return;
        beforeDraw = options.setup?.(gl, program, invalidate, dispose => extensionDisposers.push(dispose));
        host.appendChild(canvas);
        schedule();
    } catch (error) { fail(error); }
}
