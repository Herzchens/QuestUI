/** Browser-parsed scope is a guard against accidental global styling, not
 * a sandbox for untrusted CSS or network side channels. */
export function prepareScopedThemeCSS(selector: string, css: string): string {
    if (!/^\.[a-z][a-z0-9-]*$/.test(selector)) throw new TypeError("Invalid theme scope.");
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("@scope (" + selector + ") {\n" + css + "\n}");
    const rule = sheet.cssRules[0];
    if (sheet.cssRules.length !== 1 || !rule || !rule.cssText.startsWith("@scope (" + selector + ")")
        || !("cssRules" in rule) || !(rule as CSSGroupingRule).cssRules.length) {
        throw new Error("Invalid custom theme CSS or unsupported CSS scope.");
    }
    return rule.cssText;
}


// Built-in selectors predate independent Home themes. A lower scope bound
// keeps even generic selectors out of Home roots, without changing specificity.
export function scopeDashboardThemeCSS(css: string): string {
    return "@scope (:root) to (.quest-ui-home-surface) {\n" + css + "\n}";
}

export function scopeHomeThemeCSS(sources: readonly string[]): string {
    const css = sources.join("\n");
    // CSS keyframe names remain global even inside @scope (CSS Cascade 6).
    // Rename the Default copy, including references across stylesheet files.
    const names = new Set([...css.matchAll(/@(?:-webkit-)?keyframes\s+([\w-]+)/g)].map(match => match[1]));
    const isolated = css.replace(/[\w-]+/g, token => names.has(token) ? "questui-home-" + token : token);
    return "@scope (.quest-ui-home-surface) {\n" + isolated + "\n}";
}
