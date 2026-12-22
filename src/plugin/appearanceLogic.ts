import { normalizeGraphicsMotion, readGraphicsPreference, supportsUltra, writeGraphicsPreference } from "../dashboard/graphicsLogic";
import type { AccountSession } from "./accountSessionState";

export type Appearance = Readonly<{ theme: string; graphics: string; }>;
export type AppearanceSnapshot = Appearance & { readonly session: AccountSession | null; readonly ready: boolean; };
const MAX_ACCOUNTS = 128;
const validId = (id: unknown): id is string => typeof id === "string" && /^[0-9]{1,32}$/.test(id);
function normalize(value: unknown): Appearance {
    const raw = value as Partial<Appearance> | null;
    const theme = typeof raw?.theme === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(raw.theme) ? raw.theme : "default";
    return Object.freeze({
        theme,
        graphics: writeGraphicsPreference(normalizeGraphicsMotion(readGraphicsPreference(raw?.graphics), supportsUltra(theme)))
    });
}
function decode(raw: string): Map<string, Appearance> {
    const parsed: unknown = JSON.parse(raw || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid appearance preferences.");
    const entries = Object.entries(parsed);
    if (entries.length > MAX_ACCOUNTS) throw new Error("Appearance account capacity exceeded.");
    const map = new Map<string, Appearance>();
    for (const [id, value] of entries) {
        if (!validId(id) || !value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid appearance account.");
        map.set(id, normalize(value));
    }
    return map;
}
export function createAccountAppearance(ports: {
    capture(): AccountSession | null;
    read(): string;
    write(value: string): void;
    legacy(session: AccountSession | null): Appearance;
}) {
    let running = false, changing = false, revision = 0;
    let snapshot: AppearanceSnapshot = Object.freeze({ ...normalize(null), session: null, ready: false });
    const listeners = new Set<() => void>();
    function publish(next: AppearanceSnapshot) {
        if (snapshot.session === next.session && snapshot.theme === next.theme && snapshot.graphics === next.graphics && snapshot.ready === next.ready) return;
        snapshot = Object.freeze(next);
        for (const listener of [...listeners]) { try { listener(); } catch { /* Isolate views. */ } }
    }
    function refresh() {
        if (!running) return;
        const epoch = ++revision;
        const session = ports.capture();
        let value = normalize(null), ready = !!session && validId(session.accountId);
        try {
            value = normalize(ports.legacy(session));
            if (ready && session) value = decode(ports.read()).get(session.accountId) ?? value;
        } catch {
            ready = false;
            if (snapshot.session === session) value = snapshot;
        }
        if (running && revision === epoch && ports.capture() === session) publish({ theme: value.theme, graphics: value.graphics, session, ready });
    }
    function update(expected: AccountSession | null, patch: Partial<Appearance>): boolean {
        if (!running || changing || !expected || ports.capture() !== expected || !validId(expected.accountId)) return false;
        changing = true;
        try {
            const map = decode(ports.read());
            const old = map.get(expected.accountId) ?? normalize(ports.legacy(expected));
            const next = normalize({ ...old, ...patch });
            if (ports.capture() !== expected || !running) return false;
            if (next.theme !== old.theme || next.graphics !== old.graphics) {
                if (!map.has(expected.accountId) && map.size >= MAX_ACCOUNTS) throw new Error("Appearance account capacity exceeded.");
                map.set(expected.accountId, next);
                ports.write(JSON.stringify(Object.fromEntries(map)));
            }
            return running && ports.capture() === expected;
        } finally { changing = false; refresh(); }
    }
    return {
        start() { running = true; refresh(); },
        stop() { running = false; revision++; publish({ ...normalize(null), session: null, ready: false }); },
        refresh, update,
        getSnapshot: () => snapshot,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
    };
}
