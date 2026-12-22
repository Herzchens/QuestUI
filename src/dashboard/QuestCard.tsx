import { useCardTheme, useDiscordQuestCompletion, useDashboardThemeId, resolveQuestArtwork, QuestQuickOpenTitle, QuestOrbIcon, QuestCardActions } from "./cardHost";

import type { CSSProperties } from "react";

import type { OrionControlSnapshot } from "../orion/companion";
import { orionQuestProgressSource, orionQuestTagState, storedQuestTaskProgress, type OrionQuestTagState } from "../orion/controls";
import { effectiveOrbRewardAmount, formatQuestRewardLabel } from "../orbs/rewards";
import { expiryUrgency, formatExpiry, formatQuestProgress } from "../quests/model";
import type { NormalizedQuest, QuestTaskType } from "../quests/model";
import type { ChristmasScene } from "../themes/christmas/scene";
import { useObsidianArtworkColor } from "../themes/obsidian/useArtworkColor";
import type { GraphicsQualityPolicy } from "../graphics/policy";
import { terminalArtworkGrid, useTerminalArtwork, type TerminalArtwork } from "../themes/terminal/useArtwork";
import { TerminalPanorama } from "../themes/terminal/TerminalPanorama";
import { origamiScene, type OrigamiAnimal } from "../themes/origami/scene";
import { useOrigamiArtworkColor } from "../themes/origami/useArtworkColor";
import { OrigamiProgress } from "../themes/origami/OrigamiProgress";
import { SAKURA_PROGRESS_OUTLINE } from "../themes/sakura/progressShape";
import { TERMINAL_CLAIMED_GLYPH, TERMINAL_EXPIRED_GLYPH, TERMINAL_PROGRESS_OUTLINE, terminalProgressPixels } from "../themes/terminal/progressShape";
interface DiscordQuestCompletion {
    completedRatio: number;
    percentComplete: number;
    completedRatioDisplay: string;
}

type QuestProgressTone = "starting" | "building" | "mid" | "advanced" | "near-complete";

interface TimedProgressParts {
    prefix: string;
    current: string;
    suffix: string;
}

// This is the native selector used by Discord Quest cards immediately before their
// progress ring. It owns both the ratio and the displayed text/rounding, including
// the achievement-specific progress/target representation.
function ProgressShape({ angular, sakura, terminal, progress, ...props }: { angular: boolean; sakura: boolean; terminal: boolean; progress?: number; className: string; strokeDasharray?: string; strokeDashoffset?: number; transform?: string; }) {
    if (terminal) return <path className={props.className} d={progress === undefined ? TERMINAL_PROGRESS_OUTLINE : terminalProgressPixels(progress)} shapeRendering="crispEdges" />;
    if (sakura) return <path d={SAKURA_PROGRESS_OUTLINE} pathLength="100" {...props} transform="translate(2.8 2.8) scale(.504)" />;
    return angular
        ? <path d="M28 10.5 H46.5 L54.5 18.5 V37.5 L43.5 45.5 H9.5 L1.5 37.5 V18.5 L12.5 10.5 H28 Z" pathLength="100" {...props} transform={undefined} />
        : <circle cx="28" cy="28" r="21" pathLength="100" {...props} />;
}

function progressRingValues(quest: NormalizedQuest, completion: DiscordQuestCompletion, ratioOverride: number | null) {
    const hasRatioOverride = Number.isFinite(ratioOverride);
    const ratio = hasRatioOverride
        ? Number(ratioOverride)
        : Number.isFinite(completion?.completedRatio)
            ? completion.completedRatio
            : quest.progress / 100;
    const progress = Math.max(0, Math.min(100, ratio * 100));
    const display = hasRatioOverride
        ? `${Math.floor(progress)}%`
        : completion?.completedRatioDisplay ?? `${Math.round(progress)}%`;
    return { progress, display };
}

