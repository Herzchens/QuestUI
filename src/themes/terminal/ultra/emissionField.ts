import { CRT_FIELD_INTERVAL, capturePhosphorTail, crtFieldSize, encodeLinearEmission, encodePhosphorTail } from "./phosphor";

const TEXT = ".quest-ui-dashboard-display-title > strong,.quest-ui-card-title,.quest-ui-card-status,.quest-ui-card-progress-current,.quest-ui-card-expiry,.quest-ui-default-status-name,.quest-ui-summary-chip-count,.quest-ui-summary-chip-label,.quest-ui-version-chip";
const DOTS = ".quest-ui-card-status-dot,.quest-ui-summary-chip-dot,.quest-ui-orion-status-dot,.quest-ui-dashboard-notification-unread-dot,.quest-ui-achievement-progress-segments > .is-filled";
const CONTROLS = ".quest-ui-card-action-enroll,.quest-ui-card-action-claim,.quest-ui-card-action-view-code,.quest-ui-orion-icon-button,.quest-ui-dashboard-boost-source-tag,.quest-ui-dashboard-orb-balance,.quest-ui-dashboard-notification-island,.quest-ui-dashboard-primary-action";
const ARTWORK = ".quest-ui-terminal-panorama > img,.quest-ui-artwork-image";
const PATHS = ".quest-ui-progress-ring:not(.quest-ui-progress-expired) :is(.quest-ui-progress-value,.quest-ui-progress-state-ring)";
const SOURCES = [TEXT, DOTS, CONTROLS, ARTWORK, PATHS].join(",");
const MAX_SOURCES = 768;
const OVERLAY = ".quest-ui-terminal-crt,.quest-ui-terminal-signal-band";

