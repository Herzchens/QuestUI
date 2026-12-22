import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ts from "typescript";

import * as logic from "../../src/dashboard/graphicsLogic";
import * as controller from "../../src/graphics/controller";
import { graphicsRootClasses, graphicsQualityPolicy } from "../../src/graphics/policy";

// Execute the actual selector component and handlers using a minimal hook host.
// This deliberately does not claim to reproduce Discord React scheduling.
type Node = { type: any; props: Record<string, any>; children: any[]; };
const parentHooks: any[] = [], menuHooks: any[] = [];
let hooks: any[] = [], cursor = 0;
function renderWith<T>(storage: any[], fn: () => T): T {
    const old = hooks, oldCursor = cursor;
    hooks = storage;
    cursor = 0;
    try { return fn(); }
    finally { hooks = old; cursor = oldCursor; }
}
function useState(initial: any) {
    const scope = hooks, i = cursor++;
    if (!(i in scope)) scope[i] = typeof initial === "function" ? initial() : initial;
    return [scope[i], (next: any) => { scope[i] = typeof next === "function" ? next(scope[i]) : next; }];
}
function useRef(initial: any) {
    const i = cursor++;
    if (!(i in hooks)) hooks[i] = { current: initial };
    return hooks[i];
}
const React = {
    createElement(type: any, props: any, ...children: any[]): Node { return { type, props: props ?? {}, children }; },
    useId: () => "test"
};
const Popout = { Animation: { NONE: 0 } };
let preference = "3", systemReduced = false, theme = "unsupported-test-theme";
let session = { accountId: "1", generation: 1 };
const writes: string[] = [];
const settings = {
    use: () => ({ dashboardGraphicsPreference: preference }),
    store: {
        get dashboardGraphicsPreference() { return preference; },
        set dashboardGraphicsPreference(value: string) { preference = value; writes.push(value); }
    }
};
const modules: Record<string, any> = {
    "@webpack/common": { React, Popout, useState, useRef, showToast: (_value: unknown) => {} },
    "../plugin/appearance": {
        useAccountAppearance: () => ({ graphics: preference, theme, session, ready: true }),
        getAccountAppearance: () => ({ graphics: preference, theme, session, ready: true }),
        updateAccountAppearance: (expected: unknown, patch: { graphics: string; }) => {
            if (expected !== session) return false;
            if (preference !== patch.graphics) settings.store.dashboardGraphicsPreference = patch.graphics;
            return true;
        }
    },
    "../graphics/controller": controller,
    "../graphics/runtime": { useSystemReducedMotion: () => systemReduced },
    "../themes/runtime": { useDashboardThemeClassName: (...classes: string[]) => ["quest-ui-theme","quest-ui-theme-default",...graphicsRootClasses(preference, systemReduced),...classes].join(" ") },
    "./graphicsLogic": logic
};
const source = readFileSync(new URL("../../src/dashboard/DashboardGraphicsControl.tsx", import.meta.url), "utf8");
const output = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const mod = { exports: {} as Record<string, any> };
new Function("require","module","exports", output)((name: string) => {
    assert.ok(Object.hasOwn(modules,name), "Unexpected dependency " + name);
    return modules[name];
}, mod, mod.exports);

function find(node: any, predicate: (node: Node) => boolean): Node | undefined {
    if (Array.isArray(node)) {
        for (const item of node) { const match = find(item,predicate); if (match) return match; }
    } else if (node && typeof node === "object" && "type" in node) {
        if (predicate(node)) return node;
        return find(node.children,predicate);
    }
    return undefined;
}
function text(node: any): string {
    if (Array.isArray(node)) return node.map(text).join(" ");
    return typeof node === "string" ? node : node && typeof node === "object" && "children" in node ? text(node.children) : "";
}
function view() {
    const childControl: Node = mod.exports.DashboardGraphicsControl();
    const popout: Node = renderWith(parentHooks, () => childControl.type(childControl.props));
    const trigger: Node = popout.children[0](null,{isShown:popout.props.shouldShow});
    if (!popout.props.shouldShow) {
        menuHooks.length = 0;
        return { popout, trigger, menu: null, slider: null };
    }
    const child: Node = popout.props.renderPopout();
    const menu: Node = renderWith(menuHooks, () => child.type(child.props));
    const slider = find(menu,n => n.props.role === "slider");
    assert.ok(slider);
    return { popout, trigger, menu, slider };
}
const target = { getBoundingClientRect: () => ({left:0,width:300}), focus() {}, setPointerCapture() {} };
const ev = (x: number, pointerId = 7) => ({button:0,pointerId,clientX:x,currentTarget:target});
function slider() { const s = view().slider; assert.ok(s); return s.props; }
function click(label: string) {
    const button = find(view().menu,n => n.props["aria-label"] === label);
    assert.ok(button, label); button.props.onClick();
}
function key(key: string) { slider().onKeyDown({key,preventDefault(){}}); }
function index(expected: number | "light") { assert.equal(view().trigger.props["data-graphics-index"],expected); }
function close() { view().popout.props.onRequestClose(); view(); }
function open() { view().trigger.props.onClick(); view(); }

