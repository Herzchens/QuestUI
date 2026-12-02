import assert from "node:assert/strict";

import {
    assessClaimResponse,
    assessEnrollResponse,
    isExplicitRewardCodeConfig,
    isQuestVerificationError,
    questActionDiagnostics,
    selectClaimTarget
} from "../../src/quests/actions/responses";

assert.equal(assessEnrollResponse({ type: "success" }), "success");
assert.equal(assessEnrollResponse({ type: "captcha_failed" }), "verification");
assert.equal(assessEnrollResponse({ type: "previous_in_flight_request" }), "in-flight");
assert.equal(assessEnrollResponse({ type: "unknown_error" }), "failure");
assert.equal(assessEnrollResponse({ type: "future_result" }), "invalid");
assert.equal(assessEnrollResponse(null), "invalid");

assert.deepEqual(selectClaimTarget(undefined), { platform: 0, location: 25 });
assert.deepEqual(selectClaimTarget({ rewards: [], platforms: [] }), { platform: 0, location: 25 });
assert.deepEqual(selectClaimTarget({ rewards: [{ type: 4 }], platforms: [1, 2] }), { platform: 0, location: 11 });
assert.deepEqual(selectClaimTarget({ rewards: [{ type: 2 }], platforms: [3] }), { platform: 3, location: 11 });
assert.equal(selectClaimTarget({ rewards: [{ type: 2 }], platforms: [3, 4] }), null);
assert.equal(selectClaimTarget({ rewards: [{ type: 2 }], platforms: [] }), null);
assert.deepEqual(selectClaimTarget({ rewards: [{ type: 2 }, { type: 3 }], platforms: [4] }), { platform: 0, location: 11 });
assert.deepEqual(selectClaimTarget({ rewards: [{ type: 2 }, { type: 5 }], platforms: [4] }), { platform: 0, location: 11 });
assert.equal(selectClaimTarget({ rewards: [{ type: 99 }], platforms: [0] }), null);
assert.equal(selectClaimTarget({ rewards: [{ type: 4 }], platforms: [5] }), null);
assert.equal(selectClaimTarget({ rewards: "unexpected", platforms: [] }), null);
assert.equal(selectClaimTarget({ rewards: [{ type: 4 }], platforms: "desktop" }), null);

assert.equal(isExplicitRewardCodeConfig(undefined), false);
assert.equal(isExplicitRewardCodeConfig({ rewards: [], platforms: [] }), false);
assert.equal(isExplicitRewardCodeConfig({ rewards: [{ type: 1 }], platforms: [] }), true);
assert.equal(isExplicitRewardCodeConfig({ rewards: [{ type: 1 }, { type: 1 }], platforms: [] }), true);
assert.equal(isExplicitRewardCodeConfig({ rewards: [{ type: 1 }, { type: 2 }], platforms: [3] }), false);
assert.equal(isExplicitRewardCodeConfig({ rewards: [{ type: 2 }], platforms: [3] }), false);
assert.equal(isExplicitRewardCodeConfig({ rewards: [{ type: 4 }], platforms: [] }), false);
assert.equal(isExplicitRewardCodeConfig({ rewards: [{ type: 99 }], platforms: [] }), false);

assert.equal(assessClaimResponse({ status: 200, body: { claimed_at: "2026-08-17T12:00:00Z", errors: [] } }), "success");
assert.equal(assessClaimResponse({ body: { user_status: { claimed_at: "2026-08-17T12:00:00Z" }, errors: [] } }), "success");
assert.equal(assessClaimResponse({ status: "202", body: { errors: [] } }), "pending");
assert.equal(assessClaimResponse({ body: { errors: [{ message: "nope" }] } }), "reward-errors");
assert.equal(assessClaimResponse({ status: 409, body: { claimed_at: "2026-08-17T12:00:00Z", errors: [] } }), "invalid");
assert.equal(assessClaimResponse({ response: { statusCode: 500, body: { errors: [] } } }), "invalid");
assert.equal(assessClaimResponse({ body: {} }), "invalid");
assert.equal(assessClaimResponse(null), "invalid");

const captchaCancel = new Error("cancelled");
captchaCancel.name = "CaptchaCancelError";
assert.equal(isQuestVerificationError(captchaCancel), true);
assert.equal(isQuestVerificationError({ body: { captcha_key: ["required"] } }), true);
assert.equal(isQuestVerificationError({ captchaFields: { captcha_sitekey: "site" } }), true);
assert.equal(isQuestVerificationError(new Error("ordinary")), false);

console.log("QuestUI quest-action logic tests - PASS");

import { questRateLimit } from "../../src/quests/actions/responses";
assert.deepEqual(questRateLimit({status:429,body:{retry_after:2.5}}),{retryAfterMs:2500});
assert.deepEqual(questRateLimit({response:{status:429,headers:{"Retry-After":"4"},data:{retry_after:2}}}),{retryAfterMs:4000});
assert.deepEqual(questRateLimit({status:429,body:{retry_after:-1}}),{retryAfterMs:null});
assert.equal(questRateLimit({message:"rate limited",status:400}),null);
assert.equal(questRateLimit({body:{retry_after:2}}),null);

assert.deepEqual(questActionDiagnostics({ status: 404, body: { code: 10008, token: "synthetic" } }), { httpStatus: 404, upstreamCode: 10008 });
assert.deepEqual(questActionDiagnostics({ response: { statusCode: "429", data: { code: "20028" } } }), { httpStatus: 429, upstreamCode: 20028 });
assert.deepEqual(questActionDiagnostics({ body: { code: "not-a-numeric-code" }, status: 999 }), { httpStatus: null, upstreamCode: null });
assert.deepEqual(questActionDiagnostics(new Error("Unknown Message")), { httpStatus: null, upstreamCode: null });
assert.deepEqual(questActionDiagnostics({ get status() { throw Error("bad status"); }, body: { code: 10008 } }), { httpStatus: null, upstreamCode: 10008 });
assert.deepEqual(questActionDiagnostics({ status: 403, get body() { throw Error("bad body"); } }), { httpStatus: 403, upstreamCode: null });
