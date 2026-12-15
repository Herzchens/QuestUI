import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";

// Reporter-only instrumentation; fail closed when upstream anchors change.
const GUARD = "        if (!moduleMatches) {\n            continue;\n        }";
const MARKER = "        // Save the result from the previous patch so we can restore it in case a patch group fails.";

function instrumentTopBar(source) {
    const start = source.indexOf("function patchFactory(");
    if (start < 0 || source.split(GUARD).length !== 2 || source.split(MARKER).length !== 2 ||
        source.indexOf(GUARD) < start || source.indexOf(MARKER) < source.indexOf(GUARD)) {
        throw new Error("QuestUI reporter target instrumentation point not found");
    }
    const probe = [
        "        if (patch.plugin === \"QuestUI\" && String(patch.find).includes(\"data-window-chrome\")) {",
        "            const headerShape = originalFactoryCode.includes(\"leading:\")",
        "                && originalFactoryCode.includes(\"title:\")",
        "                && originalFactoryCode.includes(\"trailing:\")",
        "                && originalFactoryCode.includes(\"windowKey:\")",
        "                && originalFactoryCode.includes(\"growLeading:\");",
        "            console.log(\"[PUP_DEBUG]\", \"QUESTUI_TOPBAR_TARGET\", JSON.stringify({",
        "                moduleId: String(moduleId),",
        "                windowChrome: originalFactoryCode.includes(\"data-window-chrome\"),",
        "                headerShape",
        "            }));",
        "        }",
    ].join("\n");
    return source.replace(MARKER, probe + "\n\n" + MARKER);
}

function instrumentHome(source, pluginSource) {
    const matches = pluginSource.split("\n").filter(line => line.trim().startsWith("find: /") && line.includes("matchingQuestIds:"));
    if (matches.length !== 1) throw new Error("Quest Home find signature is ambiguous");
    const signature = matches[0].trim().slice("find: ".length).replace(/,$/, "");
    const listener = "function notifyFactoryListeners(moduleId: PropertyKey, factory: AnyModuleFactory) {";
    if (source.split(listener).length !== 2) throw new Error("Quest Home factory instrumentation point not found");
    source = source.replace(listener, [
      "const questHomeCandidateIds = new Set<string>();",
      listener,
      "    const identity = String(moduleId);",
      '    if (!questHomeCandidateIds.has(identity) && ' + signature + '.test(String(factory))) {',
      '        questHomeCandidateIds.add(identity);',
      '        console.log("[PUP_DEBUG]", "QUESTUI_HOME_CANDIDATE_ID", JSON.stringify({ moduleId: identity }));',
      "    }"
    ].join("\n"));
    const needle = "        // Save the result from the previous patch so we can restore it in case a patch group fails.";
    if (source.split(needle).length !== 2) throw new Error("Quest Home reporter instrumentation point not found");
    const probe = [
      '        if (patch.plugin === "QuestUI" && String(patch.find).includes("matchingQuestIds:")) {',
      '            const anchor = /children:\\[(?=[\\w$]+&&null!=[\\w$]+&&\\(0,[\\w$]+\\.jsx\\)\\([\\w$]+,\\{matchingQuestIds:[\\w$]+\\}\\))/g;',
      '            const anchorCount = [...originalFactoryCode.matchAll(anchor)].length;',
      '            const nativeLayout = /(?:backdrop:[\\s\\S]{0,250}?)?header:\\(0,[\\w$]+\\.jsx\\)\\([\\w$]+,\\{selectedTab:[\\s\\S]{0,2400}?banner:[\\s\\S]{0,2400}?children:\\[(?=[\\w$]+&&null!=[\\w$]+&&\\(0,[\\w$]+\\.jsx\\)\\([\\w$]+,\\{matchingQuestIds:[\\w$]+\\}\\))/.test(originalFactoryCode) && originalFactoryCode.includes("onSelectTab:");',
      '            console.log("[PUP_DEBUG]", "QUESTUI_HOME_TARGET", JSON.stringify({ moduleId: String(moduleId), anchorCount, nativeLayout }));',
      '        }',
      needle
    ].join("\n");
    source = source.replace(needle, probe);
    const returns = [...source.matchAll(/^    return patchedFactory(?: as PatchedModuleFactory)?;$/gm)];
    if (returns.length !== 1 || returns[0].index <= source.indexOf(needle)) throw new Error("Quest Home final patch instrumentation point not found");
    const finish = returns[0][0];
    source = source.replace(finish, [
      '    const questHomeOriginalCode = originalFactoryCode ?? String(originalFactory);',
      '    if (' + signature + '.test(questHomeOriginalCode)) {',
      '        const injected = patchedCode.split("renderQuestHomeSlot(").length - 1;',
      '        console.log("[PUP_DEBUG]", "QUESTUI_HOME_APPLIED", JSON.stringify({ moduleId: String(moduleId), injected, compiled: patchedFactory !== originalFactory, owner: patchedBy?.has("QuestUI") === true }));',
      '        if (injected !== 1) {',
      '            const anchor = /children:\\[(?=[\\w$]+&&null!=[\\w$]+&&\\(0,[\\w$]+\\.jsx\\)\\([\\w$]+,\\{matchingQuestIds:[\\w$]+\\}\\))/g;',
      '            const matches = [...questHomeOriginalCode.matchAll(anchor)];',
      '            const at = matches.length === 1 ? matches[0].index! : -1;',
      '            const excerpt = at < 0 ? null : questHomeOriginalCode.slice(Math.max(0, at - 2800), at + 1100);',
      '            const sectionOccurrences = [...questHomeOriginalCode.matchAll(/getSectionIdentifierForTargetedQuest:/g)].slice(0,8).map(match=>({at:match.index,excerpt:questHomeOriginalCode.slice(Math.max(0,match.index!-1600),match.index!+220)}));',
      '            console.log("[PUP_DEBUG]", "QUESTUI_HOME_MISMATCH", JSON.stringify({ moduleId: String(moduleId), anchorCount: matches.length, nativeLayoutExcerpt: excerpt, sectionOccurrences }));',
      '        }',
      '    }',
      finish
    ].join("\n"));
    return source;
}

