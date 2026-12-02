// Screen-space height proxy for the Default Ultra material. This is not a
// scene depth buffer: only owned, visible UI geometry contributes. Values
// are normalized virtual heights and are independent of CSS stacking order.
const LAYERS = [
    [".quest-ui-card", 0.16],
    [".quest-ui-default-status-product,.quest-ui-dashboard-actionbar-primary,.quest-ui-dashboard-actionbar-destinations,.quest-ui-dashboard-notification-island,.quest-ui-dashboard-filter-control", 0.34],
    [".quest-ui-artwork,.quest-ui-progress-ring", 0.40],
    [".quest-ui-summary-chip,.quest-ui-version-chip,.quest-ui-product-update-chip,.quest-ui-card-action,.quest-ui-card-open-quest,.quest-ui-orion-icon-button,.quest-ui-dashboard-primary-action,.quest-ui-dashboard-boost-source-tag,.quest-ui-dashboard-orb-balance", 0.56]
] as const;

export function intersects(a: DOMRectReadOnly, b: DOMRectReadOnly): boolean {
    return a.width > 0 && a.height > 0 && a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
}

/** One synchronous paint only: never keep DOM geometry across invalidations. */
export function createGlassPaintSnapshot(root: HTMLElement) {
    const win = root.ownerDocument.defaultView!;
    const bounds = new Map<Element, DOMRectReadOnly>();
    const styles = new Map<Element, CSSStyleDeclaration>();
    const cards = new Map<Element, Element | null>();
    function rect(node: Element) {
        let value = bounds.get(node);
        if (!value) { value = node.getBoundingClientRect(); bounds.set(node, value); }
        return value;
    }
    function style(node: Element) {
        let value = styles.get(node);
        if (!value) { value = win.getComputedStyle(node); styles.set(node, value); }
        return value;
    }
    function card(node: Element) {
        if (!cards.has(node)) cards.set(node, node.closest(".quest-ui-card"));
        return cards.get(node)!;
    }
    const list = root.querySelector(".quest-ui-dashboard-content");
    return { rect, style, card, list: list ? rect(list) : undefined };
}
export function paintGlassDepth(root: HTMLElement, rect: DOMRectReadOnly, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, width: number, height: number, snapshot = createGlassPaintSnapshot(root)) {
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(width / rect.width, 0, 0, height / rect.height, 0, 0);
    const { list } = snapshot;
    for (const [selector, level] of LAYERS) {
        const byte = Math.round(level * 255).toString(16).padStart(2, "0");
        ctx.fillStyle = "#" + byte.repeat(3);
        for (const node of root.querySelectorAll<HTMLElement>(selector)) {
            const bounds = snapshot.rect(node);
            if (!intersects(bounds, rect)) continue;
            const card = snapshot.card(node);
            if (card && list && !intersects(bounds, list)) continue;
            const style = snapshot.style(node);
            if (style.visibility !== "visible" || style.display === "none" || Number(style.opacity) <= 0) continue;
            const x = bounds.left - rect.left, y = bounds.top - rect.top;
            const w = bounds.width, h = bounds.height;
            const rawRadius = style.borderTopLeftRadius;
            const value = Number.parseFloat(rawRadius) || 0;
            const radius = Math.max(0, Math.min(w / 2, h / 2, rawRadius.endsWith("%") ? Math.min(w, h) * value / 100 : value));
            ctx.save();
            if (card && list) {
                ctx.beginPath();
                ctx.rect(list.left - rect.left, list.top - rect.top, list.width, list.height);
                ctx.clip();
            }
            ctx.beginPath();
            if (node.classList.contains("quest-ui-progress-ring")) {
                ctx.ellipse(x + w / 2, y + h / 2, w * 0.43, h * 0.43, 0, 0, 2 * Math.PI);
            } else ctx.roundRect(x, y, w, h, radius);
            ctx.fill();
            ctx.restore();
        }
    }
}

/** Only an observed transition on an existing card triggers a light pulse.
 * Initial mounts, reordering, filtering and expired transitions do not. */
export function glassPulseTransition(previous: string, current: string): boolean {
    const state = (classes: string) => classes.split(/\s+/).find(value =>
        /^quest-ui-card-(available|in-progress|claimable|claimed)$/.test(value));
    const before = state(previous), after = state(current);
    return !!before && (
        before === "quest-ui-card-available" && (after === "quest-ui-card-in-progress" || after === "quest-ui-card-claimable")
        || before === "quest-ui-card-in-progress" && after === "quest-ui-card-claimable"
        || before === "quest-ui-card-claimable" && after === "quest-ui-card-claimed"
    );
}