function intersects(a: DOMRectReadOnly, b: DOMRectReadOnly): boolean {
    return a.width > 0 && a.height > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function opacity(style: CSSStyleDeclaration): number {
    const value = Number(style.opacity);
    return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

function localRaster(image: HTMLImageElement): boolean {
    const src = image.currentSrc || image.src;
    return image.complete && src.startsWith("data:image/png;base64,") && src.length <= 1_048_576
        && image.naturalWidth > 0 && image.naturalHeight > 0 && image.naturalWidth <= 896 && image.naturalHeight <= 128;
}

/** Only known, visible QuestUI emitters enter the field. DOM remains the real
 * text, geometry, accessibility and action surface. No screen capture, remote
 * image upload, new image requests, persistent history or Quest-store reads. */
export function createTerminalEmission(root: HTMLElement, invalidate: () => void, defer: (dispose: () => void) => void, reduced: boolean) {
    const doc = root.ownerDocument, win = doc.defaultView!;
    const canvas = doc.createElement("canvas");
    const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
    if (!ctx) throw Error("Could not allocate Terminal emission field.");
    let current = new Uint8Array(0), history = new Uint8Array(0), retained = new Float32Array(0);
    let width = 0, height = 0, dirty = true, reset = true, closed = false;
    let sampledAt = -Infinity, historyAt = 0, transitionUntil = 0, hasResidual = false;
    const mark = () => { if (!closed) { dirty = true; invalidate(); } };
    const clearHistory = () => { reset = true; mark(); };
    defer(() => {
        closed = true;
        current = new Uint8Array(0);
        history = new Uint8Array(0);
        retained = new Float32Array(0);
        canvas.width = canvas.height = 1;
    });
    const isOverlay = (node: Node) => node instanceof Element && !!node.closest(OVERLAY);
    const mutations = new MutationObserver(records => {
        if (records.some(record => {
            if (isOverlay(record.target)) return false;
            if (record.type !== "childList") return true;
            return [...record.addedNodes, ...record.removedNodes].some(node => !isOverlay(node));
        })) mark();
    });
    defer(() => mutations.disconnect());
    mutations.observe(root, {
        subtree: true, childList: true, characterData: true, attributes: true,
        attributeFilter: ["class", "style", "src", "d", "stroke-dashoffset", "disabled", "aria-disabled", "hidden"]
    });
    for (const type of ["scroll", "load", "pointerover", "pointerout", "focusin", "focusout", "transitionend", "transitioncancel"] as const) {
        root.addEventListener(type, mark, true);
        defer(() => root.removeEventListener(type, mark, true));
    }
    // Follow the live geometry of expanding controls during their short
    // transitions, rather than leaving a light source at its old position.
    const onTransition = (event: TransitionEvent) => {
        if (reduced || !(event.target instanceof Element)
            || !event.target.closest(".quest-ui-dashboard-notification-island,.quest-ui-card,.quest-ui-dashboard-actionbar")) return;
        if (!/^(?:width|height|max-width|min-width|opacity|transform|color|background-color|padding|padding-left|padding-right)$/.test(event.propertyName)) return;
        transitionUntil = Math.max(transitionUntil, (Number.isFinite(sampledAt) ? sampledAt : 0) + .8);
        mark();
    };
    root.addEventListener("transitionrun", onTransition, true);
    defer(() => root.removeEventListener("transitionrun", onTransition, true));
    doc.addEventListener("visibilitychange", clearHistory);
    defer(() => doc.removeEventListener("visibilitychange", clearHistory));
    const resize = new ResizeObserver(mark);
    defer(() => resize.disconnect());
    resize.observe(root);

    function paint(rect: DOMRectReadOnly, elapsed: number): boolean {
        if (closed || rect.width <= 0 || rect.height <= 0) return false;
        const [w, h] = crtFieldSize(rect.width, rect.height);
        if (!w || !h) return false;
        const resized = w !== width || h !== height;
        if (!dirty && !resized && (reduced || elapsed >= transitionUntil)) return false;
        if (!reduced && !reset && !resized && elapsed - sampledAt < CRT_FIELD_INTERVAL) return false;
        dirty = false;
        if (resized) {
            width = canvas.width = w; height = canvas.height = h;
            current = new Uint8Array(w * h * 4); history = new Uint8Array(w * h * 4);
            retained = new Float32Array(w * h * 4);
            reset = true;
        }
        if (reset || reduced) retained.fill(0);
        else capturePhosphorTail(retained, current, elapsed - historyAt);
        historyAt = sampledAt = elapsed;
        reset = false;
        ctx!.setTransform(1, 0, 0, 1, 0, 0);
        ctx!.globalAlpha = 1;
        ctx!.globalCompositeOperation = "source-over";
        ctx!.fillStyle = "black";
        ctx!.fillRect(0, 0, w, h);
        ctx!.setTransform(w / rect.width, 0, 0, h / rect.height, 0, 0);
        ctx!.globalCompositeOperation = "lighter";
        const list = root.querySelector(".quest-ui-dashboard-content")?.getBoundingClientRect();
        // A scrollable catalogue may contain hundreds of offscreen emitters.
        // Inspect geometry only on dirty frames and cap actual painting work.
        const cardOpacity = new Map<Element, number>();
        let painted = 0;
        for (const node of root.querySelectorAll<HTMLElement | SVGElement>(SOURCES)) {
            if (painted >= MAX_SOURCES) break;
            const card = node.closest(".quest-ui-card");
            if (card && !cardOpacity.has(card)) {
                const cardBounds = card.getBoundingClientRect();
                const visible = intersects(cardBounds, rect) && (!list || intersects(cardBounds, list));
                cardOpacity.set(card, visible ? opacity(win.getComputedStyle(card)) : 0);
            }
            if (card && cardOpacity.get(card)! <= .01) continue;
            const bounds = node.getBoundingClientRect();
            if (!intersects(bounds, rect) || (card && list && !intersects(bounds, list))) continue;
            const style = win.getComputedStyle(node);
            if (style.display === "none" || style.visibility !== "visible") continue;
            const alpha = opacity(style) * (card ? cardOpacity.get(card)! : 1);
            if (alpha <= .01) continue;
            const x = bounds.left - rect.left, y = bounds.top - rect.top;
            const bw = bounds.width, bh = bounds.height;
            ctx!.save();
            if (card && list) {
                ctx!.beginPath();
                ctx!.rect(list.left - rect.left, list.top - rect.top, list.width, list.height);
                ctx!.clip();
            }
            ctx!.beginPath(); ctx!.rect(x, y, bw, bh); ctx!.clip();
            const disabled = !!node.closest(":disabled,[aria-disabled=true]");
            const focused = node.matches(":hover,:focus-visible") && !disabled;
            const gain = alpha * (disabled ? .16 : focused && !reduced ? 1 : .72);
            ctx!.globalAlpha = gain;
            if (node.matches(ARTWORK)) {
                if (node instanceof HTMLImageElement && localRaster(node)) {
                    ctx!.globalAlpha = gain * (node.closest(".quest-ui-terminal-panorama") ? .30 : .62);
                    ctx!.imageSmoothingEnabled = false;
                    ctx!.drawImage(node, x, y, bw, bh);
                }
            } else if (node.matches(PATHS) && node instanceof SVGPathElement) {
                // Terminal's ring is a filled stepped path, not a circular dash.
                const svg = node.ownerSVGElement;
                const vb = svg?.viewBox.baseVal;
                const box = svg?.getBoundingClientRect();
                const d = node.getAttribute("d");
                if (vb && box && vb.width > 0 && vb.height > 0 && d && d.length <= 16000) {
                    ctx!.translate(box.left - rect.left, box.top - rect.top);
                    ctx!.scale(box.width / vb.width, box.height / vb.height);
                    ctx!.translate(-vb.x, -vb.y);
                    const path = new Path2D(d);
                    ctx!.fillStyle = style.fill;
                    if (style.fill !== "none") ctx!.fill(path);
                    if (style.stroke !== "none") {
                        ctx!.strokeStyle = style.stroke;
                        ctx!.lineWidth = Number.parseFloat(style.strokeWidth) || 1;
                        ctx!.stroke(path);
                    }
                }
            } else if (node.matches(TEXT)) {
                // Draw only explicitly owned, visible labels, bounded and clipped.
                const text = (node.textContent ?? "").trim().slice(0, 120);
                if (text) {
                    ctx!.fillStyle = style.color;
                    ctx!.font = [style.fontWeight, style.fontSize, style.fontFamily].join(" ");
                    ctx!.textBaseline = "middle";
                    ctx!.fillText(text, x, y + bh * .5, bw);
                }
            } else if (node.matches(DOTS)) {
                ctx!.fillStyle = style.backgroundColor;
                ctx!.fillRect(x, y, bw, bh);
            } else {
                // A narrow frame emits, not the entire dark button rectangle.
                ctx!.strokeStyle = style.color;
                ctx!.globalAlpha = gain * .55;
                ctx!.lineWidth = Math.min(2, Math.max(1, bh * .075));
                ctx!.strokeRect(x + 1, y + 1, Math.max(0, bw - 2), Math.max(0, bh - 2));
            }
            ctx!.restore();
            painted++;
        }
        encodeLinearEmission(ctx!.getImageData(0, 0, w, h).data, current);
        hasResidual = encodePhosphorTail(retained, current, history);
        return true;
    }
    return {
        paint, mark, clearHistory,
        get width() { return width; }, get height() { return height; },
        get current() { return current; }, get history() { return history; },
        get historyAt() { return historyAt; }, get hasResidual() { return hasResidual; }
    };
}
