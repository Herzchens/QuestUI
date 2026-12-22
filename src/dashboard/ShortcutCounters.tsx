import type { ComponentType } from "react";
import type { questStatusCounts } from "../quests/model";

export function QuestCounts({ status, StatusBadge }: {
    status: ReturnType<typeof questStatusCounts>;
    StatusBadge: ComponentType<{ count: number; label: string; color: string; }>;
}) {
    return (
        <>
            <StatusBadge count={status.available} label="Available" color="var(--status-danger)" />
            <StatusBadge count={status.inProgress} label="In Progress" color="var(--status-warning)" />
            <StatusBadge count={status.claimable} label="Ready to Claim" color="var(--status-positive)" />
            <StatusBadge count={status.claimed} label="Claimed" color="var(--blurple-50)" />
        </>
    );
}

export function statusClass(status: "available" | "in-progress" | "claimable" | undefined): string {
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

export function DetailedCount({ count, status }: { count: number; status: "available" | "in-progress" | "claimable"; }) {
    return (
        <span className={`quest-ui-detailed-count ${detailClass(status)}`} aria-hidden="true">
            {count > 99 ? "99+" : count}
        </span>
    );
}
