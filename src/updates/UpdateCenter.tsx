import { relaunch } from "@utils/native";
import { plugins } from "@api/PluginManager";
import { openPluginModal } from "@components/settings";
import { Popout, useEffect, useRef, useState } from "@webpack/common";

import { checkForUpdates, getInstalledRelease, getUpdateSnapshot, subscribeUpdateState, type PluginUpdateState, type UpdateProduct, type UpdateSnapshot } from "./runtime";
import { installReleasePackage, managedNative as Native, runManagedReleaseUpdate, runOrionUpdateDecision, recordOfficialPreflight, saveSkippedUpdate, saveUpdateReminder, toastFailure, type AvailableUpdateState, type ManagedReleaseUpdateResult, type UpdatePendingAction } from "./managed";
import { UpdateCenterIcon, UpdateProductStatus, availableUpdate, combinedAvailabilityCopy, formatCompactTimestamp, healthForProduct, productLabel, safeOpenRelease, updateProductTone, visibleReleaseVersion, visibleUpdate } from "./status";
import { pushDashboardNotice } from "../dashboard/notifications";
import { useSurfaceThemeClassName } from "../themes/runtime";
import { useEffectiveReducedMotion } from "../graphics/runtime";
import { versionChannelClass } from "./channel";
import { isCurrentAccountSession, type AccountSession } from "../plugin/accountSession";
import { createPreflightCache } from "./preflightCache";
import { useAccountAppearance } from "../plugin/appearance";
import { parseUpdatePreview, previewInspection, previewSnapshot, type UpdatePreview } from "./preview";
import { PreflightPanel, InstallationPanel } from "./PreflightPanel";
import { useUpdateProgress } from "./useUpdateProgress";
import { groupedPreflight, installationPhases, type UpdateProgressSnapshot } from "./preflight";

function useUpdateSnapshot(): UpdateSnapshot {
    const [, setRevision] = useState(0);
    useEffect(() => subscribeUpdateState(() => setRevision(value => value + 1)), []);
    return getUpdateSnapshot();
}

let lastDashboardUpdateNoticeSignature = "";
const preflightCache = createPreflightCache<AccountSession, UpdateProduct, ManagedReleaseUpdateResult>();

const UPDATE_REPOSITORY_URLS: Record<UpdateProduct, string> = {
    questui: "https://github.com/Herzchens/QuestUI",
    orion: "https://github.com/nyxxbit/discord-quest-completer"
};

function openUpdateRepository(product: UpdateProduct): void {
    const url = UPDATE_REPOSITORY_URLS[product];
    if (IS_WEB) {
        window.open(url, "_blank", "noopener,noreferrer");
        return;
    }
    VencordNative.native.openExternal(url);
}

function GitHubIcon() {
    return (
        <svg className="quest-ui-update-github-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path
                fill="currentColor"
                d="M12 2C6.48 2 2 6.58 2 12.23c0 4.52 2.87 8.35 6.84 9.7.5.1.68-.22.68-.49 0-.24-.01-1.05-.02-1.9-2.78.62-3.37-1.2-3.37-1.2-.46-1.18-1.11-1.5-1.11-1.5-.91-.64.07-.63.07-.63 1 .08 1.53 1.06 1.53 1.06.9 1.56 2.35 1.11 2.92.85.09-.67.35-1.11.64-1.37-2.22-.26-4.56-1.14-4.56-5.06 0-1.12.39-2.03 1.03-2.75-.1-.26-.45-1.3.1-2.71 0 0 .84-.28 2.75 1.05A9.4 9.4 0 0 1 12 6.93a9.3 9.3 0 0 1 2.5.35c1.91-1.33 2.75-1.05 2.75-1.05.55 1.41.2 2.45.1 2.71.64.72 1.03 1.63 1.03 2.75 0 3.93-2.34 4.8-4.57 5.05.36.32.68.95.68 1.92 0 1.39-.01 2.5-.01 2.84 0 .27.18.6.69.49A10.25 10.25 0 0 0 22 12.23C22 6.58 17.52 2 12 2Z"
            />
        </svg>
    );
}

function UpdateStateIcon({ kind }: { kind: "current" | "available" | "error" | "checking" | "muted"; }) {
    if (kind === "current") {
        return (
            <svg className="quest-ui-terminal-update-current-glyph" viewBox="0 0 16 16" aria-hidden="true">
                <path d="m3.3 8.2 2.8 2.8 6.6-6.6" />
            </svg>
        );
    }
    if (kind === "available") {
        return (
            <svg className="quest-ui-terminal-update-available-glyph" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 12V4M4.8 7.2 8 4l3.2 3.2" />
            </svg>
        );
    }
    if (kind === "error") {
        return (
            <svg className="quest-ui-terminal-update-error-glyph" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 4.2v4.7M8 11.8v.1" />
            </svg>
        );
    }
    if (kind === "checking") {
        return (
            <svg className="quest-ui-update-check-spinner" viewBox="0 0 16 16" aria-hidden="true">
                <circle className="quest-ui-update-check-spinner-track" cx="8" cy="8" r="5.2" />
                <path className="quest-ui-update-check-spinner-arc" d="M8 2.8a5.2 5.2 0 0 1 5.2 5.2" />
            </svg>
        );
    }
    return <span aria-hidden="true">•</span>;
}

