import { ORIGAMI_ANIMALS, type OrigamiAnimal } from "../scene";
import { stepHinge, type HingeState } from "./physics";
import { SPRITE_ACTIONS, actionGeometry, actionPose, panelMotion } from "./spriteActions";

export interface SpriteSurface {
    readonly host:HTMLElement;
    readonly name:OrigamiAnimal;
    states:HingeState[];
    panels:HTMLElement[];
    backings:HTMLElement[];
    roots?:HTMLElement[];
    stage?: HTMLCanvasElement;
    paper?: ReturnType<typeof stagePalette>;
    howl?: SVGSVGElement;
    wrapper?:HTMLElement;
    geometry?:ReturnType<typeof actionGeometry>;
    appliedGeometry?:ReturnType<typeof actionGeometry>;
    gestureElapsed?:number;
    hoverElapsed?:number;
    wasHovered:boolean;
}
const zero=():HingeState=>({angle:0,velocity:0});
const vars=["--origami-ultra-sprite-angle","--origami-ultra-sprite-lift","--origami-ultra-sprite-travel","--origami-ultra-sprite-remainder"];
function clearPanels(s:SpriteSurface){
    delete s.host.dataset.questuiOrigamiFold;
    s.host.style.removeProperty(vars[3]);
    s.howl = undefined;
    s.wrapper?.remove();s.wrapper=undefined;s.panels=[];s.backings=[];s.roots=[];s.appliedGeometry=undefined;
}
export function releaseSprite(s:SpriteSurface|undefined){
    if(!s)return;
    stage(s, 0);
    clearPanels(s);delete s.host.dataset.questuiOrigamiAnimal;
    for(const name of vars)s.host.style.removeProperty(name);
}
export function spriteSurface(card:HTMLElement,previous:SpriteSurface|undefined):SpriteSurface|undefined{
    const host=card.querySelector<HTMLElement>(":scope > .quest-ui-origami-card-animal"),name=card.dataset.origamiScene as OrigamiAnimal|undefined;
    if(previous&&previous.host===host&&previous.name===name)return previous;
    releaseSprite(previous);
    if(!host||!name||!ORIGAMI_ANIMALS.includes(name))return;
    host.dataset.questuiOrigamiAnimal="sprite";
    return {host,name,states:Array.from({length:3+SPRITE_ACTIONS[name].panels.length},zero),panels:[],backings:[],wasHovered:false};
}
function stagePalette(canvas: HTMLCanvasElement) {
    const style = canvas.ownerDocument.defaultView!.getComputedStyle(canvas);
    return {
        foam: style.getPropertyValue("--origami-stage-foam").trim(),
        water: style.getPropertyValue("--origami-stage-water").trim(),
        deep: style.getPropertyValue("--origami-stage-deep").trim(),
        white: style.getPropertyValue("--origami-stage-white").trim(),
        spray: style.getPropertyValue("--origami-stage-spray").trim(),
        amber: style.getPropertyValue("--origami-stage-amber").trim(),
        ivory: style.getPropertyValue("--origami-stage-ivory").trim(),
        star: style.getPropertyValue("--origami-stage-star").trim(),
        gold: style.getPropertyValue("--origami-stage-gold").trim(),
        petal: style.getPropertyValue("--origami-stage-petal").trim(),
        rose: style.getPropertyValue("--origami-stage-rose").trim(),
        lilac: style.getPropertyValue("--origami-stage-lilac").trim(),
        pollen: style.getPropertyValue("--origami-stage-pollen").trim(),
        lime: style.getPropertyValue("--origami-stage-lime").trim(),
        ochre: style.getPropertyValue("--origami-stage-ochre").trim(),
        green: style.getPropertyValue("--origami-stage-green").trim(),
        rust: style.getPropertyValue("--origami-stage-rust").trim(),
    };
}

/** A single miniature paper stage, anchored to the animal rather than the card.
 * Its clock belongs to the existing gesture so a cancelled hover cannot replay. */
