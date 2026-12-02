export type PreflightStatus = "pass" | "warning" | "fail" | "na" | "not-run";
export interface PreflightCheck {
    id: string;
    label: string;
    status: PreflightStatus;
    detail: string;
}
export interface OfficialPreflight {
    checks: readonly PreflightCheck[];
    branch?: string | null;
    targetCommit?: string;
}
export function preflightCheck(checks: PreflightCheck[], id: string, label: string, status: PreflightStatus, detail: string): void {
    const check = { id, label, status, detail };
    const index = checks.findIndex(entry => entry.id === id);
    if (index < 0) checks.push(check);
    else checks[index] = check;
}

/** Bind the user's choice to the exact inspected source and target. This is
 * not a trust token; native engines independently verify every release again. */
export interface OfficialPreflightExpectation {
    head: string;
    branch: string | null;
    targetCommit: string;
}
export function matchesOfficialExpectation(value: OfficialPreflightExpectation | undefined, head: string, branch: string | null, targetCommit: string): boolean {
    return value === undefined || (value !== null && typeof value === "object" &&
        value.head === head && value.branch === branch && value.targetCommit === targetCommit);
}

export const preflightGroups: readonly {id:string;label:string;checks:readonly (readonly [string,string])[]}[] = [
    {id:"environment",label:"Environment Check",checks:[["platform","Desktop platform"],["git","Git toolchain"],["node","Build Node.js"],["environment","Vencord build source"],["writable","Source write access"]]},
    {id:"repository",label:"Repository Check",checks:[["checkout","Managed checkout / official origin"],["git-context","Git execution context"],["branch","Current branch"],["head","HEAD SHA"],["history","Official history / checkout strategy"],["version","Source version"],["loaded","Loaded/source version"]]},
    {id:"release",label:"Release Verification",checks:[["upgrade","Release eligibility"],["signature","Release authentication"],["metadata","Release metadata"],["target","Verified target SHA"],["tag","Local release tag"]]},
    {id:"safety",label:"Working Tree & Safety",checks:[["transaction","Managed update transaction"],["index","Git operation / index"],["work","Local work"],["ignored","Ignored-file collisions"],["revalidate","Checkout revalidation"]]},
    {id:"recovery",label:"Recovery Readiness",checks:[["runtime","Existing Vencord runtime"],["storage","Recovery storage"]]}
] as const;
export type ProgressPhase = "prepare" | "snapshot" | "checkout" | "build" | "postflight" | "rollback-source" | "rollback-runtime" | "finalize";
export interface UpdateProgressSnapshot {
    /** Monotonic revision within one native operation. Absent in local fixtures. */
    revision?: number;
    checks: readonly PreflightCheck[];
    active: readonly string[];
    phase?: ProgressPhase;
    completed: readonly ProgressPhase[];
    rollback: boolean;
    failed?: readonly ProgressPhase[];
}
export interface UpdateProgressReporter {
    check(check: PreflightCheck): void;
    start(id: string): void;
    phase(phase: ProgressPhase): void;
    complete(phase: ProgressPhase): void;
    fail(phase: ProgressPhase): void;
}
export const installationPhases = [
    ["prepare","Revalidate official release & checkout"],["snapshot","Snapshot Vencord runtime"],
    ["checkout","Install verified release"],["build","Rebuild Vencord"],
    ["postflight","Verify source and runtime"],["finalize","Finalize transaction"]
] as const;
export const rollbackPhases = [["rollback-source","Restore original checkout"],["rollback-runtime","Restore runtime snapshot"]] as const;

/** Installation activity is derived from native milestones, not the preflight
 * spinner's visual state. Build is a single native operation: do not invent
 * separate compile/bundle milestones before the host reports them. */
export const installationActivity: Readonly<Record<ProgressPhase, {headline: string; tag: string}>> = {
    prepare: { headline: "Revalidating release…", tag: "VERIFYING" },
    snapshot: { headline: "Creating snapshot…", tag: "BACKING UP" },
    checkout: { headline: "Installing release…", tag: "INSTALLING" },
    build: { headline: "Building Vencord…", tag: "BUILDING" },
    postflight: { headline: "Verifying installation…", tag: "VERIFYING" },
    finalize: { headline: "Finalizing update…", tag: "FINALIZING" },
    "rollback-source": { headline: "Restoring checkout…", tag: "RESTORING" },
    "rollback-runtime": { headline: "Restoring runtime…", tag: "RESTORING" }
};
/** Missing checks are never inferred to be passed. At terminal completion they
 * receive a distinct not-run status; N/A is only an explicit policy result. */
export function groupedPreflight(checks: readonly PreflightCheck[], finished: boolean) {
    const map=new Map(checks.map(check=>[check.id,check]));
    const known=new Set<string>(preflightGroups.flatMap(group=>group.checks.map(item=>item[0])));
    return preflightGroups.map(group=>{
        const rows: Array<PreflightCheck & {pending?:boolean}> = group.checks.map(([id,label])=>map.get(id)??{id,label,status:"not-run",detail:finished?"Not performed in this inspection":"Waiting for verification",pending:!finished});
        if(group.id==="release")rows.push(...checks.filter(check=>!known.has(check.id)));
        return {id:group.id,label:group.label,checks:rows};
    });
}
export function preflightPercent(groups: ReturnType<typeof groupedPreflight>): number {
    const rows=groups.flatMap(group=>group.checks);
    return rows.length?Math.floor(100*rows.filter(row=>!row.pending).length/rows.length):0;
}