function ExternalLinkIcon() {
    return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M6.2 3.3H3.8a1.5 1.5 0 0 0-1.5 1.5v7.4a1.5 1.5 0 0 0 1.5 1.5h7.4a1.5 1.5 0 0 0 1.5-1.5V9.8" />
            <path d="M9 2.3h4.7V7M13.5 2.5 7.7 8.3" />
        </svg>
    );
}

function latestSuccessfulCheck(snapshot: UpdateSnapshot): number | null {
    const values = [
        snapshot.questUIHealth.lastSuccessfulCheckAt,
        snapshot.orionHealth.lastSuccessfulCheckAt
    ].filter((value): value is number => Number.isFinite(value));
    return values.length > 0 ? Math.max(...values) : null;
}

function formatReleaseDate(value: string | null | undefined): string {
    if (!value) return "Release date unavailable";
    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp)) return "Release date unavailable";
    return `Released ${new Date(timestamp).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric"
    })}`;
}

function openQuestUIPluginSettings(): void {
    const plugin = plugins.QuestUI;
    if (!plugin) return;
    openPluginModal(plugin);
}

function UpdateResultNotice({ result }: { result: ManagedReleaseUpdateResult | null; }) {
    if (!result) return null;
    const tone = result.status === "decision-required" || result.status === "kept"
        ? " is-warning"
        : result.ok
            ? " is-success"
            : " is-error";
    return <span className={`quest-ui-update-result${tone}`}>{result.message}</span>;
}

function OrionUpdateDecisionPanel({
    result,
    pending,
    onDecision
}: {
    result: ManagedReleaseUpdateResult | null;
    pending: UpdatePendingAction;
    onDecision(action: "keep" | "discard"): void;
}) {
    if (result?.status !== "decision-required" || !result.decision) return null;

    return (
        <div className="quest-ui-update-decision">
            <strong>Local OrionQuests work detected</strong>
            <span>{result.decision.summary}</span>
            <span>
                Keep leaves the checkout untouched and skips this update. Discard &amp; update resets tracked local work,
                removes non-ignored untracked files, then updates and rebuilds Vencord.
            </span>
            <div className="quest-ui-update-decision-actions">
                <button type="button" disabled={pending !== null} onClick={() => onDecision("keep")}>
                    Keep
                </button>
                <button
                    type="button"
                    className="is-destructive"
                    disabled={pending !== null}
                    onClick={() => onDecision("discard")}
                >
                    {pending === "update" ? "Updating…" : "Discard & update"}
                </button>
            </div>
        </div>
    );
}

function UpdateCardActions({
    state,
    pending,
    updateResult,
    canNativeUpdate,
    awaitingDecision,
    preflightWarning,
    onUpdate,
    onRestart,
    onSnooze,
    onSkip
}: {
    state: AvailableUpdateState;
    pending: UpdatePendingAction;
    updateResult: ManagedReleaseUpdateResult | null;
    canNativeUpdate: boolean;
    awaitingDecision: boolean;
    preflightWarning: boolean;
    onUpdate(): void;
    onRestart(): void;
    onSnooze(): void;
    onSkip(): void;
}) {
    return (
        <div className="quest-ui-update-card-actions">
            {canNativeUpdate && !updateResult?.restartRequired && !awaitingDecision && (
                <button type="button" className="quest-ui-update-install" disabled={pending !== null} onClick={onUpdate}>
                    {pending === "update" ? "Updating…" : preflightWarning ? "Still Update?" : "Update now"}
                </button>
            )}
            {updateResult?.ok && updateResult.restartRequired && (
                <button type="button" className="quest-ui-update-restart" onClick={onRestart}>Restart Discord</button>
            )}
            <button type="button" disabled={pending !== null || !!updateResult?.restartRequired || updateResult?.status==="rollback-failed"} onClick={onSnooze}>
                {pending === "snooze" ? "Saving…" : "Remind me later"}
            </button>
            <button type="button" disabled={pending !== null || !!updateResult?.restartRequired || updateResult?.status==="rollback-failed"} onClick={onSkip}>
                {pending === "skip" ? "Saving…" : `Skip ${state.release.tagName}`}
            </button>
        </div>
    );
}

function UpdateVersionChips({ installed, target }: { installed: string | null | undefined; target?: string | null; }) {
    return (
        <>
            <span className={`quest-ui-update-row-version ${versionChannelClass(installed)}${target ? " is-old-version" : ""}`}>
                {installed ?? "-"}
            </span>
            {target && (
                <>
                    <span className="quest-ui-update-row-arrow" aria-hidden="true">→</span>
                    <span className={`quest-ui-update-row-target ${versionChannelClass(target)}`}>{target}</span>
                </>
            )}
        </>
    );
}

function canInstallRelease(nativeAvailable: boolean, checkoutInspectionPending: boolean, installationId: string | null, updateResult: ManagedReleaseUpdateResult | null, checkoutInspection: ManagedReleaseUpdateResult | null): boolean {
    return nativeAvailable
        && !checkoutInspectionPending
        && !installationId
        && !updateResult?.restartRequired
        && checkoutInspection?.ok === true
        && !!checkoutInspection.fromCommit
        && !!checkoutInspection.preflight?.targetCommit
        && checkoutInspection.preflight.branch !== undefined;
}

