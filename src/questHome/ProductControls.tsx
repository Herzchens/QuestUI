import { useSettings } from "@api/Settings";
import type { ReactNode } from "react";
import { useEffect, useState } from "@webpack/common";
import settings from "../plugin/settings";
import { getOrionControlSnapshot, getOrionIntegrationHealth, subscribeOrionControlState } from "../orion/integration";
import { OrionGlobalControls } from "../orion/OrionControls";

export function HomeProductControls({ orion, preview, overall, actions }: { orion: boolean; preview: boolean; overall?: ReactNode; actions?: ReactNode; }) {
    const { orionIntegration } = settings.use(["orionIntegration"]);
    useSettings(["plugins.OrionQuests.enabled"]);
    const [, refresh] = useState(0);
    const showOrion = orion;
    useEffect(() => showOrion ? subscribeOrionControlState(() => refresh(value => value + 1)) : undefined, [showOrion]);
    const health = showOrion ? getOrionIntegrationHealth(orionIntegration) : null;
    const snapshot = health?.kind === "connected" ? getOrionControlSnapshot() : null;
    const status = snapshot ? (snapshot.running ? "Running" : "IDLE") : health?.kind === "not-installed" ? "Not installed" : health?.kind === "integration-off" ? "Integration off" : health?.kind === "disabled" ? "Disabled" : health?.kind === "starting" ? "Starting" : "Unavailable";
    const showProgress = !!overall && (!showOrion || snapshot?.running === true);
    return <div className="quest-ui-home-products">
        <div className="quest-ui-home-primary">
            <div className="quest-ui-home-overview">
                {showOrion && health && !showProgress && <div className="quest-ui-home-identity">
                    <strong>Orion Quest Control</strong>
                    <span className={snapshot?.running ? "quest-ui-home-engine-running" : "quest-ui-home-engine-status"}>{status}</span>
                </div>}
                {showProgress && overall}
            </div>
            <div className={"quest-ui-home-action-group" + ((showOrion && health || showProgress) && (orion && snapshot || actions) ? " quest-ui-home-actions-divided" : "")}>
                {orion && snapshot && <fieldset className="quest-ui-home-orion-field" disabled={preview}><legend className="quest-ui-home-visually-hidden">Orion controls</legend><OrionGlobalControls /></fieldset>}
                {actions}
            </div>
        </div>
    </div>;
}
