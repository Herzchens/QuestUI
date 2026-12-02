export * from "./src/eventLog/native";
export { inspectQuestUICheckout, updateQuestUIRelease } from "./src/updates/questui/native";
export { inspectOrionCheckout, updateOrionRelease } from "./src/updates/orion/native";

import { readManagedProgress } from "./src/updates/progressNative";
export function readOfficialUpdateProgress(event: import("electron").IpcMainInvokeEvent,id: string) {
    return readManagedProgress(event.sender.id,id);
}
