import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, KeyObject, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { installVerifiedPackage } from "../../src/platform/betterdiscord/packageInstaller";
import { readBoundedPackage, replacePackageTransaction, validatePackage } from "../../src/updates/package/install";
import { fetchSignedPackage } from "../../src/updates/package/release";
import { verifySshSignature } from "../../src/updates/package/signature";
import { SIGNER_PUBLIC_KEY } from "../../src/updates/questui/trust";
import { QUESTUI_VERSION } from "../../src/plugin/version";
import { QUESTUI_VERSION as legacy } from "../../version";

const tag = "v99.0.0";
const packageFor = (version: string) => Buffer.from("/**\n * @name QuestUI\n * @version " + version + "\n */\n");
const bytes = packageFor("99.0.0");
const digestLine = (data: Uint8Array) => createHash("sha256").update(data).digest("hex") + "  QuestUI.plugin.js";
assert.equal(legacy, QUESTUI_VERSION);

// SSHSIG encoder for test keys. Format: openssh PROTOCOL.sshsig.
const str = (value: string | Buffer) => {
    const data = Buffer.from(value);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, data]);
};
function makeSigner() {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
    const blob = Buffer.concat([str("ssh-ed25519"), str(raw)]);
    return { privateKey, blob, line: "ssh-ed25519 " + blob.toString("base64") };
}
function sshSign(payload: string, signer: { privateKey: KeyObject; blob: Buffer; }, namespace = "git") {
    const hash = createHash("sha512").update(payload).digest();
    const signed = Buffer.concat([Buffer.from("SSHSIG"), str(namespace), str(""), str("sha512"), str(hash)]);
    const signature = Buffer.concat([str("ssh-ed25519"), str(sign(null, signed, signer.privateKey))]);
    const version = Buffer.from([0, 0, 0, 1]);
    const armored = Buffer.concat([Buffer.from("SSHSIG"), version, str(signer.blob), str(namespace), str(""), str("sha512"), str(signature)]);
    return "-----BEGIN SSH SIGNATURE-----\n" + armored.toString("base64").replace(/.{70}/g, "$&\n") + "\n-----END SSH SIGNATURE-----\n";
}

const signer = makeSigner();
const tagPayload = (name: string, message: string, type = "commit") =>
    "object " + "a".repeat(40) + "\ntype " + type + "\ntag " + name + "\ntagger T <t@example.invalid> 0 +0000\n\n" + message + "\n";

/** A real signature made by the maintainer's ssh-keygen for the published v1.6.2 tag. */
async function checkPublishedSignature() {
    const payload = "object 84e8fbeace7b0c531cf2a50fe7ed6f09fe688567\ntype commit\ntag v1.6.2\ntagger Itztli Herzchen <166841132+Herzchens@users.noreply.github.com> 1798094504 +0700\n\nQuestUI v1.6.2\n\nff159a0659c50e6dfbde1aed7118462735474ea147b427e15d7fabf747efc027  QuestUI.plugin.js\n";
    const signature = "-----BEGIN SSH SIGNATURE-----\nU1NIU0lHAAAAAQAAADMAAAALc3NoLWVkMjU1MTkAAAAgzAp0eOQqqVZF42cXkfPoaZZYKR\nmrH2w2SVm4B4w+JEMAAAADZ2l0AAAAAAAAAAZzaGE1MTIAAABTAAAAC3NzaC1lZDI1NTE5\nAAAAQNGOZZXnzcDVSWauBO0dBTTsR+zlwUhnokknpi3MEfH0y8Saq2Eiq27h/5z4icj0JP\nBmMTiRTlG2Ly+BYGSdjgo=\n-----END SSH SIGNATURE-----\n";
    await verifySshSignature(payload, signature, SIGNER_PUBLIC_KEY);
    await assert.rejects(verifySshSignature(payload.replace("ff159a", "ff159b"), signature, SIGNER_PUBLIC_KEY), /signature/i);
    await assert.rejects(verifySshSignature(payload, signature, signer.line), /signature/i);
    await assert.rejects(verifySshSignature(payload, sshSign(payload, signer), SIGNER_PUBLIC_KEY), /signature/i);
    await verifySshSignature(payload, sshSign(payload, signer), signer.line);
    await assert.rejects(verifySshSignature(payload, sshSign(payload, signer, "file"), signer.line), /signature/i);
    for (const broken of ["", "-----BEGIN SSH SIGNATURE-----\nAAAA\n-----END SSH SIGNATURE-----\n", "not armored"]) {
        await assert.rejects(verifySshSignature(payload, broken, signer.line), /signature/i);
    }
}

function release(options: { payload?: string; signature?: string; refType?: string; asset?: Uint8Array; } = {}) {
    const payload = options.payload ?? tagPayload(tag, "QuestUI\n\n" + digestLine(bytes));
    const calls: string[] = [];
    const net = {
        async json(url: string) {
            calls.push(url);
            if (url.endsWith("/git/ref/tags/" + tag)) return { ref: "refs/tags/" + tag, object: { type: options.refType ?? "tag", sha: "b".repeat(40) } };
            assert.ok(url.endsWith("/git/tags/" + "b".repeat(40)), url);
            // GitHub's own verdict and unsigned JSON fields must carry no authority.
            return { tag, message: digestLine(Buffer.from("attacker")), verification: { verified: true, payload, signature: options.signature ?? sshSign(payload, signer) } };
        },
        async download(url: string) {
            calls.push(url);
            assert.equal(url, "https://github.com/herzchens/questui/releases/download/" + tag + "/QuestUI.plugin.js");
            return new Response(new Uint8Array(options.asset ?? bytes));
        }
    };
    return { net, calls, acquire: () => fetchSignedPackage(tag, net, new AbortController().signal, signer.line) };
}

