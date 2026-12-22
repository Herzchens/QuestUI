import { LocaleStore, useEffect } from "@webpack/common";
import { getHomeNativeLabels } from "./nativeLabelsRuntime";
import settings from "../plugin/settings";
import { isCurrentAccountSession, type AccountSession } from "../plugin/accountSession";
import { getOrionControlSnapshot, getOrionIntegrationHealth, subscribeOrionControlState } from "../orion/integration";
import { orionQuestTagState } from "../orion/controls";
import { homeOrionLabel, isHomeFeaturedLabel, isNativeHomeFilterLabel, isNativeHomeSortLabel, isHomeNitroUpsellLabel, isHomeOverflowMenuLabel, homePrimaryAction, isHomeSecondaryAction } from "./presentationLogic";

const TOOLBAR = "quest-ui-home-native-tools";
const TOOL = "quest-ui-home-native-tool";
const CHIP_ROW = "quest-ui-home-tile-chips";
const CHIP = "quest-ui-home-tile-chip";
const TASK_CHIP = "quest-ui-home-tile-task-chip";
const STATUS_CHIP = "quest-ui-home-tile-orion-chip";
const NITRO = "quest-ui-home-native-nitro-upsell";
const MENU = "quest-ui-home-native-overflow-menu";
const SECONDARY = "quest-ui-home-native-secondary-action";
const PRIMARY = "quest-ui-home-native-primary-action";
const ACTION_ROW = "quest-ui-home-native-action-row";
const CARD_ACTIONS = "quest-ui-home-card-actions-host";
export type HomeCardMount = { id: string; key: string; target: Element; hasNativePrimary: boolean; };
const FEATURED = "quest-ui-home-tile-featured-replaced";
const CONTROL = "button,[role=button],[role=combobox]";
function label(node: Element) {
    return (node.getAttribute("aria-label") || node.textContent || "").trim();
}
function onlyControl(node: Element): Element | null {
    if (node.matches(CONTROL)) return node;
    const controls = node.querySelectorAll(CONTROL);
    return controls.length === 1 ? controls[0] : null;
}

/** Preserve native controls and menus. Decorate only a recognized two-control
 * toolbar outside the tile and QuestUI-owned content. */
function nativeToolbars(host: HTMLElement): Map<Element, string> {
    const marked = new Map<Element, string>();
    for (const filter of host.querySelectorAll(CONTROL)) {
        if (!isNativeHomeFilterLabel(label(filter), getHomeNativeLabels()) || filter.closest(".quest-ui-home-tile,.quest-ui-home-slot")) continue;
        let item: Element = filter;
        for (let depth = 0; depth < 3 && item.parentElement && item.parentElement !== host; depth++) {
            const parent = item.parentElement;
            const children = [...parent.children];
            if (children.length === 2 && children.includes(item)) {
                const other = children.find(child => child !== item)!;
                const sort = onlyControl(other);
                if (onlyControl(item) === filter && sort && isNativeHomeSortLabel(label(sort), getHomeNativeLabels())) {
                    marked.set(parent, TOOLBAR);
                    marked.set(filter, TOOL);
                    marked.set(sort, TOOL);
                    break;
                }
            }
            if (children.length !== 1) break;
            item = parent;
        }
    }
    return marked;
}

/** Discord can omit aria-label on its icon-only overflow button. Recognize
 * the native horizontal three-dot glyph without assuming a hashed class name.
 * The geometry check is restricted to the glyph, not a scrolling card box. */
const knownOverflowPaths = new WeakMap<SVGPathElement, string>();
function hasOverflowCircles(svg: SVGSVGElement): boolean {
    const circles = [...svg.querySelectorAll("circle")];
    if (circles.length !== 3) return false;
    const ys = circles.map(node => Number(node.getAttribute("cy")));
    const xs = circles.map(node => Number(node.getAttribute("cx")));
    return Math.max(...ys) - Math.min(...ys) < 1 && new Set(xs).size === 3;
}

function isOverflowPath(path: SVGPathElement): boolean {
    const d = path.getAttribute("d") ?? "";
    if ((d.match(/[Mm]/g)?.length ?? 0) !== 3) return false;
    // Hidden SVGs can report zero geometry. Retain a verified glyph only
    // while its actual path remains unchanged.
    if (knownOverflowPaths.get(path) === d) return true;
    try {
        const box = path.getBBox();
        if (box.height > 0 && box.width / box.height >= 2.5) {
            knownOverflowPaths.set(path, d);
            return true;
        }
    } catch { /* Detached SVG; retry on the next structural change. */ }
    return false;
}

