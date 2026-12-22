import type { OrigamiAnimal } from "../scene";
export type Point=readonly [number,number];
export interface ActionPanel {
    readonly id:string;
    readonly polygon:readonly Point[];
    readonly hinge:readonly [Point,Point];
    readonly range:number;
    readonly backing?:readonly Point[];
    /** Fixed overlapping shoulder stock, rendered above the moving wing. */
    readonly root?:readonly Point[];
    /** Signed in-plane shoulder sweep, only for articulated wings. */
    readonly swing?:number;
}
type Pose=readonly [number,number,number,...number[]]; // tilt, lift, travel, independent hinges
interface ActionDesign {
    readonly size:Point;
    readonly panels:readonly ActionPanel[];
    readonly duration:number;
    readonly body:readonly [number,number,number];
    readonly beats:readonly (readonly [number,Pose])[];
}
const panel=(id:string,polygon:readonly Point[],hinge:ActionPanel["hinge"],range:number,backing?:readonly Point[],swing?:number,root?:readonly Point[]):ActionPanel=>({id,polygon,hinge,range,...(backing?{backing}:{}),...(swing!==undefined?{swing}:{}),...(root?{root}:{})});
const action=(size:Point,panels:readonly ActionPanel[],duration:number,body:ActionDesign["body"],beats:ActionDesign["beats"]):ActionDesign=>({size,panels,duration,body,beats});
/** These are projected paper sculptures, not reconstructed closed 3D meshes.
 * Disjoint regions of the exact approved raster are rigged at visible folds.
 * Timelines are authored gestures, not a shared sinusoidal sway. */
