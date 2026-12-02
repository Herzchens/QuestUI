import assert from "node:assert/strict";
import { prepareObsidianMaterial, scatterObsidianLight } from "../../src/themes/obsidian/ultra/material";
import { fracturePulse } from "../../src/themes/obsidian/ultra/physics";
import { embeddedMaterialUrl } from "../../src/themes/obsidian/ultra/assets";
import { artworkTint, rewardTransition, cardEnergy } from "../../src/themes/obsidian/ultra/scene";
import { parseLightColor } from "../../src/themes/obsidian/ultra/lighting";

const width = 16, height = 12;
const mask = new Uint8Array(width * height * 4);
const pixel = (x: number, y: number) => (y * width + x) * 4;
const line = [[2,2],[3,2],[4,2],[5,2],[5,3],[5,4],[5,5],[6,5],[7,5],[8,5],[12,9]];
for (const [x,y] of line) mask[pixel(x,y)+3] = 255;
const input = { width, height, mask, core: [2/(width-1),2/(height-1)] as const };
const maps = prepareObsidianMaterial(input);
const channel = (x: number,y: number,c: number) => maps.fissure[pixel(x,y)+c];
const path = (x: number,y: number) => channel(x,y,1)*256+channel(x,y,2);
assert.equal(path(2,2),0);
assert.ok(path(5,4)>path(4,2));
assert.equal(path(8,5),65535);
assert.equal(channel(12,9,0),255);
assert.equal(channel(12,9,3),0,"disconnected crack retains emission but receives no impulse");
assert.equal(channel(0,0,3),0);
assert.equal(maps.emission[pixel(5,4)],255);
assert.equal(maps.emission[pixel(4,4)],0,"scattering cannot create another emissive core");
assert.ok(maps.emission[pixel(4,4)+1]>0,"nearby wall receives bounded scatter");
assert.ok(maps.emission[pixel(2,2)+3]>maps.emission[pixel(15,11)+3],"core falloff anchored to authored position");
assert.equal(maps.emission[pixel(15,0)+1],0,"narrow scatter has finite support");
assert.ok(maps.emission[pixel(2,2)+2]>0,"bright core contributes to filtered halo");
assert.deepEqual(prepareObsidianMaterial(input),maps);
{
    const dark=new Uint8Array(mask.length),light=new Uint8Array(mask.length).fill(70);
    const darkMaps=prepareObsidianMaterial({...input,surface:dark});
    const lightMaps=prepareObsidianMaterial({...input,surface:light});
    assert.deepEqual(darkMaps.fissure,maps.fissure,"stone refinement must never change the authored fracture graph");
    assert.deepEqual(lightMaps.fissure,maps.fissure);
    assert.ok(lightMaps.emission[pixel(4,4)+1]>darkMaps.emission[pixel(4,4)+1],"existing facet luminance guides nearby reflection");
    assert.equal(lightMaps.emission[pixel(4,4)],0,"stone cannot create a direct emission source");
    assert.throws(()=>prepareObsidianMaterial({...input,surface:new Uint8Array(1)}),RangeError);
}
const empty=prepareObsidianMaterial({...input,mask:new Uint8Array(mask.length)});
assert.equal(empty.longestPath,0);
assert.ok(empty.fissure.every(v=>v===0));
assert.ok(empty.emission.every((v,i)=>i%4===3||v===0),"empty mask emits no light");
assert.throws(()=>prepareObsidianMaterial({...input,width:0}),RangeError);
assert.throws(()=>prepareObsidianMaterial({...input,width:2048,height:2048}),RangeError);
assert.throws(()=>prepareObsidianMaterial({...input,core:[NaN,0]}),RangeError);
assert.throws(()=>prepareObsidianMaterial({...input,mask:new Uint8Array(0)}),RangeError);
assert.ok(fracturePulse(.5,true,.55,false)>.4);
assert.ok(fracturePulse(.5,true,.55,false)>fracturePulse(.9,true,.55,false));
assert.equal(fracturePulse(.5,false,.55,false),0);
assert.equal(fracturePulse(.5,true,.55,true),0);
assert.equal(fracturePulse(.5,true,1.6,false),0);
console.log("Obsidian Ultra: authored-mask emission, graph connectivity, deterministic maps and bounded impulses PASS");

