/** Shared optical material parameters. CSS is the art-direction owner;
 * the shader consumes the same bounded material values. */
export const DEFAULT_OPTICAL_MATERIAL = [1.5, 5, .22, .25] as const;
const fields = [
    ["--quest-ui-optical-ior", 1.1, 2.0],
    ["--quest-ui-optical-thickness", 1, 12],
    ["--quest-ui-optical-roughness", .04, .85],
    ["--quest-ui-optical-absorption", 0, .8]
] as const;
export function readOpticalMaterial(style: Pick<CSSStyleDeclaration, "getPropertyValue">): readonly [number, number, number, number] {
    const read = (index: number) => {
        const [name, min, max] = fields[index];
        const raw = style.getPropertyValue(name).trim();
        const value = raw === "" ? NaN : Number(raw);
        return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : DEFAULT_OPTICAL_MATERIAL[index];
    };
    return [read(0), read(1), read(2), read(3)];
}
