import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const REQUIRED_SECTIONS = ["Bad Patches", "Bad Webpack Finds", "Bad Starts", "Discord Errors", "Ignored Discord Errors"];
const PATCH_PLUGINS = ["QuestUI", "GameActivityToggle"];
// One entry per Discord webpack lookup QuestUI makes. Vencord PluginManager/Commands API
// lookups are normal imports and do not belong in this reporter list.
const WEBPACK_FIND_SIGNATURES = [
    'proxyLazyWebpack("QuestStore", "QuestsStore")',
    'findStore("VirtualCurrencyStore")',
    'findByCode("\\"M7.5 21.7a8.95")',
    'findComponentByCode(".HEADER_BAR_BADGE_BOTTOM,", "position:\\"bottom\\"")',
    'findComponentByCode("renderBadgeCount", "disableColor")',
    'findByCode("heartbeat?.lastBeatAt", "updatedAt", "eventName", "includeTaskTypes")',
    'findByCode("completedRatioDisplay", "roundingMode:\\"floor\\"", "completedRatio")',
    'findByCode("\\"game_tile\\"", "\\"quest_bar_hero\\"", "\\"video_player_thumbnail\\"")',
    'findComponentByCode("shouldUseThemeColor", "customSize", "loading")',
    'findByCode("VIRTUAL_CURRENCY_BALANCE_FETCH", "VIRTUAL_CURRENCY_BALANCE_FETCH_SUCCESS", "VIRTUAL_CURRENCY_USER_BALANCE")',
    'findByCode("QUESTS_ENROLL_BEGIN", "QUESTS_ENROLL_SUCCESS", "QUESTS_ENROLL_FAILURE", "previous_in_flight_request")',
    'mapMangledModule("QUESTS_CLAIM_REWARD_BEGIN,QUESTS_CLAIM_REWARD_SUCCESS,QUESTS_CLAIM_REWARD_FAILURE,traffic_metadata_sealed"',
    'findByCode("QUESTS_FETCH_CURRENT_QUESTS_BEGIN")',
    'findByCode("QUESTS_FETCH_REWARD_CODE_BEGIN", "QUESTS_FETCH_REWARD_CODE_SUCCESS", "QUESTS_FETCH_REWARD_CODE_FAILURE")',
    'findByCode("hasVerifiedEmailOrPhone", "CLAIM_REWARD", "sourceQuestContent")',
    'findByCode("videoSessionId", "sourceQuestContentCTA", "skipEnrollmentCheck")',
    'findByCode("launchInGameActivity:", "applicationId:")',
    'findStore("StorefrontProductStore")',
    'findByCode("canUseMoreQuestOrbs", "XBOX_GAME_PASS", "isFractionalPremiumWithNoStandardSub")',
    'findByProps("getBadges")'
];

