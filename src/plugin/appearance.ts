import { React, UserStore } from "@webpack/common";
import { captureAccountSession } from "./accountSession";
import settings from "./settings";
import { createAccountAppearance } from "./appearanceLogic";

const appearance = createAccountAppearance({
    capture: captureAccountSession,
    read: () => settings.store.accountAppearancePreferences,
    write: value => { settings.store.accountAppearancePreferences = value; },
    legacy: () => ({ theme: settings.store.dashboardTheme, graphics: settings.store.dashboardGraphicsPreference })
});
let release: (() => void) | undefined;
export function startAccountAppearance() {
    if (release) return;
    appearance.start();
    const store = UserStore;
    release = () => store.removeChangeListener(appearance.refresh);
    store.addChangeListener(appearance.refresh);
    appearance.refresh();
}
export function stopAccountAppearance() {
    appearance.stop();
    release?.();
    release = undefined;
}
export const refreshAccountAppearance = appearance.refresh;
export const getAccountAppearance = appearance.getSnapshot;
export const subscribeAccountAppearance = appearance.subscribe;
export const updateAccountAppearance = appearance.update;
export function useAccountAppearance() {
    return React.useSyncExternalStore(appearance.subscribe, appearance.getSnapshot, appearance.getSnapshot);
}
