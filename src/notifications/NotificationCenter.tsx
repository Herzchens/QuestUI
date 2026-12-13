import { showToast, ThemeStore, UserStore, useEffect, useRef, useState, useStateFromStores } from "@webpack/common";

import { queryEventLog, subscribeEventLog } from "../eventLog/runtime";
import { createSharedRefresh } from "./sharedRefresh";
import { captureAccountSession, isCurrentAccountSession, type AccountSession } from "../plugin/accountSession";
import type { EventLogEvent } from "../eventLog/types";
import { useQuestSnapshot, type NormalizedQuest, type QuestTaskType } from "../quests/data";
import { resolveQuestArtwork, type QuestTheme } from "../quests/presentation";
import { findQuestByIdentity, safeQuestArtworkUrl, taskTypeForKey } from "../quests/presentationLogic";
import { useQuestOrbMultiplierState } from "../orbs/multiplier";
import { formatQuestRewardLabel } from "../orbs/rewards";
import { useSurfaceThemeClassName, useSurfaceThemeId } from "../themes/runtime";
import { terminalArtworkGrid, useTerminalArtwork } from "../themes/terminal/useArtwork";
import { UpdateCenterIcon } from "../updates/status";
import {
    notificationCenterItems,
    notificationCenterMode,
    NOTIFICATION_CENTER_TYPES,
    type NotificationCenterAccountState,
    type NotificationCenterMode,
    notificationQuestMeta,
    unreadNotificationCenterCount,
    type NotificationCenterItem
} from "./centerLogic";
import {
    clearNotificationCenter,
    ensureNotificationCenterAccountState,
    getNotificationCenterAccountState,
    markNotificationCenterAllRead,
    markNotificationCenterAllUnread,
    preloadNotificationCenterState,
    subscribeNotificationCenterState,
    saveNotificationCenterMode
} from "./centerRuntime";

const CENTER_QUERY_LIMIT = 300;
const EVENT_SETTLE_DELAY_MS = 160;
const EVENT_RECHECK_DELAY_MS = 1_050;

const centerRefresh = createSharedRefresh<AccountSession, EventLogEvent[]>(async (session, hasConsumers) => {
    await ensureNotificationCenterAccountState(session.accountId);
    if (!hasConsumers()) throw new Error("Notification refresh has no current consumer.");
    const result = await queryEventLog({
        accountId: session.accountId,
        includeLegacy: false,
        sort: "newest",
        limit: CENTER_QUERY_LIMIT,
        notificationFilter: "center"
    });
    return result.events;
}, isCurrentAccountSession);

export interface NotificationCenterFeed {
    accountId: string | null;
    currentUser: any | null;
    ready: boolean;
    accountState?: NotificationCenterAccountState | null;
    items: NotificationCenterItem[];
    unreadCount: number;
    quests: NormalizedQuest[];
}

function currentUser(): any | null {
    try { return UserStore?.getCurrentUser?.() ?? null; }
    catch { return null; }
}

