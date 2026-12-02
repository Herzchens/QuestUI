import type { OrionQuestTagState } from "../orion/controls";
import type { NormalizedTask } from "../quests/model";

const ORION_LABELS: Record<OrionQuestTagState, string> = { started: "Started", waiting: "Waiting", paused: "Paused", stopped: "Stopped" };
export function homeOrionLabel(state: OrionQuestTagState | null): string | null {
    return state ? ORION_LABELS[state] : null;
}

export function isNativeHomeFilterLabel(value: string): boolean {
    return /^filters?(?:\s*\(\d+\)|\s+\d+)?$/i.test(value.trim());
}

export function isNativeHomeSortLabel(value: string): boolean {
    return /^(?:suggested|sort(?: by)?(?::.*)?|recommended|most recent|newest|oldest|expiring(?: soon| first)?|ending soon|highest(?: orb)? reward|name [az].*[az]|reward|duration)$/i.test(value.trim());
}

/** Only a standalone Featured badge may be replaced; never hide a CTA. */
export function isHomeFeaturedLabel(value: string): boolean {
    return /^featured$/i.test(value.trim());
}

export function isHomeNitroUpsellLabel(value: string): boolean {
    return /^unlock\s+\d+(?:[.,]\d+)?\s*[x×](?:\s+with\s+nitro)?$/i.test(value.trim());
}
export function isHomeOverflowMenuLabel(value: string): boolean {
    return /^(?:more|options|more options|quest options|more quest options|quest menu|more actions)(?: (?:for|of) .+)?$/i.test(value.trim());
}

const ACCEPT = /^(?:accept(?: (?:the )?quest)?|start (?:video )?quest)$/i;
const WATCH = /^(?:(?:watch|resume) (?:the )?video|watch\s+\d+\s*(?:s|sec(?:ond)?s?|m|min(?:ute)?s?)\+?)$/i;
const LAUNCH = /^launch (?:quest|activity)$/i;
const CLAIM = /^claim(?: (?:your )?reward)?$/i;
const REWARD = /^(?:view|see) (?:your )?(?:reward|code)$/i;
const PROMO = /^(?:learn more|download(?: now| (?:the )?game)?|play now|get tickets|visit (?:the )?website|buy now)$/i;
const videoTask = (task: string) => /^(?:watching|multiple tasks)$/i.test(task);
const activityTask = (task: string) => /^(?:activity|multiple tasks)$/i.test(task);

export function isHomeEnrollmentAction(task: string, label: string): boolean {
    const value = label.trim();
    return ACCEPT.test(value) || (videoTask(task) && WATCH.test(value));
}
export function isHomeNativeAcceptControl(task: string, label: string): boolean {
    return isHomeEnrollmentAction(task, label) || (activityTask(task) && LAUNCH.test(label.trim()));
}

/** Campaign copy can be server-configured; compare as text, never as a selector.
 * Essential native controls always win over a conflicting campaign label. */
export function homeCampaignActionLabel(value: unknown): string | undefined {
    return typeof value === "string" && value.trim().length > 0 && value.length <= 160 ? value.trim() : undefined;
}
export function isHomeSecondaryAction(state: string, label: string, campaignLabel?: string | null): boolean {
    const value = label.trim();
    if (!value || ACCEPT.test(value) || CLAIM.test(value) || REWARD.test(value)) return false;
    // Discord's accepted acknowledgement is not a launch or claim action.
    if (/^quest accepted$/i.test(value)) return state === "in-progress";
    if (WATCH.test(value) || LAUNCH.test(value)) return state === "claimable";
    return PROMO.test(value) || (!!campaignLabel && value.toLowerCase() === campaignLabel.trim().toLowerCase());
}

/** Only identify known native actions. Unknown native controls stay intact. */
export function homePrimaryAction(state: string, task: string, labels: readonly string[]): number {
    const match = (pattern: RegExp) => labels.findIndex(value => pattern.test(value.trim()));
    if (state === "claimable") return match(CLAIM);
    if (state === "claimed") return match(REWARD);
    if (state === "available") return labels.findIndex(value => isHomeEnrollmentAction(task, value));
    if (state === "in-progress") {
        if (activityTask(task)) {
            const launch = match(LAUNCH);
            if (launch >= 0) return launch;
        }
        if (videoTask(task)) return match(WATCH);
    }
    return -1;
}

/** Use actual task units; achievement counts must never be formatted as time. */
export function homeExecutionProgress(task: NormalizedTask | null, state: OrionQuestTagState | null, current: number, hasNativePrimary: boolean, ignored = false): { label: string; time: string } | null {
    if (ignored || !task || !["play", "stream", "video"].includes(task.type) || !Number.isFinite(task.target) || task.target <= 0) return null;
    // Manual video launch is preserved unless Orion is actually executing or owns
    // the waiting/paused task. Activities always keep the native launch action.
    const owned = state === "started" || state === "waiting" || state === "paused";
    if (!owned && (hasNativePrimary || task.type === "video")) return null;
    const format = (seconds: number) => {
        const value = Math.floor(Math.max(0, seconds));
        return String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");
    };
    const label = state === "started" ? "Executing" : state === "waiting" ? "Waiting" : state === "paused" ? "Paused" : state === "stopped" ? "Stopped" : "Progress";
    return { label, time: format(Number.isFinite(current) ? Math.min(current, task.target) : 0) + " / " + format(task.target) };
}
