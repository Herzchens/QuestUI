import { showToast } from "./toast";

let open: (() => void) | undefined;
const active = new Set<Notification>();
export function bindAlerts(callback?: () => void) {
    open = callback;
    if (!open) {
        for (const alert of active) alert.close();
        active.clear();
    }
}
export function openQuestDashboard() {
    open?.();
    return !!open;
}
export function showNotification({ title, body, onClick }: { title: string; body: string; onClick?: () => void; }) {
    if (!open) return;
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
            const item = new Notification(title, { body });
            active.add(item);
            item.onclose = () => active.delete(item);
            item.onclick = () => { if (open) onClick?.(); item.close(); };
            return;
        } catch {}
    }
    showToast({ text: title + " · " + body });
}