function inspectionMessage(nativeAvailable: boolean, pending: boolean, inspection: ManagedReleaseUpdateResult | null, warning: boolean) {
    if (!nativeAvailable || pending || !inspection) return null;
    return !inspection.ok || warning ? inspection.message : null;
}

function releasePanelVisibility(nativeAvailable: boolean, installationId: string | null, result: ManagedReleaseUpdateResult | null, awaitingDecision: boolean) {
    const decision = result?.status === "decision-required" || result?.status === "kept";
    return {
        preflight: nativeAvailable && (!installationId || decision),
        installation: !!installationId && !decision,
        recheck: !!installationId && !!result && !result.ok && !awaitingDecision && result.status !== "rollback-failed"
    };
}

function renderReleaseHeading(state: AvailableUpdateState, label: string, nativeAvailable: boolean, checkoutInspectionMessage: string | null | undefined) {
    return <>
        <div className="quest-ui-update-card-heading">
            <div>
                <strong>{label}</strong>
                <div className="quest-ui-update-card-versions">
                    <UpdateVersionChips installed={state.installed} target={state.release.tagName} />
                </div>
            </div>
            <span className={`quest-ui-update-channel${state.release.prerelease ? " is-prerelease" : ""}`}>
                {state.release.prerelease ? "Pre-release" : "Stable"}
            </span>
        </div>

        {state.release.name && state.release.name !== state.release.tagName && (
            <span className="quest-ui-update-release-name">{state.release.name}</span>
        )}
        {state.suppression === "skipped" && <span className="quest-ui-update-suppressed-copy">Skipped for this version</span>}
        {state.suppression === "snoozed" && <span className="quest-ui-update-suppressed-copy">Reminder snoozed for 24 hours</span>}
        {!nativeAvailable && (
            <span className="quest-ui-update-suppressed-copy">Managed source updates require Vencord desktop. Use View release.</span>
        )}
        {checkoutInspectionMessage && (
            <span className="quest-ui-update-suppressed-copy">{checkoutInspectionMessage}</span>
        )}
    </>;
}

function renderReleaseProgress({ panels, checkoutInspection, checkoutInspectionPending, updateResult, pending, awaitingDecision, inspectionLive, installationLive, onRecheck }: {
    panels: ReturnType<typeof releasePanelVisibility>;
    checkoutInspection: ManagedReleaseUpdateResult | null;
    checkoutInspectionPending: boolean;
    updateResult: ManagedReleaseUpdateResult | null;
    pending: UpdatePendingAction;
    awaitingDecision: boolean;
    inspectionLive: ReturnType<typeof useUpdateProgress> | UpdateProgressSnapshot | null;
    installationLive: ReturnType<typeof useUpdateProgress> | UpdateProgressSnapshot | null;
    onRecheck: () => void;
}) {
    return <>
        {panels.preflight && <PreflightPanel inspection={checkoutInspection} live={inspectionLive} pending={checkoutInspectionPending} disabled={pending !== null || awaitingDecision} onRecheck={onRecheck} />}
        {panels.installation && <InstallationPanel live={installationLive} result={updateResult} />}
        {panels.recheck && <button className="quest-ui-update-check-button" type="button" disabled={pending !== null} onClick={onRecheck}>Recheck</button>}
        <UpdateResultNotice result={updateResult} />
    </>;
}

function releaseCardState(product: UpdateProduct, nativeAvailable: boolean, checkoutInspectionPending: boolean, installationId: string | null, updateResult: ManagedReleaseUpdateResult | null, checkoutInspection: ManagedReleaseUpdateResult | null) {
    const packageInstall = product === "questui" ? installReleasePackage : null;
    const canNativeUpdate = !!packageInstall || canInstallRelease(nativeAvailable, checkoutInspectionPending, installationId, updateResult, checkoutInspection);
    const awaitingDecision = product === "orion"
        && updateResult?.status === "decision-required"
        && updateResult.decision != null;
    const preflightWarning = checkoutInspection?.preflight?.checks.some(check => check.status === "warning") === true;
    const checkoutInspectionMessage = inspectionMessage(nativeAvailable, checkoutInspectionPending, checkoutInspection, preflightWarning);
    const panels = releasePanelVisibility(nativeAvailable, installationId, updateResult, awaitingDecision);
    return { packageInstall, canNativeUpdate, awaitingDecision, preflightWarning, checkoutInspectionMessage, panels };
}

