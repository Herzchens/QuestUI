import ErrorBoundary from "@components/ErrorBoundary";
import { React, ReactDOM, showToast, useState } from "@webpack/common";
import type { ComponentType, Context, ReactElement, ReactNode } from "react";
import { useQuestSnapshot } from "../quests/data";
import { useIgnoredQuests } from "../quests/ignored/runtime";
import { effectiveRewardSelection } from "../quests/ignored/logic";
import { normalizeDashboardRewardPreset, serializeDashboardRewardKinds, parseDashboardRewardKinds } from "../quests/rewardFilters";
import { isCurrentAccountSession, type AccountSession } from "../plugin/accountSession";
import { saveHomePreferences, useHomePreferences } from "./preferences";
import { HomeProductControls } from "./ProductControls";
import { DashboardNoticeLane } from "../dashboard/DashboardNoticeLane";
import { QuestReloadControl } from "../quests/reload/QuestReloadControl";
import { UpdateCenterIndicator } from "../updates/UpdateCenter";
import { EventLogButton } from "../eventLog/EventLogViewer";
import { useHomeContrast } from "./contrast";
import { HomeCategoryResults } from "./CategoryResults";
import { useHomeNativePresentation, type HomeCardMount } from "./nativePresentation";
import { HomeCardActions, blockIgnoredHomeAccept } from "./HomeCardActions";
import { PreviewFeatureBadge } from "./PreviewFeatureBadge";
import { HomeClaimedHistory } from "./HomeClaimedHistory";
import { HomeBatchControls, type NativeHomeScope } from "./BatchControls";
import "./home.css";
import { useSurfaceThemeClassName } from "../themes/runtime";
import { renderHomeSettings } from "./SettingsEditor";
import { questHomeProgress, sameHomePreferences, chooseHomePreset, editHomePreference, type HomePreferences, HOME_STATUS_FILTERS, homeStatusLabel, homeStatusCounts, type HomeStatusCounts, type HomeStatusFilter, homeStatusMatches, homeCatalogueSelection, type HomeCatalogueFilters, DEFAULT_HOME_CATALOGUE_FILTERS, DEFAULT_HOME_DISPLAY_FILTERS } from "./logic";

// The original hero artwork was distributed as a local patch and is not yet
// tracked in the repository. A missing optional asset must never prevent startup.
function getHomeHeroArtwork(): string | undefined {
    try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const artwork = require("./heroArtwork")?.DEFAULT_HOME_HERO_ARTWORK;
        return typeof artwork === "string" && artwork.startsWith("data:image/") ? artwork : undefined;
    } catch { return undefined; }
}
let homeHeroArtwork: string | undefined;
let homeHeroResolved = false;
function resolveHomeHeroArtwork() {
    if (!homeHeroResolved) {
        homeHeroArtwork = getHomeHeroArtwork();
        homeHeroResolved = true;
    }
    return homeHeroArtwork;
}

type HomeDraft = { base: HomePreferences; draft: HomePreferences; };
type HomeLayoutContext = {
    edit: HomeDraft | null;
    setEdit: (value: HomeDraft | null | ((current: HomeDraft | null) => HomeDraft | null)) => void;
    drawer: HTMLDivElement | null;
    search: ReactNode;
    statusFilter: HomeStatusFilter;
    cardMounts: readonly HomeCardMount[];
    fallbackNavigation: ReactNode;
    categoryResults: boolean;
    nativeCategoryFallback: ReactNode;
};
let homeContext: Context<HomeLayoutContext | null> | undefined;
function layoutContext() {
    return homeContext ??= React.createContext<HomeLayoutContext | null>(null);
}
type NativeLayoutProps = { header?: ReactNode; banner?: ReactNode; backdrop?: ReactNode; children?: ReactNode; [key: string]: unknown; };

