import type { OrigamiAnimal } from "./scene";
type Point=readonly [number,number];
type Scene={readonly disc:readonly [number,number,number];readonly stars:readonly (readonly [number,number,number])[];readonly layers?:readonly (readonly Point[])[];readonly waves?:readonly (readonly Point[])[]};
export const ORIGAMI_SCENE_DESIGN:Readonly<Record<OrigamiAnimal,Scene>>;
