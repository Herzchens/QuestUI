/** Local opt-in diagnostics; no telemetry, account IDs, URLs or quest content.
 * RAF timestamps describe paint opportunities, not confirmed compositor output. */
export function performanceEnabled(doc: Document): boolean {
    return doc.documentElement?.dataset.questuiPerformance === "true";
}
export function dashboardOpenStart(doc: Document): number | undefined {
    return performanceEnabled(doc) ? doc.defaultView?.performance.now() : undefined;
}
function measure(perf: Performance, name: string, start: number, end: number) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return;
    // Keep User Timing entries bounded over repeated opens.
    try {
        if (perf.getEntriesByName(name, "measure").length >= 64) perf.clearMeasures(name);
        perf.measure(name, { start, end });
    } catch { /* Optional diagnostics must never affect renderer availability. */ }
}
export function observeDashboardOpen(root: HTMLElement, started: number | undefined): (() => void) | undefined {
    const win = root.ownerDocument.defaultView;
    if (!win || started === undefined || !performanceEnabled(root.ownerDocument)) return;
    const perf = win.performance;
    measure(perf, "QuestUI: dashboard mounted effect", started, perf.now());
    let closed = false;
    let id = win.requestAnimationFrame(() => {
        id = win.requestAnimationFrame(now => {
            if (!closed && root.isConnected) measure(perf, "QuestUI: dashboard paint opportunity", started, now);
        });
    });
    return () => { closed = true; win.cancelAnimationFrame(id); };
}
export function summarizeFrameSamples(intervals: readonly number[], cpu: readonly number[]) {
    const percentile = (values: readonly number[], p: number) => {
        if (!values.length) return null;
        const sorted = [...values].sort((a, b) => a - b);
        return Math.round(sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] * 100) / 100;
    };
    const sum = intervals.reduce((a, b) => a + b, 0);
    return { samples: cpu.length, fps: sum > 0 ? Math.round(intervals.length * 100000 / sum) / 100 : null,
        p95FrameMs: percentile(intervals, .95), p95CpuSubmitMs: percentile(cpu, .95) };
}
export function createGraphicsDiagnostics(root: HTMLElement, backend: string) {
    const win = root.ownerDocument.defaultView;
    if (!win || !performanceEnabled(root.ownerDocument)) return undefined;
    const perf = win.performance, start = perf.now();
    let firstSubmissionMs: number | undefined, windowStart: number | undefined, previous: number | undefined;
    const intervals: number[] = [], cpu: number[] = [];
    const round = (v: number) => Math.round(v * 100) / 100;
    function reset() { windowStart = previous = undefined; intervals.length = cpu.length = 0; }
    function frame(now: number, began: number) {
        if (!performanceEnabled(root.ownerDocument)) { reset(); delete root.dataset.questuiGraphicsStats; return; }
        const end = perf.now();
        if (firstSubmissionMs === undefined) { firstSubmissionMs = round(end - start); measure(perf, "QuestUI: renderer first submission", start, end); }
        if (previous !== undefined && now - previous > 0 && now - previous < 1000) intervals.push(now - previous);
        else if (previous !== undefined) reset();
        previous = now;
        windowStart ??= now;
        cpu.push(Math.max(0, end - began));
        if (cpu.length === 1 || now - windowStart >= 1000 || cpu.length >= 240) {
            root.dataset.questuiGraphicsStats = JSON.stringify({ backend, firstSubmissionMs,
                ...summarizeFrameSamples(intervals, cpu) });
            if (cpu.length > 1) { reset(); previous = now; windowStart = now; }
        }
    }
    return { begin: () => perf.now(), frame, reset, close() { reset(); delete root.dataset.questuiGraphicsStats; } };
}