async function checkSignedRelease() {
    assert.deepEqual(Buffer.from(await release().acquire()), bytes);
    const rejected: [Parameters<typeof release>[0], RegExp][] = [
        [{ refType: "commit" }, /annotated/],
        [{ signature: sshSign("other", signer) }, /signature/i],
        [{ payload: tagPayload("v98.0.0", digestLine(bytes)) }, /tag name/i],
        [{ payload: tagPayload(tag, digestLine(bytes), "tree") }, /commit/i],
        [{ payload: tagPayload(tag, "no digest") }, /digest/],
        [{ asset: Buffer.concat([bytes, Buffer.from("x")]) }, /digest/]
    ];
    for (const [options, error] of rejected) await assert.rejects(release(options).acquire(), error);
    // A rejected tag must never reach the download.
    const unsigned = release({ signature: "" });
    await assert.rejects(unsigned.acquire());
    assert.equal(unsigned.calls.some(url => url.includes("/releases/download/")), false);
}

async function checkValidation() {
    const signed = digestLine(bytes);
    await validatePackage(bytes, tag, signed);
    await assert.rejects(validatePackage(bytes, tag, ""));
    await assert.rejects(validatePackage(bytes, "v99.0.1", signed));
    await assert.rejects(validatePackage(Buffer.concat([bytes, Buffer.from("1")]), tag, signed));
    if (process.env.QUESTUI_PACKAGE_TEST) {
        const artifact = readFileSync(process.env.QUESTUI_PACKAGE_TEST);
        await validatePackage(artifact, QUESTUI_VERSION, digestLine(artifact));
        await assert.rejects(validatePackage(artifact, QUESTUI_VERSION, signed));
    }
}

async function withPlugin(run: (folder: string, file: string) => Promise<void>) {
    const folder = await mkdtemp(join(tmpdir(), "questui-bd-"));
    try { await run(folder, join(folder, "QuestUI.plugin.js")); }
    finally { await rm(folder, { recursive: true, force: true }); }
}

/** The BetterDiscord host adapter against a real filesystem, with only the network faked. */
async function checkHostInstall() {
    const installed = "v98.0.0";
    const previous = packageFor("98.0.0");
    await withPlugin(async (folder, file) => {
        await writeFile(file, previous);
        const { net } = release();
        const install = (target: string, from = installed) =>
            installVerifiedPackage(folder, target, from, new AbortController().signal, () => true, net, signer.line);
        for (const target of [installed, "v1.5.0", "invalid", "v99.0.0/../x"]) await assert.rejects(install(target), /Unexpected release/);
        await assert.rejects(install(tag, "v97.0.0"), /Installed version changed/);
        assert.deepEqual(await readFile(file), previous);
        await install(tag);
        assert.deepEqual(await readFile(file), bytes);
        assert.deepEqual(await readdir(folder), ["QuestUI.plugin.js"]);
    });
    // A linked plugin file must not be replaced. Directory junctions work without elevation.
    await withPlugin(async (folder, file) => {
        const target = join(folder, "target");
        await mkdir(target);
        await symlink(target, file, "junction");
        await assert.rejects(installVerifiedPackage(folder, tag, installed, new AbortController().signal, () => true, release().net, signer.line), /regular plugin file/);
        assert.deepEqual(await readdir(target), []);
    });
}

async function checkTransaction() {
    const installed = "v98.0.0";
    const previous = packageFor("98.0.0");
    const external = Buffer.concat([previous, Buffer.from("// external change")]);
    for (const scenario of ["changed", "cancelled", "owner", "download", "staged", "success"]) {
        await withPlugin(async (folder, file) => {
            await writeFile(file, previous);
            let resolveDownload!: (data: Uint8Array) => void;
            let rejectDownload!: (error: Error) => void;
            let entered!: () => void;
            const acquisition = new Promise<Uint8Array>((resolve, reject) => { resolveDownload = resolve; rejectDownload = reject; });
            const started = new Promise<void>(resolve => { entered = resolve; });
            const abort = new AbortController();
            let active = true, checks = 0;
            const files = {
                isRegularFile: async () => true,
                read: () => readFile(file),
                writeStaged: (data: Uint8Array) => writeFile(file + ".update", data, { flag: "wx" }),
                commitStaged: async () => { await writeFile(file, await readFile(file + ".update")); await rm(file + ".update"); },
                discardStaged: () => rm(file + ".update", { force: true })
            };
            const transaction = replacePackageTransaction(files, installed, abort.signal, () => {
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
            else resolveDownload(bytes);
            await result;
            const expected = scenario === "success" ? bytes : scenario === "changed" ? external : previous;
            assert.deepEqual(await readFile(file), expected, scenario);
            assert.deepEqual(await readdir(folder), ["QuestUI.plugin.js"], "Staging leak: " + scenario);
        });
    }
}

async function checkDownloadLimit() {
    const size = 16 * 1024 * 1024;
    assert.deepEqual(Buffer.from(await readBoundedPackage(new Response(bytes))), bytes);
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

checkPublishedSignature().then(checkSignedRelease).then(checkValidation).then(checkHostInstall).then(checkTransaction).then(checkDownloadLimit)
    .then(() => console.log("BetterDiscord signed package verification, installation and transaction preservation PASS"))
    .catch(error => { console.error(error); process.exitCode = 1; });
