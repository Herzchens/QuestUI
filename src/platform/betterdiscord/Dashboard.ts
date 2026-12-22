import { OFF } from "./session";
import { record } from "./events";
import { QuestDashboardShell } from "../../dashboard/QuestDashboardShell";
import { DASHBOARD_THEMES } from "../../themes/registry";
import { usePreferences } from "./controls";
import { dashboardContext } from "./dashboardHost";
import { react, themeContext } from "./cardHost";
import type { PreviewSnapshot } from "./readHost";

export function Dashboard({ close, anchor, bottom, snapshot, refresh }: {
    close(): void; anchor?: HTMLElement; bottom?: boolean; snapshot: PreviewSnapshot; refresh(): void;
}) {
    const R = react();
    const e = R.createElement;
    const { id } = usePreferences();
    const dialog = R.useRef<HTMLDialogElement>(null);
    const status = snapshot !== OFF && snapshot.kind === "unavailable" ? snapshot.reason : null;
    R.useEffect(() => {
        if (status) record("catalogue.unavailable", "Quest catalogue unavailable", status, "warning");
    }, [status]);
    const theme = DASHBOARD_THEMES.find(t => t.id === id) ?? DASHBOARD_THEMES[0];
    const css = R.useMemo(() => "@scope (.quest-ui-bd) {\n" + theme.styles.join("\n") + "\n:scope, :scope * { font-family: 'JetBrains Mono', ui-monospace, monospace !important; }" + "\n.quest-ui-dashboard-shell :is(.quest-ui-orb-glyph,.quest-ui-dashboard-orb-icon) { filter: brightness(0) invert(1) !important; }\n}", [theme]);
    R.useLayoutEffect(() => {
        const el = dialog.current!;
        el.show();
        const place = () => {
            const rect = anchor?.isConnected ? anchor.getBoundingClientRect() : null;
            const x = bottom ? rect?.left ?? 8 : (rect?.right ?? innerWidth) - el.offsetWidth;
            const y = bottom ? (rect?.top ?? innerHeight) - el.offsetHeight - 6 : (rect?.bottom ?? 0) + 6;
            el.style.left = Math.max(6, Math.min(x, innerWidth - el.offsetWidth - 6)) + "px";
            el.style.top = Math.max(6, Math.min(y, innerHeight - el.offsetHeight - 6)) + "px";
        };
        const outside = (ev: Event) => {
            if (!el.contains(ev.target as Node) && !anchor?.contains(ev.target as Node)) close();
        };
        const escape = (ev: KeyboardEvent) => {
            if (ev.key !== "Escape" || ev.defaultPrevented || el.querySelector(":popover-open")) return;
            ev.preventDefault();
            ev.stopPropagation();
            close();
            anchor?.querySelector<HTMLElement>('button,[role="button"]')?.focus();
        };
        place();
        const resize = new ResizeObserver(place);
        resize.observe(el);
        window.addEventListener("resize", place);
        document.addEventListener("keydown", escape, true);
        document.addEventListener("pointerdown", outside, true);
        return () => {
            resize.disconnect();
            window.removeEventListener("resize", place);
            document.removeEventListener("keydown", escape, true);
            document.removeEventListener("pointerdown", outside, true);
            el.close();
        };
    }, [anchor, bottom, close]);
    return e("dialog", { className: "quest-ui-bd", ref: dialog, "aria-label": "Quest Dashboard",
        style: { margin: 0, inset: "auto", position: "fixed", zIndex: 10001, background: "transparent", font: "inherit", color: "var(--text-normal)",
            padding: 0, border: 0, width: "fit-content", maxWidth: "calc(100vw - 12px)", maxHeight: "calc(100vh - 12px)", overflow: "visible" } },
        e("style", null, css),
        e(dashboardContext().Provider, { value: { snapshot, refresh } },
            e(themeContext().Provider, { value: id }, e(QuestDashboardShell, { closePopout: close }))));
}
