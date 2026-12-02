import type { OrigamiAnimal } from "../../scene";
import type { Vec3 } from "../geometry";
import { CRANE_RIG } from "./crane";
import { validateRig, type PaperRig, type RigPart } from "./rig";
import { triangulatePanel } from "./triangulate";

interface Panel {
    readonly id: string;
    readonly edge: readonly [number,number];
    readonly outline: readonly Vec3[];
    readonly ridge: Vec3;
    readonly range: readonly [number,number];
}

/** Authored faceted paper sculptures. The reference sprites establish the
 * silhouette and staging, not hidden depth or a provably flat-foldable sheet.
 * Each appendage has its own crease with shared endpoints in the rigid body. */
function sculpture(outline: readonly Vec3[],ridge: Vec3,panels: readonly Panel[]):PaperRig {
    const points:Vec3[]=[...outline];
    const body=triangulatePanel(points,outline.map((_,i)=>i),ridge);
    const parts:RigPart[]=[{id:"body",parent:null,triangles:body}];
    for(const panel of panels){
        const [a,b]=panel.edge,first=points.length;
        points.push(...panel.outline);
        const ring=[a,...panel.outline.map((_,i)=>first+i),b];
        const triangles=triangulatePanel(points,ring,panel.ridge);
        parts.push({id:panel.id,parent:0,hinge:[a,b],range:panel.range,triangles});
    }
    const rig={points,parts};validateRig(rig);
    if(parts.reduce((n,p)=>n+p.triangles.length,0)>48)throw Error("Paper sculpture exceeds GPU face capacity.");
    return rig;
}
const panel=(id:string,edge:Panel["edge"],outline:Panel["outline"],ridge:Vec3,range:Panel["range"]=[-.15,.15]):Panel=>({id,edge,outline,ridge,range});

const whale=sculpture(
    [[4,105,0],[74,82,5],[190,113,9],[252,91,3],[267,57,2],[281,83,-6],[258,151,2],[207,199,0],[124,211,3],[49,172,-3]],
    [119,144,29],[
        panel("tail",[4,5],[[225,3,1],[248,28,15],[275,47,22],[350,23,0],[331,54,-4]],[281,60,18]),
        panel("flipper",[7,8],[[241,252,0],[176,242,-3]],[166,197,14]),
        panel("rearFlipper",[8,9],[[68,249,-6],[57,217,-2]],[86,210,4],[-.1,.1])
    ]);
const wolf=sculpture(
    [[40,69,8],[79,74,2],[98,124,8],[145,155,10],[179,213,3],[145,263,4],[82,272,0],[40,246,2],[34,158,10],[18,118,0]],
    [91,175,28],[
        panel("head",[0,1],[[14,31,1],[31,3,8],[55,24,17],[89,44,8],[123,71,0]],[58,51,27]),
        panel("frontLeg",[6,7],[[51,278,0],[4,277,-2],[31,236,-2]],[53,247,10],[-.08,.08]),
        panel("tail",[4,5],[[233,190,0],[228,255,4],[199,276,0],[103,279,-4]],[188,248,16])
    ]);
const rabbit=sculpture(
    [[4,125,1],[32,91,6],[65,84,12],[91,103,5],[87,145,9],[119,159,4],[164,201,5],[178,246,0],[141,276,0],[42,274,-2],[23,221,3],[32,160,8]],
    [73,193,22],[
        panel("earLeft",[1,2],[[84,36,1],[136,3,6],[104,70,12]],[88,69,17]),
        panel("earRight",[2,3],[[118,35,-8],[181,6,-18],[162,64,-15],[126,92,-7]],[129,67,3]),
        panel("tail",[6,7],[[194,225,0],[186,250,-1]],[180,232,9],[-.12,.12])
    ]);
const fox=sculpture(
    [[4,87,2],[30,52,4],[85,41,10],[125,88,4],[104,118,7],[130,153,8],[167,184,2],[163,255,1],[111,278,0],[42,280,-1],[46,220,7],[38,128,3]],
    [87,174,24],[
        panel("earLeft",[1,2],[[41,3,0],[69,25,6]],[51,42,15]),
        panel("earRight",[2,3],[[126,9,1],[121,59,5]],[105,49,16]),
        panel("tail",[6,7],[[184,152,0],[249,107,3],[263,207,-2],[225,263,0],[164,278,-3]],[214,209,29],[-.15,.18])
    ]);