// Only move the exact native search shape identified in the verified layout.
// Any Discord layout change keeps the original header and its own controls.
export function splitHomeHeader(header: ReactNode) {
    const unchanged = { header, search: null as ReactNode };
    if (!React.isValidElement<{ endContent?: ReactNode; }>(header)) return unchanged;
    const end = header.props.endContent;
    if (!React.isValidElement<{ children?: ReactNode; }>(end) || !Array.isArray(end.props.children) || end.props.children.length !== 2) return unchanged;
    const [search, rest] = end.props.children;
    if (!React.isValidElement<{ query?: unknown; onChange?: unknown; onClear?: unknown; }>(search) || typeof search.props.query !== "string" || typeof search.props.onChange !== "function" || typeof search.props.onClear !== "function") return unchanged;
    return { header: React.cloneElement(header, { endContent: React.cloneElement(end, {}, rest) }), search };
}
function SettingsIcon() {
    return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><g transform="translate(1 -0.75)"><path d="M10 2h4l.7 3 2.1 1.2 3-.9 2 3.5-2.3 2.1v2.4l2.3 2.1-2 3.5-3-.9-2.1 1.2-.7 3h-4l-.7-3-2.1-1.2-3 .9-2-3.5 2.3-2.1V9.9L2.2 7.8l2-3.5 3 .9 2.1-1.2Z" /><circle cx="12" cy="12" r="3" /></g></svg>;
}

export function HomeSettingsTrigger({ session, editing, onToggle, homeReveal = false }: { session: AccountSession; editing: boolean; onToggle: () => void; homeReveal?: boolean; }) {
    return <button type="button" className="quest-ui-home-quick-toggle" aria-label="Quest Home Settings" aria-expanded={editing} title="Quest Home Settings" onClick={() => {
        if (isCurrentAccountSession(session)) onToggle();
    }}><SettingsIcon />{homeReveal && <span className="quest-ui-home-header-reveal" aria-hidden="true"><span><span>Settings</span></span></span>}</button>;
}

function HomeHeaderTools({ trigger, enabled, editing }: { trigger: ReactNode; enabled: boolean; editing: boolean; }) {
    const contrast = useHomeContrast();
    const item = (control: ReactNode) => <div className="quest-ui-home-header-item">{control}</div>;
    return <div className={editing || !enabled ? "quest-ui-home-header-island quest-ui-home-header-single" : "quest-ui-home-header-island"} ref={contrast} role="group" aria-label="Quest Home tools">
        {enabled && !editing && <>
            {item(<ErrorBoundary noop><QuestReloadControl homeReveal /></ErrorBoundary>)}
            {item(<ErrorBoundary noop><UpdateCenterIndicator homeReveal /></ErrorBoundary>)}
            {item(<ErrorBoundary noop><EventLogButton homeReveal /></ErrorBoundary>)}
            {item(<ErrorBoundary noop><DashboardNoticeLane compact homeReveal /></ErrorBoundary>)}
        </>}
        {item(trigger)}
    </div>;
}

