/** Compact, presentation-only light snapshots for the common render backend. */
export type LightColor = readonly [number,number,number,number];
export const OBSIDIAN_LIGHT_SOURCES = [
    ".quest-ui-dashboard-boost-source-tag",
    ".quest-ui-dashboard-orb-balance",
    ".quest-ui-summary-chip",
    ".quest-ui-product-update-chip",
    ".quest-ui-dashboard-notification-unread-dot",
    ".quest-ui-orion-status-dot",
    ".quest-ui-card-status-dot",
    ".quest-ui-progress-ring"
].join(",");

export function parseLightColor(input:string):LightColor|null{
    const value=input.trim().toLowerCase();
    const hex=/^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value);
    if(hex){
        const h=hex[1].length===3?[...hex[1]].map(c=>c+c).join(""):hex[1];
        return [parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255,1];
    }
    const func=/^(rgb|rgba|color)\(([^()]*)\)$/.exec(value);
    if(!func)return null;
    const srgb=func[1]==="color";
    if(srgb&&!/^srgb\s/.test(func[2]))return null;
    const parts=func[2].replace(/^srgb\s+/,"").replace(/[,/]/g," ").trim().split(/\s+/);
    if(parts.length!==3&&parts.length!==4)return null;
    const unit=(part:string,scale:number)=>{
        if(!/^[+-]?(?:\d+\.?\d*|\.\d+)%?$/.test(part))return NaN;
        return part.endsWith("%")?parseFloat(part)/100:Number(part)/scale;
    };
    const rgb=parts.slice(0,3).map(s=>unit(s,srgb?1:255));
    const alpha=parts.length===4?unit(parts[3],1):1;
    if(![...rgb,alpha].every(x=>Number.isFinite(x)&&x>=0&&x<=1)||alpha<.08)return null;
    return [rgb[0],rgb[1],rgb[2],alpha];
}

export function readObsidianLight(node:HTMLElement,win:Window):LightColor|null{
    const style=win.getComputedStyle(node);
    if(style.visibility==="hidden"||style.display==="none"||node.closest(":disabled,[aria-disabled=true]"))return null;
    const opacity=Number(style.opacity);
    if(!Number.isFinite(opacity)||opacity<.08)return null;
    const ring=node.matches(".quest-ui-progress-ring");
    const dot=node.matches(".quest-ui-card-status-dot,.quest-ui-orion-status-dot,.quest-ui-dashboard-notification-unread-dot");
    if(ring&&node.classList.contains("quest-ui-progress-expired"))return null;
    const arc=ring?node.querySelector(".quest-ui-progress-value,.quest-ui-progress-state-ring"):null;
    let progress=1;
    if(ring){
        if(!arc)return null;
        if(arc.classList.contains("quest-ui-progress-value")){
            const offset=arc.getAttribute("stroke-dashoffset");
            progress=offset===null?1:Math.max(0,Math.min(1,1-Number(offset)/100));
            if(!Number.isFinite(progress)||progress<=0)return null;
        }
    }
    const card=node.closest(".quest-ui-card");
    const cardOpacity=card?Number(win.getComputedStyle(card).opacity):1;
    if(!Number.isFinite(cardOpacity)||cardOpacity<=.01)return null;
    const color=dot?parseLightColor(style.backgroundColor):arc?parseLightColor(win.getComputedStyle(arc).stroke):
        parseLightColor(style.getPropertyValue("--quest-ui-summary-color"))
        ??parseLightColor(style.getPropertyValue("--quest-ui-obsidian-rim-tone"))
        ??parseLightColor(style.color);
    if(!color)return null;
    const gain=dot ? .85 : ring ? .65 : .55;
    return [color[0],color[1],color[2],color[3]*opacity*gain*progress*Math.min(1,cardOpacity)];
}