export function useNotificationCenterFeed(): NotificationCenterFeed {
    const user = useStateFromStores([UserStore], currentUser);
    const session = useStateFromStores([UserStore], captureAccountSession);
    const quests = useQuestSnapshot("live");
    const accountId = typeof user?.id === "string" && user.id ? user.id : null;
    const [eventSnapshot, setEventSnapshot] = useState<{ session: AccountSession; events: EventLogEvent[]; } | null>(null);
    const events = eventSnapshot?.session === session ? eventSnapshot?.events ?? [] : [];
    const [, setStateRevision] = useState(0);

    useEffect(() => {
        preloadNotificationCenterState();
        return subscribeNotificationCenterState(() => setStateRevision(value => value + 1));
    }, []);

    useEffect(() => {
        if (!session || session.accountId !== accountId || !isCurrentAccountSession(session)) return;
        let disposed = false;
        let settleTimer: ReturnType<typeof setTimeout> | null = null;
        let recheckTimer: ReturnType<typeof setTimeout> | null = null;
        const request = () => { if (!disposed) centerRefresh.request(session); };
        const release = centerRefresh.subscribe(session, events => {
            if (!disposed) setEventSnapshot({ session, events });
        });
        const unsubscribe = subscribeEventLog(() => {
            if (disposed) return;
            // Throttle the first read, debounce the final recheck. A continuous
            // stream cannot indefinitely postpone the first read.
            if (settleTimer == null) settleTimer = setTimeout(() => {
                settleTimer = null;
                request();
            }, EVENT_SETTLE_DELAY_MS);
            if (recheckTimer != null) clearTimeout(recheckTimer);
            recheckTimer = setTimeout(() => {
                recheckTimer = null;
                request();
            }, EVENT_RECHECK_DELAY_MS);
        });
        return () => {
            disposed = true;
            release();
            if (settleTimer != null) clearTimeout(settleTimer);
            if (recheckTimer != null) clearTimeout(recheckTimer);
            unsubscribe();
        };
    }, [accountId, session]);

    const accountState = getNotificationCenterAccountState(accountId);
    const items = accountId && accountState
        ? notificationCenterItems(events, accountId, accountState)
        : [];

    return {
        accountId,
        currentUser: user,
        ready: accountState != null,
        accountState,
        items,
        unreadCount: unreadNotificationCenterCount(items),
        quests
    };
}

function avatarUrl(user: any): string | null {
    const id = typeof user?.id === "string" ? user.id : "";
    const avatar = typeof user?.avatar === "string" ? user.avatar : "";
    if (!id || !avatar) return null;
    return `https://cdn.discordapp.com/avatars/${id}/${avatar}.webp?size=64`;
}

function relativeTime(timestamp: number, now: number): string {
    const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
    if (seconds < 45) return "now";
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(timestamp);
}

function CheckIcon() {
    return (
        <svg className="quest-ui-terminal-notice-read-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 12l5 5l10 -10" />
            <path d="M2 12l5 5m5 -5l5 -5" />
        </svg>
    );
}

function UnreadIcon() {
    return (
        <svg className="quest-ui-terminal-notice-unread-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <polyline points="7.5 9.5 3 9.5 3 5" />
            <path d="M6.34 17.66A8 8 0 1 0 6.34 6.34L3 9.5" />
        </svg>
    );
}

function TrashIcon() {
    return (
        <svg className="quest-ui-terminal-notice-clear-glyph" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 6h18" />
            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
            <line x1="10" x2="10" y1="11" y2="17" />
            <line x1="14" x2="14" y1="11" y2="17" />
        </svg>
    );
}

function TaskTypeGlyph({ type }: { type: QuestTaskType; }) {
    return (
        <svg viewBox="0 0 24 24" aria-hidden="true">
            {type === "play" && (
                <>
                    <path d="M7.2 6.8h9.6a4.48 4.48 0 0 1 4.42 3.75l.72 4.42a2.86 2.86 0 0 1-4.68 2.7l-2.4-1.92H9.14l-2.4 1.92a2.86 2.86 0 0 1-4.68-2.7l.72-4.42A4.48 4.48 0 0 1 7.2 6.8Z" />
                    <path className="quest-ui-notification-center-task-cutout" d="M7.1 9h1.45v1.45H10v1.45H8.55v1.45H7.1V11.9H5.65v-1.45H7.1V9Z" />
                    <circle className="quest-ui-notification-center-task-cutout" cx="16" cy="9.7" r=".72" />
                    <circle className="quest-ui-notification-center-task-cutout" cx="18.2" cy="11.9" r=".72" />
                    <circle className="quest-ui-notification-center-task-cutout" cx="13.8" cy="11.9" r=".72" />
                    <circle className="quest-ui-notification-center-task-cutout" cx="16" cy="14.1" r=".72" />
                </>
            )}
            {type === "stream" && (
                <path d="M4 4.75h16a1.75 1.75 0 0 1 1.75 1.75v10A1.75 1.75 0 0 1 20 18.25h-6.2v1.5h2.45v1.5h-8.5v-1.5h2.45v-1.5H4a1.75 1.75 0 0 1-1.75-1.75v-10A1.75 1.75 0 0 1 4 4.75Zm0 1.75v10h16v-10H4Z" />
            )}
            {type === "video" && (
                <><circle cx="12" cy="12" r="9" /><path className="quest-ui-notification-center-task-cutout" d="m10 8 6 4-6 4Z" /></>
            )}
            {type === "activity" && (
                <><circle cx="12" cy="12" r="9" /><circle className="quest-ui-notification-center-task-cutout" cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="1.6" /></>
            )}
            {type === "other" && (
                <path d="m12 2 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z" />
            )}
        </svg>
    );
}