type NativeTabId = string | number;
type NativeHeader = { selectedTab?: NativeTabId; onSelectTab?: (id: NativeTabId) => void; tabs?: unknown; };
const tabPrefix = "questui-home-status-";
function statusTabId(status: HomeStatusFilter, scope: NativeHomeScope): NativeTabId {
    return status === "all" ? scope.allTabId! : status === "claimed" ? scope.claimedTabId! : tabPrefix + status;
}
export function extendHomeTabs(header: ReactNode, scope: NativeHomeScope | undefined, filter: HomeStatusFilter, onFilter: (status: HomeStatusFilter) => void, counts?: Partial<HomeStatusCounts>) {
    if (!scope || scope.allTabId == null || scope.claimedTabId == null || !React.isValidElement<NativeHeader>(header)) return null;
    const { tabs, onSelectTab, selectedTab } = header.props;
    if (typeof onSelectTab !== "function" || !Array.isArray(tabs) || selectedTab !== scope.allTabId && selectedTab !== scope.claimedTabId) return null;
    for (const key of ["id", "value", "key", "tab", "type"] as const) {
        const all = tabs.find(tab => tab && typeof tab === "object" && tab[key] === scope.allTabId);
        const claimed = tabs.find(tab => tab && typeof tab === "object" && tab[key] === scope.claimedTabId);
        if (!all || !claimed) continue;
        const title = ["label", "name", "title", "text"].find(field => Object.hasOwn(all, field) && Object.hasOwn(claimed, field));
        if (!title) continue;
        const entries = HOME_STATUS_FILTERS.map(status => ({ ...(status === "claimed" ? claimed : all), [key]: statusTabId(status, scope), [title]: homeStatusLabel(status, counts) }));
        const extras = tabs.filter(tab => tab !== all && tab !== claimed);
        return React.cloneElement(header, {
            tabs: [...entries, ...extras],
            selectedTab: selectedTab === scope.claimedTabId ? scope.claimedTabId : statusTabId(filter === "claimed" ? "all" : filter, scope),
            onSelectTab: (id: NativeTabId) => {
                const status = HOME_STATUS_FILTERS.find(value => statusTabId(value, scope) === id);
                if (!status) { onSelectTab(id); return; }
                onFilter(status);
                const nativeId = status === "claimed" ? scope.claimedTabId! : scope.allTabId!;
                if (nativeId !== selectedTab) onSelectTab(nativeId);
            }
        });
    }
    return null;
}
function nativeScope(native: NativeLayoutProps): NativeHomeScope | undefined {
    const first = Array.isArray(native.children) ? native.children[0] : null;
    if (!React.isValidElement<{ children?: ReactNode; }>(first) || first.key !== "questui-home-slot") return;
    const child = first.props.children;
    return React.isValidElement<{ scope?: NativeHomeScope; }>(child) ? child.props.scope : undefined;
}
function HomeStatusNavigation({ filter, onFilter, counts }: { filter: HomeStatusFilter; onFilter: (status: HomeStatusFilter) => void; counts?: Partial<HomeStatusCounts>; }) {
    return <div className="quest-ui-home-status-nav" role="group" aria-label="Quest status filter">
        {HOME_STATUS_FILTERS.map(status => <button key={status} type="button" className={filter === status ? "quest-ui-home-status-selected" : "quest-ui-home-status-option"} aria-pressed={filter === status} onClick={() => onFilter(status)}>{homeStatusLabel(status, counts)}</button>)}
    </div>;
}

// The verified native header uses a horizontal row containing the optional
// search and Orb Balance (analyticsPage, cardAlignment, ctaOnClick).
// Preserve sibling controls and put the settings trigger immediately before the balance.
export function addHomeHeaderToggle(header: ReactNode, toggle: ReactNode, showBalance = true): ReactNode {
    if (!React.isValidElement<{ endContent?: ReactNode; }>(header) || !Object.hasOwn(header.props, "endContent")) return header;
    const end = header.props.endContent;
    if (React.isValidElement<{ children?: ReactNode; direction?: unknown; }>(end) && end.props.direction === "horizontal") {
        const children = Array.isArray(end.props.children) ? end.props.children : [end.props.children];
        const balance = children.findIndex(child => React.isValidElement<{ analyticsPage?: unknown; cardAlignment?: unknown; ctaOnClick?: unknown; }>(child)
            && child.props.analyticsPage != null && child.props.cardAlignment != null && typeof child.props.ctaOnClick === "function");
        if (balance !== -1) {
            const next = [...children.slice(0, balance), toggle, ...children.slice(balance + (showBalance ? 0 : 1))];
            return React.cloneElement(header, { endContent: React.cloneElement(end, {}, ...next) });
        }
    }
    // Unknown native shape: preserve it intact, and keep the toggle on its left.
    return React.cloneElement(header, { endContent: <>{toggle}{end}</> });
}

function nativeLayoutOnly(native: NativeLayoutProps): NativeLayoutProps {
    const children = native.children;
    if (!Array.isArray(children) || !React.isValidElement(children[0]) || (children[0] as ReactElement).key !== "questui-home-slot") return native;
    return { ...native, children: children.slice(1) };
}
function resolveHomeCounts(quests: ReturnType<typeof useQuestSnapshot>, ignore: ReturnType<typeof useIgnoredQuests>, session: AccountSession, claimed: number | undefined) {
    if (!ignore.ready || ignore.session !== session || !isCurrentAccountSession(session)) return undefined;
    return { ...homeStatusCounts(quests, ignore.ids), claimed };
}