function ProgressRing({
    quest,
    completion,
    ratioOverride = null,
    angular = false,
    sakura = false,
    terminal = false,
    christmas = false,
    origami = false
}: {
    quest: NormalizedQuest;
    completion: DiscordQuestCompletion;
    ratioOverride?: number | null;
    angular?: boolean;
    sakura?: boolean;
    terminal?: boolean;
    christmas?: boolean;
    origami?: boolean;
}) {
    const { progress, display } = progressRingValues(quest, completion, ratioOverride);
    const isClaimed = quest.status === "claimed";
    const isExpired = quest.status === "expired";

    return (
        <div
            className={`quest-ui-progress-ring quest-ui-progress-${quest.status}`}
            style={christmas ? { "--christmas-fill": `${isClaimed ? 100 : Number.isFinite(progress) ? progress : 0}%` } as CSSProperties : undefined}
            role="img"
            aria-label={isClaimed ? "Claimed" : isExpired ? "Expired" : `${display} complete`}
        >
            {origami ? (
                <OrigamiProgress progress={isClaimed || isExpired ? 100 : progress} />
            ) : (
                <svg viewBox="0 0 56 56" aria-hidden="true">
                    <ProgressShape angular={angular} sakura={sakura} terminal={terminal} className="quest-ui-progress-track" />
                    {(isClaimed || isExpired) ? (
                        <ProgressShape
                            angular={angular}
                            sakura={sakura}
                            terminal={terminal}

                            className="quest-ui-progress-state-ring"
                        />
                    ) : (
                        <ProgressShape
                            angular={angular}
                            sakura={sakura}
                            terminal={terminal}

                            className="quest-ui-progress-value"
                            progress={progress}
                            strokeDasharray="100"
                            strokeDashoffset={100 - progress}
                            transform="rotate(-90 28 28)"
                        />
                    )}
                </svg>
            )}

            {isClaimed ? (
                <svg className="quest-ui-progress-state-icon is-claimed" viewBox="0 0 24 24" shapeRendering={terminal ? "crispEdges" : undefined} aria-hidden="true">
                    <path d={terminal ? TERMINAL_CLAIMED_GLYPH : "M6.5 12.4 10.1 16 17.7 8.4"} />
                </svg>
            ) : isExpired ? (
                <svg className="quest-ui-progress-state-icon is-expired" viewBox="0 0 24 24" shapeRendering={terminal ? "crispEdges" : undefined} aria-hidden="true">
                    <path d={terminal ? TERMINAL_EXPIRED_GLYPH : "M7.2 7.2 16.8 16.8M16.8 7.2 7.2 16.8"} />
                </svg>
            ) : (
                <span>{display}</span>
            )}
        </div>
    );
}

function AchievementProgress({
    current,
    total,
    complete
}: {
    current: number;
    total: number;
    complete: boolean;
}) {
    const safeTotal = Math.max(1, Math.floor(total));
    const safeCurrent = complete
        ? safeTotal
        : Math.max(0, Math.min(safeTotal, Math.floor(current)));

    return (
        <div
            className="quest-ui-achievement-progress"
            role="img"
            aria-label={`${safeCurrent} of ${safeTotal} achievement tasks complete`}
        >
            <div className="quest-ui-achievement-progress-copy">
                <strong>{safeCurrent}/{safeTotal}</strong>
                <span>tasks done</span>
            </div>
            <div
                className="quest-ui-achievement-progress-segments"
                style={{ gridTemplateColumns: `repeat(${safeTotal}, minmax(0, 1fr))` }}
                aria-hidden="true"
            >
                {Array.from({ length: safeTotal }, (_, index) => (
                    <span key={index} className={index < safeCurrent ? "is-filled" : ""} />
                ))}
            </div>
        </div>
    );
}

function TaskTypeGlyph({ type }: { type: QuestTaskType; }) {
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            {type === "play" && (
                <>
                    <path d="M7.2 6.8h9.6a4.48 4.48 0 0 1 4.42 3.75l.72 4.42a2.86 2.86 0 0 1-4.68 2.7l-2.4-1.92H9.14l-2.4 1.92a2.86 2.86 0 0 1-4.68-2.7l.72-4.42A4.48 4.48 0 0 1 7.2 6.8Z" />
                    <path className="quest-ui-task-icon-cutout" d="M7.1 9h1.45v1.45H10v1.45H8.55v1.45H7.1V11.9H5.65v-1.45H7.1V9Z" />
                    <circle className="quest-ui-task-icon-cutout" cx="16" cy="9.7" r=".72" />
                    <circle className="quest-ui-task-icon-cutout" cx="18.2" cy="11.9" r=".72" />
                    <circle className="quest-ui-task-icon-cutout" cx="13.8" cy="11.9" r=".72" />
                    <circle className="quest-ui-task-icon-cutout" cx="16" cy="14.1" r=".72" />
                </>
            )}
            {type === "stream" && (
                <path d="M4 4.75h16a1.75 1.75 0 0 1 1.75 1.75v10A1.75 1.75 0 0 1 20 18.25h-6.2v1.5h2.45v1.5h-8.5v-1.5h2.45v-1.5H4a1.75 1.75 0 0 1-1.75-1.75v-10A1.75 1.75 0 0 1 4 4.75Zm0 1.75v10h16v-10H4Z" />
            )}
            {type === "video" && (
                <><circle cx="12" cy="12" r="9" /><path className="quest-ui-task-icon-cutout" d="m10 8 6 4-6 4Z" /></>
            )}
            {type === "activity" && (
                <><circle cx="12" cy="12" r="9" /><circle className="quest-ui-task-icon-cutout" cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="1.6" /></>
            )}
            {type === "other" && (
                <path d="m12 2 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" />
            )}
        </svg>
    );
}

