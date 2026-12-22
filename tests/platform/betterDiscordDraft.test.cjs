const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createHash } = require("node:crypto");
const { prepareDraft } = require("../../scripts/prepareBetterDiscordDraft.cjs");

const data = Buffer.from("/**\n * @name QuestUI\n * @version 1.6.2\n */\n");
const source = 'export const QUESTUI_VERSION = "v1.6.2";\n';
const sha = "a".repeat(40);
const digest = createHash("sha256").update(data).digest("hex");
const tag = "v1.6.2";
function fixture(options = {}) {
    const writes = [];
    const github = { rest: {
        git: {
            async listMatchingRefs() { return { data: options.refs ?? [] }; },
            async getRef() { return { data: { object: { sha: options.main ?? sha } } }; }
        },
        repos: {
            listReleases() { throw Error("use pagination"); },
            async createRelease(args) {
                writes.push(["create", args]);
                return { data: { ...args, ...options.release, id: 7, html_url: "https://example.invalid/draft" } };
            },
            async uploadReleaseAsset(args) {
                writes.push(["upload", args]);
                if (options.uploadError) throw Error("Upload failed");
                return { data: { state: "uploaded", name: args.name, size: args.data.length, digest: "sha256:" + digest, ...options.asset } };
            }
        }
    }, paginate: { async *iterator() { yield { data: [] }; yield { data: options.releases ?? [] }; } } };
    return { writes, run: () => prepareDraft({ github, data, canonical: source, legacy: source,
        context: { ref: "refs/heads/main", sha, repo: { owner: "fixture", repo: "fixture" } }, ...options.input }) };
}

test("draft uses the exact verified package bytes, version and commit", async () => {
    const { writes, run } = fixture();
    const result = await run();
    assert.equal(result.line, digest + "  QuestUI.plugin.js");
    assert.equal(writes.length, 2);
    assert.equal(writes[0][1].draft, true);
    assert.equal(writes[0][1].target_commitish, sha);
    assert.equal(writes[0][1].tag_name, tag);
    assert.equal(writes[1][1].data, data);
    assert.equal(writes[1][1].release_id, 7);
});
for (const [label, options, error] of [
    ["wrong branch", { input: { context: { ref: "refs/heads/dev", sha } } }, /main/],
    ["changed main", { main: "b".repeat(40) }, /Main changed/],
    ["existing tag", { refs: [{ ref: "refs/tags/" + tag }] }, /Tag already exists/],
    ["existing release on later page", { releases: [{ tag_name: tag }] }, /existing release/],
    ["mismatched source version", { input: { legacy: source.replace("1.6.2", "1.6.1") } }, /versions disagree/],
    ["mismatched package metadata", { input: { data: Buffer.from(data.toString().replace("1.6.2", "1.6.1")) } }, /metadata/],
    ["oversized package", { input: { data: Buffer.alloc(16 * 1024 * 1024 + 1) } }, /size/]
]) {
    test(label + " fails before any mutation", async () => {
        const { writes, run } = fixture(options);
        await assert.rejects(run(), error);
        assert.deepEqual(writes, []);
    });
}
for (const [label, options, error, count] of [
    ["wrong draft target", { release: { target_commitish: "b".repeat(40) } }, /draft target/, 1],
    ["wrong draft tag", { release: { tag_name: "v1.6.3" } }, /draft target/, 1],
    ["upload failed", { uploadError: true }, /Upload failed/, 2],
    ["wrong asset digest", { asset: { digest: "sha256:bad" } }, /Asset verification/, 2],
    ["wrong asset size", { asset: { size: 0 } }, /Asset verification/, 2]
]) {
    test(label + " stops without further mutations", async () => {
        const { writes, run } = fixture(options);
        await assert.rejects(run(), error);
        assert.equal(writes.length, count);
    });
}
