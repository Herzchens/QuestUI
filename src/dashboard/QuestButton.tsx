
import { Flex } from "@components/Flex";
import { findByCodeLazy, findComponentByCodeLazy } from "@webpack";
import { NavigationRouter, Popout, Tooltip, useEffect, useRef, useState } from "@webpack/common";

import { useIgnoredQuests } from "../quests/ignored/runtime";
import { effectiveRewardSelection } from "../quests/ignored/logic";
import { QuestDashboardShell } from "./QuestDashboardShell";
import {
    attentionCounts,
    detailedScopeFromSettings,
    filterQuests,
    formatExpiry,
    prioritizedAttention,
    questStatusCounts,
    useQuestSnapshot
} from "../quests/data";
import type { AttentionCounts } from "../quests/data";
import settings from "../plugin/settings";
import { registerQuestDashboardOpener } from "./open";
import { dashboardOpenStart } from "../graphics/performance";
import { getUpdateSnapshot, subscribeUpdateState } from "../updates/runtime";
import { updateAttentionLevel, type UpdateAttentionLevel } from "../updates/status";

const QuestIcon = findByCodeLazy("\"M7.5 21.7a8.95");
// Match the same Discord header-bar button component VencordToolbox uses. The old
// generic "badgePosition"/"icon" lookup can resolve to an unrelated button after
// Discord webpack changes while still looking successful to the patch reporter.
const HeaderBarButton = findComponentByCodeLazy(".HEADER_BAR_BADGE_BOTTOM,", 'position:"bottom"');
const CountBadge = findComponentByCodeLazy("renderBadgeCount", "disableColor");

function StatusBadge({ count, label, color }: { count: number; label: string; color: string; }) {
    if (count <= 0) return null;

    return (
        <Tooltip text={label}>
            {({ onMouseEnter, onMouseLeave }: { onMouseEnter: () => void; onMouseLeave: () => void; }) => (
                <CountBadge
                    onMouseEnter={onMouseEnter}
                    onMouseLeave={onMouseLeave}
                    count={count}
                    color={color}
                    style={{ color: "var(--background-base-lowest)" }}
                />
            )}
        </Tooltip>
    );
}

export function QuestsCount() {
    const quests = useQuestSnapshot("shortcut");
    const { ready: ignoredReady, ids: ignoredIds } = useIgnoredQuests();
    const visibleQuests = ignoredReady ? quests.filter(quest => !ignoredIds.has(quest.id)) : [];
    const status = questStatusCounts(visibleQuests);

    return (
        <Flex flexDirection="row" justifyContent="flex-end" className="quest-ui-badges" gap="5px">
            <StatusBadge count={status.available} label="Available" color="var(--status-danger)" />
            <StatusBadge count={status.inProgress} label="In Progress" color="var(--status-warning)" />
            <StatusBadge count={status.claimable} label="Ready to Claim" color="var(--status-positive)" />
            <StatusBadge count={status.claimed} label="Claimed" color="var(--blurple-50)" />
        </Flex>
    );
}

function openQuestHome(): void {
    NavigationRouter.transitionTo("/quest-home");
}

function statusClass(status: "available" | "in-progress" | "claimable" | undefined): string {
    if (status === "in-progress") return "quest-ui-enrolled";
    if (status === "claimable") return "quest-ui-claimable";
    if (status === "available") return "quest-ui-enrollable";
    return "";
}

function detailClass(status: "available" | "in-progress" | "claimable"): string {
    if (status === "in-progress") return "quest-ui-detail-in-progress";
    if (status === "claimable") return "quest-ui-detail-claimable";
    return "quest-ui-detail-available";
}

function UpdateAttentionBadge({ level }: { level: Exclude<UpdateAttentionLevel, "none" | "critical">; }) {
    return (
        <span className={`quest-ui-update-attention-badge is-${level}`} aria-hidden="true">
            <svg viewBox="0 0 12 12">
                <path d="M6 2.1v4.2" />
                <circle cx="6" cy="9.25" r=".9" />
            </svg>
        </span>
    );
}

