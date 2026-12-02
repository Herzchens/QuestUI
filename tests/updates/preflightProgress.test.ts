import assert from "node:assert/strict";
import { groupedPreflight, preflightPercent, installationPhases, installationActivity, rollbackPhases, preflightCheck, type PreflightCheck } from "../../src/updates/preflight";
import { queueOfficialInspection, readManagedProgress, withManagedProgress } from "../../src/updates/progressNative";
import { assertSafeGitExecutionEnvironment } from "../../src/updates/checkoutSafety";
import { settleInspectionProbes } from "../../src/updates/serialTaskQueue";
import { tryAcquireVencordUpdate } from "../../src/updates/transactionLock";
import { parseUpdatePreview, previewInspection } from "../../src/updates/preview";

async function main(){
    // A rejected probe must not free the shared transaction while another
    // probe is still reading the source/runtime.
    const releaseLock = await tryAcquireVencordUpdate(process.cwd());
    assert.ok(releaseLock);
    let finishSibling!: (value: number) => void;
    const sibling = new Promise<number>(resolve => { finishSibling = resolve; });
    let settled = false;
    const inspection = settleInspectionProbes([Promise.reject(new Error("probe failed")), sibling] as const)
        .finally(() => { settled = true; releaseLock(); });
    const rejection = assert.rejects(inspection, /probe failed/);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(settled, false);
    assert.equal(await tryAcquireVencordUpdate(process.cwd()), null);
    finishSibling(7);
    await rejection;
    assert.equal(settled, true);
    const nextRelease = await tryAcquireVencordUpdate(process.cwd());
    assert.ok(nextRelease);
    nextRelease();
    assert.deepEqual(await settleInspectionProbes([Promise.resolve(true), Promise.resolve(7)] as const), [true, 7]);
    let releaseQueue!: () => void;
    const barrier = new Promise<void>(resolve => { releaseQueue=resolve; });
    let invoked = 0;
    const jobs = Array.from({length:4},()=>queueOfficialInspection(async()=>{invoked++;await barrier;return "done";},()=>"busy"));
    assert.equal(await queueOfficialInspection(async()=>{invoked++;return "unexpected";},()=>"busy"),"busy");
    releaseQueue();
    assert.deepEqual(await Promise.all(jobs),["done","done","done","done"]);
    assert.equal(invoked,4);
    await assert.rejects(queueOfficialInspection(async()=>{throw Error("queue failure");},()=>"busy"),/queue failure/);
    assert.equal(await queueOfficialInspection(async()=>"recovered",()=>"busy"),"recovered");
    const report: PreflightCheck[] = [];
    preflightCheck(report,"git","Git","pass","Available");
    preflightCheck(report,"git","Git","fail","Changed");
    assert.equal(report.length,1);
    assert.equal(report[0].status,"fail");

    for(const [phase] of [...installationPhases,...rollbackPhases]){
        assert.ok(installationActivity[phase].headline.length);
        assert.notEqual(installationActivity[phase].tag,"CHECKING");
    }
    assert.equal(installationActivity.build.tag,"BUILDING");
    assert.equal(installationActivity.build.headline,"Building Vencord…");
    assert.equal(installationActivity["rollback-runtime"].tag,"RESTORING");

    assert.doesNotThrow(()=>assertSafeGitExecutionEnvironment({GIT_CONFIG_COUNT:"0"}));
    for(const name of ["GIT_DIR","GIT_INDEX_FILE","GIT_WORK_TREE","GIT_CONFIG_PARAMETERS","GIT_OBJECT_DIRECTORY"])assert.throws(()=>assertSafeGitExecutionEnvironment({[name]:"override"}),new RegExp(name));

    const partial=groupedPreflight([{id:"git",label:"Git",status:"pass",detail:"Available"}],false);
    assert.equal(partial.length,5);
    assert.ok(preflightPercent(partial)>0&&preflightPercent(partial)<100);
    assert.equal(partial.flatMap(g=>g.checks).filter(c=>c.status==="pass").length,1);
    const finished=groupedPreflight([{id:"git",label:"Git",status:"pass",detail:"Available"}],true);
    assert.equal(preflightPercent(finished),100);
    assert.ok(finished.some(g=>g.checks.some(c=>c.status==="not-run")));
    const orion=groupedPreflight(previewInspection(parseUpdatePreview("pass:orion")!).preflight!.checks,true);
    const release=orion.find(g=>g.id==="release")!;
    assert.equal(release.checks.find(c=>c.id==="signature")?.status,"na");
    assert.equal(preflightPercent(orion),100);
    assert.ok(release.checks.filter(c=>c.status==="pass").length<release.checks.length);
    await withManagedProgress(1,"test-progress",async reporter=>{
        assert.ok(reporter);
        assert.equal(readManagedProgress(1,"test-progress")?.revision,0);
        reporter.start("git");assert.deepEqual(readManagedProgress(1,"test-progress")?.active,["git"]);
        assert.equal(readManagedProgress(1,"test-progress")?.revision,1);
        reporter.start("git");
        assert.equal(readManagedProgress(1,"test-progress")?.revision,1);
        assert.equal(readManagedProgress(2,"test-progress"),null);
        reporter.check({id:"git",label:"Git",status:"pass",detail:"Available"});
        assert.equal(readManagedProgress(1,"test-progress")?.active.length,0);
        reporter.phase("build");reporter.fail("build");reporter.phase("rollback-source");reporter.complete("rollback-source");reporter.phase("rollback-runtime");
        return {ok:false,status:"rollback-failed"};
    });
    const result=readManagedProgress(1,"test-progress");
    assert.deepEqual(result?.failed,["build","rollback-runtime"]);
    assert.equal(result?.rollback,true);
    assert.deepEqual(result?.completed,["rollback-source"]);
    assert.equal(readManagedProgress(2,"test-progress"),null);
    assert.equal(readManagedProgress(1,"invalid id"),null);
    await withManagedProgress(1,"success",async reporter=>{
        for(const [phase] of installationPhases.slice(0,-1))reporter!.complete(phase);
        reporter!.phase("finalize");
        return {ok:true,status:"updated",restartRequired:true};
    });
    assert.equal(readManagedProgress(1,"success")?.completed.length,installationPhases.length);
    console.log("Preflight grouping, N/A accounting, IPC ownership and installation/rollback progress PASS");
}
void main().catch(error=>{console.error(error);process.exitCode=1;});