function instrument(source, pluginSource) {
    source = source.replace(/\r\n/g, "\n");
    if (/QUESTUI_(?:TOPBAR_TARGET|HOME_(?:TARGET|APPLIED|CANDIDATE_ID))/.test(source)) throw new Error("QuestUI reporter instrumentation already present");
    return instrumentHome(instrumentTopBar(source), pluginSource);
}

function selfTest() {
    const plugin = "find: /selectedTab:.*matchingQuestIds:/,";
    const listener = "function notifyFactoryListeners(moduleId: PropertyKey, factory: AnyModuleFactory) {";
    for (const lazy of [false, true]) {
        const finish = lazy ? "    return patchedFactory;" : "    return patchedFactory as PatchedModuleFactory;";
        const source = [listener, "}", "function patchFactory(moduleId: PropertyKey, originalFactory: AnyModuleFactory) {",
            GUARD, ...(lazy ? ["        if (!patchedBy) {", "            patchedBy = new Set();", "        }"] : []), MARKER, finish, "}"].join("\n");
        const output = instrument(source, plugin);
        for (const label of ["TOPBAR_TARGET", "HOME_CANDIDATE_ID", "HOME_TARGET", "HOME_APPLIED", "HOME_MISMATCH"]) {
            assert.equal(output.split("QUESTUI_" + label).length, 2);
        }
        assert.ok(output.indexOf(GUARD) < output.indexOf("QUESTUI_TOPBAR_TARGET"));
        assert.ok(output.indexOf("QUESTUI_HOME_TARGET") < output.indexOf(MARKER));
        if (lazy) assert.ok(output.indexOf("patchedBy = new Set()") < output.indexOf("QUESTUI_TOPBAR_TARGET"));
        assert.ok(output.includes("originalFactoryCode ?? String(originalFactory)"));
        assert.ok(output.includes('patchedBy?.has("QuestUI") === true'));
        assert.ok(output.endsWith(finish + "\n}"));
        assert.throws(() => instrument(output, plugin), /already present/);
        for (const anchor of [GUARD, MARKER, listener, finish]) {
            assert.throws(() => instrument(source.replace(anchor, ""), plugin));
            assert.throws(() => instrument(source.replace(anchor, anchor + "\n" + anchor), plugin));
        }
        assert.throws(() => instrument(source, ""), /signature is ambiguous/);
    }
    console.log("QuestUI reporter instrumentation self-test - PASS");
}

if (process.argv[2] === "--self-test") {
    selfTest();
} else {
    const [webpackPath, pluginPath] = process.argv.slice(2);
    if (!webpackPath || !pluginPath) throw new Error("Usage: instrumentQuestUIReporter.mjs <patchWebpack.ts> <QuestUI index.tsx>");
    writeFileSync(webpackPath, instrument(readFileSync(webpackPath, "utf8"), readFileSync(pluginPath, "utf8")), "utf8");
}