function extractSection(report, name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = report.match(new RegExp(`^## ${escaped}\\s*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m"));
    return match?.[1] ?? null;
}

function analyzeReport(report, stderr = "", reporterExitCode = 0, requireTopBarTarget = false, requireHomeTarget = false, expectedChannel = undefined) {
    const problems = [];
    const warnings = [];

    if (!report.trim()) problems.push("report is empty");
    const header = report.match(/^# Vencord Report( \(Canary\))?[ \t]*\r?$/m);
    if (!header) problems.push("report header is missing");
    const reportChannel = header?.[1] ? "canary" : "stable";
    if (expectedChannel !== undefined && expectedChannel !== reportChannel) {
        problems.push("report channel does not match the requested Discord channel");
    }
    const prefix = (expectedChannel ?? reportChannel).toUpperCase() + " --- ";
    const evidenceLines = [];
    for (const line of stderr.split(/\r?\n/)) {
        if (!/QUESTUI_(?:TOPBAR_TARGET|HOME_(?:TARGET|CANDIDATE_ID|APPLIED|MISMATCH))\b/.test(line)) continue;
        if (!line.startsWith(prefix)) {
            problems.push("QuestUI reporter evidence has an unexpected Discord channel");
        } else {
            evidenceLines.push(line);
        }
    }

    const sections = new Map();
    for (const name of REQUIRED_SECTIONS) {
        const section = extractSection(report, name);
        if (section == null) problems.push(`required section is missing: ${name}`);
        else sections.set(name, section);
    }

    const badPatches = sections.get("Bad Patches") ?? "";
    const badStarts = sections.get("Bad Starts") ?? "";
    const badWebpackFinds = sections.get("Bad Webpack Finds") ?? "";

    for (const plugin of PATCH_PLUGINS) {
        if (new RegExp(`^- ${plugin}(?: \\(|\\s*$)`, "m").test(badPatches)) {
            problems.push(`${plugin} appears in Bad Patches`);
        }
        if (new RegExp(`^- ${plugin}(?:\\s*$|\\s)`, "m").test(badStarts)) {
            problems.push(`${plugin} appears in Bad Starts`);
        }
    }

    for (const signature of WEBPACK_FIND_SIGNATURES) {
        if (badWebpackFinds.includes(signature)) {
            problems.push(`QuestUI webpack lookup failed: ${signature}`);
        }
    }

    const fatalPatterns = [
        /A fatal error occurred:/i,
        /Missing environment variable CHROMIUM_BIN/i,
        /No Chromium binary found/i,
        /TimeoutError/i,
        /TargetCloseError/i,
        /net::ERR_/i
    ];
    for (const pattern of fatalPatterns) {
        if (pattern.test(stderr)) problems.push(`reporter infrastructure failure matched ${pattern}`);
    }

    if (requireTopBarTarget) {
        const ids = new Set();
        for (const line of evidenceLines) {
            if (!line.includes("QUESTUI_TOPBAR_TARGET")) continue;
            try {
                const match = line.match(/QUESTUI_TOPBAR_TARGET (\{.*\})$/);
                if (!match) throw Error("missing payload");
                const payload = JSON.parse(match[1]);
                if (typeof payload.moduleId !== "string" || !payload.moduleId.trim()) throw Error("missing module ID");
                ids.add(payload.moduleId);
                if (payload.windowChrome !== true || payload.headerShape !== true) {
                    problems.push("QuestUI top-bar patch targeted a non-window-chrome module");
                }
            } catch {
                problems.push("QuestUI top-bar target identity was malformed");
            }
        }
        if (!ids.size) problems.push("QuestUI top-bar target identity was not observed");
        else if (ids.size !== 1) problems.push("Expected exactly one QuestUI top-bar target module");
    }

    if (requireHomeTarget) {
        const targets = new Map(), candidates = new Set(), applied = new Set();
        for (const line of evidenceLines) {
            if (line.includes("QUESTUI_HOME_MISMATCH")) {
                problems.push("Quest Home patch mismatch was reported");
                continue;
            }
            const extra = line.match(/(?:STABLE|CANARY) --- QUESTUI_HOME_(CANDIDATE_ID|APPLIED) (\{.*\})$/);
            if (!extra && /QUESTUI_HOME_(?:CANDIDATE_ID|APPLIED)\b/.test(line)) {
                problems.push("Quest Home candidate/application evidence malformed");
            }
            if (extra) {
                try {
                    const payload = JSON.parse(extra[2]);
                    if (typeof payload.moduleId !== "string" || !payload.moduleId.trim()) throw Error("missing module ID");
                    if (extra[1] === "CANDIDATE_ID") candidates.add(payload.moduleId);
                    else {
                        if (payload.injected !== 1 || payload.compiled !== true || payload.owner !== true) {
                            problems.push("Quest Home patch was not compiled exactly once by QuestUI");
                        }
                        applied.add(payload.moduleId);
                    }
                } catch { problems.push("Quest Home candidate/application evidence malformed"); }
            }
            const match = line.match(/(?:STABLE|CANARY) --- QUESTUI_HOME_TARGET (\{.*\})$/);
            if (!match) {
                if (line.includes("QUESTUI_HOME_TARGET")) problems.push("Quest Home target identity malformed");
                continue;
            }
            try {
                const payload = JSON.parse(match[1]);
                if (typeof payload.moduleId !== "string" || !payload.moduleId.trim() || payload.nativeLayout !== true || payload.anchorCount !== 1) {
                    problems.push("Quest Home patch target shape or anchor count invalid");
                }
                targets.set(payload.moduleId, payload);
            } catch { problems.push("Quest Home target identity malformed"); }
        }
        if (targets.size !== 1) problems.push("Expected exactly one Quest Home target module, got " + targets.size);
        if (candidates.size !== 1 || applied.size !== 1 || [...targets.keys()].some(id => !candidates.has(id) || !applied.has(id))) {
            problems.push("Quest Home candidate, target and compiled patch identity must agree exactly once");
        }
    }

    if (reporterExitCode !== 0 && problems.length === 0) {
        // Vencord also reports slow patches on stderr only and sets exitCode=1.
        const reportedFailures = [badPatches, badStarts, badWebpackFinds].some(section => /^- /m.test(section));
        const slowPatches = stderr.split(/\r?\n/).filter(line => line.startsWith(prefix) && /WebpackPatcher: Patch by .+? took [\d.]+?ms \(Module id is .+?\): /.test(line));
        if (reporterExitCode !== 1 || (!reportedFailures && !slowPatches.length)) {
            problems.push(`reporter exited with ${reporterExitCode} without a recognized nonfatal failure`);
        } else if (slowPatches.some(line => /Patch by (?:QuestUI|GameActivityToggle) took /.test(line))) {
            warnings.push("QuestUI or GameActivityToggle reported a slow patch; review reporter timing");
        } else {
            warnings.push(`reporter exited with ${reporterExitCode}, but only unrelated Vencord failures were found`);
        }
    }

    return { problems, warnings };
}

function completeReport({ badPatches = "", badWebpackFinds = "", badStarts = "", canary = false } = {}) {
    return `# Vencord Report${canary ? " (Canary)" : ""}\n\n## Bad Patches\n${badPatches}\n## Bad Webpack Finds\n${badWebpackFinds}\n## Bad Starts\n${badStarts}\n## Discord Errors\n\n## Ignored Discord Errors\n`;
}

function runSelfTest() {
    assert.deepEqual(analyzeReport(completeReport()), { problems: [], warnings: [] });
    assert.match(analyzeReport(completeReport({ badPatches: "- QuestUI (had no effect)\n" }), "", 1).problems.join("\n"), /QuestUI appears in Bad Patches/);
    assert.match(analyzeReport(completeReport({ badPatches: "- GameActivityToggle (had no effect)\n" }), "", 1).problems.join("\n"), /GameActivityToggle appears in Bad Patches/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nproxyLazyWebpack("QuestStore", "QuestsStore")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindStore("VirtualCurrencyStore")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindComponentByCode(".HEADER_BAR_BADGE_BOTTOM,", "position:\\"bottom\\"")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindByCode("heartbeat?.lastBeatAt", "updatedAt", "eventName", "includeTaskTypes")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindByCode("completedRatioDisplay", "roundingMode:\\"floor\\"", "completedRatio")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindByCode("\\"game_tile\\"", "\\"quest_bar_hero\\"", "\\"video_player_thumbnail\\"")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindComponentByCode("shouldUseThemeColor", "customSize", "loading")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindByCode("VIRTUAL_CURRENCY_BALANCE_FETCH", "VIRTUAL_CURRENCY_BALANCE_FETCH_SUCCESS", "VIRTUAL_CURRENCY_USER_BALANCE")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindByCode("QUESTS_ENROLL_BEGIN", "QUESTS_ENROLL_SUCCESS", "QUESTS_ENROLL_FAILURE", "previous_in_flight_request")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nmapMangledModule("QUESTS_CLAIM_REWARD_BEGIN,QUESTS_CLAIM_REWARD_SUCCESS,QUESTS_CLAIM_REWARD_FAILURE,traffic_metadata_sealed", {\n\tclaimQuestReward: function isNativeClaimQuestRewardExport(candidate) {...\n})\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindByCode("QUESTS_FETCH_CURRENT_QUESTS_BEGIN")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindByCode("QUESTS_FETCH_REWARD_CODE_BEGIN", "QUESTS_FETCH_REWARD_CODE_SUCCESS", "QUESTS_FETCH_REWARD_CODE_FAILURE")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindByCode("hasVerifiedEmailOrPhone", "CLAIM_REWARD", "sourceQuestContent")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindStore("StorefrontProductStore")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindByCode("canUseMoreQuestOrbs", "XBOX_GAME_PASS", "isFractionalPremiumWithNoStandardSub")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.match(analyzeReport(completeReport({ badWebpackFinds: '- ```\nfindByProps("getBadges")\n```\n' }), "", 1).problems.join("\n"), /QuestUI webpack lookup failed/);
    assert.deepEqual(analyzeReport(completeReport({ badPatches: "- SomeOtherPlugin (had no effect)\n" }), "", 1), {
        problems: [],
        warnings: ["reporter exited with 1, but only unrelated Vencord failures were found"]
    });
    assert.ok(analyzeReport("not a report").problems.length > 0);
    assert.ok(analyzeReport(completeReport(), "TimeoutError: timed out", 1).problems.length > 0);
    const validTopBarTarget = 'STABLE --- QUESTUI_TOPBAR_TARGET {"moduleId":"71855","windowChrome":true,"headerShape":true}';
    assert.deepEqual(analyzeReport(completeReport(), validTopBarTarget, 0, true), { problems: [], warnings: [] });
    assert.match(
        analyzeReport(completeReport(), "", 0, true).problems.join("\n"),
        /top-bar target identity was not observed/
    );
    assert.match(
        analyzeReport(
            completeReport({ canary: true }),
            'CANARY --- QUESTUI_TOPBAR_TARGET {"moduleId":"696208","windowChrome":false,"headerShape":false}',
            0,
            true
        ).problems.join("\n"),
        /targeted a non-window-chrome module/
    );
    const home = [
        'STABLE --- QUESTUI_HOME_TARGET {"moduleId":"example","anchorCount":1,"nativeLayout":true}',
        'STABLE --- QUESTUI_HOME_CANDIDATE_ID {"moduleId":"example"}',
        'STABLE --- QUESTUI_HOME_APPLIED {"moduleId":"example","injected":1,"compiled":true,"owner":true}'
    ].join("\n");
    assert.deepEqual(analyzeReport(completeReport(), home, 0, false, true).problems, []);
    assert.ok(analyzeReport(completeReport(), "", 0, false, true).problems.length);
    assert.ok(analyzeReport(completeReport(), home.replace('"anchorCount":1','"anchorCount":2'), 0, false, true).problems.length);
    assert.ok(analyzeReport(completeReport(), home.replace('"nativeLayout":true','"nativeLayout":false'), 0, false, true).problems.length);
    assert.ok(analyzeReport(completeReport(), home+"\n"+home.replace('"example"','"other"'), 0, false, true).problems.length);
    assert.ok(analyzeReport(completeReport(), home.replace('"compiled":true','"compiled":false'), 0, false, true).problems.length);
    assert.ok(analyzeReport(completeReport(), home.replace('"injected":1','"injected":2'), 0, false, true).problems.length);
    assert.ok(analyzeReport(completeReport(), home+'\nSTABLE --- QUESTUI_HOME_CANDIDATE_ID {"moduleId":"other"}', 0, false, true).problems.length);
    assert.ok(analyzeReport(completeReport(), "", 137).problems.length);
    assert.ok(analyzeReport(completeReport(), "", 1).problems.length);
    assert.ok(analyzeReport(completeReport().split("## Discord Errors")[0]).problems.length);
    assert.ok(analyzeReport(completeReport({ canary: true }), "", 0, false, false, "stable").problems.length);
    assert.ok(analyzeReport(completeReport({ canary: true }), home, 0, false, true).problems.length);
    assert.deepEqual(analyzeReport(completeReport({ canary: true }), home.replaceAll("STABLE ---", "CANARY ---"), 0, false, true, "canary").problems, []);
    assert.ok(analyzeReport(completeReport(), validTopBarTarget + "\n" + validTopBarTarget.replace("71855", "99999"), 0, true).problems.length);
    assert.ok(analyzeReport(completeReport(), validTopBarTarget + "\n" + validTopBarTarget.replace('"windowChrome":true', '"windowChrome":false'), 0, true).problems.length);
    assert.ok(analyzeReport(completeReport(), validTopBarTarget.replace('"71855"', '""'), 0, true).problems.length);
    assert.deepEqual(analyzeReport(completeReport(), validTopBarTarget + "\n" + validTopBarTarget, 0, true).problems, []);
    assert.ok(analyzeReport(completeReport(), home + "\nSTABLE --- QUESTUI_HOME_APPLIED invalid", 0, false, true).problems.length);
    assert.ok(analyzeReport(completeReport(), home + '\nSTABLE --- QUESTUI_HOME_MISMATCH {"moduleId":"example"}', 0, false, true).problems.length);
    assert.deepEqual(analyzeReport(completeReport(), "STABLE --- WebpackPatcher: Patch by SomeOtherPlugin took 8.1ms (Module id is 123): /foo/", 1).problems, []);
    console.log("checkQuestUIReporter self-test - PASS");
}

if (process.argv[2] === "--self-test") {
    runSelfTest();
    process.exit(0);
}

const [reportPath, stderrPath, exitCodeText, ...flags] = process.argv.slice(2);
if (!reportPath || !stderrPath || exitCodeText == null) {
    console.error("Usage: node checkQuestUIReporter.mjs <report.md> <stderr.log> <reporter-exit-code> [--require-topbar-target] [--require-quest-home-target] [--expected-channel=stable|canary]");
    process.exit(2);
}

let report;
let stderr;
try {
    report = readFileSync(reportPath, "utf8");
    stderr = readFileSync(stderrPath, "utf8");
} catch (error) {
    console.error(`Unable to read reporter output: ${error.message}`);
    process.exit(2);
}

const reporterExitCode = Number(exitCodeText);
if (!/^\d+$/.test(exitCodeText) || !Number.isSafeInteger(reporterExitCode)) {
    console.error(`Invalid reporter exit code: ${exitCodeText}`);
    process.exit(2);
}

const channelFlags = flags.filter(flag => flag.startsWith("--expected-channel="));
const expectedChannel = channelFlags[0]?.slice("--expected-channel=".length);
if (channelFlags.length > 1 || (expectedChannel !== undefined && expectedChannel !== "stable" && expectedChannel !== "canary")) {
    console.error("Invalid expected Discord channel");
    process.exit(2);
}

const { problems, warnings } = analyzeReport(
    report,
    stderr,
    reporterExitCode,
    flags.includes("--require-topbar-target"),
    flags.includes("--require-quest-home-target"),
    expectedChannel
);
for (const warning of warnings) console.warn(`WARNING: ${warning}`);
if (problems.length) {
    for (const problem of problems) console.error(`ERROR: ${problem}`);
    process.exit(1);
}

console.log("QuestUI Patch Reporter checks - PASS");
