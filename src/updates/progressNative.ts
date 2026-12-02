import type { PreflightCheck, ProgressPhase, UpdateProgressReporter, UpdateProgressSnapshot } from "./preflight";
import { createSerialTaskQueue } from "./serialTaskQueue";

// Read-only IPC mailbox; one bounded entry per requested operation. Scope to
// the calling renderer and never use a progress ID as authorization.
const live=new Map<string,UpdateProgressSnapshot>();
const finished=new Map<string,{state:UpdateProgressSnapshot;expires:number}>();
function prune(){for(const [k,v] of finished)if(v.expires<=Date.now())finished.delete(k);while(finished.size>32)finished.delete(finished.keys().next().value!);}
const enqueue=createSerialTaskQueue();
// A renderer may repeatedly open/close a panel while a network probe is
// running. Never accumulate an unbounded queue of obsolete inspections.
const MAX_PENDING_INSPECTIONS = 4;
let pendingInspections = 0;
export async function queueOfficialInspection<T>(work:()=>Promise<T>,onBusy:()=>T):Promise<T>{
    if(pendingInspections>=MAX_PENDING_INSPECTIONS)return onBusy();
    pendingInspections++;
    try{return await enqueue(work);}
    finally{pendingInspections--;}
}
function key(owner:number,id:unknown):string|undefined {
    return typeof id==="string"&&/^[a-zA-Z0-9-]{1,80}$/.test(id)?owner+":"+id:undefined;
}
export function readManagedProgress(owner:number,id:unknown):UpdateProgressSnapshot|null {
    prune();const k=key(owner,id);return k?live.get(k)??finished.get(k)?.state??null:null;
}
export async function withManagedProgress<T>(owner:number,id:unknown,work:(reporter?:UpdateProgressReporter)=>Promise<T>):Promise<T>{
    const k=key(owner,id);
    prune();
    if(!k||live.has(k)||live.size>=16)return work();
    finished.delete(k);
    let state:UpdateProgressSnapshot={revision:0,checks:[],active:[],completed:[],rollback:false};
    live.set(k,state);
    let closed=false;
    const publish=(next:UpdateProgressSnapshot)=>{if(closed)return;state={...next,revision:(state.revision??0)+1};live.set(k,state);};
    const reporter:UpdateProgressReporter={
        start(id){if(!state.active.includes(id))publish({...state,active:[...state.active,id]});},
        check(check:PreflightCheck){publish({...state,checks:[...state.checks.filter(c=>c.id!==check.id),check],active:state.active.filter(id=>id!==check.id)});},
        phase(phase:ProgressPhase){publish({...state,phase,rollback:state.rollback||phase.startsWith("rollback-")});},
        complete(phase:ProgressPhase){if(!state.completed.includes(phase))publish({...state,completed:[...state.completed,phase]});},
        fail(phase:ProgressPhase){if(!state.failed?.includes(phase))publish({...state,failed:[...(state.failed??[]),phase]});}
    };
    try{
        const result=await work(reporter);
        if(result&&typeof result==="object"&&"ok" in result&&"status" in result){
            if(result.ok&&"restartRequired" in result&&result.restartRequired===true)reporter.complete("finalize");
            if(!result.ok&&result.status!=="decision-required"&&result.status!=="kept"&&state.phase&&!state.completed.includes(state.phase))reporter.fail(state.phase);
        }
        return result;
    }catch(error){if(state.phase)reporter.fail(state.phase);throw error;}
    finally{closed=true;live.delete(k);finished.set(k,{state,expires:Date.now()+30000});prune();}
}
