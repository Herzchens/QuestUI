// Offline authoring only. Run with Node, puppeteer-core and CHROME_BIN, then
// run generateFractureAssets.mjs. The renderer never ships the master images.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const puppeteer = createRequire(import.meta.url)("puppeteer-core");
const asset = file => new URL("./assets/" + file, import.meta.url);
const maps = JSON.parse(readFileSync(asset("manifest.json"), "utf8"));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_BIN, args: process.argv.includes('--no-sandbox') ? ['--no-sandbox'] : [] });
try {
    const page = await browser.newPage();
    for (const [index, map] of maps.entries()) {
        const image = await page.evaluate(bake, index,
            readFileSync(asset("masters/" + map.surface), "base64"),
            readFileSync(asset("masters/" + map.mask), "base64"));
        writeFileSync(asset(map.surface), Buffer.from(image.surface.split(",")[1], "base64"));
        writeFileSync(asset(map.mask), Buffer.from(image.mask.split(",")[1], "base64"));
    }
} finally {
    await browser.close();
}

async function bake(index, master, mask) {
    const width = 1120, height = 180;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    async function read(data, type) {
        const img = new Image();
        img.src = "data:image/" + type + ";base64," + data;
        await img.decode();
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, width, height).data;
    }
    const stone = await read(master, "jpeg");
    const seam = await read(mask, "png");
    const output = ctx.createImageData(width, height);
    let seed = 93817 + index * 721;
    function random() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    const { sin, cos, exp, max, min, abs, sqrt } = Math;
    const bell = x => exp(-x*x);
    // Each flake starts at the lip of an existing split. Off-axis elliptical
    // bowls intersect in cusps. The percussion waves radiate from the strike,
    // not the centre of the bowl.
    const cuts = [];
    for (let x = 140; x < width; x += 36 + random()*74) {
        const col = Math.floor(x);
        let peak = 0, strike = 0;
        for (let y = 0; y < height; y++) {
            const weight = seam[4*(y*width+col)+3];
            if (weight > peak) { peak = weight; strike = y; }
        }
        if (peak < 8) strike = random() < .5 ? -8 : height + 8;
        for (const side of [-1,1]) {
            const angle = side * (.52 + random() * 1.26);
            const a = 112 + random()*133, b = a * (.36 + random()*.33);
            cuts.push({x, y:strike, a, b, c:cos(angle), s:sin(angle),
                tilt:random()-.5, phase:random()*6.28, size:.42+random()*.58});
        }
    }
    function shade(x, y, base, alpha) {
        const warp = .85*sin(x*.056+y*.027) + .37*sin(x*.17-y*.12) + .16*cos(x*.32+y*.41);
        let cut, u, v, depth = 0, second = 0;
        for (const f of cuts) {
            const dx = x-f.x, dy = y-f.y+warp;
            if (abs(dx) > f.a*2) continue;
            const i = (dx*f.c+dy*f.s)/f.a-.78;
            const j = (dy*f.c-dx*f.s)/f.b;
            // Fracture termination planes truncate the curved scar at a sharp arris.
            const z = min(1-.74*i*i-.64*j*j, 1.04-abs(j+i*f.tilt), .94-abs(i-.32*j),
                .98-abs(.68*i+.76*j)) * f.size;
            if (z > depth) {
                second = depth; depth = z; cut = f; u = i; v = j;
            } else if (z > second) second = z;
        }
        let light = 0, lip = 0, band = 0;
        if (cut) {
            const f = cut;
            const r = sqrt((u+.88)**2 + (v*.69)**2);
            const phase = r*f.a*.40 + 1.4*sin(12*r+f.phase) + f.phase;
            const waves = sin(phase) + .35*sin(phase*2.1) + .18*sin(phase*4.3);
            // Tilt the local normal with the radial derivative of the shell.
            const slope = .013 * waves + .004 * sin(y*.72 + x*.14);
            const du = u*.43 + slope*(u+.88);
            const dv = v*.62 + slope*v;
            const nx = f.c*du - f.s*dv + f.tilt*.44;
            const ny = f.s*du + f.c*dv;
            const nz = 1/sqrt(1+nx*nx+ny*ny);
            const fresnel = .04 + .96*(1-nz)**5;
            const ray = 2*nz*nz*(ny-.46*nx);
            const softbox = ray + .45 + .24*sin(nx*4+f.phase);
            const edge = (depth-second)*f.b/f.size;
            const fade = min(1,edge*.35);
            light = (3+26*bell(softbox/.22)+96*bell((softbox+.07)/.028)
                + 21*bell((ray-.72)/.12)) * (fresnel/.04) * fade;
            lip = (85+63*sin(phase*.24))*bell(edge/1.65)*(.58+.42*cos(f.phase+v*3));
            band = (3+2.5*waves)*bell((r-1.18)/.52);
        }
        const grain = (random()-.5)*3;
        const gate = .14 + .86*min(1,max(0,(x-345)/255));
        const sheen = (light+lip+band)*gate*(1-.76*alpha);
        // A narrow, offset return on the incident lip gives the seam thickness.
        const other = seam[4*(max(0,y-3)*width+min(width-1,x+2))+3]/255;
        const black = 1 + base*.94 + grain + 135 * max(0,other-alpha) * gate;
        return [black + sheen*.78, black + sheen*.84, black+2 + sheen*1.04];
    }
    for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
        const i = 4*(y*width+x);
        output.data.set([...shade(x,y,stone[i],seam[i+3]/255),255],i);
    }
    ctx.putImageData(output,0,0);
    const surface = canvas.toDataURL("image/jpeg", .94);
    // Bake the optical density once. Avoid stacking duplicate full-size CSS masks.
    for (let i=0; i<seam.length; i+=4) {
        const transmission = 1-seam[i+3]/255;
        output.data[i] = output.data[i+1] = output.data[i+2] = 255;
        output.data[i+3] = 255*(1-transmission**2.45);
    }
    ctx.putImageData(output,0,0);
    return { surface, mask: canvas.toDataURL() };
}