export const SPRITE_ACTIONS:Readonly<Record<OrigamiAnimal,ActionDesign>>={
    crane:action([354,275],[
        panel("rear-wing",[[184,143],[309,0],[354,0],[354,153],[239,172]],[[184,143],[239,172]],54),
        panel("front-wing",[[130,225],[240,174],[354,174],[354,275],[130,275]],[[130,225],[240,174]],58),
        panel("neck",[[0,0],[125,0],[125,146],[75,153],[0,153]],[[75,153],[125,146]],26)
    ],1.65,[8,5,16],[[0,[0,0,0,0,0,0]],[.18,[-.5,.55,-.2,.9,-.9,.3]],[.38,[.4,.9,.5,-.65,.75,-.2]],[.59,[-.4,.65,.1,.95,-.9,.65]],[.79,[.3,.4,0,-.45,.55,-.1]],[1,[0,0,0,0,0,0]]]),
    whale:action([354,255],[
        panel("fluke",[[226,0],[354,0],[354,80],[279,87],[248,103],[220,79]],[[248,103],[279,87]],49),
        panel("flipper",[[117,164],[153,156],[249,209],[249,255],[117,255]],[[117,164],[153,156]],40)
    ],2.05,[13,9,18],[[0,[0,0,0,0,0]],[.22,[-.4,.3,-.6,.8,-.4]],[.49,[.6,.85,.6,-.9,.65]],[.73,[-.45,.5,.25,.75,-.5]],[1,[0,0,0,0,0]]]),
    wolf:action([237,284],[
        panel("head",[[0,0],[132,0],[132,76],[94,95],[34,74],[0,62]],[[34,74],[94,95]],34),
        panel("tail",[[146,207],[237,187],[237,284],[116,284]],[[146,207],[116,284]],37)
    ],1.7,[10,4,2],[[0,[0,0,0,0,0]],[.27,[-.6,.15,0,.95,.35]],[.56,[-.9,.4,.2,.8,-.7]],[.76,[-.25,.1,0,.3,.7]],[1,[0,0,0,0,0]]]),
    rabbit:action([196,284],[
        panel("left-ear",[[45,84],[78,0],[137,0],[101,60],[70,101]],[[45,84],[70,101]],54),
        panel("right-ear",[[101,60],[137,0],[196,0],[196,55],[103,111],[70,101]],[[70,101],[103,111]],58)
    ],1.5,[8,16,12],[[0,[0,0,0,0,0]],[.13,[-.25,-.25,0,.75,-.1]],[.33,[.35,1,.7,-.5,.95]],[.54,[-.2,.15,.1,.8,-.45]],[.72,[.15,.35,0,-.25,.65]],[1,[0,0,0,0,0]]]),
    fox:action([266,284],[
        panel("tail",[[165,166],[253,104],[266,104],[266,284],[164,284],[157,237]],[[157,237],[164,284]],46),
        panel("head",[[0,0],[133,0],[133,101],[87,126],[40,113],[0,106]],[[40,113],[87,126]],29)
    ],1.9,[5,4,3],[[0,[0,0,0,0,0]],[.22,[.45,.1,-.2,.9,-.5]],[.48,[-.4,.45,.45,-.85,.85]],[.74,[.25,.15,0,.7,-.3]],[1,[0,0,0,0,0]]]),
    butterfly:action([354,245],[
        panel("left-wing",[[0,0],[174,91],[176,190],[145,245],[0,245]],[[174,91],[176,190]],72),
        panel("right-wing",[[174,91],[354,0],[354,245],[208,245],[176,190]],[[174,91],[176,190]],72)
    ],1.45,[11,8,23],[[0,[0,0,0,0,0]],[.16,[-.2,.4,-.25,.95,-.95]],[.34,[.2,.9,.5,-.38,.38]],[.50,[-.2,.55,-.1,.95,-.95]],[.68,[.2,.8,.2,-.35,.35]],[.84,[0,.3,0,.7,-.7]],[1,[0,0,0,0,0]]]),
    elephant:action([354,252],[
        // The near ear fans toward the viewer about its fixed head-side crease.
        // Retain the complete skull/shoulder stock beneath its resting footprint.
        panel("head-ear",[[119,7],[170,0],[221,28],[216,62],[201,94],[180,116],[151,137],[137,105],[129,72],[124,36]],[[125,16],[145,111]],57,[[119,7],[170,0],[221,28],[216,62],[201,94],[180,116],[151,137],[137,105],[129,72],[124,36]]),
        panel("trunk",[[0,139],[58,94],[67,106],[47,148],[32,157],[32,184],[43,190],[56,172],[65,171],[65,212],[0,212]],[[8,137],[55,103]],23)
    ],1.95,[1.8,1.5,1],[[0,[0,0,0,0,0]],[.17,[0,0,0,.95,.12]],[.35,[0,0,0,.12,.3]],[.53,[0,0,0,1,.25]],[.73,[0,0,0,.12,.65]],[.84,[0,0,0,.52,.15]],[1,[0,0,0,0,0]]]),
    turtle:action([354,220],[
        panel("head",[[0,38],[55,40],[101,89],[111,142],[74,133],[0,97]],[[101,89],[111,142]],36),
        panel("flipper",[[111,145],[155,151],[173,220],[95,220]],[[111,145],[155,151]],49)
    ],2.2,[6,5,15],[[0,[0,0,0,0,0]],[.25,[-.35,.35,-.55,.85,-.5]],[.53,[.35,.65,.7,-.35,.9]],[.76,[-.2,.2,.25,.45,-.45]],[1,[0,0,0,0,0]]]),
    koi:action([354,252],[
        panel("tail",[[0,123],[81,145],[146,139],[157,164],[90,225],[0,252]],[[146,139],[157,164]],53),
        panel("fin",[[236,113],[272,94],[302,100],[295,220],[236,220]],[[236,113],[272,94]],42)
    ],1.9,[13,11,18],[[0,[0,0,0,0,0]],[.20,[-.65,.35,-.7,.95,-.5]],[.40,[.7,.65,.75,-.95,.6]],[.60,[-.5,.8,-.4,.85,-.6]],[.80,[.4,.3,.3,-.7,.4]],[1,[0,0,0,0,0]]]),
    owl:action([218,284],[
        // Shoulder sweep raises the wing tips; a smaller opposed paper roll
        // gives depth. A fixed overlapping root conceals the moving joint.
        panel("right-wing",[[96,96],[156,87],[175,105],[208,145],[194,149],[215,201],[207,202],[208,266],[178,238],[135,185],[112,150],[96,121]],[[108,102],[156,87]],68,[[96,96],[156,87],[162,116],[155,154],[151,186],[155,213],[169,239],[147,250],[128,235],[112,188],[106,141]],-1,[[91,87],[153,83],[166,101],[135,113],[108,119],[94,108]]),
        panel("left-wing",[[34,90],[53,97],[32,121],[18,145],[3,169],[6,130],[19,108]],[[40,100],[53,97]],58,[[34,92],[53,97],[38,122],[22,145],[15,139],[19,113]],1,[[30,86],[57,93],[49,111],[32,117]])
    ],1.95,[1.5,2,1],[[0,[0,0,0,0,0]],[.13,[0,0,0,.46,.44]],[.29,[0,.2,0,1,.95]],[.48,[0,0,0,.36,.34]],[.64,[0,.15,0,.92,.89]],[.82,[0,0,0,.31,.28]],[1,[0,0,0,0,0]]])
};
export function actionPose(name:OrigamiAnimal,elapsed:number,hover:boolean,x:number,y:number):number[]{
    const d=SPRITE_ACTIONS[name],t=Math.max(0,Math.min(1,elapsed/d.duration));
    let i=1;while(i<d.beats.length-1&&t>d.beats[i][0])i++;
    const [a,p]=d.beats[i-1],[b,q]=d.beats[i],u=Math.max(0,Math.min(1,(t-a)/(b-a))),s=u*u*(3-2*u);
    // These gestures are one-shot and return to rest even while hovered.
    const hold=hover&&name!=="elephant"&&name!=="owl"?Math.min(1,t*4):0;
    const limits=[...d.body,...d.panels.map(p=>p.range)];
    return limits.map((limit,j)=>{
        const bias=j===0?(x-.5)*.28:j===1?.15:j===2?0:(j%2===0?-1:1)*(.22+(.5-y)*.2);
        let pose=p[j]+(q[j]-p[j])*s;
        if(name==="butterfly" && t<1 && (j===3||j===4)){
            const flutter=Math.sin(t*Math.PI*9)*Math.sin(t*Math.PI);
            pose=(j===3?1:-1)*(.58*flutter+.42*Math.sin(t*Math.PI));
        }
        if(name==="rabbit" && j===1){
            const jump=Math.min(1,Math.max(0,(t-.14)/.34));
            pose=4*jump*(1-jump)-.18*Math.max(0,1-Math.abs(t-.1)*12);
        }
        const v=pose*(hover?.97:.82)+hold*bias;
        return limit*Math.max(-1,Math.min(1,v));
    });
}
/** Ear: rotate only around the head crease (both hinge points remain fixed).
 * Wings: shoulder sweep and opposed roll; the static root overlaps the joint. */