const butterfly=sculpture(
    [[163,73,7],[181,76,6],[191,110,11],[184,152,6],[174,201,0],[163,152,6],[155,111,10]],
    [174,113,19],[
        panel("leftWing",[6,5],[[147,76,11],[106,37,9],[2,2,1],[77,144,3],[45,179,4],[56,219,-1],[105,243,0],[143,210,10]],[97,117,27],[-.2,.2]),
        panel("rightWing",[2,3],[[203,78,11],[246,36,9],[350,2,1],[277,142,3],[306,179,4],[296,219,-1],[248,243,0],[204,210,10]],[251,117,27],[-.2,.2]),
        panel("antenna",[0,1],[[131,24,0],[150,33,7],[175,58,12],[213,24,0],[193,51,5]],[175,69,15],[-.09,.09])
    ]);
const elephant=sculpture(
    [[42,55,2],[87,5,6],[174,4,11],[221,29,12],[285,39,3],[333,113,1],[332,187,-2],[262,185,5],[201,185,10],[144,162,3],[91,128,8],[53,112,0]],
    [205,108,27],[
        panel("ear",[2,3],[[124,16,35],[125,72,33],[150,135,36],[183,122,39],[212,81,30],[220,40,24]],[164,61,52],[-.09,.09]),
        panel("trunk",[10,11],[[63,172,6],[51,202,1],[28,207,2],[13,178,5],[6,141,0],[42,187,12],[32,163,13]],[37,151,19],[-.16,.16]),
        panel("frontLeg",[8,9],[[188,247,-2],[151,246,0]],[170,204,12],[-.07,.07]),
        panel("backLeg",[6,7],[[330,240,-1],[273,242,0]],[302,205,11],[-.07,.07])
    ]);
const turtle=sculpture(
    [[79,80,1],[130,25,7],[192,4,11],[256,18,5],[302,72,6],[324,127,1],[288,149,2],[227,162,-1],[155,156,4],[106,145,0]],
    [201,88,36],[
        panel("head",[0,9],[[54,44,4],[20,52,10],[2,70,2],[7,91,-1],[50,113,3]],[62,85,18]),
        panel("frontFlipper",[8,9],[[165,179,3],[154,211,4],[126,217,0],[102,189,-2]],[139,173,12]),
        panel("rearFlipper",[6,7],[[343,184,0],[284,191,-2]],[282,161,8]),
        panel("tail",[5,6],[[350,150,0]],[327,140,7],[-.1,.1])
    ]);
const koi=sculpture(
    [[116,145,1],[167,84,9],[234,42,12],[305,23,4],[351,39,2],[327,87,5],[284,117,10],[238,155,2],[185,186,4],[135,202,1]],
    [246,96,29],[
        panel("tail",[0,9],[[2,128,0],[27,166,4],[85,176,13],[14,247,-1],[77,245,5]],[95,199,19],[-.18,.18]),
        panel("dorsal",[2,3],[[142,39,-2],[191,11,2],[230,2,0],[270,12,5]],[232,32,17]),
        panel("fin",[6,7],[[293,173,0],[236,214,-2]],[261,160,16])
    ]);
const owl=sculpture(
    [[24,38,2],[73,14,7],[116,19,12],[150,12,3],[145,78,8],[166,124,3],[176,187,2],[143,247,-1],[93,271,0],[49,239,4],[20,183,1],[8,125,0]],
    [88,119,27],[
        panel("brow",[1,3],[[73,59,22],[14,2,10],[155,3,10]],[89,67,36],[-.08,.08]),
        panel("rightWing",[5,6],[[207,142,1],[215,205,2],[207,269,-2],[162,226,6]],[178,166,17]),
        panel("leftWing",[10,11],[[2,165,10],[37,226,9]],[27,169,22]),
        panel("feet",[8,9],[[60,270,3],[38,275,-2],[82,280,0],[103,275,2]],[73,253,9],[-.06,.06])
    ]);

export const PAPER_MODELS:Readonly<Record<OrigamiAnimal,PaperRig>>=Object.freeze({
    crane:CRANE_RIG,whale,wolf,rabbit,fox,butterfly,elephant,turtle,koi,owl
});
export function paperModel(name:string|undefined):PaperRig|undefined{
    return name&&Object.prototype.hasOwnProperty.call(PAPER_MODELS,name)?PAPER_MODELS[name as OrigamiAnimal]:undefined;
}
