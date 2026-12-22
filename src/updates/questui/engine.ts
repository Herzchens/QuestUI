import { execFile as execFileCallback } from "child_process";
import { cp, mkdtemp, rm, stat, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { promisify } from "util";

import { verifySignedTag } from "./trust";
import { compareSemver, parseSemver } from "../logic";
import { tryAcquireVencordUpdate } from "../transactionLock";
import { assertSafeGitExecutionEnvironment, assertIdleManagedCheckout, assertManagedCheckoutRoot, assertRegularRuntimeTree, assertNoIgnoredTargetCollision } from "../checkoutSafety";
import { matchesOfficialExpectation, preflightCheck, type OfficialPreflight, type OfficialPreflightExpectation, type PreflightCheck, type UpdateProgressReporter } from "../preflight";
import { inspectBuildHost, inspectRecoveryReadiness } from "../preflightProbes";
import { settleInspectionProbes } from "../serialTaskQueue";

export type QuestUIUpdateStatus =
    | "updated"
    | "busy"
    | "unsupported-install"
    | "wrong-origin"
    | "dirty"
    | "custom-checkout"
    | "diverged"
    | "stale-checkout"
    | "invalid-version"
    | "invalid-signature"
    | "tag-mismatch"
    | "build-failed"
    | "rollback-failed"
    | "failed";

export interface QuestUIUpdateResult {
    ok: boolean;
    status: QuestUIUpdateStatus;
    message: string;
    fromVersion?: string;
    toVersion?: string;
    fromCommit?: string;
    toCommit?: string;
    restartRequired?: boolean;
    phase?: string;
    diagnostic?: string;
    method?: string;
    trace?: readonly string[];
    sourceIdentity?: "official-main-history";
    officialMainCommit?: string;
    preflight?: OfficialPreflight;
}

export interface QuestUIUpdateEngineConfig {
    questUIDir: string;
    vencordSrcDir: string;
    officialRepo: string;
    signerPrincipal: string;
    signerPublicKey: string;
    buildVencord(): Promise<void>;
    buildCommand?: string;
    now?: () => number;
    randomSuffix?: () => string;
}

interface VerifiedTag {
    tag: string;
    ref: string;
    object: string;
    commit: string;
}

interface FetchedMain {
    ref: string;
    commit: string;
}

interface VencordDistSnapshot {
    root: string;
    dist: string;
}

const execFile = promisify(execFileCallback);
const MAX_BUFFER = 16 * 1024 * 1024;
const VENCORD_RUNTIME_FILES = ["patcher.js", "preload.js", "renderer.js", "renderer.css"] as const;
const VERSION_SOURCE_PATHS = ["src/plugin/version.ts", "version.ts"] as const;

export function normalizeUpdaterRepoUrl(value: string): string {
    return value.trim()
        .replace(/\\/g, "/")
        .replace(/^git@github\.com:/i, "https://github.com/")
        .replace(/^ssh:\/\/git@github\.com\//i, "https://github.com/")
        .replace(/\.git$/i, "")
        .replace(/\/$/, "")
        .toLowerCase();
}

export function normalizeUpdaterReleaseTag(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const tag = value.trim();
    if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(tag)) return null;
    return parseSemver(tag) ? tag : null;
}

async function exists(path: string): Promise<boolean> {
    try {
        await stat(path);
        return true;
    } catch {
        return false;
    }
}

function diagnosticText(error: unknown): string {
    if (!(error instanceof Error)) return String(error).slice(0, 8000);

    const processError = error as Error & { stdout?: unknown; stderr?: unknown; };
    const sections = [
        ["message", error.message],
        ["stderr", String(processError.stderr ?? "").trim()],
        ["stdout", String(processError.stdout ?? "").trim()]
    ] as const;

    return sections
        .filter(([, value]) => Boolean(value))
        .map(([label, value]) => label + ":\n" + value)
        .filter((value, index, values) => values.indexOf(value) === index)
        .join("\n\n")
        .replace(/\r\n?/g, "\n")
        .trim()
        .slice(0, 8000);
}

function shortCommit(value: string): string {
    return value.length > 12 ? value.slice(0, 12) : value;
}

async function run(
    command: string,
    args: string[],
    cwd: string
): Promise<{ stdout: string; stderr: string; }> {
    if(command==="git")assertSafeGitExecutionEnvironment();
    const result = await execFile(command, args, {
        cwd,
        env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1" },
        windowsHide: true,
        maxBuffer: MAX_BUFFER,
        encoding: "utf8"
    });
    return {
        stdout: String(result.stdout ?? ""),
        stderr: String(result.stderr ?? "")
    };
}

export function createQuestUIUpdateEngine(config: QuestUIUpdateEngineConfig) {
    const officialRepo = normalizeUpdaterRepoUrl(config.officialRepo);
    let updateInFlight = false;

    async function git(...args: string[]): Promise<{ stdout: string; stderr: string; }> {
        return run("git", args, config.questUIDir);
    }

    async function gitText(...args: string[]): Promise<string> {
        return (await git(...args)).stdout.trim();
    }

    async function verifyVencordRuntimeDist(distPath: string): Promise<void> {
        await assertRegularRuntimeTree(distPath);
        for (const name of VENCORD_RUNTIME_FILES) {
            const path = join(distPath, name);
            const info = await stat(path);
            if (!info.isFile() || info.size <= 0) {
                throw new Error("Vencord runtime file " + name + " is missing or empty.");
            }
        }
    }

    async function snapshotVencordDist(): Promise<VencordDistSnapshot> {
        const currentDist = join(config.vencordSrcDir, "dist");
        await verifyVencordRuntimeDist(currentDist);

        const root = await mkdtemp(join(tmpdir(), "questui-dist-rollback-"));
        const snapshotDist = join(root, "dist");
        try {
            await cp(currentDist, snapshotDist, { recursive: true, force: true });
            await verifyVencordRuntimeDist(snapshotDist);
            return { root, dist: snapshotDist };
        } catch (error) {
            await rm(root, { recursive: true, force: true }).catch(() => undefined);
            throw error;
        }
    }

    async function restoreVencordDist(snapshot: VencordDistSnapshot): Promise<void> {
        const currentDist = join(config.vencordSrcDir, "dist");
        await rm(currentDist, { recursive: true, force: true });
        await cp(snapshot.dist, currentDist, { recursive: true, force: true });
        await verifyVencordRuntimeDist(currentDist);
    }

    async function cleanupVencordDistSnapshot(snapshot: VencordDistSnapshot | null): Promise<void> {
        if (!snapshot) return;
        await rm(snapshot.root, { recursive: true, force: true }).catch(() => undefined);
    }

    async function deleteRef(ref: string): Promise<void> {
        try {
            await git("update-ref", "-d", ref);
        } catch {
            // Best effort cleanup only. A failed cleanup must not mask the updater result.
        }
    }

    async function cleanupFetchedTag(tag: VerifiedTag | null): Promise<void> {
        if (tag) await deleteRef(tag.ref);
    }

    async function currentBranch(): Promise<string | null> {
        try {
            const branch = await gitText("symbolic-ref", "--quiet", "--short", "HEAD");
            return branch || null;
        } catch {
            return null;
        }
    }

    async function withAllowedSigners<T>(work: (allowedSignersPath: string) => Promise<T>): Promise<T> {
        const dir = await mkdtemp(join(tmpdir(), "questui-signers-"));
        const file = join(dir, "allowed_signers");
        try {
            await writeFile(file, `${config.signerPrincipal} ${config.signerPublicKey}\n`, "utf8");
            return await work(file);
        } finally {
            await rm(dir, { recursive: true, force: true }).catch(() => undefined);
        }
    }

    async function fetchVerifiedTag(tag: string, purpose: string, allowedSignersPath: string): Promise<VerifiedTag> {
        const now = config.now?.() ?? Date.now();
        const suffix = config.randomSuffix?.() ?? Math.random().toString(16).slice(2);
        const ref = `refs/questui-update/${purpose}-${now}-${suffix}`;
        try {
            await git("fetch", "--force", "--no-tags", "--refmap=", "--no-write-fetch-head", "origin", `refs/tags/${tag}:${ref}`);
            return await verifySignedTag(gitText, tag, ref, allowedSignersPath);
        } catch (error) {
            await deleteRef(ref);
            throw error;
        }
    }

    async function fetchOfficialMain(purpose: string): Promise<FetchedMain> {
        const now = config.now?.() ?? Date.now();
        const suffix = config.randomSuffix?.() ?? Math.random().toString(16).slice(2);
        const ref = `refs/questui-update/${purpose}-${now}-${suffix}`;
        try {
            await git("fetch", "--force", "--no-tags", "--refmap=", "--no-write-fetch-head", "origin", `refs/heads/main:${ref}`);
            const commit = await gitText("rev-parse", `${ref}^{commit}`);
            return { ref, commit };
        } catch (error) {
            await deleteRef(ref);
            throw error;
        }
    }

    async function isAncestor(ancestor: string, descendant: string): Promise<boolean> {
        try {
            await git("merge-base", "--is-ancestor", ancestor, descendant);
            return true;
        } catch {
            return false;
        }
    }

    async function versionSourceAtCommit(commit: string, path: string): Promise<string | null> {
        try {
            return (await git("show", `${commit}:${path}`)).stdout;
        } catch {
            return null;
        }
    }

    function versionFromSource(source: string): string | null {
        const match = source.match(/QUESTUI_VERSION\s*=\s*["']([^"']+)["']/);
        return normalizeUpdaterReleaseTag(match?.[1]) ?? null;
    }

    async function versionAtCommit(commit: string): Promise<string | null> {
        const [canonicalSource, legacySource] = await Promise.all(
            VERSION_SOURCE_PATHS.map(path => versionSourceAtCommit(commit, path))
        );
        const canonicalVersion = canonicalSource == null ? null : versionFromSource(canonicalSource);
        const legacyVersion = legacySource == null ? null : versionFromSource(legacySource);

        if (canonicalSource != null && !canonicalVersion) {
            throw new Error("QuestUI canonical version metadata is invalid.");
        }
        if (legacySource != null && !legacyVersion) {
            throw new Error("QuestUI legacy version metadata is invalid.");
        }
        if (canonicalVersion && legacyVersion && canonicalVersion !== legacyVersion) {
            throw new Error("QuestUI canonical and legacy version metadata disagree.");
        }

        return canonicalVersion ?? legacyVersion;
    }

    async function installVerifiedLocalTag(tag: VerifiedTag): Promise<void> {
        const localRef = `refs/tags/${tag.tag}`;
        let existing: string | null = null;
        try {
            existing = await gitText("rev-parse", "--verify", localRef);
        } catch {
            // Missing local tag is expected on a minimal managed checkout.
        }

        if (existing && existing !== tag.object) {
            throw new Error(`Local ${tag.tag} points to a different tag object.`);
        }
        if (!existing) await git("update-ref", localRef, tag.object);
    }

    async function restoreCheckout(head: string, branch: string | null): Promise<void> {
        if (branch && await gitText("rev-parse","--verify","refs/heads/"+branch) !== head) {
            throw Error("Original branch moved during the update. Automatic checkout restore refused.");
        }
        await git("switch", "--no-overwrite-ignore", "--detach", head);
        if (branch) await git("switch", "--no-overwrite-ignore", branch);
        if (await gitText("rev-parse","HEAD") !== head || await currentBranch() !== branch
            || await gitText("status","--porcelain","--untracked-files=all")) {
            throw Error("Restored checkout does not match the original clean source. Automatic runtime restore refused.");
        }
    }

    async function localPreflight(): Promise<QuestUIUpdateResult | null> {
        const hasVersionSource = await exists(join(config.questUIDir, "src", "plugin", "version.ts"))
            || await exists(join(config.questUIDir, "version.ts"));
        if (!await exists(join(config.vencordSrcDir, "package.json"))
            || !await exists(join(config.vencordSrcDir, "scripts", "build", "build.mjs"))
            || !hasVersionSource) {
            return {
                ok: false,
                status: "unsupported-install",
                message: "QuestUI could not locate a managed source checkout inside this Vencord build."
            };
        }

        try {
            await assertManagedCheckoutRoot(config.questUIDir, gitText);
            if (await gitText("rev-parse", "--is-inside-work-tree") !== "true") {
                return {
                    ok: false,
                    status: "unsupported-install",
                    message: "QuestUI is not installed as a Git worktree that the managed updater can verify."
                };
            }
        } catch {
            return {
                ok: false,
                status: "unsupported-install",
                message: "QuestUI is not installed as a Git worktree that the managed updater can verify."
            };
        }

        let origin: string;
        try {
            origin = await gitText("remote", "get-url", "origin");
        } catch {
            return {
                ok: false,
                status: "wrong-origin",
                message: "QuestUI checkout has no readable origin remote."
            };
        }

        if (normalizeUpdaterRepoUrl(origin) !== officialRepo) {
            return {
                ok: false,
                status: "wrong-origin",
                message: "Automatic updates are disabled because this QuestUI checkout does not use the official Herzchens/QuestUI origin."
            };
        }

        try { await assertIdleManagedCheckout(gitText); }
        catch (error) { return { ok: false, status: "dirty", message: diagnosticText(error) }; }
        const dirty = await gitText("status", "--porcelain", "--untracked-files=all");
        if (dirty) {
            return {
                ok: false,
                status: "dirty",
                message: "QuestUI has local file changes. Automatic update will not overwrite them."
            };
        }

        return null;
    }

    async function inspectCheckout(targetInput?: string, installedInput?: string, reporter?: UpdateProgressReporter): Promise<QuestUIUpdateResult> {
        const checks: PreflightCheck[] = [];
        let officialMain: FetchedMain | null = null, tag: VerifiedTag | null = null;
        let release: (() => void) | null = null;
        let branch: string | null | undefined, targetCommit: string | undefined;
        const result = (value: QuestUIUpdateResult): QuestUIUpdateResult => ({...value, preflight: {checks, branch, targetCommit}});
        const add = (id: string, label: string, status: PreflightCheck["status"], detail: string) => {
            preflightCheck(checks,id,label,status,detail);
            reporter?.check(checks.find(check => check.id === id)!);
        };
        let stage = "environment";

        async function reportBlockedCheckout(blocked: QuestUIUpdateResult): Promise<QuestUIUpdateResult> {
            add("checkout","Managed checkout","fail",blocked.message);
            if(blocked.status==="dirty"){
                branch=await currentBranch();
                add("branch","Current branch",branch==="main"?"pass":"warning",branch??"Detached HEAD");
                const head=await gitText("rev-parse","HEAD");
                add("head","HEAD SHA","pass",head);
                const rows=(await git("status","--porcelain","--untracked-files=all","-z")).stdout.split("\0").filter(Boolean);
                add("work","Local work",rows.length?"fail":"warning",rows.length?"Local changes detected":"Index or active operation needs attention");
                return result({...blocked,fromCommit:head});
            }
            return result(blocked);
        }

        function reportLoadedVersion(version: string) {
            if (installedInput && installedInput!==version) add("loaded","Loaded version","warning","Source reports "+version+"; native source identity wins");
            else if(installedInput) add("loaded","Loaded version","pass",version);
        }

        async function inspectTargetRelease(targetInput: string, version: string, head: string, officialMain: FetchedMain, recoveryReady: boolean): Promise<QuestUIUpdateResult | undefined> {
            const target=normalizeUpdaterReleaseTag(targetInput);
            stage="release eligibility";
            if(!target||(compareSemver(target,version)??0)<=0)throw Error("Invalid or non-upgrade release target.");
            add("upgrade","Release eligibility","pass",target);
            stage="SSH signature";reporter?.start("signature");
            tag=await withAllowedSigners(path=>fetchVerifiedTag(target,"inspect-target",path));
            targetCommit=tag.commit;
            add("signature","Release SSH signature","pass","Pinned signer verified");
            stage="release metadata";reporter?.start("metadata");
            if(await versionAtCommit(tag.commit)!==target)throw Error("Signed release metadata does not match target.");
            add("metadata","Release metadata","pass",target);
            stage="target history";reporter?.start("target");
            if(!await isAncestor(tag.commit,officialMain.commit)||!await isAncestor(head,tag.commit))throw Error("Target is not a forward release in official main history.");
            add("target","Target SHA","pass",tag.commit);
            stage="local tag";reporter?.start("tag");
            const local=(await gitText("for-each-ref","--format=%(objectname)","refs/tags/"+target));
            if(local&&local!==tag.object)throw Error("Local release tag conflicts with the verified tag.");
            add("tag","Local tag","pass",local?"Matches verified tag":"No conflicting tag");
            stage="ignored files";reporter?.start("ignored");
            await assertNoIgnoredTargetCollision(async(...args)=>(await git(...args)).stdout,tag.commit);
            add("ignored","Ignored-file collisions","pass","None");
            if(!recoveryReady)return result({ok:false,status:"failed",message:"Runtime or recovery storage checks failed."});
            stage="checkout revalidation";reporter?.start("revalidate");
            if(await gitText("rev-parse","HEAD")!==head||await currentBranch()!==branch||await localPreflight())throw Error("Checkout changed during inspection.");
            add("revalidate","Checkout revalidation","pass","Unchanged");
            return undefined;
        }
        try {
            release = await tryAcquireVencordUpdate(config.vencordSrcDir);
            if (!release) {add("transaction","Update transaction","fail","Another managed operation is running");return result({ok:false,status:"busy",message:"Another managed update is running."});}
            add("transaction","Update transaction","pass","Available");
            reporter?.start("checkout");
            const [hostReady,recoveryReady,blocked]=await settleInspectionProbes([
                inspectBuildHost(config.vencordSrcDir,config.buildCommand,run,add,id=>reporter?.start(id)),
                targetInput===undefined?Promise.resolve(true):inspectRecoveryReadiness(config.vencordSrcDir,verifyVencordRuntimeDist,add,id=>reporter?.start(id)),
                localPreflight()
            ] as const);
            if(!hostReady)return result({ok:false,status:"failed",message:"Build environment checks failed."});
            if (blocked) return await reportBlockedCheckout(blocked);
            add("checkout","Managed checkout","pass","Official origin and repository root verified");
            add("index","Git operation / index","pass","No active Git operation or hidden index entries");
            add("work","Local work","pass","Clean");
            const head = await gitText("rev-parse","HEAD");
            branch = await currentBranch();
            add("branch","Current branch",branch==="main"?"pass":"warning",branch ?? "Detached HEAD (signed-release checkout)");
            add("head","HEAD SHA","pass",head);
            stage="official history";reporter?.start("history");
            officialMain=await fetchOfficialMain("inspect-main");
            if (!await isAncestor(head,officialMain.commit)) {
                add("history","Official main history","fail","Current HEAD is outside official history");
                return result({ok:false,status:"diverged",message:"QuestUI HEAD is not part of the freshly fetched official main history. Automatic update was left disabled.",fromCommit:head});
            }
            add("history","Official main history","pass",officialMain.commit);
            const version=await versionAtCommit(head);
            if (!version) throw Error("Missing installed version metadata.");
            add("version","Source version","pass",version);
            reportLoadedVersion(version);
            if (targetInput !== undefined) {
                const failure = await inspectTargetRelease(targetInput, version, head, officialMain, recoveryReady);
                if (failure) return failure;
            }
            return result({ok:true,status:"updated",message:"QuestUI checkout is clean and belongs to the official main history.",fromCommit:head,sourceIdentity:"official-main-history",officialMainCommit:officialMain.commit,fromVersion:version,toCommit:targetCommit});
        } catch(error) {
            const failureId:Record<string,string>={"environment":"environment","official history":"history","index safety":"index","release eligibility":"upgrade","SSH signature":"signature","release metadata":"metadata","target history":"target","local tag":"tag","release target":"target","ignored files":"ignored","runtime snapshot":"runtime","checkout revalidation":"revalidate"};
            add(failureId[stage]??"failure",stage,"fail",diagnosticText(error));
            return result({ok:false,status:"failed",message:"QuestUI preflight failed: "+stage,diagnostic:diagnosticText(error)});
        } finally {
            try { if(officialMain)await deleteRef(officialMain.ref);await cleanupFetchedTag(tag); }
            finally {release?.();}
        }
    }

    async function updateRelease(
        installedVersionInput: string,
        targetVersionInput: string,
        expected?: OfficialPreflightExpectation,
        reporter?: UpdateProgressReporter
    ): Promise<QuestUIUpdateResult> {
        if (updateInFlight) {
            return {
                ok: false,
                status: "busy",
                phase: "preflight",
                method: "none",
                trace: ["Preflight: another QuestUI managed update is already running"],
                message: "A QuestUI update is already running."
            };
        }

        const requestedInstalledVersion = normalizeUpdaterReleaseTag(installedVersionInput);
        const normalizedTargetVersion = normalizeUpdaterReleaseTag(targetVersionInput);
        if (!normalizedTargetVersion) {
            return {
                ok: false,
                status: "invalid-version",
                phase: "preflight",
                method: "none",
                trace: ["Preflight: rejected invalid release target"],
                message: "QuestUI refused an invalid release target."
            };
        }

        const targetVersion: string = normalizedTargetVersion;
        updateInFlight = true;
        let releaseTransaction: (() => void) | null = null;
        let officialMain: FetchedMain | null = null;
        let targetTag: VerifiedTag | null = null;
        let distSnapshot: VencordDistSnapshot | null = null;
        let preserveDistSnapshot = false;
        let phase = "preflight";
        const method = "signed-detached-checkout";
        const trace: string[] = [];
        async function cleanupUpdate() {
            try {
                if (officialMain) await deleteRef(officialMain.ref);
                await cleanupFetchedTag(targetTag);
                if (!preserveDistSnapshot) {
                    await cleanupVencordDistSnapshot(distSnapshot);
                }
            } finally {
                releaseTransaction?.();
                updateInFlight = false;
            }
        }

        reporter?.phase("prepare");

        try {
            releaseTransaction = await tryAcquireVencordUpdate(config.vencordSrcDir);
            if (!releaseTransaction) return {
                ok: false,
                status: "busy",
                phase: "preflight",
                method: "none",
                trace: ["Preflight: another managed update owns the Vencord runtime"],
                message: "Another QuestUI or OrionQuests update is already running."
            };
            trace.push("Preflight: requested update to " + targetVersion);

            const blocked = await localPreflight();
            if (blocked) {
                trace.push("Preflight: " + blocked.message);
                return { ...blocked, phase, method: "none", trace };
            }
            trace.push("Preflight: managed QuestUI checkout is clean and uses the official origin");

            const currentHead = await gitText("rev-parse", "HEAD");
            const branch = await currentBranch();
            let currentVersion: string | null;
            try {
                currentVersion = await versionAtCommit(currentHead);
            } catch (error) {
                trace.push("Preflight: installed version metadata is inconsistent");
                return {
                    ok: false,
                    status: "invalid-version",
                    phase,
                    method: "none",
                    trace,
                    diagnostic: diagnosticText(error),
                    message: "QuestUI found inconsistent installed version metadata. Nothing was changed.",
                    fromCommit: currentHead,
                    toVersion: targetVersion
                };
            }
            if (!currentVersion) {
                trace.push("Preflight: current HEAD has no valid QuestUI version metadata");
                return {
                    ok: false,
                    status: "invalid-version",
                    phase,
                    method: "none",
                    trace,
                    message: "QuestUI could not determine a valid installed version from the current checkout.",
                    fromCommit: currentHead,
                    toVersion: targetVersion
                };
            }
            if ((compareSemver(targetVersion, currentVersion) ?? 0) <= 0) {
                trace.push("Preflight: target is not newer than version metadata at current HEAD");
                return {
                    ok: false,
                    status: "invalid-version",
                    phase,
                    method: "none",
                    trace,
                    message: "QuestUI refused a non-upgrade release target.",
                    fromVersion: currentVersion,
                    toVersion: targetVersion,
                    fromCommit: currentHead
                };
            }

            trace.push("Preflight: current HEAD " + shortCommit(currentHead)
                + (branch ? " on branch " + branch : " in detached HEAD")
                + " reports " + currentVersion);
            if (requestedInstalledVersion && requestedInstalledVersion !== currentVersion) {
                trace.push("Preflight: renderer reported " + requestedInstalledVersion
                    + ", but native version metadata reports " + currentVersion + "; native checkout identity wins");
            }

            phase = "verify-source";
            officialMain = await fetchOfficialMain("main");
            trace.push("Verify source: fetched official main at " + shortCommit(officialMain.commit));

            if (!await isAncestor(currentHead, officialMain.commit)) {
                trace.push("Verify source: current HEAD is not in official main history");
                return {
                    ok: false,
                    status: "diverged",
                    phase,
                    method,
                    trace,
                    message: "Current QuestUI HEAD is not part of the freshly fetched official main history. Local or development history was left untouched.",
                    fromVersion: currentVersion,
                    toVersion: targetVersion,
                    fromCommit: currentHead
                };
            }
            trace.push("Verify source: current HEAD is part of freshly fetched official main history");
            const sourceProvenance = {
                sourceIdentity: "official-main-history" as const,
                officialMainCommit: officialMain.commit
            };

            phase = "verify-signature";
            return await withAllowedSigners(async allowedSignersPath => {
                try {
                    trace.push("Verify target release: fetch signed annotated tag " + targetVersion + " from origin");
                    targetTag = await fetchVerifiedTag(targetVersion, "target", allowedSignersPath);
                    trace.push("Verify target release: SSH signature and tag name accepted");
                } catch (error) {
                    trace.push("Verify target release: signature verification failed");
                    return {
                        ok: false,
                        status: "invalid-signature",
                        phase,
                        method,
                        trace: [...trace],
                        diagnostic: diagnosticText(error),
                        message: error instanceof Error
                            ? error.message
                            : "QuestUI could not verify the signed target release tag.",
                        fromVersion: currentVersion,
                        toVersion: targetVersion,
                        fromCommit: currentHead,
                        ...sourceProvenance
                    };
                }

                async function verifyTargetRelease(targetTag: VerifiedTag, currentVersion: string): Promise<QuestUIUpdateResult | undefined> {
                    phase = "verify-release";
                    let targetCommitVersion: string | null;
                    try {
                        targetCommitVersion = await versionAtCommit(targetTag.commit);
                    } catch (error) {
                        trace.push("Verify target release: version metadata is inconsistent");
                        return {
                            ok: false,
                            status: "tag-mismatch",
                            phase,
                            method,
                            trace: [...trace],
                            diagnostic: diagnosticText(error),
                            message: "The signed target release has inconsistent QuestUI version metadata.",
                            fromVersion: currentVersion,
                            toVersion: targetVersion,
                            fromCommit: currentHead,
                            toCommit: targetTag.commit,
                            ...sourceProvenance
                        };
                    }
                    if (targetCommitVersion !== targetVersion) {
                        trace.push("Verify target release: tag and version metadata disagree");
                        return {
                            ok: false,
                            status: "tag-mismatch",
                            phase,
                            method,
                            trace: [...trace],
                            message: "The signed target release tag does not match its QuestUI version metadata.",
                            fromVersion: currentVersion,
                            toVersion: targetVersion,
                            fromCommit: currentHead,
                            toCommit: targetTag.commit,
                            ...sourceProvenance
                        };
                    }
                    trace.push("Verify target release: version metadata accepted; commit " + shortCommit(targetTag.commit));

                    if (!await isAncestor(targetTag.commit, officialMain!.commit)) {
                        trace.push("Verify target release: signed target is not in official main history");
                        return {
                            ok: false,
                            status: "tag-mismatch",
                            phase,
                            method,
                            trace: [...trace],
                            message: "The signed target release is not part of the freshly fetched official main history.",
                            fromVersion: currentVersion,
                            toVersion: targetVersion,
                            fromCommit: currentHead,
                            toCommit: targetTag.commit,
                            ...sourceProvenance
                        };
                    }

                    if (!await isAncestor(currentHead, targetTag.commit)) {
                        trace.push("Verify target release: target is not forward from current official checkout");
                        return {
                            ok: false,
                            status: "invalid-version",
                            phase,
                            method,
                            trace: [...trace],
                            message: "The selected release is not newer than this official QuestUI checkout. Nothing was changed.",
                            fromVersion: currentVersion,
                            toVersion: targetVersion,
                            fromCommit: currentHead,
                            toCommit: targetTag.commit,
                            ...sourceProvenance
                        };
                    }
                    if(!matchesOfficialExpectation(expected,currentHead,branch,targetTag.commit)){
                        trace.push("Preflight expired: source branch, HEAD or target SHA changed");
                        return {ok:false,status:"stale-checkout",phase:"verify-release",method,trace:[...trace],message:"Preflight expired. Check for updates again before installing.",fromCommit:currentHead,toCommit:targetTag.commit};
                    }
                    trace.push("Checkout identity: clean current HEAD is trusted through official main history");
                    return undefined;
                }
                const releaseFailure = await verifyTargetRelease(targetTag, currentVersion!);
                if (releaseFailure) return releaseFailure;

                reporter?.complete("prepare");reporter?.phase("snapshot");
                phase = "snapshot";
                trace.push("Snapshot: preserve the current verified Vencord dist before checkout mutation");
                try {
                    distSnapshot = await snapshotVencordDist();
                    reporter?.complete("snapshot");
                    trace.push("Snapshot: current Vencord dist preserved successfully");
                } catch (error) {
                    trace.push("Snapshot: failed; update cancelled before checkout mutation");
                    return {
                        ok: false,
                        status: "failed",
                        phase,
                        method,
                        trace: [...trace],
                        diagnostic: diagnosticText(error),
                        message: "QuestUI could not preserve the current Vencord build for safe rollback. Nothing was changed.",
                        fromVersion: currentVersion,
                        toVersion: targetVersion,
                        fromCommit: currentHead,
                        toCommit: targetTag.commit,
                        ...sourceProvenance
                    };
                }

                async function prepareCheckout(targetTag: VerifiedTag, currentVersion: string): Promise<QuestUIUpdateResult | undefined> {
                    phase = "checkout-guard";
                    const blockedBeforeSwitch = await localPreflight();
                    if (blockedBeforeSwitch) {
                        trace.push("Checkout guard: " + blockedBeforeSwitch.message);
                        return {
                            ...blockedBeforeSwitch,
                            phase: "checkout-guard",
                            method,
                            trace: [...trace],
                            fromVersion: currentVersion,
                            toVersion: targetVersion,
                            fromCommit: currentHead,
                            toCommit: targetTag.commit,
                            ...sourceProvenance
                        };
                    }

                    const headBeforeSwitch = await gitText("rev-parse", "HEAD");
                    const mainRefCommit = await gitText("rev-parse", `${officialMain!.ref}^{commit}`);
                    const targetRefCommit = await gitText("rev-parse", `${targetTag.ref}^{commit}`);
                    const sourceStillOnMain = await isAncestor(currentHead, officialMain!.commit);
                    const targetStillOnMain = await isAncestor(targetTag.commit, officialMain!.commit);
                    const targetStillForward = await isAncestor(currentHead, targetTag.commit);

                    if (headBeforeSwitch !== currentHead
                        || await currentBranch() !== branch
                        || mainRefCommit !== officialMain!.commit
                        || targetRefCommit !== targetTag.commit
                        || !sourceStillOnMain
                        || !targetStillOnMain
                        || !targetStillForward) {
                        trace.push("Checkout guard: verified source or target identity changed before mutation; update cancelled");
                        return {
                            ok: false,
                            status: "stale-checkout",
                            phase: "checkout-guard",
                            method,
                            trace: [...trace],
                            message: "QuestUI checkout identity changed after verification. Nothing was overwritten.",
                            fromVersion: currentVersion,
                            toVersion: targetVersion,
                            fromCommit: currentHead,
                            toCommit: targetTag.commit,
                            ...sourceProvenance
                        };
                    }
                    trace.push("Checkout guard: revalidated origin, HEAD, worktree, source ref and signed target ref");

                    try {
                        await assertNoIgnoredTargetCollision(async (...args) => (await git(...args)).stdout, targetTag.commit);
                    } catch(error) {
                        trace.push("Checkout guard: ignored local files collide with target");
                        return {ok:false,status:"dirty",phase,method,trace:[...trace],diagnostic:diagnosticText(error),message:"Ignored local files collide with the release. Nothing was changed.",fromCommit:currentHead,toCommit:targetTag.commit};
                    }
                    try {
                        trace.push("Tag install: ensure local refs/tags/" + targetVersion + " points to the verified tag object");
                        await installVerifiedLocalTag(targetTag);
                    } catch (error) {
                        trace.push("Tag install: conflicting local tag detected; checkout left untouched");
                        return {
                            ok: false,
                            status: "tag-mismatch",
                            phase,
                            method,
                            trace: [...trace],
                            diagnostic: diagnosticText(error),
                            message: error instanceof Error
                                ? error.message
                                : "QuestUI found a conflicting local release tag.",
                            fromVersion: currentVersion,
                            toVersion: targetVersion,
                            fromCommit: currentHead,
                            toCommit: targetTag.commit,
                            ...sourceProvenance
                        };
                    }
                    return undefined;
                }
                const checkoutFailure = await prepareCheckout(targetTag, currentVersion!);
                if (checkoutFailure) return checkoutFailure;

                reporter?.phase("checkout");
                phase = "checkout";
                trace.push("Checkout: git switch --detach " + shortCommit(targetTag.commit));
                await git("switch", "--no-overwrite-ignore", "--detach", targetTag.commit);
                if (await gitText("rev-parse", "HEAD") !== targetTag.commit || await currentBranch() !== null
                    || await gitText("status", "--porcelain", "--untracked-files=all")) {
                    throw new Error("Verified target checkout is not clean. Build refused; local work was left intact.");
                }
                trace.push("Checkout validation: detached signed target release commit is active");

                reporter?.complete("checkout");reporter?.phase("build");
                phase = "build";
                const buildCommand = config.buildCommand ?? "Vencord build command";
                trace.push("Build: " + buildCommand);

                let built=false;
                try {
                    await config.buildVencord();
                    built=true;reporter?.complete("build");reporter?.phase("postflight");
                    await verifyVencordRuntimeDist(join(config.vencordSrcDir, "dist"));
                    if (await gitText("rev-parse", "HEAD") !== targetTag.commit || await currentBranch() !== null
                        || await gitText("status", "--porcelain", "--untracked-files=all")) throw new Error("Checkout changed during build.");
                    reporter?.complete("postflight");
                    trace.push("Build: completed successfully");
                } catch (buildError) {
                    async function rollbackFailedBuild(buildError: unknown, built: boolean, targetTag: VerifiedTag, currentVersion: string): Promise<QuestUIUpdateResult> {
                        const buildDiagnostic = diagnosticText(buildError);
                        trace.push("Build: failed");
                        reporter?.fail(built?"postflight":"build");
                        phase = "rollback";reporter?.phase("rollback-source");

                        try {
                            trace.push("Rollback checkout: restore " + shortCommit(currentHead)
                                + (branch ? " and branch " + branch : ""));
                            if (await gitText("rev-parse", "HEAD") !== targetTag.commit || await currentBranch() !== null
                                || await gitText("status", "--porcelain", "--untracked-files=all")) throw new Error("Checkout changed during build; automatic rollback refused.");
                            await restoreCheckout(currentHead, branch);
                            reporter?.complete("rollback-source");reporter?.phase("rollback-runtime");

                            if (!distSnapshot) {
                                throw new Error("Pre-update Vencord dist snapshot is unavailable.");
                            }

                            trace.push("Rollback dist: restore the pre-update Vencord runtime snapshot");
                            await restoreVencordDist(distSnapshot);
                            reporter?.complete("rollback-runtime");
                            trace.push("Rollback dist: previous runtime restored successfully; no rebuild required");
                        } catch (rollbackError) {
                            trace.push("Rollback: failed");
                            preserveDistSnapshot = distSnapshot != null;
                            return {
                                ok: false,
                                status: "rollback-failed",
                                phase,
                                method,
                                trace: [...trace],
                                diagnostic: [
                                    buildDiagnostic,
                                    diagnosticText(rollbackError),
                                    distSnapshot ? "Recovery snapshot retained in system temp: " + distSnapshot.dist : ""
                                ].filter(Boolean).join("\n\n"),
                                message: "The update build failed and QuestUI could not fully restore the previous Vencord runtime. "
                                    + (distSnapshot ? "A recovery snapshot was retained in the system temp directory." : ""),
                                fromVersion: currentVersion,
                                toVersion: targetVersion,
                                fromCommit: currentHead,
                                toCommit: targetTag.commit,
                                ...sourceProvenance
                            };
                        }

                        return {
                            ok: false,
                            status: "build-failed",
                            phase: "build",
                            method,
                            trace: [...trace],
                            diagnostic: buildDiagnostic,
                            message: "The " + targetVersion + " build failed. QuestUI restored the previous "
                                + currentVersion + " checkout and the pre-update Vencord runtime.",
                            fromVersion: currentVersion,
                            toVersion: targetVersion,
                            fromCommit: currentHead,
                            toCommit: targetTag.commit,
                            ...sourceProvenance
                        };
                    }
                    return await rollbackFailedBuild(buildError, built, targetTag, currentVersion!);
                }

                reporter?.phase("finalize");
                trace.push("Result: signed target checkout built successfully; restart required");
                return {
                    ok: true,
                    status: "updated",
                    phase,
                    method,
                    trace: [...trace],
                    message: "QuestUI updated from " + currentVersion + " to " + targetVersion
                        + ". Restart Discord to load the new build.",
                    fromVersion: currentVersion,
                    toVersion: targetVersion,
                    fromCommit: currentHead,
                    toCommit: targetTag.commit,
                    restartRequired: true,
                    ...sourceProvenance
                };
            });
        } catch (error) {
            trace.push("Failure: update stopped during phase " + phase);
            return {
                ok: false,
                status: "failed",
                phase,
                method,
                trace,
                diagnostic: diagnosticText(error),
                message: error instanceof Error
                    ? error.message
                    : "QuestUI update failed before the checkout was changed."
            };
        } finally {
            await cleanupUpdate();
        }
    }

    return {
        inspectCheckout,
        updateRelease
    };
}
