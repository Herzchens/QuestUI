// A compositor experiment. Only geometry is encoded; no screen, DOM or
// GPU readback. A narrow mask prevents full-pane text distortion.
export function liquidDisplacementMap(source:Uint8ClampedArray,sw:number,sh:number){
    if(!Number.isInteger(sw)||!Number.isInteger(sh)||sw<1||sh<1||sw>1024||sh>1024||source.length!==sw*sh*4)throw Error("Invalid lens geometry.");
    const scale=Math.min(1,512/Math.max(sw,sh)),width=Math.max(1,Math.ceil(sw*scale)),height=Math.max(1,Math.ceil(sh*scale));
    const displacement=new Uint8ClampedArray(width*height*4),mask=new Uint8ClampedArray(displacement.length);
    const at=(x:number,y:number)=>4*(Math.max(0,Math.min(sh-1,y))*sw+Math.max(0,Math.min(sw-1,x)));
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const sx=Math.min(sw-1,Math.floor((x+.5)*sw/width)),sy=Math.min(sh-1,Math.floor((y+.5)*sh/height));
        const j=at(sx,sy),i=4*(y*width+x),id=source[j+1],h=source[j]/255;
        displacement[i]=displacement[i+1]=128;displacement[i+2]=128;displacement[i+3]=255;
        if(!id||source[j+2]!==255)continue;
        // An adjacent material is not part of this surface.
        const depth=(a:number,b:number)=>{
            if(a<0||b<0||a>=sw||b>=sh)return 0;
            const k=at(a,b);return source[k+1]===id?source[k]/255:0;
        };
        const gx=depth(sx+1,sy)-depth(sx-1,sy),gy=depth(sx,sy+1)-depth(sx,sy-1),g=Math.hypot(gx,gy);
        if(g<.025)continue;
        const weight=Math.min(1,g*3.5);
        // The gradient points towards the thicker interior of the lens.
        displacement[i]=128+100*gx/g*weight;displacement[i+1]=128+100*gy/g*weight;
        mask[i]=mask[i+1]=mask[i+2]=255;mask[i+3]=Math.round(220*Math.min(1,(g-.025)*5)*(h>.8 ? .55 : 1));
    }
    return {width,height,displacement,mask};
}
const NS="http://www.w3.org/2000/svg",FLAG="data-questui-liquid-refraction-preview";
let serial=0;
export function createLiquidBackdrop(root:HTMLElement,geometry:HTMLCanvasElement,transparency:MediaQueryList,reducedMotion:boolean,invalidate:()=>void,defer:(fn:()=>void)=>void){
    const doc=root.ownerDocument,win=doc.defaultView!;
    let svg:SVGSVGElement|undefined,overlay:HTMLDivElement|undefined,dirty=true,stableAt=0,closed=false;
    const remove=()=>{overlay?.remove();svg?.remove();overlay=svg=undefined;};
    function mark(){if(closed)return;dirty=true;remove();if(transparency.matches||root.getAttribute(FLAG)!=="true")root.dataset.questuiLiquidRefraction="off";invalidate();}
    const observer=new MutationObserver(mark);
    observer.observe(root,{attributes:true,attributeFilter:[FLAG]});
    transparency.addEventListener("change",mark);
    defer(()=>{closed=true;observer.disconnect();transparency.removeEventListener("change",mark);remove();root.removeAttribute(FLAG);delete root.dataset.questuiLiquidRefraction;});
    root.dataset.questuiLiquidRefraction="off";
    function update(rect:DOMRectReadOnly,elapsed:number,changed:boolean){
        if(closed)return;
        if(root.getAttribute(FLAG)!=="true"||transparency.matches){
            remove();dirty=true;root.dataset.questuiLiquidRefraction="off";return;
        }
        if(!win.CSS.supports("backdrop-filter",'url("#questui-liquid-probe")')||!win.CSS.supports("mask-image","linear-gradient(black,transparent)")){
            remove();root.dataset.questuiLiquidRefraction="unsupported";return;
        }
        if(changed){dirty=true;stableAt=elapsed;remove();}
        if(!dirty)return;
        // Never re-encode PNG maps at animation frame rate. Drop the preview
        // during geometry churn, then restore it after the surface settles.
        if(!reducedMotion&&elapsed-stableAt<.18){root.dataset.questuiLiquidRefraction="settling";return;}
        dirty=false;
        try{
            const ctx=geometry.getContext("2d");if(!ctx)throw Error("Geometry unavailable.");
            const source=ctx.getImageData(0,0,geometry.width,geometry.height);
            const map=liquidDisplacementMap(source.data,source.width,source.height);
            const canvas=doc.createElement("canvas");canvas.width=map.width;canvas.height=map.height;
            const out=canvas.getContext("2d");if(!out)throw Error("Displacement map unavailable.");
            const encode=(bytes:Uint8ClampedArray)=>{
                const image=out.createImageData(map.width,map.height);image.data.set(bytes);out.putImageData(image,0,0);
                const url=canvas.toDataURL("image/png");if(!url.startsWith("data:image/png"))throw Error("Invalid map encoding.");
                return url;
            };
            const displacementURL=encode(map.displacement),maskURL=encode(map.mask);canvas.width=canvas.height=1;
            let id:string;do{id="questui-liquid-displacement-"+(++serial);}while(doc.getElementById(id));
            svg=doc.createElementNS(NS,"svg");svg.setAttribute("class","quest-ui-liquid-ultra-backdrop-preview");svg.setAttribute("aria-hidden","true");
            svg.style.cssText="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;";
            const filter=doc.createElementNS(NS,"filter");
            filter.setAttribute("id",id);filter.setAttribute("filterUnits","userSpaceOnUse");filter.setAttribute("primitiveUnits","userSpaceOnUse");filter.setAttribute("color-interpolation-filters","sRGB");
            const image=doc.createElementNS(NS,"feImage");image.setAttribute("href",displacementURL);image.setAttribute("preserveAspectRatio","none");image.setAttribute("result","lens");
            const displace=doc.createElementNS(NS,"feDisplacementMap");displace.setAttribute("in","SourceGraphic");displace.setAttribute("in2","lens");displace.setAttribute("scale","9");displace.setAttribute("xChannelSelector","R");displace.setAttribute("yChannelSelector","G");
            for(const element of [filter,image,displace])for(const [name,value] of Object.entries({x:"0",y:"0",width:String(rect.width),height:String(rect.height)}))element.setAttribute(name,value);
            filter.append(image,displace);svg.append(filter);
            overlay=doc.createElement("div");overlay.className="quest-ui-liquid-ultra-backdrop-preview";overlay.setAttribute("aria-hidden","true");
            overlay.style.maskImage='url("'+maskURL+'")';overlay.style.backdropFilter='url("#'+id+'")';
            root.append(svg,overlay);
            // This is only a syntax/attachment status, not proof of pixel displacement.
            root.dataset.questuiLiquidRefraction="preview";
        }catch{remove();root.dataset.questuiLiquidRefraction="unavailable";}
    }
    return {update};
}
