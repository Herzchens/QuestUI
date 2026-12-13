import { useSurfaceThemeClassName } from "../themes/runtime";
import type { EventLogAccountScope, EventLogCategory, EventLogSeverity, EventLogSort, EventLogSource } from "./types";

export const EVENT_LOG_SORT_OPTIONS: ReadonlyArray<{ value: EventLogSort; label: string; }> = [
    { value: "newest", label: "Newest first" },
    { value: "oldest", label: "Oldest first" },
    { value: "severity", label: "Errors first" }
];

export type ChoiceTone = "neutral" | "orion" | "questui" | "error" | "warning" | "success" | "info" | "quest" | "runtime" | "network" | "diagnostic";

export type EventLogFilterOption<T extends string> = {
    value: T;
    label: string;
    tone?: ChoiceTone;
};

export const EVENT_LOG_SOURCE_OPTIONS: ReadonlyArray<EventLogFilterOption<"all" | EventLogSource>> = [
    { value: "all", label: "All" },
    { value: "orion", label: "Orion", tone: "orion" },
    { value: "questui", label: "QuestUI", tone: "questui" }
];

export const EVENT_LOG_SEVERITY_OPTIONS: ReadonlyArray<EventLogFilterOption<"all" | EventLogSeverity>> = [
    { value: "all", label: "All" },
    { value: "error", label: "Error", tone: "error" },
    { value: "warning", label: "Warning", tone: "warning" },
    { value: "success", label: "Success", tone: "success" },
    { value: "info", label: "Info", tone: "info" }
];

export const EVENT_LOG_CATEGORY_OPTIONS: ReadonlyArray<EventLogFilterOption<"all" | EventLogCategory>> = [
    { value: "all", label: "All" },
    { value: "quest", label: "Quest", tone: "quest" },
    { value: "runtime", label: "Runtime", tone: "runtime" },
    { value: "network", label: "Network", tone: "network" },
    { value: "diagnostic", label: "Diagnostic", tone: "diagnostic" }
];

export function SortIcon() {
    return (
        <svg className="quest-ui-event-control-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 4v16" />
            <path d="m2.5 17.5 2.5 2.5 2.5-2.5" />
            <path d="M11 7h9" />
            <path d="M11 12h7" />
            <path d="M11 17h5" />
        </svg>
    );
}

export function SearchIcon() {
    return (
        <svg className="quest-ui-event-search-icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
        </svg>
    );
}

export function FilterIcon() {
    return (
        <svg className="quest-ui-event-control-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 3v8" />
            <circle cx="5" cy="15" r="2" />
            <path d="M5 19v2" />
            <path d="M12 3v2" />
            <circle cx="12" cy="9" r="2" />
            <path d="M12 13v8" />
            <path d="M19 3v8" />
            <circle cx="19" cy="15" r="2" />
            <path d="M19 19v2" />
        </svg>
    );
}

export function FolderIcon() {
    return (
        <svg className="quest-ui-event-action-icon quest-ui-event-folder-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6A2 2 0 0 1 18.45 20H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2A2 2 0 0 0 12.07 6H18a2 2 0 0 1 2 2v2" />
        </svg>
    );
}

export function BroomIcon() {
    return (
        <svg className="quest-ui-event-action-icon quest-ui-event-broom-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9.4 3.8a2.6 2.6 0 0 1 5.2 0v5h2.8a2.1 2.1 0 0 1 2.1 2.1V13h-15v-2.1a2.1 2.1 0 0 1 2.1-2.1h2.8v-5Z" />
            <path d="m6 13-1.6 7.4h15.2L18 13" />
            <path d="m9 20.4 1-4.3M15 20.4l-1-4.3" />
        </svg>
    );
}

export function CheckIcon() {
    return (
        <svg className="quest-ui-event-action-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m5 12.5 4.2 4.2L19 7" />
        </svg>
    );
}

export function CloseIcon() {
    return (
        <svg className="quest-ui-event-action-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
        </svg>
    );
}