function CriticalUpdateIcon({ iconProps }: { iconProps: any; }) {
    return (
        <span className="quest-ui-icon-wrap quest-ui-critical-update-icon-wrap">
            <svg {...iconProps} className="quest-ui-critical-update-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2a10 10 0 0 1 7.38 16.75" />
                <path d="m16 12-4-4-4 4" />
                <path d="M12 16V8" />
                <path d="M2.5 8.875a10 10 0 0 0-.5 3" />
                <path d="M2.83 16a10 10 0 0 0 2.43 3.4" />
                <path d="M4.636 5.235a10 10 0 0 1 .891-.857" />
                <path d="M8.644 21.42a10 10 0 0 0 7.631-.38" />
            </svg>
        </span>
    );
}

function DetailedQuestIcon({ count, status, iconProps, updateAttention = "none" }: {
    count: number;
    status: "available" | "in-progress" | "claimable";
    iconProps: any;
    updateAttention?: UpdateAttentionLevel;
}) {
    return (
        <span className="quest-ui-icon-wrap">
            <QuestIcon {...iconProps} />
            {updateAttention !== "none" && updateAttention !== "critical" && (
                <UpdateAttentionBadge level={updateAttention} />
            )}
            <span className={`quest-ui-detailed-count ${detailClass(status)}`} aria-hidden="true">
                {count > 99 ? "99+" : count}
            </span>
        </span>
    );
}

function QuestIconWithUpdateAttention({ level, iconProps }: {
    level: Exclude<UpdateAttentionLevel, "none" | "critical">;
    iconProps: any;
}) {
    return (
        <span className="quest-ui-icon-wrap">
            <QuestIcon {...iconProps} />
            <UpdateAttentionBadge level={level} />
        </span>
    );
}

function nearestExpiry(quests: ReturnType<typeof useQuestSnapshot>): string | null {
    const now = Date.now();
    const timestamp = quests.reduce<number | null>((nearest, quest) => {
        if (quest.expiresAt == null || quest.expiresAt <= now) return nearest;
        return nearest == null || quest.expiresAt < nearest ? quest.expiresAt : nearest;
    }, null);

    return timestamp == null ? null : formatExpiry(timestamp, now);
}

function QuestStatusTooltip({ counts, total, expiry }: {
    counts: AttentionCounts;
    total: number;
    expiry: string | null;
}) {
    if (total === 0) return <span>Quests</span>;

    return (
        <div className="quest-ui-status-tooltip">
            <strong>Quest Status</strong>
            <div className="quest-ui-status-tooltip-grid">
                {counts.inProgress > 0 && (
                    <span className="quest-ui-tooltip-in-progress"><b>{counts.inProgress}</b> In Progress</span>
                )}
                {counts.claimable > 0 && (
                    <span className="quest-ui-tooltip-claimable"><b>{counts.claimable}</b> Ready to Claim</span>
                )}
                {counts.available > 0 && (
                    <span className="quest-ui-tooltip-available"><b>{counts.available}</b> Available</span>
                )}
            </div>
            <span className="quest-ui-tooltip-total">{total} attention {total === 1 ? "quest" : "quests"}</span>
            {expiry && <span className="quest-ui-tooltip-expiry">Nearest expiry · {expiry.replace(/^Expires in /, "")}</span>}
        </div>
    );
}

