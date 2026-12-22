import assert from "node:assert/strict";
import { graphicsRootClasses, graphicsQualityPolicy } from "../../src/graphics/policy";
import { surfaceGraphicsOptions, surfaceThemeClasses } from "../../src/themes/rootClasses";
import { createThemeRendering, mountThemeSurface } from "../../src/themes/rendering";

const themes = ["default", "liquid-glass", "obsidian", "sakura", "terminal", "origami", "christmas", "custom-fixture"];
const preferences = ["light", "0", "1", "2", "3", "4", "4:reduced"];
for (const id of themes) for (const preference of preferences) for (const system of [false, true]) {
    for (const [home, name] of [[false, "quest-ui-dashboard-shell"], [false, "quest-ui-ultra-secondary"], [false, "quest-ui-card"], [true, "quest-ui-ultra-secondary"]] as const) {
        const [ultra, distinguishLight] = surfaceGraphicsOptions(id, home, [name]);
        assert.equal(ultra, !home && !id.startsWith("custom") && name !== "quest-ui-card");
        assert.equal(distinguishLight, id === "obsidian" || id === "christmas");
        const classes = graphicsRootClasses(preference, system, ultra);
        const root = surfaceThemeClasses(id, home, classes, [name]);
        assert.equal(root.includes("quest-ui-quality-ultra"), ultra && preference.startsWith("4"));
        assert.equal(root.includes("quest-ui-home-surface"), home);
        if (home) assert.ok(!root.includes("quest-ui-ultra-secondary"));
        if (system || preference === "light") assert.ok(root.includes("quest-ui-reduced-motion"));
    }
}
const frames = new Map<number, FrameRequestCallback>();
let next = 0;
const win = { requestAnimationFrame(cb: FrameRequestCallback) { frames.set(++next, cb); return next; }, cancelAnimationFrame(id: number) { frames.delete(id); } };
const element = { isConnected: true, ownerDocument: { defaultView: win } };
const root = element as unknown as HTMLElement;
const rendering = createThemeRendering(error => { throw error; });
let acquired = 0, released = 0, current = true;
const renderer = ({ defer }: Parameters<Parameters<typeof rendering.attach>[0]>[0]) => { acquired++; defer(() => released++); };
const tick = () => { const pending = [...frames.values()]; frames.clear(); for (const cb of pending) cb(0); };
const context = { root, surface: "dashboard" as const, graphics: graphicsQualityPolicy("4", true), reducedMotion: false };
rendering.start();
const cancel = mountThemeSurface(rendering, renderer, context, () => current);
assert.equal(acquired, 0); tick(); assert.equal(acquired, 0); cancel?.(); tick(); assert.equal(acquired, 0);
mountThemeSurface(rendering, renderer, context, () => current); tick(); current = false; tick(); assert.equal(acquired, 0);
current = true; mountThemeSurface(rendering, renderer, context, () => current); tick(); rendering.clear(); tick(); assert.equal(acquired, 0);
const close = mountThemeSurface(rendering, renderer, context, () => current); tick(); tick(); assert.equal(acquired, 1); close?.(); assert.equal(released, 1);
mountThemeSurface(rendering, renderer, { ...context, graphics: graphicsQualityPolicy("3") }, () => current); assert.equal(acquired, 2); rendering.stop(); assert.equal(released, 2); assert.equal(frames.size, 0);
console.log("Shared graphics surface matrix, deferred mounting, cancellation and resource ownership PASS");
