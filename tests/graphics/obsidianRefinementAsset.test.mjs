import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const dir=new URL("../../src/themes/obsidian/",import.meta.url);
const maps=JSON.parse(readFileSync(new URL("assets/manifest.json",dir),"utf8"));
assert.equal(maps.length,11);
const css=readFileSync(new URL("fracture-assets.css",dir),"utf8");
for(const map of maps){
    const surface=readFileSync(new URL("assets/"+map.surface,dir)).toString("base64");
    const mask=readFileSync(new URL("assets/"+map.mask,dir)).toString("base64");
    assert.ok(css.includes("data:image/jpeg;base64,"+surface),"original surface "+map.name);
    assert.ok(css.includes("data:image/png;base64,"+mask),"original mask "+map.name);
}
const registry=readFileSync(new URL("../registry.ts",dir),"utf8");
assert.ok(!registry.includes("/ultra/photo-"),"do not ship substitute artwork");
const material=readFileSync(new URL("ultra/materials.css",dir),"utf8");
assert.ok(!/--quest-ui-obsidian-(?:fracture-facets|fracture-lines|shell-facets|shell-fissures)\s*:/.test(material),"Ultra must not replace original artwork or masks");
console.log("Obsidian Ultra: original eleven authored material pairs retained");