function isNativeOverflowControl(control: Element): boolean {
    const name = control.getAttribute("aria-label") || control.getAttribute("title") || control.getAttribute("data-tooltip") || "";
    if (isHomeOverflowMenuLabel(name, getHomeNativeLabels())) return true;
    if (control.textContent?.trim()) return false;
    const svg = control.querySelector("svg");
    if (!svg || control.querySelectorAll("svg").length !== 1) return false;
    if (hasOverflowCircles(svg)) return true;
    for (const path of svg.querySelectorAll("path")) if (isOverflowPath(path)) return true;
    return false;
}

function actionLabel(control: Element): string {
    // textContent retains the full native string even when CSS ellipsizes it.
    return (control.textContent?.trim() || label(control)).trim();
}

type ActionGroup = { child: Element; controls: Element[]; };

function isActionGroup(group: ActionGroup): boolean {
    return group.controls.length === 1 && !!actionLabel(group.controls[0])
        && !isNativeOverflowControl(group.controls[0])
        && group.child.textContent?.trim() === group.controls[0].textContent?.trim();
}

function markActionGroups(row: Element, groups: ActionGroup[], primary: Element | null, secondary: Set<Element>, marks: Map<Element, string>) {
    marks.set(row, ACTION_ROW);
    for (const group of groups) {
        const control = group.controls[0];
        if (control === primary) marks.set(group.child, PRIMARY);
        else if (secondary.has(control)) {
            if (group.child !== control) marks.delete(control);
            marks.set(group.child, SECONDARY);
        }
    }
}

function markSingleAction(row: Element, item: Element, anchor: Element, primary: Element | null, marks: Map<Element, string>) {
    marks.set(row, ACTION_ROW);
    if (primary) marks.set(item, PRIMARY);
    else {
        if (item !== anchor) marks.delete(anchor);
        marks.set(item, SECONDARY);
    }
}

function markActionRow(tile: Element, anchor: Element, controls: Element[], primary: Element | null, secondary: Set<Element>, marks: Map<Element, string>) {
    let item = anchor;
    let single: { row: Element; item: Element; } | undefined;
    for (let depth = 0; depth < 4; depth++) {
        const row = item.parentElement;
        if (!row || row === tile || row.matches("button,a,[role=button]")) break;
        const children = [...row.children].filter(child => !child.classList.contains(CARD_ACTIONS));
        if (children.length === 1 && !single) single = { row, item };
        const groups = children.map(child => ({
            child,
            controls: controls.filter(control => child === control || child.contains(control))
        }));
        if (children.length >= 2 && children.length <= 4 && groups.every(isActionGroup)) {
            markActionGroups(row, groups, primary, secondary, marks);
            return;
        }
        if (children.length !== 1) break;
        item = row;
    }
    if (single && !primary && !secondary.has(anchor)) marks.set(single.row, ACTION_ROW);
    else if (single) markSingleAction(single.row, single.item, anchor, primary, marks);
}

function findNativePrimary(controls: Element[], state: string, task: string, labels: string[], localized: ReturnType<typeof getHomeNativeLabels>): Element | null {
    const semantic = state === "available" ? "quest-ui-native-home-enroll" : state === "in-progress" ? "quest-ui-native-home-active" : null;
    const marked = semantic ? controls.findIndex(control => control.classList.contains(semantic)) : -1;
    const index = marked >= 0 ? marked : homePrimaryAction(state, task, labels, localized);
    return index >= 0 ? controls[index] : null;
}

function findSecondaryActions(controls: Element[], primary: Element | null, state: string, labels: string[], campaign: string | null, localized: ReturnType<typeof getHomeNativeLabels>) {
    // Promotional CTA discovery is independent of finding a primary button.
    // Never infer that every sibling of a primary CTA is disposable.
    return new Set(controls.filter((control, i) =>
        control !== primary && !control.classList.contains("quest-ui-native-home-enroll") && !control.classList.contains("quest-ui-native-home-active") && !isNativeOverflowControl(control) && isHomeSecondaryAction(state, labels[i], campaign, localized)));
}

