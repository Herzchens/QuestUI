import { questStore } from "./readHost";
import type { NormalizedQuest } from "../../quests/model";
const webpack = () => (globalThis as any).BdApi.Webpack;
const quests = () => questStore({ Webpack: webpack() }) as any;

export function findStoreLazy(name: string) {
    return new Proxy({}, { get(_, key) {
        const store = name === "QuestsStore" ? quests() : webpack().getStore(name);
        const value = store?.[key];
        if (name === "QuestsStore" && key === "getQuest" && !value) return (id: string) => store?.quests?.get?.(id);
        return typeof value === "function" ? value.bind(store) : value;
    } }) as any;
}
export const QuestsStore = findStoreLazy("QuestsStore");

export function findByCodeLazy(...keys: string[]) {
    let action: any;
    return (...args: any[]) => {
        if (action === undefined) action = webpack().getByStrings?.(...keys, { searchExports: true }) ?? null;
        if (typeof action === "function") return action(...args);
        if (keys.includes(".claimedQuests.values()")) return undefined;
        if (keys.includes("completedRatioDisplay")) return undefined;
        if (keys.includes("includeTaskTypes")) return null;
        if (keys.includes("hasVerifiedEmailOrPhone")) return () => {
            throw new Error("Open the reward in Discord Quest Home.");
        };
        throw new Error("Discord action unavailable. Open Quest Home and retry.");
    };
}

export function mapMangledModuleLazy(keys: string[], filters: Record<string, (candidate: unknown) => boolean>) {
    return Object.fromEntries(Object.entries(filters).map(([name, filter]) => {
        let action: any;
        return [name, (...args: unknown[]) => {
            action ??= webpack().getModule?.((candidate: unknown) => typeof candidate === "function"
                && keys.every(key => String(candidate).includes(key)) && filter(candidate), { searchExports: true });
            if (!action) throw new Error("Discord reward action unavailable. Open Quest Home.");
            return action(...args);
        }];
    }));
}
export function captureQuestEventRef(quest: NormalizedQuest) {
    return { id: quest.id, name: quest.name, taskType: quest.primaryTask?.key };
}
