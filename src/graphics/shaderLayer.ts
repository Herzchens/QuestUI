import type { ThemeRenderContext } from "../themes/rendering";
import { createGraphicsDiagnostics } from "./performance";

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
export interface AuxiliaryShader { readonly vertex: string; readonly fragment: string; }
export type PreparedShader = (fragment: string, vertex: string) => WebGLProgram | undefined;
interface ShaderLayerOptions {
    /** Required theme-owned passes linked together with the primary program. */
    readonly auxiliaryShaders?: readonly AuxiliaryShader[];
    readonly fragmentSource: string;
    readonly profile?: "ultra";
    readonly api?: "webgl2";
    readonly validateFrames?: boolean;
    /** Optional cadence for animation-only frames; invalidations still repaint immediately. */
    readonly animationFps?: number;
    /** Optional theme-owned activity predicate. A false result sleeps until invalidated. */
    readonly shouldAnimate?: () => boolean;
    readonly suspendWhen?: MediaQueryList;
    readonly canvasClass?: string;
    readonly onFallback?: (error: unknown) => void;
    readonly onReady?: () => void;
    readonly onDetached?: () => void;
    readonly setup?: (gl: WebGLRenderingContext, program: WebGLProgram, invalidate: () => void, defer: (dispose: () => void) => void, prepared: PreparedShader) => (frame: ShaderFrame) => void;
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
    let compileFrame: number | null = null;
    let parallel: { COMPLETION_STATUS_KHR: number } | null = null;
    let closed = false;
    let cleaning = false;
    let cleanupTasks: Array<() => void> | undefined;
    let observer: ResizeObserver | undefined;
    let program: WebGLProgram | null = null;
    let buffer: WebGLBuffer | null = null;
    const shaders: WebGLShader[] = [];
    const vertexCache = new Map<string, WebGLShader>();
    const auxiliary: Array<AuxiliaryShader & { program: WebGLProgram }> = [];
    const pointer = [0.5, 0.5];
    const pointerTarget = [0.5, 0.5];
    let pendingPointer: readonly [number, number] | undefined;
    let elapsed = 0, lastTime: number | null = null;
    let cachedRect: DOMRectReadOnly | undefined;
    let geometryDirty = true;
    let maxDimension = 0;
    let beforeDraw: ((frame: ShaderFrame) => void) | undefined;
    let ready = false, lastValidation = -Infinity;
    const extensionDisposers: Array<() => void> = [];
    const ultra = options.profile === "ultra";
    const diagnostics = createGraphicsDiagnostics(host, options.canvasClass ?? "shader");
    const fps=options.animationFps;
    const interval=typeof fps==="number"&&Number.isFinite(fps)&&fps>0?1000/Math.min(240,fps):0;
    let nextDrawAt=0;