function markPrimaryAction(tile: Element, marks: Map<Element, string>) {
    const controls = [...tile.querySelectorAll("button,[role=button],a[href]")].filter(node =>
        !node.parentElement?.closest("button,[role=button],a[href]") && !node.closest("." + CHIP_ROW + ",." + CARD_ACTIONS));
    const state = tile.getAttribute("data-questui-home-real-state") ?? tile.getAttribute("data-questui-home-card-state") ?? "";
    const task = tile.getAttribute("data-questui-home-task") ?? "";
    const campaign = tile.getAttribute("data-questui-home-campaign-action");
    const labels = controls.map(actionLabel);
    const localized = getHomeNativeLabels();
    const primary = findNativePrimary(controls, state, task, labels, localized);
    const secondary = findSecondaryActions(controls, primary, state, labels, campaign, localized);
    for (const control of secondary) marks.set(control, SECONDARY);
    // A console launch check stays accessible beside the execution controls.
    // Use its native footer without suppressing either control as a replacement CTA.
    const launchCheck = state === "in-progress" ? controls.find((_, i) => /^check for launches$/i.test(labels[i].trim())) : undefined;
    const anchor = primary ?? launchCheck ?? secondary.values().next().value;
    if (!anchor) return;
    markActionRow(tile, anchor, controls, primary, secondary, marks);
}

type TileDecoration = { row: HTMLDivElement; task: HTMLSpanElement; status: HTMLSpanElement; };

function setText(node: HTMLElement, value: string) {
    if (node.textContent !== value) node.textContent = value;
}

function clearTile(decoration: TileDecoration) {
    decoration.row.remove();
}

function updateTileChips(tile: Element, taskLabel: string, state: ReturnType<typeof orionQuestTagState>, existing?: TileDecoration): TileDecoration {
    const decoration = existing ?? (() => {
        const row = document.createElement("div");
        const task = document.createElement("span");
        const status = document.createElement("span");
        row.className = CHIP_ROW;
        task.className = CHIP + " " + TASK_CHIP;
        status.className = CHIP + " " + STATUS_CHIP;
        row.append(task, status);
        return { row, task, status };
    })();
    setText(decoration.task, taskLabel);
    const copy = homeOrionLabel(state);
    setText(decoration.status, copy ?? "");
    if (decoration.status.hidden !== (copy == null)) decoration.status.hidden = copy == null;
    if (state) {
        if (decoration.status.dataset.state !== state) decoration.status.dataset.state = state;
        const aria = "Orion state: " + copy;
        if (decoration.status.getAttribute("aria-label") !== aria) decoration.status.setAttribute("aria-label", aria);
    } else {
        if (decoration.status.hasAttribute("data-state")) decoration.status.removeAttribute("data-state");
        if (decoration.status.hasAttribute("aria-label")) decoration.status.removeAttribute("aria-label");
    }
    if (decoration.row.parentElement !== tile) tile.append(decoration.row);
    return decoration;
}

/** Read-only discovery. Keep existing marks for hidden badges, so a zero-size
 * measurement after hiding cannot oscillate between different DOM ancestors. */
function collectFeatured(tile: Element, previous: ReadonlyMap<Element, string>, marks: Map<Element, string>) {
    for (const leaf of tile.querySelectorAll("span,div")) {
        if (leaf.children.length || leaf.closest("." + CHIP_ROW) || !isHomeFeaturedLabel(leaf.textContent ?? "", getHomeNativeLabels())
            || leaf.closest("button,a,[role=button],[role=link]")) continue;
        let badge = leaf;
        for (let depth = 0; depth < 2; depth++) {
            const parent = badge.parentElement;
            if (!parent || parent === tile || parent.children.length !== 1
                || !isHomeFeaturedLabel(parent.textContent ?? "", getHomeNativeLabels()) || parent.matches("button,a,[role=button],[role=link]")) break;
            if (previous.get(parent) === FEATURED) { badge = parent; continue; }
            const bounds = parent.getBoundingClientRect();
            if (bounds.width <= 0 || bounds.height <= 0 || bounds.width > 150 || bounds.height > 40) break;
            badge = parent;
        }
        marks.set(badge, FEATURED);
    }
}

