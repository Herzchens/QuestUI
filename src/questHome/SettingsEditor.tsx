import ErrorBoundary from "@components/ErrorBoundary";
import { findByCodeLazy } from "@webpack";
import { HOME_THEME_PREVIEW_ATLAS } from "./themePreviewArtwork";
import { HOME_PRESET_LABELS, type HomePreferences, type HomePreset } from "./logic";

const homeThemes = [
    { id: "default", label: "Default", available: true },
    { id: "liquid-glass", label: "Liquid Glass", available: false },
    { id: "obsidian", label: "Obsidian", available: false },
    { id: "sakura", label: "Sakura", available: false },
    { id: "terminal", label: "Terminal", available: false },
    { id: "origami", label: "Origami", available: false },
    { id: "christmas", label: "Christmas", available: false },
    { id: "fireworks", label: "Fireworks", available: false }
] as const;
// One offline raster atlas; crop the relevant cell without loading eight images.
function HomeThemePreview({ index }: { index: number; }) {
    if (index === 0) return <div className="quest-ui-home-theme-default-art"><PresetGlyph kind="native" /></div>;
    return <img className="quest-ui-home-theme-art" src={HOME_THEME_PREVIEW_ATLAS} alt="" aria-hidden="true" draggable={false} style={{ left: -(index % 4) * 100 + "%", top: -Math.floor(index / 4) * 100 + "%" }} />;
}
function moveHomeThemeCarousel(button: HTMLButtonElement, direction: -1 | 1) {
    const track = button.closest(".quest-ui-home-theme-carousel")?.querySelector<HTMLElement>(".quest-ui-home-theme-previews");
    if (!track) return;
    const first = track.firstElementChild;
    if (!(first instanceof HTMLElement)) return;
    const gap = Number.parseFloat(getComputedStyle(track).columnGap) || 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: direction * (first.getBoundingClientRect().width + gap), behavior: reduce ? "instant" : "smooth" });
}

function HomeThemeMark({ selected }: { selected: boolean; }) {
    return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {selected ? <path d="m5 12 4 4L19 6" /> : <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>}
    </svg>;
}
const NativeQuestIcon = findByCodeLazy("\"M7.5 21.7a8.95");
function PresetGlyph({ kind }: { kind: string; }) {
    // Discord's Clyde logo path, as distributed by Vencord BetterSessions.
    if (kind === "native") return <svg width="20" height="20" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M13.545 2.907a13.227 13.227 0 0 0-3.257-1.011.05.05 0 0 0-.052.025c-.141.25-.297.577-.406.833a12.19 12.19 0 0 0-3.658 0 8.258 8.258 0 0 0-.412-.833.051.051 0 0 0-.052-.025c-1.125.194-2.22.534-3.257 1.011a.041.041 0 0 0-.021.018C.356 6.024-.213 9.047.066 12.032c.001.014.01.028.021.037a13.276 13.276 0 0 0 3.995 2.02.05.05 0 0 0 .056-.019c.308-.42.582-.863.818-1.329a.05.05 0 0 0-.01-.059.051.051 0 0 0-.018-.011 8.875 8.875 0 0 1-1.248-.595.05.05 0 0 1-.02-.066.051.051 0 0 1 .015-.019c.084-.063.168-.129.248-.195a.05.05 0 0 1 .051-.007c2.619 1.196 5.454 1.196 8.041 0a.052.052 0 0 1 .053.007c.08.066.164.132.248.195a.051.051 0 0 1-.004.085 8.254 8.254 0 0 1-1.249.594.05.05 0 0 0-.03.03.052.052 0 0 0 .003.041c.24.465.515.909.817 1.329a.05.05 0 0 0 .056.019 13.235 13.235 0 0 0 4.001-2.02.049.049 0 0 0 .021-.037c.334-3.451-.559-6.449-2.366-9.106a.034.034 0 0 0-.02-.019Zm-8.198 7.307c-.789 0-1.438-.724-1.438-1.612 0-.889.637-1.613 1.438-1.613.807 0 1.45.73 1.438 1.613 0 .888-.637 1.612-1.438 1.612Zm5.316 0c-.788 0-1.438-.724-1.438-1.612 0-.889.637-1.613 1.438-1.613.807 0 1.451.73 1.438 1.613 0 .888-.631 1.612-1.438 1.612Z" /></svg>;
    const paths: Record<string, string> = {
        custom: "m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5",
        farming: "m13 2-8 12h6l-1 8 9-13h-7l1-7Z",
        minimal: "M3 4h18v12H3zM8 21h8m-4-5v5"
    };
    return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[kind]} /></svg>;
}
function DensityGlyph({ kind }: { kind: string; }) {
    const gap = kind === "compact" ? 2 : kind === "large" ? 5 : 3;
    const size = (20 - gap) / 2;
    return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">{[0,1,2,3].map(i => <rect key={i} x={2 + (i % 2) * (size + gap)} y={2 + Math.floor(i / 2) * (size + gap)} width={size} height={size} rx="1.5" />)}</svg>;
}

