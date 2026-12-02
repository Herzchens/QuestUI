import { Popout, React, showToast, useRef, useState } from "@webpack/common";

import { useAccountAppearance, getAccountAppearance, updateAccountAppearance } from "../plugin/appearance";
import type { AccountSession } from "../plugin/accountSession";
import type { AppearanceSnapshot } from "../plugin/appearanceLogic";
import { commitGraphicsDetent } from "../graphics/controller";
import { useSystemReducedMotion } from "../graphics/runtime";
import { useDashboardThemeClassName } from "../themes/runtime";
import {
    GRAPHICS_PRESETS, effectiveGraphicsIndex, supportsUltra, graphicsKeyboardDetent, graphicsPointerIndex,
    readGraphicsPreference, isGraphicsMotionLocked, toggleGraphicsLight,
    toggleGraphicsMotion, writeGraphicsPreference, type GraphicsPreference
} from "./graphicsLogic";

function GraphicsIcon() {
    const gradientId = "quest-ui-gauge-" + React.useId();
    const paint = "url(#" + gradientId + ")";
    // A filled, tapered needle has a rounded base and a pointed tip.
    // Keep the original rotation pivot and clearance from the arc.
    return <svg className="quest-ui-graphics-gauge" viewBox="0 0 24 24" aria-hidden="true">
        <defs>
            <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="2" y1="12" x2="22" y2="12">
                <stop offset="0" className="quest-ui-graphics-gradient-end" />
                <stop offset=".5" className="quest-ui-graphics-gradient-start" />
                <stop offset="1" className="quest-ui-graphics-gradient-end" />
            </linearGradient>
        </defs>
        <path d="M3.34 19a10 10 0 1 1 17.32 0" stroke={paint} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path className="quest-ui-graphics-needle" d="M12 7L14.1 13.3Q14.8 16 12 16Q9.2 16 9.9 13.3Z" fill={paint} stroke="none" />
    </svg>;
}

function LockIcon() {
    return <svg className="quest-ui-graphics-lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V6a4 4 0 0 1 8 0v4" /><circle cx="12" cy="15.5" r="1" /></svg>;
}

function LightningIcon() {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m13.5 2.5-10 11H10l-.5 8 11-12H13z" /></svg>;
}

function MotionIcon() {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h7M2 10h5M3 15h4M11 4a8.5 8.5 0 1 1-4 13M12 9v6M16 9v6" /></svg>;
}

function save(session: AccountSession | null, value: GraphicsPreference): void {
    try {
        if (!updateAccountAppearance(session, { graphics: writeGraphicsPreference(value) })) throw new Error("Discord account changed.");
    } catch {
        showToast({ text: "Could not save account graphics preference.", variant: "critical" });
    }
}

