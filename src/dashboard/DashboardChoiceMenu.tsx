import { useSurfaceThemeClassName } from "../themes/runtime";

export function DashboardChoiceMenu<T extends string>({ title, ariaLabel, options, selectedValue, onSelect, dashboardSurface = false, homeSurface = false }: {
    dashboardSurface?: boolean;
    homeSurface?: boolean;
    title: string;
    ariaLabel: string;
    options: readonly { value: T; label: string; disabled?: boolean; }[];
    selectedValue: T;
    onSelect: (value: T) => void;
}) {
    const className = useSurfaceThemeClassName(homeSurface, "quest-ui-dashboard-choice-list", "quest-ui-dashboard-menu-surface", dashboardSurface && "quest-ui-ultra-secondary");
    return (
        <div className={className} role="menu" aria-label={ariaLabel}>
            <span className="quest-ui-dashboard-choice-list-title">{title}</span>
            {options.map(option => {
                const selected = !option.disabled && option.value === selectedValue;
                return (
                    <button
                        key={option.value}
                        type="button"
                        className={selected ? "is-selected" : ""}
                        role="menuitemradio"
                        aria-checked={selected}
                        disabled={option.disabled}
                        aria-disabled={option.disabled || undefined}
                        onClick={() => { if (!option.disabled) onSelect(option.value); }}
                    >
                        <span>{option.label}</span>
                        {option.disabled ? <span aria-hidden="true" style={{ display: "inline-flex", flex: "0 0 auto", alignItems: "center", marginInlineStart: "auto" }}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="7" width="10" height="7" rx="2" /><path d="M5 7V5a3 3 0 0 1 6 0v2" /></svg></span> : <span className="quest-ui-dashboard-choice-list-radio" aria-hidden="true">
                            {selected && <span />}
                        </span>}
                    </button>
                );
            })}
        </div>
    );
}
