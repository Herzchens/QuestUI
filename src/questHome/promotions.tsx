import { SettingsStore } from "@api/Settings";
import { React } from "@webpack/common";
import { subscribeAccountAppearance } from "../plugin/appearance";
import { captureAccountSession } from "../plugin/accountSession";
import settings from "../plugin/settings";
import { readHomePreferences } from "./logic";
import { HOME_PROMOTION_BITS, homeHiddenPromotionMask, homePanelSurface, homeProfileBadges, homePromotionProps, type HomePromotionSurface } from "./promotionPolicy";

const PATH = "plugins.QuestUI.questHomePreferences" as const;
let cachedRaw: string | undefined;
let cachedAccount: string | null = null;
let cachedMask = 0;
function readMask(): number {
    try {
        const account = captureAccountSession()?.accountId ?? null;
        const raw = settings.store.questHomePreferences;
        if (raw !== cachedRaw || account !== cachedAccount) {
            const value = readHomePreferences(raw, account);
            cachedMask = value.ready ? homeHiddenPromotionMask(value.value) : 0;
            cachedRaw = raw;
            cachedAccount = account;
        }
        return cachedMask;
    } catch { return 0; }
}

const listeners = new Set<() => void>();
let releaseAppearance: (() => void) | undefined;
function publish() {
    for (const listener of [...listeners]) listener();
}
function subscribe(listener: () => void) {
    listeners.add(listener);
    if (listeners.size === 1) {
        SettingsStore.addChangeListener(PATH, publish);
        releaseAppearance = subscribeAccountAppearance(publish);
    }
    return () => {
        if (!listeners.delete(listener) || listeners.size) return;
        SettingsStore.removeChangeListener(PATH, publish);
        releaseAppearance?.();
        releaseAppearance = undefined;
    };
}

function useHidden(surface: HomePromotionSurface | null) {
    const read = () => surface != null && (readMask() & HOME_PROMOTION_BITS[surface]) !== 0;
    return React.useSyncExternalStore(subscribe, read, read);
}

// Used once at the native component's props destructuring, unconditionally.
// Reading a scalar snapshot means unrelated preference changes do not rerender rows.
export function useHomePromotionProps<T>(props: T, surface: "friendsListPromo" | "membersListPromo"): T {
    return homePromotionProps(props, surface, useHidden(surface));
}

export function useHideHomeAccountPanel(creative: unknown, questType: unknown): boolean {
    return useHidden(homePanelSurface(creative, questType));
}

export function useHomeProfileBadges<T>(badges: T): T {
    const hidden = useHidden("profileQuestBadges");
    return React.useMemo(() => homeProfileBadges(badges, hidden), [badges, hidden]);
}
