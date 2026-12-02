import { Switch } from "@components/Switch";
import { showToast } from "@webpack/common";
import { useAccountAppearance } from "../plugin/appearance";
import { captureAccountSession, isCurrentAccountSession, type AccountSession } from "../plugin/accountSession";
import settings from "../plugin/settings";
import { PreviewFeatureBadge } from "./PreviewFeatureBadge";
import { applyHomePreferences, readHomePreferences, editHomePreference, type HomePreferences } from "./logic";

export function useHomePreferences() {
    const appearance = useAccountAppearance();
    const { questHomePreferences } = settings.use(["questHomePreferences"]);
    const result = readHomePreferences(questHomePreferences, appearance.session?.accountId ?? null);
    return { ...result, session: appearance.session, ready: result.ready && isCurrentAccountSession(appearance.session) };
}
export function saveHomePreferences(session: AccountSession | null, expected: HomePreferences, next: HomePreferences) {
    applyHomePreferences({
        capture: captureAccountSession,
        read: () => settings.store.questHomePreferences,
        write: value => { settings.store.questHomePreferences = value; }
    }, session, expected, next);
}
export function QuestHomeIntegrationSetting() {
    const { value, ready, session } = useHomePreferences();
    return <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
        <span style={{ display: "grid", gap: 4, minWidth: 0 }}>
            <span style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8 }}><strong>Quest Home Integration</strong><PreviewFeatureBadge /></span>
            <span style={{ color: "var(--text-muted)" }}>Use the enhanced Quest Home for this account. Turn off to restore Discord's native layout.</span>
        </span>
        <Switch checked={value.enabled} disabled={!ready} onChange={enabled => {
            if (!ready || !isCurrentAccountSession(session) || enabled === value.enabled) return;
            try { saveHomePreferences(session, value, editHomePreference(value, { enabled })); }
            catch (error) { showToast({ text: error instanceof Error ? error.message : "Could not save Quest Home settings.", variant: "critical" }); }
        }} />
    </label>;
}
