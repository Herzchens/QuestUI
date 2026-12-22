export function DashboardSummaryChip<View extends string>({
    view,
    label,
    count,
    selected,
    onSelect
}: {
    view: View;
    label: string;
    count: number;
    selected: boolean;
    onSelect: (view: View) => void;
}) {
    return (
        <button
            type="button"
            className={`quest-ui-summary-chip quest-ui-summary-${view}${selected ? " is-selected" : ""}`}
            aria-pressed={selected}
            onClick={() => onSelect(view)}
        >
            <span className="quest-ui-summary-chip-dot" aria-hidden="true" />
            <span className="quest-ui-summary-chip-label">{label}</span>
            <span className="quest-ui-summary-chip-count">{count}</span>
        </button>
    );
}