function UpdateReleaseCard({ product, state, checkedAt, preview }: {
    product: UpdateProduct;
    state: AvailableUpdateState;
    checkedAt: number | null;
    preview?: UpdatePreview;
}) {
    const [pending, setPending] = useState<UpdatePendingAction>(null);
    const [updateResult, setUpdateResult] = useState<ManagedReleaseUpdateResult | null>(null);
    const [checkoutInspection, setCheckoutInspection] = useState<ManagedReleaseUpdateResult | null>(null);
    const [checkoutInspectionPending, setCheckoutInspectionPending] = useState(true);
    const [inspectionId,setInspectionId]=useState<string|null>(null);
    const [installationId,setInstallationId]=useState<string|null>(null);
    const [recheck,setRecheck]=useState(0);
    const [simulated,setSimulated]=useState<UpdateProgressSnapshot|null>(null);
    const devPreview = IS_DEV && preview;
    const inspectionLive = useUpdateProgress(devPreview ? null : inspectionId, checkoutInspectionPending);
    const installationLive = useUpdateProgress(devPreview ? null : installationId, pending === "update");
    const reducedMotion=useEffectiveReducedMotion();
    const previewTimers=useRef<Array<ReturnType<typeof setTimeout>>>([]);
    useEffect(()=>()=>{for(const timer of previewTimers.current)clearTimeout(timer);},[]);
    const { session } = useAccountAppearance();
    const accountId = session?.accountId ?? null;
    const previewReducedMotion = devPreview ? reducedMotion : false;
    const label = productLabel(product);
    const isPreview = IS_DEV && preview !== undefined;
    const nativeAvailable = isPreview || Native !== null;
    const [previewSuppression, setPreviewSuppression] = useState<AvailableUpdateState["suppression"] | undefined>(undefined);
    if (isPreview && previewSuppression !== undefined) state = { ...state, suppression: previewSuppression };

    useEffect(() => {
        // Automatic feed refresh and appearance changes must not launch a
        // competing inspection during an installation/decision transaction.
        if (installationId) return;
        if (IS_DEV && preview) {
            setCheckoutInspection(null);setCheckoutInspectionPending(true);setInspectionId(null);
            const report=previewInspection(preview), checks=report.preflight?.checks??[];
            let cancelled=false;
            const timers:Array<ReturnType<typeof setTimeout>>=[];
            // Only the isolated development fixture uses scheduled sample results.
            const groups=groupedPreflight(checks,true);
            setSimulated({checks:[],active:groups.map(g=>g.checks[0].id),completed:[],rollback:false});
            const delays=groups.flatMap((group,i)=>group.checks.map((check,j)=>({check,next:group.checks[j+1]?.id,ms:reducedMotion?0:400+j*460+i*37})));
            for(const {check,next,ms} of delays)timers.push(setTimeout(()=>{
                if(cancelled)return;
                setSimulated(old=>({checks:[...(old?.checks??[]),check],active:[...(old?.active??[]).filter(id=>id!==check.id),...(next?[next]:[])],completed:[],rollback:false}));
            },ms));
            timers.push(setTimeout(()=>{if(!cancelled){setCheckoutInspection(report);setCheckoutInspectionPending(false);}},Math.max(0,...delays.map(x=>x.ms))+20));
            return()=>{cancelled=true;timers.forEach(clearTimeout);};
        }
        if (!Native || !session || !isCurrentAccountSession(session)) {
            setInspectionId(null);
            setCheckoutInspection(Native ? {ok:false,status:"failed",message:"Discord account session is unavailable. Recheck after signing in."} : null);
            setCheckoutInspectionPending(false);
            return;
        }

        let cancelled = false;
        const inspect = product === "questui" ? Native.inspectQuestUICheckout : Native.inspectOrionCheckout;
        const key = JSON.stringify([state.installed, state.release.tagName, checkedAt]);
        const entry = preflightCache.get(session, product, key, () => crypto.randomUUID(), async id => {
            const result = await inspect(state.release.tagName, state.installed, id);
            if (isCurrentAccountSession(session)) recordOfficialPreflight(product, result, state.release.tagName, accountId);
            return result;
        });
        setInspectionId(entry.id);
        setCheckoutInspection(entry.result ?? null);
        setCheckoutInspectionPending(entry.result === undefined);
        if (entry.result === undefined) void entry.promise
            .then(result => {
                if (!cancelled && isCurrentAccountSession(session)) setCheckoutInspection(result);
            })
            .catch(error => {
                if (cancelled || !isCurrentAccountSession(session)) return;
                setCheckoutInspection({
                    ok: false,
                    status: "failed",
                    message: label + " could not inspect this managed checkout.",
                    diagnostic: error instanceof Error ? error.message : String(error)
                });
            })
            .finally(() => {
                if (!cancelled && isCurrentAccountSession(session)) setCheckoutInspectionPending(false);
            });

        return () => {
            cancelled = true;
        };
    }, [product, state.installed, state.release.tagName, checkedAt, preview?.scenario, preview?.product,recheck,session,previewReducedMotion,installationId]);

    const { packageInstall, canNativeUpdate, awaitingDecision, preflightWarning, checkoutInspectionMessage, panels } =
        releaseCardState(product, nativeAvailable, checkoutInspectionPending, installationId, updateResult, checkoutInspection);

    const simulateInstallation=()=>{
        previewTimers.current.forEach(clearTimeout);previewTimers.current=[];
        setPending("update");setUpdateResult(null);setInstallationId("preview");
        const completed:UpdateProgressSnapshot["completed"][number][]=[];
        const phases=installationPhases.map(item=>item[0]);
        setSimulated({checks:[],active:[],completed:[],phase:phases[0],rollback:false});
        const tick=(i:number)=>{
            if(i===phases.length){setSimulated({checks:[],active:[],completed:[...completed],phase:"finalize",rollback:false});setUpdateResult({ok:true,status:"updated",message:"DEV PREVIEW: Installation simulated. No files changed.",restartRequired:true});setPending(null);return;}
            setSimulated({checks:[],active:[],completed:[...completed],phase:phases[i],rollback:false});
            previewTimers.current.push(setTimeout(()=>{
                const scenario=preview?.scenario;
                if((scenario==="buildfail"||scenario==="rollbackfail")&&phases[i]==="build"){
                    const failed:UpdateProgressSnapshot["completed"][number][]=["build"];
                    const rollback=(step:number)=>{
                        const phase=step===0?"rollback-source":"rollback-runtime";
                        setSimulated({checks:[],active:[],completed:[...completed],phase,rollback:true,failed:[...failed]});
                        previewTimers.current.push(setTimeout(()=>{
                            if(step===1&&scenario==="rollbackfail"){failed.push(phase);setSimulated({checks:[],active:[],completed:[...completed],phase,rollback:true,failed:[...failed]});setUpdateResult({ok:false,status:"rollback-failed",message:"DEV PREVIEW: Recovery failed (simulated)."});setPending(null);return;}
                            completed.push(phase);
                            if(step===0){rollback(1);return;}
                            setSimulated({checks:[],active:[],completed:[...completed],phase,rollback:true,failed:[...failed]});setUpdateResult({ok:false,status:"build-failed",message:"DEV PREVIEW: Previous source and runtime restored (simulated)."});setPending(null);
                        },reducedMotion?0:750));
                    };
                    rollback(0);return;
                }
                completed.push(phases[i]);tick(i+1);
            },reducedMotion?0:phases[i]==="build"?2200:550));
        };
        tick(0);
    };
    const updateRelease = () => {
        if (packageInstall && !pending) {
            setPending("update");
            void packageInstall(state.release.tagName).catch(error => toastFailure(error instanceof Error ? error.message : "Package installation failed."))
                .finally(() => setPending(null));
            return;
        }
        if (!canNativeUpdate || pending || (!isPreview && !isCurrentAccountSession(session))) return;
        if (IS_DEV && preview) {
            if (product === "orion" && preview.scenario === "dirty") {
                setUpdateResult({ ok: false, status: "decision-required", message: "DEV PREVIEW: Local work decision (simulated).", decision: { token: "preview-only", summary: "3 changed files", changes: [], localCommitCount: 0 } });
            } else simulateInstallation();
            return;
        }
        const head=checkoutInspection?.fromCommit, branch=checkoutInspection?.preflight?.branch, targetCommit=checkoutInspection?.preflight?.targetCommit;
        if(!head||branch===undefined||!targetCommit)return;
        if (session) preflightCache.invalidate(session);
        const id=crypto.randomUUID();setInstallationId(id);
        void runManagedReleaseUpdate(product, state, label, setPending, setUpdateResult, {head,branch,targetCommit},id);
    };
    const resolveOrionDecision = (action: "keep" | "discard") => {
        if (product !== "orion" || pending || !updateResult?.decision || (!isPreview && !isCurrentAccountSession(session))) return;
        if (IS_DEV && preview) {
            if(action==="discard")simulateInstallation();
            else setUpdateResult({ok:false,status:"kept",message:"DEV PREVIEW: Local work kept."});
            return;
        }
        if (session) preflightCache.invalidate(session);
        const id=crypto.randomUUID();setInstallationId(id);
        void runOrionUpdateDecision(action, state, updateResult, setPending, setUpdateResult,id);
    };
    const recheckInspection = () => {
        if (!isPreview && session) preflightCache.invalidate(session, product);
        setInstallationId(null);setUpdateResult(null);setCheckoutInspection(null);setCheckoutInspectionPending(true);setRecheck(v=>v+1);
    };
    const snooze = () => {
        if (pending || (!isPreview && !isCurrentAccountSession(session))) return;
        if (IS_DEV && preview) { setPreviewSuppression("snoozed"); return; }
        void saveUpdateReminder(product, label, setPending);
    };
    const skip = () => {
        if (pending || (!isPreview && !isCurrentAccountSession(session))) return;
        if (IS_DEV && preview) { setPreviewSuppression("skipped"); return; }
        void saveSkippedUpdate(product, state, label, setPending);
    };

    return (
        <div className={`quest-ui-update-card${state.suppression ? " is-suppressed" : ""}`}>
            {renderReleaseHeading(state, label, nativeAvailable || !!packageInstall, checkoutInspectionMessage)}
            {renderReleaseProgress({ panels, checkoutInspection, checkoutInspectionPending, updateResult, pending, awaitingDecision,
                inspectionLive: isPreview ? simulated : inspectionLive, installationLive: isPreview ? simulated : installationLive, onRecheck: recheckInspection })}
            {product === "orion" && (
                <OrionUpdateDecisionPanel
                    result={updateResult}
                    pending={pending}
                    onDecision={resolveOrionDecision}
                />
            )}
            <UpdateCardActions
                state={state}
                pending={pending}
                updateResult={updateResult}
                canNativeUpdate={canNativeUpdate}
                awaitingDecision={awaitingDecision}
                preflightWarning={preflightWarning}
                onUpdate={updateRelease}
                onRestart={()=>{if(isPreview){setUpdateResult({ok:true,status:"updated",message:"DEV PREVIEW: Restart simulated."});return;}relaunch();}}
                onSnooze={snooze}
                onSkip={skip}
            />
        </div>
    );
}

