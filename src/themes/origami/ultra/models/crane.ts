import type { PaperRig } from "./rig";
/** Hand-authored prototype in the approved crane artwork's orthographic
 * composition. Depths are authored, not reconstructed from the WebP.
 * The exposed surfaces are rigid paper panels joined at explicit hinges. */
export const CRANE_RIG:PaperRig={
    points:[
        [127,270,8], [186,141,18], [228,160,5], [222,259,0], [188,263,-5], [138,225,24],
        [72,84,16], [62,92,-3], [110,260,-9], [146,164,10], [55,74,14],
        [2,116,6], [43,93,14],
        [309,3,4], [240,157,10], [258,163,-7],
        [351,176,22], [223,260,20], [145,231,23],
        [155,161,-7], [115,126,-9]
    ],
    parts:[
        {id:"body",parent:null,triangles:[[0,1,5],[1,2,5],[5,2,3],[5,3,4],[0,5,4],[0,4,3],[1,19,2],[19,20,2]]},
        {id:"neck",parent:0,hinge:[0,1],range:[-.12,.12],triangles:[[0,6,1],[0,8,7],[0,7,6],[6,9,1],[6,10,7]]},
        {id:"beak",parent:1,hinge:[10,7],range:[-.11,.11],triangles:[[10,11,12],[10,12,7],[7,12,11]]},
        {id:"tail",parent:0,hinge:[1,2],range:[-.14,.16],triangles:[[1,13,14],[13,15,14],[1,14,2],[14,15,2]]},
        {id:"wing",parent:0,hinge:[5,2],range:[-.18,.18],triangles:[[5,2,16],[5,16,17],[5,17,18]]}
    ]
};
