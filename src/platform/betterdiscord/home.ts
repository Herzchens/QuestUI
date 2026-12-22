import { renderQuestHomeLayout, renderQuestHomeSlot } from "../../questHome/Slot";
import { questHomeTileProps } from "../../questHome/tile";
import { subscribeIgnoredQuests } from "../../quests/ignored/runtime";
import { QuestsStore } from "./actionHost";
import { dashboardContext } from "./dashboardHost";
import { react } from "./cardHost";
import { scopeHomeThemeCSS } from "../../themes/scope";
import { DEFAULT_HOME_STYLE_NAMES } from "../../themes/registry";
import type { createPreviewSession } from "./session";
import { homeCss } from "./styles";
import { usePreferences } from "./controls";

export function startHome(session: ReturnType<typeof createPreviewSession>) {
    const api = (globalThis as any).BdApi;
    const R = react();
    const releases: (() => void)[] = [];
    const controller = new AbortController();
    let styles: string | undefined;
    // Some Discord builds keep the results component private until the first search.
    let Results: any;
    // Private and memoized tile factories can bypass Webpack export patches.
    // Resolve the native hover surface from the same React tree as its quest.
    function decorate(root: HTMLElement) {
        const owned = new Map<Element, string[]>();
        function clear(tile: Element) {
            for (const name of owned.get(tile) ?? []) {
                if (name.startsWith("data-")) tile.removeAttribute(name);
                else tile.classList.remove(name);
            }
            owned.delete(tile);
        }
        function applyTileProps(tile: Element, attrs: ReturnType<typeof questHomeTileProps>, live: Set<Element>) {
            if (!attrs.className) return;
            live.add(tile);
            const names = attrs.className.trim().split(/\s+/);
            const data = Object.entries(attrs).filter(([key, value]) => key.startsWith("data-") && value != null);
            const next = [...names, ...data.map(([key]) => key)];
            if (owned.get(tile)?.join() !== next.join()) clear(tile);
            owned.set(tile, next);
            for (const name of names) if (!tile.classList.contains(name)) tile.classList.add(name);
            for (const [key, value] of data) if (tile.getAttribute(key) !== value) tile.setAttribute(key, String(value));
        }

        function scanNode(node: Element, host: Element, live: Set<Element>) {
            if (node.closest(".quest-ui-home-slot,.quest-ui-home-tile-chips,.quest-ui-home-card-actions-host")) return;
            const parent = node.closest(".quest-ui-home-tile");
            if (parent && live.has(parent)) return;
            let tile: Element | undefined;
            let fiber = api.ReactUtils.getInternalInstance(node);
            for (let depth = 0; fiber && depth < 24; depth++, fiber = fiber.return) {
                const el = fiber.stateNode;
                if (el === host) break;
                const props = fiber.memoizedProps;
                if (el instanceof HTMLElement && props?.onMouseEnter && typeof props.className === "string"
                    && !el.matches("button,a,[role=button]")) tile = el;
                if (!tile || !props?.quest?.config) continue;
                if (live.has(tile) || !host.contains(tile)) break;
                if (tile.classList.contains("quest-ui-home-tile") && !owned.has(tile)) break;
                const quest = QuestsStore.getQuest?.(props.quest.id) ?? props.quest;
                const attrs = questHomeTileProps("", quest);
                applyTileProps(tile, attrs, live);
                break;
            }
        }

        function scan() {
            const live = new Set<Element>();
            const host = root.querySelector(".quest-ui-home-enhanced");
            if (host && api.ReactUtils?.getInternalInstance) {
                for (const node of host.querySelectorAll('[class*="tile" i],[class*="card" i],[aria-labelledby],h1,h2,h3,[role="heading"],img,button')) {
                    scanNode(node, host, live);
                }
            }
            for (const tile of owned.keys()) if (!live.has(tile)) clear(tile);
        }
        let frame = 0;
        function schedule() {
            if (!frame) frame = requestAnimationFrame(() => { frame = 0; scan(); });
        }
        const observer = new MutationObserver(records => {
            if (records.some(({target}) => !(target instanceof Element)
                || !target.closest(".quest-ui-home-slot,.quest-ui-home-tile-chips,.quest-ui-home-card-actions-host"))) schedule();
        });
        observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-labelledby", "src"] });
        const release = session.subscribe(schedule);
        const releaseIgnored = subscribeIgnoredQuests(schedule);
        schedule();
        controller.signal.addEventListener("abort", dispose, { once: true });
        return dispose;
        function dispose() {
            controller.signal.removeEventListener("abort", dispose);
            observer.disconnect();
            releaseIgnored();
            release();
            cancelAnimationFrame(frame);
            for (const tile of owned.keys()) clear(tile);
        }
    }
    function Home({ native }: any) {
        const snapshot = R.useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
        usePreferences();
        // Native-only tabs can replace the host while the snapshot stays ready.
        const cleanup = R.useRef<(() => void) | undefined>(undefined);
        const root = R.useCallback((node: HTMLDivElement | null) => {
            cleanup.current?.();
            cleanup.current = node && !controller.signal.aborted ? decorate(node) : undefined;
        }, []);
        if (controller.signal.aborted || snapshot.kind !== "ready") return native;
        const { header, children } = native.props;
        const { tabs, selectedTab } = header.props;
        const ids = tabs.map((t: any) => t?.id ?? t?.value ?? t?.key ?? t?.tab ?? t?.type);
        const all = ids.find((x: any) => /^all$/i.test(String(x))) ?? ids[0];
        const claimed = ids.find((x: any) => /^claimed$/i.test(String(x))) ?? ids[1];
        if (all == null || claimed == null || ![all, claimed].includes(selectedTab)) return native;
        const search = children.find((c: any) => c?.props?.matchingQuestIds != null);
        if (typeof search?.type === "function") Results = search.type;
        const sections = children.find((c: any) => Array.isArray(c?.props?.sections)
            && typeof c.props.isFetchingCurrentQuests === "boolean")?.props;
        const scope = { allTab: selectedTab === all, allTabId: all, claimedTabId: claimed,
            searchActive: !!search, matchingQuestIds: search?.props.matchingQuestIds,
            NativeResults: search?.type ?? Results, useNativeSections: sections ? () => sections : null };
        return R.createElement(dashboardContext().Provider, { value: { snapshot, refresh: session.refresh } },
            R.createElement("div", { ref: root, style: { display: "contents" } }, R.createElement("style", null, styles ??= homeCss + "\n" + scopeHomeThemeCSS(DEFAULT_HOME_STYLE_NAMES)),
            renderQuestHomeLayout(native.type, { ...native.props, children: [renderQuestHomeSlot(scope), ...children] })));
    }
    function patch(keys: string[], transform: (node: any, props: any) => any) {
        const matches = (fn: unknown) => typeof fn === "function" && keys.every(k => String(fn).includes(k));
        function attach() {
            if (controller.signal.aborted) return false;
            const pair = api.Webpack.getWithKey?.(matches, { searchExports: true });
            if (!pair) return false;
            const [mod, key] = pair;
            if (!mod || !matches(mod[key])) return false;
            const undo = api.Patcher.after("QuestUI", mod, key, (_: any, args: any[], result: any) => {
                function visit(node: any, depth: number): any {
                    if (depth > 5 || !node?.props) return node;
                    const next = transform(node, args[0]);
                    if (next !== node) return next;
                    const children = node.props.children;
                    if (!children || typeof children !== "object") return node;
                    const list = Array.isArray(children) ? children.map(c => visit(c, depth + 1)) : visit(children, depth + 1);
                    return (Array.isArray(children) ? children.every((c, i) => list[i] === c) : list === children) ? node : R.cloneElement(node, {}, list);
                }
                return visit(result, 0);
            });
            if (undo) releases.push(undo);
            return !!undo;
        }
        try {
            if (!attach() && api.Webpack.waitForModule) void Promise.resolve(api.Webpack.waitForModule(matches, { searchExports: true, signal: controller.signal })).then(attach).catch(() => {});
        } catch (error) { console.warn("[QuestUI] Native Quest Home unavailable", error); }
    }
    patch(["selectedTab:", "onSelectTab:", "matchingQuestIds:"], node => {
        const header = node.props.header?.props;
        if (!header) return node;
        if (!Results) Results = api.Webpack.getModule?.((fn: unknown) => {
            if (typeof fn !== "function") return false;
            const source = String(fn);
            return source.includes("matchingQuestIds:") && source.includes("heading-lg/medium") && !source.includes("selectedTab:");
        }, { searchExports: true });
        return Array.isArray(header?.tabs) && typeof header.onSelectTab === "function" && Array.isArray(node.props.children)
            ? R.createElement(Home, { native: node, key: node.key }) : node;
    });
    patch(["questNameHeadingId"], (node, props) => {
        if (!props?.quest || typeof node.props.className !== "string" || !node.props.onMouseEnter) return node;
        return R.cloneElement(node, questHomeTileProps(node.props.className, props.quest));
    });
    return () => { controller.abort(); for (const release of releases.reverse()) release(); };
}
