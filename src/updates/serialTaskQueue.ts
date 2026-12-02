/** A failure rejects its caller, not the next queued operation. */
export function createSerialTaskQueue() {
    let tail: Promise<void> = Promise.resolve();
    return function enqueue<T>(work: () => Promise<T>): Promise<T> {
        const result = tail.then(work);
        tail = result.then(() => undefined, () => undefined);
        return result;
    };
}

/** Drain all sibling probes before propagating a failure. The caller owns
 * the transaction lock; Promise.all alone can release it while siblings
 * are still reading the checkout or publishing results. */
export async function settleInspectionProbes<T extends readonly unknown[]>(probes: T): Promise<{ [K in keyof T]: Awaited<T[K]> }> {
    const results = await Promise.allSettled(probes);
    const failure = results.find(result => result.status === "rejected");
    if (failure?.status === "rejected") throw failure.reason;
    return results.map(result => (result as PromiseFulfilledResult<unknown>).value) as { [K in keyof T]: Awaited<T[K]> };
}