type TileMarkOptions = { badges: boolean; nitro: boolean; clutter: boolean; };

function collectControlMarks(tile: Element, options: TileMarkOptions, marks: Map<Element, string>) {
    for (const control of tile.querySelectorAll("button,[role=button]")) {
        if (control.closest("." + CHIP_ROW + ",." + CARD_ACTIONS)) continue;
        if (options.clutter && isNativeOverflowControl(control)) marks.set(control, MENU);
        else if (options.nitro && isHomeNitroUpsellLabel(label(control), getHomeNativeLabels())) marks.set(control, NITRO);
    }
}

function collectNitroMarks(tile: Element, marks: Map<Element, string>) {
    for (const leaf of tile.querySelectorAll("span")) {
        if (leaf.children.length || !isHomeNitroUpsellLabel(leaf.textContent ?? "", getHomeNativeLabels()) || leaf.closest("button,[role=button]")) continue;
        const parent = leaf.parentElement;
        const badge = parent && parent !== tile && isHomeNitroUpsellLabel(parent.textContent ?? "", getHomeNativeLabels()) ? parent : leaf;
        marks.set(badge, NITRO);
    }
}

function collectTileMarks(tile: Element, previous: ReadonlyMap<Element, string>, options: TileMarkOptions) {
    const marks = new Map<Element, string>();
    if (options.badges && tile.hasAttribute("data-questui-home-task")) collectFeatured(tile, previous, marks);
    if (options.nitro || options.clutter) collectControlMarks(tile, options, marks);
    if (options.nitro) collectNitroMarks(tile, marks);
    markPrimaryAction(tile, marks);
    return marks;
}

function applyMarks(previous: ReadonlyMap<Element, string>, next: ReadonlyMap<Element, string>) {
    for (const [element, cls] of previous) if (next.get(element) !== cls) element.classList.remove(cls);
    for (const [element, cls] of next) if (!element.classList.contains(cls)) element.classList.add(cls);
}