function NotificationFallbackIcon({ item }: { item: NotificationCenterItem; }) {
    if (item.kind === "update") return <UpdateCenterIcon />;
    if (item.tone === "error" || item.tone === "warning") {
        return (
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m12 3 9 17H3L12 3Z" />
                <path d="M12 9v5M12 17h.01" />
            </svg>
        );
    }
    if (item.kind === "reward") {
        return (
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 10h16v10H4V10ZM3 6h18v4H3V6ZM12 6v14" />
                <path d="M12 6c-1.3-3.2-5.5-3.3-5.5-.7 0 1.5 1.7 2.3 5.5.7Zm0 0c1.3-3.2 5.5-3.3 5.5-.7 0 1.5-1.7 2.3-5.5.7Z" />
            </svg>
        );
    }
    return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" /><path d="m8.5 12 2.2 2.2 4.8-4.8" /></svg>;
}

// A keyed child owns exactly one image request. Never paint a fallback glyph
// underneath a loaded image, including transparent and Terminal pixel artwork.
function NotificationArtworkImage({ displayUrl, pixel, item }: {
    displayUrl: string | null | undefined;
    pixel: boolean;
    item: NotificationCenterItem;
}) {
    const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");
    return <>
        {status !== "loaded" && (
            <span className="quest-ui-notification-center-row-artwork-fallback">
                <NotificationFallbackIcon item={item} />
            </span>
        )}
        {displayUrl && status !== "failed" && (
            <img
                data-terminal-pixel={pixel ? "true" : undefined}
                src={displayUrl}
                alt=""
                loading="lazy"
                draggable={false}
                style={status === "loaded" ? undefined : { visibility: "hidden" }}
                onLoad={() => setStatus("loaded")}
                onError={() => setStatus("failed")}
            />
        )}
    </>;
}

function NotificationQuestArtwork({ item, quest, homeSurface }: {
    homeSurface: boolean;
    item: NotificationCenterItem;
    quest: NormalizedQuest | null;
}) {
    const theme = useStateFromStores([ThemeStore], () => ThemeStore.theme === "light" ? "light" : "dark") as QuestTheme;
    const savedArtwork = safeQuestArtworkUrl(theme === "light" ? item.event.quest?.artworkLight : item.event.quest?.artworkDark)
        ?? safeQuestArtworkUrl(theme === "light" ? item.event.quest?.artworkDark : item.event.quest?.artworkLight);
    const imageUrl = resolveQuestArtwork(quest, theme) ?? savedArtwork;
    const dashboardThemeId = useSurfaceThemeId(homeSurface);
    const pixel = useTerminalArtwork(dashboardThemeId === "terminal", imageUrl, "notification");
    const pixelUrl = pixel?.png;
    const displayUrl = pixelUrl ?? imageUrl;
    const savedTask = item.event.quest?.taskType;
    const taskType = quest?.primaryTask?.type ?? quest?.tasks[0]?.type ?? taskTypeForKey(savedTask ?? "");

    return (
        <span className="quest-ui-notification-center-row-artwork" aria-hidden="true" style={terminalArtworkGrid(pixel, "notification")}>
            <NotificationArtworkImage key={displayUrl ?? ""} displayUrl={displayUrl} pixel={!!pixelUrl} item={item} />
            {(quest || savedTask) && (
                <span className={`quest-ui-notification-center-task-badge is-${taskType}`}>
                    <TaskTypeGlyph type={taskType} />
                </span>
            )}
        </span>
    );
}

function showNotificationDescription(item: NotificationCenterItem): boolean {
    if (item.kind !== "problem" && item.kind !== "update") return false;
    const description = item.description.trim().toLocaleLowerCase();
    const title = item.title.trim().toLocaleLowerCase();
    return description.length > 0 && description !== title;
}

