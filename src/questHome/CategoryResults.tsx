import ErrorBoundary from "@components/ErrorBoundary";
import { findByCodeLazy } from "@webpack";
import { Popout, useRef, useState, useMemo } from "@webpack/common";
import type { ReactNode } from "react";
import { DASHBOARD_SORT_OPTIONS } from "../dashboard/sort";
import type { NormalizedQuest } from "../quests/model";
import { DashboardChoiceMenu } from "../dashboard/DashboardChoiceMenu";
import { DashboardFilters, FilterIcon } from "../dashboard/DashboardToolbar";
import { homeCatalogueDisplayIds, homeScopeIds, homeFeaturedIds, homeCatalogueGroups, HOME_STATUS_LABELS, DEFAULT_HOME_DISPLAY_FILTERS, homeDisplayFilterCount, type HomeCatalogueFilters, type HomeStatusFilter } from "./logic";
import type { NativeHomeScope } from "./BatchControls";
import { useHomeContrast } from "./contrast";

type CategoryProps = {
    scope: NativeHomeScope;
    filter: HomeStatusFilter;
    quests: readonly NormalizedQuest[];
    allQuests: readonly NormalizedQuest[];
    filters: HomeCatalogueFilters;
    onFilters: (filters: HomeCatalogueFilters) => void;
    ignored: ReadonlySet<string>;
    ready: boolean;
    editing: boolean;
    sectionHeadings?: boolean;
    featuredSection?: boolean;
    fallback: ReactNode;
};

// Same native Quest glyph resolved by the floating Dashboard.
const NativeQuestIcon = findByCodeLazy("\"M7.5 21.7a8.95");

function HomeEmptyState({ hasCategoryData }: { hasCategoryData: boolean; }) {
    const contrast = useHomeContrast(true);
    return <div className="quest-ui-home-slot quest-ui-home-empty" ref={contrast} role="status">
        <div className="quest-ui-home-empty-symbol" aria-hidden="true"><ErrorBoundary noop><NativeQuestIcon /></ErrorBoundary></div>
        <strong>No quests match your filters</strong>
        <span>{hasCategoryData ? "Try another filter or clear the current selection." : "No Quest data is currently available for this category in Discord."}</span>
    </div>;
}

function NativeCatalogueResults({ Results, idKey, asSet, heading, hideHeading }: {
    Results: NonNullable<NativeHomeScope["NativeResults"]>;
    idKey: string;
    asSet: boolean;
    heading?: string;
    hideHeading: boolean;
}) {
    const matchingQuestIds = useMemo(() => {
        const stableIds = idKey ? idKey.split(",") : [];
        return asSet ? new Set(stableIds) : stableIds;
    }, [idKey, asSet]);
    return useMemo(() => <Results matchingQuestIds={matchingQuestIds} questUIHeading={heading} questUIHideHeading={hideHeading} />, [Results, matchingQuestIds, heading, hideHeading]);
}

function CatalogueGrid({ props, nativeIds, featuredIds = null }: { props: CategoryProps; nativeIds: ReadonlySet<string> | null; featuredIds?: ReadonlySet<string> | null; }) {
    const { filter, quests, scope } = props;
    const Results = scope.NativeResults;
    const ids = homeCatalogueDisplayIds(quests, filter, nativeIds, scope.searchActive, props.ignored);
    if (!ids.length) return <HomeEmptyState hasCategoryData={props.allQuests.length > 0} />;
    if (!Results) return <>{props.fallback}</>;
    const groups = homeCatalogueGroups(ids, filter, featuredIds);
    const asSet = scope.matchingQuestIds instanceof Set;
    const hideHeading = props.sectionHeadings === false;
    return <ErrorBoundary key={filter} fallback={() => <div className="quest-ui-home-category-empty">Discord could not render this Quest category.</div>}>
        <div className="quest-ui-home-catalogue-sections">
            {groups.map(group => <NativeCatalogueResults key={filter + ":" + group.key} Results={Results} idKey={group.ids.join(",")} asSet={asSet} heading={group.heading} hideHeading={hideHeading} />)}
        </div>
    </ErrorBoundary>;
}

function CurrentCatalogue({ props, useSections }: { props: CategoryProps; useSections: () => unknown; }) {
    const sections = useSections();
    const ids = homeScopeIds(sections, true);
    // Keep the native grouping separate from action scope and all other tabs.
    const featuredIds = props.featuredSection && props.filter === "all" ? homeFeaturedIds(sections) : null;
    return <CatalogueWithToolbar props={props} nativeIds={ids} featuredIds={featuredIds} />;
}

