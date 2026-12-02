/** One bounded, session-owned module worker per artwork pipeline.
 * Source is bundled local code, never derived from remote/user input.
 * Undefined means unsupported or failed: retain the original path. */
export function createOffscreenWorker<Input, Output>(source: string, capacity: number) {
    if (!Number.isSafeInteger(capacity) || capacity < 1) throw new RangeError("Invalid artwork worker capacity.");
    type Job = { finish(value: Output | undefined): void; cancelled: boolean; };
    const pending = new Map<number, Job>();
    let worker: Worker | undefined, url: string | undefined;
    let idle: ReturnType<typeof setTimeout> | undefined, nextId = 0, disabled = false;
    function clearIdle() { if (idle !== undefined) clearTimeout(idle); idle = undefined; }
    function destroy() {
        clearIdle();
        const previous = worker; worker = undefined;
        const previousUrl = url; url = undefined;
        // Always settle every outstanding request, even if a browser
        // resource has already been disposed by the host.
        if (previous) {
            previous.onmessage = previous.onerror = previous.onmessageerror = null;
            try { previous.terminate(); } catch { /* Already unavailable. */ }
        }
        try { if (previousUrl !== undefined) URL.revokeObjectURL(previousUrl); }
        catch { /* Host teardown may have invalidated the URL API. */ }
        finally { for (const job of [...pending.values()]) job.finish(undefined); }
    }
    function failed() { disabled = true; destroy(); }
    function available() {
        return !disabled && typeof Worker === "function" && typeof OffscreenCanvas === "function"
            && typeof URL.createObjectURL === "function";
    }
    function acquire(): Worker | undefined {
        if (worker) return worker;
        if (!available()) return;
        try {
            url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
            const current = new Worker(url, { type: "module", name: "QuestUI artwork" });
            worker = current;
            current.onmessage = (event: MessageEvent<{ id: number; value?: Output }>) => {
                if (worker !== current) return;
                const reply = event.data;
                if (!reply || !Number.isSafeInteger(reply.id)) { failed(); return; }
                pending.get(reply.id)?.finish(reply.value);
            };
            current.onerror = event => { event.preventDefault(); if (worker === current) failed(); };
            current.onmessageerror = () => { if (worker === current) failed(); };
            return current;
        } catch { failed(); }
    }
    function request(input: Input, signal: AbortSignal, transfer: Transferable[] = []): Promise<Output | undefined> {
        if (signal.aborted || pending.size >= capacity) return Promise.resolve(undefined);
        const current = acquire();
        if (!current) return Promise.resolve(undefined);
        clearIdle();
        return new Promise(resolve => {
            const id = ++nextId;
            const abort = () => {
                const job = pending.get(id);
                if (!job || job.cancelled) return;
                job.cancelled = true;
                resolve(undefined);
                // Keep a canceled job's slot until the worker acknowledges it,
                // otherwise rapid scrolling could enqueue unbounded bitmap work.
                if ([...pending.values()].every(item => item.cancelled)) destroy();
            };
            const timeout = setTimeout(() => { if (worker === current) failed(); else finish(undefined); }, 1800);
            function finish(value: Output | undefined) {
                if (!pending.delete(id)) return;
                clearTimeout(timeout);
                signal.removeEventListener("abort", abort);
                resolve(signal.aborted ? undefined : value);
                if (!pending.size && worker) idle = setTimeout(destroy, 1000);
            }
            pending.set(id, { finish, cancelled: false });
            signal.addEventListener("abort", abort, { once: true });
            if (signal.aborted) return abort();
            try { current.postMessage({ id, input }, transfer); }
            catch { failed(); }
        });
    }
    return { request, available, stop() { destroy(); disabled = false; } };
}
