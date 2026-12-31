// Host-neutral rules for replacing a single-file plugin package.

export const PACKAGE_FILE = "QuestUI.plugin.js";
const limit = 16 * 1024 * 1024;

/** What a host must provide for its own installed package. Methods may be synchronous. */
export interface PackageFiles {
    /** False for links and anything else that is not the plugin file itself. */
    isRegularFile(): boolean | Promise<boolean>;
    read(): Uint8Array | Promise<Uint8Array>;
    /** Must create a new file on the same filesystem as the plugin. */
    writeStaged(bytes: Uint8Array): unknown;
    /** Renames the staged file over the plugin. */
    commitStaged(): unknown;
    /** Must succeed when nothing is staged. */
    discardStaged(): unknown;
}

export const packageVersion = (bytes: Uint8Array) =>
    new TextDecoder().decode(bytes.subarray(0, 1024)).split("*/")[0].match(/^ \* @version (\S+)/m)?.[1];

export async function validatePackage(bytes: Uint8Array, tag: string, message: string) {
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)));
    const digest = Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
    if (!message.split(/\r?\n/).includes(digest + "  " + PACKAGE_FILE)) throw new Error("Missing or mismatched signed package digest.");
    const header = new TextDecoder().decode(bytes.subarray(0, 1024)).split("*/")[0];
    if (!/^ \* @name QuestUI\s*$/m.test(header) || packageVersion(bytes) !== tag.slice(1)) throw new Error("Incorrect package metadata.");
}

/** Bound the actual downloaded bytes, independently of Content-Length. */
export async function readBoundedPackage(response: Response): Promise<Uint8Array> {
    if (!response.ok || Number(response.headers.get("content-length")) > limit || !response.body) throw new Error("Package download failed.");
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
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return bytes;
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, index) => byte === b[index]);

/** acquire must resolve only after the caller has authenticated the package.
 * Revalidation detects observed external changes before rename; it is not an OS-level compare-and-swap.
 */
export async function replacePackageTransaction(files: PackageFiles, installed: string, signal: AbortSignal,
    current: () => boolean, acquire: () => Promise<Uint8Array>) {
    function assertCurrent() {
        if (signal.aborted || !current()) throw new Error("Update target changed.");
    }
    assertCurrent();
    if (!await files.isRegularFile()) throw new Error("Expected a regular plugin file.");
    const previous = await files.read();
    if (packageVersion(previous) !== installed.slice(1)) throw new Error("Installed version changed.");
    const bytes = await acquire();
    assertCurrent();
    if (bytes.length === 0 || bytes.length > limit) throw new Error("Invalid package size.");
    try {
        await files.writeStaged(bytes);
        if (!await files.isRegularFile() || !sameBytes(await files.read(), previous)) throw new Error("Update target changed.");
        assertCurrent();
        await files.commitStaged();
    } finally { await files.discardStaged(); }
}
