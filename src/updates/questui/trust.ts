export const OFFICIAL_REPO = "https://github.com/herzchens/questui";
export const SIGNER_PRINCIPAL = "166841132+Herzchens@users.noreply.github.com";
export const SIGNER_PUBLIC_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMwKdHjkKqlWReNnF5Hz6GmWWCkZqx9sNklZuAeMPiRD";

export async function verifySignedTag(gitText: (...args: string[]) => Promise<string>, tag: string, ref: string, allowedSignersPath: string) {
    const objectType = await gitText("cat-file", "-t", ref);
    if (objectType !== "tag") throw new Error("Release ref is not a signed annotated tag.");

    const declaredTag = await gitText("for-each-ref", "--format=%(tag)", ref);
    if (declaredTag !== tag) throw new Error("Release tag name does not match the requested version.");

    await gitText(
        "-c", "gpg.format=ssh",
        "-c", `gpg.ssh.allowedSignersFile=${allowedSignersPath}`,
        "verify-tag", ref
    );

    const object = await gitText("rev-parse", ref);
    const commit = await gitText("rev-parse", `${ref}^{}`);
    const commitType = await gitText("cat-file", "-t", commit);
    if (commitType !== "commit") throw new Error("Release tag does not peel to a commit.");

    return { tag, ref, object, commit };
}
