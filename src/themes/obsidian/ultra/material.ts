/** Authored light masks describe a presentation-only energy network. Never
 * infer normals, height or physical reflectance from a baked image. */
export interface MaterialInput {
    readonly width: number;
    readonly height: number;
    readonly mask: ArrayLike<number>;
    /** Original authored stone RGBA, used only as a bounded artistic luma guide. */
    readonly surface?: ArrayLike<number>;
    readonly core: readonly [number, number];
}
export interface ObsidianMaterial {
    readonly width: number;
    readonly height: number;
    /** RGBA: direct mask, facet-guided reflected scatter, halo, core falloff. */
    readonly emission: Uint8Array;
    /** RGBA: original mask, 16-bit graph distance, connected flag. */
    readonly fissure: Uint8Array;
    readonly longestPath: number;
}
const MAX_PIXELS = 262_144;
const MAX_DIMENSION = 2048;
const CORE_THRESHOLD = 24;
const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const byte = (x: number) => Math.round(clamp(x) * 255);

/** Bounded geodesic traversal: travel only on the actual mask. Diagonal steps
 * count as one graph hop (not Euclidean distance); no jumping disconnected veins.
 * The closest active texel to the authored core is the deterministic source. */
function conduction(mask: Uint8Array, w: number, h: number, core: readonly [number, number]) {
    const path = new Int32Array(w * h).fill(-1);
    const queue = new Int32Array(path.length);
    const cx = clamp(core[0]) * (w - 1), cy = clamp(core[1]) * (h - 1);
    let seed = -1, best = Infinity;
    for (let i = 0; i < mask.length; i++) {
        if (mask[i] < CORE_THRESHOLD) continue;
        const d = (i % w - cx) ** 2 + (Math.floor(i / w) - cy) ** 2;
        if (d < best) { best = d; seed = i; }
    }
    let longest = 0, tail = 0;
    if (seed < 0) return { path, longest };
    path[seed] = 0; queue[tail++] = seed;
    for (let head = 0; head < tail; head++) {
        const i = queue[head], x = i % w, y = Math.floor(i / w);
        const next = path[i] + 1;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if ((!dx && !dy) || x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
            const n = i + dy * w + dx;
            if (path[n] !== -1 || mask[n] < CORE_THRESHOLD) continue;
            path[n] = next; queue[tail++] = n; longest = Math.max(longest, next);
        }
    }
    return { path, longest };
}

/** Normalized separable Gaussian in source texels. Zero outside the asset;
 * no wraparound or unbounded kernel. This is a prefiltered light-source
 * field, not a depth map and not a blur of the stone image. */
export function scatterObsidianLight(source: Float32Array, w: number, h: number, radius: number, sigma: number): Float32Array {
    const kernel = Array.from({length: radius * 2 + 1}, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
    const sum = kernel.reduce((a,b) => a+b,0);
    for(let i=0;i<kernel.length;i++) kernel[i]/=sum;
    const tmp=new Float32Array(source.length),out=new Float32Array(source.length);
    // Source-splat separable convolution: authored highlights are sparse.
    // Skip zero sources instead of evaluating a full kernel for every black
    // texel. Float64 scratch and ascending source order preserve the gather
    // implementation's rounding (Float32 only between the two passes).
    const row=new Float64Array(w),column=new Float64Array(h);
    for(let y=0;y<h;y++){
        row.fill(0);
        const offset=y*w;
        for(let x=0;x<w;x++){
            const value=source[offset+x];
            if(value===0)continue;
            for(let q=Math.max(0,x-radius),end=Math.min(w-1,x+radius);q<=end;q++)
                row[q]+=value*kernel[x-q+radius];
        }
        tmp.set(row,offset);
    }
    for(let x=0;x<w;x++){
        column.fill(0);
        for(let y=0;y<h;y++){
            const value=tmp[y*w+x];
            if(value===0)continue;
            for(let q=Math.max(0,y-radius),end=Math.min(h-1,y+radius);q<=end;q++)
                column[q]+=value*kernel[y-q+radius];
        }
        for(let y=0;y<h;y++)out[y*w+x]=column[y];
    }
    return out;
}

export function prepareObsidianMaterial(input: MaterialInput): ObsidianMaterial {
    const {width:w,height:h,mask,surface,core}=input,count=w*h;
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>MAX_DIMENSION||h>MAX_DIMENSION
        ||count>MAX_PIXELS||mask.length!==count*4||(surface&&surface.length!==count*4)||!Number.isFinite(core[0])||!Number.isFinite(core[1]))
        throw new RangeError("Invalid Obsidian material input.");
    const alpha=new Uint8Array(count),emission=new Uint8Array(count*4);
    const source=new Float32Array(count),bright=new Float32Array(count);
    const cx=clamp(core[0]),cy=clamp(core[1]);
    // Reuse the squared horizontal distances for every scanline. Preserve
    // the authored Float32 rounding when packing the core directly into A.
    const horizontal = new Float64Array(w);
    for (let x = 0; x < w; x++) {
        const rx = (x / Math.max(1, w - 1) - cx) / .48;
        horizontal[x] = rx * rx;
    }
    for (let y = 0; y < h; y++) {
        const ry = (y / Math.max(1, h - 1) - cy) / 1.3;
        for (let x = 0, i = y * w; x < w; x++, i++) {
            const c = Math.exp(-3.4 * (horizontal[x] + ry * ry));
            emission[i * 4 + 3] = byte(Math.fround(c));
            const a = alpha[i] = mask[i * 4 + 3];
            if (!a) continue;
            source[i] = a / 255 * (.30 + .70 * c);
            bright[i] = Math.max(0, source[i] - .20) / .80;
        }
    }
    const near=scatterObsidianLight(source,w,h,3,1.25),far=scatterObsidianLight(bright,w,h,10,4);
    const {path,longest}=conduction(alpha,w,h,core);
    const fissure=new Uint8Array(count*4);
    for(let i=0;i<count;i++){
        const p=i*4,travel=path[i]<0?0:Math.round(path[i]/Math.max(1,longest)*65535);
        // Existing facet highlights guide reflected light without replacing or
        // relighting the stone image, inventing depth, or creating new veins.
        // The original mask alone still determines graph connectivity.
        const luma=surface?(.2126*surface[p]+.7152*surface[p+1]+.0722*surface[p+2])/255:0;
        const guide=surface ? .30+1.15*clamp((luma-.025)/.23) : 1;
        const reflected=byte((surface ? .88*near[i]+.12*far[i] : near[i])*guide);
        emission[p]=alpha[i];emission[p+1]=reflected;emission[p+2]=byte(far[i]);
        fissure[p]=alpha[i];fissure[p+1]=travel>>>8;fissure[p+2]=travel&255;fissure[p+3]=path[i]<0?0:255;
    }
    return {width:w,height:h,emission,fissure,longestPath:longest};
}
