import { execFile } from "child_process";
import { createHash } from "crypto";
import { lstat, mkdtemp, readFile, rename, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { promisify } from "util";
import { assertSafeGitExecutionEnvironment } from "../../updates/checkoutSafety";
import { OFFICIAL_REPO, SIGNER_PRINCIPAL, SIGNER_PUBLIC_KEY, verifySignedTag } from "../../updates/questui/trust";
import { compareSemver, parseSemver } from "../../updates/logic";

const file = "QuestUI.plugin.js";
const limit = 16 * 1024 * 1024;
export function validatePackage(bytes: Uint8Array, tag: string, message: string) {
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (!message.split(/\r?\n/).includes(digest + "  " + file)) throw new Error("Missing or mismatched signed package digest.");
    const header = new TextDecoder().decode(bytes.subarray(0, 1024)).split("*/")[0];
    if (!/^ \* @name QuestUI\s*$/m.test(header) || header.match(/^ \* @version (\S+)/m)?.[1] !== tag.slice(1)) throw new Error("Incorrect package metadata.");
}

/** Bound the actual downloaded bytes, independently of Content-Length. */
export async function readBoundedPackage(response: Response): Promise<Buffer> {
    if (!response.ok || Number(response.headers.get("content-length")) > limit || !response.body) throw new Error("Package download failed.");
    // Enforce the byte limit even when Content-Length is absent or inaccurate.
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > limit) {
                await reader.cancel();
                throw new Error("Package too large.");
            }
            chunks.push(value);
        }
    } finally { reader.releaseLock(); }
    return Buffer.concat(chunks, size);
}

/** Transaction boundary shared by the verified installer and deterministic filesystem tests.
 * acquire must resolve only after the caller has authenticated the package.
 * Revalidation detects observed external changes before rename; it is not an OS-level compare-and-swap.
 */
export async function replacePackageTransaction(folder: string, installed: string, signal: AbortSignal,
    current: () => boolean, acquire: () => Promise<Uint8Array>) {
    function assertCurrent() {
        if (signal.aborted || !current()) throw new Error("Update target changed.");
    }
    assertCurrent();
    const path = join(folder, file);
    if (!(await lstat(path)).isFile()) throw new Error("Expected a regular plugin file.");
    const previous = await readFile(path);
    if (previous.subarray(0, 1024).toString().match(/^ \* @version (\S+)/m)?.[1] !== installed.slice(1)) throw new Error("Installed version changed.");
    const bytes = await acquire();
    assertCurrent();
    if (bytes.length === 0 || bytes.length > limit) throw new Error("Invalid package size.");
    const stage = await mkdtemp(join(folder, ".questui-"));
    try {
        const staged = join(stage, "update.tmp");
        await writeFile(staged, bytes, { flag: "wx" });
        if (!(await lstat(path)).isFile() || !(await readFile(path)).equals(previous)) throw new Error("Update target changed.");
        assertCurrent();
        await rename(staged, path);
    } finally { await rm(stage, { recursive: true, force: true }); }
}

export async function installVerifiedPackage(folder: string, tag: string, installed: string, signal: AbortSignal, current: () => boolean) {
    assertSafeGitExecutionEnvironment();
    if (!/^v[0-9A-Za-z.-]+$/.test(tag) || !parseSemver(tag) || (compareSemver(tag, installed) ?? 0) <= 0) throw new Error("Unexpected release.");
    await replacePackageTransaction(folder, installed, signal, current, async () => {
        const cwd = await mkdtemp(join(tmpdir(), "questui-tag-"));
        const git = async (...args: string[]) => (await promisify(execFile)("git", args, {
            cwd, signal, timeout: 30000, windowsHide: true, encoding: "utf8",
            env: { ...process.env, GIT_NO_REPLACE_OBJECTS: "1", GIT_TERMINAL_PROMPT: "0" }
        })).stdout.trim();
        try {
            const allowed = join(cwd, "allowed_signers");
            await writeFile(allowed, SIGNER_PRINCIPAL + " " + SIGNER_PUBLIC_KEY + "\n");
            await git("init", "--bare", "--quiet");
            const ref = "refs/tags/" + tag;
            await git("fetch", "--depth=1", "--no-tags", "--filter=blob:none", OFFICIAL_REPO, ref + ":" + ref);
            const verified = await verifySignedTag(git, tag, ref, allowed);
            const message = await git("cat-file", "tag", verified.object);
            const response = await fetch(OFFICIAL_REPO + "/releases/download/" + tag + "/" + file,
                { credentials: "omit", signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) });
            const bytes = await readBoundedPackage(response);
            validatePackage(bytes, tag, message);
            return bytes;
        } finally { await rm(cwd, { recursive: true, force: true }); }
    });
}
