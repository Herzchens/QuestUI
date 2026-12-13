import type { OrionQuestTagState } from "../orion/controls";
import type { NormalizedTask } from "../quests/model";
import type { HomeNativeLabelKind, HomeNativeLabelMatcher } from "./nativeLabels";

function matches(pattern: RegExp, kind: HomeNativeLabelKind, value: string, localized?: HomeNativeLabelMatcher): boolean {
    return pattern.test(value.trim()) || localized?.(kind, value) === true;
}

const ORION_LABELS: Record<OrionQuestTagState, string> = { started: "Started", waiting: "Waiting", paused: "Paused", stopped: "Stopped" };
export function homeOrionLabel(state: OrionQuestTagState | null): string | null {
    return state ? ORION_LABELS[state] : null;
}

export function isNativeHomeFilterLabel(value: string, localized?: HomeNativeLabelMatcher): boolean {
    return matches(/^filters?(?:\s*\(\d+\)|\s+\d+|:\s*\d+)?$/i, "filter", value, localized);
}

export function isNativeHomeSortLabel(value: string, localized?: HomeNativeLabelMatcher): boolean {
    return matches(/^(?:suggested|sort(?: by)?(?::.*)?|recommended|most recent|newest|oldest|expiring(?: soon| first)?|ending soon|highest(?: orb)? reward|name [az].*[az]|reward|duration)$/i, "sort", value, localized);
}

/** Only a standalone Featured badge may be replaced; never hide a CTA. */
export function isHomeFeaturedLabel(value: string, localized?: HomeNativeLabelMatcher): boolean {
    return matches(/^featured$/i, "featured", value, localized);
}

export function isHomeNitroUpsellLabel(value: string, localized?: HomeNativeLabelMatcher): boolean {
    return matches(/^unlock\s+\d+(?:[.,]\d+)?\s*[x×](?:\s+with\s+nitro)?$/i, "nitro", value, localized);
}
export function isHomeOverflowMenuLabel(value: string, localized?: HomeNativeLabelMatcher): boolean {
    return matches(/^(?:more|options|more options|quest options|more quest options|quest menu|more actions)(?: (?:for|of) .+)?$/i, "overflow", value, localized);
}

const ACCEPT = /^(?:accept(?: (?:the )?quest)?|start (?:video )?quest)$/i;
const WATCH = /^(?:(?:watch|resume) (?:the )?video|watch\s+\d+\s*(?:s|sec(?:ond)?s?|m|min(?:ute)?s?)\+?)$/i;
const LAUNCH = /^launch (?:quest|activity)$/i;
const CLAIM = /^claim(?: (?:your )?reward)?$/i;
const REWARD = /^(?:view|see) (?:your )?(?:reward|code)$/i;
const PROMO = /^(?:learn more|download(?: now| (?:the )?game)?|play now|get tickets|visit (?:the )?website|buy now)$/i;
const videoTask = (task: string) => /^(?:watching|multiple tasks)$/i.test(task);
const activityTask = (task: string) => /^(?:activity|multiple tasks)$/i.test(task);

export function isHomeEnrollmentAction(task: string, label: string, localized?: HomeNativeLabelMatcher): boolean {
    const value = label.trim();
    return matches(ACCEPT, "accept", value, localized) || (videoTask(task) && matches(WATCH, "watch", value, localized));
}
export function isHomeNativeAcceptControl(task: string, label: string, localized?: HomeNativeLabelMatcher): boolean {
    return isHomeEnrollmentAction(task, label, localized) || (activityTask(task) && (matches(LAUNCH, "launch", label, localized) || matches(/^play now$/i, "activityPlay", label, localized)));
}

/** Campaign copy can be server-configured; compare as text, never as a selector.
 * Essential native controls always win over a conflicting campaign label. */
export function homeCampaignActionLabel(value: unknown): string | undefined {
    return typeof value === "string" && value.trim().length > 0 && value.length <= 160 ? value.trim() : undefined;
}
export function isHomeSecondaryAction(state: string, label: string, campaignLabel?: string | null, localized?: HomeNativeLabelMatcher): boolean {
    const value = label.trim();
    if (!value || matches(ACCEPT, "accept", value, localized) || matches(CLAIM, "claim", value, localized) || matches(REWARD, "reward", value, localized)) return false;
    // Discord's accepted acknowledgement is not a launch or claim action.
    if (matches(/^quest accepted$/i, "accepted", value, localized)) return state === "in-progress";
    if (matches(WATCH, "watch", value, localized) || matches(LAUNCH, "launch", value, localized)) return state === "claimable";
    return matches(PROMO, "promo", value, localized) || (!!campaignLabel && value.toLowerCase() === campaignLabel.trim().toLowerCase());
}

/** Only identify known native actions. Unknown native controls stay intact. */
export function homePrimaryAction(state: string, task: string, labels: readonly string[], localized?: HomeNativeLabelMatcher): number {
    const match = (pattern: RegExp, kind: HomeNativeLabelKind) => labels.findIndex(value => matches(pattern, kind, value, localized));
    if (state === "claimable") return match(CLAIM, "claim");
    if (state === "claimed") return match(REWARD, "reward");
    if (state === "available") return labels.findIndex(value => isHomeEnrollmentAction(task, value, localized));
    if (state === "in-progress") {
        if (activityTask(task)) {
            const launch = match(LAUNCH, "launch");
            if (launch >= 0) return launch;
        }
        if (videoTask(task)) return match(WATCH, "watch");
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