function QuestArtwork({ imageUrl, type, eager = false, pixel = null }: { imageUrl: string | null; type: QuestTaskType; eager?: boolean; pixel?: TerminalArtwork | null; }) {
    const pixelUrl = pixel?.png;
    const displayUrl = pixelUrl ?? imageUrl;
    return (
        <div className="quest-ui-artwork" aria-hidden="true" style={terminalArtworkGrid(pixel, "dashboard")}>
            <div className="quest-ui-artwork-fallback"><TaskTypeGlyph type={type} /></div>
            {displayUrl && (
                <img
                    key={displayUrl}
                    className="quest-ui-artwork-image"
                    data-terminal-pixel={pixelUrl ? "true" : undefined}
                    src={displayUrl}
                    alt=""
                    loading={eager ? "eager" : "lazy"}
                    draggable={false}
                    onError={event => { event.currentTarget.style.display = "none"; }}
                />
            )}
            <span className={`quest-ui-type-badge quest-ui-type-badge-${type}`}>
                <TaskTypeGlyph type={type} />
            </span>
        </div>
    );
}

function OrbGlyph() {
    return <QuestOrbIcon size={15} className="quest-ui-orb-glyph" />;
}

function orbRewardTier(quantity: number): "standard" | "large" | "boosted" {
    if (quantity >= 800) return "boosted";
    if (quantity >= 500) return "large";
    return "standard";
}

function statusLabel(status: NormalizedQuest["status"]): string {
    if (status === "in-progress") return "In progress";
    if (status === "claimable") return "Ready to claim";
    if (status === "claimed") return "Claimed";
    if (status === "expired") return "Expired";
    return "Available";
}

function questProgressTone(
    completion: DiscordQuestCompletion,
    quest: NormalizedQuest,
    ratioOverride: number | null = null
): QuestProgressTone {
    const ratio = Number.isFinite(ratioOverride)
        ? Number(ratioOverride)
        : Number.isFinite(completion?.completedRatio)
            ? completion.completedRatio
            : quest.progress / 100;
    const progress = Math.max(0, Math.min(100, ratio * 100));

    // This is progress, not urgency: move from neutral → brand → positive instead of
    // reusing warning/danger colors that already carry different semantics in QuestUI.
    if (progress >= 90) return "near-complete";
    if (progress >= 75) return "advanced";
    if (progress >= 50) return "mid";
    if (progress >= 20) return "building";
    return "starting";
}

