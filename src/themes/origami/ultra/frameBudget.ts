/** Budget only CPU submission work; do not alter DPR, meshes, shadows or preset.
 * RAF timestamps are not guaranteed to be a display refresh measurement. Use
 * a bounded recent minimum to avoid granting extra work after a missed frame. */
export class PaperFrameBudget {
    private previous=0;
    private samples:number[]=[];
    reset(){this.previous=0;this.samples.length=0;}
    observe(now:number):number{
        if(!Number.isFinite(now))return 2;
        if(this.previous>0){
            const dt=now-this.previous;
            if(dt>=3&&dt<=35){
                this.samples.push(dt);
                if(this.samples.length>24)this.samples.shift();
            }else if(dt<0||dt>100)this.samples.length=0;
        }
        this.previous=now;
        const ordered=[...this.samples].sort((a,b)=>a-b);
        const interval=ordered.length>=3?ordered[Math.floor((ordered.length-1)*.25)]:1000/120;
        return Math.max(.75,Math.min(5,interval*.30));
    }
}
/** An upward light ray cannot intersect an occluder outside the swept XY
 * bounds between its origin and the triangle's maximum height. This is a
 * conservative rejection only; the surviving ray/triangle test is unchanged. */
export function mayHitPaper(origin:readonly number[],ray:readonly number[],a:readonly number[],b:readonly number[],c:readonly number[]):boolean{
    const eps=.001;
    if(ray[2]<=.0001)return true;
    const z=Math.max(a[2],b[2],c[2]);
    if(z+eps<origin[2])return false;
    const t=Math.max(0,(z-origin[2])/ray[2]);
    for(let i=0;i<2;i++){
        const end=origin[i]+ray[i]*t,lo=Math.min(a[i],b[i],c[i]),hi=Math.max(a[i],b[i],c[i]);
        if(Math.max(origin[i],end)+eps<lo||Math.min(origin[i],end)-eps>hi)return false;
    }
    return true;
}
