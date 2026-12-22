import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

function invalidCalls(source, path) {
    const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
    const errors = [];
    function visit(node) {
        if (ts.isCallExpression(node)) {
            const target = node.expression;
            const name = ts.isIdentifier(target) ? target.text : ts.isPropertyAccessExpression(target) ? target.name.text : "";
            const nativeBoundary = path === "src/platform/betterdiscord/toast.ts" && ts.isPropertyAccessExpression(target)
                && ts.isIdentifier(target.expression) && target.expression.text === "ui";
            if (name === "showToast" && !nativeBoundary && (!node.arguments.length || !ts.isObjectLiteralExpression(node.arguments[0]))) {
                errors.push(ast.getLineAndCharacterOfPosition(node.getStart()).line + 1);
            }
        }
        ts.forEachChild(node, visit);
    }
    visit(ast);
    return errors;
}
assert.deepEqual(invalidCalls('showToast( { text: "ok" }); function showToast({ text }) {}', "src/test.ts"), []);
assert.deepEqual(invalidCalls('showToast("bad");', "src/test.ts"), [1]);
assert.deepEqual(invalidCalls('ui.showToast("bad");', "src/test.ts"), [1]);
assert.deepEqual(invalidCalls('ui.showToast(text);', "src/platform/betterdiscord/toast.ts"), []);
const root = fileURLToPath(new URL("../../", import.meta.url));
function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const file = join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
            const path = relative(root, file).replaceAll("\\", "/");
            assert.deepEqual(invalidCalls(readFileSync(file, "utf8"), path), [], "Invalid toast contract in " + path);
        }
    }
}
walk(join(root, "src"));
console.log("Shared object-form toast contract and explicit BetterDiscord boundary PASS");
