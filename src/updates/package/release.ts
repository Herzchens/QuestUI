// Host-neutral retrieval of a release package authenticated by the maintainer's signed tag.

import { OFFICIAL_REPO, SIGNER_PUBLIC_KEY } from "../questui/trust";
import { PACKAGE_FILE, readBoundedPackage, validatePackage } from "./install";
import { verifySshSignature } from "./signature";

const api = "https://api.github.com/repos/Herzchens/QuestUI/git/";

export interface PackageNetwork {
    json(url: string, signal: AbortSignal): Promise<any>;
    /** Must follow GitHub's cross-origin redirect to the release asset. */
    download(url: string, signal: AbortSignal): Promise<Response>;
}

/** Only the signed payload is trusted. GitHub's other fields and its verification verdict are ignored. */
export async function fetchSignedPackage(tag: string, net: PackageNetwork, signal: AbortSignal, publicKey = SIGNER_PUBLIC_KEY) {
    const ref = await net.json(api + "ref/tags/" + tag, signal);
    if (ref?.object?.type !== "tag" || !/^[0-9a-f]{40}$/.test(ref.object.sha)) throw new Error("Release ref is not a signed annotated tag.");
    const { verification } = await net.json(api + "tags/" + ref.object.sha, signal) ?? {};
    const payload: unknown = verification?.payload;
    if (typeof payload !== "string" || typeof verification?.signature !== "string") throw new Error("Release tag is not signed.");
    await verifySshSignature(payload, verification.signature, publicKey);

    const headers = payload.split("\n\n")[0].split("\n");
    if (!headers.includes("tag " + tag)) throw new Error("Release tag name does not match the requested version.");
    if (!headers.includes("type commit")) throw new Error("Release tag does not point to a commit.");

    const response = await net.download(OFFICIAL_REPO + "/releases/download/" + tag + "/" + PACKAGE_FILE, signal);
    const bytes = await readBoundedPackage(response);
    await validatePackage(bytes, tag, payload);
    return bytes;
}
