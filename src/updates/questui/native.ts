import type { IpcMainInvokeEvent } from "electron";
import type { OfficialPreflightExpectation } from "../preflight";
import { queueOfficialInspection, withManagedProgress } from "../progressNative";
import { execFile as execFileCallback } from "child_process";
import { join } from "path";
import { promisify } from "util";

import {
    createQuestUIUpdateEngine,
    type QuestUIUpdateResult,
    type QuestUIUpdateStatus
} from "./engine";

export type { QuestUIUpdateResult, QuestUIUpdateStatus };

const execFile = promisify(execFileCallback);
const VENCORD_SRC_DIR = join(__dirname, "..");
const QUESTUI_DIR = join(VENCORD_SRC_DIR, "src", "userplugins", "QuestUI");
const OFFICIAL_REPO = "https://github.com/herzchens/questui";
const SIGNER_PRINCIPAL = "166841132+Herzchens@users.noreply.github.com";
const SIGNER_PUBLIC_KEY = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMwKdHjkKqlWReNnF5Hz6GmWWCkZqx9sNklZuAeMPiRD";
const MAX_BUFFER = 16 * 1024 * 1024;

async function run(command: string, args: string[], cwd: string): Promise<void> {
    await execFile(command, args, {
        cwd,
        windowsHide: true,
        maxBuffer: MAX_BUFFER,
        encoding: "utf8"
    });
}

const BUILD_ARGS = ["scripts/build/build.mjs", ...(IS_DEV ? ["--dev"] : [])];
const IS_FLATPAK = process.platform === "linux" && Boolean(process.env.FLATPAK_ID);
const BUILD_COMMAND = IS_FLATPAK
    ? "flatpak-spawn --host node " + BUILD_ARGS.join(" ")
    : "node " + BUILD_ARGS.join(" ");

async function buildVencord(): Promise<void> {
    if (IS_FLATPAK) await run("flatpak-spawn", ["--host", "node", ...BUILD_ARGS], VENCORD_SRC_DIR);
    else await run("node", BUILD_ARGS, VENCORD_SRC_DIR);
}

const updater = createQuestUIUpdateEngine({
    questUIDir: QUESTUI_DIR,
    vencordSrcDir: VENCORD_SRC_DIR,
    officialRepo: OFFICIAL_REPO,
    signerPrincipal: SIGNER_PRINCIPAL,
    signerPublicKey: SIGNER_PUBLIC_KEY,
    buildVencord,
    buildCommand: BUILD_COMMAND
});

export async function inspectQuestUICheckout(event: IpcMainInvokeEvent, target?: string, installed?: string, progressId?: string): Promise<QuestUIUpdateResult> {
    const owner = event.sender.id;
    return queueOfficialInspection<QuestUIUpdateResult>(
        ()=>withManagedProgress(owner,progressId,reporter=>updater.inspectCheckout(target, installed, reporter)),
        ()=>({ok:false,status:"busy",message:"Preflight queue is busy. Recheck after the current inspection completes."})
    );
}

export async function updateQuestUIRelease(
    event: IpcMainInvokeEvent,
    installedVersionInput: string,
    targetVersionInput: string,
    expected?: OfficialPreflightExpectation,
    progressId?: string
): Promise<QuestUIUpdateResult> {
    return withManagedProgress(event.sender.id,progressId,reporter=>updater.updateRelease(installedVersionInput, targetVersionInput, expected,reporter));
}