function resolveHomeFilter(scope: NativeHomeScope | undefined, nativeHeader: NativeHeader | null, statusFilter: HomeStatusFilter): HomeStatusFilter {
    if (scope?.claimedTabId != null && nativeHeader?.selectedTab === scope.claimedTabId) return "claimed";
    return statusFilter === "claimed" ? "all" : statusFilter;
}

function renderFallbackNavigation(enabled: boolean, extendedHeader: ReactNode, filter: HomeStatusFilter, counts: Partial<HomeStatusCounts> | undefined, selectFilter: (next: HomeStatusFilter) => void, session: AccountSession, scope: NativeHomeScope | undefined, nativeHeader: NativeHeader | null) {
    if (!enabled || extendedHeader) return null;
    return <HomeStatusNavigation filter={filter} counts={counts} onFilter={next => {
        if (!isCurrentAccountSession(session)) return;
        selectFilter(next);
        if (!scope || !nativeHeader?.onSelectTab) return;
        const id = next === "claimed" ? scope.claimedTabId : scope.allTabId;
        if (id != null && id !== nativeHeader.selectedTab) nativeHeader.onSelectTab(id);
    }} />;
}

function resolveHomeBody(native: NativeLayoutProps, enabled: boolean, scope: NativeHomeScope | undefined, filter: HomeStatusFilter) {
    // Unknown routes, including Preview Tool, must retain their native body.
    if (enabled && scope?.allTab && filter !== "claimed" && Array.isArray(native.children)) {
        return { categoryResults: true, nativeCategoryFallback: native.children.slice(1), children: native.children.slice(0, 1) };
    }
    return { categoryResults: false, nativeCategoryFallback: null, children: native.children };
}

function renderHomeBanner(native: NativeLayoutProps, visible: HomePreferences) {
    if (!visible.enabled || visible.hero === "native") return native.banner;
    if (visible.hero !== "theme") return null;
    const heroArtwork = resolveHomeHeroArtwork();
    return (
        <section className="quest-ui-home-slot quest-ui-home-hero">
            <div className="quest-ui-home-hero-copy"><strong>Discover Quests</strong><span>Complete quests, earn Orbs, and claim exclusive rewards.</span></div>
            {heroArtwork && <img className="quest-ui-home-hero-artwork" src={heroArtwork} alt="" width={1800} height={600} decoding="async" draggable={false} />}
        </section>
    );
}

function homeNativeLayoutProps(native: NativeLayoutProps, visible: HomePreferences, header: ReactNode, tools: ReactNode, children: ReactNode, banner: ReactNode) {
    return {
        ...native,
        children,
        header: addHomeHeaderToggle(header, tools, !visible.enabled || visible.orbBalance !== false),
        banner,
        backdrop: !visible.enabled || visible.hero === "native" ? native.backdrop : null
    };
}

function homeHostAttributes(visible: HomePreferences, filter: HomeStatusFilter) {
    return {
        "data-questui-home-status": visible.enabled ? filter : "all",
        "data-questui-home-density": visible.enabled && filter !== "claimed" ? visible.density ?? "compact" : "comfortable",
        "data-questui-home-card-tint": visible.cardTint !== false,
        "data-questui-home-task-badge": visible.taskBadge !== false,
        "data-questui-home-orion-badge": visible.orionBadge !== false,
        "data-questui-home-hide-nitro": visible.hideNitroUpsell === true,
        "data-questui-home-less-clutter": visible.lessClutter === true
    };
}