function formatMmSs(seconds: number): string {
    const safeSeconds = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(safeSeconds / 60);
    const remainingSeconds = safeSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function taskTypeLabel(type: QuestTaskType): string {
    if (type === "play") return "Play";
    if (type === "stream") return "Stream";
    if (type === "video") return "Video";
    if (type === "activity") return "Activity";
    return "Quest";
}

function timedProgressParts(quest: NormalizedQuest, currentOverride: number | null = null): TimedProgressParts | null {
    const task = quest.primaryTask;
    if (quest.status !== "in-progress" || !task || task.target <= 0) return null;

    const timed = task.type === "play"
        || task.type === "stream"
        || task.type === "video"
        || task.key === "PLAY_ACTIVITY";
    if (!timed) return null;

    const current = Math.min(
        Number.isFinite(currentOverride) ? Number(currentOverride) : task.current,
        task.target
    );
    return {
        prefix: `${taskTypeLabel(task.type)} · `,
        current: formatMmSs(current),
        suffix: ` / ${formatMmSs(task.target)}`
    };
}

function dashboardExpiry(quest: NormalizedQuest, now = Date.now()): string | null {
    if (quest.expiresAt == null) return null;
    return formatExpiry(quest.expiresAt, now);
}

const ORION_QUEST_TAG_COPY: Record<OrionQuestTagState, { label: string; title: string; }> = {
    started: { label: "Started", title: "Orion is running this Quest" },
    waiting: { label: "Waiting", title: "Waiting for Orion to start this Quest" },
    paused: { label: "Paused", title: "Paused in Orion" },
    stopped: { label: "Stopped", title: "Orion is stopped for this Quest" }
};

function OrionQuestStateTag({ state }: { state: OrionQuestTagState | null; }) {
    if (!state) return null;
    const copy = ORION_QUEST_TAG_COPY[state];
    return (
        <span
            className={`quest-ui-card-orion-state is-${state}`}
            aria-label={`Orion state: ${copy.label}`}
            title={copy.title}
        >
            {copy.label}
        </span>
    );
}

function IgnoredQuestTag() {
    return (
        <span className="quest-ui-card-ignored-state" aria-label="QuestUI state: Ignored" title="Ignored in QuestUI">
            Ignored
        </span>
    );
}

function achievementProgressValues(primaryTask: NormalizedQuest["primaryTask"], storedCurrent: number | null) {
    const isAchievement = primaryTask?.key?.includes("ACHIEVEMENT") === true && (primaryTask?.target ?? 0) > 0;
    const achievementCurrent = primaryTask ? (storedCurrent ?? primaryTask.current) : 0;
    return { isAchievement, achievementCurrent };
}

function cardProgress(quest: NormalizedQuest, completion: DiscordQuestCompletion, orionSnapshot: OrionControlSnapshot | null) {
    const taskType = quest.primaryTask?.type ?? quest.tasks[0]?.type ?? "other";
    const primaryTask = quest.primaryTask;
    const progressSource = orionQuestProgressSource(orionSnapshot, quest.id);
    const storedCurrent = progressSource === "stored" && primaryTask
        ? storedQuestTaskProgress(quest.rawQuest, primaryTask)
        : null;
    const timedProgress = timedProgressParts(quest, storedCurrent);
    const { isAchievement, achievementCurrent } = achievementProgressValues(primaryTask, storedCurrent);
    const progressRatioOverride = timedProgress != null && storedCurrent != null && primaryTask && primaryTask.target > 0
        ? Math.min(storedCurrent / primaryTask.target, 1)
        : null;
    const progressCopy = timedProgress == null ? formatQuestProgress(quest) : null;
    const progressTone = questProgressTone(completion, quest, progressRatioOverride);
    const showProgressCopy = !isAchievement && quest.status !== "claimable" && quest.status !== "claimed";
    return { taskType, primaryTask, timedProgress, isAchievement, achievementCurrent, progressRatioOverride, progressCopy, progressTone, showProgressCopy };
}

export function QuestCard({ quest, orionSnapshot, ignored, receivesOrbBoost, claimBatchActive, closePopout, christmasScene, obsidianFractureVariant, sakuraOrnamentVariant, origamiSceneVariant, graphics }: {
    quest: NormalizedQuest;
    graphics: GraphicsQualityPolicy;
    orionSnapshot: OrionControlSnapshot | null;
    ignored: boolean;
    receivesOrbBoost: boolean;
    claimBatchActive: boolean;
    christmasScene?: ChristmasScene;
    obsidianFractureVariant: number | undefined;
    sakuraOrnamentVariant?: number;
    origamiSceneVariant?: OrigamiAnimal;
    closePopout?: () => void;
}) {
    const completion = useDiscordQuestCompletion(quest.rawQuest);
    const theme = useCardTheme();
    const artworkUrl = resolveQuestArtwork(quest, theme);
    const dashboardThemeId = useDashboardThemeId();
    const terminal = dashboardThemeId === "terminal";
    const origami = dashboardThemeId === "origami";
    const terminalPixel = useTerminalArtwork(terminal, artworkUrl, "dashboard");
    const obsidian = dashboardThemeId === "obsidian";
    const artworkColor = useObsidianArtworkColor(obsidian && graphics.artworkColor, artworkUrl);
    const origamiColor = useOrigamiArtworkColor(origami && graphics.artworkColor, artworkUrl);
    const now = Date.now();
    const expiry = dashboardExpiry(quest, now);
    const urgency = expiryUrgency(quest.expiresAt, now);
    const { taskType, primaryTask, timedProgress, isAchievement, achievementCurrent, progressRatioOverride, progressCopy, progressTone, showProgressCopy } = cardProgress(quest, completion, orionSnapshot);
    const displayedOrbQuantity = effectiveOrbRewardAmount(
        { base: quest.reward.orbQuantity, boosted: quest.reward.boostedOrbQuantity },
        receivesOrbBoost
    );
    const rewardTier = quest.reward.kind === "orbs" ? orbRewardTier(displayedOrbQuantity) : null;
    const rewardLabel = formatQuestRewardLabel(quest.reward, receivesOrbBoost);
    const orionTagState = quest.status === "in-progress"
        ? orionQuestTagState(orionSnapshot, quest.id)
        : null;

    function cardArtworkStyle() {
        return origami && origamiColor
                ? { "--origami-animal-rgb": origamiColor.join(" ") } as CSSProperties
                : obsidian && artworkColor
                    ? { "--obsidian-artwork-rgb": artworkColor.join(" ") } as CSSProperties
                    : undefined;
    }

    function renderArtworkDecoration() {
        return (<>
            {graphics.ambientArtwork && dashboardThemeId !== "christmas" && !obsidian && !origami && dashboardThemeId !== "sakura" && dashboardThemeId !== "terminal" && artworkUrl && (
                <span className="quest-ui-card-backdrop" aria-hidden="true">
                    <img
                        key={artworkUrl}
                        src={artworkUrl}
                        alt=""
                        loading="lazy"
                        draggable={false}
                        onError={event => { event.currentTarget.style.display = "none"; }}
                    />
                </span>
            )}
            {graphics.sakuraOrnaments && dashboardThemeId === "sakura" && sakuraOrnamentVariant != null && (
                <span className="quest-ui-sakura-card-art" aria-hidden="true" />
            )}
            {terminal && graphics.terminalPanorama && <TerminalPanorama source={terminalPixel?.png ?? null} ultra={graphics.id === "ultra"} />}
            {origami && <>
                <span className="quest-ui-origami-card-paper" aria-hidden="true" />
                <span className="quest-ui-origami-card-animal" aria-hidden="true" />
            </>}
        </>);
    }

    function renderProgressSide() {
        return (
            <div className={`quest-ui-card-side${isAchievement ? " is-achievement" : ""}`}>
                {isAchievement && primaryTask ? (
                    <AchievementProgress
                        current={achievementCurrent}
                        total={primaryTask.target}
                        complete={quest.status === "claimable" || quest.status === "claimed"}
                    />
                ) : (
                    <ProgressRing christmas={dashboardThemeId === "christmas"} quest={quest} completion={completion} ratioOverride={progressRatioOverride} angular={obsidian} sakura={dashboardThemeId === "sakura"} terminal={dashboardThemeId === "terminal"} origami={origami} />
                )}
                {expiry && (
                    <span className={`quest-ui-card-expiry quest-ui-expiry-${urgency}`} title={expiry}>
                        {expiry}
                    </span>
                )}
            </div>
        );
    }

    return (
        <article
            className={`quest-ui-card quest-ui-card-${quest.status}${isAchievement ? " quest-ui-card-achievement" : ""}${ignored ? " quest-ui-card-ignored" : ""}`}
            data-christmas-scene={christmasScene}
            data-origami-scene={origami ? (origamiSceneVariant ?? origamiScene(quest.id)) : undefined}
            data-obsidian-fracture={obsidian ? obsidianFractureVariant : undefined}
            data-sakura-ornament={dashboardThemeId === "sakura" ? sakuraOrnamentVariant : undefined}
            style={cardArtworkStyle()}
        >
            {renderArtworkDecoration()}
            <QuestArtwork imageUrl={artworkUrl} type={taskType} eager={obsidian} pixel={terminalPixel} />

            <div className="quest-ui-card-main">
                <div className="quest-ui-card-title-cluster">
                    <QuestQuickOpenTitle quest={quest} closePopout={closePopout} />
                    {ignored && <IgnoredQuestTag />}
                    <OrionQuestStateTag state={orionTagState} />
                </div>

                <div className="quest-ui-card-status-line">
                    <span className="quest-ui-card-status-dot" aria-hidden="true" />
                    <span className="quest-ui-card-status">{statusLabel(quest.status)}</span>
                    {showProgressCopy && (
                        <>
                            <span className="quest-ui-card-separator" aria-hidden="true">•</span>
                            <span className="quest-ui-card-progress-text">
                                {timedProgress != null ? (
                                    <>
                                        {timedProgress.prefix}
                                        <span className={`quest-ui-card-progress-current quest-ui-progress-tone-${progressTone}`}>
                                            {timedProgress.current}
                                        </span>
                                        {timedProgress.suffix}
                                    </>
                                ) : progressCopy}
                            </span>
                        </>
                    )}
                </div>

                <div className="quest-ui-card-meta-row">
                    <span className={`quest-ui-card-reward quest-ui-reward-${quest.reward.kind}${rewardTier ? ` quest-ui-orb-${rewardTier}` : ""}`}>
                        <span>Reward:</span>
                        {quest.reward.kind === "orbs" && <OrbGlyph />}
                        <strong>{rewardLabel}</strong>
                    </span>
                    <QuestCardActions quest={quest} ignored={ignored} claimBatchActive={claimBatchActive} />
                </div>
            </div>

            {renderProgressSide()}
        </article>
    );
}

