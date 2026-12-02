import { safeQuestArtworkUrl } from "../../../quests/presentationLogic";
import { createGlassArtworkPool } from "./artwork";
import { createGlassPaintSnapshot, glassPulseTransition, intersects, paintGlassDepth } from "./depth";

const CTA = ".quest-ui-card-action-enroll,.quest-ui-card-action-claim,.quest-ui-card-action-view-code,.quest-ui-card-open-quest";
const SOURCES = ".quest-ui-summary-chip,.quest-ui-dashboard-boost-source-tag,.quest-ui-dashboard-orb-balance,.quest-ui-card-backdrop,.quest-ui-progress-ring,.quest-ui-card-status-dot,.quest-ui-version-chip,.quest-ui-product-update-chip,.quest-ui-orion-icon-button,.quest-ui-orion-status-dot,.quest-ui-dashboard-notification-unread-dot,.quest-ui-dashboard-primary-action," + CTA;

/** Build an emissive texture from the visible shape and color of owned UI.
 * No DOM screenshot, no remote image is ever uploaded to the GL context. */
export function createGlassEmitters(root: HTMLElement, invalidate: () => void, defer: (dispose: () => void) => void, reducedMotion = false) {
    const doc = root.ownerDocument, win = doc.defaultView!;
    const field = doc.createElement("canvas");
    const ctx = field.getContext("2d", { alpha: false });
    if (!ctx) throw Error("Could not allocate glass light field.");
    const bloom = doc.createElement("canvas");
    const bloomCtx = bloom.getContext("2d", { alpha: false });
    if (!bloomCtx) throw Error("Could not allocate glass diffusion field.");
    const depth = doc.createElement("canvas");
    const depthCtx = depth.getContext("2d", { alpha: false });
    if (!depthCtx) throw Error("Could not allocate glass geometry field.");
    const pool = createGlassArtworkPool(doc);
    defer(() => pool.stop());
    const samples = new Map<string, ReturnType<typeof pool.acquire>>();
    let dirty = true, closed = false;
    let pendingPulse: Element | null = null;
    const mark = () => { if (!closed) { dirty = true; invalidate(); } };
    defer(() => { closed = true; for (const sample of samples.values()) sample.release(); samples.clear(); pendingPulse = null; field.width = field.height = bloom.width = bloom.height = depth.width = depth.height = 1; });
    const isOverlay = (node: Node) => node instanceof Element && !!node.closest(".quest-ui-default-cover-glass");
    const observer = new MutationObserver(records => {
        if (!reducedMotion) for (const record of records) {
            if (record.type === "attributes" && record.attributeName === "class" && record.target instanceof Element
                && record.target.classList.contains("quest-ui-card")
                && glassPulseTransition(record.oldValue ?? "", record.target.getAttribute("class") ?? "")) pendingPulse = record.target;
        }
        if (records.some(record => {
            if (isOverlay(record.target)) return false;
            if (record.type !== "childList") return true;
            const changed = [...record.addedNodes, ...record.removedNodes];
            return changed.some(node => !isOverlay(node));
        })) mark();
    });
    defer(() => observer.disconnect());
    observer.observe(root, { subtree: true, childList: true, attributes: true, attributeOldValue: !reducedMotion, attributeFilter: ["class", "style", "src", "stroke-dashoffset", "aria-label", "disabled", "aria-disabled"] });
    for (const type of ["scroll", "load", "focusin", "focusout", "transitionend", "transitioncancel", "animationend", "animationcancel"] as const) {
        root.addEventListener(type, mark, true);
        defer(() => root.removeEventListener(type, mark, true));
    }
    const resize = new ResizeObserver(mark);
    defer(() => resize.disconnect());
    resize.observe(root);

    function paint(rect: DOMRectReadOnly) {
        if (closed || !dirty) return false;
        dirty = false;
        // The diffuse light field is deliberately low frequency, independent
        // of the native-resolution optical surface.
        const scale = Math.min(1, 1024 / Math.max(rect.width, rect.height));
        const width = Math.max(1, Math.ceil(rect.width * scale)), height = Math.max(1, Math.ceil(rect.height * scale));
        if (field.width !== width) field.width = width;
        if (field.height !== height) field.height = height;
        ctx!.setTransform(1, 0, 0, 1, 0, 0);
        ctx!.globalCompositeOperation = "source-over";
        ctx!.globalAlpha = 1;
        ctx!.fillStyle = "black";
        ctx!.fillRect(0, 0, width, height);
        ctx!.setTransform(width / rect.width, 0, 0, height / rect.height, 0, 0);
        ctx!.globalCompositeOperation = "lighter";
        const snapshot = createGlassPaintSnapshot(root), { list } = snapshot;
        paintGlassDepth(root, rect, depth, depthCtx!, width, height, snapshot);
        const active = new Set<string>();
        for (const node of root.querySelectorAll<HTMLElement>(SOURCES)) {
            const bounds = snapshot.rect(node);
            if (!intersects(bounds, rect)) continue;
            const parentCard = snapshot.card(node), inCard = !!parentCard;
            if (inCard && list && !intersects(bounds, list)) continue;
            const style = snapshot.style(node);
            if (style.visibility === "hidden" || style.display === "none") continue;
            const artwork = node.classList.contains("quest-ui-card-backdrop");
            const ring = node.classList.contains("quest-ui-progress-ring");
            const dot = node.matches(".quest-ui-card-status-dot,.quest-ui-orion-status-dot,.quest-ui-dashboard-notification-unread-dot");
            const badge = node.classList.contains("quest-ui-dashboard-boost-source-tag");
            const orb = node.classList.contains("quest-ui-dashboard-orb-balance");
            // Prefer actual material color to white wordmarks for illuminated badges.
            const cta = node.matches(CTA);
            const disabled = !!node.closest(":disabled,[aria-disabled=true]");
            const inactiveRing = node.classList.contains("quest-ui-progress-expired");
            let color = dot || badge || cta ? style.backgroundColor : orb ? style.borderTopColor : style.color;
            let intensity = artwork ? 0.29 : ring ? 0.42 : dot ? 0.48 : badge ? 0.40 : cta ? 0.38 : 0.29;
            if (inactiveRing) continue;
            let progress = 1;
            if (artwork) {
                const img = node.querySelector("img");
                const url = safeQuestArtworkUrl(img?.currentSrc || img?.src);
                const sample = url && pool.peek(url);
                if (url && (active.has(url) || active.size < 64)) {
                    active.add(url);
                    if (!samples.has(url)) {
                        const request = pool.acquire(url);
                        samples.set(url, request);
                        void request.promise.then(() => { if (!closed && samples.get(url) === request) mark(); });
                    }
                }
                // Unknown color remains unlit until a verified sample arrives.
                if (!sample) {
                    // No invented thumbnail color: use the real semantic card
                    // accent while the CORS-safe artwork sample is unavailable.
                    const card = parentCard;
                    if (!card) continue;
                    const status = card.querySelector(".quest-ui-card-status-dot");
                    // Custom properties may retain unresolved var() tokens.
                    // Computed backgroundColor resolves them in the real card.
                    if (!status) continue;
                    color = snapshot.style(status).backgroundColor;
                    if (!color || !win.CSS.supports("color", color)) continue;
                    intensity *= 0.65;
                } else color = "color(srgb " + sample.join(" ") + ")";
            } else if (ring) {
                const arc = node.querySelector(".quest-ui-progress-value,.quest-ui-progress-state-ring");
                if (!arc) continue;
                color = snapshot.style(arc).stroke;
                if (arc.classList.contains("quest-ui-progress-value")) {
                    const offset = Number(arc.getAttribute("stroke-dashoffset"));
                    progress = Number.isFinite(offset) ? Math.max(0, Math.min(1, 1 - offset / 100)) : 0;
                }
                if (!progress) continue;
            }
            if (disabled) intensity *= 0.08;
            const x = bounds.left - rect.left, y = bounds.top - rect.top;
            const w = bounds.width, h = bounds.height;
            ctx!.save();
            if (inCard && list) {
                ctx!.beginPath();
                ctx!.rect(list.left - rect.left, list.top - rect.top, list.width, list.height);
                ctx!.clip();
            }
            const cardOpacity = parentCard ? Number(snapshot.style(parentCard).opacity) : 1;
            ctx!.globalAlpha = intensity * Math.max(0, Math.min(1, Number(style.opacity) || 0)) * Math.max(0, Math.min(1, cardOpacity));
            ctx!.fillStyle = "transparent";
            ctx!.fillStyle = color;
            ctx!.strokeStyle = ctx!.fillStyle;
            ctx!.shadowColor = ctx!.fillStyle;
            ctx!.shadowBlur = (artwork ? 22 : dot ? 12 : ring ? 15 : 12) * scale;
            ctx!.beginPath();
            if (ring) {
                ctx!.lineWidth = 5;
                // Match ProgressShape's radius (21 in a 56-unit viewBox).
                ctx!.lineCap = "round";
                ctx!.arc(x + w / 2, y + h / 2, Math.max(1, Math.min(w, h) * 21 / 56), -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
                ctx!.stroke();
            } else {
                // Existing artwork is concentrated near the left edge of the card.
                const sw = artwork ? Math.min(w * 0.38, h * 2.4) : w;
                if (artwork) {
                    // Local elliptical pool instead of a long rectangular stripe.
                    ctx!.save();
                    ctx!.translate(x + Math.min(sw * 0.30,h * 0.55), y + h * 0.50);
                    ctx!.scale(Math.max(1, sw * 0.66), Math.max(1, h * 0.64));
                    const gradient = ctx!.createRadialGradient(0, 0, 0, 0, 0, 1);
                    gradient.addColorStop(0, color);
                    gradient.addColorStop(0.16, color);
                    gradient.addColorStop(1, "transparent");
                    ctx!.fillStyle = gradient;
                    ctx!.shadowBlur = 0;
                    ctx!.fillRect(-1, -1, 2, 2);
                    ctx!.restore();
                    ctx!.restore();
                    continue;
                } else if (badge) {
                    // Read the actual computed gradient, with solid material
                    // color as fallback. CSS remains the palette owner.
                    const stops = style.backgroundImage.match(/\b(?:rgba?|color)\([^)]*\)/g);
                    if (stops?.length === 3) {
                        const gradient = ctx!.createLinearGradient(x, y, x + w, y + h);
                        gradient.addColorStop(0, stops[0]);
                        gradient.addColorStop(0.46, stops[1]);
                        gradient.addColorStop(1, stops[2]);
                        ctx!.fillStyle = gradient;
                    }
                }
                ctx!.roundRect(x, y, sw, h, Math.min(sw, h) * (artwork ? 0.16 : 0.48));
                ctx!.fill();
            }
            ctx!.restore();
        }
        for (const [url, request] of samples) if (!active.has(url)) { request.release(); samples.delete(url); }
        // Multi-scale diffusion of the actual emissive field. Work in a
        // separate canvas so convolution never feeds back into its own input.
        if (bloom.width !== width) bloom.width = width;
        if (bloom.height !== height) bloom.height = height;
        bloomCtx!.setTransform(1, 0, 0, 1, 0, 0);
        bloomCtx!.globalCompositeOperation = "source-over";
        bloomCtx!.globalAlpha = 1;
        bloomCtx!.filter = "none";
        bloomCtx!.fillStyle = "black";
        bloomCtx!.fillRect(0, 0, width, height);
        bloomCtx!.globalCompositeOperation = "lighter";
        for (const [radius, gain] of [[5, 0.42], [15, 0.32], [34, 0.15]]) {
            bloomCtx!.filter = "blur(" + radius * scale + "px)";
            bloomCtx!.globalAlpha = gain;
            bloomCtx!.drawImage(field, 0, 0);
        }
        bloomCtx!.filter = "none";
        // Avoid clipping the sum in the 8-bit emissive canvas.
        ctx!.globalAlpha = 1;
        return true;
    }
    function takePulse(rect: DOMRectReadOnly): readonly [number, number] | null {
        const card = pendingPulse;
        pendingPulse = null;
        if (closed || reducedMotion || !card || !root.contains(card)) return null;
        const node = card.querySelector(".quest-ui-card-status-dot") ?? card;
        const bounds = node.getBoundingClientRect();
        const list = root.querySelector(".quest-ui-dashboard-content")?.getBoundingClientRect();
        if (!intersects(bounds, rect) || (list && !intersects(bounds, list))) return null;
        const x = (bounds.left + bounds.width / 2 - rect.left) / rect.width;
        const y = 1 - (bounds.top + bounds.height / 2 - rect.top) / rect.height;
        return [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))];
    }
    return { field, diffusion: bloom, depth, paint, mark, takePulse };
}
