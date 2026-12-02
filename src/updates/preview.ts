import type { ManagedReleaseUpdateResult, AvailableUpdateState } from "./managed";
import type { PreflightCheck } from "./preflight";
import type { UpdateProduct, UpdateSnapshot } from "./runtime";

const scenarios = ["pass", "warning", "dirty", "signature", "network", "beta", "snoozed", "skipped", "buildfail", "rollbackfail"] as const;
export type UpdatePreviewScenario = typeof scenarios[number];
export interface UpdatePreview {
    scenario: UpdatePreviewScenario;
    product: UpdateProduct;
}
export function parseUpdatePreview(value: unknown): UpdatePreview | null {
    if (typeof value !== "string") return null;
    const [scenario, product = "questui", extra] = value.split(":");
    if (extra !== undefined || !scenarios.some(item => item === scenario) || (product !== "questui" && product !== "orion")) return null;
    return { scenario: scenario as UpdatePreviewScenario, product };
}
const head = "1".repeat(40), target = "2".repeat(40), main = "3".repeat(40);
export function previewRelease({scenario, product}: UpdatePreview): AvailableUpdateState {
    const installed = product === "questui" ? "v1.6.0" : "v4.11.5";
    const next = product === "questui" ? "v1.6.1" : "v4.11.6";
    return {
        kind: "available", installed,
        release: { tagName: next + (scenario === "beta" ? "-beta1" : ""), name: "Simulated release (DEV PREVIEW)", htmlUrl: "", publishedAt: null, prerelease: scenario === "beta", draft: false },
        suppression: scenario === "snoozed" || scenario === "skipped" ? scenario : null, snoozeUntil: null
    };
}
export function previewSnapshot(real: UpdateSnapshot, preview: UpdatePreview): UpdateSnapshot {
    const health = { lastSuccessfulCheckAt: null, error: null };
    return { ...real, checking: false, checkedAt: null, automaticChecksEnabled: true,
        questUIHealth: health, orionHealth: health,
        questUI: preview.product === "questui" ? previewRelease(preview) : { kind: "up-to-date", installed: "v1.6.0" },
        orion: preview.product === "orion" ? previewRelease(preview) : { kind: "up-to-date", installed: "v4.11.6" }
    };
}
export function previewInspection({scenario, product}: UpdatePreview): ManagedReleaseUpdateResult {
    const wrongBranch = scenario === "warning", dirty = scenario === "dirty";
    const signatureFailed = scenario === "signature" && product === "questui";
    const networkFailed = scenario === "network";
    const blocked = dirty && product === "questui" || signatureFailed || networkFailed || wrongBranch && product === "orion";
    const checks: PreflightCheck[] = [];
    const add = (id: string, label: string, status: PreflightCheck["status"], detail: string) => checks.push({ id, label, status, detail });
    add("platform","Desktop platform","pass","Windows · x64 (simulated)");
    add("git","Git toolchain","pass","git 2.52.0 (simulated)");
    add("node","Build Node.js","pass","v24 (simulated)");
    add("writable","Source write access","pass","Available (simulated)");
    add("environment", "Vencord build environment", "pass", "Source and build entry point found");
    add("transaction", "Update transaction", "pass", "Available");
    add("checkout", "Managed checkout", "pass", "Official origin and repository root verified");
    add("git-context","Git execution context","pass","No inherited repository overrides (simulated)");
    add("index", "Git operation / index", "pass", "No active operation or hidden entries");
    add("branch", "Current branch", wrongBranch ? product === "orion" ? "fail" : "warning" : "pass", wrongBranch ? "feat/v1.6.0" : "main");
    add("head", "HEAD SHA", "pass", head);
    add("work", "Local work", dirty ? product === "questui" ? "fail" : "warning" : "pass", dirty ? "3 changed or untracked entries" : "Clean");
    add("history", "Official main history", networkFailed ? "not-run" : "pass", networkFailed ? "Not checked" : main);
    add("upgrade","Release eligibility","pass","Eligible release");
    add("version","Source version","pass",product==="questui"?"v1.6.0":"v4.11.5");
    add("loaded","Loaded/source version","pass","Matched");
    add("tag","Local release tag",product==="orion"?"na":"pass",product==="orion"?"Not installed by Orion updater":"No conflict");
    add("storage","Recovery storage","pass","Sufficient (simulated)");
    add("revalidate","Checkout revalidation","pass","Unchanged (simulated)");
    add("signature", "Release signature", product === "orion" ? "na" : networkFailed ? "not-run" : signatureFailed ? "fail" : "pass", product === "orion" ? "Not required by Orion upstream" : networkFailed ? "Not checked" : signatureFailed ? "Invalid SSH signature" : "Pinned signer verified");
    add("metadata", "Release metadata", signatureFailed || networkFailed ? "not-run" : "pass", signatureFailed || networkFailed ? "Not checked" : "Matched");
    add("target", "Target SHA", networkFailed ? "fail" : signatureFailed ? "not-run" : "pass", signatureFailed || networkFailed ? "Not checked" : target);
    add("ignored", "Ignored-file collisions", "pass", "None");
    add("runtime", "Existing Vencord runtime", "pass", "Required files and tree verified");
    return { ok: !blocked, status: blocked ? "failed" : "ready", message: "DEV PREVIEW: " + (blocked ? "Update blocked (simulated)." : "No real update will run."),
        fromCommit: head, preflight: { checks, branch: wrongBranch ? "feat/v1.6.0" : "main", targetCommit: blocked ? undefined : target } };
}