export function panelMotion(panel:ActionPanel,angle:number):{roll:number;swing:number}{
    const open=Math.max(0,Math.min(panel.range,angle));
    if(panel.id==="head-ear")return {roll:open===0?0:-open,swing:0};
    if(panel.swing===undefined)return {roll:angle,swing:0};
    if(open===0)return {roll:0,swing:0};
    return {roll:open*.32*Math.sign(panel.swing),swing:open*panel.swing};
}
export interface PanelGeometry { readonly region:string; readonly origin:string; readonly axis:Point; readonly backing?:string; readonly root?:string; }
export function actionGeometry(name:OrigamiAnimal,w:number,h:number):{panels:PanelGeometry[];remainder:string}|undefined{
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<2||h<2)return;
    const d=SPRITE_ACTIONS[name],s=Math.min(w/d.size[0],h/d.size[1]),dx=(w-d.size[0]*s)/2,dy=(h-d.size[1]*s)/2;
    const point=([x,y]:Point):Point=>[dx+x*s,dy+y*s];
    const css=([x,y]:Point)=>x.toFixed(4)+"px "+y.toFixed(4)+"px";
    const outer:Point[]=[[0,0],[w,0],[w,h],[0,h],[0,0]];
    const holes:Point[]=[];
    const panels=d.panels.map(p=>{
        const poly=p.polygon.map(point),[a,b]=p.hinge.map(point),len=Math.hypot(b[0]-a[0],b[1]-a[1]);
        holes.push(...poly,poly[0],outer[0]);
        return {region:"polygon("+poly.map(css).join(",")+")",origin:css(a),axis:[(b[0]-a[0])/len,(b[1]-a[1])/len] as Point,...(p.backing?{backing:"polygon("+p.backing.map(point).map(css).join(",")+")"}:{}),...(p.root?{root:"polygon("+p.root.map(point).map(css).join(",")+")"}:{})};
    });
    return {panels,remainder:"polygon(evenodd,"+[...outer,...holes].map(css).join(",")+")"};
}
export { revealPose, REVEAL_DURATION } from "./revealMesh";