export function useHomeNativePresentation(host: HTMLDivElement | null, enabled: boolean, session: AccountSession, onCardMounts?: (mounts: readonly HomeCardMount[]) => void) {
    const { orionIntegration } = settings.use(["orionIntegration"]);
    useEffect(() => {
        if (!host || !enabled) return;
        const root = host;
        const TILE = ".quest-ui-home-tile";
        const GRID = "quest-ui-home-density-grid-native";
        let frame = 0;
        let structureDirty = true;
        let orionDirty = true;
        let live = new Set<Element>();
        let layoutMarks = new Map<Element, string>();
        const dirtyTiles = new Set<Element>();
        const tileMarks = new Map<Element, Map<Element, string>>();
        const chips = new Map<Element, TileDecoration>();
        const cardMounts = new Map<Element, HomeCardMount & { anchor: Element; }>();
        let mountSequence = 0;

        function clear() {
            if (cardMounts.size) {
                for (const mount of cardMounts.values()) mount.target.remove();
                cardMounts.clear();
                onCardMounts?.([]);
            }
            applyMarks(layoutMarks, new Map());
            layoutMarks.clear();
            for (const marks of tileMarks.values()) applyMarks(marks, new Map());
            tileMarks.clear();
            for (const decoration of chips.values()) clearTile(decoration);
            chips.clear();
            live.clear();
            dirtyTiles.clear();
        }

        function readStructure() {
            const nextLive = new Set(root.querySelectorAll(TILE));
            for (const tile of nextLive) if (!live.has(tile)) dirtyTiles.add(tile);
            live = nextLive;
            const nextLayout = nativeToolbars(root);
            const parents = new Set([...live].map(tile => tile.parentElement).filter((p): p is HTMLElement => !!p));
            for (const parent of parents) {
                if ([...parent.children].every(child => child.matches(TILE)) && getComputedStyle(parent).display === "grid")
                    nextLayout.set(parent, GRID);
            }
            structureDirty = false;
            return nextLayout;
        }

        function readDirtyMarks(options: TileMarkOptions) {
            const nextMarks = new Map<Element, Map<Element, string>>();
            for (const tile of dirtyTiles) if (live.has(tile)) {
                nextMarks.set(tile, collectTileMarks(tile, tileMarks.get(tile) ?? new Map(), options));
            }
            return nextMarks;
        }

        function readChipUpdates(options: TileMarkOptions, updateChips: Set<Element>) {
            const snapshot = options.badges && orionIntegration === true && getOrionIntegrationHealth(true).kind === "connected" ? getOrionControlSnapshot() : null;
            const chipUpdates = new Map<Element, { task: string; state: ReturnType<typeof orionQuestTagState>; }>();
            for (const tile of updateChips) {
                if (!live.has(tile) || !options.badges || tile.classList.contains("quest-ui-home-tile-claimed")) continue;
                const task = tile.getAttribute("data-questui-home-task");
                if (!task) continue;
                const id = tile.getAttribute("data-questui-home-orion-id");
                const state = id && tile.classList.contains("quest-ui-home-tile-in-progress") ? orionQuestTagState(snapshot, id) : null;
                chipUpdates.set(tile, { task, state });
            }
            return chipUpdates;
        }

        function reconcileTileMarks(nextMarks: Map<Element, Map<Element, string>>) {
            for (const [tile, marks] of tileMarks) if (!live.has(tile)) {
                applyMarks(marks, new Map());
                tileMarks.delete(tile);
            }
            for (const [tile, marks] of nextMarks) {
                applyMarks(tileMarks.get(tile) ?? new Map(), marks);
                tileMarks.set(tile, marks);
            }
        }

        function reconcileCardMount(tile: Element, marks: Map<Element, string>): boolean {
            const id = tile.getAttribute("data-questui-home-quest-id");
            const state = tile.getAttribute("data-questui-home-real-state");
            const old = cardMounts.get(tile);
            if (!id || !/^[0-9]{1,32}$/.test(id) || !state || state === "expired" || state === "claimed") {
                old?.target.remove();
                return cardMounts.delete(tile);
            }
            const row = [...marks].find(([, cls]) => cls === ACTION_ROW)?.[0];
            const anchor = row ?? tile;
            const hasNativePrimary = [...marks.values()].includes(PRIMARY);
            let mount = old;
            let changed = false;
            if (!mount || mount.id !== id) {
                mount?.target.remove();
                const target = document.createElement("span");
                target.className = CARD_ACTIONS;
                mount = { id, target, anchor, hasNativePrimary, key: `${id}:${++mountSequence}` };
                cardMounts.set(tile, mount);
                changed = true;
            } else if (mount.anchor !== anchor || mount.hasNativePrimary !== hasNativePrimary) {
                mount = { ...mount, anchor, hasNativePrimary };
                cardMounts.set(tile, mount);
                changed = true;
            }
            if (mount.target.parentElement !== anchor) anchor.append(mount.target);
            return changed;
        }

        function reconcileCardMounts(nextMarks: Map<Element, Map<Element, string>>) {
            if (!onCardMounts) return;
            let changed = false;
            for (const [tile, mount] of cardMounts) if (!live.has(tile)) {
                mount.target.remove();
                cardMounts.delete(tile);
                changed = true;
            }
            for (const [tile, marks] of nextMarks) {
                if (reconcileCardMount(tile, marks)) changed = true;
            }
            if (changed) onCardMounts([...cardMounts.values()]);
        }

        function reconcileChips(options: TileMarkOptions, updateChips: Set<Element>, chipUpdates: ReturnType<typeof readChipUpdates>) {
            for (const [tile, decoration] of chips) if (!live.has(tile) || !options.badges || (updateChips.has(tile) && !chipUpdates.has(tile))) {
                clearTile(decoration);
                chips.delete(tile);
            }
            for (const [tile, value] of chipUpdates) chips.set(tile, updateTileChips(tile, value.task, value.state, chips.get(tile)));
        }

        function refresh() {
            frame = 0;
            if (!isCurrentAccountSession(session) || root.getAttribute("data-questui-home-status") === "claimed") {
                clear();
                structureDirty = true;
                return;
            }
            const options = {
                badges: root.getAttribute("data-questui-home-task-badge") !== "false" || root.getAttribute("data-questui-home-orion-badge") !== "false",
                nitro: root.getAttribute("data-questui-home-hide-nitro") === "true",
                clutter: root.getAttribute("data-questui-home-less-clutter") === "true"
            };
            // READ PHASE. Resolve native structure once, not for every Orion
            // update. Geometry reads are limited to new/changed native nodes.
            const nextLayout = structureDirty ? readStructure() : layoutMarks;
            const nextMarks = readDirtyMarks(options);
            const updateChips = orionDirty ? live : dirtyTiles;
            const chipUpdates = readChipUpdates(options, updateChips);

            // WRITE PHASE. No computed style, SVG bounds or layout read below.
            applyMarks(layoutMarks, nextLayout);
            layoutMarks = nextLayout;
            reconcileTileMarks(nextMarks);
            reconcileCardMounts(nextMarks);
            reconcileChips(options, updateChips, chipUpdates);
            dirtyTiles.clear();
            orionDirty = false;
        }
        const schedule = () => { if (!frame) frame = requestAnimationFrame(refresh); };

        function markRootDirty(record: MutationRecord) {
            if (record.attributeName === "data-questui-home-status") structureDirty = true;
            for (const tile of live) dirtyTiles.add(tile);
            if (record.attributeName === "data-questui-home-status" || record.attributeName === "data-questui-home-task-badge" || record.attributeName === "data-questui-home-orion-badge") orionDirty = true;
        }

        function isOwnedChildMutation(record: MutationRecord, tile: Element): boolean {
            if (record.type !== "childList") return false;
            const nodes = [...record.addedNodes, ...record.removedNodes];
            if (!nodes.length) return false;
            if (nodes.every(node => node instanceof Element && node.classList.contains(CARD_ACTIONS))) {
                const mount = cardMounts.get(tile);
                if (!mount || mount.target.parentElement === mount.anchor) return true;
            }
            // Ignore our own append, but repair a native removal of a chip row.
            if (nodes.every(node => node instanceof Element && node.classList.contains(CHIP_ROW))) {
                return !live.has(tile) || chips.get(tile)?.row.parentElement === tile;
            }
            return false;
        }

        function isProgressTextMutation(record: MutationRecord, target: Element, tile: Element): boolean {
            return record.type === "characterData" && !target.closest("button,[role=button],a[href]")
                && !isHomeFeaturedLabel(target.textContent ?? "", getHomeNativeLabels()) && !isHomeNitroUpsellLabel(target.textContent ?? "", getHomeNativeLabels())
                && !tileMarks.get(tile)?.has(target) && !target.closest("." + FEATURED + ",." + NITRO);
        }

        function markMutation(record: MutationRecord): boolean {
            const target = record.target instanceof Element ? record.target : record.target.parentElement;
            if (!target || target.closest("." + CHIP_ROW + ",." + CARD_ACTIONS)) return false;
            if (target === root && record.type === "attributes") {
                markRootDirty(record);
                return true;
            }
            const tile = target.closest(TILE);
            if (tile) {
                if (isOwnedChildMutation(record, tile)) return false;
                if (!live.has(tile)) structureDirty = true;
                if (isProgressTextMutation(record, target, tile)) return false;
                dirtyTiles.add(tile);
                return true;
            }
            if (target.closest(".quest-ui-home-slot,.quest-ui-home-header-island,[role=tab]")) return false;
            structureDirty = true;
            return true;
        }

        const observer = new MutationObserver(records => {
            let changed = false;
            for (const record of records) if (markMutation(record)) changed = true;
            if (changed) schedule();
        });
        observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [
            "data-questui-home-orion-id", "data-questui-home-task", "data-questui-home-card-state", "data-questui-home-status", "data-questui-home-quest-id", "data-questui-home-real-state",
            "data-questui-home-task-badge", "data-questui-home-orion-badge", "data-questui-home-hide-nitro", "data-questui-home-less-clutter", "data-questui-home-campaign-action",
            "aria-label", "aria-haspopup", "title"
        ] });
        const release = orionIntegration === true ? subscribeOrionControlState(() => { orionDirty = true; schedule(); }) : undefined;
        const localeChanged = () => {
            structureDirty = true;
            for (const tile of live) dirtyTiles.add(tile);
            schedule();
        };
        LocaleStore?.addChangeListener?.(localeChanged);
        refresh();
        return () => {
            LocaleStore?.removeChangeListener?.(localeChanged);
            observer.disconnect();
            release?.();
            if (frame) cancelAnimationFrame(frame);
            clear();
        };
    }, [host, enabled, session, orionIntegration, onCardMounts]);
}