export function QuestButton({ type }: { type: "top-bar" | "settings-bar"; }) {
    settings.use([
        "dashboardMode",
        "dashboardShowAvailable",
        "dashboardShowInProgress",
        "dashboardShowClaimable",
        "dashboardShowClaimed",
        "dashboardShowExpired",
        "dashboardRewardPreset",
        "dashboardRewardCustomKinds",
        "dashboardShowPlay",
        "dashboardShowStream",
        "dashboardShowVideo",
        "dashboardShowActivity",
        "dashboardShowOther",
        "detailedStatus",
        "detailedStatusScope",
        "detailedShowAvailable",
        "detailedShowInProgress",
        "detailedShowClaimable",
        "detailedRewardFilter",
        "detailedIncludeUnknownRewards",
        "detailedShowPlay",
        "detailedShowStream",
        "detailedShowVideo",
        "detailedShowActivity",
        "detailedShowOther"
    ]);

    const allQuests = useQuestSnapshot("shortcut");
    const { ready: ignoredReady, ids: ignoredIds, autoIgnorePolicy } = useIgnoredQuests();
    const buttonRef = useRef<HTMLButtonElement | null>(null);
    const dashboardMode = settings.store.dashboardMode;
    const [dashboardOpen, setDashboardOpen] = useState(false);
    const openedAt = useRef<number | undefined>(undefined);
    const [, setUpdateRevision] = useState(0);
    const detailed = settings.store.detailedStatus;

    useEffect(() => subscribeUpdateState(() => setUpdateRevision(revision => revision + 1)), []);
    const updateAttention = updateAttentionLevel(getUpdateSnapshot());

    useEffect(() => {
        if (!dashboardMode) {
            setDashboardOpen(false);
            return;
        }

        return registerQuestDashboardOpener(type, () => {
            openedAt.current = dashboardOpenStart(document);
            setDashboardOpen(true);
        });
    }, [dashboardMode, type]);

    // Ignore is a QuestUI presentation preference, not a Discord Quest status. Wait for the
    // account-scoped preference store before showing attention so a persisted ignored Quest
    // cannot briefly win priority during startup/account changes.
    const nonIgnoredQuests = ignoredReady
        ? allQuests.filter(quest => !ignoredIds.has(quest.id))
        : [];
    const statusQuests = detailed
        ? filterQuests(nonIgnoredQuests, detailedScopeFromSettings({ ...settings.store, ...effectiveRewardSelection(settings.store, autoIgnorePolicy) }))
        : nonIgnoredQuests;
    const attentionQuests = statusQuests.filter(quest =>
        quest.status === "in-progress" || quest.status === "claimable" || quest.status === "available"
    );
    const counts = attentionCounts(attentionQuests);
    const priority = prioritizedAttention(counts);
    const className = statusClass(priority?.status);
    const expiry = nearestExpiry(attentionQuests);
    const tooltip = <QuestStatusTooltip counts={counts} total={attentionQuests.length} expiry={expiry} />;

    const icon = updateAttention === "critical"
        ? (iconProps: any) => <CriticalUpdateIcon iconProps={iconProps} />
        : detailed && priority
            ? (iconProps: any) => (
                <DetailedQuestIcon
                    count={priority.count}
                    status={priority.status}
                    iconProps={iconProps}
                    updateAttention={updateAttention}
                />
            )
            : updateAttention !== "none"
                ? (iconProps: any) => <QuestIconWithUpdateAttention level={updateAttention} iconProps={iconProps} />
                : QuestIcon;

    const buttonClassName = [type === "settings-bar" ? "quest-ui-settings-button" : "", className]
        .filter(Boolean)
        .join(" ");

    const renderButton = (onClick: (...args: any[]) => void) => (
        <HeaderBarButton
            ref={buttonRef}
            className={buttonClassName}
            iconClassName={undefined}
            disabled={false}
            showBadge={updateAttention !== "critical" && !detailed && priority != null}
            badgePosition="bottom"
            icon={icon}
            iconSize={20}
            onClick={onClick}
            onContextMenu={undefined}
            tooltip={tooltip}
            tooltipPosition={type === "top-bar" ? "bottom" : "top"}
            hideOnClick={false}
        />
    );

    if (!dashboardMode) return renderButton(openQuestHome);

    const closeDashboard = () => setDashboardOpen(false);

    return (
        <Popout
            targetElementRef={buttonRef}
            position={type === "top-bar" ? "bottom" : "top"}
            align={type === "top-bar" ? "right" : "left"}
            shouldShow={dashboardOpen}
            onRequestClose={closeDashboard}
            renderPopout={() => <QuestDashboardShell closePopout={closeDashboard} openedAt={openedAt.current} />}
        >
            {() => renderButton(() => {
                if (!dashboardOpen) openedAt.current = dashboardOpenStart(document);
                setDashboardOpen(open => !open);
            })}
        </Popout>
    );
}
