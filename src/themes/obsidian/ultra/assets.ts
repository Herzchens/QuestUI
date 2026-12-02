import { prepareObsidianMaterial, type ObsidianMaterial } from "./material";

export const MATERIAL_WIDTH = 1120, MATERIAL_HEIGHT = 180, MATERIAL_LAYERS = 11;
export interface MaterialSource { readonly surface: string; readonly mask: string; readonly core: readonly [number,number]; }

/** Only the existing embedded authored assets may enter the texture pipeline. */
export function embeddedMaterialUrl(value: string, mime: "jpeg" | "png"): string | null {
    const match = /^url\(["']?(data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+)["']?\)$/.exec(value.trim());
    return match && match[2] === mime && match[1].length <= 4_000_000 ? match[1] : null;
}
function corePosition(value: string): readonly [number,number] {
    const m = /^(\d+)%\s+(\d+)%$/.exec(value.trim());
    return m ? [Math.min(1,+m[1]/100),Math.min(1,+m[2]/100)] : [.7,.5];
}
export function readMaterialSources(root: HTMLElement): MaterialSource[] {
    const doc=root.ownerDocument,win=doc.defaultView!;
    const probe=doc.createElement("article");
    probe.className="quest-ui-card";
    probe.style.display="none";
    probe.setAttribute("aria-hidden","true");
    root.appendChild(probe);
    try {
        const sources: MaterialSource[]=[];
        for(let i=0;i<MATERIAL_LAYERS;i++){
            const shell=i===MATERIAL_LAYERS-1;
            probe.dataset.obsidianFracture=String(i);
            const style=win.getComputedStyle(shell?root:probe);
            const maskProperty = shell ? ("--quest-ui-obsidian-shell-fissures") : "--quest-ui-obsidian-fracture-lines";
            const surfaceProperty=shell ? ("--quest-ui-obsidian-shell-facets") : "--quest-ui-obsidian-fracture-facets";
            const surface=embeddedMaterialUrl(style.getPropertyValue(surfaceProperty),"jpeg");
            const mask=embeddedMaterialUrl(style.getPropertyValue(maskProperty),"png");
            if(!surface||!mask)throw Error("Missing original authored Obsidian material "+i);
            sources.push({surface,mask,core:shell?[.76,.52]:corePosition(style.getPropertyValue("--quest-ui-obsidian-core-position"))});
        }
        return sources;
    }finally{probe.remove();}
}
export function decodeMaterialPixels(doc: Document, url: string, signal: AbortSignal): Promise<Uint8ClampedArray> {
    return new Promise((resolve,reject)=>{
        const image=doc.createElement("img");
        const win=doc.defaultView!;
        let done=false;
        const finish=(error?:unknown,pixels?:Uint8ClampedArray)=>{
            if(done)return;
            done=true;win.clearTimeout(timeout);signal.removeEventListener("abort",abort);
            image.onload=image.onerror=null;image.removeAttribute("src");
            if(error||!pixels)reject(error??Error("Missing material pixels"));else resolve(pixels);
        };
        const abort=()=>finish(Error("Material decode cancelled"));
        const timeout=win.setTimeout(()=>finish(Error("Material decode timed out")),5000);
        signal.addEventListener("abort",abort,{once:true});
        if(signal.aborted)return abort();
        image.onerror=()=>finish(Error("Material image decode failed"));
        image.onload=()=>{
            const canvas=doc.createElement("canvas");
            try{
                if(image.naturalWidth!==MATERIAL_WIDTH||image.naturalHeight!==MATERIAL_HEIGHT)throw Error("Invalid material dimensions");
                canvas.width=MATERIAL_WIDTH;canvas.height=MATERIAL_HEIGHT;
                const ctx=canvas.getContext("2d",{willReadFrequently:true});
                if(!ctx)throw Error("Material sampling unavailable");
                ctx.imageSmoothingEnabled=true;
                ctx.imageSmoothingQuality="high";
                ctx.drawImage(image,0,0,MATERIAL_WIDTH,MATERIAL_HEIGHT);
                finish(undefined,ctx.getImageData(0,0,canvas.width,canvas.height).data);
            }catch(error){finish(error);}
            finally{canvas.width=canvas.height=1;}
        };
        image.src=url;
    });
}
export async function loadMaterial(doc: Document, source: MaterialSource, signal: AbortSignal): Promise<ObsidianMaterial> {
    const mask=await decodeMaterialPixels(doc,source.mask,signal);
    const surface=await decodeMaterialPixels(doc,source.surface,signal);
    if(signal.aborted)throw Error("Material decode cancelled");
    return prepareObsidianMaterial({width:MATERIAL_WIDTH,height:MATERIAL_HEIGHT,mask,surface,core:source.core});
}