function HomeLayout({ Layout, native, value, session }: { Layout: ComponentType<NativeLayoutProps>; native: NativeLayoutProps; value: HomePreferences; session: AccountSession; }) {
    const [edit, setEdit] = useState<HomeDraft | null>(null);
    const [drawer, setDrawer] = useState<HTMLDivElement | null>(null);
    const [statusFilter, setStatusFilter] = useState<HomeStatusFilter>("all");
    const [host, setHost] = React.useState<HTMLDivElement | null>(null);
    const [cardMounts, setCardMounts] = React.useState<readonly HomeCardMount[]>([]);
    const headerQuests = useQuestSnapshot("shortcut");
    const headerIgnore = useIgnoredQuests();
    const [claimedHistoryCount, setClaimedHistoryCount] = React.useState<number | undefined>(undefined);
    const counts = resolveHomeCounts(headerQuests, headerIgnore, session, claimedHistoryCount);
    const visible = edit?.draft ?? value;
    const enabled = visible.enabled;
    const hostClassName = useSurfaceThemeClassName(true, "quest-ui-home-host", enabled && "quest-ui-home-enhanced");
    useHomeNativePresentation(host, enabled, session, value.enabled ? setCardMounts : undefined);
    const trigger = <HomeSettingsTrigger session={session} editing={!!edit} homeReveal={enabled && !edit} onToggle={() => {
        if (isCurrentAccountSession(session)) setEdit(current => current ? null : { base: value, draft: value });
    }} />;
    if (!enabled && !edit) return <Layout {...nativeLayoutOnly(native)} header={addHomeHeaderToggle(native.header, trigger)} />;
    const tools = <>{enabled && <PreviewFeatureBadge />}<HomeHeaderTools trigger={trigger} enabled={enabled} editing={!!edit} /></>;
    const scope = nativeScope(native);
    const nativeHeader = React.isValidElement<NativeHeader>(native.header) ? native.header.props : null;
    const filter = resolveHomeFilter(scope, nativeHeader, statusFilter);
    const selectFilter = (next: HomeStatusFilter) => {
        if (isCurrentAccountSession(session)) setStatusFilter(next);
    };
    const extendedHeader = enabled ? extendHomeTabs(native.header, scope, filter, selectFilter, counts) : null;
    const fallbackNavigation = renderFallbackNavigation(enabled, extendedHeader, filter, counts, selectFilter, session, scope, nativeHeader);
    const { categoryResults, nativeCategoryFallback, children } = resolveHomeBody(native, enabled, scope, filter);
    const banner = renderHomeBanner(native, visible);
    const header = enabled ? splitHomeHeader(extendedHeader ?? native.header) : { header: native.header, search: null };
    const Ctx = layoutContext();
    return <Ctx.Provider value={{ edit, setEdit, drawer, search: header.search, statusFilter: filter, cardMounts, fallbackNavigation, categoryResults, nativeCategoryFallback }}>
        <div ref={setHost} onClickCapture={enabled && value.enabled ? event => blockIgnoredHomeAccept(event, session) : undefined} className={hostClassName} {...homeHostAttributes(visible, filter)}>
            <div className="quest-ui-home-native-layout"><Layout {...homeNativeLayoutProps(native, visible, header.header, tools, children, banner)} /></div>
            <div ref={setDrawer} className={edit ? "quest-ui-home-drawer-host quest-ui-home-drawer-open" : "quest-ui-home-drawer-host"} />
            {enabled && value.enabled && scope && <ErrorBoundary noop><HomeClaimedHistory session={session} onCount={setClaimedHistoryCount} /></ErrorBoundary>}
        </div>
    </Ctx.Provider>;
}
function QuestHomeLayout({ Layout, native }: { Layout: ComponentType<NativeLayoutProps>; native: NativeLayoutProps; }) {
    const prefs = useHomePreferences();
    if (!prefs.ready || !prefs.session) return <Layout {...nativeLayoutOnly(native)} />;
    return <HomeLayout key={prefs.session.accountId + ":" + prefs.session.generation} Layout={Layout} native={native} value={prefs.value} session={prefs.session} />;
}
function NativeLayoutFallback({ wrappedProps }: { wrappedProps: { Layout: ComponentType<NativeLayoutProps>; native: NativeLayoutProps; }; }) {
    const { Layout, native } = wrappedProps;
    return <Layout {...nativeLayoutOnly(native)} />;
}
export function renderQuestHomeLayout(Layout: ComponentType<NativeLayoutProps>, native: NativeLayoutProps) {
    return <ErrorBoundary fallback={NativeLayoutFallback} wrappedProps={{ Layout, native }}><QuestHomeLayout Layout={Layout} native={native} /></ErrorBoundary>;
}

