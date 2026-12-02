import type { ThemeRenderContext } from "../../rendering";

// Pure signed-distance lens map. Only geometry is encoded, never screen
// pixels. The center is neutral; the rounded edge samples inward.
export function glassDisplacementMap(width: number, height: number, radius: number) {
    if (![width, height, radius].every(Number.isFinite) || width <= 0 || height <= 0) throw Error("Invalid glass geometry.");
    const scale = Math.min(1, 512 / Math.max(width, height));
    const w = Math.max(1, Math.ceil(width * scale)), h = Math.max(1, Math.ceil(height * scale));
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    const band = Math.min(12, width / 2, height / 2);
    const pixels = new Uint8ClampedArray(w * h * 4);
    const sd = (x: number, y: number) => {
        const qx = Math.abs(x) - width / 2 + r, qy = Math.abs(y) - height / 2 + r;
        return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const px = (x + .5) * width / w - width / 2, py = (y + .5) * height / h - height / 2;
        const d = sd(px, py), t = Math.max(0, Math.min(1, 1 + d / band));
        const weight = t * t * (3 - 2 * t);
        const dx = sd(px + .5, py) - sd(px - .5, py), dy = sd(px, py + .5) - sd(px, py - .5);
        const length = Math.max(.001, Math.hypot(dx, dy));
        const i = (y * w + x) * 4;
        pixels[i] = 127.5 - 120 * dx / length * weight;
        pixels[i + 1] = 127.5 - 120 * dy / length * weight;
        pixels[i + 2] = 128;
        pixels[i + 3] = 255;
    }
    return { width: w, height: h, pixels };
}

let sequence = 0;
const NS = "http://www.w3.org/2000/svg";
/** Deliberate non-persistent runtime preview. CSS.supports proves syntax only;
 * do not automatically enable an unverified Electron compositor effect.
 * Only the decorative edge owns a backdrop filter, never a popout root. */
export function mountRefractionPreview(context: ThemeRenderContext) {
    const root = context.root, doc = root.ownerDocument, win = doc.defaultView;
    if (!win || context.signal.aborted) return;
    const flag = "data-questui-ultra-refraction-preview";
    let overlay: HTMLDivElement | undefined, svg: SVGSVGElement | undefined;
    let lastGeometry = "", pending: number | null = null;
    function clear() {
        overlay?.remove(); svg?.remove();
        overlay = undefined; svg = undefined; lastGeometry = "";
    }
    function update() {
        pending = null;
        if (context.signal.aborted) return;
        if (root.getAttribute(flag) !== "true") {
            clear(); root.dataset.questuiUltraRefraction = "off"; return;
        }
        if (!win!.CSS.supports("backdrop-filter", 'url("#questui-refraction-probe")')) {
            clear(); root.dataset.questuiUltraRefraction = "unsupported"; return;
        }
        const rect = root.getBoundingClientRect();
        if (rect.width < 32 || rect.height < 32) { clear(); return; }
        const radius = Number.parseFloat(win!.getComputedStyle(root).borderTopLeftRadius) || 18;
        const key = [rect.width, rect.height, radius].map(n => n.toFixed(1)).join(":");
        if (key === lastGeometry) return;
        clear();
        try {
            const map = glassDisplacementMap(rect.width, rect.height, radius);
            const canvas = doc.createElement("canvas");
            canvas.width = map.width; canvas.height = map.height;
            const ctx = canvas.getContext("2d");
            if (!ctx) throw Error("Refraction map unavailable.");
            const image = ctx.createImageData(map.width, map.height);
            image.data.set(map.pixels); ctx.putImageData(image, 0, 0);
            const uri = canvas.toDataURL("image/png");
            canvas.width = canvas.height = 1;
            if (!uri.startsWith("data:image/png")) throw Error("Refraction map encoding failed.");
            let id: string;
            do { id = "questui-ultra-refraction-" + (++sequence); } while (doc.getElementById(id));
            svg = doc.createElementNS(NS, "svg");
            svg.setAttribute("class", "quest-ui-default-cover-glass");
            svg.setAttribute("aria-hidden", "true");
            svg.style.cssText = "position:absolute;width:0;height:0;pointer-events:none;overflow:hidden;";
            const filter = doc.createElementNS(NS, "filter");
            filter.setAttribute("id", id);
            filter.setAttribute("filterUnits", "userSpaceOnUse");
            filter.setAttribute("primitiveUnits", "userSpaceOnUse");
            filter.setAttribute("color-interpolation-filters", "sRGB");
            const bounds = { x: "0", y: "0", width: String(rect.width), height: String(rect.height) };
            const field = doc.createElementNS(NS, "feImage");
            field.setAttribute("href", uri);
            field.setAttribute("preserveAspectRatio", "none");
            field.setAttribute("result", "lens");
            const displacement = doc.createElementNS(NS, "feDisplacementMap");
            displacement.setAttribute("in", "SourceGraphic");
            displacement.setAttribute("in2", "lens");
            displacement.setAttribute("scale", "12");
            displacement.setAttribute("xChannelSelector", "R");
            displacement.setAttribute("yChannelSelector", "G");
            for (const [name, value] of Object.entries(bounds)) {
                filter.setAttribute(name, value); field.setAttribute(name, value); displacement.setAttribute(name, value);
            }
            filter.append(field, displacement); svg.append(filter);
            overlay = doc.createElement("div");
            overlay.className = "quest-ui-default-cover-glass quest-ui-default-refraction-edge";
            overlay.setAttribute("aria-hidden", "true");
            overlay.style.cssText = "position:absolute;inset:0;z-index:39;pointer-events:none;border-radius:inherit;box-sizing:border-box;padding:12px;";
            overlay.style.backdropFilter = 'url("#' + id + '")';
            root.append(svg, overlay);
            lastGeometry = key;
            root.dataset.questuiUltraRefraction = "preview";
        } catch {
            clear(); root.dataset.questuiUltraRefraction = "unavailable";
        }
    }
    function schedule() {
        if (pending === null && !context.signal.aborted) pending = win!.requestAnimationFrame(update);
    }
    const mutation = new MutationObserver(schedule);
    const resize = new ResizeObserver(() => { if (root.getAttribute(flag) === "true") schedule(); });
    context.defer(() => {
        mutation.disconnect(); resize.disconnect();
        if (pending !== null) win.cancelAnimationFrame(pending);
        clear(); root.removeAttribute(flag); delete root.dataset.questuiUltraRefraction;
    });
    mutation.observe(root, { attributes: true, attributeFilter: [flag] });
    resize.observe(root);
    root.dataset.questuiUltraRefraction = "off";
    if (root.getAttribute(flag) === "true") schedule();
}