function conciseProductState(state: PluginUpdateState, healthError: string | null): string {
    if (healthError || state.kind === "error") return "Check failed";
    if (state.kind === "available") {
        if (state.suppression === "skipped") return "Skipped";
        if (state.suppression === "snoozed") return "Snoozed";
        return "Update available";
    }
    if (state.kind === "up-to-date") return "Up to date";
    if (state.kind === "disabled") return "Checks disabled";
    if (state.kind === "custom-version") return "Custom version";
    if (state.kind === "not-installed") return "Not installed";
    if (state.kind === "idle") return "Not checked";
    return "Unknown";
}

function updateBanner(snapshot: UpdateSnapshot, visibleCount: number, hasError: boolean, availabilityCopy: string) {
    if (snapshot.checking) return { tone: "is-checking", icon: "checking", title: "Checking releases…", detail: "Checking QuestUI and OrionQuest release feeds." } as const;
    if (visibleCount > 0) return { tone: "has-update", icon: "available", title: `${visibleCount} ${visibleCount === 1 ? "update is" : "updates are"} available`, detail: availabilityCopy } as const;
    if (hasError) return { tone: "has-error", icon: "error", title: "Update check needs attention", detail: "QuestUI or OrionQuest update checks need attention." } as const;
    return { tone: "is-current", icon: "current", title: "You are up to date", detail: snapshot.orion.kind === "not-installed" ? "No newer eligible QuestUI package found." : "OrionQuest and QuestUI are up to date." } as const;
}

