import { createAccountAppearance, type Appearance } from "../../plugin/appearanceLogic";
import type { AccountSession } from "../../plugin/accountSessionState";
import { supportsUltra } from "../../dashboard/graphicsLogic";

export interface AppearanceData {
    load(plugin: string, key: string): unknown;
    save(plugin: string, key: string, value: unknown): void;
}
const KEY = "account-appearance-v1";
function fields(value: unknown): { id?: unknown; quality?: unknown; } {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

/** Read preview preferences lazily per account; the canonical model owns all validation and writes. */
export function createBetterDiscordAppearance(capture: () => AccountSession | null, data: () => AppearanceData | undefined) {
    let memory = "{}";
    return createAccountAppearance({
        capture,
        read() {
            const value = data()?.load("QuestUI", KEY);
            if (value == null) return memory;
            if (typeof value !== "string") throw new Error("Invalid stored appearance preferences.");
            return value;
        },
        write(value) {
            data()?.save("QuestUI", KEY, value);
            memory = value;
        },
        legacy(session): Appearance {
            const store = data();
            const global = fields(store?.load("QuestUI", "appearance-ptb"));
            const account = session ? fields(store?.load("QuestUI", "appearance-ptb-" + session.accountId)) : {};
            const theme = account.id ?? global.id;
            const graphics = account.quality ?? global.quality;
            return { theme: typeof theme === "string" && supportsUltra(theme) ? theme : "default",
                graphics: typeof graphics === "string" ? graphics : "3" };
        }
    });
}
