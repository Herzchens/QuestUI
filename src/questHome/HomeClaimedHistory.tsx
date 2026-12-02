import { findByCodeLazy } from "@webpack";
import { useEffect } from "@webpack/common";
import { isCurrentAccountSession, type AccountSession } from "../plugin/accountSession";
import { homeNativeClaimedCount } from "./logic";

// Discord's native Claimed view uses a separate store map and a read-only
// history-fetch hook. Reuse the hook, not a guessed endpoint or the live
// catalogue. Keep this optional capability isolated from native layout.
const useNativeClaimedHistory = findByCodeLazy(".claimedQuests.values()", ".isFetchingClaimedQuests") as () => {
    claimedQuests: unknown;
    isFetchingClaimedQuests: unknown;
};

export function HomeClaimedHistory({ session, onCount }: {
    session: AccountSession;
    onCount: (count: number | undefined) => void;
}) {
    const history = useNativeClaimedHistory();
    const count = homeNativeClaimedCount(history?.claimedQuests, history?.isFetchingClaimedQuests);
    useEffect(() => {
        if (isCurrentAccountSession(session)) onCount(count);
    }, [count, session, onCount]);
    return null;
}
