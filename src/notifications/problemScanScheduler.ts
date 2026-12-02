/** Coalesce Event Log changes without letting a busy stream postpone every scan.
 * A quiet burst gets an early read and a persistence-settled read. Changes after
 * the early read keep the settle window alive, at most once per settle interval.
 * No timer remains after the final quiet window or explicit cancellation. */
export function createProblemScanScheduler<T>(
    scan: () => void,
    setTimer: (callback: () => void, delay: number) => T,
    clearTimer: (timer: T) => void,
    initialDelay: number,
    settleDelay: number
) {
    let first: T | null = null;
    let settle: T | null = null;
    let dirty = false;

    function armSettle() {
        const handle = setTimer(() => {
            if (settle !== handle) return;
            settle = null;
            const followUp = dirty;
            dirty = false;
            // Establish ownership before invoking the callback, which may
            // synchronously cause another Event Log change.
            if (followUp) armSettle();
            scan();
        }, settleDelay);
        settle = handle;
    }

    return {
        request() {
            if (settle !== null) {
                if (first === null) dirty = true;
                return;
            }
            const handle = setTimer(() => {
                if (first !== handle) return;
                first = null;
                scan();
            }, initialDelay);
            first = handle;
            armSettle();
        },
        cancel() {
            if (first !== null) clearTimer(first);
            if (settle !== null) clearTimer(settle);
            first = null;
            settle = null;
            dirty = false;
        }
    };
}
