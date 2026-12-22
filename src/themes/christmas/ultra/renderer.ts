import type { ThemeRenderer } from "../../rendering";
import { advance, createDepth, deposit, type Drift, type Flake, lip, sweep } from "./snow";

const surfaces = [
    ".quest-ui-card", ".quest-ui-default-status-product", ".quest-ui-summary-chip",
    ".quest-ui-orion-icon-button", ".quest-ui-claim-all-button", ".quest-ui-dashboard-filter-control",
    ".quest-ui-dashboard-palette-button", ".quest-ui-dashboard-orb-balance", ".quest-ui-dashboard-actionbar-destinations",
    ".quest-ui-dashboard-notification-island", ".quest-ui-dashboard-boost-source-tag"
].join(",");

function readPalette(style: CSSStyleDeclaration) {
    return {
        crest: style.getPropertyValue("--quest-ui-christmas-crest").trim(),
        snow: style.getPropertyValue("--quest-ui-christmas-snow").trim(),
        ice: style.getPropertyValue("--quest-ui-christmas-ice").trim(),
        base: style.getPropertyValue("--quest-ui-christmas-base").trim(),
        shadow: style.getPropertyValue("--quest-ui-christmas-shadow").trim(),
        frost: style.getPropertyValue("--quest-ui-christmas-frost").trim(),
        warm: style.getPropertyValue("--quest-ui-christmas-warm").trim(),
        edge: style.getPropertyValue("--quest-ui-christmas-edge").trim(),
        shine: style.getPropertyValue("--quest-ui-christmas-shine").trim(),
        glass: style.getPropertyValue("--quest-ui-christmas-glass").trim(),
        dust: style.getPropertyValue("--quest-ui-christmas-dust").trim(),
        spray: style.getPropertyValue("--quest-ui-christmas-spray").trim(),
        near: style.getPropertyValue("--quest-ui-christmas-near").trim(),
        far: style.getPropertyValue("--quest-ui-christmas-far").trim(),
    };
}

function paintDrift(ctx: CanvasRenderingContext2D, d: Drift, palette: ReturnType<typeof readPalette>) {
    const { x, y, depth, width } = d;
    const step = width / depth.length;
    const shade = ctx.createLinearGradient(0, y - d.cap, 0, y + 2);
    shade.addColorStop(0, palette.crest);
    shade.addColorStop(.56, palette.snow);
    shade.addColorStop(.85, palette.ice);
    shade.addColorStop(1, palette.base);
    ctx.beginPath();
    for (let i = 0; i < depth.length; i++) {
        const p = (i + .5) * step;
        ctx.lineTo(x + p, y + lip(d, p) - depth[i]);
    }
    for (let i = depth.length - 1; i >= 0; i--) {
        const p = (i + .5) * step;
        ctx.lineTo(x + p, y + lip(d, p) + Math.min(depth[i] * .65, 1.8 + Math.sin(i * 2.3) * .8 + Math.cos(i * .63) * .6));
    }
    ctx.closePath();
    ctx.fillStyle = shade;
    ctx.shadowColor = palette.shadow;
    ctx.shadowBlur = 2;
    ctx.shadowOffsetY = 1.5;
    ctx.fill();
    ctx.shadowBlur = ctx.shadowOffsetY = 0;
    ctx.shadowColor = "transparent";
    ctx.fillStyle = palette.frost;
    for (let i = 0; i < depth.length; i++) {
        if (depth[i] < .35) continue;
        const p = (i + .5) * step;
        ctx.fillRect(x + p - .8, y + lip(d, p) - depth[i] - .45, 1.6, 1);
        if (i % 3 === 0) ctx.fillRect(x + p, y + lip(d, p) + .2, 1, 1);
    }
}

