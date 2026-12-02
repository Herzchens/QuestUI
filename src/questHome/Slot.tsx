import ErrorBoundary from "@components/ErrorBoundary";
import { React } from "@webpack/common";
import type { ComponentType, Context, ReactElement, ReactNode } from "react";
import { useQuestSnapshot } from "../quests/data";
import { useIgnoredQuests } from "../quests/ignored/runtime";
import { isCurrentAccountSession, type AccountSession } from "../plugin/accountSession";
import { saveHomePreferences, useHomePreferences } from "./preferences";
import { useHomeContrast } from "./contrast";
import { PreviewFeatureBadge } from "./PreviewFeatureBadge";
export type NativeHomeScope = { allTab?: boolean; allTabId?: string | number; claimedTabId?: string | number; searchActive?: boolean; matchingQuestIds?: unknown; useNativeSections?: () => unknown; NativeResults?: ComponentType<any>; };
import { questHomeProgress, type HomePreferences } from "./logic";

type HomeDraft = { base: HomePreferences; draft: HomePreferences; };
type HomeLayoutContext = {
    edit: HomeDraft | null;
    setEdit: (value: HomeDraft | null | ((current: HomeDraft | null) => HomeDraft | null)) => void;
    drawer: HTMLDivElement | null;
    search: ReactNode;
};
let homeContext: Context<HomeLayoutContext | null> | undefined;
function layoutContext() {
    return homeContext ??= React.createContext<HomeLayoutContext | null>(null);
}
type NativeLayoutProps = { header?: ReactNode; banner?: ReactNode; backdrop?: ReactNode; children?: ReactNode; [key: string]: unknown; };

export function splitHomeHeader(header: ReactNode) {
    const unchanged = { header, search: null as ReactNode };
    if (!React.isValidElement<{ endContent?: ReactNode; }>(header)) return unchanged;
    const end = header.props.endContent;
    if (!React.isValidElement<{ children?: ReactNode; direction?: unknown; }>(end) || !Array.isArray(end.props.children) || end.props.children.length !== 2) return unchanged;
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
        {item(trigger)}
    </div>;
}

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
    return React.cloneElement(header, { endContent: <>{toggle}{end}</> });
}
function nativeLayoutOnly(native: NativeLayoutProps): NativeLayoutProps {
    const children = native.children;
    if (!Array.isArray(children) || !React.isValidElement(children[0]) || (children[0] as ReactElement).key !== "questui-home-slot") return native;
    return { ...native, children: children.slice(1) };
}
function HomeLayout({ Layout, native, value, session }: { Layout: ComponentType<NativeLayoutProps>; native: NativeLayoutProps; value: HomePreferences; session: AccountSession; }) {
    const edit = null as HomeDraft | null;
    const setEdit: HomeLayoutContext["setEdit"] = () => {};
    const drawer: HTMLDivElement | null = null;

    const visible = edit?.draft ?? value;
    const enabled = visible.enabled;
    const trigger = <HomeSettingsTrigger session={session} editing={!!edit} homeReveal={enabled && !edit} onToggle={() => {
        if (isCurrentAccountSession(session)) setEdit(current => current ? null : { base: value, draft: value });
    }} />;
    if (!enabled && !edit) return <Layout {...nativeLayoutOnly(native)} header={addHomeHeaderToggle(native.header, trigger)} />;
    const tools = <>{enabled && <PreviewFeatureBadge />}<HomeHeaderTools trigger={trigger} enabled={enabled} editing={!!edit} /></>;
    const children = native.children;
    const header = enabled ? splitHomeHeader(native.header) : { header: native.header, search: null };
    const Ctx = layoutContext();
    return <Ctx.Provider value={{ edit, setEdit, drawer, search: header.search }}>
        <div className={enabled ? "quest-ui-home-host quest-ui-home-enhanced" : "quest-ui-home-host"}>
            <div className="quest-ui-home-native-layout"><Layout {...native} children={children} header={addHomeHeaderToggle(header.header, tools, !enabled || visible.orbBalance !== false)} /></div>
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
function HomeContent({ session, value, scope }: { session: AccountSession; value: HomePreferences; scope?: NativeHomeScope; }) {
    const quests = useQuestSnapshot();
    const ignore = useIgnoredQuests();
    const context = React.useContext(layoutContext());
    const edit = context ? context.edit : null;
    const dockContrast = useHomeContrast();
    const visible = edit?.draft ?? value;
    const ready = ignore.ready && ignore.session === session;
    const result = ready ? questHomeProgress(quests, ignore.ids) : null;
    const owns = () => isCurrentAccountSession(session);
    const dirty = false;
    const overall = visible.overall && <div className="quest-ui-home-overall" aria-label={result?.percent == null ? "Overall progress unavailable" : "Overall progress " + result.percent + "%"}>
        <div className="quest-ui-home-overall-copy">
            <strong>{result ? result.completed + " / " + result.total + " completed" : "Overall progress unavailable"}</strong>
            <span>{result ? "(" + result.ignored + " ignored)" : "Waiting for Quest data"}</span>
        </div>
    </div>;
    const filteredQuests = quests;

    return <>
        <section className="quest-ui-home-slot" aria-label="QuestUI Quest Home">
            {visible.enabled && <>
                <div className="quest-ui-home-dock-row">
                    {(visible.orion || visible.overall || visible.batch) && <div className="quest-ui-home-panel quest-ui-home-control-band" ref={dockContrast}>
                        {overall}
                    </div>}
                </div>
                {context?.search && <div className="quest-ui-home-native-search">{context.search}</div>}
            </>}
        </section>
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