function renderHomeOverall(visible: HomePreferences, result: ReturnType<typeof questHomeProgress> | null) {
    return visible.overall && <div className="quest-ui-home-overall" aria-label={result?.percent == null ? "Overall progress unavailable" : "Overall progress " + result.percent + "%"}>
        <svg width="38" height="38" viewBox="0 0 56 56" aria-hidden="true">
            <circle className="quest-ui-home-ring-track" cx="28" cy="28" r="22" fill="none" strokeWidth="5" />
            {result?.percent != null && result.percent > 0 && <circle className={result.percent === 100 ? "quest-ui-home-ring-complete" : "quest-ui-home-ring-fill"} cx="28" cy="28" r="22" fill="none" strokeWidth="5" strokeLinecap="round" strokeDasharray={String(2 * Math.PI * 22 * result.percent / 100) + " " + String(2 * Math.PI * 22)} transform="rotate(-90 28 28)" />}
            <text x="28" y="32" textAnchor="middle" fill="currentColor" fontSize="12" fontWeight="600">{result?.percent == null ? "--" : result.percent + "%"}</text>
        </svg>
        <div className="quest-ui-home-overall-copy">
            <strong>{result ? result.completed + " / " + result.total + " completed" : "Overall progress unavailable"}</strong>
            <span>{result ? "(" + result.ignored + " ignored)" : "Waiting for Quest data"}</span>
        </div>
    </div>;
}

function resolveHomeCatalogue(quests: ReturnType<typeof useQuestSnapshot>, ignore: ReturnType<typeof useIgnoredQuests>, ready: boolean, statusFilter: HomeStatusFilter, catalogueFilters: HomeCatalogueFilters) {
    const statusQuests = ready ? quests.filter(quest => homeStatusMatches(quest, statusFilter, ignore.ids)) : [];
    const display = catalogueFilters.display ?? DEFAULT_HOME_DISPLAY_FILTERS;
    const rewardSelection = effectiveRewardSelection(display, ignore.autoIgnorePolicy ?? null);
    const effectiveFilters: HomeCatalogueFilters = { ...catalogueFilters, display: { ...display,
        dashboardRewardPreset: normalizeDashboardRewardPreset(rewardSelection.dashboardRewardPreset),
        dashboardRewardCustomKinds: serializeDashboardRewardKinds(parseDashboardRewardKinds(rewardSelection.dashboardRewardCustomKinds))
    } };
    const filteredQuests = homeCatalogueSelection(statusQuests, effectiveFilters, ignore.ids);
    return { statusQuests, filteredQuests };
}

function homeDraftActions(edit: HomeDraft | null, setEdit: HomeLayoutContext["setEdit"], session: AccountSession) {
    const owns = () => isCurrentAccountSession(session);
    const update = (patch: Partial<Omit<HomePreferences, "preset">>) => {
        if (owns()) setEdit(current => current && ({ ...current, draft: editHomePreference(current.draft, patch) }));
    };
    const dirty = !!edit && !sameHomePreferences(edit.base, edit.draft);
    const apply = () => {
        if (!edit || !dirty || !owns()) return;
        try {
            saveHomePreferences(session, edit.base, edit.draft);
            setEdit(null);
        }
        catch (error) { showToast({ text: error instanceof Error ? error.message : "Could not save Quest Home settings.", variant: "critical" }); }
    };
    const renderEditor = () => {
        const editor = edit && renderHomeSettings({
            draft: edit.draft,
            dirty,
            update,
            onPreset: preset => {
                if (owns()) setEdit(current => current && ({ ...current, draft: chooseHomePreset(current.draft, preset) }));
            },
            onCancel: () => setEdit(null),
            onApply: apply
        });
        return editor;
    };
    return { owns, dirty, renderEditor };
}