function GraphicsMenu({ draft, setDraft, session, ultraAvailable }: { draft: number | null; setDraft: (value: number | null) => void; session: AccountSession | null; ultraAvailable: boolean; }) {
    const { graphics: dashboardGraphicsPreference } = useAccountAppearance();
    const value = readGraphicsPreference(dashboardGraphicsPreference);
    const [dragging, setDragging] = useState(false);
    const pointer = useRef<number | null>(null);
    const latest = useRef<number | null>(null);
    const systemReduced = useSystemReducedMotion();
    const themeClass = useDashboardThemeClassName("quest-ui-graphics-menu", "quest-ui-dashboard-menu-surface", ultraAvailable && "quest-ui-ultra-secondary");
    const idx = draft ?? effectiveGraphicsIndex(value.quality, ultraAvailable);
    const preview = idx === 4 && !ultraAvailable;
    const motionLocked = isGraphicsMotionLocked(value, ultraAvailable);
    const reduced = (!motionLocked && value.reduceMotion) || systemReduced;
    const preset = GRAPHICS_PRESETS[idx];
    const light = value.light && draft === null;
    function apply(index: number | null) {
        const current = getAccountAppearance();
        if (!current.ready || current.session !== session || (ultraAvailable && !supportsUltra(current.theme))) { setDraft(null); return; }
        save(session, commitGraphicsDetent(readGraphicsPreference(current.graphics), index, ultraAvailable && supportsUltra(current.theme)));
        setDraft(index === 4 && !ultraAvailable ? 4 : null);
    }

    function pick(element: HTMLDivElement, clientX: number) {
        const rect = element.getBoundingClientRect();
        const next = graphicsPointerIndex(clientX - rect.left, rect.width);
        if (next < 0 || latest.current === next) return;
        latest.current = next;
        setDraft(next);
    }

    function finish() {
        const index = latest.current;
        latest.current = null;
        pointer.current = null;
        setDragging(false);
        return index;
    }

    function cancel() {
        finish();
        setDraft(null);
    }

    return (
        <div className={themeClass + (reduced ? " is-reduced" : "") + (light ? " is-light" : "")}
            data-graphics-index={light ? "light" : idx}
            style={{ "--graphics-index": idx } as React.CSSProperties}
            role="group" aria-label="Graphics quality selector">
            <div className="quest-ui-graphics-heading">
                <button type="button" className="quest-ui-graphics-icon-button is-bolt" aria-label="Light mode" aria-pressed={light}
                    title="Light - Low + Reduce Motion" onClick={() => { cancel(); save(session, toggleGraphicsLight(readGraphicsPreference(getAccountAppearance().graphics))); }}>
                    <LightningIcon />
                </button>
                <div className="quest-ui-graphics-label" aria-live="polite">
                    <strong><span className="quest-ui-graphics-title-text">{light ? "Light" : preset.name}</span>{preview && <LockIcon />}</strong>
                    <span>{light ? "Minimum Graphics" : idx === 4 && ultraAvailable ? "Ultra Quality" : preset.subtitle}</span>
                    {reduced && !light && !preview && <span>{motionLocked ? "System Reduced Motion" : "Reduced Motion"}</span>}
                </div>
                <button type="button" className="quest-ui-graphics-icon-button is-motion" aria-label="Reduce Motion" aria-pressed={!motionLocked && value.reduceMotion} disabled={motionLocked}
                    title={motionLocked ? "Reduce Motion is unavailable in Ultra mode." : systemReduced ? "Reduce Motion (system preference is active)" : "Reduce Motion"} onClick={() => {
                        const current = getAccountAppearance();
                        if (!current.ready || current.session !== session) return;
                        const preference = readGraphicsPreference(current.graphics);
                        const available = ultraAvailable && supportsUltra(current.theme);
                        if (isGraphicsMotionLocked(preference, available)) return;
                        if (pointer.current !== null) cancel();
                        save(session, toggleGraphicsMotion(preference, available));
                    }}>
                    <MotionIcon />
                </button>
            </div>
            <div className={"quest-ui-graphics-slider" + (dragging ? " is-dragging" : "")} role="slider" tabIndex={0}
                aria-label={ultraAvailable ? "Graphics Quality" : "Graphics Quality (Ultra coming soon)"} aria-valuemin={0} aria-valuemax={4} aria-valuenow={idx}
                aria-valuetext={light ? "Light" : preset.name + (preview ? " (locked)" : "")}
                onPointerDown={event => {
                    if (event.button !== 0 || pointer.current !== null) return;
                    event.currentTarget.focus();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    pointer.current = event.pointerId;
                    setDragging(true);
                    pick(event.currentTarget, event.clientX);
                }}
                onPointerMove={event => { if (pointer.current === event.pointerId) pick(event.currentTarget, event.clientX); }}
                onPointerUp={event => { if (pointer.current === event.pointerId) { pick(event.currentTarget, event.clientX); apply(finish()); } }}
                onPointerCancel={event => { if (pointer.current === event.pointerId) cancel(); }}
                onLostPointerCapture={event => { if (pointer.current === event.pointerId) cancel(); }}
                onKeyDown={event => {
                    const next = graphicsKeyboardDetent(idx, event.key);
                    if (next === null) return;
                    event.preventDefault();
                    finish();
                    apply(next);
                }}>
                <span className="quest-ui-graphics-track" aria-hidden="true"><span className="quest-ui-graphics-fill" /></span>
                <span className="quest-ui-graphics-dots" aria-hidden="true">{GRAPHICS_PRESETS.map(p => <i key={p.name} />)}</span>
                <span className="quest-ui-graphics-thumb" aria-hidden="true" />
            </div>
            {idx === 4 && ultraAvailable && <div className="quest-ui-graphics-ultra-warning" role="note">
                <strong>Ultra Quality requirements</strong>
                <span>Incompatible with OpenAsar. Enable Discord Hardware Acceleration before using Ultra.</span>
            </div>}
        </div>
    );
}

export function DashboardGraphicsControl({ labelled = false }: { labelled?: boolean; } = {}) {
    const appearance = useAccountAppearance();
    const ultraAvailable = !labelled && supportsUltra(appearance.theme);
    return <GraphicsControl key={(appearance.session?.generation ?? "signed-out") + ":" + appearance.theme} appearance={appearance} labelled={labelled} ultraAvailable={ultraAvailable} />;
}
function GraphicsControl({ appearance, labelled, ultraAvailable }: { appearance: AppearanceSnapshot; labelled?: boolean; ultraAvailable: boolean; }) {
    const { graphics: dashboardGraphicsPreference } = appearance;
    const value = readGraphicsPreference(dashboardGraphicsPreference);
    const buttonRef = useRef<HTMLButtonElement | null>(null);
    const [open, setOpen] = useState(false);
    const [draft, setDraft] = useState<number | null>(null);
    const systemReduced = useSystemReducedMotion();
    const displayIndex = open && draft !== null ? draft : value.light ? "light" : effectiveGraphicsIndex(value.quality, ultraAvailable);
    const title = "Graphics Quality: " + (displayIndex === "light" ? "Light" : GRAPHICS_PRESETS[displayIndex].name + (displayIndex === 4 && !ultraAvailable ? " (locked preview)" : ""));
    function close() {
        setDraft(null);
        setOpen(false);
    }
    return (
        <Popout position="bottom" align="right" animation={Popout.Animation.NONE} shouldShow={open}
            onRequestClose={close} targetElementRef={buttonRef} renderPopout={() => <GraphicsMenu draft={draft} setDraft={setDraft} session={appearance.session} ultraAvailable={ultraAvailable} />}>
            {(_, { isShown }) => <button ref={buttonRef} type="button" className={"quest-ui-dashboard-palette-button quest-ui-graphics-trigger" + (isShown ? " is-open" : "")}
                data-graphics-index={displayIndex} data-graphics-reduced={(!isGraphicsMotionLocked(value, ultraAvailable) && value.reduceMotion) || systemReduced}
                disabled={!appearance.ready} title={title} aria-label={title} aria-expanded={isShown} onClick={() => { if (open) close(); else setOpen(true); }}>
                {labelled ? <>
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
                    <span>Graphics</span>
                    <span className="quest-ui-home-graphics-value">{displayIndex === "light" ? "Light" : GRAPHICS_PRESETS[displayIndex].name}{displayIndex === 4 ? " (locked)" : ""}<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg></span>
                </> : <GraphicsIcon />}
            </button>}
        </Popout>
    );
}
