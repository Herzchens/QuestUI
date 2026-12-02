import type { ComponentType } from "react";
import { ClaimAllControl } from "../quests/actions/ClaimAllControl";
import type { NormalizedQuest } from "../quests/model";
import { homeScopeIds, homeBatchQuests } from "./logic";

export type NativeHomeScope = {
    allTab: boolean;
    allTabId?: string | number;
    claimedTabId?: string | number;
    searchActive: boolean;
    matchingQuestIds: unknown;
    useNativeSections: (() => unknown) | null;
    NativeResults?: ComponentType<{ matchingQuestIds: string[] | Set<string>; questUIHeading?: string; questUIHideHeading?: boolean; }>;
};
type Props = { quests: readonly NormalizedQuest[]; unavailable: boolean; };
function BatchButtons({ quests, unavailable, ids }: Props & { ids: ReadonlySet<string> | null; }) {
    const scoped = homeBatchQuests(quests, ids);
    const blocked = unavailable || !ids;
    return <div className="quest-ui-home-batch-actions" aria-label="Quest Home batch actions">
        <ClaimAllControl quests={scoped} requestedMode="enroll" unavailable={blocked} />
        <ClaimAllControl quests={scoped} requestedMode="claim" unavailable={blocked} />
    </div>;
}
// A separate component preserves hook order when search or tab changes.
function NativeSectionBatch({ useSections, ...props }: Props & { useSections: () => unknown; }) {
    const sections = useSections();
    return <BatchButtons {...props} ids={homeScopeIds(sections, true)} />;
}
export function HomeBatchControls({ scope, ...props }: Props & { scope: NativeHomeScope | undefined; }) {
    if (!scope || scope.allTab !== true || typeof scope.searchActive !== "boolean") return <BatchButtons {...props} ids={null} />;
    if (scope.searchActive) return <BatchButtons {...props} ids={homeScopeIds(scope.matchingQuestIds)} />;
    if (typeof scope.useNativeSections !== "function") return <BatchButtons {...props} ids={null} />;
    return <NativeSectionBatch {...props} useSections={scope.useNativeSections} />;
}
