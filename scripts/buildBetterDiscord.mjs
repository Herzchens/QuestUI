import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
function version(file) {
    const source = readFileSync(resolve(root, file), "utf8");
    const match = source.match(/^export const QUESTUI_VERSION = "v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)";$/m);
    assert.ok(match, "Invalid QuestUI version in " + file);
    return match[1];
}
const packageVersion = version("src/plugin/version.ts");
assert.equal(version("version.ts"), packageVersion, "Legacy updater version differs from runtime");
const output = resolve(process.argv[2] ?? "dist/QuestUI.plugin.js");
mkdirSync(dirname(output), { recursive: true });
const result = await build({
    metafile: true,
    entryPoints: [resolve(root, "src/platform/betterdiscord/index.ts")],
    external: ["electron"],
    define: { IS_DEV: "false", IS_WEB: "true", IS_DISCORD_DESKTOP: "true" },
    bundle: true, minify: true, platform: "node", target: "es2022", format: "cjs", outfile: output,
    jsxFactory: "BdApi.React.createElement", jsxFragment: "BdApi.React.Fragment",
    plugins: [{
        name: "questui-betterdiscord",
        setup(api) {
            api.onResolve({ filter: /.*/ }, a => {
                const name = a.path.replace(/^([.][.]\/)+/, "");
                if (["orion/integration", "orion/OrionControls", "orion/OrionQuestControl"].includes(name))
                    return { path: resolve(root, "src", name + (name.endsWith("integration") ? ".ts" : ".tsx")) };
                if (a.resolveDir !== resolve(root, "src/orion")) return;
                const adapter = new Map([["plugin/accountSession", "balanceHost"], ["plugin/settings", "controls"],
                    ["@api/Commands", "controls"], ["@api/PluginManager", "controls"], ["quests/data", "dashboardHost"]]).get(name);
                if (adapter) return { path: resolve(root, "src/platform/betterdiscord/" + adapter + ".ts") };
            });
            api.onResolve({ filter: /^\.\/cardHost$/ }, a => a.resolveDir === resolve(root, "src/dashboard") ? { path: resolve(root, "src/platform/betterdiscord/cardHost.ts") } : undefined);
            api.onResolve({ filter: /^(@webpack|(?:\.\.\/){1,2}plugin\/accountSession)$/ }, a =>
                [resolve(root, "src/orbs/balance.ts"), resolve(root, "src/quests/reload/native.ts")].includes(a.importer) ? { path: resolve(root, "src/platform/betterdiscord/balanceHost.ts") } : undefined);
            api.onResolve({ filter: /.*/ }, a => {
                if (a.importer === resolve(root, "src/dashboard/completion.ts") && a.path === "@webpack")
                    return { path: resolve(root, "src/platform/betterdiscord/actionHost.ts") };
                const quest = resolve(root, "src/quests");
                if (![quest, resolve(quest, "actions"), resolve(quest, "ignored")].includes(a.resolveDir)) return;
                const name = a.path.replace(/^([.][.]\/)+/, "");
                const adapter = new Map([
                    ["@webpack", "actionHost"], ["@api/DataStore", "storage"], ["@components/ErrorBoundary", "boundary"],
                    ["plugin/accountSession", "balanceHost"], ["plugin/stores", "actionHost"], ["plugin/settings", "controls"],
                    ["presentation", "actionHost"], ["eventLog/runtime", "events"], ["orion/integration", "actionHost"],
                    ["orion/OrionQuestControl", "actionHost"]
                ]).get(name);
                if (adapter) return { path: resolve(root, "src/platform/betterdiscord/" + adapter + ".ts") };
            });
            api.onResolve({ filter: /.*/ }, a => {
                if (a.resolveDir !== resolve(root, "src/questHome")) return;
                const target = new Map([
                    ["@components/ErrorBoundary", "boundary"], ["@components/Switch", "controls"],
                    ["@api/Settings", "dashboardHost"], ["../plugin/settings", "controls"],
                    ["../plugin/accountSession", "balanceHost"], ["../plugin/appearance", "controls"],
                    ["../orion/integration", "dashboardHost"], ["../orion/OrionControls", "dashboardHost"],
                    ["../themes/runtime", "controls"], ["../quests/data", "dashboardHost"]
                ]).get(a.path);
                if (target) return { path: resolve(root, "src/platform/betterdiscord/" + target + ".ts") };
                if (a.path === "./home.css") return { path: resolve(a.resolveDir, "home.css"), namespace: "stock" };
                if (a.path === "@webpack" && a.importer.endsWith("HomeClaimedHistory.tsx")) return { path: resolve(root, "src/platform/betterdiscord/actionHost.ts") };
            });
            api.onResolve({ filter: /^\.\/styles$/ }, a => a.resolveDir === resolve(root, "src/platform/betterdiscord") ? { path: resolve(root, "src/questHome/home.css"), namespace: "home-css" } : undefined);
            api.onLoad({ filter: /.*/, namespace: "home-css" }, a => ({ contents: "export const homeCss = " + JSON.stringify(readFileSync(a.path, "utf8")) }));
            api.onResolve({ filter: /^@webpack$/ }, () => ({ path: resolve(root, "src/platform/betterdiscord/native.ts") }));
            const host = resolve(root, "src/platform/betterdiscord/dashboardHost.ts");
            api.onResolve({ filter: /^(@api\/Settings|@webpack|@utils\/discord|\.\.\/(orion\/(integration|OrionControls)|orbs\/multiplier|quests\/presentation|graphics\/performance))$/ }, a =>
                a.resolveDir === resolve(root, "src/dashboard") ? { path: host } : undefined);
            api.onResolve({ filter: /^(@webpack|\.\.\/plugin\/stores)$/ }, a =>
                a.resolveDir === resolve(root, "src/orbs") ? { path: host } : undefined);
            api.onResolve({ filter: /^~git-hash$/ }, () => ({ path: "hash", namespace: "hash" }));
            api.onLoad({ filter: /.*/, namespace: "hash" }, () => ({ contents: 'export default "BetterDiscord"' }));
            api.onResolve({ filter: /.*/ }, a => {
                if (a.resolveDir !== resolve(root, "src/eventLog")) return;
                const adapter = new Map([
                    ["./runtime", "events"], ["../plugin/accountSession", "balanceHost"], ["../themes/runtime", "controls"],
                    ["../orion/integration", "dashboardHost"]
                ]).get(a.path);
                if (adapter) return { path: resolve(root, "src/platform/betterdiscord/" + adapter + ".ts") };
            });
            api.onResolve({ filter: /.*/ }, a => {
                const area = ["updates", "notifications", "quests/reload"].find(d => a.resolveDir === resolve(root, "src", d));
                if (!area) return;
                const name = a.path.replace(/^([.][.]\/)+/, "");
                const adapter = new Map([
                    ["@api/DataStore", "storage"], ["plugin/accountSession", "balanceHost"],
                    ["themes/runtime", "controls"], ["plugin/appearance", "controls"],
                    ["quests/data", "dashboardHost"], ["quests/presentation", "dashboardHost"], ["orbs/multiplier", "dashboardHost"],
                    ["eventLog/runtime", "events"], ["./auto", "events"], ["plugin/stores", "actionHost"], ["plugin/settings", "controls"],
                    ["@api/Notifications", "alerts"], ["dashboard/open", "alerts"], ["@utils/native", "updates"],
                    ["./managed", "updates"], ["./runtime", "updates"]
                ]).get(name);
                if (adapter) return { path: resolve(root, "src/platform/betterdiscord/" + adapter + ".ts") };
            });
            const controls = resolve(root, "src/platform/betterdiscord/controls.ts");
            // The shared graphics runtime only needs the host appearance adapter.
            api.onResolve({ filter: /^\.\.\/plugin\/appearance$/ }, a =>
                a.importer === resolve(root, "src/graphics/runtime.ts") ? { path: controls } : undefined);
            api.onResolve({ filter: /^\.\.\/(plugin\/(appearance|settings|accountSession)|themes\/runtime|quests\/data)$/ }, a =>
                a.resolveDir === resolve(root, "src/dashboard") ? { path: controls } : undefined);
            api.onResolve({ filter: /^@(api\/PluginManager|components\/settings)$/ }, () => ({ path: controls }));
            api.onResolve({ filter: /^@webpack\/common$/ }, () => ({ path: "react", namespace: "bd" }));
            api.onLoad({ filter: /.*/, namespace: "bd" }, () => ({ resolveDir: root, contents: `export * from "./src/platform/betterdiscord/controls.ts"; export * from "./src/platform/betterdiscord/dashboardHost.ts"; export const React=globalThis.BdApi?.React, ReactDOM=globalThis.BdApi?.ReactDOM; export const {useRef,useState,useMemo,useEffect,useCallback,useLayoutEffect,useSyncExternalStore}=React??{};` }));
            api.onResolve({ filter: /\.css\?managed$/ }, a => ({ path: resolve(a.resolveDir, a.path.split("?")[0]), namespace: "stock" }));
            api.onLoad({ filter: /.*/, namespace: "stock" }, a => ({ contents: readFileSync(a.path, "utf8"), loader: "text" }));
            api.onResolve({ filter: /^file:\/\// }, a => ({ path: resolve(a.resolveDir, a.path.slice(7).split("?")[0]), namespace: "worker" }));
            api.onLoad({ filter: /.*/, namespace: "worker" }, async a => {
                const result = await build({ entryPoints: [a.path], bundle: true, minify: true, write: false, format: "iife" });
                return { contents: result.outputFiles[0].text, loader: "text" };
            });
        }
    }],
    banner: { js: "/**\n * @name QuestUI\n * @author Herzchens\n * @description Quest Dashboard for Discord desktop (BetterDiscord).\n * @version " + packageVersion + "\n * @source https://github.com/Herzchens/QuestUI\n */" },
    footer: { js: "module.exports = module.exports.default;" },
    logLevel: "info",
    legalComments: "inline"
});
for (const file of ["plugin/version.ts", "dashboard/filterPreferences.ts", "dashboard/state.ts", "plugin/accountSessionState.ts", "plugin/appearanceLogic.ts", "graphics/runtime.ts", "themes/surfaceRuntime.ts", "themes/rendering.ts", "themes/rootClasses.ts", "questHome/Slot", "questHome/HomeCardActions", "orion/OrionControls", "orion/OrionQuestControl", "quests/reload/auto.ts", "notifications/runtime.ts", "quests/actions/QuestCardActions", "quests/actions/ClaimAllControl", "quests/QuickOpenTitle", "quests/snapshotSource.ts", "plugin/sharedPreferences.ts", "themes/terminal/ultra/renderer.ts", "themes/liquid-glass/ultra/renderer.ts", "eventLog/account.ts", "eventLog/pagination.ts", "eventLog/validation.ts", "updates/logic.ts", "updates/notificationEvents.ts", "dashboard/QuestDashboardShell", "dashboard/QuestDashboard", "dashboard/QuestCard", "updates/UpdateCenter", "orion/OrionStatus", "quests/reload/QuestReloadControl", "eventLog/EventLogViewer", "notifications/NotificationCenter"]) {
    assert.ok(Object.values(result.metafile.outputs).some(out => Object.entries(out.inputs).some(([path, input]) =>
        path.endsWith("src/" + file + (file.endsWith(".ts") ? "" : ".tsx")) && input.bytesInOutput > 0)), "Missing shared UI: " + file);
}
const source = readFileSync(output, "utf8");
assert.match(source, /@name QuestUI/);
assert.equal(source.slice(0, 1024).match(/^ \* @version (\S+)/m)?.[1], packageVersion);
assert.doesNotMatch(source, /require\(["']@(?:api|webpack|utils|components)\//);
// BetterDiscord hands plugins a restricted require. Anything else throws at runtime, though Node tests pass.
const hostModules = ["buffer", "crypto", "electron", "events", "fs", "http", "https", "module", "original-fs", "path", "process", "request", "vm"];
const unavailable = [...source.matchAll(/(?<![\w$.])require\(["']([^"']+)["']\)/g)].map(match => match[1]).filter(name => !hostModules.includes(name.replace(/^node:/, "")));
assert.deepEqual(unavailable, [], "BetterDiscord cannot require these modules");
const Plugin = createRequire(import.meta.url)(output);
assert.equal(typeof Plugin, "function");
const instance = new Plugin();
assert.equal(typeof instance.start, "function");
assert.equal(typeof instance.stop, "function");
assert.equal(typeof instance.getSettingsPanel, "function");
instance.stop();
console.log("BetterDiscord CommonJS plugin packaging PASS:", output);
