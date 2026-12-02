import { execFile as execFileCallback } from "child_process";
import { createHash, randomBytes } from "crypto";
import { cp, lstat, mkdtemp, readFile, readlink, readdir, rm, stat } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { promisify } from "util";

import { compareSemver, parseSemver } from "../logic";
import { tryAcquireVencordUpdate } from "../transactionLock";
import { assertSafeGitExecutionEnvironment, assertIdleManagedCheckout, assertManagedCheckoutRoot, assertNoIgnoredTargetCollision, assertRegularRuntimeTree } from "../checkoutSafety";
import { matchesOfficialExpectation, preflightCheck, type OfficialPreflight, type OfficialPreflightExpectation, type PreflightCheck, type UpdateProgressReporter } from "../preflight";
import { inspectBuildHost, inspectRecoveryReadiness } from "../preflightProbes";
import { settleInspectionProbes } from "../serialTaskQueue";

export type OrionUpdateStatus =
    | "ready"
    | "updated"
    | "kept"
    | "decision-required"
    | "decision-stale"
    | "busy"
    | "unsupported-install"
    | "wrong-origin"
    | "dirty"
    | "custom-checkout"
    | "source-mismatch"
    | "invalid-version"
    | "target-mismatch"
    | "build-failed"
    | "rollback-failed"
    | "failed";

export type OrionUpdatePhase =
    | "preflight"
    | "snapshot"
    | "fetch"
    | "validate-target"
    | "decision"
    | "checkout"
    | "build"
    | "rollback";

export interface OrionUpdateDecisionRequest {
    action: "keep" | "discard";
    token: string;
}

export interface OrionUpdateDecisionContext {
    token: string;
    summary: string;
    changes: readonly string[];
    localCommitCount: number;
}

export interface OrionUpdateResult {
    ok: boolean;
    status: OrionUpdateStatus;
    message: string;
    fromVersion?: string;
    toVersion?: string;
    fromCommit?: string;
    toCommit?: string;
    restartRequired?: boolean;
    phase?: OrionUpdatePhase;
    diagnostic?: string;
    method?: string;
    trace?: readonly string[];
    decision?: OrionUpdateDecisionContext;
    preflight?: OfficialPreflight;
}

export interface OrionUpdateEngineConfig {
    userpluginsDir: string;
    vencordSrcDir: string;
    officialRepo: string;
    buildVencord(): Promise<void>;
    buildCommand?: string;
    now?: () => number;
    randomSuffix?: () => string;
}

interface PendingDecision {
    checkout: string;
    runningVersion: string;
    targetVersion: string;
    currentHead: string;
    targetCommit: string;
    remoteMain: string;
    fingerprint: string;
    summary: string;
    changes: readonly string[];
    localCommitCount: number;
    trace: readonly string[];
    createdAt: number;
}

interface OrionUpdateOperation {
    checkout: string | null;
    tagRef: string | null;
    phase: OrionUpdatePhase;
    trace: string[];
    distSnapshot: VencordDistSnapshot | null;
    preserveDistSnapshot: boolean;
    reporter?: UpdateProgressReporter;
}

interface PreparedOrionCheckout {
    checkout: string;
    currentHead: string;
    changesBeforeFetch: string[];
    previousRemoteMain: string | null;
}

interface PreparedOrionTarget extends PreparedOrionCheckout {
    targetCommit: string;
    remoteMain: string;
    changes: string[];
    currentReachesTarget: boolean;
}

interface OrionUpdateStep<T> {
    blocked: OrionUpdateResult | null;
    value: T | null;
}

interface VencordDistSnapshot {
    root: string;
    dist: string;
}

const execFile = promisify(execFileCallback);
const MAX_BUFFER = 16 * 1024 * 1024;
const DECISION_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_DECISIONS = 32;
const VENCORD_RUNTIME_FILES = ["patcher.js", "preload.js", "renderer.js", "renderer.css"] as const;

export function normalizeOrionUpdaterRepoUrl(value: string): string {
    return value.trim()
        .replace(/\\/g, "/")
        .replace(/^git@github\.com:/i, "https://github.com/")
        .replace(/^ssh:\/\/git@github\.com\//i, "https://github.com/")
        .replace(/\/+$/, "")
        .replace(/\.git$/i, "")
        .toLowerCase();
}

export function normalizeOrionReleaseTag(value: unknown): string | null {
    if (typeof value !== "string") return null;
    const tag = value.trim();
    if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(tag)) return null;
    return parseSemver(tag) ? tag : null;
}

