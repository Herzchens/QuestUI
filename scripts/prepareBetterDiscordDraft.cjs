const { createHash } = require("node:crypto");
const name = "QuestUI.plugin.js";
const limit = 16 * 1024 * 1024;

function versionOf(source) {
    const matches = [...source.matchAll(/^export const QUESTUI_VERSION = "v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)";\r?$/gm)];
    if (matches.length !== 1) throw Error("Invalid source version metadata");
    return matches[0][1];
}

/** Only prepares a draft. The maintainer must sign the exact commit and digest separately. */
async function prepareDraft({ github, context, data, canonical, legacy }) {
    if (context.ref !== "refs/heads/main" || !/^[0-9a-f]{40}$/.test(context.sha)) throw Error("Release target must be main");
    const version = versionOf(canonical);
    if (versionOf(legacy) !== version) throw Error("Source versions disagree");
    if (!Buffer.isBuffer(data) || !data.length || data.length > limit) throw Error("Invalid package size");
    const header = data.subarray(0, 1024).toString().split("*/")[0];
    if (!/^\/\*\*/.test(header) || header.match(/@name\b/g)?.length !== 1 ||
        header.match(/@version\b/g)?.length !== 1 || !/^ \* @name QuestUI\r?$/m.test(header) ||
        header.match(/^ \* @version (\S+)\r?$/m)?.[1] !== version) throw Error("Invalid QuestUI metadata");
    const { repo, sha } = context;
    const tag = "v" + version;
    const digest = createHash("sha256").update(data).digest("hex");
    const line = digest + "  " + name;
    const title = "QuestUI " + tag;
    const api = github.rest.repos;
    const refs = await github.rest.git.listMatchingRefs({ ...repo, ref: "tags/" + tag });
    if (refs.data.some(r => r.ref === "refs/tags/" + tag)) throw Error("Tag already exists: " + tag);
    for await (const { data: page } of github.paginate.iterator(api.listReleases, { ...repo, per_page: 100 })) {
        if (page.some(r => r.tag_name === tag || r.name === title)) throw Error("Review the existing release or draft for " + tag);
    }
    const { data: main } = await github.rest.git.getRef({ ...repo, ref: "heads/main" });
    if (main.object?.sha !== sha) throw Error("Main changed during compatibility testing");
    const { data: release } = await api.createRelease({
        ...repo, name: title, tag_name: tag, target_commitish: sha,
        draft: true, prerelease: version.includes("-"),
        body: ["BetterDiscord plugin for Discord Stable, PTB and Canary", "", "Source commit: " + sha, "", "~~~", line, "~~~"].join("\n")
    });
    if (!release.draft || release.tag_name !== tag || release.target_commitish !== sha) throw Error("Unexpected draft target");
    const { data: asset } = await api.uploadReleaseAsset({
        ...repo, release_id: release.id, name, data,
        headers: { "content-type": "application/javascript", "content-length": data.length }
    });
    if (asset.state !== "uploaded" || asset.name !== name || asset.size !== data.length || asset.digest !== "sha256:" + digest)
        throw Error("Asset verification failed. Inspect the draft before retrying.");
    return { title, url: release.html_url, line };
}

module.exports = { prepareDraft };