type EditorProps = {
    draft: HomePreferences;
    dirty: boolean;
    update: (patch: Partial<Omit<HomePreferences, "preset">>) => void;
    onPreset: (preset: HomePreset) => void;
    onCancel: () => void;
    onApply: () => void;
};

/** Pure rendering; the layout owns the account-scoped draft and all writes. */
export function renderHomeSettings({ draft, dirty, update, onPreset, onCancel, onApply }: EditorProps) {
    const settingSwitch = (label: string, checked: boolean, onChange?: (value: boolean) => void) => <label className={"quest-ui-home-settings-switch" + (!onChange ? " quest-ui-home-settings-switch-unavailable" : "")} title={!onChange ? "Coming Soon - native integration unavailable" : undefined}><span>{label}</span><input className="quest-ui-home-switch-input" type="checkbox" role="switch" aria-label={label} checked={checked} disabled={!onChange} onChange={e => onChange?.(e.currentTarget.checked)} /></label>;
    const accordionTitle = (label: string, kind: string) => <summary><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={kind === "layout" ? "M3 4h18v16H3zM3 9h18M9 9v11" : kind === "promotions" ? "M3 10h5l10-5v14L8 14H3zM8 14l2 6" : kind === "cards" ? "M4 5h16v14H4zM4 10h16M8 14h4" : "M4 6h16M4 12h16M4 18h16M9 3v6M15 9v6M9 15v6"} /></svg><span>{label}</span><svg className="quest-ui-home-accordion-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></summary>;
    return <section className="quest-ui-home-slot quest-ui-home-panel quest-ui-home-settings" aria-label="Quest Home settings preview">
        <div className="quest-ui-home-settings-header"><div className="quest-ui-home-settings-title"><ErrorBoundary noop><NativeQuestIcon /></ErrorBoundary><div><strong>Quest Home Settings</strong><span>Customize your Quest Home experience.</span></div></div><button type="button" aria-label="Close settings" onClick={onCancel}>×</button></div>
        <div className="quest-ui-home-settings-body">
            <strong>Layout Preset</strong>
            <div className="quest-ui-home-preset-grid">{(["custom", "farming", "minimal", "native"] as const).map(preset => <button key={preset} type="button" aria-label={HOME_PRESET_LABELS[preset]} aria-pressed={draft.preset === preset} className={draft.preset === preset ? "quest-ui-home-preset-selected" : "quest-ui-home-preset"} onClick={() => onPreset(preset)}><PresetGlyph kind={preset} /><span>{HOME_PRESET_LABELS[preset]}</span></button>)}</div>
            <details className="quest-ui-home-settings-accordion">
                {accordionTitle("Layout & Visibility", "layout")}
                <div className="quest-ui-home-settings-rows">
                    {settingSwitch("Hero Banner (Discover Quests)", draft.hero === "theme", on => update({ hero: on ? "theme" : draft.hero === "theme" ? "hidden" : draft.hero }))}
                    {settingSwitch("Sponsored Banner / Promotions", draft.hero === "native", on => update({ hero: on ? "native" : draft.hero === "native" ? "hidden" : draft.hero }))}
                    {settingSwitch("Featured Section", draft.featuredSection === true, on => update({ featuredSection: on }))}
                    {settingSwitch("Quest Status Summary", draft.overall, on => update({ overall: on }))}
                    {settingSwitch("Orb Balance (Header)", draft.orbBalance !== false, on => update({ orbBalance: on }))}
                    {settingSwitch("Section Headings", draft.sectionHeadings !== false, on => update({ sectionHeadings: on }))}
                </div>
            </details>
            <details className="quest-ui-home-settings-accordion">{accordionTitle("Discord Promotions", "promotions")}<div className="quest-ui-home-settings-rows">
                {settingSwitch("Friends List Promo", draft.friendsListPromo !== false, on => update({ friendsListPromo: on }))}
                {settingSwitch("Members List Promo", draft.membersListPromo !== false, on => update({ membersListPromo: on }))}
                {settingSwitch("Account Panel Promo", draft.accountPanelPromo !== false, on => update({ accountPanelPromo: on }))}
                {settingSwitch("Account Panel Quest Progress", draft.accountPanelProgress !== false, on => update({ accountPanelProgress: on }))}
                {settingSwitch("Quest & Orbs Profile Badges", draft.profileQuestBadges !== false, on => update({ profileQuestBadges: on }))}
            </div></details>
            <details className="quest-ui-home-settings-accordion">{accordionTitle("Quest Cards", "cards")}<div className="quest-ui-home-settings-rows quest-ui-home-card-density-settings">
                {settingSwitch("Quest Status Colors", draft.cardTint !== false, on => update({ cardTint: on }))}
                {settingSwitch("Quest Type Badge", draft.taskBadge !== false, on => update({ taskBadge: on }))}
                {settingSwitch("Orion Status Badge", draft.orionBadge !== false, on => update({ orionBadge: on }))}
                {settingSwitch("Hide Nitro Reward Boost", draft.hideNitroUpsell === true, on => update({ hideNitroUpsell: on }))}
                {settingSwitch("Reduce Visual Clutter", draft.lessClutter === true, on => update({ lessClutter: on }))}
                <strong>Card Density</strong>
            <div className="quest-ui-home-density-grid">{(["compact", "comfortable", "large"] as const).map(density => <button key={density} type="button" aria-pressed={(draft.density ?? "compact") === density} className={(draft.density ?? "compact") === density ? "quest-ui-home-preset-selected" : "quest-ui-home-preset"} onClick={() => update({ density })}><DensityGlyph kind={density} /><span>{density[0].toUpperCase() + density.slice(1)}</span></button>)}</div></div></details>
            <details className="quest-ui-home-settings-accordion">{accordionTitle("Behavior & Preferences", "behavior")}<div className="quest-ui-home-settings-rows">{settingSwitch("Quest Home Integration", draft.enabled, on => update({ enabled: on }))}{settingSwitch("Orion Controls", draft.orion, on => update({ orion: on }))}{settingSwitch("Batch Actions", draft.batch, on => update({ batch: on }))}</div></details>
            <div className="quest-ui-home-theme-carousel">
            <div className="quest-ui-home-theme-carousel-heading"><strong>Theme (Quest Home)</strong><div className="quest-ui-home-theme-carousel-nav">
                <button type="button" aria-label="Previous theme" onClick={e => moveHomeThemeCarousel(e.currentTarget, -1)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6" /></svg></button>
                <button type="button" aria-label="Next theme" onClick={e => moveHomeThemeCarousel(e.currentTarget, 1)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg></button>
            </div></div>
            <div className="quest-ui-home-theme-previews" role="group" tabIndex={0} aria-label="Quest Home Theme Picker">
                {homeThemes.map((theme, index) => <button key={theme.id} type="button" className={"quest-ui-home-theme-preview" + (theme.available ? " quest-ui-home-theme-preview-selected" : "")} aria-label={theme.label + (theme.available ? "" : " - Coming Soon")} aria-pressed={theme.available} disabled={!theme.available} title={theme.available ? "Default - selected" : theme.label + " - Coming Soon"}>
                    <div className="quest-ui-home-theme-preview-image"><HomeThemePreview index={index} /><span className="quest-ui-home-theme-preview-mark"><HomeThemeMark selected={theme.available} /></span></div>
                    <span className="quest-ui-home-theme-preview-name">{theme.label}</span>
                </button>)}
            </div>
            </div>

        </div>
        <div className="quest-ui-home-settings-footer">
            <button type="button" onClick={onCancel}>Cancel</button>
            <button type="button" className="quest-ui-home-apply-button" disabled={!dirty} onClick={onApply}>Apply</button>
        </div>
    </section>;
}
