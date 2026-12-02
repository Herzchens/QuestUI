import { CARD_FOLDS, CLAIM_FOLDS, RIGHT_PAIR_FOLDS, BOTTOM_LEFT_FOLDS, ISLAND_PARENT_FOLDS, ISLAND_CHILD_FOLDS, PAUSE_FOLDS, SEGMENT_FOLDS, START_FOLDS, STOP_FOLDS, type EndFold, type Recipe } from "./geometry";
import type { InnerPaper } from "./paperGpu";
export interface PaperSurfaceSpec {
    readonly selector: string;
    readonly recipe: Recipe;
    readonly end?: EndFold;
    readonly inner?: InnerPaper;
    readonly pigment: readonly [number,number,number];
    readonly overlay: boolean;
    readonly interactive: boolean;
    readonly pressable: boolean;
    readonly outset: number;
}
const IVORY=[1,.88,.73] as const,GREEN=[0,.227,.069] as const;
const GOLD=[.91,.64,.23] as const,PURPLE=[.19,.056,.45] as const;
const RED=[.74,.03,.07] as const,PAUSE=[.88,.55,.1] as const;
const segmentEnd={position:8/44,angle:19*Math.PI/180};
const actionEnd={position:16/80,angle:22*Math.PI/180};
const surface=(selector:string,recipe:Recipe,pigment:PaperSurfaceSpec["pigment"],end?:EndFold,interactive=true,pressable=true):PaperSurfaceSpec=>({selector,recipe,pigment,end,overlay:false,interactive,pressable,outset:0});
const island=(selector:string,pigment:PaperSurfaceSpec["pigment"]):PaperSurfaceSpec=>({
    selector,recipe:ISLAND_PARENT_FOLDS,pigment:[.79,.62,.45],overlay:false,interactive:true,pressable:true,outset:0,
    inner:{recipe:ISLAND_CHILD_FOLDS,pigment,inset:5}
});
/** Fixed recipes from the approved bake. Order specific state selectors first. */
export const PAPER_SURFACES: readonly PaperSurfaceSpec[] = [
    {selector:".quest-ui-card[data-origami-scene]",recipe:CARD_FOLDS,pigment:IVORY,overlay:true,interactive:true,pressable:false,outset:1},
    surface(".quest-ui-card-action-claim",CLAIM_FOLDS,GREEN),
    surface(".quest-ui-card-orion-control:is(.is-start,.is-resume)",START_FOLDS,GREEN,actionEnd),
    surface(".quest-ui-card-orion-control.is-pause",PAUSE_FOLDS,PAUSE),
    surface(".quest-ui-card-orion-control.is-stop",STOP_FOLDS,RED),
    surface(".quest-ui-card-action-ignore.is-unignore",RIGHT_PAIR_FOLDS,PURPLE),
    surface(".quest-ui-card-action-ignore",BOTTOM_LEFT_FOLDS,[.79,.35,.63]),
    surface(".quest-ui-card-action-view-code",RIGHT_PAIR_FOLDS,[.12,.34,.70]),
    surface(".quest-ui-card-action",CLAIM_FOLDS,[.21,.25,.67]),
    surface(".quest-ui-dashboard-actionbar .quest-ui-orion-icon-button:is(.is-start,.is-resume)",START_FOLDS,GREEN,actionEnd),
    surface(".quest-ui-dashboard-actionbar .quest-ui-orion-icon-button.is-pause",PAUSE_FOLDS,PAUSE),
    surface(".quest-ui-dashboard-actionbar .quest-ui-orion-icon-button.is-stop",STOP_FOLDS,RED),
    surface(".quest-ui-dashboard-actionbar .quest-ui-claim-all-button:disabled",START_FOLDS,[.78,.65,.48]),
    surface(".quest-ui-dashboard-actionbar .quest-ui-claim-all-button",START_FOLDS,GOLD,actionEnd),
    surface(".quest-ui-dashboard-header-tools .quest-ui-dashboard-orb-balance",RIGHT_PAIR_FOLDS,PURPLE),
    surface(".quest-ui-dashboard-header-tools .quest-ui-dashboard-palette-button",BOTTOM_LEFT_FOLDS,IVORY),
    surface(".quest-ui-dashboard-actionbar .quest-ui-reload-icon-button",RIGHT_PAIR_FOLDS,IVORY),
    surface(".quest-ui-dashboard-actionbar .quest-ui-event-log-button",BOTTOM_LEFT_FOLDS,IVORY),
    surface(".quest-ui-dashboard-actionbar .quest-ui-toolbar-button:not(.quest-ui-claim-all-button)",CLAIM_FOLDS,IVORY),
    surface(".quest-ui-default-status-strip .quest-ui-status-settings-button",BOTTOM_LEFT_FOLDS,IVORY),
    island(".quest-ui-dashboard-notification-island.is-success",[.87,.81,.65]),
    island(".quest-ui-dashboard-notification-island.is-warning",[1,.83,.57]),
    island(".quest-ui-dashboard-notification-island.is-error",[.96,.72,.61]),
    island(".quest-ui-dashboard-notification-island",IVORY),
    surface(".quest-ui-card[data-origami-scene] .quest-ui-achievement-progress-segments > span.is-filled",SEGMENT_FOLDS,PURPLE,segmentEnd,false,false),
    surface(".quest-ui-card[data-origami-scene] .quest-ui-achievement-progress-segments > span",SEGMENT_FOLDS,[.8,.69,.55],segmentEnd,false,false),
    surface(".quest-ui-notification-center-action.is-danger",RIGHT_PAIR_FOLDS,[.95,.72,.64]),
    surface(".quest-ui-notification-center-actions > .quest-ui-notification-center-action:first-child",BOTTOM_LEFT_FOLDS,IVORY),
    surface(".quest-ui-notification-center-action",CLAIM_FOLDS,IVORY),
    surface(".quest-ui-event-clean-island",START_FOLDS,IVORY,actionEnd,true,false),
    surface(".quest-ui-event-island-icon-button:not(.quest-ui-event-clean-trigger)",BOTTOM_LEFT_FOLDS,IVORY),
    surface(".quest-ui-update-decision-actions > .is-destructive",STOP_FOLDS,[.92,.66,.59]),
    surface(".quest-ui-update-card-actions > .quest-ui-update-restart",START_FOLDS,[.65,.83,.64]),
    surface(".quest-ui-update-card-actions > button:first-child",RIGHT_PAIR_FOLDS,[.66,.8,.94]),
    surface(".quest-ui-update-check-button,.quest-ui-update-card-actions > button,.quest-ui-update-decision-actions > button,.quest-ui-update-github-button",CLAIM_FOLDS,IVORY),
    surface(".quest-ui-dashboard-choice-list > button.is-selected,.quest-ui-event-sort-menu > button.is-selected,.quest-ui-filter-list-row.is-checked,.quest-ui-event-filter-list-row.is-checked",BOTTOM_LEFT_FOLDS,[.85,.66,.43])
];
export function paperSurface(el: Element): PaperSurfaceSpec | undefined {
    return PAPER_SURFACES.find(s=>el.matches(s.selector));
}