function stage(s: SpriteSurface, t: number) {
    if (t <= 0 || t >= 1) {
        s.stage?.remove();
        s.stage = undefined;
        return;
    }
    if (!s.stage) {
        const canvas = s.host.ownerDocument.createElement("canvas");
        canvas.width = 336;
        canvas.height = 180;
        canvas.className = "quest-ui-origami-stage";
        canvas.setAttribute("aria-hidden", "true");
        s.host.appendChild(canvas);
        s.stage = canvas;
    }
    const ctx = s.stage.getContext("2d");
    if (!ctx) return;
    const paper = s.paper ??= stagePalette(s.stage);
    const c = ctx;
    c.setTransform(2, 0, 0, 2, 168, 90);
    c.clearRect(-84, -45, 168, 90);
    const tau = Math.PI * 2;
    const name = s.name;
    const envelope = Math.min(1, t * 8, (1 - t) * 6);
    function face(color: string, ...points: number[]) {
        c.beginPath();
        for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
        c.closePath();
        c.fillStyle = color;
        c.fill();
    }
    // Two triangles share a spine. The reverse face darkens as it turns away.
    function leaf(x: number, y: number, angle: number, length: number, fold: number, light: string, dark: string) {
        c.save();
        c.translate(x, y);
        c.rotate(angle);
        c.scale(length, length);
        face(light, 0, 0, .39, -.34 * fold, 1, 0);
        face(dark, 0, 0, .53, .29 * fold, 1, 0);
        c.restore();
    }
    c.globalAlpha = envelope;
    if (name === "koi" || name === "whale" || name === "turtle") {
        function drawWater() {
            const origin = name === "koi" ? -22 : name === "whale" ? 24 : 9;
            const line = name === "whale" ? 6 : 15;
            for (let j = 0; j < 3; j++) {
                const p = (t - .12 - .13 * j) / .64;
                if (p <= 0 || p >= 1) continue;
                c.globalAlpha = envelope * Math.sin(Math.PI * p);
                const r = 5 + 50 * (1 - (1 - p) ** 2);
                for (let i = 0; i < 16; i++) {
                    const a = tau * i / 16, b = a + tau / 16;
                    const x = origin + r * Math.cos(a), y = line + .23 * r * Math.sin(a);
                    const u = origin + r * Math.cos(b), v = line + .23 * r * Math.sin(b);
                    face(i % 3 ? paper.foam : paper.water, x, y, u, v, u, v + 1.5, x, y + .5);
                    face(paper.deep, x, y + .5, u, v + 1.5, x, y + 2);
                }
            }
            if (name === "turtle") return;
            for (let i = 0; i < 7; i++) {
                const p = (t - .12 - .035 * i) / .46;
                if (p < 0 || p > 1) continue;
                c.globalAlpha = envelope;
                const dir = i % 2 ? -1 : 1;
                leaf(origin + dir * (7 + i * 6) * p, line - (24 + i * 3) * 4 * p * (1 - p),
                    Math.atan2(5 * (p - .5), dir), 8 * Math.sin(p * Math.PI), 1, paper.white, paper.spray);
            }
        }
        drawWater();

    } else if (name === "wolf" || name === "owl") {
        function drawEcho() {
            for (let i = 0; i < 6; i++) {
                const p = Math.max(0, 1 - Math.abs(t - .25 - i * .09) * 4);
                if (!p) continue;
                for (let j = 0; j < 4; j++) leaf((i % 2 ? 1 : -1) * (26 + i * 7), 6 - (i * 13 % 37), j * tau / 4 + p * .35, (name === "owl" ? 10 : 5) * p, .8, paper.star, paper.gold);
            }
        }
        drawEcho();

    } else if (name === "butterfly" || name === "crane") {
        function drawWings() {
            for (let i = 0; i < 3; i++) {
                const bloom = Math.min(1, Math.max(0, (t - i * .12) * 3), (1 - t) * 4);
                const x = [-41, 37, 54][i], y = [17, 12, -9][i];
                for (let j = 0; j < 5; j++) leaf(x, y, j * tau / 5 - 1.6 + .6 * bloom, (i === 2 ? 9 : 14) * bloom,
                    bloom * 1.45, paper.petal, name === "crane" ? paper.rose : paper.lilac);
                face(paper.pollen, x - 3, y, x, y - 3, x + 3, y, x, y + 3);
            }
        }
        drawWings();

    } else {
        function drawLeaves() {
            const kick = name === "rabbit" ? .42 : name === "fox" ? .16 : .29;
            for (let i = 0; i < 9; i++) {
                const p = (t - kick - i * .018) / .48;
                if (p < 0 || p > 1) continue;
                const dir = i % 2 ? 1 : -1;
                const h = 19 + (i * 17 % 34);
                c.globalAlpha = envelope * Math.min(1, (1 - p) * 5);
                leaf(dir * (14 + (25 + i * 4) * p), 24 - 4 * h * p * (1 - p), dir * (p * 5 + i),
                    8 + i % 5, Math.cos(8 * p + i), name === "rabbit" ? paper.lime : paper.ochre,
                    name === "rabbit" ? paper.green : paper.rust);
            }
        }
        drawLeaves();

    }
}

