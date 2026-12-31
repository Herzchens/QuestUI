// BetterDiscord host for the signed package updater. Only BetterDiscord's restricted fs and path are available,
// and release assets carry no CORS headers, so they are downloaded through BdApi.Net.
import { existsSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from "fs";
import { join } from "path";

import { compareSemver, parseSemver } from "../../updates/logic";
import { PACKAGE_FILE, PackageFiles, replacePackageTransaction } from "../../updates/package/install";
import { fetchSignedPackage, PackageNetwork } from "../../updates/package/release";

function pluginFiles(folder: string): PackageFiles {
    const path = join(folder, PACKAGE_FILE);
    // Not *.plugin.js, so BetterDiscord never loads a half-written package.
    const staged = path + ".update";
    return {
        // BetterDiscord's lstat follows links, so compare the resolved path instead.
        isRegularFile: () => statSync(path).isFile()
            && realpathSync(path).toLowerCase() === join(realpathSync(folder), PACKAGE_FILE).toLowerCase(),
        // A null encoding returns bytes; BetterDiscord's default is UTF-8 text.
        read: () => readFileSync(path, null),
        writeStaged(bytes) {
            // Left behind only if Discord exited mid-update.
            if (existsSync(staged)) unlinkSync(staged);
            writeFileSync(staged, bytes, { flag: "wx" });
        },
        commitStaged: () => renameSync(staged, path),
        discardStaged() { if (existsSync(staged)) unlinkSync(staged); }
    };
}

const betterDiscordNetwork: PackageNetwork = {
    async json(url, signal) {
        const response = await fetch(url, { credentials: "omit", redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) });
        if (!response.ok) throw new Error("GitHub request failed with status " + response.status + ".");
        return response.json();
    },
    download: (url, signal) => (globalThis as any).BdApi.Net.fetch(url,
        { timeout: 60000, signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]) })
};

export async function installVerifiedPackage(folder: string, tag: string, installed: string, signal: AbortSignal,
    current: () => boolean, net = betterDiscordNetwork, publicKey?: string) {
    if (!/^v[0-9A-Za-z.-]+$/.test(tag) || !parseSemver(tag) || (compareSemver(tag, installed) ?? 0) <= 0) throw new Error("Unexpected release.");
    await replacePackageTransaction(pluginFiles(folder), installed, signal, current,
        () => fetchSignedPackage(tag, net, signal, publicKey));
}
