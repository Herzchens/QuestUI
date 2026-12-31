/* Exercise the distributed file against a simulated BdApi in real Chromium.
 * Desktop store discovery and BetterDiscord's settings modal still need live validation. */
const assert = require("node:assert/strict");
const { resolve } = require("node:path");
const { buildSync } = require("esbuild");
const puppeteer = require("puppeteer-core");

async function test(hostname, smokeOnly = false) {
    const bundle = buildSync({
        stdin: {
            contents: 'window.BdApi={React:require("react"),ReactDOM:{...require("react-dom"),...require("react-dom/client")}};window.mount=require("react-dom/client").createRoot(document.querySelector("main"));window.module={exports:{}};',
            resolveDir: process.cwd()
        },
        bundle: true,
        write: false,
        nodePaths: [process.env.BD_REACT_MODULES].filter(Boolean),
        define: { "process.env.NODE_ENV": '"production"' }
    });
    const browser = await puppeteer.launch({
        executablePath: process.env.CHROME_BIN || "/usr/bin/google-chrome",
        args: ["--no-first-run", "--no-sandbox", "--use-angle=swiftshader-webgl", "--enable-unsafe-swiftshader"]
    });
    try {
        const page = await browser.newPage();
        page.setDefaultTimeout(5000);
        const errors = [];
        page.on("pageerror", error => { console.error(error.stack); errors.push(String(error)); });
        await page.setViewport({ width: 1600, height: 1040 });
        await page.setRequestInterception(true);
        page.on("request", req => req.isNavigationRequest() ? req.respond({ contentType: "text/html", body: '<body style="width:540px;background:#202028;color:white;font:14px Arial"><header style="position:fixed;right:100px;top:0"><div class="toolbar_test"></div></header><section class="panels_test" style="position:fixed;left:150px;bottom:10px"><button aria-label="User Settings"></button></section><main></main>' }) : req.abort());
        await page.goto(`https://${hostname}/quest-home`);
        await page.addScriptTag({ content: bundle.outputFiles[0].text });
        await page.addScriptTag({ path: resolve(process.argv[2]) });
        await page.evaluate(() => {
            const quests = new Map([700, 800, 200].map((base, i) => [String(i), {
                id: String(i),
                config: {
                    messages: { questName: "Sample " + i },
                    expiresAt: "2099-01-01",
                    rewardsConfig: { rewards: [{ orbQuantity: base, premiumOrbQuantity: [840, 800, 240][i] }] },
                    taskConfig: { tasks: { WATCH_VIDEO: { target: 60 } } }
                },
                userStatus: { enrolledAt: "2026-01-01", progress: { WATCH_VIDEO: { value: 12 } } }
            }]));
            const user = { id: "123", premiumType: 2 };
            window.quests = quests;
            window.user = user;
            window.listeners = new Set();
            const stores = {
                UserStore: {
                    getCurrentUser: () => user,
                    addChangeListener: fn => listeners.add(fn),
                    removeChangeListener: fn => listeners.delete(fn)
                },
                VirtualCurrencyStore: { balance: null, addChangeListener: fn => listeners.add(fn), removeChangeListener: fn => listeners.delete(fn) }, QuestsStore: { quests }
            };
            const prefs = new Map([["appearance-ptb", { previews: "false", detailedStatus: "false" }]]);
            BdApi.Data = { load: (_, key) => prefs.get(key), save: (_, key, value) => prefs.set(key, value) };
            const orb = BdApi.React.memo(BdApi.React.forwardRef(function Orb({ shouldUseThemeColor, customSize, loading }, ref) {
                return BdApi.React.createElement("span", { ref, "data-native-orb": customSize, className: customSize === 22 ? "quest-ui-dashboard-orb-icon" : "quest-ui-orb-glyph" }, "O");
            }));
            BdApi.Webpack = { getModule: filter => filter(orb) ? orb : undefined, getByStrings: key =>
                key === "QUESTS_FETCH_CURRENT_QUESTS_BEGIN" ? async () => { window.refreshed = true; } : key === "VIRTUAL_CURRENCY_BALANCE_FETCH" ? async () => {
                    stores.VirtualCurrencyStore.balance = 97990;
                    for (const fn of listeners) fn();
                } : key === ".HEADER_BAR_BADGE_BOTTOM," ? props => BdApi.React.createElement("button", { onClick: props.onClick, "data-host-button": true }, BdApi.React.createElement(props.icon)) : key.includes("M7.5") ? () => "Q" :  key !== '"game_tile"' ? undefined : raw => ({ url: "https://cdn.discordapp.com/quests/" + raw.id + "/tile.png" }), getStore: name => stores[name] };
            BdApi.Plugins = { folder: "mock-plugins", reload: file => { window.reloadedPlugin = file; } };
            BdApi.UI = { buildSettingsPanel: ({ settings, onChange }) => BdApi.React.createElement("div", null, settings.map(f =>
                BdApi.React.createElement("label", { key: f.id }, f.name, BdApi.React.createElement("input", {
                    id: f.id, type: f.type === "slider" ? "range" : "checkbox", role: f.type === "switch" ? "switch" : undefined,
                    checked: f.type === "switch" ? f.value : undefined, value: f.value, min: f.min, max: f.max,
                    onChange: e => onChange(null, f.id, f.type === "slider" ? Number(e.target.value) : e.target.checked)
                })))), alert: (_, text) => { window.folderAlert = text; }, showToast: () => {} };
            const e = BdApi.React.createElement;
            const Header = p => e("header", null, p.endContent);
            const Layout = p => e("main", { "data-layout": true }, p.header, p.children);
            BdApi.ReactUtils = { getInternalInstance: el => el[Object.keys(el).find(k => k.startsWith("__reactFiber"))] };
            const Tile = ({quest}) => e("div", {className:"tile_native", onMouseEnter:()=>{}}, e("h3", null, quest.config.messages.questName));
            window.homeModule = { view: function() {
                const header = e(Header, { endContent:null, selectedTab:window.testTab ?? "ALL", onSelectTab:()=>{}, tabs:[{id:"ALL",label:"All"},{id:"CLAIMED",label:"Claimed"}] });
                return e(Layout, { header, children: [e(Tile, { key:"native", matchingQuestIds:null, quest:quests.get("0") }), e(Tile, { key:"claimed", quest:{...quests.get("0"), id:"99", userStatus:{claimedAt:"2026-02-01"}} })] });
            } };
            BdApi.Webpack.getWithKey = filter => filter(homeModule.view) ? [homeModule, "view"] : null;
            BdApi.Patcher = { after: (_, mod, key, patch) => {
                const fn = mod[key];
                mod[key] = (...args) => patch(null, args, fn(...args));
                return () => { mod[key] = fn; };
            } };
            window.plugin = new module.exports();
            window.questuiStyleBaseline = [...document.querySelectorAll("style")];
            plugin.start();
            mount.render(plugin.getSettingsPanel());
        });
        await page.waitForSelector("main #top");
        if (smokeOnly) {
            await page.waitForSelector("header [data-host-button]");
            await page.click("header [data-host-button]");
            await page.waitForSelector("dialog article");
            // The host owns the settings React root, not the plugin.
            await page.evaluate(() => { mount.unmount(); plugin.stop(); });
            await page.waitForFunction(() => !document.querySelector("canvas,dialog,article,[data-questui-launcher]") && listeners.size === 0);
            await page.waitForFunction(() => [...document.querySelectorAll("style")].every(el => questuiStyleBaseline.includes(el)) && document.querySelectorAll("style").length === questuiStyleBaseline.length);
            assert.deepEqual(errors, []);
            console.log(`BetterDiscord packaged ${hostname}: launcher, Dashboard and teardown PASS`);
            return;
        }
        assert.equal(await page.$eval("main #previews", el => el.checked), false, "malformed legacy preferences must not opt in to prereleases");
        assert.equal(await page.$eval("main #detailedStatus", el => el.checked), false);
        assert.equal(await page.$$eval("main [role=switch]", nodes => nodes.length), 12);
        assert.equal(await page.$('main [aria-label="Open Quest Dashboard"]'), null);
        await page.evaluate(() => {
            const target = document.body.appendChild(document.createElement("div"));
            window.homeRoot = BdApi.ReactDOM.createRoot(target);
            homeRoot.render(homeModule.view());
        });
        await page.waitForSelector(".quest-ui-home-enhanced .quest-ui-home-slot");
        await page.waitForSelector(".tile_native.quest-ui-home-tile-in-progress", { timeout: 4000 });
        // A native-only tab replaces the host without changing the account snapshot.
        await page.evaluate(() => { window.testTab = "MORE"; homeRoot.render(homeModule.view()); });
        await page.waitForSelector(".quest-ui-home-slot", { hidden: true });
        await page.evaluate(() => { window.testTab = "ALL"; homeRoot.render(homeModule.view()); });
        await page.waitForSelector(".tile_native.quest-ui-home-tile-in-progress", { timeout: 4000 });
        assert.equal(await page.$eval(".tile_native", el => getComputedStyle(el).borderTopColor), "rgb(224, 181, 74)");
        await page.waitForSelector(".tile_native.quest-ui-home-tile-claimed", { timeout: 4000 });
        assert.equal(await page.$eval(".tile_native.quest-ui-home-tile-claimed", el => getComputedStyle(el).borderTopColor), "rgb(73, 169, 248)");
        const homeButton = ".quest-ui-home-header-island ";
        const press = selector => page.$eval(selector, el => el.click());
        await press(homeButton + ".quest-ui-update-center-button");
        await page.waitForSelector(".quest-ui-update-panel", {timeout:4000});
        const painted = await page.$eval(".quest-ui-update-panel", el => {
            const css = getComputedStyle(el);
            return css.backgroundImage !== "none" || css.backgroundColor !== "rgba(0, 0, 0, 0)";
        });
        assert.ok(painted, "Home Update Center has no background");
        await page.keyboard.press("Escape");
        await press(homeButton + ".quest-ui-home-quick-toggle");
        await page.waitForSelector(".quest-ui-home-preset-grid", {timeout:4000});
        const colors = '[aria-label="Quest Status Colors"]';
        await press(colors);
        await page.waitForSelector('[data-questui-home-card-tint="false"]', {timeout:4000});
        await press('[aria-label="Close settings"]');
        await page.waitForSelector('[data-questui-home-card-tint="true"]', {timeout:4000});
        await press(homeButton + ".quest-ui-home-quick-toggle");
        await press(colors);
        await press(".quest-ui-home-apply-button");
        await page.waitForFunction(() => !document.querySelector(".quest-ui-home-settings") && !!document.querySelector('[data-questui-home-card-tint="false"]'), {timeout:4000});
        await page.click("#home");
        await page.waitForFunction(() => !document.querySelector(".tile_native.quest-ui-home-tile"));
        await page.waitForFunction(() => !document.querySelector(".quest-ui-home-enhanced") && !!document.querySelector("[data-layout]"));
        await page.click("#home");
        await page.waitForSelector(".quest-ui-home-enhanced");
        await page.evaluate(() => homeRoot.unmount());
        await page.evaluate(() => {
            const companion = { started: true, version: "4.11.7", subscribeEvents(fn) {
                window.emitEvent = fn;
                return () => { window.detached = true; };
            } };
            BdApi.Plugins.get = name => name === "OrionQuests" ? { instance: companion } : null;
            BdApi.Plugins.isEnabled = () => true;
        });
        await page.waitForFunction(() => !!window.emitEvent, { timeout: 5000 });
        const emit = () => {
            window.emitEvent({ code: "test.event", category: "system", level: "info", message: "Test" });
            return BdApi.Data.load("QuestUI", "events-123").filter(row => row.captureSource === "orion-api").length;
        };
        assert.equal(await page.evaluate(emit), 1);
        await page.evaluate(() => { BdApi.Plugins.isEnabled = () => false; });
        await page.waitForFunction(() => window.detached, { timeout: 5000 });
        assert.equal(await page.evaluate(emit), 1);
        await page.focus("main #updateCheckStep");
        await page.keyboard.press("Home");
        assert.equal(await page.$eval("main #updateCheckStep", input => input.value), "0");
        await page.click("main input");
        assert.equal(await page.$("[data-questui-launcher]"), null);
        await page.click("main input");
        await page.click("main label:nth-child(2) input");
        await page.click("main #previews");
        await page.evaluate(() => { const a = document.createElement("a"); a.href = "/quest-home"; document.body.append(a); });
        await page.click("main #showQuestsButtonBadges");
        await page.waitForSelector('a[href="/quest-home"] .quest-ui-badges [title="In Progress"]');
        await page.evaluate(() => document.querySelector('a[href="/quest-home"]').replaceChildren("Quests"));
        await page.waitForSelector('a[href="/quest-home"] .quest-ui-badges [title="In Progress"]');
        await page.evaluate(() => document.querySelector('a[href="/quest-home"]').setAttribute("href", "/friends"));
        await page.waitForFunction(() => !document.querySelector(".quest-ui-badges"));
        await page.evaluate(() => document.querySelector('a[href="/friends"]').setAttribute("href", "/quest-home"));
        await page.waitForSelector(".quest-ui-badges");
        await page.click("main #detailedStatus");
        await page.waitForSelector("header .quest-ui-detailed-count");
        assert.equal(await page.$eval("header .quest-ui-detailed-count", el => el.getBoundingClientRect().height), 12);
        await page.click("main #showQuestsButtonBadges");
        assert.equal(await page.$('a[href="/quest-home"] span'), null);
        await page.evaluate(() => {
            const header = document.querySelector("header");
            header.innerHTML = '<div class="trailing_discord"><button aria-label="Inbox"></button></div>';
        });
        await page.waitForSelector(".trailing_discord [data-host-button]");
        await page.click("header [data-host-button]");
        await page.waitForSelector("dialog article");
        assert.match(await page.$eval("dialog article", el => getComputedStyle(el).fontFamily), /JetBrains Mono/);
        await page.evaluate(() => {
            window.fetch = async () => new Response(JSON.stringify([
                { tag_name: "v9.0.0", assets: [] },
                { tag_name: "v1.6.3-preview.16", prerelease: true, assets: [{ name: "QuestUI.plugin.js", state: "uploaded" }] }
            ]));
        });
        assert.equal(await page.evaluate(() => [...document.querySelectorAll("[data-native-orb]")].every(el => getComputedStyle(el).filter.includes("invert(1)"))), true);
        await page.click(".quest-ui-dashboard-notification-island");
        await page.waitForSelector(".quest-ui-notification-center-panel");
        await page.waitForSelector('[aria-label="Notification settings"]:enabled');
        await page.click('[aria-label="Notification settings"]');
        await page.waitForSelector('[aria-label="Notification preferences"]');
        await page.keyboard.press("Escape");
        await page.click(".quest-ui-update-center-button");
        await page.waitForSelector(".quest-ui-update-check-button");
        assert.ok(await page.$eval(".quest-ui-update-panel", el => el.innerText.includes("v1.6.2")));
        await page.evaluate(() => { window.realFeed = window.fetch; window.fetch = async () => new Response("[]"); });
        await page.click(".quest-ui-update-check-button");
        await page.waitForFunction(() => document.querySelector(".quest-ui-update-panel").innerText.includes("Up to date"));
        assert.ok(await page.evaluate(() => !document.querySelector(".quest-ui-update-panel").innerText.includes("Not checked")));
        await page.evaluate(() => { window.fetch = window.realFeed; });
        await page.click(".quest-ui-update-check-button");
        await page.waitForFunction(() => document.querySelector(".quest-ui-update-panel").innerText.includes("preview.16"));
        await page.waitForFunction(() => BdApi.Data.load("QuestUI", "events-123")?.some(row => row.eventCode === "QUESTUI_UPDATE_AVAILABLE" && row.detail?.toVersion === "v1.6.3-preview.16"));
        // The same release must not generate duplicate account-scoped Center events.
        await page.click(".quest-ui-update-check-button");
        await page.waitForFunction(() => BdApi.Data.load("QuestUI", "events-123")?.filter(row => row.eventCode === "updates.checked").length >= 3);
        assert.equal(await page.evaluate(() => BdApi.Data.load("QuestUI", "events-123").filter(row => row.eventCode === "QUESTUI_UPDATE_AVAILABLE").length), 1);
        await page.keyboard.press("Escape");
        await page.click(".quest-ui-event-log-button");
        await page.waitForSelector('[aria-label="Open Event Log folder"]');
        await page.click('[aria-label="Open Event Log folder"]');
        await page.waitForFunction(() => window.folderAlert?.includes("mock-plugins"));
        await page.waitForSelector(".quest-ui-event-view-detail");
        await page.click(".quest-ui-event-view-detail");
        await page.waitForFunction(() => document.querySelector("dialog").innerText.includes("updates.checked"));
        await page.keyboard.press("Escape");
        await page.waitForSelector('[aria-label="Ignore Quest"]:enabled');
        await page.click('[aria-label="Ignore Quest"]');
        await page.waitForFunction(() => document.querySelector(".quest-ui-summary-ignored .quest-ui-summary-chip-count")?.textContent === "1");
        // A companion installed after QuestUI starts must receive existing Ignore policy,
        // even if no further user action is taken.
        await page.evaluate(() => {
            const command = { name: "orion", plugin: "OrionQuests", isVencordCommand: true,
                execute() {}, options: [{ name: "action", type: 3, required: true,
                    choices: ["start", "stop", "pause", "resume"].map(value => ({ value })) }] };
            const companion = {
                started: true, version: "4.12.0", commands: [command],
                getEngineRunning: () => false, subscribeEngineRunning: () => () => {},
                getControlSnapshot: () => ({ running: false, quests: {} }),
                subscribeControlState: () => () => {},
                controlEngine: () => "ok", controlAll: () => "ok", controlQuest: () => "ok",
                setExcludedQuests(accountId, ids) {
                    window.lateOrionPolicy = { accountId, ids: [...ids] };
                    return accountId === user.id;
                }
            };
            BdApi.Plugins.get = name => name === "OrionQuests" ? { instance: companion } : null;
            BdApi.Plugins.isEnabled = name => name === "OrionQuests";
        });
        await page.waitForFunction(() => window.lateOrionPolicy?.accountId === "123" &&
            window.lateOrionPolicy.ids.length === 1 && quests.has(window.lateOrionPolicy.ids[0]));
        await page.click(".quest-ui-summary-ignored");
        await page.waitForSelector('[aria-label="Unignore Quest"]');
        await page.click('[aria-label="Unignore Quest"]');
        await page.waitForFunction(() => document.querySelector(".quest-ui-summary-ignored .quest-ui-summary-chip-count")?.textContent === "0");
        await page.waitForFunction(() => window.lateOrionPolicy?.ids.length === 0);
        await page.evaluate(() => {
            BdApi.Plugins.get = () => null;
            BdApi.Plugins.isEnabled = () => false;
        });
        await page.click(".quest-ui-summary-all");
        await page.waitForSelector("dialog article");
        await page.click(".quest-ui-dashboard-filter-tools .quest-ui-filter-button");
        await page.waitForSelector(".quest-ui-filter-list");
        await page.keyboard.press("Escape");
        await page.click(".quest-ui-sort-button");
        await page.waitForSelector("[role=menuitemradio]");
        await page.evaluate(() => Array.from(document.querySelectorAll("[role=menuitemradio]")).find(el => el.textContent.includes("Highest Orb Reward")).click());
        await page.waitForSelector('.quest-ui-dashboard-orb-balance [data-native-orb]');
        await page.waitForFunction(() => document.querySelector(".quest-ui-dashboard-orb-balance").textContent.includes("97990"));
        await page.waitForSelector('article img[src="https://cdn.discordapp.com/quests/0/tile.png"]');
        const rewards = () => page.$$eval(".quest-ui-card-reward strong", nodes => nodes.map(n => n.textContent));
        assert.deepEqual(await rewards(), ["840 Orbs", "800 Orbs", "240 Orbs"]);
        assert.equal(await page.$('[aria-label="Search Quests"]'), null);
        await page.click('[aria-label="Refresh Quest list"]');
        await page.waitForFunction(() => window.refreshed);
        const themes = ["default", "liquid-glass", "obsidian", "sakura", "terminal", "origami", "christmas"];
        // Puppeteer locators require two consecutive identical animation-frame boxes.
        // A moving Ultra layout need not be static to accept a real pointer event.
        // Verify the actual hit target, then use the browser's native mouse input.
        async function clickGraphicsTarget(selector, timeout) {
            const handle = await page.waitForFunction(selector => {
                const el = document.querySelector(selector);
                if (!el || el.disabled) return false;
                const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
                if (!r.width || !r.height || !el.contains(document.elementFromPoint(x, y))) return false;
                return { x, y };
            }, { polling: 100, timeout }, selector);
            try {
                const { x, y } = await handle.jsonValue();
                await page.mouse.click(x, y);
            } finally { await handle.dispose(); }
        }
        async function setQuality(value) {
            const trigger = "dialog .quest-ui-graphics-trigger";
            const sliderSelector = "dialog .quest-ui-graphics-slider";
            // CI uses software WebGL. Keep the real pointer and keyboard path,
            // and wait for a hittable target while the full Ultra renderer paints.
            const timeout = 20000;
            try {
                await page.waitForSelector(trigger + ":enabled", { visible: true, timeout });
                await page.waitForSelector(sliderSelector, { hidden: true, timeout });
                await clickGraphicsTarget(trigger, timeout);
                const slider = await page.waitForSelector(sliderSelector, { visible: true, timeout });
                if (value === "light") await clickGraphicsTarget("dialog .is-bolt", timeout);
                else {
                    await slider.focus();
                    await page.keyboard.press("Home");
                    for (let i = 0; i < Number(value); i++) await page.keyboard.press("ArrowRight");
                }
                await page.keyboard.press("Escape");
                await page.waitForSelector(sliderSelector, { hidden: true, timeout });
                await page.waitForFunction(() => document.querySelector("dialog .quest-ui-graphics-trigger")?.getAttribute("aria-expanded") === "false", { timeout });
                assert.ok(await page.$("dialog[open]"), "Closing graphics must not dismiss the dashboard");
            } catch (error) {
                const state = await page.evaluate(() => {
                    const dialog = document.querySelector("dialog");
                    const trigger = dialog?.querySelector(".quest-ui-graphics-trigger");
                    const rect = trigger?.getBoundingClientRect();
                    return { dialog: !!dialog, open: dialog?.open, disabled: trigger?.disabled,
                        trigger: trigger?.outerHTML, rect: rect?.toJSON(),
                        hit: rect ? document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)?.outerHTML.slice(0, 600) : null,
                        popouts: [...document.querySelectorAll(":popover-open")].map(el => el.className),
                        shell: dialog?.querySelector(".quest-ui-dashboard-shell")?.className };
                });
                console.error("Graphics interaction failure", value, JSON.stringify(state));
                throw error;
            }
        }
        for (const id of themes) {
            await page.click('.quest-ui-dashboard-palette-button:not(.quest-ui-graphics-trigger)');
            await page.waitForSelector("[role=menuitemradio]");
            await page.evaluate(i => document.querySelectorAll("dialog [role=menuitemradio]")[i].click(), themes.indexOf(id));
            await page.waitForSelector("dialog .quest-ui-dashboard-shell.quest-ui-theme-" + id);
            await page.waitForSelector("dialog [role=menuitemradio]", { hidden: true });
            for (const [value, quality] of Object.entries({ light: "low", 0: "low", 1: "medium", 2: "high", 3: "max", 4: "ultra" })) {
                console.log("BetterDiscord graphics case:", id, value);
                await setQuality(value);
                const root = "dialog .quest-ui-dashboard-shell.quest-ui-theme-" + id + ".quest-ui-quality-" + quality;
                await page.waitForSelector('dialog .quest-ui-graphics-trigger[data-graphics-index="' + value + '"]', { timeout: 20000 });
                // Software WebGL can delay the first visible card after an Ultra switch.
                // Use the same readiness budget as the graphics interaction above.
                await page.waitForSelector(root + " article", { visible: true, timeout: 20000 });
                if (id === "terminal" && value === "4") {
                    assert.equal(await page.$(".quest-ui-terminal-frame,.quest-ui-terminal-terrain,.quest-ui-terminal-crt"), null);
                    assert.ok(await page.$eval(".quest-ui-terminal-panorama", el => getComputedStyle(el).pointerEvents === "none"));
                }
                if (id === "sakura" && value === "3") {
                    const offset = await page.evaluate(() => {
                        const gear = document.querySelector(".quest-ui-status-settings-button .quest-ui-plugin-settings-glyph");
                        const r = gear.getBoundingClientRect(), p = gear.parentElement.getBoundingClientRect();
                        return Math.hypot(r.x + r.width / 2 - p.x - p.width / 2, r.y + r.height / 2 - p.y - p.height / 2);
                    });
                    assert.ok(offset < 1, "Sakura settings alignment " + offset);
                    if (process.env.BD_SAKURA_SHOT) await page.screenshot({ path: process.env.BD_SAKURA_SHOT });
                }
                if (process.env.BD_SHOT && id === "christmas" && value === "3") await page.screenshot({ path: process.env.BD_SHOT });
                const check = await page.evaluate(async selector => {
                    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
                    const el = document.querySelector(selector);
                    const card = el.querySelector("article");
                    return [el.querySelectorAll("article").length, card.offsetHeight > 40,
                        el.querySelector(".quest-ui-dashboard-content").clientHeight > 0,
                        el.querySelectorAll(".quest-ui-christmas-weather").length];
                }, root);
                assert.deepEqual(check, [3, true, true, id === "christmas" && value === "4" ? 1 : 0], id + " " + value);
            }
        }
        await page.evaluate(() => { user.premiumType = 0; for (const fn of listeners) fn(); });
        await page.waitForFunction(() => document.querySelector("article").innerText.includes("800 Orbs"));
        assert.deepEqual(await rewards(), ["800 Orbs", "700 Orbs", "200 Orbs"]);
        await setQuality("4");
        await page.waitForSelector(".quest-ui-christmas-weather");
        await page.keyboard.press("Escape");
        await page.waitForFunction(() => !document.querySelector("dialog") && listeners.size === 5);
        await page.evaluate(() => {
            for (let i = 3; i < 90; ++i) quests.set(String(i), { ...quests.get("0"), id: String(i) });
        });
        for (const bottom of [false, true]) {
            await page.click(bottom ? "section [data-host-button]" : "header [data-host-button]");
            await page.waitForFunction(() => document.querySelectorAll("article").length === 90);
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            const delta = await page.evaluate(lower => {
                const box = document.querySelector("dialog").getBoundingClientRect();
                const anchor = document.querySelector(lower ? "section [data-questui-launcher]" : "header [data-questui-launcher]").getBoundingClientRect();
                return lower ? Math.abs(box.left - anchor.left) + Math.abs(box.bottom - anchor.top + 6)
                    : Math.abs(box.right - anchor.right) + Math.abs(box.top - anchor.bottom - 6);
            }, bottom);
            assert.ok(delta < 3, "launcher alignment delta " + delta);
            await page.keyboard.press("Escape");
            await page.waitForFunction(() => !document.querySelector("dialog"));
        }
        await page.click("header [data-host-button]");
        await page.waitForSelector("dialog .quest-ui-theme-christmas.quest-ui-quality-ultra article");
        // Vencord isolates Home and its popouts even with a non-default Dashboard open.
        await page.evaluate(() => { homeRoot = BdApi.ReactDOM.createRoot(document.body.appendChild(document.createElement("div"))); homeRoot.render(homeModule.view()); });
        await page.waitForSelector(".quest-ui-home-host.quest-ui-theme-default .quest-ui-home-quick-toggle");
        await press(homeButton + ".quest-ui-update-center-button");
        await page.waitForSelector(".quest-ui-update-panel.quest-ui-home-surface.quest-ui-theme-default");
        assert.equal(await page.$eval(".quest-ui-update-panel", el => getComputedStyle(el).backgroundColor !== "rgba(0, 0, 0, 0)" || getComputedStyle(el).backgroundImage !== "none"), true);
        await page.evaluate(() => homeRoot.unmount());
        await page.evaluate(() => { user.id = "B"; for (const fn of listeners) fn(); });
        await page.waitForFunction(() => !document.querySelector("article"));
        assert.equal(await page.evaluate(() => BdApi.Data.load("QuestUI", "events-123").some(row => row.eventCode === "dashboard.opened")), false);
        // The host owns the settings panel React root, not the plugin runtime.
        // Close that host-owned panel before checking the plugin's teardown.
        await page.evaluate(() => { mount.unmount(); plugin.stop(); });
        await page.waitForFunction(() => !document.querySelector("canvas,dialog,article,[data-questui-launcher]") && listeners.size === 0);
        await page.waitForFunction(() => [...document.querySelectorAll("style")].every(el => questuiStyleBaseline.includes(el)) && document.querySelectorAll("style").length === questuiStyleBaseline.length);
        // Restart the same plugin instance after a switch. No previous view may survive.
        await page.evaluate(() => { user.id = "123"; plugin.start(); });
        await page.waitForSelector("header [data-host-button]");
        assert.equal(await page.$$eval("header [data-host-button]", nodes => nodes.length), 1);
        await page.click("header [data-host-button]");
        // The A -> B -> A transition must stay quarantined until a native reload succeeds.
        await page.waitForSelector('dialog [aria-label="Refresh Quest list"]');
        assert.equal(await page.$("dialog article"), null);
        await page.evaluate(() => { window.refreshed = false; });
        await page.click('dialog [aria-label="Refresh Quest list"]');
        await page.waitForFunction(() => window.refreshed);
        await page.waitForSelector("dialog article");
        // The positioning fixture added 87 copies of quest 0 before switching.
        assert.deepEqual(await rewards(), ["800 Orbs", ...Array(88).fill("700 Orbs"), "200 Orbs"]);
        await page.evaluate(() => plugin.stop());
        await page.waitForFunction(() => !document.querySelector("canvas,dialog,article,[data-questui-launcher]") && listeners.size === 0);
        await page.waitForFunction(() => [...document.querySelectorAll("style")].every(el => questuiStyleBaseline.includes(el)) && document.querySelectorAll("style").length === questuiStyleBaseline.length);
        const rollback = await page.evaluate(() => {
            const initial = document.head.querySelectorAll("style").length;
            const interval = window.setInterval;
            let injected = false, rejected = false;
            try {
                window.setInterval = function(fn, ms, ...args) {
                    if (ms === 60000 && [...document.head.querySelectorAll("style")].some(el => el.textContent.startsWith("@scope ([data-questui-launcher])"))) {
                        injected = true;
                        throw Error("counter timer rejected");
                    }
                    return interval(fn, ms, ...args);
                };
                plugin.start();
            } catch { rejected = true; }
            finally { window.setInterval = interval; plugin.stop(); }
            return { injected, rejected, leakedListeners: listeners.size, extraStyles: document.head.querySelectorAll("style").length - initial };
        });
        assert.deepEqual(rollback, { injected: true, rejected: true, leakedListeners: 0, extraStyles: 0 });
        await page.waitForFunction(() => [...document.querySelectorAll("style")].every(el => questuiStyleBaseline.includes(el)) && document.querySelectorAll("style").length === questuiStyleBaseline.length);
        // A rejected startup must leave the same instance reusable.
        for (let cycle = 0; cycle < 3; cycle++) {
            await page.evaluate(() => plugin.start());
            await page.waitForFunction(() => listeners.size > 0 && document.querySelector("[data-questui-launcher]") !== null);
            assert.deepEqual(await page.evaluate(() => {
                const count = () => [listeners.size, document.querySelectorAll("[data-questui-launcher]").length,
                    document.head.querySelectorAll("style").length];
                const before = count();
                plugin.start();
                return count().map((n, i) => n - before[i]);
            }), [0, 0, 0], "duplicate start must not register extra listeners, launchers or styles");
            await page.evaluate(() => { plugin.stop(); plugin.stop(); });
            await page.waitForFunction(() => listeners.size === 0 && !document.querySelector("canvas,dialog,article,[data-questui-launcher]"));
            await page.waitForFunction(() => [...document.querySelectorAll("style")].every(el => questuiStyleBaseline.includes(el)) && document.querySelectorAll("style").length === questuiStyleBaseline.length);
        }
        assert.deepEqual(errors, []);
        console.log("BetterDiscord packaged dashboard: Quest Home toggle, 42 theme/quality cases, Orbs, refresh, sort, switch and teardown PASS");
    } finally {
        await browser.close();
    }
}
async function main() {
    await test("ptb.discord.com");
    await test("discord.com", true);
    await test("canary.discord.com", true);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