// Match the head panel's contain projection, perspective and hinge. The
// opening between the jaws is (23, 20) in the original 237 x 284 artwork.
function howl(s: SpriteSurface, head: HTMLElement, t: number) {
    if (t <= .19 || t >= .83 || !s.wrapper) {
        s.howl?.remove();
        s.howl = undefined;
        return;
    }
    if (!s.howl) {
        const doc = head.ownerDocument;
        const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 237 284");
        svg.setAttribute("class", "quest-ui-origami-howl");
        for (let i = 0; i < 3; i++) {
            const arc = doc.createElementNS("http://www.w3.org/2000/svg", "path");
            arc.setAttribute("d", "M-30 -5 L-27 -14 L-21 -22 L-13 -28 L-4 -30");
            svg.appendChild(arc);
        }
        s.wrapper.appendChild(svg);
        s.howl = svg;
    }
    const svg = s.howl;
    svg.style.transformOrigin = head.style.transformOrigin;
    for (const key of ["--origami-ultra-fold-axis", "--origami-ultra-fold-angle"])
        svg.style.setProperty(key, head.style.getPropertyValue(key));
    for (let i = 0; i < 3; i++) {
        const p = Math.min(1, Math.max(0, (t - .19 - i * .105) / .43));
        const arc = svg.children[i];
        arc.setAttribute("transform", "translate(23 20) scale(" + (.41 + 1.82 * p) + ")");
        arc.setAttribute("opacity", String(Math.sin(Math.PI * p)));
    }
}

