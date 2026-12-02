/** Process-local theme-selection lifetime, independent of dashboard mounts.
 * An interrupted reveal is consumed as well: scrolling or closing must never replay it. */
const seen=new Set<string>();
let anonymous=new WeakSet<HTMLElement>();
export function resetOrigamiReveals(){
    seen.clear();anonymous=new WeakSet<HTMLElement>();
}
export function isOrigamiRevealPending(questId:string):boolean{
    return !seen.has(questId);
}
export function claimOrigamiReveal(card:HTMLElement):boolean{
    const key=card.dataset.origamiQuestId;
    if(key){
        if(seen.has(key))return false;
        seen.add(key);return true;
    }
    if(anonymous.has(card))return false;
    anonymous.add(card);return true;
}