function renderHomeEditor(edit: HomeDraft | null, context: HomeLayoutContext | null, editor: ReactNode) {
    if (!edit || !editor) return null;
    if (!context) return editor;
    return context.drawer && ReactDOM.createPortal(editor, context.drawer);
}

function HomeContent({ session, value, scope }: { session: AccountSession; value: HomePreferences; scope?: NativeHomeScope; }) {
    const quests = useQuestSnapshot();
    const ignore = useIgnoredQuests();
    const context = React.useContext(layoutContext());
    const [localEdit, setLocalEdit] = useState<HomeDraft | null>(null);
    const dockContrast = useHomeContrast();
    const [catalogueFilters, setCatalogueFilters] = React.useState<HomeCatalogueFilters>(DEFAULT_HOME_CATALOGUE_FILTERS);
    const edit = context ? context.edit : localEdit;
    const setEdit = context ? context.setEdit : setLocalEdit;
    const visible = edit?.draft ?? value;
    const ready = ignore.ready && ignore.session === session;
    const result = ready ? questHomeProgress(quests, ignore.ids) : null;
    const { owns, dirty, renderEditor } = homeDraftActions(edit, setEdit, session);
    const overall = renderHomeOverall(visible, result);
    const statusFilter = context?.statusFilter ?? "all";
    const { statusQuests, filteredQuests } = resolveHomeCatalogue(quests, ignore, ready, statusFilter, catalogueFilters);
    const actions = visible.batch && <ErrorBoundary noop><HomeBatchControls scope={scope} quests={filteredQuests} unavailable={!ready || dirty} /></ErrorBoundary>;
    const editor = renderEditor();
    const showCatalogue = visible.enabled && context?.categoryResults;
    const showCardActions = showCatalogue && value.enabled && ready;
    const showControlBand = visible.orion || visible.overall || visible.batch;
    return <>
    <section className="quest-ui-home-slot" aria-label="QuestUI Quest Home">
        {visible.enabled && <>
            {context?.fallbackNavigation}
            <div className="quest-ui-home-dock-row">
                {showControlBand && <div className="quest-ui-home-panel quest-ui-home-control-band" ref={dockContrast}>
                    <HomeProductControls orion={visible.orion} preview={!value.enabled || !value.orion} overall={overall} actions={actions} />
                </div>}
            </div>
            {context?.search && <div className="quest-ui-home-native-search">{context.search}</div>}
            {!context && <button type="button" aria-label="Quest Home Settings" onClick={() => { if (owns()) setEdit({ base: value, draft: value }); }}>Settings</button>}
        </>}
        {renderHomeEditor(edit, context, editor)}
    </section>
            {showCardActions && context && <HomeCardActions mounts={context.cardMounts ?? []} quests={quests} ignored={ignore.ids} session={session} />}
            {showCatalogue && context && scope && <HomeCategoryResults scope={scope} filter={statusFilter} quests={filteredQuests} allQuests={statusQuests} filters={catalogueFilters} onFilters={next => { if (owns()) setCatalogueFilters(next); }} ignored={ignore.ids} ready={ready} editing={dirty} sectionHeadings={visible.sectionHeadings} featuredSection={visible.featuredSection} fallback={context.nativeCategoryFallback} />}
    </>;
}

function QuestHomeSlot({ scope }: { scope?: NativeHomeScope; }) {
    const prefs = useHomePreferences();
    const context = React.useContext(layoutContext());
    if (!prefs.ready || !prefs.session || (!prefs.value.enabled && !context?.edit)) return null;
    return <HomeContent key={prefs.session.accountId + ":" + prefs.session.generation} session={prefs.session} value={prefs.value} scope={scope} />;
}
export function renderQuestHomeSlot(scope?: NativeHomeScope) {
    return <ErrorBoundary key="questui-home-slot" noop><QuestHomeSlot scope={scope} /></ErrorBoundary>;
}