assert.equal(embeddedMaterialUrl('url("data:image/png;base64,AA==")',"png"),"data:image/png;base64,AA==");
assert.equal(embeddedMaterialUrl('url(data:image/jpeg;base64,AA==)',"jpeg"),"data:image/jpeg;base64,AA==");
assert.equal(embeddedMaterialUrl('url("https://example.com/mask.png")',"png"),null);
assert.equal(embeddedMaterialUrl('url("data:image/svg+xml;base64,AA==")',"png"),null);
assert.equal(embeddedMaterialUrl('url("data:image/jpeg;base64,AA==")',"png"),null);
assert.deepEqual(artworkTint("255 128 0"),[1,128/255,0]);
assert.deepEqual(artworkTint("999 0 0"),[143/255,130/255,205/255]);
assert.equal(rewardTransition("quest-ui-card quest-ui-card-in-progress","quest-ui-card quest-ui-card-claimable"),true);
assert.equal(rewardTransition("quest-ui-card quest-ui-card-available","quest-ui-card quest-ui-card-available quest-ui-card-ignored"),false);

assert.deepEqual(parseLightColor("#f83"),[1,136/255,51/255,1]);
assert.deepEqual(parseLightColor("rgb(255 128 0 / 50%)"),[1,128/255,0,.5]);
assert.deepEqual(parseLightColor("rgba(0, 128, 255, 0.6)"),[0,128/255,1,.6]);
assert.deepEqual(parseLightColor("color(srgb 0.2 0.5 1 / 0.8)"),[.2,.5,1,.8]);
assert.equal(parseLightColor("color(display-p3 1 0 0)"),null);
assert.equal(parseLightColor("transparent"),null);
assert.equal(parseLightColor("rgb(1 2 3 / 0)"),null);

assert.ok(cardEnergy("quest-ui-card-claimable")>cardEnergy("quest-ui-card-in-progress"));
assert.ok(cardEnergy("quest-ui-card-expired")<cardEnergy("quest-ui-card-claimed"));
assert.ok(cardEnergy("quest-ui-card-in-progress quest-ui-card-ignored")<cardEnergy("quest-ui-card-in-progress"));

// Sparse convolution must preserve the old gather output exactly, including
// edge clipping, tiny textures, a dense field and an entirely dark field.
function gatherReference(source:Float32Array,w:number,h:number,radius:number,sigma:number){
    const kernel=Array.from({length:radius*2+1},(_,i)=>Math.exp(-((i-radius)**2)/(2*sigma*sigma)));
    const total=kernel.reduce((a,b)=>a+b,0);
    for(let i=0;i<kernel.length;i++)kernel[i]/=total;
    const tmp=new Float32Array(source.length),out=new Float32Array(source.length);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        let value=0;
        for(let k=-radius;k<=radius;k++)if(x+k>=0&&x+k<w)value+=source[y*w+x+k]*kernel[k+radius];
        tmp[y*w+x]=value;
    }
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        let value=0;
        for(let k=-radius;k<=radius;k++)if(y+k>=0&&y+k<h)value+=tmp[(y+k)*w+x]*kernel[k+radius];
        out[y*w+x]=value;
    }
    return out;
}
for(const [w,h] of [[1,1],[2,17],[31,19],[1120,180]]){
    for(const [radius,sigma] of [[3,1.25],[10,4]]){
        for(const density of [0,.025,1]){
            const source=Float32Array.from({length:w*h},(_,i)=>{
                const v=((Math.imul(i+19,2654435761)>>>0)%10000)/10000;
                return v<density?v:0;
            });
            assert.deepEqual(scatterObsidianLight(source,w,h,radius,sigma),gatherReference(source,w,h,radius,sigma));
        }
    }
}
