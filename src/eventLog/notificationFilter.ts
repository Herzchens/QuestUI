import { notificationCenterPresentation } from "../notifications/centerLogic";
import { isActionableProblemEvent } from "../notifications/logic";
import type { EventLogEvent, EventLogNotificationFilter } from "./types";

/** Shared eligibility for desktop and web/memory reads. Unknown input does
 * not activate a filter. The UI remains responsible for read/clear state. */
export function normalizeNotificationFilter(value: unknown): EventLogNotificationFilter | null {
    return value === "center" || value === "problem" ? value : null;
}
export function matchesNotificationFilter(event: EventLogEvent, filter: EventLogNotificationFilter): boolean {
    return filter === "center" ? notificationCenterPresentation(event) !== null : isActionableProblemEvent(event);
}
