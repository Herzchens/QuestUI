import { i18n, LocaleStore } from "@webpack/common";
import { createHomeNativeLabelMatcher, type HomeNativeLabelMatcher } from "./nativeLabels";

let locale: string | undefined;
let formatter: unknown;
let matcher: HomeNativeLabelMatcher | undefined;

export function getHomeNativeLabels(): HomeNativeLabelMatcher {
    try {
        const nextLocale = LocaleStore?.locale;
        const nextFormatter = i18n.intl;
        if (matcher && locale === nextLocale && formatter === nextFormatter) return matcher;
        const next = createHomeNativeLabelMatcher((hash, values) => {
            try {
                const message = i18n.t[hash];
                if (!message) return;
                const text = values ? nextFormatter.formatToPlainString(message, values) : nextFormatter.string(message);
                return typeof text === "string" ? text : undefined;
            } catch { return; }
        });
        if (nextLocale && nextFormatter) {
            locale = nextLocale;
            formatter = nextFormatter;
            matcher = next;
        }
        return next;
    } catch { return () => false; }
}
