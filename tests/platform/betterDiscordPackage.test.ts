import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { QUESTUI_VERSION } from "../../src/plugin/version";
import { QUESTUI_VERSION as legacy } from "../../version";
import { readFileSync } from "node:fs";
import { installVerifiedPackage, readBoundedPackage, replacePackageTransaction, validatePackage } from "../../src/platform/betterdiscord/packageInstaller";

const bytes = Buffer.from("/**\n * @name QuestUI\n * @version 1.6.2-preview.11\n */\n");
const signed = createHash("sha256").update(bytes).digest("hex") + "  QuestUI.plugin.js";
const tag = "v1.6.2-preview.11";
validatePackage(bytes, tag, signed);
assert.throws(() => validatePackage(bytes, tag, ""));
assert.throws(() => validatePackage(bytes, "v1.6.2", signed));
assert.throws(() => validatePackage(Buffer.concat([bytes, Buffer.from("1")]), tag, signed));
assert.equal(legacy, QUESTUI_VERSION);
const stable = Buffer.from(bytes.toString().replace(tag.slice(1), QUESTUI_VERSION.slice(1)));
validatePackage(stable, QUESTUI_VERSION, createHash("sha256").update(stable).digest("hex") + "  QuestUI.plugin.js");
if (process.env.QUESTUI_PACKAGE_TEST) {
    const artifact = readFileSync(process.env.QUESTUI_PACKAGE_TEST);
    const digest = createHash("sha256").update(artifact).digest("hex");
    validatePackage(artifact, QUESTUI_VERSION, digest + "  QuestUI.plugin.js");
    assert.throws(() => validatePackage(artifact, QUESTUI_VERSION, signed));
}
async function checkLocalPreflight() {
    const folder = await mkdtemp(join(tmpdir(), "questui-bd-preflight-"));
    const file = join(folder, "QuestUI.plugin.js");
    try {
        const install = (target: string, installed: string) =>
            installVerifiedPackage(folder, target, installed, new AbortController().signal, () => true);
        await writeFile(file, bytes);
        for (const target of [tag, "v1.5.0", "invalid"]) {
            await assert.rejects(install(target, tag), /Unexpected release/);
        }
        // Another installation replaced the active version after the update check.
        await assert.rejects(install("v1.6.2", "v1.6.1"), /Installed version changed/);
        assert.deepEqual(await readFile(file), bytes);
        assert.deepEqual(await readdir(folder), ["QuestUI.plugin.js"]);
    } finally {
        await rm(folder, { recursive: true, force: true });
    }
}

async function checkTransaction() {
    const folder = await mkdtemp(join(tmpdir(), "questui-bd-transaction-"));
    const file = join(folder, "QuestUI.plugin.js");
    const updated = Buffer.from(bytes.toString().replace(tag.slice(1), "1.6.2"));
    const external = Buffer.concat([bytes, Buffer.from("// external change")]);
    try {
        for (const scenario of ["changed", "cancelled", "owner", "download", "staged", "success"]) {
            await writeFile(file, bytes);
            let resolveDownload!: (data: Uint8Array) => void;
            let rejectDownload!: (error: Error) => void;
            let entered!: () => void;
            const acquisition = new Promise<Uint8Array>((resolve, reject) => { resolveDownload = resolve; rejectDownload = reject; });
            const started = new Promise<void>(resolve => { entered = resolve; });
            const abort = new AbortController();
            let active = true, checks = 0;
            const transaction = replacePackageTransaction(folder, tag, abort.signal, () => {
                checks++;
                // The third ownership check runs after writing the staged file.
                return active && !(scenario === "staged" && checks === 3);
            }, () => { entered(); return acquisition; });
            // Attach rejection handling before the acquisition is released.
            const result = scenario === "success" ? transaction : assert.rejects(transaction, /Update target changed|Download failed/);
            await started;
            if (scenario === "changed") await writeFile(file, external);
            if (scenario === "cancelled") abort.abort();
            if (scenario === "owner") active = false;
            if (scenario === "download") rejectDownload(new Error("Download failed"));
            else resolveDownload(updated);
            await result;
            const expected = scenario === "success" ? updated : scenario === "changed" ? external : bytes;
            assert.deepEqual(await readFile(file), expected, scenario);
            assert.deepEqual(await readdir(folder), ["QuestUI.plugin.js"], "Staging leak: " + scenario);
        }
    } finally { await rm(folder, { recursive: true, force: true }); }
}

async function checkDownloadLimit() {
    const size = 16 * 1024 * 1024;
    assert.deepEqual(await readBoundedPackage(new Response(bytes)), bytes);
    await assert.rejects(readBoundedPackage(new Response(bytes, { headers: { "content-length": String(size + 1) } })), /download failed/);
    let cancelled = false;
    let sent = false;
    const stream = new ReadableStream<Uint8Array>({
        pull(controller) {
            if (!sent) { sent = true; controller.enqueue(new Uint8Array(size)); }
            else controller.enqueue(new Uint8Array(1));
        },
        cancel() { cancelled = true; }
    });
    await assert.rejects(readBoundedPackage(new Response(stream)), /too large/);
    assert.equal(cancelled, true, "over-limit stream must be cancelled");
}

checkLocalPreflight().then(checkTransaction).then(checkDownloadLimit).then(() => console.log("BetterDiscord package integrity, version checks and in-flight transaction preservation PASS"))
    .catch(error => { console.error(error); process.exitCode = 1; });
