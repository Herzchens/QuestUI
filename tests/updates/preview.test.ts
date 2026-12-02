import assert from "node:assert/strict";
import { parseUpdatePreview, previewInspection, previewRelease, previewSnapshot } from "../../src/updates/preview";
import type { UpdateSnapshot } from "../../src/updates/runtime";
for (const value of ["pass", "warning", "dirty", "signature", "network", "beta", "snoozed", "skipped"]) {
    const preview = parseUpdatePreview(value)!;
    assert.ok(preview);
    assert.equal(preview.product,"questui");
    const state=previewRelease(preview);
    assert.equal(state.release.htmlUrl,"");
    assert.equal(state.release.prerelease,value==="beta");
    assert.equal(previewInspection(preview).ok,!["dirty","signature","network"].includes(value));
}
assert.equal(parseUpdatePreview("invalid"),null);
assert.equal(parseUpdatePreview("pass:unknown"),null);
assert.equal(parseUpdatePreview("pass:orion:extra"),null);
assert.equal(previewInspection(parseUpdatePreview("signature:orion")!).preflight?.checks.find(c=>c.id==="signature")?.status,"na");
assert.equal(previewInspection(parseUpdatePreview("warning:orion")!).ok,false);
assert.equal(previewInspection(parseUpdatePreview("dirty:orion")!).ok,true);
const health={lastSuccessfulCheckAt:null,error:null};
const real:UpdateSnapshot={checking:false,checkedAt:null,automaticChecksEnabled:false,questUIHealth:health,orionHealth:health,questUI:{kind:"idle",installed:"v1.6.0"},orion:{kind:"not-installed",installed:null}};
const rendered=previewSnapshot(real,parseUpdatePreview("beta:orion")!);
assert.equal(rendered.orion.kind,"available");
assert.equal(real.orion.kind,"not-installed");
assert.equal(real.questUI.kind,"idle");
console.log("Dev update preview fixture isolation PASS");
