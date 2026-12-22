import { UserStore } from "@webpack/common";

import { createAccountSessionLifecycle } from "./accountSessionState";
export type { AccountSession } from "./accountSessionState";

const account = createAccountSessionLifecycle(() => UserStore);
export const startAccountSession = account.start;
export const invalidateAccountSession = account.invalidate;
export const stopAccountSession = account.stop;
export const captureAccountSession = account.capture;
export const isCurrentAccountSession = account.isCurrent;