index(3); open();
slider().onPointerDown(ev(14)); index(0);
slider().onPointerMove(ev(82)); index(1);
slider().onPointerMove(ev(218,99)); index(1);
slider().onPointerMove(ev(150)); index(2);
assert.deepEqual(writes, [], "Drag preview must not persist intermediate detents");
slider().onPointerUp(ev(150)); index(2);
assert.deepEqual(writes, ["2"], "Exactly one write on pointer release");
slider().onPointerDown(ev(14)); index(0);
slider().onPointerCancel(ev(14)); index(2);
assert.deepEqual(writes, ["2"], "Pointer cancellation must not persist");
slider().onPointerDown(ev(286)); index(4);
slider().onPointerUp(ev(286)); index(4);
slider().onLostPointerCapture(ev(286)); index(4);
assert.deepEqual(writes, ["2"], "Locked Ultra cannot change applied quality");
assert.match(text(view().menu), /Coming Soon/);
assert.ok(find(view().menu,n => n.type?.name === "LockIcon"));
click("Reduce Motion"); index(4);
assert.equal(preference,"2:reduced");
assert.doesNotMatch(text(view().menu), /Reduced Motion/);
close(); index(2);
open(); click("Light mode"); index("light");
assert.equal(preference,"light");
click("Light mode"); index(0);
assert.equal(preference,"0");
assert.equal(view().trigger.props["data-graphics-reduced"],false);
click("Light mode"); index("light");
const beforeCancel = writes.length;
slider().onPointerDown(ev(150)); index(2);
slider().onPointerCancel(ev(150)); index("light");
assert.equal(writes.length,beforeCancel);
slider().onPointerDown(ev(286)); slider().onPointerUp(ev(286)); index(4);
assert.equal(preference,"0:reduced","Dragging out of Light clears its override without applying Ultra");
close(); index(0);
open(); key("End"); index(4); assert.equal(preference,"0:reduced");
key("ArrowLeft"); index(3); assert.equal(preference,"3:reduced");
click("Reduce Motion"); assert.equal(preference,"3");
systemReduced=true;
assert.equal(view().trigger.props["data-graphics-reduced"],true);
assert.match(view().menu?.props.className,/quest-ui-reduced-motion/);
assert.match(text(view().menu),/Reduced Motion/);
systemReduced=false;
const beforeClose = writes.length;
slider().onPointerDown(ev(14)); index(0);
close(); index(3);
assert.equal(writes.length,beforeClose,"Closing an active drag must discard it");
console.log("Actual Graphics selector handlers: pointer preview, single commit, cancellation, Ultra, Light, keyboard and OS motion PASS");

open(); const stale = slider(); stale.onPointerDown(ev(14));
session = { accountId: "2", generation: 2 }; preference = "1";
const count = writes.length; stale.onPointerUp(ev(14));
assert.equal(writes.length, count); assert.equal(preference, "1");

close();theme="default";preference="3";const beforeUltra=writes.length;
open();key("End");index(4);
assert.equal(preference,"4");assert.equal(writes.length,beforeUltra+1);
assert.match(text(view().menu),/Ultra Quality/);
assert.match(text(view().menu),/Incompatible with OpenAsar/);
assert.match(text(view().menu),/Hardware Acceleration/);
assert.ok(!find(view().menu,n=>n.type?.name==="LockIcon"));
close();parentHooks.length=0;index(4);
open();
const disabledMotion=find(view().menu,n=>n.props["aria-label"]==="Reduce Motion");
assert.equal(disabledMotion?.props.disabled,true);
assert.equal(disabledMotion?.props["aria-pressed"],false);
assert.match(disabledMotion?.props.title,/unavailable in Ultra/);
const beforeLocked=writes.length;
click("Reduce Motion");assert.equal(preference,"4");assert.equal(writes.length,beforeLocked);
assert.doesNotMatch(text(view().menu),/Reduced Motion/);
systemReduced=true;assert.match(text(view().menu),/System Reduced Motion/);
systemReduced=false;
close();theme="sakura";parentHooks.length=0;index(4);assert.equal(preference,"4");
open();assert.match(text(view().menu),/Ultra Quality/);assert.equal(find(view().menu,n=>n.props["aria-label"]==="Reduce Motion")?.props.disabled,true);close();
theme="terminal";parentHooks.length=0;index(4);assert.equal(preference,"4");
theme="origami";parentHooks.length=0;index(4);assert.equal(preference,"4");
theme="unsupported-test-theme";parentHooks.length=0;index(3);assert.equal(preference,"4");
open();key("End");assert.ok(find(view().menu,n=>n.type?.name==="LockIcon"));
assert.equal(find(view().menu,n=>n.props["aria-label"]==="Reduce Motion")?.props.disabled,false);close();
theme="default";parentHooks.length=0;index(4);assert.equal(preference,"4");
open();key("ArrowLeft");index(3);assert.equal(preference,"3");
click("Reduce Motion");assert.equal(preference,"3:reduced");
key("End");assert.equal(preference,"4");
click("Light mode");assert.equal(preference,"light");index("light");close();
console.log("Ultra motion lock, locked theme fallback, OS accessibility and Light escape PASS");