export const renderChristmasUltra: ThemeRenderer = ({ root, surface, reducedMotion, defer }) => {
    const doc = root.ownerDocument;
    const win = doc.defaultView;
    if (!win || surface !== "dashboard" || reducedMotion || !root.classList.contains("quest-ui-dashboard-shell")) return;
    const contrast = win.matchMedia("(forced-colors: active)");
    const canvas = doc.createElement("canvas");
    canvas.className = "quest-ui-christmas-weather";
    canvas.setAttribute("aria-hidden", "true");
    const cache = doc.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const snow = cache.getContext("2d");
    if (!ctx || !snow) return;
    const palette = readPalette(win.getComputedStyle(root));
    if (!palette.crest) return;
    // The two halves of each raised thread catch light from opposite sides.
    // Bake one repeatable strip per dashboard, then sample it under the moving light.
    const strip = doc.createElement("canvas");
    strip.width = 320;
    strip.height = 6;
    const relief = strip.getContext("2d");
    if (relief) {
        for (let i = 0; i < strip.width; i++) {
            const falloff = Math.pow(Math.sin(Math.PI * i / strip.width), 3);
            const normal = Math.sin(i * Math.PI * 2 / 3);
            relief.globalAlpha = falloff * (.45 + .5 * Math.abs(normal));
            relief.fillStyle = normal > 0 ? palette.shine : palette.shadow;
            relief.fillRect(i, 1, 1, 1.5);
            relief.fillStyle = normal < 0 ? palette.shine : palette.shadow;
            relief.fillRect(i, 2.5, 1, 1.5);
        }
    }
    const layers = new WeakMap<Element, Float32Array>();
    const flakes: Flake[] = [];
    const edges: Drift[] = [];
    const globes: Array<{ x: number; y: number; r: number; claimed: boolean; }> = [];
    let width = 0, height = 0, scale = 1;
    let clipTop = 0, clipBottom = 0;
    let dirty = true, repaint = true, visible = true, stopped = false;
    let frame = 0, last = 0, lastPaint = 0;
    let island: Element | null = null;
    const spray: Flake[] = [];
    let px = -1, py = 0, stamp = 0, angle = 0, velocity = 0;
    const header = root.querySelector<HTMLElement>(".quest-ui-dashboard-topbar");
    const list = root.querySelector(".quest-ui-dashboard-content");
    let pointerBox: DOMRect | undefined;

    function snowDepth(el: Element, bell: boolean, w: number, cap: number) {
        let depth = layers.get(el);
        if (bell && depth && depth.length !== Math.ceil(w / 3)) {
            // Only the right side extends. Do not reseed snow during a transition.
            const resized = new Float32Array(Math.ceil(w / 3));
            resized.set(depth.subarray(0, resized.length));
            depth = resized;
            layers.set(el, depth);
        } else if (!depth || Math.abs(depth.length * 3 - w) > 6) {
            depth = createDepth(w, cap);
            layers.set(el, depth);
        }
        return depth;
    }
    function measure() {
        const box = root.getBoundingClientRect();
        pointerBox = box;
        const sx = root.offsetWidth / (box.width || 1);
        const sy = root.offsetHeight / (box.height || 1);
        const ratio = Math.min(win!.devicePixelRatio || 1, 1.5);
        if (width !== root.clientWidth || height !== root.clientHeight || ratio !== scale) {
            width = root.clientWidth;
            height = root.clientHeight;
            scale = ratio;
            canvas.width = cache.width = Math.round(width * scale);
            canvas.height = cache.height = Math.round(height * scale);
            ctx!.setTransform(scale, 0, 0, scale, 0, 0);
            snow!.setTransform(scale, 0, 0, scale, 0, 0);
        }
        const current = root.querySelector(".quest-ui-dashboard-notification-island");
        if (current !== island) {
            if (island) size.unobserve(island);
            island = current;
            if (island) size.observe(island);
        }
        const bounds = list?.getBoundingClientRect();
        clipTop = bounds ? (bounds.top - box.top) * sy - root.clientTop : 0;
        clipBottom = bounds ? (bounds.bottom - box.top) * sy - root.clientTop : height;
        edges.length = globes.length = 0;
        function measureEdge(el: Element) {
            const b = el.getBoundingClientRect();
            const card = el.classList.contains("quest-ui-card");
            if (b.width < 10 || b.height < 8 || b.bottom < box.top || b.top > box.bottom) return;
            const bell = el.classList.contains("quest-ui-dashboard-notification-island");
            const cut = el.matches(".quest-ui-orion-icon-button,.quest-ui-claim-all-button,.quest-ui-dashboard-filter-control");
            function edgePosition() {
                const trim = bell ? 6 : cut ? 8 : card ? 0 : 2;
                const x = trim + (b.left - box.left) * sx - root.clientLeft;
                const y = (bell ? 5 : cut ? 2 : 0) + (b.top - box.top) * sy - root.clientTop;
                return { trim, x, y };
            }
            const { trim, x, y } = edgePosition();

            const w = b.width * sx - trim * 2;
            if (w < 6) return;
            if (card && (y + b.height * sy < clipTop || y >= clipBottom)) return;
            function measureGlobe() {
                const ring = card && el.querySelector(".quest-ui-progress-ring");
                if (ring) {
                    const g = ring.getBoundingClientRect();
                    const cy = (g.top + g.height / 2 - box.top) * sy - root.clientTop;
                    if (cy > clipTop && cy < clipBottom) globes.push({
                        x: (g.left + g.width / 2 - box.left) * sx - root.clientLeft, y: cy,
                        r: g.width * sx / 2, claimed: !!ring.querySelector(".quest-ui-progress-state-icon")
                    });
                }
            }
            measureGlobe();
            if (card && y < clipTop) return;
            const cap = card ? 10 : Math.min(6, b.height * sy * .16);
            const depth = snowDepth(el, bell, w, cap);

            edges.push({ x, y, width: w, height: b.height * sy, cap, depth, inset: Math.min(card ? 12 : cut ? 2 : 9, w / 3), inList: card });
        }
        for (const el of root.querySelectorAll(surfaces)) measureEdge(el);
        dirty = false;
        repaint = true;
    }

    function updateSnow(now: number) {
        if (!repaint || now - lastPaint < 48 && lastPaint !== 0) return;
        snow!.clearRect(0, 0, width, height);
        for (const edge of edges) {
            if (edge.inList) {
                snow!.save();
                snow!.beginPath();
                snow!.rect(0, clipTop, width, clipBottom - clipTop);
                snow!.clip();
            }
            paintDrift(snow!, edge, palette);
            if (edge.inList) snow!.restore();
        }
        repaint = false;
        lastPaint = now;
    }

    function collide(f: Flake, previous: number) {
        if (f.vy <= 0 || (f.clearBelow != null && f.y <= f.clearBelow)) return false;
        for (const d of edges) {
            if (f.clearBelow != null && d.y <= f.clearBelow) continue;
            const p = f.x - d.x;
            if (p < 0 || p >= d.width || f.y < d.y - d.cap || previous > d.y + d.inset) continue;
            const i = Math.floor(p / d.width * d.depth.length);
            const level = d.y + lip(d, p) - d.depth[i];
            if (previous > level || f.y < level) continue;
            if (deposit(d, i, f.airborne ? f.size * f.size * .35 : f.size * .55)) repaint = true;
            return true;
        }
        return false;
    }

    function drawEdgeRelief(d: (typeof edges)[number], x: number, y: number) {
        if (d.inList && relief && d.width > 54) {
            const start = Math.max(d.x + 26, x - strip.width / 2);
            const end = Math.min(d.x + d.width - 26, x + strip.width / 2);
            if (end > start) {
                for (const row of [d.y + 1, d.y + d.height - 7]) {
                    if (row < clipTop || row + 6 > clipBottom) continue;
                    ctx!.globalAlpha = .85 / (1 + Math.abs(row - y) / 260);
                    ctx!.drawImage(strip, start - x + strip.width / 2, 0, end - start, 6, start, row, end - start, 6);
                }
                ctx!.globalAlpha = 1;
            }
        }
    }
    function drawLight(t: number, hover: number) {
        const x = width * (.48 + .33 * Math.sin(t * .42)) * (1 - hover) + px * hover;
        const y = 45 * (1 - hover) + py * hover;
        const light = ctx!.createRadialGradient(x, y, 0, x, y, 220);
        light.addColorStop(0, palette.warm);
        light.addColorStop(1, palette.edge);
        ctx!.fillStyle = light;
        ctx!.fillRect(x - 220, y - 220, 440, 440);
        for (const d of edges) {
            drawEdgeRelief(d, x, y);

            const spot = Math.max(0, 1 - Math.abs(d.y - y) / 340);
            if (spot < .02 || x < d.x - 80 || x > d.x + d.width + 80) continue;
            const left = Math.max(d.x + d.inset, x - 75);
            const right = Math.min(d.x + d.width - d.inset, x + 75);
            if (right <= left) continue;
            const shine = ctx!.createLinearGradient(x - 75, 0, x + 75, 0);
            shine.addColorStop(0, "transparent");
            shine.addColorStop(.5, palette.shine);
            shine.addColorStop(1, "transparent");
            ctx!.globalAlpha = spot;
            ctx!.fillStyle = shine;
            ctx!.fillRect(left, d.y + (d.inList ? 4 : 2), right - left, 1);
            ctx!.globalAlpha = 1;
        }
        ctx!.save();
        ctx!.beginPath();
        ctx!.rect(0, clipTop, width, Math.max(0, clipBottom - clipTop));
        ctx!.clip();
        for (const g of globes) {
            const a = Math.atan2(y - g.y, x - g.x);
            ctx!.strokeStyle = palette.glass;
            ctx!.lineWidth = 1.7;
            ctx!.beginPath();
            ctx!.arc(g.x, g.y, .84 * g.r, a - .26, a + .26);
            ctx!.stroke();
            if (g.claimed) continue;
            ctx!.fillStyle = palette.dust;
            for (let j = 0; j < 14; j++) {
                const fy = ((j * .618 + t * .19) % 1 - .5) * 1.64;
                const fx = .68 * Math.sin(j * 14 + t * .48 + angle * .09);
                const radius = fx * fx + fy * fy;
                if (radius > .68 || radius < .22) continue;
                ctx!.fillRect(g.x + fx * g.r, g.y + fy * g.r, 1.2, 1.2);
            }
        }
        ctx!.restore();
    }

    function tick(now: number) {
        frame = 0;
        if (!active()) return;
        if (last && now - last < 1000 / 32) { schedule(); return; }
        const dt = Math.min(.05, (now - (last || now - 16)) / 1000);
        last = now;
        if (dirty) { measure(); lastPaint = 0; }
        if (!width || !height) return;
        const t = now / 1000;
        const wind = 11 * Math.sin(t * .57) + 4 * Math.sin(t * 1.8);
        velocity += (wind * 1.6 - 32 * angle - 4 * velocity) * dt;
        angle = Math.max(-7, Math.min(7, angle + velocity * dt));
        header?.style.setProperty("--winter-swing", angle.toFixed(2) + "deg");
        ctx!.clearRect(0, 0, width, height);
        drawLight(t, stamp ? Math.max(0, 1 - (now - stamp) / 1250) : 0);
        const target = Math.min(220, Math.ceil(width * height / 3300));
        while (flakes.length < target) {
            const size = .5 + Math.random() ** 2 * 1.65;
            flakes.push({ x: Math.random() * width, y: Math.random() * height, size,
                vx: wind, vy: 20 + size * 20, airborne: false, phase: Math.random() * 6.28 });
        }
        drawFlakes(flakes, target, dt, wind);
        drawFlakes(spray, 0, dt, wind);
        updateSnow(now);
        ctx!.drawImage(cache, 0, 0, width, height);
        schedule();
    }

    function drawFlakes(flakes: Flake[], target: number, dt: number, wind: number) {
        for (let i = flakes.length - 1; i >= 0; i--) {
            const f = flakes[i];
            const prev = f.y;
            advance(f, dt, wind);
            if (f.y > height || f.x < -4 || f.x > width + 4 || collide(f, prev)) {
                if (f.airborne || flakes.length > target) { flakes.splice(i, 1); continue; }
                f.x = Math.random() * width;
                f.y = Math.random() < .45 ? -3 : Math.random() * height;
                continue;
            }
            ctx!.fillStyle = f.airborne ? palette.spray : f.size > 1.5 ? palette.near : palette.far;
            ctx!.beginPath();
            ctx!.arc(f.x, f.y, f.size, 0, Math.PI * 2);
            ctx!.fill();
        }
    }

    function active() {
        return !stopped && visible && !doc.hidden && !contrast.matches && root.isConnected;
    }
    function schedule() {
        if (!frame && active()) frame = win!.requestAnimationFrame(tick);
    }
    function invalidate() { dirty = true; schedule(); }
    function refresh() {
        if (frame) win!.cancelAnimationFrame(frame);
        frame = last = stamp = 0;
        if (!active()) ctx!.clearRect(0, 0, width, height);
        invalidate();
    }
    function enter() { stamp = 0; pointerBox = root.getBoundingClientRect(); }
    function move(e: PointerEvent) {
        if (!active() || e.pointerType === "touch") return;
        const b = pointerBox;
        if (!b || !b.width || !b.height) return;
        const x = (e.clientX - b.left) * root.offsetWidth / b.width - root.clientLeft;
        const y = (e.clientY - b.top) * root.offsetHeight / b.height - root.clientTop;
        const now = win!.performance.now();
        if (stamp && now - stamp < 110) {
            const elapsed = Math.max(.005, (now - stamp) / 1000);
            if (y < 95) velocity += Math.max(-15, Math.min(15, (x - px) * .31));
            for (const d of edges) if (sweep(d, x, y, x - px, y - py, elapsed, spray)) {
                repaint = true;
                lastPaint = 0;
            }
        }
        stamp = now;
        px = x;
        py = y;
    }

    const size = new win.ResizeObserver(invalidate);
    const changes = new win.MutationObserver(invalidate);
    const visibility = new win.IntersectionObserver(entries => {
        visible = entries[entries.length - 1].isIntersecting;
        refresh();
    });
    defer(() => {
        stopped = true;
        refresh();
        size.disconnect();
        changes.disconnect();
        visibility.disconnect();
        root.removeEventListener("scroll", invalidate, true);
        root.removeEventListener("pointermove", move);
        root.removeEventListener("pointerenter", enter);
        doc.removeEventListener("visibilitychange", refresh);
        contrast.removeEventListener("change", refresh);
        header?.style.removeProperty("--winter-swing");
        canvas.remove();
        strip.width = cache.width = canvas.width = 0;
    });
    root.appendChild(canvas);
    size.observe(root);
    if (list) size.observe(list);
    changes.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    visibility.observe(root);
    root.addEventListener("scroll", invalidate, { capture: true, passive: true });
    root.addEventListener("pointerenter", enter, { passive: true });
    root.addEventListener("pointermove", move, { passive: true });
    doc.addEventListener("visibilitychange", refresh);
    contrast.addEventListener("change", refresh);
    schedule();
};
