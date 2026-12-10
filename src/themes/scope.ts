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
    // Match the surface root itself as well as its descendants. An implicit
    // descendant selector inside @scope cannot reliably style its root across
    // Chromium versions. Keep original ancestor selectors and specificity.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(isolated);
    function isolate(rules: CSSRuleList): void {
        for (const rule of rules) {
            if (rule instanceof CSSStyleRule) {
                const selector = homeSelectors(rule.selectorText);
                rule.selectorText = selector;
                if (!rule.selectorText.includes(HOME_GUARD)) throw new Error("Could not isolate Home selector: " + selector);
            } else if (rule instanceof CSSGroupingRule) {
                isolate(rule.cssRules);
            }
        }
    }
    isolate(sheet.cssRules);
    return Array.from(sheet.cssRules, rule => rule.cssText).join("\n");

}

// Zero specificity, including the root itself. Pseudo-elements must follow
// the guard, and commas inside functional selectors are not list separators.
const HOME_GUARD = ":where(.quest-ui-home-surface, .quest-ui-home-surface *)";
function homeSelectors(source: string): string {
    const result: string[] = [];
    let start = 0, pseudo = -1, depth = 0, quote = "";
    const finish = (end: number) => {
        const at = pseudo < 0 ? end : pseudo;
        result.push(source.slice(start, at).trimEnd() + HOME_GUARD + source.slice(at, end));
        start = end + 1;
        pseudo = -1;
    };
    for (let i = 0; i < source.length; i++) {
        const c = source[i];
        if (c === "\\") { i++; continue; }
        if (quote) { if (c === quote) quote = ""; continue; }
        if (c === '"' || c === "'") { quote = c; continue; }
        if (c === "(" || c === "[") { depth++; continue; }
        if (c === ")" || c === "]") { depth--; continue; }
        if (depth) continue;
        if (c === ",") { finish(i); continue; }
        if (c === ":" && pseudo < 0 && (source[i + 1] === ":" || /^:(?:before|after|first-line|first-letter)(?![\w-])/i.test(source.slice(i)))) pseudo = i;
    }
    finish(source.length);
    return result.join(", ");
}
