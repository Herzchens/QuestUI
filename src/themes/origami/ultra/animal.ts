const linear=(x:number)=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
export function paperPigment(value:string):readonly [number,number,number]|undefined{
    const fields=value.trim().split(/\s+/);
    if(fields.length!==3||fields.some(x=>!x||!Number.isFinite(Number(x))||Number(x)<0||Number(x)>255))return;
    return fields.map(x=>linear(Number(x)/255)) as unknown as readonly [number,number,number];
}
