import { normalizeOrbBalance } from "../../orbs/balanceState";
import { safeQuestArtworkUrl } from "../../quests/presentationLogic";
import { resolveQuestOrbMultiplier, type QuestOrbMultiplierSource } from "../../orbs/eligibility";
import { normalizeQuest, readRawQuests, type NormalizedQuest, type QuestCatalogueStore } from "../../quests/model";

/** Only the official host API; no token, REST, patcher or native bridge. */
export interface BetterDiscordReadHost {
    Webpack: { getStore(name: string): unknown; getByStrings?(...args: unknown[]): unknown; };
}
type Resolver = (raw: unknown, kind: string, theme: string) => { url?: string; } | null;
const resolvers = new WeakMap<object, Resolver | null>();
function artwork({ Webpack }: BetterDiscordReadHost, raw: unknown) {
    if (!resolvers.has(Webpack)) {
        let fn: unknown;
        try { fn = Webpack.getByStrings?.('"game_tile"', '"quest_bar_hero"', '"video_player_thumbnail"', { searchExports: true }); } catch {}
        resolvers.set(Webpack, typeof fn === "function" ? fn as Resolver : null);
    }
    const resolve = resolvers.get(Webpack);
    if (!resolve) return null;
    const theme = globalThis.document?.documentElement.classList.contains("theme-light") ? "light" : "dark";
    for (const kind of ["game_tile", "quest_bar_hero_image", "hero_image"]) {
        try {
            const url = safeQuestArtworkUrl(resolve(raw, kind, theme)?.url);
            if (url) return url;
        } catch {}
    }
    return null;
}
function balanceOf(host: BetterDiscordReadHost) {
    try {
        const store = host.Webpack.getStore("VirtualCurrencyStore") as { getCurrentBalance?(): unknown; balance?: unknown; } | undefined;
        return normalizeOrbBalance(store?.getCurrentBalance?.() ?? store?.balance);
    } catch { return null; }
}
interface UserStore {
    getCurrentUser?(): { id?: unknown; } | null;
}
interface ProductStore {
    getProductsForSku?(id: string): any[] | undefined;
}
export type PreviewSnapshot =
    | { kind: "ready"; balance: number | null; quests: NormalizedQuest[]; receivesBoost: boolean; source: QuestOrbMultiplierSource; }
    | { kind: "unavailable"; reason: string; quests: []; };

function unavailable(reason: string): PreviewSnapshot {
    return { kind: "unavailable", reason, quests: [] };
}
export function readPreviewAccountId(host: BetterDiscordReadHost): string | null {
    const store = host.Webpack.getStore("UserStore") as UserStore | undefined;
    const id = store?.getCurrentUser?.()?.id;
    return typeof id === "string" && id.length > 0 ? id : null;
}
export function questStore({ Webpack }: BetterDiscordReadHost) {
    return Webpack.getStore("QuestStore") ?? Webpack.getStore("QuestsStore");
}

function normalizeCatalogue(host: BetterDiscordReadHost, raw: ReturnType<typeof readRawQuests>, products: ProductStore | undefined, now: number) {
    const unique = new Set<string>();
    const quests: NormalizedQuest[] = [];
    for (const item of raw) {
        const id = item?.id ?? item?.config?.id;
        if (typeof id !== "string" || !id || unique.has(id) || !item?.config) continue;
        const quest = normalizeQuest(item, now, {
            productsForSku: skuId => products?.getProductsForSku?.(skuId)
        });
        if (quest.id !== id) continue;
        unique.add(id);
        // No Discord object references are retained by the panel.
        quests.push({ ...quest, imageUrl: artwork(host, item) ?? quest.imageUrl, name: typeof quest.name === "string" ? quest.name : "Quest " + id, rawQuest: null });
    }
    return quests;
}

export function readBetterDiscordQuests(host: BetterDiscordReadHost, now = Date.now()): PreviewSnapshot {
    try {
        const user = (host.Webpack.getStore("UserStore") as UserStore | undefined)?.getCurrentUser?.();
        const owner = typeof user?.id === "string" ? user.id : null;
        if (!owner) return unavailable("Waiting for a Discord account.");
        const store = questStore(host) as QuestCatalogueStore | undefined;
        if (!store?.quests || (typeof store.quests !== "object" && !Array.isArray(store.quests))) {
            return unavailable("Discord Quest catalogue is not available. Open Quest Home and refresh.");
        }
        const products = host.Webpack.getStore("StorefrontProductStore") as ProductStore | undefined;
        const collection = store.quests;
        if ((Array.isArray(collection) && collection.length > 10000) || (typeof collection.size === "number" && collection.size > 10000)) {
            return unavailable("Quest catalogue exceeds preview capacity.");
        }
        const raw = readRawQuests({
            quests: collection,
            getQuest(id) {
                const value = store.getQuest?.(id);
                return value && (value.id ?? value.config?.id) === id ? value : undefined;
            }
        });
        if (raw.length > 10000) return unavailable("Quest catalogue exceeds preview capacity.");
        const quests = normalizeCatalogue(host, raw, products, now);
        const balance = balanceOf(host);
        // Use the same native eligibility classifier as the Vencord build.
        // Missing modules still use the shared perk/fractional-Nitro fallback.
        const { receivesBoost, source } = resolveQuestOrbMultiplier(user, current => {
            const classify = host.Webpack.getByStrings?.("canUseMoreQuestOrbs", "XBOX_GAME_PASS",
                "isFractionalPremiumWithNoStandardSub", { searchExports: true });
            return typeof classify === "function" ? classify(current) : undefined;
        });
        if (readPreviewAccountId(host) !== owner) return unavailable("Discord account changed. Refresh again.");
        return { kind: "ready", balance, quests, receivesBoost, source };
    } catch {
        return unavailable("Discord Quest catalogue could not be read. Open Quest Home and retry.");
    }
}