    function stopFrame() {
        if (frame !== null) win!.cancelAnimationFrame(frame);
        frame = null;
        lastTime = null;
        nextDrawAt = 0;
        pendingPointer = undefined;
        diagnostics?.reset();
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
                () => diagnostics?.close(),
                () => { if (compileFrame !== null) win!.cancelAnimationFrame(compileFrame); compileFrame = null; },
                () => observer?.disconnect(),
                () => win!.removeEventListener("resize", invalidate),
                () => host.removeEventListener("pointerleave", onLeave),
                ...extensionDisposers.splice(0).reverse(),
                () => options.suspendWhen?.removeEventListener("change", visibility),
                () => doc.removeEventListener("visibilitychange", visibility),
                () => host.removeEventListener("pointermove", onPointer),
                () => canvas.removeEventListener("webglcontextlost", lost),
                () => canvas.remove(),
                ...shaders.map(shader => () => owned?.deleteShader(shader)),
                () => { if (ownedBuffer) owned?.deleteBuffer(ownedBuffer); },
                ...auxiliary.splice(0).map(({program}) => () => owned?.deleteProgram(program)),
                () => { if (ownedProgram) owned?.deleteProgram(ownedProgram); },
                () => { owned?.getExtension("WEBGL_lose_context")?.loseContext(); }
            ];
            shaders.length = 0;
            vertexCache.clear();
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
    function deferExtension(dispose: () => void) {
        if (!closed) { extensionDisposers.push(dispose); return; }
        // setup may synchronously invalidate its own surface. Resources
        // acquired after that boundary must not enter a dead cleanup list.
        try { dispose(); }
        catch (error) {
            context.defer(dispose);
            throw error;
        }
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
        const cached = type === gl!.VERTEX_SHADER ? vertexCache.get(source) : undefined;
        if (cached) return cached;
        const shader = gl!.createShader(type);
        if (!shader) throw new Error("Could not allocate shader.");
        shaders.push(shader);
        gl!.shaderSource(shader, source);
        gl!.compileShader(shader);
        if (!parallel && !gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
            const diagnostic = gl!.getShaderInfoLog(shader);
            throw new Error("Shader compilation failed" + (diagnostic ? ": " + diagnostic : "."));
        }
        if (type === gl!.VERTEX_SHADER) vertexCache.set(source, shader);
        return shader;
    }
    let position = -1;
    let resolution: WebGLUniformLocation | null = null;
    let time: WebGLUniformLocation | null = null;
    let mouse: WebGLUniformLocation | null = null;
    function draw(now: number) {
        frame = null;
        if (closed || context.signal.aborted || doc.hidden || options.suspendWhen?.matches || !gl) return;
        try {
            if (!context.root.contains(host) || (options.validateFrames && !host.isConnected)) {
                if(!options.onDetached)throw new Error("Shader host detached.");
                try { cleanup(); }
                catch(error) { options.onFallback?.(error);return; }
                options.onDetached();return;
            }
            if (gl.isContextLost()) throw new Error("WebGL context lost.");
            const invalidated=geometryDirty;
            if(!context.reducedMotion&&interval&&!invalidated&&lastTime!==null&&now+.25<nextDrawAt){
                schedule();return;
            }
            const began = diagnostics?.begin();
            // Mouse input is sampled once per rendered frame rather than
            // forcing layout on every high-polling-rate pointer event.
            const rect = !ultra || geometryDirty || !cachedRect || pendingPointer ? host.getBoundingClientRect() : cachedRect;
            cachedRect = rect;
            geometryDirty = false;
            const [width, height] = (ultra ? ultraFramebuffer : boundedFramebuffer)(rect.width, rect.height, win!.devicePixelRatio, maxDimension);
            if (!width || !height) { lastTime = null; return; }
            if (pendingPointer) {
                const target = ultra ? pointerTarget : pointer;
                target[0] = Math.max(0, Math.min(1, (pendingPointer[0] - rect.left) / rect.width));
                target[1] = Math.max(0, Math.min(1, 1 - (pendingPointer[1] - rect.top) / rect.height));
                pendingPointer = undefined;
            }
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            const delta = lastTime === null ? 0 : Math.min(100, Math.max(0, now - lastTime));
            if (!context.reducedMotion) {
                elapsed += delta / 1000;
                if (ultra && mouse !== null) {
                    const blend = 1 - Math.exp(-delta / 85);
                    pointer[0] += (pointerTarget[0] - pointer[0]) * blend;
                    pointer[1] += (pointerTarget[1] - pointer[1]) * blend;
                }
            }
            if(interval){
                // Carry fractional cadence across 144/240 Hz refreshes.
                nextDrawAt=invalidated||lastTime===null||now-nextDrawAt>interval?now+interval:nextDrawAt+interval;
            }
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
            if (closed || context.signal.aborted || !gl) return;
            gl.drawArrays(gl.TRIANGLES, 0, 6);
            if ((!ready && options.onReady) || (options.validateFrames && now-lastValidation>=1000)) {
                const error=gl.getError();lastValidation=now;
                if(error!==gl.NO_ERROR)throw new Error("Shader frame failed (WebGL error "+error+").");
                if(!ready){ready=true;options.onReady?.();}
            }
            if (closed || context.signal.aborted) return;
            if (began !== undefined) diagnostics?.frame(now, began);
            if (!context.reducedMotion && (options.shouldAnimate?.() ?? true)) schedule();
            else { lastTime=null; nextDrawAt=0; }
        } catch (error) { fail(error); }
    }
    function schedule() {
        if (closed || context.signal.aborted || doc.hidden || options.suspendWhen?.matches || frame !== null) return;
        frame = win!.requestAnimationFrame(draw);
    }
    function invalidate() { geometryDirty = true; schedule(); }
    function visibility() { if (doc.hidden || options.suspendWhen?.matches) stopFrame(); else invalidate(); }
    function onLeave() { pendingPointer = undefined; pointerTarget[0] = pointerTarget[1] = .5; }
    function onPointer(event: PointerEvent) {
        if (context.reducedMotion) return;
        pendingPointer = [event.clientX, event.clientY];
    }

