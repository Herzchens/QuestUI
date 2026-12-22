type Point = [number, number];

// Clip each cell against the perpendicular bisectors of neighbouring seeds.
function cell(seed: Point, points: Point[], width: number, height: number) {
    let polygon: Point[] = [[0,0],[width,0],[width,height],[0,height]];
    for (const p of points) {
        if (seed === p) continue;
        const dx = p[0]-seed[0], dy = p[1]-seed[1];
        const distance = ([x,y]: Point) => (x-(p[0]+seed[0])/2)*dx + (y-(p[1]+seed[1])/2)*dy;
        const next: Point[] = [];
        polygon.forEach((a,i) => {
            const b = polygon[(i+1)%polygon.length];
            const u = distance(a), v = distance(b);
            if (u <= 0) next.push(a);
            if ((u <= 0) !== (v <= 0)) next.push([a[0]+(b[0]-a[0])*u/(u-v),a[1]+(b[1]-a[1])*u/(u-v)]);
        });
        polygon = next;
    }
    return polygon;
}

export function installCleavage(root: HTMLElement, defer: (fn:()=>void)=>void) {
    let active: { card: HTMLElement; x: number; y: number; animation: Animation; duration: number; } | undefined;
    let sequence = Math.floor(Math.random()*4294967296);
    let stop = () => {};
    function strike(event: PointerEvent) {
        const target = event.target;
        if (event.button !== 0 || !(target instanceof Element) || target.closest("button,a,input,[role=button],.quest-ui-card-side")
            || root.ownerDocument.defaultView?.matchMedia("(forced-colors: active)").matches) return;
        const card = target.closest<HTMLElement>(".quest-ui-card[data-obsidian-fracture]");
        if (!card) return;
        const box = card.getBoundingClientRect();
        const width = box.width-9, height = box.height-6;
        const x = event.clientX-box.left-6, y = event.clientY-box.top-3;
        if (x < width*.42 || x > width*.87 || y < 0 || y > height) return;
        stop();
        const doc = card.ownerDocument;
        const stage = doc.createElement("div");
        stage.className = "quest-ui-obsidian-cleave";
        stage.setAttribute("aria-hidden","true");
        stage.style.setProperty("--impact-x",x+"px");
        stage.style.setProperty("--impact-y",y+"px");
        const core = stage.appendChild(doc.createElement("div"));
        const points: Point[] = [];
        // Sample once per impact, never per frame. A common grain direction
        // stretches adjacent cells while each fragment keeps its own inertia.
        let seed = sequence = (sequence + 0x9e3779b9) >>> 0;
        function random() {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        }
        const grain = random()*Math.PI, stretch = 1.1+random()*.65;
        const twist = random()*1.6-.8;
        const direction = twist < 0 ? -1 : 1;
        for (const [radius,count] of [[10,5],[35,8],[76,10],[143,11]]) {
            const start = random()*Math.PI*2, n = count+Math.floor(random()*4);
            for (let i=0;i<n;i++) {
                const a = start+2*Math.PI*(i+.72*random())/n;
                const distance = radius*(.68+.57*random());
                const u = distance*Math.cos(a)*stretch, v = distance*Math.sin(a);
                points.push([x+u*Math.cos(grain)-v*Math.sin(grain),y+u*Math.sin(grain)+v*Math.cos(grain)]);
            }
        }
        const jobs: Animation[] = [];
        card.prepend(stage);
        const duration = 2700;
        jobs.push(stage.animate([{opacity:0},{opacity:1,offset:.14},{opacity:1,offset:.90},{opacity:0}],duration));
        jobs.push(core.animate([{transform:"scale(.02)",easing:"ease-in-out"},{transform:"scale(1.08)",offset:.42},{transform:"scale(.9)",offset:.63,easing:"ease-in"},{transform:"scale(.02)",offset:.93},{transform:"scale(0)"}],duration));
        points.forEach((p,i)=>{
            const poly = cell(p,points,width,height);
            if (poly.length < 3) return;
            const shard = stage.appendChild(doc.createElement("div"));
            const dx=p[0]-x, dy=p[1]-y, r=Math.hypot(dx,dy);
            const angle = Math.atan2(dy,dx);
            const lift = Math.exp(-r/88);
            shard.style.clipPath="polygon("+poly.map(([a,b])=>a+"px "+b+"px").join(",")+")";
            shard.style.transformOrigin=p[0]+"px "+p[1]+"px";
            shard.style.setProperty("--shard-angle", i * 137 + "deg");
            const speed = .7+random()*.85;
            const spin = (random()-.5)*275;
            const pitch = (random()-.5)*320, yaw = (random()-.5)*290;
            const drift = twist+random()*1.5-.75;
            const reach = 62*speed, altitude = 30+random()*78;
            const flash = random()*1.2-.25;
            const launch = .012+Math.min(.09,r*.00044)+random()*.04;
            const peak = launch + .23 + .11/speed;
            const capture = .53 + random()*.08;
            const vanish = .79 + Math.min(.08,r*.0006) + random()*.045;
            const sweep = direction * (1.6 + random()*1.6);
            const frames: Keyframe[] = [];
            function pose(offset:number, travel:number, turn:number, pull:number, easing="linear") {
                const k = lift*travel;
                const a = angle + lift*turn*drift + sweep*pull;
                const remaining = 1 - pull;
                const tx = (r+reach*k)*Math.cos(a)*remaining-dx;
                const ty = ((r+reach*.78*k)*Math.sin(a)+12*lift*turn)*remaining-dy;
                const z = altitude*k*remaining - 100*pull;
                const roll = spin*lift*turn + direction*pull*180;
                frames.push({offset, easing,
                    transform: "perspective(440px) translate3d("+tx+"px,"+ty+"px,"+z+"px) rotateZ("+roll+"deg) rotateY("+yaw*lift*turn+"deg) rotateX("+pitch*lift*turn+"deg) scale("+remaining+")",
                    filter: "brightness("+(1+travel*flash)+")" });
            }
            pose(0,0,0,0);
            pose(launch,0,0,0,"ease-in-out");
            pose(peak,1,.64,0,"ease-out");
            pose(capture,.96,1,0);
            // Sample the accelerating spiral once. The compositor interpolates
            // between poses, with each cell converging on the same impact point.
            for(let step=1;step<=12;step++){
                const t=step/12;
                pose(capture+(vanish-capture)*t,.96,1+t,t*t);
            }
            jobs.push(shard.animate(frames,{duration,fill:"both"}));
        });
        active = { card, x, y, animation: jobs[0], duration };
        stop=()=>{active = undefined; for(const job of jobs) job.cancel();stage.remove();stop=()=>{};};
        jobs[0].onfinish=()=>{if(stage.parentNode) stop();};
    }
    root.addEventListener("pointerdown",strike);
    defer(()=>{root.removeEventListener("pointerdown",strike);stop();});
    return () => active;
}
