// Host-neutral SSHSIG (Ed25519) verification with WebCrypto, for hosts that cannot run git or ssh-keygen.
// Format: https://github.com/openssh/openssh-portable/blob/master/PROTOCOL.sshsig

const encoder = new TextEncoder();
const invalid = () => new Error("Invalid release tag signature.");

const fromBase64 = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0));

function reader(data: Uint8Array) {
    let offset = 0;
    function take(length: number) {
        if (offset + length > data.length) throw invalid();
        return data.subarray(offset, offset += length);
    }
    const uint32 = () => take(4).reduce((value, byte) => value * 256 + byte, 0);
    return {
        take,
        uint32,
        string: () => take(uint32()),
        end() { if (offset !== data.length) throw invalid(); }
    };
}

function join(...parts: Uint8Array[]) {
    const joined = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        joined.set(part, offset);
        offset += part.length;
    }
    return joined;
}

function sshString(data: Uint8Array) {
    const length = new Uint8Array(4);
    new DataView(length.buffer).setUint32(0, data.length);
    return join(length, data);
}

const text = (data: Uint8Array) => new TextDecoder().decode(data);
const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, index) => byte === b[index]);

/** Throws unless the armored signature over payload was made by exactly this "ssh-ed25519 AAAA..." key for git. */
export async function verifySshSignature(payload: string, armored: string, publicKey: string): Promise<void> {
    const match = /^-----BEGIN SSH SIGNATURE-----\s+([A-Za-z0-9+/=\s]+?)\s+-----END SSH SIGNATURE-----\s*$/.exec(armored);
    if (!match) throw invalid();
    const pinned = fromBase64(publicKey.split(" ")[1]);
    const envelope = reader(fromBase64(match[1].replace(/\s/g, "")));
    if (text(envelope.take(6)) !== "SSHSIG" || envelope.uint32() !== 1) throw invalid();
    const signer = envelope.string();
    const namespace = envelope.string();
    const reserved = envelope.string();
    const hashName = envelope.string();
    const signature = reader(envelope.string());
    envelope.end();
    const hash = { sha256: "SHA-256", sha512: "SHA-512" }[text(hashName)];
    if (!equal(signer, pinned) || text(namespace) !== "git" || !hash) throw invalid();

    const signatureType = text(signature.string());
    const signatureBytes = signature.string();
    signature.end();
    const keyBlob = reader(pinned);
    const keyType = text(keyBlob.string());
    const keyBytes = keyBlob.string();
    keyBlob.end();
    if (signatureType !== "ssh-ed25519" || keyType !== "ssh-ed25519") throw invalid();

    const digest = new Uint8Array(await crypto.subtle.digest(hash, encoder.encode(payload)));
    const signed = join(encoder.encode("SSHSIG"), sshString(namespace), sshString(reserved), sshString(hashName), sshString(digest));
    const key = await crypto.subtle.importKey("raw", new Uint8Array(keyBytes), { name: "Ed25519" }, false, ["verify"]);
    if (!await crypto.subtle.verify({ name: "Ed25519" }, key, new Uint8Array(signatureBytes), signed)) throw invalid();
}
