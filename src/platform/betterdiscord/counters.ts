import { QuestCounts } from "../../dashboard/ShortcutCounters";
import { detailedScopeFromSettings, filterQuests, prioritizedAttention, questStatusCounts } from "../../quests/model";
import { ignoredQuestIds, isIgnoredQuestStateReady, subscribeIgnoredQuests } from "../../quests/ignored/runtime";
import { shortcutStyles } from "../../themes/registry";
import { preferences, refreshAccount, subscribe } from "./controls";
import { questStore, readBetterDiscordQuests, readPreviewAccountId } from "./readHost";
import { createServiceLifecycle } from "../../plugin/lifecycle";
import { nativeComponent } from "./native";

export type Priority = ReturnType<typeof prioritizedAttention>;
const selector = 'a[href^="/quest-home"],a[href="/quests"]';
export function watchCounters(render: (priority: Priority, detailed: boolean) => void) {
    const api = (globalThis as any).BdApi;
    const e = api.React.createElement;
    const CountBadge = nativeComponent("renderBadgeCount", "disableColor");
    const style = document.createElement("style");
    style.textContent = "@scope ([data-questui-launcher]) {\n" + shortcutStyles + "\n}";
    let active = false;
    function StatusBadge({ count, label, color }: { count: number; label: string; color: string; }) {
        if (count <= 0) return null;
        const text = "var(--background-base-lowest)";
        return e("span", { title: label, style: { display: "inline-flex" } },
            CountBadge ? e(CountBadge, { count, color, style: { color: text } }) :
                e("span", { style: { background: color, color: text, borderRadius: 12, paddingInline: 5 } }, count));
    }

    const mounts = new Map<Element, { host: HTMLElement; root: import("react-dom/client").Root }>();
    let status = questStatusCounts([]);
    let priority: Priority = null;
    let account: string | null = null;
    function reconcile(changed = false) {
        if (!active) return;
        const links = new Set(preferences().showQuestsButtonBadges ? document.querySelectorAll(selector) : []);
        for (const [link, mount] of mounts) if (!links.has(link)) {
            mounts.delete(link);
            mount.root.unmount();
            mount.host.remove();
        }
        for (const link of links) {
            let mount = mounts.get(link);
            const fresh = !mount;
            if (!mount) {
                const host = document.createElement("span");
                host.className = "quest-ui-badges";
                host.style.cssText = "display:flex;gap:5px;flex-shrink:0;align-items:center;justify-content:flex-end;margin-left:6px";
                mount = { host, root: api.ReactDOM.createRoot(host) };
                mounts.set(link, mount);
            }
            if (mount.host.parentElement !== link) link.append(mount.host);
            if (fresh || changed) mount.root.render(e(QuestCounts, { status, StatusBadge }));
        }
    }
    function paint() {
        render(priority, preferences().detailedStatus);
        reconcile(true);
    }
    function refresh() {
        if (!active) return;
        refreshAccount();
        const id = readPreviewAccountId(api);
        const snapshot = readBetterDiscordQuests(api);
        if (snapshot.kind !== "ready" && account === id && id) return;
        account = id;
        const ignored = ignoredQuestIds();
        const visible = id && isIgnoredQuestStateReady() ? snapshot.quests.filter(q => !ignored.has(q.id)) : [];
        const next = questStatusCounts(visible);
        const prefs = preferences();
        const selected = prioritizedAttention(prefs.detailedStatus
            ? questStatusCounts(filterQuests(visible, detailedScopeFromSettings(prefs as any))) : next);
        const samePriority = priority?.status === selected?.status && priority?.count === selected?.count;
        priority = selected;
        if (samePriority && (Object.keys(next) as (keyof typeof next)[]).every(k => next[k] === status[k])) return;
        status = next;
        paint();
    }
    const observer = new MutationObserver(records => {
        if (records.some(r => r.type === "attributes" ? (r.target as Element).matches(selector) || mounts.has(r.target as Element)
            : mounts.has(r.target as Element) && mounts.get(r.target as Element)?.host.parentNode !== r.target ||
                [...r.addedNodes, ...r.removedNodes].some(n => n instanceof Element && (n.matches(selector) || n.querySelector(selector))))) reconcile();
    });
    function configure() {
        if (!active) return;
        observer.disconnect();
        if (preferences().showQuestsButtonBadges) observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["href"] });
        paint();
    }
    // Capture real store instances. A lazy proxy may resolve to a replacement at shutdown.
    const stores = [api.Webpack.getStore("UserStore"), questStore(api)];
    let off: (() => void) | undefined;
    let release: (() => void) | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const lifecycle = createServiceLifecycle([
        { start() { document.head.append(style); }, stop() { style.remove(); } },
        ...stores.filter(store => store?.addChangeListener && store.removeChangeListener).map(store => ({
            start() { store.addChangeListener(refresh); },
            stop() { store.removeChangeListener(refresh); }
        })),
        { start() { off = subscribe(() => { refresh(); configure(); }); }, stop() { off?.(); } },
        { start() { release = subscribeIgnoredQuests(refresh); }, stop() { release?.(); } },
        { start() { timer = setInterval(refresh, 60000); }, stop() { clearInterval(timer); } },
        {
            start() { active = true; refresh(); configure(); },
            stop() {
                active = false;
                observer.disconnect();
                const errors: unknown[] = [];
                for (const { root, host } of mounts.values()) {
                    try { root.unmount(); } catch (error) { errors.push(error); }
                    finally { host.remove(); }
                }
                mounts.clear();
                if (errors.length) throw new AggregateError(errors, "Quest counter cleanup failed.");
            }
        }
    ]);
    lifecycle.start();
    return lifecycle.stop;
}
