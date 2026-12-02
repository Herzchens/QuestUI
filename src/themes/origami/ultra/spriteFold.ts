import type { OrigamiAnimal } from "../scene";
type Point=readonly [number,number];
interface FoldDesign {
    readonly size:Point;
    readonly polygon:readonly Point[];
    readonly hinge:readonly [Point,Point];
    readonly degrees:number;
}
const fold=(size:Point,polygon:readonly Point[],hinge:FoldDesign["hinge"],degrees:number):FoldDesign=>({size,polygon,hinge,degrees});
/** Coordinates are measured on the approved original artwork, not a substitute
 * silhouette. Each moving region is separated along an existing paper crease. */
export const SPRITE_FOLDS:Readonly<Record<OrigamiAnimal,FoldDesign>>={
    crane:fold([354,275],[[184,143],[309,0],[354,0],[354,153],[239,172]],[[184,143],[239,172]],32),
    whale:fold([354,255],[[226,0],[354,0],[354,80],[279,87],[248,103],[220,79]],[[248,103],[279,87]],35),
    wolf:fold([237,284],[[0,0],[132,0],[132,76],[94,95],[34,74],[0,62]],[[34,74],[94,95]],24),
    rabbit:fold([196,284],[[49,85],[92,16],[137,0],[196,0],[196,50],[103,111],[67,89]],[[67,89],[103,111]],38),
    fox:fold([266,284],[[165,166],[253,104],[266,104],[266,284],[164,284],[157,237]],[[157,237],[164,284]],31),
    butterfly:fold([354,245],[[174,91],[354,0],[354,245],[208,245],[176,190],[174,111]],[[174,91],[176,190]],52),
    elephant:fold([354,252],[[121,14],[170,0],[220,30],[197,100],[161,141],[129,124]],[[121,14],[129,124]],35),
    turtle:fold([354,220],[[0,38],[55,40],[101,89],[111,142],[74,133],[0,97]],[[101,89],[111,142]],27),
    koi:fold([354,252],[[0,123],[81,145],[146,139],[157,164],[90,225],[0,252]],[[146,139],[157,164]],37),
    owl:fold([218,284],[[88,89],[163,84],[218,133],[218,284],[156,273],[113,194]],[[88,89],[113,194]],30)
};
export interface SpriteFoldGeometry{
    readonly region:string;
    readonly remainder:string;
    readonly origin:string;
    readonly axis:Point;
}
export function spriteFoldGeometry(name:OrigamiAnimal,w:number,h:number):SpriteFoldGeometry|undefined{
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<2||h<2)return;
    const d=SPRITE_FOLDS[name],scale=Math.min(w/d.size[0],h/d.size[1]);
    const dx=(w-d.size[0]*scale)/2,dy=(h-d.size[1]*scale)/2;
    const point=([x,y]:Point):Point=>[dx+x*scale,dy+y*scale];
    const css=([x,y]:Point)=>x.toFixed(4)+"px "+y.toFixed(4)+"px";
    const poly=d.polygon.map(point),[a,b]=d.hinge.map(point),len=Math.hypot(b[0]-a[0],b[1]-a[1]);
    if(len<.01)return;
    // Even-odd subtraction preserves every pixel outside the articulated
    // polygon. The connector from the outer contour is traversed twice.
    const outer:Point[]=[[0,0],[w,0],[w,h],[0,h],[0,0]];
    const hole=[...poly,poly[0]];
    return {
        region:"polygon("+poly.map(css).join(",")+")",
        remainder:"polygon(evenodd,"+[...outer,...hole,outer[0]].map(css).join(",")+")",
        origin:css(a),
        axis:[(b[0]-a[0])/len,(b[1]-a[1])/len]
    };
}