function ActionButton({ children, icon, disabled, danger, onClick }: {
    children: any;
    icon: any;
    disabled?: boolean;
    danger?: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            className={`quest-ui-notification-center-action${danger ? " is-danger" : ""}`}
            disabled={disabled}
            onClick={onClick}
        >
            {icon}
            <span>{children}</span>
        </button>
    );
}

export function NotificationCenterPanel({ feed, dashboardSurface = false, homeSurface = false }: { feed: NotificationCenterFeed; dashboardSurface?: boolean; homeSurface?: boolean; }) {
    const { receivesBoost } = useQuestOrbMultiplierState();
    const [now, setNow] = useState(Date.now());
    const [busy, setBusy] = useState(false);
    const [settingsOwner, setSettingsOwner] = useState<AccountSession | null>(null);
    const mounted = useRef(true);
    const session = captureAccountSession();
    const accountId = feed.accountId;
    const settingsOpen = session != null && settingsOwner === session;
    const preferencesReady = feed.ready && !!accountId && session?.accountId === accountId && isCurrentAccountSession(session);
    const user = feed.currentUser;
    const displayName = String(user?.globalName ?? user?.displayName ?? user?.username ?? "Current account");
    const username = typeof user?.username === "string" ? user.username : null;
    const avatar = avatarUrl(user);

    useEffect(() => {
        mounted.current = true;
        const timer = setInterval(() => setNow(Date.now()), 30_000);
        return () => { mounted.current = false; clearInterval(timer); };
    }, []);

    const runAction = async (action: () => Promise<void>, successText: string) => {
        if (!accountId || busy || !mounted.current || session?.accountId !== accountId || !isCurrentAccountSession(session)) return;
        setBusy(true);
        try {
            await action();
            if (mounted.current && isCurrentAccountSession(session)) showToast({ text: successText, variant: "success" });
        } catch (error) {
            if (mounted.current && isCurrentAccountSession(session)) showToast({
                text: error instanceof Error ? error.message : "Notification Center action failed.",
                variant: "critical"
            });
        } finally {
            if (mounted.current) setBusy(false);
        }
    };

    return (
        <div className={useSurfaceThemeClassName(homeSurface, "quest-ui-notification-center-panel", dashboardSurface && "quest-ui-ultra-secondary")} role="dialog" aria-label="Notification Center">
            <div className="quest-ui-notification-center-header">
                <div>
                    <strong>Notification Center</strong>
                </div>
                <div className="quest-ui-notification-center-header-controls">
                    <span className={`quest-ui-notification-center-unread${feed.unreadCount > 0 ? " has-unread" : ""}`}>
                        {feed.unreadCount} unread
                    </span>
                    <button type="button" className="quest-ui-notification-center-action quest-ui-notification-center-settings-toggle"
                        aria-label="Notification settings" title="Notification settings" aria-expanded={settingsOpen}
                        disabled={!preferencesReady || busy}
                        onClick={() => setSettingsOwner(settingsOpen ? null : session)}>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                            <path d="M10 2h4l.7 3 2.1 1.2 3-.9 2 3.5-2.3 2.1v2.2l2.3 2.1-2 3.5-3-.9-2.1 1.2-.7 3h-4l-.7-3-2.1-1.2-3 .9-2-3.5 2.3-2.1v-2.2L2.2 8.8l2-3.5 3 .9L9.3 5Z" />
                            <circle cx="12" cy="12" r="3" />
                        </svg>
                    </button>
                </div>
            </div>

            <div className="quest-ui-notification-center-account">
                <span className="quest-ui-notification-center-avatar" aria-hidden="true">
                    {avatar ? <img src={avatar} alt="" /> : <span>{displayName.slice(0, 1).toUpperCase()}</span>}
                </span>
                <span className="quest-ui-notification-center-account-copy">
                    <strong>{displayName}</strong>
                    {username && <span>@{username}</span>}
                </span>
                <span className="quest-ui-notification-center-current-chip">Current account</span>
            </div>

            {settingsOpen ? <div className="quest-ui-notification-center-preferences" role="group" aria-label="Notification preferences">
                <div className="quest-ui-notification-center-preferences-heading">
                    <strong>Notification preferences</strong>
                    <span>Notify: unread alert · Silent: no unread alert · Disabled: omit from Center. Applies to new events only.</span>
                </div>
                <div className="quest-ui-notification-center-list quest-ui-notification-center-preferences-list">
                    {NOTIFICATION_CENTER_TYPES.map(({ id, label }) => {
                        const selected = notificationCenterMode(feed.accountState, id);
                        return <div className="quest-ui-notification-center-preference-row" key={id}>
                            <span>{label}</span>
                            <div className="quest-ui-notification-center-preference-options" role="group" aria-label={label}>
                                {(["notify", "silent", "disabled"] as const).map((mode: NotificationCenterMode) =>
                                    <button key={mode} type="button" className="quest-ui-notification-center-action quest-ui-notification-center-preference-option"
                                        aria-pressed={selected === mode} disabled={!preferencesReady || busy || selected === mode}
                                        onClick={() => void runAction(() => saveNotificationCenterMode(accountId!, id, mode), "Notification preference saved.")}>
                                        {mode === "notify" ? "Notify" : mode === "silent" ? "Silent" : "Disabled"}
                                    </button>
                                )}
                            </div>
                        </div>;
                    })}
                </div>
            </div> : <>
            <div className="quest-ui-notification-center-actions">
                <ActionButton
                    icon={<CheckIcon />}
                    disabled={!accountId || busy || feed.items.length === 0 || feed.unreadCount === 0}
                    onClick={() => void runAction(
                        () => markNotificationCenterAllRead(accountId!),
                        "Notifications marked as read."
                    )}
                >
                    Mark all read
                </ActionButton>
                <ActionButton
                    icon={<UnreadIcon />}
                    disabled={!accountId || busy || feed.items.length === 0 || feed.unreadCount === feed.items.filter(item => !item.silent).length}
                    onClick={() => void runAction(
                        () => markNotificationCenterAllUnread(accountId!),
                        "Notifications marked as unread."
                    )}
                >
                    Mark all unread
                </ActionButton>
                <ActionButton
                    icon={<TrashIcon />}
                    danger
                    disabled={!accountId || busy || feed.items.length === 0}
                    onClick={() => void runAction(
                        () => clearNotificationCenter(accountId!),
                        "Notification Center cleared."
                    )}
                >
                    Clear Notification
                </ActionButton>
            </div>

            <div className="quest-ui-notification-center-divider" />

            <div className="quest-ui-notification-center-list" role="list">
                {!feed.ready ? (
                    <div className="quest-ui-notification-center-empty">Loading notifications...</div>
                ) : feed.items.length === 0 ? (
                    <div className="quest-ui-notification-center-empty">
                        <strong>You're all caught up</strong>
                        <span>New quests, confirmed Quest actions, updates, and important failures will appear here.</span>
                    </div>
                ) : feed.items.map(item => {
                    const quest = findQuestByIdentity({ id: item.questId, name: item.questName }, feed.quests);
                    return (
                    <article
                        key={item.id}
                        className={`quest-ui-notification-center-row is-${item.tone}${item.read ? " is-read" : " is-unread"}`}
                        role="listitem"
                    >
                        <NotificationQuestArtwork item={item} quest={quest} homeSurface={homeSurface} />
                        <div className="quest-ui-notification-center-row-main">
                            <div className="quest-ui-notification-center-row-heading">
                                <strong>{item.title}</strong>
                                <time dateTime={new Date(item.timestamp).toISOString()}>{relativeTime(item.timestamp, now)}</time>
                            </div>
                            {showNotificationDescription(item) && (
                                <span className="quest-ui-notification-center-row-description">{item.description}</span>
                            )}
                            <span className="quest-ui-notification-center-row-meta">
                                {notificationQuestMeta(item, quest ? { name: quest.name, rewardLabel: formatQuestRewardLabel(quest.reward, receivesBoost) } : null)}
                            </span>
                        </div>
                    </article>
                    );
                })}
            </div>
            </>}
        </div>
    );
}
