export type Point = readonly [number,number];
export interface Stroke { readonly from:Point; readonly to:Point; readonly force:Point; readonly strength:number; }
export const INPUT_CAP=16;
export function createStrokeQueue(){
    const queue:Stroke[]=[];
    let last:Point|null=null;
    function push(from:Point,to:Point,grid:Point,strength=1){
        if(![...from,...to,...grid,strength].every(Number.isFinite)||grid.some(n=>n<=0))return;
        const dx=(to[0]-from[0])*grid[0],dy=(to[1]-from[1])*grid[1];
        const magnitude=Math.hypot(dx,dy);
        if(!Number.isFinite(magnitude)||magnitude<.08||strength<=0)return;
        const gain=Math.min(.18,1/magnitude);
        // Sub-cell samples should not inject full pressure independently.
        queue.push({from,to,force:[dx*gain,dy*gain],strength:Math.min(1,strength)*Math.min(1,magnitude/2)});
        if(queue.length>INPUT_CAP)queue.shift();
    }
    return {
        move(point:Point,grid:Point){
            if(!point.every(Number.isFinite))return;
            if(last)push(last,point,grid);
            last=point;
        },
        morph(from:Point,to:Point,grid:Point){push(from,to,grid,.65);},
        // Leaving the surface breaks continuity, but already deposited strokes
        // remain pending. Hidden documents and unmount discard all input.
        leave(){last=null;},
        clear(){last=null;queue.length=0;},
        drain(){return queue.splice(0,queue.length);},
        size(){return queue.length;}
    };
}

/** Keep the shader input bounded even if another caller supplies a malformed batch.
 * Only the most recent strokes survive overload; preserve their directions. */
export function packStrokes(batch:readonly Stroke[],positions:Float32Array,forces:Float32Array){
    let count=0;
    const limit=Math.min(INPUT_CAP,Math.floor(positions.length/4),Math.floor(forces.length/3));
    for(let i=Math.max(0,batch.length-limit);i<batch.length;i++){
        const s=batch[i];
        if(![...s.from,...s.to,...s.force,s.strength].every(Number.isFinite)||s.strength<=0)continue;
        const clamp=(x:number)=>Math.max(0,Math.min(1,x));
        const mag=Math.hypot(...s.force),gain=mag>1?1/mag:1;
        positions.set([clamp(s.from[0]),clamp(s.from[1]),clamp(s.to[0]),clamp(s.to[1])],count*4);
        forces.set([s.force[0]*gain,s.force[1]*gain,clamp(s.strength)],count*3);
        count++;
    }
    return count;
}