function productStateIcon(state: PluginUpdateState, healthError: string | null) {
    if (healthError || state.kind === "error") return "error" as const;
    if (state.kind === "available") return "available" as const;
    return state.kind === "up-to-date" ? "current" as const : "muted" as const;
}

function releaseCardKey(product: UpdateProduct, state: AvailableUpdateState, session: AccountSession | null | undefined, preview: UpdatePreview | undefined, previewRevision: number) {
    return product + ":" + String(session?.generation ?? "no-session") + ":" + state.installed + ":" + state.release.tagName + (IS_DEV && preview ? ":" + preview.scenario + ":" + previewRevision : "");
}

function renderUpdateProduct(product: UpdateProduct, state: PluginUpdateState, snapshot: UpdateSnapshot, session: AccountSession | null | undefined, preview: UpdatePreview | undefined, previewRevision: number) {
    const health = healthForProduct(snapshot, product);
    if (product === "orion" && state.kind === "not-installed") return null;

    const tone = updateProductTone(state, health);
    const healthError = health.error ?? (state.kind === "error" ? state.message : null);
    const installedRelease = getInstalledRelease(product);
    const releaseDateCopy = formatReleaseDate(installedRelease?.publishedAt);
    const target = state.kind === "available" ? state.release.tagName : null;
    const stateIconKind = productStateIcon(state, healthError);
    const previewActive = IS_DEV && !!preview;
    return (
        <div className={`quest-ui-update-product-entry is-${tone}`} key={product}>
            <div className="quest-ui-update-product-row">
                <div className="quest-ui-update-product-identity">
                    <div>
                        <strong>{productLabel(product)}</strong>
                        <UpdateVersionChips installed={state.installed} target={target} />
                    </div>
                    <span
                        className="quest-ui-update-product-release-date"
                        title={installedRelease?.publishedAt ?? undefined}
                    >
                        {releaseDateCopy}
                    </span>
                </div>

                <div className="quest-ui-update-product-row-meta">
                    <strong>
                        <span className="quest-ui-update-row-state-mark" aria-hidden="true">
                            <UpdateStateIcon kind={stateIconKind} />
                        </span>
                        {conciseProductState(state, healthError)}
                    </strong>
                    {healthError && <span>{healthError}</span>}
                    {state.kind === "available" && (
                        <button
                            type="button"
                            className="quest-ui-update-release-link"
                            disabled={previewActive}
                            onClick={() => { if (!previewActive) safeOpenRelease(product, state.release); }}
                        >
                            <span>View release note</span>
                            <ExternalLinkIcon />
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    className="quest-ui-update-github-button"
                    onClick={() => openUpdateRepository(product)}
                    aria-label={`Open ${productLabel(product)} on GitHub`}
                    title={`Open ${productLabel(product)} on GitHub`}
                >
                    <GitHubIcon />
                </button>
            </div>

            {availableUpdate(state) && (
                <div className="quest-ui-update-product-expanded">
                    <UpdateReleaseCard key={releaseCardKey(product, state, session, preview, previewRevision)} product={product} state={state} checkedAt={snapshot.checkedAt} preview={IS_DEV ? preview : undefined} />
                </div>
            )}
        </div>
    );
}

function UpdateCenterPanel({ snapshot, dashboardSurface = false, homeSurface = false }: { snapshot: UpdateSnapshot; dashboardSurface?: boolean; homeSurface?: boolean; }) {
    const reducedMotion = useEffectiveReducedMotion();
    const { session } = useAccountAppearance();
    const preview = IS_DEV ? parseUpdatePreview(document.documentElement.dataset.questuiUpdatePreview) ?? undefined : undefined;
    const [previewChecking, setPreviewChecking] = useState(false);
    const [previewRevision, setPreviewRevision] = useState(0);
    const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(() => () => { if (previewTimer.current !== null) clearTimeout(previewTimer.current); }, []);
    if (IS_DEV && preview) snapshot = { ...previewSnapshot(snapshot, preview), checking: previewChecking, checkedAt: previewRevision };
    const check = () => {
        if (IS_DEV && preview) {
            if (previewTimer.current !== null) return;
            setPreviewChecking(true);
            previewTimer.current = setTimeout(() => {
                previewTimer.current = null;
                setPreviewChecking(false);
                setPreviewRevision(value => value + 1);
            }, reducedMotion ? 0 : 2340);
            return;
        }
        void checkForUpdates(true, reducedMotion ? 0 : 2340);
    };
    const states: Array<[UpdateProduct, PluginUpdateState]> = [
        ["questui", snapshot.questUI],
        ["orion", snapshot.orion]
    ];
    const visibleCount = states.filter(([, state]) => visibleUpdate(state)).length;
    const hasError = states.some(([product, state]) =>
        healthForProduct(snapshot, product).error != null || state.kind === "error"
    );
    const availabilityCopy = combinedAvailabilityCopy(snapshot);
    const lastCheckAt = latestSuccessfulCheck(snapshot);
    const banner = updateBanner(snapshot, visibleCount, hasError, availabilityCopy);

    return (
        <div className={useSurfaceThemeClassName(homeSurface, "quest-ui-update-panel", "quest-ui-update-panel-v16", "quest-ui-update-surface", dashboardSurface && "quest-ui-ultra-secondary")} role="group" aria-label="Plugin updates">
            <header className="quest-ui-update-panel-heading">
                <div className="quest-ui-update-panel-title">
                    <span className="quest-ui-update-panel-title-icon"><UpdateCenterIcon /></span>
                    <strong>Update Center</strong>
                </div>
                <span className="quest-ui-update-panel-settings-hint">
                    {IS_DEV && preview ? "DEV PREVIEW · Simulated data only. No installation or saved changes." : <>
                        You can also update plugins from{" "}
                        <button type="button" onClick={openQuestUIPluginSettings}>QuestUI settings</button>.
                    </>}
                </span>
                <div className="quest-ui-update-panel-heading-actions">
                    <button
                        type="button"
                        className="quest-ui-update-check-button"
                        disabled={snapshot.checking}
                        onClick={check}
                    >
                        {snapshot.checking ? "Checking…" : "Check now"}
                    </button>
                    <span className="quest-ui-update-panel-last-check">
                        {IS_DEV && preview ? "DEV PREVIEW" : <>Last check · {formatCompactTimestamp(lastCheckAt)}</>}
                    </span>
                </div>
            </header>

            <div className={`quest-ui-update-banner ${banner.tone}`}>
                <span className="quest-ui-update-banner-mark" aria-hidden="true">
                    <UpdateStateIcon kind={banner.icon} />
                </span>
                <div>
                    <strong>{banner.title}</strong>
                    <span>{banner.detail}</span>
                </div>
            </div>

            <div className="quest-ui-update-product-list">
                {states.map(([product, state]) => renderUpdateProduct(product, state, snapshot, session, preview, previewRevision))}
            </div>

            {!snapshot.automaticChecksEnabled && (
                <div className="quest-ui-update-manual-warning">
                    AutoUpdater is off · check updates manually
                </div>
            )}

            <footer className="quest-ui-update-support-footer">
                <span>Enjoying QuestUI?</span>
                <button
                    type="button"
                    onClick={() => openUpdateRepository("questui")}
                    aria-label="Star QuestUI on GitHub"
                    title="Open QuestUI on GitHub"
                >
                    Give us a star on GitHub
                    <ExternalLinkIcon />
                </button>
                <span>to support the project.</span>
            </footer>
        </div>
    );
}

export function UpdateCenterIndicator({ homeReveal = false }: { homeReveal?: boolean; } = {}) {
    const snapshot = useUpdateSnapshot();
    const buttonRef = useRef<HTMLButtonElement | null>(null);
    const [open, setOpen] = useState(false);
    const count = Number(visibleUpdate(snapshot.questUI)) + Number(visibleUpdate(snapshot.orion));
    const updateNoticeSignature = [
        visibleReleaseVersion(snapshot.questUI),
        visibleReleaseVersion(snapshot.orion)
    ].filter((value): value is string => value != null).join("|");

    useEffect(() => {
        if (!updateNoticeSignature) {
            lastDashboardUpdateNoticeSignature = "";
            return;
        }
        if (lastDashboardUpdateNoticeSignature === updateNoticeSignature) return;
        lastDashboardUpdateNoticeSignature = updateNoticeSignature;
        pushDashboardNotice({
            tone: "info",
            text: "Update available",
            duration: 2400
        });
    }, [updateNoticeSignature]);
    const updateCopy = count > 0
        ? `${count} ${count === 1 ? "update" : "updates"} available`
        : "Open update center";

    return (
        <Popout
            position="bottom"
            align="right"
            animation={Popout.Animation.NONE}
            shouldShow={open}
            onRequestClose={() => setOpen(false)}
            targetElementRef={buttonRef}
            renderPopout={() => <UpdateCenterPanel snapshot={snapshot} dashboardSurface={!homeReveal} homeSurface={homeReveal} />}
        >
            {(_, { isShown }) => (
                <button
                    ref={buttonRef}
                    type="button"
                    className={`quest-ui-toolbar-button quest-ui-update-center-button${isShown ? " is-open" : ""}${count > 0 ? " has-update" : ""}${snapshot.checking ? " is-checking" : ""}`}
                    onClick={() => setOpen(value => !value)}
                    aria-expanded={isShown}
                    aria-label={updateCopy}
                    title={count > 0 ? updateCopy : "Updates"}
                >
                    <UpdateCenterIcon />
                    {count > 0 && <span className="quest-ui-update-count" aria-hidden="true">{count > 9 ? "9+" : count}</span>}
                    {homeReveal && <span className="quest-ui-home-header-reveal" aria-hidden="true"><span><span>Update Center</span></span></span>}
                </button>
            )}
        </Popout>
    );
}

export function DashboardProductUpdateNotice({ product, compact = false }: { product: UpdateProduct; compact?: boolean; }) {
    const snapshot = useUpdateSnapshot();
    const state = product === "questui" ? snapshot.questUI : snapshot.orion;
    const health = healthForProduct(snapshot, product);
    const target = visibleReleaseVersion(state);

    // Orion's integration status already owns the "not installed" state in the
    // Dashboard strip. Avoid rendering the same semantic state twice.
    if (product === "orion" && state.kind === "not-installed") return null;

    let tone = "muted";
    let mark = "•";
    let copy = "Not checked yet";

    if (snapshot.checking) {
        tone = "checking";
        copy = "Checking updates…";
    } else if (target) {
        tone = "available";
        mark = "↑";
        copy = `${target} available`;
    } else if (health.error || state.kind === "error") {
        tone = "error";
        mark = "!";
        copy = "Update check failed";
    } else if (state.kind === "up-to-date") {
        tone = "current";
        mark = "✓";
        copy = "You are up to date";
    } else if (state.kind === "disabled") {
        copy = "Updates disabled";
    } else if (state.kind === "custom-version") {
        tone = "warning";
        copy = "Custom version";
    } else if (state.kind === "not-installed") {
        copy = "Not installed";
    }

    return (
        <span className={`quest-ui-product-update-chip is-${tone}`} title={copy}>
            <span className="quest-ui-product-update-mark" aria-hidden="true">{mark}</span>
            <span>{compact && tone === "current" ? "Up to date" : target && target.length > 12 ? "Update available" : copy}</span>
        </span>
    );
}

export function UpdateSettingsControl() {
    const snapshot = useUpdateSnapshot();
    const [manualPending, setManualPending] = useState(false);

    const check = async () => {
        if (manualPending || snapshot.checking) return;
        setManualPending(true);
        try {
            await checkForUpdates(true);
        } catch {
            toastFailure("QuestUI could not check for plugin updates.");
        } finally {
            setManualPending(false);
        }
    };

    const questUpdate = visibleUpdate(snapshot.questUI);
    const orionUpdate = visibleUpdate(snapshot.orion);
    const activeCount = Number(questUpdate) + Number(orionUpdate);
    const failedProducts = [
        snapshot.questUIHealth.error != null || snapshot.questUI.kind === "error" ? "QuestUI" : null,
        snapshot.orionHealth.error != null || snapshot.orion.kind === "error" ? "OrionQuests" : null
    ].filter((value): value is string => value !== null);
    const headline = activeCount > 0
        ? `${activeCount} ${activeCount === 1 ? "update" : "updates"} available`
        : snapshot.checking
            ? "Checking releases…"
            : failedProducts.length === 1
                ? `${failedProducts[0]} check needs attention`
                : failedProducts.length > 1
                    ? "Update checks need attention"
                    : snapshot.questUI.kind === "idle" ? "Not checked yet" : "Checks current";

    return (
        <div className={`quest-ui-update-settings-control${activeCount > 0 ? " has-update" : ""}`}>
            <div className="quest-ui-update-settings-summary">
                <div className="quest-ui-update-settings-headline">
                    <strong>Update status</strong>
                    <span>{headline}</span>
                </div>
                <div className="quest-ui-update-settings-products">
                    <UpdateProductStatus product="questui" state={snapshot.questUI} health={snapshot.questUIHealth} compact />
                    {snapshot.orion.kind !== "not-installed" && (
                        <UpdateProductStatus product="orion" state={snapshot.orion} health={snapshot.orionHealth} compact />
                    )}
                </div>
            </div>
            <button type="button" disabled={manualPending || snapshot.checking} onClick={check}>
                {manualPending || snapshot.checking ? "Checking…" : "Check"}
            </button>
        </div>
    );
}