export function EventLogSortMenu({ mode, onChange, dashboardSurface = false, homeSurface = false }: { mode: EventLogSort; onChange: (mode: EventLogSort) => void; dashboardSurface?: boolean; homeSurface?: boolean; }) {
    return (
        <div className={useSurfaceThemeClassName(homeSurface, "quest-ui-event-sort-menu", "quest-ui-event-menu-surface", dashboardSurface && "quest-ui-ultra-secondary")} role="menu" aria-label="Sort Event Log">
            <span className="quest-ui-event-sort-list-title">Sort by</span>
            {EVENT_LOG_SORT_OPTIONS.map(option => {
                const selected = option.value === mode;
                return (
                    <button
                        key={option.value}
                        type="button"
                        className={selected ? "is-selected" : ""}
                        role="menuitemradio"
                        aria-checked={selected}
                        onClick={() => onChange(option.value)}
                    >
                        <span>{option.label}</span>
                        <span className="quest-ui-event-sort-radio" aria-hidden="true">
                            {selected && <span />}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

function EventLogFilterCheckRow({ checked, label, tone = "neutral", onClick }: {
    checked: boolean;
    label: string;
    tone?: ChoiceTone;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            className={`quest-ui-event-filter-list-row is-check tone-${tone}${checked ? " is-checked" : ""}`}
            aria-pressed={checked}
            onClick={onClick}
        >
            <span className="quest-ui-event-filter-list-box" aria-hidden="true">
                {checked && (
                    <svg viewBox="0 0 16 16">
                        <path d="m3.2 8.2 3 3 6.6-6.6" />
                    </svg>
                )}
            </span>
            <span>{label}</span>
        </button>
    );
}

function EventLogFilterRadioRow({ checked, label, tone = "neutral", onClick }: {
    checked: boolean;
    label: string;
    tone?: ChoiceTone;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            className={`quest-ui-event-filter-list-row is-radio tone-${tone}${checked ? " is-checked" : ""}`}
            role="radio"
            aria-checked={checked}
            onClick={onClick}
        >
            <span className="quest-ui-event-filter-list-box" aria-hidden="true">
                {checked && <span className="quest-ui-event-filter-list-radio-dot" />}
            </span>
            <span>{label}</span>
        </button>
    );
}

export function EventLogCombinedFilterMenu({
    dashboardSurface = false,
    homeSurface = false,
    source,
    accountScopes,
    severities,
    categories,
    onSourceChange,
    onAccountScopeToggle,
    onSeverityToggle,
    onCategoryToggle
}: {
    dashboardSurface?: boolean;
    homeSurface?: boolean;
    source: "all" | EventLogSource;
    accountScopes: readonly EventLogAccountScope[];
    severities: readonly EventLogSeverity[];
    categories: readonly EventLogCategory[];
    onSourceChange: (value: "all" | EventLogSource) => void;
    onAccountScopeToggle: (value: EventLogAccountScope) => void;
    onSeverityToggle: (value: EventLogSeverity) => void;
    onCategoryToggle: (value: EventLogCategory) => void;
}) {
    return (
        <div className={useSurfaceThemeClassName(homeSurface, "quest-ui-event-filter-menu", "quest-ui-event-menu-surface", dashboardSurface && "quest-ui-ultra-secondary")} role="group" aria-label="Filter Event Log">
            <section className="quest-ui-event-filter-list-section">
                <h3>Source</h3>
                <div className="quest-ui-event-filter-list-options is-radio-options" role="radiogroup" aria-label="Event source">
                    {EVENT_LOG_SOURCE_OPTIONS.map(option => (
                        <EventLogFilterRadioRow
                            key={option.value}
                            checked={source === option.value}
                            label={option.label}
                            tone={option.tone}
                            onClick={() => onSourceChange(option.value)}
                        />
                    ))}
                </div>
                <div className="quest-ui-event-filter-list-options quest-ui-event-filter-account-options" aria-label="Account source">
                    <EventLogFilterCheckRow
                        checked={accountScopes.includes("current")}
                        label="Current account"
                        onClick={() => onAccountScopeToggle("current")}
                    />
                    <EventLogFilterCheckRow
                        checked={accountScopes.includes("other")}
                        label="Other account"
                        onClick={() => onAccountScopeToggle("other")}
                    />
                </div>
            </section>

            <section className="quest-ui-event-filter-list-section">
                <h3>Level</h3>
                <div className="quest-ui-event-filter-list-options">
                    {EVENT_LOG_SEVERITY_OPTIONS.filter(option => option.value !== "all").map(option => (
                        <EventLogFilterCheckRow
                            key={option.value}
                            checked={severities.includes(option.value as EventLogSeverity)}
                            label={option.label}
                            tone={option.tone}
                            onClick={() => onSeverityToggle(option.value as EventLogSeverity)}
                        />
                    ))}
                </div>
            </section>

            <section className="quest-ui-event-filter-list-section">
                <h3>Category</h3>
                <div className="quest-ui-event-filter-list-options">
                    {EVENT_LOG_CATEGORY_OPTIONS.filter(option => option.value !== "all").map(option => (
                        <EventLogFilterCheckRow
                            key={option.value}
                            checked={categories.includes(option.value as EventLogCategory)}
                            label={option.label}
                            tone={option.tone}
                            onClick={() => onCategoryToggle(option.value as EventLogCategory)}
                        />
                    ))}
                </div>
            </section>
        </div>
    );
}
