export type DashboardNoticeTone = "info" | "success" | "warning" | "error";

export interface DashboardNotice {
    id: number;
    tone: DashboardNoticeTone;
    text: string;
}

const listeners = new Set<() => void>();
let currentNotice: DashboardNotice | null = null;
let noticeId = 0;
let clearTimer: ReturnType<typeof setTimeout> | null = null;
let acceptingNotices = false;

function notify(): void {
    for (const listener of [...listeners]) {
        if (listeners.has(listener)) try { listener(); } catch { /* A view cannot interrupt the notice lifecycle. */ }
    }
}

export function getDashboardNotice(): DashboardNotice | null {
    return currentNotice;
}

export function subscribeDashboardNotice(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function startDashboardNotices(): void {
    acceptingNotices = true;
}

export function resetDashboardNotices(): void {
    acceptingNotices = false;
    if (clearTimer != null) {
        clearTimeout(clearTimer);
        clearTimer = null;
    }
    if (currentNotice == null) return;
    currentNotice = null;
    notify();
}

export function pushDashboardNotice({
    tone = "info",
    text,
    duration = 2600
}: {
    tone?: DashboardNoticeTone;
    text: string;
    duration?: number;
}): void {
    if (!acceptingNotices) return;
    if (clearTimer != null) clearTimeout(clearTimer);
    clearTimer = null;

    const notice: DashboardNotice = {
        id: ++noticeId,
        tone,
        text: text.trim().slice(0, 160)
    };
    currentNotice = notice;
    // Publish only after timer ownership is established. A synchronous listener
    // may replace or reset the notice during notification.
    if (duration > 0) {
        const handle = setTimeout(() => {
            if (clearTimer !== handle || currentNotice !== notice) return;
            clearTimer = null;
            currentNotice = null;
            notify();
        }, duration);
        clearTimer = handle;
    }
    notify();
}
