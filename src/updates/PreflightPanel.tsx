import { useEffect, useState } from "@webpack/common";
import { useEffectiveReducedMotion } from "../graphics/runtime";
import { groupedPreflight, installationActivity, installationPhases, preflightPercent, rollbackPhases, type PreflightCheck, type ProgressPhase, type UpdateProgressSnapshot } from "./preflight";
import type { ManagedReleaseUpdateResult } from "./managed";

type Tone=PreflightCheck["status"]|"checking"|"pending";
function StatusIcon({status}:{status:Tone}){
    return <svg className={"quest-ui-update-flight-icon"+(status==="checking"?" quest-ui-update-check-spinner":"")} data-status={status} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9.5" opacity={status==="checking"?.25:1} strokeDasharray={status==="pending"?"2 3":undefined}/>
        {status==="pass"?<path d="m7.5 12 3 3.1 6-6.3"/>:status==="fail"?<path d="m8.5 8.5 7 7m0-7-7 7"/>:
            status==="warning"?<path d="M12 7.5v5.3m0 3.5h.01"/>:status==="na"||status==="not-run"?<path d="M8 12h8"/>:
            status==="checking"?<path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5"/>:null}
    </svg>;
}
function Meter({percent,tone="checking"}:{percent:number;tone?:Tone}){
    return <div className="quest-ui-update-flight-meter" data-status={tone}>
        <div className="quest-ui-update-flight-scale"><span>0%</span><strong>{percent}%</strong></div>
        <div className="quest-ui-update-flight-track" role="progressbar" aria-label="Update progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <div className="quest-ui-update-flight-fill" style={{width:percent+"%"}}/>
        </div>
    </div>;
}
const statusLabel:Record<Tone,string>={pass:"PASS",warning:"WARN",fail:"FAIL",na:"N/A","not-run":"NOT RUN",checking:"CHECKING",pending:"PENDING"};
type Group=ReturnType<typeof groupedPreflight>[number];
function RollingLabel({label}:{label:string}){
    const reduced=useEffectiveReducedMotion();
    const [display,setDisplay]=useState({current:label,previous:""});
    useEffect(()=>{
        setDisplay(old=>old.current===label?old:{current:label,previous:reduced?"":old.current});
    },[label,reduced]);
    return <span className="quest-ui-update-flight-roll" title={label}>
        {display.previous&&<span key={"out:"+display.previous} className="quest-ui-update-flight-out" aria-hidden="true">{display.previous}</span>}
        <span key={"in:"+display.current} className="quest-ui-update-flight-in">{display.current}</span>
    </span>;
}
function Category({group,active,finished}:{group:Group;active:readonly string[];finished:boolean}){
    const [open,setOpen]=useState(false);
    const passed=group.checks.filter(c=>c.status==="pass").length;
    const current=group.checks.find(c=>c.pending&&active.includes(c.id));
    const pending=group.checks.some(c=>c.pending);
    const failure=group.checks.some(c=>c.status==="fail"),warning=group.checks.some(c=>c.status==="warning");
    const unrun=group.checks.some(c=>c.status==="not-run"&&!c.pending);
    const tone:Tone=!finished&&pending?current?"checking":"pending":failure?"fail":warning?"warning":unrun?"not-run":passed?"pass":"na";
    // Rotate only real reported checks. The last pending check does not become
    // green merely because a presentation timer has elapsed.
    const reported=group.checks.filter(c=>!c.pending);
    const last=reported[reported.length-1];
    const label=finished||!pending?failure?"Check failed":warning?"Needs attention":unrun?"Not fully checked":passed===group.checks.length?"All passed":passed+"/"+group.checks.length+" passed":
        current?.label??last?.label??"Waiting…";
    return <section className="quest-ui-update-flight-category" data-status={tone}>
        <button type="button" className="quest-ui-update-flight-category-head" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>
            <span className="quest-ui-update-flight-category-name">{group.label}<small>{passed}/{group.checks.length} passed</small></span>
            <RollingLabel label={label}/>
            <StatusIcon status={tone}/>
            <svg className="quest-ui-update-flight-chevron" viewBox="0 0 16 16" aria-hidden="true"><path d={open?"m4 10 4-4 4 4":"m4 6 4 4 4-4"}/></svg>
        </button>
        {open&&<div className="quest-ui-update-flight-details">{group.checks.map(check=>{
            const status:Tone=check.pending?active.includes(check.id)?"checking":"pending":check.status;
            return <div className="quest-ui-update-flight-row" key={check.id}>
                <StatusIcon status={status}/>
                <span className="quest-ui-update-flight-row-copy"><strong>{check.label}</strong><span title={check.detail}>{check.detail}</span></span>
                <span className="quest-ui-update-flight-tag" data-status={status}>{statusLabel[status]}</span>
            </div>;
        })}</div>}
    </section>;
}
export function PreflightPanel({inspection,live,pending,onRecheck,disabled}:{inspection:ManagedReleaseUpdateResult|null;live:UpdateProgressSnapshot|null;pending:boolean;onRecheck():void;disabled:boolean}){
    const finished=!pending&&inspection!==null;
    const checks=finished?inspection?.preflight?.checks??[]:live?.checks??[];
    const groups=groupedPreflight(checks,finished);
    const tone:Tone=finished?inspection?.ok?checks.some(c=>c.status==="warning")?"warning":"pass":"fail":"checking";
    return <div className="quest-ui-update-preflight" data-status={tone}>
        <div className="quest-ui-update-flight-heading"><strong>Preflight Check</strong><button type="button" className="quest-ui-update-check-button" disabled={disabled||pending} onClick={onRecheck}>{pending?"Checking…":"Recheck"}</button></div>
        <Meter percent={preflightPercent(groups)} tone={tone}/>
        <div className="quest-ui-update-flight-scroll" tabIndex={0} aria-label="Preflight categories">
            {groups.map(group=><Category key={group.id} group={group} active={live?.active??[]} finished={finished}/>)}
        </div>
    </div>;
}
function PhaseList({phases,snapshot,result,rollback=false}:{phases:readonly (readonly [ProgressPhase,string])[];snapshot:UpdateProgressSnapshot|null;result:ManagedReleaseUpdateResult|null;rollback?:boolean}){
    const success=rollback?result?.status==="build-failed":result?.ok&&result.restartRequired;
    const done=success?phases.length:phases.filter(([phase])=>snapshot?.completed.includes(phase)).length;
    const failed=!!result&&!success&&result.status!=="decision-required"&&result.status!=="kept";
    const tone:Tone=success?"pass":failed?"fail":"checking";
    return <>
        <Meter percent={Math.floor(done/phases.length*100)} tone={tone}/>
        <div className="quest-ui-update-flight-scroll" tabIndex={0} aria-label={rollback?"Rollback stages":"Installation stages"}>
            {phases.map(([phase,label])=>{
                const completed=!!success||snapshot?.completed.includes(phase);
                const status:Tone=completed?"pass":snapshot?.failed?.includes(phase)?"fail":snapshot?.phase===phase?(failed?"fail":"checking"):result||snapshot?.rollback&&!rollback?"not-run":"pending";
                return <div className="quest-ui-update-flight-row quest-ui-update-flight-stage" key={phase}><StatusIcon status={status}/><span className="quest-ui-update-flight-row-copy"><strong>{label}</strong></span><span className="quest-ui-update-flight-tag" data-status={status}>{status==="checking"?installationActivity[phase].tag:statusLabel[status]}</span></div>;
            })}
        </div>
    </>;
}
export function InstallationPanel({live,result}:{live:UpdateProgressSnapshot|null;result:ManagedReleaseUpdateResult|null}){
    const rollback=live?.rollback||result?.status==="build-failed"||result?.status==="rollback-failed";
    const activity=result?.restartRequired?"Restart required":result?.status==="decision-required"?"Decision required":
        result?.status==="rollback-failed"?"Recovery failed":result?.status==="build-failed"?"Rolled back":
        result?.ok?"Complete":result?"Stopped":live?.phase?installationActivity[live.phase].headline:"Preparing update…";
    return <div className="quest-ui-update-preflight">
        <div className="quest-ui-update-flight-heading"><strong>Installing update</strong><span role="status">{activity}</span></div>
        <PhaseList phases={installationPhases} snapshot={live} result={result}/>
        {rollback&&<><div className="quest-ui-update-flight-heading"><strong>Rollback</strong></div><PhaseList phases={rollbackPhases} snapshot={live} result={result} rollback/></>}
    </div>;
}
