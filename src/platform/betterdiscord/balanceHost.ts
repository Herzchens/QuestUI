import { createAccountSessionLifecycle } from "../../plugin/accountSessionState";

const account = createAccountSessionLifecycle(() => (globalThis as any).BdApi?.Webpack?.getStore("UserStore"));
export const startAccountSession = account.start;
export const invalidateAccountSession = account.invalidate;
export const stopAccountSession = account.stop;
export const captureAccountSession = account.capture;
export const isCurrentAccountSession = account.isCurrent;

// The shared balance service supplies Discord's action signatures and handles coalescing.
export function findByCodeLazy(...keys: string[]) {
    return () => {
        const action = (globalThis as any).BdApi.Webpack.getByStrings(...keys, { searchExports: true });
        if (typeof action !== "function") throw new Error("Discord native action unavailable");
        return action();
    };
}