export function startSpriteGesture(s:SpriteSurface):boolean{
    if(s.gestureElapsed!==undefined||s.wasHovered)return false;
    s.gestureElapsed=0;return true;
}
function settle(state:HingeState,target:number):HingeState{
    return Math.abs(state.angle-target)<.001&&Math.abs(state.velocity)<.01?{angle:target,velocity:0}:state;
}
export function updateSprite(s:SpriteSurface,dt:number,hover:boolean,x:number,y:number,reduced:boolean,measure=false):boolean{
    if(measure)s.geometry=undefined;
    const d=SPRITE_ACTIONS[s.name];
    function advanceGesture() {
        if(reduced){s.gestureElapsed=undefined;s.hoverElapsed=undefined;}
        else if(hover){
            if(!s.wasHovered){s.hoverElapsed=0;s.gestureElapsed=undefined;}
            s.hoverElapsed=Math.min(d.duration,(s.hoverElapsed??0)+dt);
        }else{
            s.hoverElapsed=undefined;
            if(s.gestureElapsed!==undefined){s.gestureElapsed+=dt;if(s.gestureElapsed>=d.duration)s.gestureElapsed=undefined;}
        }
        s.wasHovered=hover&&!reduced;
    }
    advanceGesture();

    const t=hover?s.hoverElapsed:s.gestureElapsed;
    stage(s, reduced || t === undefined ? 0 : t / d.duration);
    function updatePose() {
        const goals=reduced||t===undefined?s.states.map(()=>0):actionPose(s.name,t,hover,x,y);
        const limits=[...d.body,...d.panels.map(p=>p.range)];
        let moving=false;
        const response=s.name==="elephant"||s.name==="whale" ? .86 : s.name==="butterfly"||s.name==="rabbit" ? 1.14 : 1;
        const old=s.states;
        s.states=goals.map((target,i)=>{
            const next=reduced?zero():settle(stepHinge(old[i],target,dt,{min:-limits[i],max:limits[i],frequency:(i<3?16:21)*response}),target);
            moving ||= next.angle!==target||next.velocity!==0;
            return next;
        });
        for(let i=0;i<3;i++)if(old[i].angle!==s.states[i].angle)s.host.style.setProperty(vars[i],(i===1?-s.states[i].angle:s.states[i].angle)+(i===0?"deg":"px"));
        return { moving, old };
    }
    const { moving, old } = updatePose();

    const active=s.states.slice(3).some(h=>Math.abs(h.angle)>.025);
    if(active){
        if(!s.geometry){
            const style=s.host.ownerDocument.defaultView!.getComputedStyle(s.host,"::before");
            s.geometry=actionGeometry(s.name,Number.parseFloat(style.width),Number.parseFloat(style.height));
        }
        const g=s.geometry;
        if(g){
            function ensurePanels(g: NonNullable<SpriteSurface["geometry"]>) {
                if(!s.wrapper||s.wrapper.parentElement!==s.host){
                    clearPanels(s);
                    const doc=s.host.ownerDocument,wrap=doc.createElement("span");wrap.className="quest-ui-origami-ultra-sprite-wrapper";wrap.setAttribute("aria-hidden","true");
                    s.backings=g.panels.filter(p=>p.backing).map(p=>{
                        const el=doc.createElement("span");el.className="quest-ui-origami-ultra-sprite-backing";
                        el.style.clipPath=p.backing!;wrap.appendChild(el);return el;
                    });
                    s.panels=g.panels.map(()=>{const el=doc.createElement("span");el.className="quest-ui-origami-ultra-sprite-panel";wrap.appendChild(el);return el;});
                    s.roots=g.panels.filter(p=>p.root).map(p=>{
                        const el=doc.createElement("span");el.className="quest-ui-origami-ultra-sprite-root";
                        el.style.clipPath=p.root!;wrap.appendChild(el);return el;
                    });
                    s.host.appendChild(wrap);s.wrapper=wrap;
                }
            }
            ensurePanels(g);

            const geometryChanged=s.appliedGeometry!==g;
            if(geometryChanged)s.host.style.setProperty(vars[3],g.remainder);
            let backingIndex=0,rootIndex=0;
            g.panels.forEach((p,i)=>{
                if(p.backing){
                    const el=s.backings[backingIndex++];
                    if(geometryChanged)el.style.clipPath=p.backing;
                    if(geometryChanged||old[i+3].angle!==s.states[i+3].angle){
                        const motion=panelMotion(d.panels[i],s.states[i+3].angle);
                        el.style.setProperty("--origami-ultra-backing-shadow",String(.08+.23*Math.abs(Math.sin((motion.roll+motion.swing)*Math.PI/180))));
                    }
                }
                if(p.root&&s.roots){
                    const el=s.roots[rootIndex++];
                    if(geometryChanged)el.style.clipPath=p.root;
                }
            });
            s.panels.forEach((el,i)=>{
                const geom=g.panels[i],angle=s.states[i+3].angle;
                if(geometryChanged){
                    el.style.clipPath=geom.region;el.style.transformOrigin=geom.origin;
                    el.style.setProperty("--origami-ultra-fold-axis",geom.axis.join(",")+",0");
                    el.dataset.questuiOrigamiPart=d.panels[i].id;
                }
                if(geometryChanged||old[i+3].angle!==angle){
                    const motion=panelMotion(d.panels[i],angle);
                    el.style.setProperty("--origami-ultra-fold-angle",motion.roll+"deg");
                    el.style.setProperty("--origami-ultra-fold-swing",motion.swing+"deg");
                    el.style.setProperty("--origami-ultra-fold-light",String(1-.16*Math.abs(Math.sin(angle*Math.PI/180))));
                }
            });
            if (s.name === "wolf") howl(s, s.panels[0], (t ?? 0) / d.duration);
            if(geometryChanged){s.appliedGeometry=g;s.host.dataset.questuiOrigamiFold="active";}
        }else clearPanels(s);
    }else if(s.wrapper)clearPanels(s);
    return moving || gestureActive(s, d.duration);
}

function gestureActive(s: SpriteSurface, duration: number) {
    return s.gestureElapsed !== undefined || (s.hoverElapsed !== undefined && s.hoverElapsed < duration);
}