    context.defer(cleanup);
    try {
        const attributes: WebGLContextAttributes = { alpha: true, antialias: false, depth: false, stencil: false,
            preserveDrawingBuffer: false, premultipliedAlpha: true,
            powerPreference: ultra ? "high-performance" : "low-power", failIfMajorPerformanceCaveat: true };
        gl = options.api === "webgl2" ? canvas.getContext("webgl2", attributes) : canvas.getContext("webgl", attributes);
        if (!gl) throw new Error("WebGL unavailable.");
        maxDimension = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
        if (ultra) {
            const extension = gl.getExtension("KHR_parallel_shader_compile");
            if (extension && typeof extension.COMPLETION_STATUS_KHR === "number") parallel = extension;
        }
        canvas.addEventListener("webglcontextlost", lost);
        const vertex = compile(gl.VERTEX_SHADER, options.api === "webgl2"
            ? "#version 300 es\nin vec2 a_position; void main(){gl_Position=vec4(a_position,0.0,1.0);}" : VERTEX_SOURCE);
        const fragment = compile(gl.FRAGMENT_SHADER, options.fragmentSource);
        program = gl.createProgram();
        if (!program) throw new Error("Could not allocate shader program.");
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        if (options.api === "webgl2") gl.bindAttribLocation(program, 0, "a_position");
        gl.linkProgram(program);
        for (const spec of options.auxiliaryShaders ?? []) {
            const linked = gl.createProgram();
            if (!linked) throw Error("Could not allocate auxiliary shader program.");
            auxiliary.push({ ...spec, program: linked });
            gl.attachShader(linked, compile(gl.VERTEX_SHADER, spec.vertex));
            gl.attachShader(linked, compile(gl.FRAGMENT_SHADER, spec.fragment));
            if (options.api === "webgl2") gl.bindAttribLocation(linked, 0, "a_position");
            gl.linkProgram(linked);
        }
        const finishLink = () => {
            compileFrame = null;
            if (closed || context.signal.aborted || !gl || !program) return;
            try {
                if (!context.root.contains(host) || (options.validateFrames && !host.isConnected)) {
                    cleanup(); options.onDetached?.(); return;
                }
                if (parallel && [program, ...auxiliary.map(pass => pass.program)].some(pass => !gl!.getProgramParameter(pass, parallel!.COMPLETION_STATUS_KHR))) {
                    compileFrame = win.requestAnimationFrame(finishLink); return;
                }
                if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                    const failedShader = parallel && shaders.find(shader => !gl!.getShaderParameter(shader, gl!.COMPILE_STATUS));
                    const diagnostic = failedShader ? gl.getShaderInfoLog(failedShader) : gl.getProgramInfoLog(program);
                    throw new Error("Shader link failed" + (diagnostic ? ": " + diagnostic : "."));
                }
                for (const pass of auxiliary) {
                    if (!gl.getProgramParameter(pass.program, gl.LINK_STATUS))
                        throw Error("Auxiliary shader link failed: " + (gl.getProgramInfoLog(pass.program) ?? ""));
                }
                position = gl.getAttribLocation(program, "a_position");
                if (position < 0) throw new Error("Shader position attribute missing.");
                resolution = gl.getUniformLocation(program, "u_resolution");
                time = gl.getUniformLocation(program, "u_time");
                mouse = gl.getUniformLocation(program, "u_pointer");
                buffer = gl.createBuffer();
                if (!buffer) throw new Error("Could not allocate shader buffer.");
                gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
                gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);
                doc.addEventListener("visibilitychange", visibility);
                options.suspendWhen?.addEventListener("change", visibility);
                win.addEventListener("resize", invalidate);
                if (!context.reducedMotion && mouse !== null) {
                    host.addEventListener("pointermove", onPointer, { passive: true });
                    if (ultra) host.addEventListener("pointerleave", onLeave);
                }
                if (typeof ResizeObserver !== "undefined") {
                    observer = new ResizeObserver(invalidate);
                    observer.observe(host);
                }
                if (closed || context.signal.aborted) return;
                beforeDraw = options.setup?.(gl, program, invalidate, deferExtension,
                    (fragment, vertex) => auxiliary.find(pass => pass.fragment === fragment && pass.vertex === vertex)?.program);
                if (closed || context.signal.aborted) return;
                host.appendChild(canvas);
                schedule();
            } catch (error) { fail(error); }
        };
        if (parallel) compileFrame = win.requestAnimationFrame(finishLink);
        else finishLink();
    } catch (error) { fail(error); }
}
