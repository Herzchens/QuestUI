export interface Flake {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    airborne: boolean;
    phase: number;
    clearBelow?: number;
}

export interface Drift {
    x: number;
    y: number;
    width: number;
    height: number;
    depth: Float32Array;
    cap: number;
    inset: number;
    inList: boolean;
}

export function lip(d: Drift, x: number) {
    const edge = Math.min(x, d.width - x);
    const radius = d.inset;
    return edge >= radius ? 0 : radius - Math.sqrt(Math.max(0, edge * (2 * radius - edge)));
}

export function createDepth(width: number, cap: number) {
    const values = new Float32Array(Math.max(3, Math.ceil(width / 3)));
    const phase = Math.random() * 8;
    for (let i = 0; i < values.length; i++) {
        values[i] = cap * (.42 + .11 * Math.sin(i * .45 + phase) + .09 * Math.cos(i * .14) + .19 * Math.random());
    }
    return values;
}

export function deposit(d: Drift, i: number, amount: number) {
    const a = d.depth;
    const before = a[i];
    const ceiling = d.cap * (.78 + .14 * Math.sin(i * .36) + .07 * Math.cos(i * 1.74));
    if (before >= ceiling) return false;
    a[i] = Math.min(ceiling, before + amount);
    for (const j of [i - 1, i + 1]) {
        if (j < 0 || j >= a.length) continue;
        const spill = Math.max(0, (a[i] - a[j] - 1.7) * .5);
        a[i] -= spill;
        a[j] += spill;
    }
    return true;
}

export function advance(f: Flake, dt: number, wind: number) {
    f.phase += dt * 1.8;
    f.vx += (wind + 9 * Math.sin(f.phase) - f.vx) * (1 - Math.exp(-dt * (f.airborne ? 2.9 : 1.6)));
    const terminal = f.airborne ? 190 : 22 + f.size * 22;
    f.vy = Math.min(terminal, f.vy + (f.airborne ? 540 : 75) * dt);
    f.x += dt * f.vx;
    f.y += dt * f.vy;
}

/** Distance to a pointer segment catches fast swipes even between input samples. */
export function sweep(d: Drift, x: number, y: number, dx: number, dy: number, elapsed: number, flakes: Flake[]) {
    const length2 = dx * dx + dy * dy;
    const speed = Math.sqrt(length2) / elapsed;
    if (speed < 100 || length2 === 0) return false;
    const radius = Math.min(30, 7 + speed * .018);
    if (d.y < Math.min(y, y - dy) - radius - d.inset || d.y > Math.max(y, y - dy) + radius + d.cap) return false;
    let moved = false;
    const step = d.width / d.depth.length;
    const first = Math.max(0, Math.floor((Math.min(x, x - dx) - radius - d.x) / step));
    const last = Math.min(d.depth.length, Math.ceil((Math.max(x, x - dx) + radius - d.x) / step));
    for (let i = first; i < last; i++) {
        const local = (i + .5) * step;
        const px = d.x + local;
        const py = d.y + lip(d, local) - d.depth[i] * .5;
        const t = Math.min(1, Math.max(0, ((x - px) * dx + (y - py) * dy) / length2));
        const distance = Math.hypot(x - t * dx - px, y - t * dy - py);
        if (distance >= radius || d.depth[i] < .25) continue;
        const amount = d.depth[i] * Math.min(1, speed / 620) * (1 - distance / radius);
        // Pack adjacent samples into one visible clump. Never clear snow without
        // a corresponding particle, even during sustained high-speed sweeps.
        if (amount < .05) continue;
        const tail = flakes[flakes.length - 1];
        const merge = tail && Math.abs(tail.x - px) < 8 && Math.abs(tail.y - py) < 4 && tail.size < 2.5;
        if (!merge && flakes.length >= 420) break;
        d.depth[i] -= amount;
        moved = true;
        const area = amount * step / Math.PI;
        if (merge) {
            tail.size = Math.sqrt(tail.size * tail.size + area);
            continue;
        }
        const gain = Math.min(1, 1150 / speed);
        flakes.push({ x: px, y: py, size: Math.sqrt(area), airborne: true,
            vx: dx / elapsed * gain * (.15 + .28 * Math.random()) + Math.random() * 65 - 32,
            clearBelow: speed > 620 && Math.random() < .78 ? d.y + d.inset : undefined,
            vy: Math.min(-40, dy / elapsed * gain * .1 - 45 - Math.random() * 115), phase: i });
    }
    return moved;
}
