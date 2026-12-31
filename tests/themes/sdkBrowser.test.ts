import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import ts from "typescript";

// Load the exact production functions; type-only imports disappear on transpile.
function load(name: string): string {
    const source = readFileSync(new URL("../../src/themes/" + name + ".ts", import.meta.url), "utf8");
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
    });
    return "(function(){const exports={};" + outputText + ";return exports;})()";
}
const defaultStyles = ["tokens","dashboard-components","scrollbar","quest-actions","quest-reload","notifications","update-center","event-log","orion","dashboard","graphics"].map(name => readFileSync(new URL("../../src/themes/default/" + name + ".css", import.meta.url), "utf8"));
const script = `
const { createDashboardThemeController } = ${load("controller")};
const { createThemeSDK } = ${load("sdk")};
const { prepareScopedThemeCSS, scopeDashboardThemeCSS, scopeHomeThemeCSS } = ${load("scope")};
const check = (condition, message) => { if (!condition) throw Error(message); };
try {
    const root = document.getElementById("styles");
    const inside = document.getElementById("inside");
    const outside = document.getElementById("outside");
    const themeRoot = document.getElementById("theme");
    const styleKey = "questui-custom-css:custom-test";
    const controller = createDashboardThemeController([{ id:"default", label:"Default", styles:["builtin"] }], "default", {
        validate(name) { if (name !== "builtin") sdk.styles.validate(name); },
        enable(name) { if (name !== "builtin") sdk.styles.enable(name, root); },
        disable(name) { if (name !== "builtin") sdk.styles.disable(name); }
    });
    const sdk = createThemeSDK({ register: controller.registerTheme, catalogue: controller.getCatalogue,
        active: controller.getSnapshot, restore() {} },
        (id, css) => prepareScopedThemeCSS(".quest-ui-theme-" + id, css));
    controller.select("default");
    const pkg = { apiVersion:1, id:"custom-test", label:"Test",
        css:":scope { background-color: rgb(10,20,30); } .target { color: rgb(200,30,40); }" };
    for (const css of ["} body { color:red } @scope (.foo) { .target{color:red}", "   /* empty */"]) {
        let rejected = false;
        try { sdk.api.register({...pkg, css}); } catch { rejected = true; }
        check(rejected, "invalid or escaping CSS accepted");
    }
    const unregister = sdk.api.register(pkg);
    check(sdk.api.apiVersion === 1, "public SDK version changed");
    check(sdk.api.getThemes().some(theme => theme.value === pkg.id && theme.label === pkg.label), "registered theme missing from public catalogue");
    let duplicateRejected = false;
    try { sdk.api.register(pkg); } catch { duplicateRejected = true; }
    check(duplicateRejected, "duplicate registration accepted");
    check(root.children.length === 0, "registration enabled CSS before selection");
    controller.select(pkg.id);
    check(root.children.length === 1, "missing custom style node");
    check(getComputedStyle(inside).color === "rgb(200, 30, 40)", "scoped child not styled");
    check(getComputedStyle(outside).color !== "rgb(200, 30, 40)", "CSS escaped scope");
    check(getComputedStyle(themeRoot).backgroundColor === "rgb(10, 20, 30)", "scope root not styled");
    controller.stop();
    check(root.children.length === 0, "stop leaked CSS");
    controller.select(pkg.id);
    check(root.children.length === 1, "restart failed");
    unregister();
    check(root.children.length === 0 && controller.getSnapshot() === "default", "active unregister leaked CSS");
    let rejected = false;
    try { sdk.styles.validate(styleKey); } catch { rejected = true; }
    check(rejected, "style ownership not released");
    const replacement = sdk.api.register(pkg);
    unregister();
    check(sdk.api.getThemes().some(theme => theme.value === pkg.id), "stale disposer removed replacement registration");
    controller.select(pkg.id);
    check(sdk.api.getActiveTheme() === pkg.id && root.children.length === 1, "replacement not active");
    replacement();
    check(sdk.api.getActiveTheme() === "default" && root.children.length === 0, "replacement leaked style");
    // Two simultaneous surfaces, including an independently mounted portal.
    const dashboard = document.createElement("div");
    dashboard.className = "quest-ui-theme-terminal";
    const home = document.createElement("div");
    home.className = "quest-ui-theme-default quest-ui-home-surface";
    const homePortal = home.cloneNode();
    for (const surface of [dashboard, home, homePortal]) {
        surface.innerHTML = '<span class="shared">item</span>';
        document.body.append(surface);
    }
    const dashboardSheet = document.createElement("style");
    dashboardSheet.textContent = scopeDashboardThemeCSS('.shared { color: rgb(255, 0, 0); animation: same-pulse 2s infinite; } @keyframes same-pulse { to { opacity: .5; } }');
    const homeSheet = document.createElement("style");
    homeSheet.textContent = scopeHomeThemeCSS(['.shared { color: rgb(0, 0, 255); animation: same-pulse 2s infinite; }', '@keyframes same-pulse { to { opacity: .9; } }']);
    root.append(dashboardSheet, homeSheet);
    check(getComputedStyle(dashboard.firstElementChild).color === "rgb(255, 0, 0)", "Dashboard lost selected style");
    for (const surface of [home, homePortal]) {
        check(getComputedStyle(surface.firstElementChild).color === "rgb(0, 0, 255)", "Dashboard CSS leaked into Home");
        check(getComputedStyle(surface.firstElementChild).animationName === "questui-home-same-pulse", "Home animation collided");
    }
    check(getComputedStyle(dashboard.firstElementChild).animationName === "same-pulse", "Dashboard animation changed");
    dashboardSheet.textContent = scopeDashboardThemeCSS('.shared { color: rgb(0, 255, 0); }');
    check(getComputedStyle(dashboard.firstElementChild).color === "rgb(0, 255, 0)", "Dashboard switch failed");
    check(getComputedStyle(homePortal.firstElementChild).color === "rgb(0, 0, 255)", "Home portal followed Dashboard switch");
    dashboardSheet.remove(); homeSheet.remove();
    // Exercise the exact shipped CSS and actual popout root class combinations.
    const defaultSources = ${JSON.stringify(defaultStyles).replace(/</g, "\\u003c")};
    const production = document.createElement("style");
    production.textContent = defaultSources.join("\\n");
    root.append(production);
    const rootClasses = [
        ["quest-ui-notification-center-panel", "quest-ui-notification-center-header"],
        ["quest-ui-update-panel quest-ui-update-panel-v16 quest-ui-update-surface", "quest-ui-update-panel-heading"],
        ["quest-ui-event-log-panel quest-ui-event-surface", "quest-ui-event-log-header"],
        ["quest-ui-event-detail quest-ui-event-surface", "quest-ui-event-detail-header"],
        ["quest-ui-filter-list quest-ui-dashboard-menu-surface", "quest-ui-filter-list-row"],
        ["quest-ui-dashboard-choice-list quest-ui-dashboard-menu-surface", "quest-ui-dashboard-choice-row"],
        ["quest-ui-event-sort-menu quest-ui-event-menu-surface", "quest-ui-event-sort-list-title"],
        ["quest-ui-event-filter-menu quest-ui-event-menu-surface", "quest-ui-event-filter-list-section"]
    ];
    const panels = rootClasses.map(([classes, childClass]) => {
        const panel = document.createElement("div");
        panel.className = "quest-ui-theme quest-ui-theme-default quest-ui-home-surface " + classes;
        const header = document.createElement("div");
        header.className = childClass;
        header.textContent = "Title";
        panel.append(header);
        document.body.append(panel);
        return panel;
    });
    const snapshot = panel => {
        const computed = getComputedStyle(panel);
        return [computed.width, computed.paddingTop, computed.backgroundColor, computed.backgroundImage,
            computed.borderRadius, computed.color, computed.display, computed.getPropertyValue("--quest-ui-theme-panel").trim(),
            getComputedStyle(panel.firstElementChild).display];
    };
    const baseline = panels.map(snapshot);
    for (const [i, values] of baseline.entries()) {
        check(values[7] === "#111216", rootClasses[i][0] + ": unscoped baseline missing palette");
        check(values[2] !== "rgba(0, 0, 0, 0)" || values[3] !== "none", rootClasses[i][0] + ": unscoped baseline transparent");
    }
    production.textContent = scopeHomeThemeCSS(defaultSources);
    for (const [i, panel] of panels.entries()) {
        check(JSON.stringify(snapshot(panel)) === JSON.stringify(baseline[i]), rootClasses[i][0] + ": scoped root differs from shipped Default: " + JSON.stringify(snapshot(panel)));
        panel.remove();
    }
    const selectorFixture = document.createElement("style");
    selectorFixture.textContent = scopeHomeThemeCSS(['.shared:is(.a,.b), .shared[data-copy="a,b"]::before { color: rgb(1, 2, 3); content: "test"; } @media (min-width: 1px) { .shared.a { padding: 5px; } }']);
    root.append(selectorFixture);
    for (const surface of [home, dashboard]) {
        surface.firstElementChild.className = "shared a";
        surface.firstElementChild.dataset.copy = "a,b";
    }
    check(getComputedStyle(home.firstElementChild).color === "rgb(1, 2, 3)", "functional selector lost");
    check(getComputedStyle(home.firstElementChild, "::before").content === '"test"', "pseudo-element guard lost");
    check(getComputedStyle(home.firstElementChild).paddingTop === "5px", "nested media rule lost");
    check(getComputedStyle(dashboard.firstElementChild).color !== "rgb(1, 2, 3)", "Home selectors leaked");
    selectorFixture.remove(); production.remove();
    document.body.dataset.result = "pass";
} catch (error) {
    document.body.dataset.result = "fail";
    document.getElementById("result").textContent = String(error.stack || error);
}
`;
const chrome = process.env.CHROME_BIN || ["google-chrome", "chromium", "chromium-browser"].find(n => spawnSync(n, ["--version"]).status === 0);
assert.ok(chrome, "Chrome/Chromium not found");
const dir = mkdtempSync(join(tmpdir(), "questui-sdk-"));
try {
    const file = join(dir, "fixture.html");
    writeFileSync(file, '<!doctype html><meta charset="utf-8"><body data-result="pending"><div id="styles"></div><div id="theme" class="quest-ui-theme-custom-test"><span id="inside" class="target">inside</span></div><span id="outside" class="target">outside</span><pre id="result"></pre><script>' + script + '</script>');
    const result = spawnSync(chrome, ["--headless", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--disable-background-networking", "--dump-dom", pathToFileURL(file).href], { encoding: "utf8", timeout: 45000, maxBuffer: 1024 * 1024 });
    assert.equal(result.status, 0, result.error?.message || result.stderr);
    assert.ok(result.stdout.includes('data-result="pass"'), result.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1] || "SDK browser fixture failed");
} finally { rmSync(dir, { recursive: true, force: true }); }
console.log("QuestUI Theme SDK browser registration, scoping and disposal - PASS");
