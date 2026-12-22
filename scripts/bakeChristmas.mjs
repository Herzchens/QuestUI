// Offline material swatches. Run from QuestUI with Node and ffmpeg.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

let seed = 1275;
const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
const { sin, cos, exp, hypot, sqrt, PI } = Math;
const tau = 2 * PI;
const bell = x => exp(-x * x);
const swatches = [];
function tile(name, w, h, sample) {
    const pixels = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const rgba = sample((x + .5) / w, (y + .5) / h);
        rgba.forEach((v, i) => pixels[4 * (y * w + x) + i] = Math.min(255, Math.max(0, Math.round(v))));
    }
    const image = execFileSync("ffmpeg", ["-loglevel", "error", "-f", "rawvideo", "-pixel_format", "rgba",
        "-video_size", w + "x" + h, "-i", "-", "-frames:v", "1", "-quality", "94", "-f", "webp", "-"], { input: pixels });
    swatches.push('    --winter-' + name + ': url("data:image/webp;base64,' + image.toString("base64") + '");');
}

// Periodic nap. Correlate adjacent samples along the direction of brushed tufts.
const noise = Float32Array.from({ length: 512 * 512 }, () => random() - .5);
const nap = (x, y) => noise[((Math.floor(x) + 384) % 384) + 512 * ((Math.floor(y) + 384) % 384)];
tile("velvet", 384, 384, (u, v) => {
    const x = u * 384, y = v * 384;
    const wave = sin(tau * (2 * u + v) + .7 * sin(tau * (u - v)));
    const twist = .35 + wave * .65 + .32 * sin(tau * (5 * u - 3 * v));
    const strand = nap(x, y) + .65 * nap(x + twist, y - 1) + .4 * nap(x + 2 * twist, y - 2);
    const value = strand * .8 + .27 * wave + .12 * sin(tau * (3 * u - v)) + .09 * sin(14 * tau * u + twist * 4);
    return value > 0 ? [255, 209, 152, Math.round(58 * value ** 1.55 / 9) * 9] : [6, 1, 4, Math.round(-144 * value / 12) * 12];
});
tile("satin", 256, 96, (u, v) => {
    const glint = bell((v - .17 + .08 * cos(tau * u)) / .16);
    const weave = sin(tau * (u * 80 + v * 9)) + random();
    return v < .48 ? [255, 226, 178, 58 * glint + 7 * weave] : [15, 0, 4, 82 * bell((v - .7) / .21) + 9 * weave];
});

// Reflection map for a convex glass shell. Rectangular softbox and candle reflections.
tile("crystal", 192, 192, (u, v) => {
    const x = 2 * u - 1, y = 2 * v - 1, r = hypot(x, y);
    if (r > 1) return [0, 0, 0, 0];
    const z = sqrt(1 - r * r), a = Math.atan2(y, x);
    const rim = bell((r - .925) / .042);
    const spec = bell((x + .37) / .16) * bell((y + .62 - x * .42) / .13)
        + .75 * bell((x - .61) / .052) * bell((y + .37) / .12);
    const sky = bell((r - .8) / .11) * (.5 + .5 * cos(4 * a - 1.5));
    const caustic = bell((r - .82) / .08) * bell((a - 1.32) / .58);
    const light = spec + .52 * sky + .84 * caustic + .63 * rim;
    return light > .12 ? [255 - sky * 52, 238, 205 + sky * 50, 255 * light] : [9, 6, 22, 175 * (1 - z)];
});
tile("gold", 320, 100, (u, v) => {
    const n = sin(14 * u + 3 * v) + .64 * cos(26 * u - v) + .3 * sin(66 * u);
    const k = .51 + .25 * n + .35 * cos(tau * (v - .1)) + .2 * random();
    return [98 + 173 * k, 41 + 163 * k, 12 + 116 * k ** 2, 255];
});

// Raised couched gold cord. Corner stitches follow the stem tangent.
const stitches = [];
for (let i = 0; i < 19; i++) {
    const a = i / 18 * PI / 2;
    const x = 26 - 22 * cos(a), y = 26 - 22 * sin(a);
    const len = 2 + 7 * sin(2 * a) ** 2;
    stitches.push('<path d="M' + x.toFixed(2) + ' ' + y.toFixed(2) + 'l' + (len * cos(a + .33)).toFixed(2) + ' ' + (len * sin(a + .33)).toFixed(2) + '"/>');
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="288" height="288" viewBox="0 0 96 96">
<defs><linearGradient id="metal" x2=".65" y2=".8"><stop stop-color="#784020"/><stop offset=".32" stop-color="#f0b654"/><stop offset=".52" stop-color="#fff6bc"/><stop offset=".74" stop-color="#d08a35"/><stop offset="1" stop-color="#77310d"/></linearGradient>
<g id="corner" stroke="url(#metal)" stroke-linecap="round" fill="none" stroke-width="1.36">${stitches.join("")}
<path d="M4 28Q4 4 28 4M9 26Q11 18 19 19Q25 20 22 24Q19 26 19 22M26 9Q18 11 19 19M11 11Q5 11 6 6Q11 5 11 11Z"/>
<circle cx="15" cy="15" r="1.7" fill="#a32519"/></g>
<g id="quarter"><use href="#corner"/><path stroke="#985126" d="M26 4H70"/><path stroke="#ffdf91" stroke-dasharray="2 1" stroke-width=".9" d="M26 3.5H70"/><path stroke="#f6bf65" stroke-width=".8" stroke-dasharray=".8 3.2" d="M26 6H70"/></g></defs>
<use href="#quarter"/><use href="#quarter" transform="rotate(90 48 48)"/><use href="#quarter" transform="rotate(180 48 48)"/><use href="#quarter" transform="rotate(270 48 48)"/></svg>`;
swatches.push('    --winter-thread: url("data:image/svg+xml,' + encodeURIComponent(svg.replace(/\n/g, "")) + '");');
const velvet = swatches.shift().split(": ").slice(1).join(": ").slice(0, -1);
const fabric = ".quest-ui-theme-christmas:is(.quest-ui-quality-high,.quest-ui-quality-max,.quest-ui-quality-ultra):is(.quest-ui-dashboard-shell,.quest-ui-dashboard-menu-surface,.quest-ui-event-menu-surface,.quest-ui-event-surface,.quest-ui-notification-center-panel,.quest-ui-update-surface),\n.quest-ui-theme-christmas:is(.quest-ui-quality-high,.quest-ui-quality-max,.quest-ui-quality-ultra) :is(.quest-ui-card,.quest-ui-default-status-product,.quest-ui-update-product-entry,.quest-ui-update-card,.quest-ui-event-detail-meta-card,.quest-ui-notification-center-row,.quest-ui-event-row,.quest-ui-event-detail-callout) {\n    background-image: VELVET !important;\n    background-size: 378px 378px;\n}\n".replace("VELVET", velvet);
writeFileSync("src/themes/christmas/materials.css", ".quest-ui-theme-christmas {\n" + swatches.join("\n") + "\n}\n\n" + fabric);