function sourceVersion(source: string): string | null {
    return /export\s+const\s+PLUGIN_VERSION\s*=\s*["']([^"']+)["']/.exec(source)?.[1]?.trim() ?? null;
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
    if (!(error instanceof Error)) return String(error).slice(0, 4000);

    const processError = error as Error & { stdout?: unknown; stderr?: unknown; };
    const parts = [
        error.message,
        String(processError.stderr ?? "").trim(),
        String(processError.stdout ?? "").trim()
    ].filter(Boolean);

    return [...new Set(parts)]
        .join(" | ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 4000);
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

function splitNul(value: string): string[] {
    return value.split("\0").filter(Boolean);
}

function shortCommit(value: string): string {
    return value.length > 12 ? value.slice(0, 12) : value;
}

export function createOrionUpdateEngine(config: OrionUpdateEngineConfig) {
    const officialRepo = normalizeOrionUpdaterRepoUrl(config.officialRepo);
    const pendingDecisions = new Map<string, PendingDecision>();
    let updateInFlight = false;
    let decisionCounter = 0;
    let decisionExpiryTimer: ReturnType<typeof setTimeout> | undefined;

    function now(): number {
        return config.now?.() ?? Date.now();
    }

    function pruneDecisions(): void {
        const cutoff = now() - DECISION_TTL_MS;
        for (const [token, pending] of pendingDecisions) {
            if (pending.createdAt <= cutoff) pendingDecisions.delete(token);
        }
        while (pendingDecisions.size > MAX_PENDING_DECISIONS) {
            const oldest = pendingDecisions.keys().next().value;
            if (oldest === undefined) break;
            pendingDecisions.delete(oldest);
        }
        if (decisionExpiryTimer !== undefined) clearTimeout(decisionExpiryTimer);
        decisionExpiryTimer = undefined;
        if (pendingDecisions.size) {
            const expires = Math.min(...Array.from(pendingDecisions.values(), pending => pending.createdAt + DECISION_TTL_MS));
            decisionExpiryTimer = setTimeout(pruneDecisions, Math.max(1, expires - now()));
            decisionExpiryTimer.unref?.();
        }
    }

    function nextDecisionToken(): string {
        decisionCounter++;
        const suffix = config.randomSuffix?.() ?? randomBytes(24).toString("hex");
        return now() + "-" + suffix + "-" + decisionCounter;
    }

    async function git(dir: string, ...args: string[]): Promise<{ stdout: string; stderr: string; }> {
        return run("git", args, dir);
    }

    async function gitText(dir: string, ...args: string[]): Promise<string> {
        return (await git(dir, ...args)).stdout.trim();
    }

    async function deleteRef(dir: string, ref: string): Promise<void> {
        try {
            await git(dir, "update-ref", "-d", ref);
        } catch {
            // Best-effort cleanup only. A failed cleanup must not mask the updater result.
        }
    }

    async function currentBranch(dir: string): Promise<string | null> {
        try {
            const branch = await gitText(dir, "symbolic-ref", "--quiet", "--short", "HEAD");
            return branch || null;
        } catch {
            return null;
        }
    }

    async function verifyVencordRuntimeDist(distPath: string): Promise<void> {
        await assertRegularRuntimeTree(distPath);
        for (const name of VENCORD_RUNTIME_FILES) {
            const path = join(distPath, name);
            const info = await stat(path);
            if (!info.isFile() || info.size <= 0) throw new Error("Vencord runtime file " + name + " is missing or empty.");
        }
    }

    async function snapshotVencordDist(): Promise<VencordDistSnapshot> {
        const currentDist = join(config.vencordSrcDir, "dist");
        await verifyVencordRuntimeDist(currentDist);
        const root = await mkdtemp(join(tmpdir(), "questui-orion-dist-rollback-"));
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

    async function captureRuntimeSnapshot(operation: OrionUpdateOperation, runningVersion: string, targetVersion: string, currentHead: string, targetCommit: string, method: string): Promise<OrionUpdateStep<VencordDistSnapshot>> {
        operation.reporter?.complete("prepare");operation.reporter?.phase("snapshot");
        operation.phase = "snapshot";
        operation.trace.push("Snapshot: preserve the current verified Vencord dist before checkout mutation");
        try {
            const snapshot = await snapshotVencordDist();
            operation.distSnapshot = snapshot;operation.reporter?.complete("snapshot");
            operation.trace.push("Snapshot: current Vencord dist preserved successfully");
            return { blocked: null, value: snapshot };
        } catch (error) {
            operation.trace.push("Snapshot: failed; update cancelled before checkout mutation");
            return {
                blocked: {
                    ok: false,
                    status: "failed",
                    phase: "snapshot",
                    method,
                    trace: [...operation.trace],
                    diagnostic: diagnosticText(error),
                    message: "OrionQuests could not preserve the current Vencord build for safe rollback. Nothing was changed.",
                    fromVersion: runningVersion,
                    toVersion: targetVersion,
                    fromCommit: currentHead,
                    toCommit: targetCommit
                },
                value: null
            };
        }
    }

    async function isAncestor(dir: string, ancestor: string, descendant: string): Promise<boolean> {
        try {
            await git(dir, "merge-base", "--is-ancestor", ancestor, descendant);
            return true;
        } catch {
            return false;
        }
    }

    async function statusRows(dir: string): Promise<string[]> {
        const text = (await git(dir, "status", "--short", "--untracked-files=all")).stdout;
        return text.split(/\r?\n/).map(row => row.trimEnd()).filter(Boolean);
    }

    async function checkoutFingerprint(dir: string): Promise<string> {
        const indexState = (await git(dir, "ls-files", "--stage", "-z")).stdout;
        const tracked = splitNul((await git(dir, "ls-files", "-z")).stdout);
        const untracked = splitNul((await git(dir, "ls-files", "--others", "--exclude-standard", "-z")).stdout);

        const entries = [
            ...tracked.map(path => ({ kind: "T", path })),
            ...untracked.map(path => ({ kind: "U", path }))
        ].sort((left, right) => (left.kind + "\0" + left.path).localeCompare(right.kind + "\0" + right.path));

        const hash = createHash("sha256");
        hash.update("index\0");
        hash.update(indexState, "utf8");

        for (const entry of entries) {
            hash.update("\0" + entry.kind + "\0" + entry.path + "\0", "utf8");
            const full = join(dir, entry.path);
            let info;
            try { info = await lstat(full); }
            catch (error) {
                // A tracked deletion is legitimate; an unreadable file is not proof.
                if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
                hash.update("MISSING", "utf8");
                continue;
            }
            if (info.isSymbolicLink()) {
                hash.update("L\0" + await readlink(full), "utf8");
            } else if (info.isFile()) {
                hash.update("F\0" + info.mode + "\0", "utf8");
                hash.update(await readFile(full));
            } else {
                // Do not approve a fingerprint that cannot describe local content.
                throw new Error("Unsupported local checkout entry: " + entry.path);
            }
        }

        return hash.digest("hex");
    }

    async function locateManagedCheckout(): Promise<
        | { checkout: string; blocked: null; }
        | { checkout: null; blocked: OrionUpdateResult; }
    > {
        let names: string[];
        try {
            names = await readdir(config.userpluginsDir);
        } catch {
            return {
                checkout: null,
                blocked: {
                    ok: false,
                    status: "unsupported-install",
                    phase: "preflight",
                    message: "OrionQuests could not locate the Vencord userplugins directory."
                }
            };
        }

        const candidates: string[] = [];
        for (const name of names) {
            const dir = join(config.userpluginsDir, name);
            const entry = join(dir, "index.tsx");
            if (!await exists(entry)) continue;

            let source = "";
            try {
                source = await readFile(entry, "utf8");
            } catch {
                continue;
            }

            if (!/name\s*:\s*["']OrionQuests["']/.test(source) || !sourceVersion(source)) continue;
            candidates.push(dir);
        }

        if (candidates.length !== 1) {
            return {
                checkout: null,
                blocked: {
                    ok: false,
                    status: "unsupported-install",
                    phase: "preflight",
                    message: candidates.length === 0
                        ? "OrionQuests could not find a managed source checkout in this Vencord source tree."
                        : "OrionQuests found multiple source checkouts. Automatic update will not guess which one to modify."
                }
            };
        }

        const checkout = candidates[0];
        try {
            if (await gitText(checkout, "rev-parse", "--is-inside-work-tree") !== "true") throw new Error("not a worktree");
            await assertManagedCheckoutRoot(checkout, (...args) => gitText(checkout, ...args));
        } catch {
            return {
                checkout: null,
                blocked: {
                    ok: false,
                    status: "unsupported-install",
                    phase: "preflight",
                    message: "OrionQuests is installed as copied files rather than a managed Git checkout."
                }
            };
        }

        let origin: string;
        try {
            origin = await gitText(checkout, "remote", "get-url", "origin");
        } catch {
            return {
                checkout: null,
                blocked: {
                    ok: false,
                    status: "wrong-origin",
                    phase: "preflight",
                    message: "OrionQuests checkout has no readable origin remote."
                }
            };
        }

        if (normalizeOrionUpdaterRepoUrl(origin) !== officialRepo) {
            return {
                checkout: null,
                blocked: {
                    ok: false,
                    status: "wrong-origin",
                    phase: "preflight",
                    message: "Automatic OrionQuests updates are disabled because this checkout does not use the official nyxxbit/discord-quest-completer origin."
                }
            };
        }

        return { checkout, blocked: null };
    }

    async function checkoutStillMatches(
        checkout: string,
        expectedHead: string,
        expectedBranch: string,
        requireClean = true
    ): Promise<boolean> {
        try { await assertIdleManagedCheckout((...args)=>gitText(checkout,...args)); }
        catch { return false; }
        const branch = await currentBranch(checkout);
        const head = await gitText(checkout, "rev-parse", "HEAD");
        if (branch !== expectedBranch || head !== expectedHead) return false;
        if (!requireClean) return true;
        return (await statusRows(checkout)).length === 0;
    }

    async function targetBuildWithRollback(
        checkout: string,
        runningVersion: string,
        targetVersion: string,
        currentHead: string,
        targetCommit: string,
        discardedLocalWork: boolean,
        method: string,
        operation: OrionUpdateOperation
    ): Promise<OrionUpdateResult> {
        const trace = operation.trace;
        const distSnapshot = operation.distSnapshot;
        let phase: OrionUpdatePhase = "build";
        operation.reporter?.complete("checkout");operation.reporter?.phase("build");
        const buildCommand = config.buildCommand ?? "Vencord build command";
        trace.push("Build: " + buildCommand);

        let built=false;
        try {
            await config.buildVencord();
            built=true;operation.reporter?.complete("build");operation.reporter?.phase("postflight");
            await verifyVencordRuntimeDist(join(config.vencordSrcDir, "dist"));
            trace.push("Build: completed successfully");
        } catch (buildError) {
            const buildDiagnostic = diagnosticText(buildError);
            trace.push("Build: failed");
            operation.reporter?.fail(built?"postflight":"build");
            phase = "rollback";operation.reporter?.phase("rollback-source");

            if (!await checkoutStillMatches(checkout, targetCommit, "main")) {
                trace.push("Rollback: refused because the checkout changed after the failed build");
                operation.preserveDistSnapshot = distSnapshot != null;
                return {
                    ok: false,
                    status: "rollback-failed",
                    phase,
                    method,
                    trace: [...trace],
                    message: "The " + targetVersion + " build failed, and the OrionQuests checkout changed while the build was running. Automatic rollback refused to overwrite the newer local state."
                        + (distSnapshot ? " A recovery snapshot was retained in the system temp directory." : ""),
                    fromVersion: runningVersion,
                    toVersion: targetVersion,
                    fromCommit: currentHead,
                    toCommit: targetCommit,
                    diagnostic: [buildDiagnostic, distSnapshot ? "Recovery snapshot retained in system temp: " + distSnapshot.dist : ""].filter(Boolean).join("\n\n")
                };
            }

            try {
                if (!distSnapshot) throw new Error("Pre-update Vencord dist snapshot is unavailable.");
                trace.push("Rollback checkout: git reset --hard " + shortCommit(currentHead));
                await assertNoIgnoredTargetCollision(async (...args) => (await git(checkout, ...args)).stdout, currentHead);
                if (!await checkoutStillMatches(checkout, targetCommit, "main")) throw new Error("Checkout changed during rollback validation.");
                await git(checkout, "reset", "--hard", currentHead);
                if (!await checkoutStillMatches(checkout,currentHead,"main")) throw Error("Restored checkout does not match the original commit.");
                operation.reporter?.complete("rollback-source");operation.reporter?.phase("rollback-runtime");
                trace.push("Rollback dist: restore the pre-update Vencord runtime snapshot");
                await restoreVencordDist(distSnapshot);operation.reporter?.complete("rollback-runtime");
                trace.push("Rollback dist: previous runtime restored successfully; no rebuild required");
            } catch (rollbackError) {
                trace.push("Rollback: failed");
                operation.preserveDistSnapshot = distSnapshot != null;
                return {
                    ok: false,
                    status: "rollback-failed",
                    phase,
                    method,
                    trace: [...trace],
                    message: "The update build failed and OrionQuests could not fully restore the previous Vencord runtime."
                        + (discardedLocalWork ? " Uncommitted work that was explicitly discarded cannot be restored." : "")
                        + (distSnapshot ? " A recovery snapshot was retained in the system temp directory." : ""),
                    fromVersion: runningVersion,
                    toVersion: targetVersion,
                    fromCommit: currentHead,
                    toCommit: targetCommit,
                    diagnostic: [buildDiagnostic, diagnosticText(rollbackError), distSnapshot ? "Recovery snapshot retained in system temp: " + distSnapshot.dist : ""].filter(Boolean).join("\n\n")
                };
            }

            return {
                ok: false,
                status: "build-failed",
                phase: "build",
                method,
                trace: [...trace],
                message: "The " + targetVersion + " build failed. OrionQuests restored the previous commit and the pre-update Vencord runtime."
                    + (discardedLocalWork ? " Uncommitted work that you explicitly discarded remains discarded." : ""),
                fromVersion: runningVersion,
                toVersion: targetVersion,
                fromCommit: currentHead,
                toCommit: targetCommit,
                diagnostic: buildDiagnostic
            };
        }

        if (!await checkoutStillMatches(checkout, targetCommit, "main").catch(() => false)) {
            trace.push("Post-build validation: checkout no longer matches the selected target");
            operation.reporter?.fail("postflight");
            operation.preserveDistSnapshot = distSnapshot != null;
            return {
                ok: false,
                status: "rollback-failed",
                phase: "rollback",
                method,
                trace: [...trace],
                message: "The Vencord build completed, but the OrionQuests checkout changed during the build. Automatic reset was refused to preserve local work. Do not restart until the installation is repaired."
                    + (distSnapshot ? " A recovery snapshot was retained in the system temp directory." : ""),
                fromVersion: runningVersion,
                toVersion: targetVersion,
                fromCommit: currentHead,
                toCommit: targetCommit,
                diagnostic: distSnapshot ? "Recovery snapshot retained in system temp: " + distSnapshot.dist : undefined
            };
        }

        operation.reporter?.complete("postflight");operation.reporter?.phase("finalize");
        trace.push("Post-build validation: main is clean at " + shortCommit(targetCommit));
        return {
            ok: true,
            status: "updated",
            phase,
            method,
            trace: [...trace],
            message: "OrionQuests updated from " + runningVersion + " to " + targetVersion + ". Restart Discord to load the new build.",
            fromVersion: runningVersion,
            toVersion: targetVersion,
            fromCommit: currentHead,
            toCommit: targetCommit,
            restartRequired: true
        };
    }

    async function validateFetchedTarget(
        checkout: string,
        targetVersion: string,
        tagRef: string,
        currentHead: string,
        runningVersion: string,
        mainRef = "refs/remotes/origin/main"
    ): Promise<{ blocked: OrionUpdateResult | null; targetCommit: string; remoteMain: string; }> {
        const targetCommit = await gitText(checkout, "rev-parse", tagRef + "^{}");
        const targetType = await gitText(checkout, "cat-file", "-t", targetCommit);
        if (targetType !== "commit") {
            return {
                targetCommit,
                remoteMain: "",
                blocked: {
                    ok: false,
                    status: "target-mismatch",
                    phase: "validate-target",
                    message: "The " + targetVersion + " release does not resolve to a Git commit.",
                    fromVersion: runningVersion,
                    toVersion: targetVersion,
                    fromCommit: currentHead,
                    toCommit: targetCommit
                }
            };
        }

        const remoteMain = await gitText(checkout, "rev-parse", mainRef);
        const targetSource = (await git(checkout, "show", targetCommit + ":index.tsx")).stdout;
        if (sourceVersion(targetSource) !== targetVersion) {
            return {
                targetCommit,
                remoteMain,
                blocked: {
                    ok: false,
                    status: "target-mismatch",
                    phase: "validate-target",
                    message: "The " + targetVersion + " tag does not declare the same OrionQuests plugin version.",
                    fromVersion: runningVersion,
                    toVersion: targetVersion,
                    fromCommit: currentHead,
                    toCommit: targetCommit
                }
            };
        }

        if (!await isAncestor(checkout, targetCommit, remoteMain)) {
            return {
                targetCommit,
                remoteMain,
                blocked: {
                    ok: false,
                    status: "target-mismatch",
                    phase: "validate-target",
                    message: "The " + targetVersion + " release is not on OrionQuests' current official main history.",
                    fromVersion: runningVersion,
                    toVersion: targetVersion,
                    fromCommit: currentHead,
                    toCommit: targetCommit
                }
            };
        }

        return { blocked: null, targetCommit, remoteMain };
    }

    function staleDecisionResult(
        runningVersion: string,
        targetVersion: string,
        request: OrionUpdateDecisionRequest
    ): OrionUpdateResult {
        return {
            ok: false,
            status: "decision-stale",
            phase: "decision",
            method: request.action === "discard" ? "discard-reset" : "keep",
            trace: ["Decision: previous local-work snapshot is missing, expired, or no longer matches this update request"],
            message: "That OrionQuests update choice is no longer valid. Run Update now again to inspect the current checkout.",
            fromVersion: runningVersion,
            toVersion: targetVersion
        };
    }

    function takePendingDecision(
        runningVersion: string,
        targetVersion: string,
        request: OrionUpdateDecisionRequest
    ): OrionUpdateStep<PendingDecision> {
        pruneDecisions();
        const pending = pendingDecisions.get(request.token);
        if (!pending
            || pending.runningVersion !== runningVersion
            || pending.targetVersion !== targetVersion) {
            return { blocked: staleDecisionResult(runningVersion, targetVersion, request), value: null };
        }

        pendingDecisions.delete(request.token);
        pruneDecisions();
        return { blocked: null, value: pending };
    }

    function keepPendingDecision(
        pending: PendingDecision,
        runningVersion: string,
        targetVersion: string,
        trace: string[]
    ): OrionUpdateResult {
        trace.push("Decision: Keep");
        trace.push("Result: local checkout left untouched; update skipped");
        return {
            ok: false,
            status: "kept",
            phase: "decision",
            method: "keep",
            trace,
            message: "Local OrionQuests work was kept. The managed update was skipped.",
            fromVersion: runningVersion,
            toVersion: targetVersion,
            fromCommit: pending.currentHead,
            toCommit: pending.targetCommit
        };
    }

    async function revalidateDiscardCheckout(
        pending: PendingDecision,
        runningVersion: string,
        targetVersion: string,
        operation: OrionUpdateOperation
    ): Promise<OrionUpdateStep<string>> {
        const trace = operation.trace;
        trace.push("Decision: Discard & update");
        trace.push("Revalidation: locating the same official main checkout");

        const located = await locateManagedCheckout();
        if (located.blocked) {
            trace.push("Revalidation: failed before any destructive command");
            return { blocked: { ...located.blocked, method: "discard-reset", trace }, value: null };
        }

        const checkout = located.checkout;
        operation.checkout = checkout;
        if (checkout !== pending.checkout || await currentBranch(checkout) !== "main") {
            trace.push("Revalidation: checkout path or branch changed; destructive action cancelled");
            return {
                blocked: {
                    ok: false,
                    status: "decision-stale",
                    phase: "decision",
                    method: "discard-reset",
                    trace,
                    message: "OrionQuests checkout changed while the discard choice was pending. Nothing was reset.",
                    fromVersion: runningVersion,
                    toVersion: targetVersion
                },
                value: null
            };
        }

        const decisionHead = await gitText(checkout, "rev-parse", "HEAD");
        let decisionRemoteMain = "";
        try {
            decisionRemoteMain = await gitText(checkout, "rev-parse", "--verify", "refs/remotes/origin/main");
        } catch {
            // Missing/moved tracking state invalidates the old consent below.
        }
        const decisionFingerprint = await checkoutFingerprint(checkout);

        if (decisionHead !== pending.currentHead
            || decisionRemoteMain !== pending.remoteMain
            || decisionFingerprint !== pending.fingerprint) {
            trace.push("Revalidation: HEAD, upstream, or content fingerprint changed; destructive action cancelled");
            return {
                blocked: {
                    ok: false,
                    status: "decision-stale",
                    phase: "decision",
                    method: "discard-reset",
                    trace,
                    message: "OrionQuests changed while the discard choice was pending. Local work was kept; run Update now again to review the new state.",
                    fromVersion: runningVersion,
                    toVersion: targetVersion,
                    fromCommit: decisionHead,
                    toCommit: pending.targetCommit
                },
                value: null
            };
        }

        trace.push("Revalidation: HEAD, fetched upstream and content fingerprint still match the approved snapshot");
        return { blocked: null, value: checkout };
    }

    async function refreshDiscardTarget(
        checkout: string,
        pending: PendingDecision,
        runningVersion: string,
        targetVersion: string,
        operation: OrionUpdateOperation
    ): Promise<OrionUpdateResult | null> {
        const trace = operation.trace;
        const suffix = config.randomSuffix?.() ?? randomBytes(24).toString("hex");
        operation.tagRef = "refs/orion-update/tag-decision-" + now() + "-" + suffix;
        trace.push("Fetch: git fetch --atomic --force --no-tags origin refs/tags/" + targetVersion + ":<temporary-ref> +refs/heads/main:refs/remotes/origin/main");
        await git(
            checkout,
            "fetch", "--atomic", "--force", "--no-tags", "origin",
            "refs/tags/" + targetVersion + ":" + operation.tagRef,
            "+refs/heads/main:refs/remotes/origin/main"
        );

        const validated = await validateFetchedTarget(
            checkout,
            targetVersion,
            operation.tagRef,
            pending.currentHead,
            runningVersion
        );
        if (validated.blocked) {
            trace.push("Target validation: failed after refresh; nothing was reset");
            return { ...validated.blocked, method: "discard-reset", trace };
        }

        trace.push("Target validation: " + targetVersion + " -> " + shortCommit(validated.targetCommit) + " on current official main");
        if (validated.targetCommit !== pending.targetCommit || validated.remoteMain !== pending.remoteMain) {
            trace.push("Revalidation: upstream or target changed after confirmation; destructive action cancelled");
            return {
                ok: false,
                status: "decision-stale",
                phase: "decision",
                method: "discard-reset",
                trace,
                message: "OrionQuests upstream changed while the discard choice was pending. Nothing was reset; run Update now again to review the new target.",
                fromVersion: runningVersion,
                toVersion: targetVersion,
                fromCommit: pending.currentHead,
                toCommit: validated.targetCommit
            };
        }

        return finalDiscardGuard(checkout, pending, runningVersion, targetVersion, trace);
    }

    async function finalDiscardGuard(
        checkout: string, pending: PendingDecision, runningVersion: string,
        targetVersion: string, trace: string[]
    ): Promise<OrionUpdateResult | null> {
        if (await currentBranch(checkout) !== "main"
            || await gitText(checkout, "rev-parse", "HEAD") !== pending.currentHead
            || await checkoutFingerprint(checkout) !== pending.fingerprint) {
            trace.push("Final revalidation: local checkout changed; destructive action cancelled");
            return {
                ok: false,
                status: "decision-stale",
                phase: "decision",
                method: "discard-reset",
                trace,
                message: "OrionQuests changed during final discard validation. Nothing was reset.",
                fromVersion: runningVersion,
                toVersion: targetVersion,
                fromCommit: pending.currentHead,
                toCommit: pending.targetCommit
            };
        }

        return null;
    }

    async function applyDiscardUpdate(
        checkout: string,
        pending: PendingDecision,
        runningVersion: string,
        targetVersion: string,
        operation: OrionUpdateOperation
    ): Promise<OrionUpdateResult> {
        const trace = operation.trace;
        const snapshotStep = await captureRuntimeSnapshot(operation, runningVersion, targetVersion, pending.currentHead, pending.targetCommit, "discard-reset");
        if (snapshotStep.blocked) return snapshotStep.blocked;

        // Snapshot I/O can be slow. Revalidate after it, not just before it.
        await assertManagedCheckoutRoot(checkout, (...args) => gitText(checkout, ...args));
        await assertNoIgnoredTargetCollision(async (...args) => (await git(checkout, ...args)).stdout, pending.targetCommit);
        const stale = await finalDiscardGuard(checkout, pending, runningVersion, targetVersion, trace);
        if (stale) return stale;
        operation.reporter?.phase("checkout");
        operation.phase = "checkout";
        trace.push("Checkout: git reset --hard " + shortCommit(pending.targetCommit));
        await git(checkout, "reset", "--hard", pending.targetCommit);
        trace.push("Cleanup: git clean -fd");
        await git(checkout, "clean", "-fd");

        if (!await checkoutStillMatches(checkout, pending.targetCommit, "main")) {
            trace.push("Checkout validation: target was not reached cleanly after discard");
            return {
                ok: false,
                status: "failed",
                phase: "checkout",
                method: "discard-reset",
                trace,
                message: "Discard was confirmed, but OrionQuests could not make the checkout clean at the selected release.",
                fromVersion: runningVersion,
                toVersion: targetVersion,
                fromCommit: pending.currentHead,
                toCommit: pending.targetCommit
            };
        }

        trace.push("Checkout validation: main is clean at " + shortCommit(pending.targetCommit));
        return targetBuildWithRollback(
            checkout,
            runningVersion,
            targetVersion,
            pending.currentHead,
            pending.targetCommit,
            true,
            "discard-reset",
            operation
        );
    }

    async function resolvePendingDecision(
        runningVersion: string,
        targetVersion: string,
        request: OrionUpdateDecisionRequest,
        operation: OrionUpdateOperation
    ): Promise<OrionUpdateResult> {
        if (!request || typeof request !== "object"
            || (request.action !== "keep" && request.action !== "discard")
            || typeof request.token !== "string" || !request.token || request.token.length > 256) {
            return {
                ok: false, status: "decision-stale", phase: "decision", method: "none",
                message: "Invalid OrionQuests update decision. Nothing was discarded.",
                fromVersion: runningVersion, toVersion: targetVersion
            };
        }
        const taken = takePendingDecision(runningVersion, targetVersion, request);
        if (taken.blocked) return taken.blocked;

        const pending = taken.value!;
        const trace = operation.trace = [...pending.trace];
        if (request.action === "keep") {
            return keepPendingDecision(pending, runningVersion, targetVersion, trace);
        }

        const revalidated = await revalidateDiscardCheckout(
            pending,
            runningVersion,
            targetVersion,
            operation
        );
        if (revalidated.blocked) return revalidated.blocked;

        const checkout = revalidated.value!;
        const refreshBlocked = await refreshDiscardTarget(
            checkout,
            pending,
            runningVersion,
            targetVersion,
            operation
        );
        if (refreshBlocked) return refreshBlocked;

        return applyDiscardUpdate(checkout, pending, runningVersion, targetVersion, operation);
    }

    async function prepareManagedCheckout(
        runningVersion: string,
        targetVersion: string,
        operation: OrionUpdateOperation
    ): Promise<OrionUpdateStep<PreparedOrionCheckout>> {
        const trace = operation.trace;
        trace.push("Preflight: requested " + runningVersion + " -> " + targetVersion);

        if (!await exists(join(config.vencordSrcDir, "package.json"))
            || !await exists(join(config.vencordSrcDir, "scripts", "build", "build.mjs"))) {
            trace.push("Preflight: Vencord source/build entry point is unavailable");
            return {
                blocked: {
                    ok: false,
                    status: "unsupported-install",
                    phase: operation.phase,
                    method: "none",
                    trace,
                    message: "OrionQuests could not locate the Vencord source tree required for a managed rebuild."
                },
                value: null
            };
        }
        trace.push("Preflight: Vencord source tree and build entry point found");

        const located = await locateManagedCheckout();
        if (located.blocked) {
            trace.push("Preflight: " + located.blocked.message);
            return { blocked: { ...located.blocked, method: "none", trace }, value: null };
        }

        const checkout = located.checkout;
        operation.checkout = checkout;
        trace.push("Preflight: found exactly one managed OrionQuests Git checkout with the official origin");

        await assertIdleManagedCheckout((...args)=>gitText(checkout,...args));
        if (await currentBranch(checkout) !== "main") {
            trace.push("Preflight: checkout is not on main");
            return {
                blocked: {
                    ok: false,
                    status: "custom-checkout",
                    phase: operation.phase,
                    method: "none",
                    trace,
                    message: "Automatic OrionQuests updates require the official main branch. Detached or custom branches are left untouched."
                },
                value: null
            };
        }
        trace.push("Preflight: branch main confirmed");

        const checkoutSource = await readFile(join(checkout, "index.tsx"), "utf8");
        const checkoutVersion = sourceVersion(checkoutSource);
        if (checkoutVersion !== runningVersion) {
            trace.push("Preflight: loaded/source version mismatch (" + runningVersion + " vs " + (checkoutVersion ?? "unknown") + ")");
            return {
                blocked: {
                    ok: false,
                    status: "source-mismatch",
                    phase: operation.phase,
                    method: "none",
                    trace,
                    message: "The loaded OrionQuests version is " + runningVersion
                        + ", but its source checkout reports " + (checkoutVersion ?? "an unknown version")
                        + ". Restart or repair Orion before updating.",
                    fromVersion: runningVersion,
                    toVersion: targetVersion
                },
                value: null
            };
        }
        trace.push("Preflight: source version matches loaded version " + runningVersion);

        const currentHead = await gitText(checkout, "rev-parse", "HEAD");
        const changesBeforeFetch = await statusRows(checkout);
        trace.push("Preflight: current HEAD " + shortCommit(currentHead)
            + (changesBeforeFetch.length > 0 ? "; local work present" : "; worktree clean"));

        let previousRemoteMain: string | null = null;
        try {
            previousRemoteMain = await gitText(checkout, "rev-parse", "--verify", "refs/remotes/origin/main");
            trace.push("Preflight: cached origin/main " + shortCommit(previousRemoteMain));
        } catch {
            trace.push("Preflight: cached origin/main is missing; fetched ancestry will be authoritative");
        }

        return {
            blocked: null,
            value: { checkout, currentHead, changesBeforeFetch, previousRemoteMain }
        };
    }

    async function fetchManagedTarget(
        prepared: PreparedOrionCheckout,
        runningVersion: string,
        targetVersion: string,
        operation: OrionUpdateOperation
    ): Promise<OrionUpdateStep<PreparedOrionTarget>> {
        const trace = operation.trace;
        const { checkout, currentHead, changesBeforeFetch, previousRemoteMain } = prepared;

        operation.phase = "fetch";
        const suffix = config.randomSuffix?.() ?? randomBytes(24).toString("hex");
        operation.tagRef = "refs/orion-update/tag-" + now() + "-" + suffix;
        trace.push("Fetch: git fetch --atomic --force --no-tags origin refs/tags/" + targetVersion + ":<temporary-ref> +refs/heads/main:refs/remotes/origin/main");
        await git(
            checkout,
            "fetch", "--atomic", "--force", "--no-tags", "origin",
            "refs/tags/" + targetVersion + ":" + operation.tagRef,
            "+refs/heads/main:refs/remotes/origin/main"
        );
        trace.push("Fetch: release tag and origin/main refreshed atomically");

        operation.phase = "validate-target";
        if (await currentBranch(checkout) !== "main"
            || await gitText(checkout, "rev-parse", "HEAD") !== currentHead) {
            trace.push("Validate target: local checkout changed during fetch; update cancelled");
            return {
                blocked: {
                    ok: false,
                    status: "failed",
                    phase: operation.phase,
                    method: "none",
                    trace,
                    message: "OrionQuests checkout changed while release metadata was being fetched. Nothing was reset.",
                    fromVersion: runningVersion,
                    toVersion: targetVersion
                },
                value: null
            };
        }

        const validated = await validateFetchedTarget(
            checkout,
            targetVersion,
            operation.tagRef,
            currentHead,
            runningVersion
        );
        if (validated.blocked) {
            trace.push("Validate target: " + validated.blocked.message);
            return { blocked: { ...validated.blocked, method: "none", trace }, value: null };
        }

        const targetCommit = validated.targetCommit;
        const remoteMain = validated.remoteMain;
        trace.push("Validate target: " + targetVersion + " -> " + shortCommit(targetCommit));
        trace.push("Validate target: selected release is on current official main " + shortCommit(remoteMain));

        const changes = await statusRows(checkout);
        const currentReachesTarget = await isAncestor(checkout, currentHead, targetCommit);
        return {
            blocked: null,
            value: {
                checkout,
                currentHead,
                changesBeforeFetch,
                previousRemoteMain,
                targetCommit,
                remoteMain,
                changes,
                currentReachesTarget
            }
        };
    }

    async function tryFastForwardUpdate(
        prepared: PreparedOrionTarget,
        runningVersion: string,
        targetVersion: string,
        operation: OrionUpdateOperation
    ): Promise<OrionUpdateResult | null> {
        if (prepared.changes.length !== 0 || !prepared.currentReachesTarget) return null;

        const { checkout, currentHead, targetCommit } = prepared;
        const trace = operation.trace;
        trace.push("Strategy: clean linear history -> fast-forward");

        if (!await checkoutStillMatches(checkout, currentHead, "main")) {
            trace.push("Checkout guard: checkout changed before fast-forward");
            return {
                ok: false,
                status: "dirty",
                phase: operation.phase,
                method: "fast-forward",
                trace,
                message: "OrionQuests checkout changed during update preflight. Nothing was overwritten.",
                fromVersion: runningVersion,
                toVersion: targetVersion,
                fromCommit: currentHead,
                toCommit: targetCommit
            };
        }

        const snapshotStep = await captureRuntimeSnapshot(operation, runningVersion, targetVersion, currentHead, targetCommit, "fast-forward");
        if (snapshotStep.blocked) return snapshotStep.blocked;

        operation.reporter?.phase("checkout");
        operation.phase = "checkout";
        trace.push("Checkout: git merge --ff-only --quiet " + shortCommit(targetCommit));
        try {
            await assertManagedCheckoutRoot(checkout, (...args) => gitText(checkout, ...args));
            if (!await checkoutStillMatches(checkout, currentHead, "main")) throw new Error("Checkout changed during runtime snapshot.");
            await git(checkout, "merge", "--ff-only", "--quiet", "--no-overwrite-ignore", targetCommit);
        } catch (mergeError) {
            trace.push("Checkout: fast-forward failed; no force-reset attempted");
            return {
                ok: false,
                status: "failed",
                phase: operation.phase,
                method: "fast-forward",
                trace,
                message: "OrionQuests could not fast-forward the clean checkout to " + targetVersion + ". Nothing was force-reset.",
                fromVersion: runningVersion,
                toVersion: targetVersion,
                fromCommit: currentHead,
                toCommit: targetCommit,
                diagnostic: diagnosticText(mergeError)
            };
        }

        const mergeHead = await gitText(checkout, "rev-parse", "HEAD");
        if (mergeHead !== targetCommit || (await statusRows(checkout)).length !== 0) {
            trace.push("Checkout validation: fast-forward ended in an unexpected state");
            return {
                ok: false,
                status: "failed",
                phase: operation.phase,
                method: "fast-forward",
                trace,
                message: "The OrionQuests fast-forward ended in an unexpected checkout state. No further reset was attempted.",
                fromVersion: runningVersion,
                toVersion: targetVersion,
                fromCommit: currentHead,
                toCommit: targetCommit
            };
        }

        trace.push("Checkout validation: fast-forward reached " + shortCommit(targetCommit) + " cleanly");
        return targetBuildWithRollback(
            checkout,
            runningVersion,
            targetVersion,
            currentHead,
            targetCommit,
            false,
            "fast-forward",
            operation
        );
    }

    async function tryRewriteRecovery(
        prepared: PreparedOrionTarget,
        runningVersion: string,
        targetVersion: string,
        operation: OrionUpdateOperation
    ): Promise<OrionUpdateResult | null> {
        const { checkout, currentHead, changesBeforeFetch, previousRemoteMain, targetCommit, remoteMain, changes } = prepared;
        const rewriteSafe = previousRemoteMain != null
            && currentHead === previousRemoteMain
            && changesBeforeFetch.length === 0
            && changes.length === 0
            && remoteMain !== previousRemoteMain;
        if (!rewriteSafe) return null;

        const trace = operation.trace;
        trace.push("Strategy: clean upstream history rewrite detected; evaluating guarded reset recovery");
        const preResetBranch = await currentBranch(checkout);
        const preResetHead = await gitText(checkout, "rev-parse", "HEAD");
        const preResetChanges = await statusRows(checkout);
        let preResetRemoteMain = "";
        try {
            preResetRemoteMain = await gitText(checkout, "rev-parse", "--verify", "refs/remotes/origin/main");
        } catch {
            // Missing tracking state invalidates the rewrite-recovery proof below.
        }

        if (preResetBranch !== "main"
            || preResetHead !== currentHead
            || preResetChanges.length !== 0
            || preResetRemoteMain !== remoteMain) {
            trace.push("Rewrite recovery proof changed before reset; falling back to an explicit local-work decision");
            return null;
        }

        const snapshotStep = await captureRuntimeSnapshot(operation, runningVersion, targetVersion, currentHead, targetCommit, "rewrite-reset");
        if (snapshotStep.blocked) return snapshotStep.blocked;

        operation.reporter?.phase("checkout");
        operation.phase = "checkout";
        await assertManagedCheckoutRoot(checkout, (...args) => gitText(checkout, ...args));
        await assertNoIgnoredTargetCollision(async (...args) => (await git(checkout, ...args)).stdout, targetCommit);
        if (!await checkoutStillMatches(checkout, currentHead, "main")
            || await gitText(checkout, "rev-parse", "refs/remotes/origin/main") !== remoteMain) {
            throw new Error("Rewrite recovery proof changed during runtime snapshot.");
        }
        trace.push("Rewrite recovery proof: branch, HEAD, cleanliness and fetched upstream revalidated");
        trace.push("Checkout: git reset --hard " + shortCommit(targetCommit));
        await git(checkout, "reset", "--hard", targetCommit);

        if (!await checkoutStillMatches(checkout, targetCommit, "main")) {
            trace.push("Checkout validation: rewrite recovery did not reach the target cleanly");
            return {
                ok: false,
                status: "failed",
                phase: operation.phase,
                method: "rewrite-reset",
                trace,
                message: "OrionQuests attempted clean upstream-rewrite recovery but did not reach the selected release cleanly.",
                fromVersion: runningVersion,
                toVersion: targetVersion,
                fromCommit: currentHead,
                toCommit: targetCommit
            };
        }

        trace.push("Checkout validation: rewrite recovery reached " + shortCommit(targetCommit) + " cleanly");
        return targetBuildWithRollback(
            checkout,
            runningVersion,
            targetVersion,
            currentHead,
            targetCommit,
            false,
            "rewrite-reset",
            operation
        );
    }

    async function localCommitCount(prepared: PreparedOrionTarget): Promise<number> {
        if (!prepared.previousRemoteMain) return 0;
        try {
            return Number(await gitText(
                prepared.checkout,
                "rev-list",
                "--count",
                prepared.previousRemoteMain + ".." + prepared.currentHead
            )) || 0;
        } catch {
            return 0;
        }
    }

    function localWorkSummary(changes: readonly string[], commitCount: number): string {
        const summaryParts: string[] = [];
        if (changes.length > 0) {
            const shown = changes.slice(0, 5).map(row => row.trim());
            summaryParts.push("changes: " + shown.join(", ")
                + (changes.length > shown.length ? ", +" + (changes.length - shown.length) + " more" : ""));
        }
        if (commitCount > 0) summaryParts.push(commitCount + " local commit(s)");
        if (summaryParts.length === 0) summaryParts.push("history differs from the selected official release");
        return summaryParts.join("; ");
    }

    async function createDecisionRequired(
        prepared: PreparedOrionTarget,
        runningVersion: string,
        targetVersion: string,
        operation: OrionUpdateOperation
    ): Promise<OrionUpdateResult> {
        const trace = operation.trace;
        const commitCount = await localCommitCount(prepared);
        const summary = localWorkSummary(prepared.changes, commitCount);
        const fingerprint = await checkoutFingerprint(prepared.checkout);
        const token = nextDecisionToken();

        trace.push("Decision required: " + summary);
        trace.push("Decision snapshot: HEAD/upstream/target plus content-aware tracked/index/untracked fingerprint captured");

        pendingDecisions.set(token, {
            checkout: prepared.checkout,
            runningVersion,
            targetVersion,
            currentHead: prepared.currentHead,
            targetCommit: prepared.targetCommit,
            remoteMain: prepared.remoteMain,
            fingerprint,
            summary,
            changes: prepared.changes,
            localCommitCount: commitCount,
            trace: [...trace],
            createdAt: now()
        });
        pruneDecisions();

        return {
            ok: false,
            status: "decision-required",
            phase: "decision",
            method: "decision-required",
            trace,
            message: "OrionQuests has local work that cannot be updated non-destructively. Choose Keep or Discard & update.",
            fromVersion: runningVersion,
            toVersion: targetVersion,
            fromCommit: prepared.currentHead,
            toCommit: prepared.targetCommit,
            decision: {
                token,
                summary,
                changes: prepared.changes,
                localCommitCount: commitCount
            }
        };
    }

    async function runManagedUpdate(
        runningVersion: string,
        targetVersion: string,
        operation: OrionUpdateOperation,
        expected?: OfficialPreflightExpectation
    ): Promise<OrionUpdateResult> {
        pruneDecisions();

        const checkoutStep = await prepareManagedCheckout(runningVersion, targetVersion, operation);
        if (checkoutStep.blocked) return checkoutStep.blocked;

        const targetStep = await fetchManagedTarget(checkoutStep.value!, runningVersion, targetVersion, operation);
        if (targetStep.blocked) return targetStep.blocked;

        const prepared = targetStep.value!;
        if(!matchesOfficialExpectation(expected,prepared.currentHead,"main",prepared.targetCommit)){
            operation.trace.push("Preflight expired: source branch, HEAD or target SHA changed");
            return {ok:false,status:"decision-stale",phase:"validate-target",method:"none",trace:operation.trace,message:"Preflight expired. Check for updates again before installing.",fromCommit:prepared.currentHead,toCommit:prepared.targetCommit};
        }
        const fastForward = await tryFastForwardUpdate(prepared, runningVersion, targetVersion, operation);
        if (fastForward) return fastForward;

        const rewrite = await tryRewriteRecovery(prepared, runningVersion, targetVersion, operation);
        if (rewrite) return rewrite;

        return createDecisionRequired(prepared, runningVersion, targetVersion, operation);
    }

    async function inspectCheckout(targetInput?: string, runningInput?: string, reporter?: UpdateProgressReporter): Promise<OrionUpdateResult> {
        const checks: PreflightCheck[]=[];
        let release:(()=>void)|null=null, checkout:string|undefined, branch:string|null|undefined, targetCommit:string|undefined;
        const refs:string[]=[];
        const add = (id: string, label: string, status: PreflightCheck["status"], detail: string) => {
            preflightCheck(checks,id,label,status,detail);
            reporter?.check(checks.find(check => check.id === id)!);
        };
        const result=(value:OrionUpdateResult):OrionUpdateResult=>({...value,preflight:{checks,branch,targetCommit}});
        let stage="environment";
        try {
            if(!await exists(join(config.vencordSrcDir,"package.json"))||!await exists(join(config.vencordSrcDir,"scripts","build","build.mjs")))throw Error("Vencord source/build entry point unavailable.");
            release=await tryAcquireVencordUpdate(config.vencordSrcDir);
            if(!release){add("transaction","Update transaction","fail","Busy");return result({ok:false,status:"busy",message:"Another managed update is running."});}
            add("transaction","Update transaction","pass","Available");
            reporter?.start("checkout");
            const [hostReady,recoveryReady,located]=await settleInspectionProbes([
                inspectBuildHost(config.vencordSrcDir,config.buildCommand,run,add,id=>reporter?.start(id)),
                targetInput===undefined?Promise.resolve(true):inspectRecoveryReadiness(config.vencordSrcDir,verifyVencordRuntimeDist,add,id=>reporter?.start(id)),
                locateManagedCheckout()
            ] as const);
            if(!hostReady)return result({ok:false,status:"failed",message:"Build environment checks failed."});
            if(located.blocked){add("checkout","Managed checkout","fail",located.blocked.message);return result(located.blocked);}
            checkout=located.checkout;
            const dir=checkout;
            add("checkout","Managed checkout","pass","Unique checkout and official origin verified");
            stage="index safety";reporter?.start("index");
            await assertIdleManagedCheckout((...args)=>gitText(dir,...args));
            add("index","Git operation / index","pass","No active operation or hidden entries");
            branch=await currentBranch(dir);
            add("branch","Current branch",branch==="main"?"pass":"fail",branch??"Detached HEAD");
            const head=await gitText(dir,"rev-parse","HEAD");
            add("head","HEAD SHA","pass",head);
            reporter?.start("work");
            const changes=await statusRows(dir);
            add("work","Local work",changes.length?"warning":"pass",changes.length?changes.length+" changed or untracked entries":"Clean");
            const version=sourceVersion(await readFile(join(dir,"index.tsx"),"utf8"));
            if(branch!=="main")return result({ok:false,status:"custom-checkout",phase:"preflight",method:"inspect",message:"OrionQuests managed updates require the checkout to stay on main.",fromCommit:head});
            if(!version)throw Error("Missing OrionQuests source version.");
            add("version","Source version","pass",version);
            if(runningInput&&version!==runningInput){add("loaded","Loaded version","fail","Restart or repair source/runtime mismatch");return result({ok:false,status:"source-mismatch",message:"Loaded OrionQuests version differs from source.",fromVersion:version});}
            if(runningInput)add("loaded","Loaded version","pass",version);
            add("signature","Release signature","na","Not required by Orion upstream");
            add("tag","Local release tag","na","Orion installs a verified commit, not a local release tag");
            if(targetInput!==undefined){
                stage="release eligibility";
                const target=normalizeOrionReleaseTag(targetInput);
                if(!target||(compareSemver(target,version)??0)<=0)throw Error("Invalid or non-upgrade release target.");
                add("upgrade","Release eligibility","pass",target);
                stage="release target";reporter?.start("target");
                const suffix=randomBytes(16).toString("hex");
                const tagRef="refs/orion-update/inspect-tag-"+suffix,mainRef="refs/orion-update/inspect-main-"+suffix;
                refs.push(tagRef,mainRef);
                await git(dir,"fetch","--atomic","--force","--no-tags","--refmap=","--no-write-fetch-head","origin","refs/tags/"+target+":"+tagRef,"refs/heads/main:"+mainRef);
                const validated=await validateFetchedTarget(dir,target,tagRef,head,version,mainRef);
                if(validated.blocked){add("target","Official release target","fail",validated.blocked.message);return result(validated.blocked);}
                targetCommit=validated.targetCommit;
                add("target","Official release SHA","pass",targetCommit);
                add("metadata","Release version metadata","pass",target);
                const forward=await isAncestor(dir,head,targetCommit);
                add("history","History / checkout strategy",forward?"pass":"warning",forward?"Forward history":"Recovery or local-work decision required");
                stage="ignored files";reporter?.start("ignored");
                await assertNoIgnoredTargetCollision(async(...args)=>(await git(dir,...args)).stdout,targetCommit);
                add("ignored","Ignored-file collisions","pass","None");
                if(!recoveryReady)return result({ok:false,status:"failed",message:"Runtime or recovery storage checks failed."});
                stage="checkout revalidation";reporter?.start("revalidate");
                if(await gitText(dir,"rev-parse","HEAD")!==head||await currentBranch(dir)!==branch||JSON.stringify(await statusRows(dir))!==JSON.stringify(changes))throw Error("Checkout changed during inspection.");
                await assertIdleManagedCheckout((...args)=>gitText(dir,...args));
                add("revalidate","Checkout revalidation","pass","Unchanged");
            }
            return result({ok:true,status:"ready",phase:"preflight",method:"inspect",message:changes.length?"OrionQuests is a managed official checkout. Local work will require Keep or Discard & update.":"OrionQuests is a managed official checkout and is ready for a safe update.",fromVersion:version,fromCommit:head,toCommit:targetCommit});
        } catch(error) {
            const failureId:Record<string,string>={"environment":"environment","official history":"history","index safety":"index","release eligibility":"upgrade","SSH signature":"signature","release metadata":"metadata","target history":"target","local tag":"tag","release target":"target","ignored files":"ignored","runtime snapshot":"runtime","checkout revalidation":"revalidate"};
            add(failureId[stage]??"failure",stage,"fail",diagnosticText(error));
            return result({ok:false,status:"failed",phase:"preflight",method:"inspect",message:"OrionQuests preflight failed: "+stage,diagnostic:diagnosticText(error)});
        } finally {
            try{if(checkout)for(const ref of refs)await git(checkout,"update-ref","-d",ref).catch(()=>undefined);}
            finally{release?.();}
        }
    }

    async function updateRelease(
        runningVersionInput: string,
        targetVersionInput: string,
        decision?: OrionUpdateDecisionRequest,
        expected?: OfficialPreflightExpectation,
        reporter?: UpdateProgressReporter
    ): Promise<OrionUpdateResult> {
        if (updateInFlight) {
            return {
                ok: false,
                status: "busy",
                phase: "preflight",
                method: "none",
                trace: ["Preflight: another OrionQuests managed update is already running"],
                message: "An OrionQuests update is already running."
            };
        }

        const runningVersion = normalizeOrionReleaseTag(runningVersionInput);
        const targetVersion = normalizeOrionReleaseTag(targetVersionInput);
        if (!runningVersion
            || !targetVersion
            || (compareSemver(targetVersion, runningVersion) ?? 0) <= 0) {
            return {
                ok: false,
                status: "invalid-version",
                phase: "preflight",
                method: "none",
                trace: ["Preflight: rejected invalid or non-upgrade release request"],
                message: "OrionQuests refused an invalid or non-upgrade release target."
            };
        }

        updateInFlight = true;
        let releaseTransaction: (() => void) | null = null;
        const operation: OrionUpdateOperation = {
            checkout: null,
            tagRef: null,
            phase: decision ? "decision" : "preflight",
            trace: [],
            distSnapshot: null,
            preserveDistSnapshot: false,
            reporter
        };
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
            if (decision !== undefined) {
                return await resolvePendingDecision(runningVersion, targetVersion, decision, operation);
            }
            return await runManagedUpdate(runningVersion, targetVersion, operation, expected);
        } catch (error) {
            operation.trace.push("Failure: update stopped during phase " + operation.phase);
            return {
                ok: false,
                status: "failed",
                phase: operation.phase,
                method: "unresolved",
                trace: operation.trace,
                message: "OrionQuests update failed during " + operation.phase + ".",
                fromVersion: runningVersion,
                toVersion: targetVersion,
                diagnostic: diagnosticText(error)
            };
        } finally {
            try {
                if (operation.checkout && operation.tagRef) {
                    await deleteRef(operation.checkout, operation.tagRef);
                }
                if (!operation.preserveDistSnapshot) await cleanupVencordDistSnapshot(operation.distSnapshot);
            } finally {
                releaseTransaction?.();
                updateInFlight = false;
            }
        }
    }

    return {
        inspectCheckout,
        updateRelease
    };
}
