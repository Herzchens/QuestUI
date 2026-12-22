/** Translate the shared object-form notification into BetterDiscord's string-form UI API. */
export function showToast({ text }: { text: string; variant?: string; }): void {
    const ui = (globalThis as any).BdApi?.UI;
    if (ui) ui.showToast(text);
}
