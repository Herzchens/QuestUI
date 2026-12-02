import { useEffect, useState } from "@webpack/common";
import { managedNative } from "./managed";
import type { UpdateProgressSnapshot } from "./preflight";
/** At most one IPC read in flight per visible operation. Cleanup on close or
 * generation change; a late read cannot paint a new release/account. */
export function useUpdateProgress(id:string|null,active:boolean){
    const [entry,setEntry]=useState<{id:string;snapshot:UpdateProgressSnapshot}|null>(null);
    useEffect(()=>{
        if(!id||!managedNative)return;
        let disposed=false,timer:ReturnType<typeof setTimeout>|undefined;
        let revision:number|undefined, delay=120;
        const native=managedNative;
        const read=async()=>{
            try{
                const snapshot=await native.readOfficialUpdateProgress(id);
                if(!disposed&&snapshot){
                    const changed=revision===undefined||snapshot.revision!==revision;
                    revision=snapshot.revision;
                    if(changed){
                        delay=120;
                        setEntry(previous=>previous?.id===id&&previous.snapshot.revision!==undefined&&previous.snapshot.revision===snapshot.revision?previous:{id,snapshot});
                    }else delay=Math.min(600,delay*2);
                }else if(!disposed)delay=Math.min(600,delay*2);
            }catch{/* Final native result remains authoritative. */}
            finally{if(!disposed&&active)timer=setTimeout(read,delay);}
        };
        void read();
        return()=>{disposed=true;if(timer!==undefined)clearTimeout(timer);};
    },[id,active]);
    return entry&&entry.id===id?entry.snapshot:null;
}