export function HomeCategoryResults(props: CategoryProps) {
    const { scope, filter, ready, fallback } = props;
    if (!ready) return <>{fallback}</>;
    if (filter !== "all" && filter !== "claimed" && !props.quests.length && !scope.searchActive) return <CatalogueWithToolbar props={props} nativeIds={new Set()} />;
    if (!scope.NativeResults) return <>{fallback}</>;
    if (scope.searchActive && !homeScopeIds(scope.matchingQuestIds)) return <>{fallback}</>;
    if (filter === "claimed") return <>{fallback}</>;
    if (scope.searchActive) {
        const ids = homeScopeIds(scope.matchingQuestIds);
        return ids ? <CatalogueWithToolbar props={props} nativeIds={ids} /> : <>{fallback}</>;
    }
    if (filter === "expired") return <CatalogueWithToolbar props={props} nativeIds={null} />;
    return typeof scope.useNativeSections === "function" ? <CurrentCatalogue props={props} useSections={scope.useNativeSections} /> : <CatalogueWithToolbar props={props} nativeIds={null} />;
}

function CatalogueWithToolbar({ props, nativeIds, featuredIds }: { props: CategoryProps; nativeIds: ReadonlySet<string> | null; featuredIds?: ReadonlySet<string> | null; }) {
    const { filter, filters, onFilters, editing, ignored } = props;
    const [showFilters, setShowFilters] = useState(false);
    const [showSort, setShowSort] = useState(false);
    const sortRef = useRef<HTMLButtonElement | null>(null);
    const filterRef = useRef<HTMLButtonElement | null>(null);
    const contrast = useHomeContrast();
    const sortOptions = [{ value: "suggested" as const, label: "Suggested" }, ...DASHBOARD_SORT_OPTIONS];
    const sortLabel = sortOptions.find(option => option.value === filters.sort)?.label ?? "Suggested";
    const display = filters.display ?? DEFAULT_HOME_DISPLAY_FILTERS;
    const count = homeDisplayFilterCount(display);
    return <>
        <section className="quest-ui-home-slot quest-ui-home-catalogue" aria-label={HOME_STATUS_LABELS[filter] + " Quest controls"}>
        <div className="quest-ui-home-catalogue-toolbar">
            {props.sectionHeadings !== false && <strong>{HOME_STATUS_LABELS[filter]} Quests</strong>}
            <div className="quest-ui-home-catalogue-tools" ref={contrast} role="group" aria-label="Quest sorting and filters">
                <Popout position="bottom" align="right" animation={Popout.Animation.NONE} shouldShow={showSort && !editing} onRequestClose={() => setShowSort(false)} targetElementRef={sortRef}
                    renderPopout={() => <DashboardChoiceMenu homeSurface title="Sort by" ariaLabel="Sort quests" options={sortOptions} selectedValue={filters.sort} onSelect={sort => { if (!editing) onFilters({ ...filters, sort }); setShowSort(false); }} />}>
                    {(_, { isShown }) => <button ref={sortRef} type="button" className="quest-ui-home-catalogue-sort" disabled={editing} aria-expanded={isShown} aria-label={"Sort quests: " + sortLabel} onClick={() => { setShowFilters(false); setShowSort(open => !open); }}>
                        <span>{sortLabel}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 9 7 7 7-7" /></svg>
                    </button>}
                </Popout>
                <Popout position="bottom" align="right" animation={Popout.Animation.NONE} shouldShow={showFilters && !editing} onRequestClose={() => setShowFilters(false)} targetElementRef={filterRef}
                    renderPopout={() => <DashboardFilters ignoredCount={ignored.size} display={{ value: display, onChange: patch => { if (!editing) onFilters({ ...filters, display: { ...display, ...patch } }); } }} />}>
                    {(_, { isShown }) => <button ref={filterRef} type="button" className="quest-ui-home-catalogue-filter-button" disabled={editing} aria-expanded={isShown} onClick={() => { setShowSort(false); setShowFilters(open => !open); }}>
                        <span>Filters{count ? " (" + count + ")" : ""}</span><FilterIcon />
                    </button>}
                </Popout>
            </div>
        </div>
        </section>
        <CatalogueGrid props={props} nativeIds={nativeIds} featuredIds={featuredIds} />
    </>;
}