// Exercise the actual Dashboard -> QuestCard -> TerminalPanorama expressions
// against production graphics policy. This is not a Discord React mount.
{
    const parse = (path: string) => ts.createSourceFile(path, readFileSync(new URL(path, import.meta.url), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const dashboard = parse("../../src/dashboard/QuestDashboard.tsx");
    const card = parse("../../src/dashboard/QuestCard.tsx");
    const panorama = parse("../../src/themes/terminal/TerminalPanorama.tsx");
    function all(root: ts.Node, predicate: (node: ts.Node) => boolean): ts.Node[] {
        const matches: ts.Node[] = [];
        function visit(node: ts.Node) { if (predicate(node)) matches.push(node); ts.forEachChild(node, visit); }
        visit(root);
        return matches;
    }
    function initializer(root: ts.Node, name: string): ts.Expression {
        const matches = all(root, n => ts.isVariableDeclaration(n) && n.name.getText() === name && !!n.initializer);
        assert.equal(matches.length, 1, "Expected one declaration of " + name);
        return (matches[0] as ts.VariableDeclaration).initializer!;
    }
    function prop(root: ts.Node, component: string, name: string): ts.Expression {
        const elements = all(root, n => (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && n.tagName.getText() === component);
        assert.equal(elements.length, 1, "Expected one " + component);
        const attr = (elements[0] as ts.JsxSelfClosingElement).attributes.properties.find(n => ts.isJsxAttribute(n) && n.name.getText() === name);
        assert.ok(attr && ts.isJsxAttribute(attr) && attr.initializer && ts.isJsxExpression(attr.initializer) && attr.initializer.expression);
        return attr.initializer.expression;
    }
    const policyExpression = initializer(dashboard, "graphics");
    const cardExpression = prop(dashboard, "QuestCard", "graphics");
    const ultraExpression = prop(card, "TerminalPanorama", "ultra");
    const evaluate = (expression: ts.Expression, env: Record<string, unknown>) =>
        new Function(...Object.keys(env), "return (" + expression.getText() + ");")(...Object.values(env));
    for (const theme of ["default", "liquid-glass", "obsidian", "sakura", "terminal", "origami", "christmas", "unsupported-test-theme"]) {
        for (const preference of ["0", "1", "2", "3", "4", "4:reduced", "light"]) {
            const available = logic.supportsUltra(theme);
            const policy = evaluate(policyExpression, {
                dashboardThemeId: theme,
                supportsUltra: logic.supportsUltra,
                useGraphicsQualityPolicy: (enabled = false) => graphicsQualityPolicy(preference, enabled)
            });
            const forwarded = evaluate(cardExpression, { graphics: policy });
            assert.equal(forwarded, policy, "QuestCard must receive the applied Dashboard policy");
            assert.equal(policy, graphicsQualityPolicy(preference, available), theme + " / " + preference);
            assert.equal(evaluate(ultraExpression, { graphics: forwarded }), policy.id === "ultra");
            assert.ok(graphicsRootClasses(preference, false, available).includes("quest-ui-quality-" + policy.id));
        }
    }
    const key = initializer(panorama, "key");
    assert.equal(evaluate(key, { source: "data:image/png;base64,AA", ultra: true }), "data:image/png;base64,AA");
    assert.equal(evaluate(key, { source: "data:image/png;base64,AA", ultra: false }), "data:image/png;base64,AA");
    console.log("Dashboard policy -> QuestCard -> Terminal pixel motion, all seven themes and locked fallback PASS");
}
