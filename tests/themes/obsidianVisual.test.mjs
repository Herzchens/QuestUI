// Smoke test against all real Obsidian styles, in registry order.
// Mock Discord's host variables and markup; no Quest actions are invoked.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const registry = read("../../src/themes/registry.ts");
const imports = new Map([...registry.matchAll(/import\s+(\w+)\s+from\s+"\.\/obsidian\/([^"]+)\?managed";/g)].map(m => [m[1],m[2]]));
const order = registry.match(/id:\s*"obsidian"[\s\S]*?styles:\s*\[([\s\S]*?)\]/)?.[1].split(",").map(s=>s.trim()).filter(Boolean);
assert.ok(order?.length && order.every(name=>imports.has(name)), "Obsidian registry order");
assert.match(registry, /id:\s*"liquid-glass"[\s\S]*?label:\s*"Liquid Glass"/, "Liquid Glass theme label");
const css = order.map(name=>read("../../src/themes/obsidian/"+imports.get(name))).join("\n");
const questCardSource = read("../../src/dashboard/QuestCard.tsx");
assert.doesNotMatch(questCardSource, /M18 9 H53 L39 47 H4 Z/, "legacy four-sided Obsidian progress path returned");
assert.match(questCardSource, /M28 10\.5 H46\.5 L54\.5 18\.5 V37\.5 L43\.5 45\.5 H9\.5 L1\.5 37\.5 V18\.5 L12\.5 10\.5 H28 Z/, "faceted Obsidian progress path missing");
assert.doesNotMatch(css, /quest-ui-update-panel-heading::after\s*\{[^}]*content:\s*""/, "Obsidian Update Center heading separator returned");
assert.doesNotMatch(css, /Single-choice groups use Discord-like radio circles/, "stale Dashboard radio presentation returned");
assert.doesNotMatch(css, /Event Log radio controls: solid selected circle/, "stale Event Log radio presentation returned");
assert.doesNotMatch(css, /\.quest-ui-theme \.quest-ui-reload-icon-button,\s*\.quest-ui-theme \.quest-ui-update-center-button,\s*\.quest-ui-theme \.quest-ui-home-button\s*\{[^}]*flex:\s*0 0 40px/s, "legacy 40px utility sizing returned");
assert.doesNotMatch(css, /\.quest-ui-theme \.quest-ui-orion-icon-button,\s*\.quest-ui-theme \.quest-ui-toolbar-button,\s*\.quest-ui-theme \.quest-ui-reload-icon-button\s*\{[^}]*height:\s*32px/s, "stale 32px Reload sizing returned");
assert.doesNotMatch(css, /\.quest-ui-theme-obsidian \.quest-ui-orion-status-copy,\s*\.quest-ui-theme-obsidian \.quest-ui-product-update-chip\s*\{[^}]*font-size:\s*10\.5px/s, "stale updater font-size baseline returned");
assert.doesNotMatch(css, /background:\s*#858cff;\s*border-radius:\s*1px;/, "legacy square single-choice dot returned");
assert.doesNotMatch(css, /\.quest-ui-theme-obsidian\.quest-ui-dashboard-choice-list\s*\{[^}]*background:\s*#131724\s*!important/s, "dead choice-list shell override returned");
assert.doesNotMatch(css, /\.quest-ui-event-log-panel \.quest-ui-event-log-panel \.quest-ui-event-log-actions button:hover/, "dead nested Event Log hover selector returned");
assert.doesNotMatch(css, /\.quest-ui-detailed-count\s*\{[^}]*border-radius:\s*2px/, "Obsidian Detailed Status square badge returned");
assert.match(css, /\.quest-ui-update-attention-badge\s*\{[\s\S]*?border-radius:\s*50%/, "Obsidian update attention badge must stay circular");

/* Geometry floor: framed Obsidian UI may not regress below five sides.
 * The eight dashboard summary chips are the sole approved four-sided family.
 * The Sort caret is an icon primitive, not a framed UI surface. */
const lowPointPolygons=[];
for(const match of css.matchAll(/([-\w]+)\s*:\s*polygon\(([^;}]*)\)/g)){
    const points=match[2].split(",").map(point=>point.trim()).filter(Boolean);
    if(points.length>=5) continue;
    const blockStart=css.lastIndexOf("}",match.index)+1;
    const brace=css.lastIndexOf("{",match.index);
    const selector=css.slice(blockStart,brace).trim().replace(/\s+/g," ");
    const allowedSummary=selector.includes(".quest-ui-dashboard-summary > .quest-ui-summary-chip");
    const allowedIcon=selector.includes(".quest-ui-sort-button > span::after");
    if(!allowedSummary&&!allowedIcon) lowPointPolygons.push({property:match[1],points:points.length,selector,polygon:match[2].trim()});
}
assert.deepEqual(lowPointPolygons,[],"Obsidian geometry below five sides: "+JSON.stringify(lowPointPolygons));

const icon = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4L20 12 7 20Z" fill="currentColor"/></svg>';
const button = (classes,html,attrs="") => '<button type="button" class="'+classes+'" '+attrs+'>'+html+'</button>';
const update = (tone,copy,mark) => '<span class="quest-ui-product-update-chip is-'+tone+'"><span class="quest-ui-product-update-mark">'+mark+'</span><span>'+copy+'</span></span>';
const product = (name,kind,version,channel,runtime,notice) => '<div class="quest-ui-default-status-product is-'+kind+'"><div class="quest-ui-default-status-identity"><div class="quest-ui-default-status-identity-row"><strong class="quest-ui-default-status-name">'+name+'</strong><span class="quest-ui-version-chip quest-ui-version-chip-'+kind+' is-'+channel+'">'+version+'</span></div></div><div class="quest-ui-default-status-state">'+runtime+notice+'</div>'+button("quest-ui-status-settings-button",icon)+'</div>';
const runtimeIdle = '<span class="quest-ui-orion-status is-compact is-connected is-engine-idle"><span class="quest-ui-orion-runtime-chip"><span class="quest-ui-orion-status-dot"></span><span class="quest-ui-orion-status-copy">Idle</span></span></span>';
const runtimeRunning = '<span class="quest-ui-orion-status is-compact is-connected is-engine-running"><span class="quest-ui-orion-runtime-chip"><span class="quest-ui-orion-status-dot"></span><span class="quest-ui-orion-status-copy">Running</span></span></span>';
const summary = [["all","All",62],["available","Available",0],["claimable","Ready",0],["in-progress","In Progress",1],["claimed","Claimed",16],["expired","Expired",45],["ignored","Ignored",0],["hidden","Hidden",0]].map(([key,label,count])=>button("quest-ui-summary-chip quest-ui-summary-"+key+(key==="all"?" is-selected":""),'<span class="quest-ui-summary-chip-dot"></span><span class="quest-ui-summary-chip-label">'+label+'</span><span class="quest-ui-summary-chip-count">'+count+'</span>')).join("");
const notice = button("quest-ui-dashboard-notification-island is-idle",'<span class="quest-ui-dashboard-notification-bell"><svg class="quest-ui-dashboard-notification-surface"><rect class="quest-ui-dashboard-notification-surface-rect"/></svg>'+icon+'</span><span class="quest-ui-dashboard-notification-measure">Notification Center</span><span class="quest-ui-dashboard-notification-copy"><span class="quest-ui-dashboard-notification-text">Notification Center</span></span><span class="quest-ui-dashboard-notification-unread-dot"></span>');
const toolbar = '<div class="quest-ui-dashboard-actionbar"><div class="quest-ui-dashboard-actionbar-left"><div class="quest-ui-dashboard-actionbar-primary"><div class="quest-ui-orion-controls">'+button("quest-ui-orion-icon-button is-start",icon+'<span class="quest-ui-orion-control-label">Start</span>')+button("quest-ui-orion-icon-button is-stop",icon+'<span class="quest-ui-orion-control-label">Stop</span>',"disabled")+'</div>'+button("quest-ui-toolbar-button quest-ui-claim-all-button",'<span class="quest-ui-claim-all-label">Claim All</span><span class="quest-ui-claim-all-count">0</span>',"disabled")+'<span class="quest-ui-dashboard-action-divider"></span>'+["quest-ui-reload-icon-button","quest-ui-update-center-button","quest-ui-event-log-button"].map(c=>button(c,icon)).join("")+'</div></div><div class="quest-ui-dashboard-notification-region">'+notice+'</div><div class="quest-ui-dashboard-actionbar-destinations">'+button("quest-ui-toolbar-button quest-ui-market-button",icon)+button("quest-ui-toolbar-button quest-ui-home-button",icon)+'</div></div>';
const topbar = '<div class="quest-ui-dashboard-topbar"><div class="quest-ui-dashboard-display-title"><span class="quest-ui-dashboard-display-title-icon">'+icon+'</span><strong>Quest Dashboard</strong><span class="quest-ui-dashboard-boost-source-tag is-nitro">'+icon+'<span class="quest-ui-dashboard-boost-source-wordmark">Nitro</span></span></div><div class="quest-ui-dashboard-header-tools">'+button("quest-ui-dashboard-palette-button",icon)+button("quest-ui-dashboard-orb-balance is-ready",icon+"<strong>69780</strong>")+'</div></div>';
const sort = '<div class="quest-ui-dashboard-filter-tools"><h2 class="quest-ui-dashboard-list-title">Quest List</h2>'+button("quest-ui-dashboard-filter-control quest-ui-sort-button",icon+"<span>Sort: Expiring Soon</span>")+button("quest-ui-dashboard-filter-control quest-ui-filter-button is-active",icon+'<span>Filter</span><span class="quest-ui-filter-count-badge">1</span>')+'</div>';
const overlayFixture = '<div style="position:absolute;left:-10000px;top:0;width:720px">'
+'<div class="quest-ui-theme quest-ui-theme-obsidian quest-ui-dashboard-choice-list quest-ui-dashboard-menu-surface"><span class="quest-ui-dashboard-choice-list-title">Sort by</span><button role="menuitemradio" class="is-selected"><span>Expiring Soon</span><span class="quest-ui-dashboard-choice-list-radio"><span></span></span></button></div>'
+'<div class="quest-ui-theme quest-ui-theme-obsidian quest-ui-filter-list quest-ui-dashboard-menu-surface"><div class="quest-ui-filter-list-scroll"><section class="quest-ui-filter-list-section"><h3>Status</h3><div class="quest-ui-filter-list-options"><button class="quest-ui-filter-list-row is-checked"><span class="quest-ui-filter-list-box">'+icon+'</span><span>Available</span></button></div></section><section class="quest-ui-filter-list-section"><h3>Reward</h3><div class="quest-ui-filter-list-options is-radio-options"><button class="quest-ui-filter-list-row is-radio is-checked" role="radio" aria-checked="true"><span class="quest-ui-filter-list-box"><span class="quest-ui-filter-list-radio-dot"></span></span><span>All rewards</span></button><button class="quest-ui-filter-list-row is-radio" role="radio" aria-checked="false"><span class="quest-ui-filter-list-box"></span><span>Orbs</span></button></div></section></div></div>'
+'<div class="quest-ui-theme quest-ui-theme-obsidian quest-ui-event-sort-menu quest-ui-event-menu-surface"><span class="quest-ui-event-sort-list-title">Sort by</span><button role="menuitemradio" class="is-selected"><span>Newest first</span><span class="quest-ui-event-sort-radio"><span></span></span></button></div>'
+'<div class="quest-ui-theme quest-ui-theme-obsidian quest-ui-event-filter-menu quest-ui-event-menu-surface"><section class="quest-ui-event-filter-list-section"><h3>Source</h3><div class="quest-ui-event-filter-list-options is-radio-options"><button class="quest-ui-event-filter-list-row is-radio is-checked tone-questui" role="radio" aria-checked="true"><span class="quest-ui-event-filter-list-box"><span class="quest-ui-event-filter-list-radio-dot"></span></span><span>QuestUI</span></button></div></section><section class="quest-ui-event-filter-list-section"><h3>Level</h3><div class="quest-ui-event-filter-list-options"><button class="quest-ui-event-filter-list-row is-check is-checked tone-error"><span class="quest-ui-event-filter-list-box">'+icon+'</span><span>Error</span></button></div></section></div>'
+'<div class="quest-ui-theme quest-ui-theme-obsidian quest-ui-event-log-panel quest-ui-event-surface"><div class="quest-ui-event-log-header"><div><strong>Event Log</strong></div><div class="quest-ui-event-log-header-meta"><span class="quest-ui-event-storage is-safe"><span class="quest-ui-event-storage-used">2 MB</span><span>/</span><span>10 MB</span></span></div></div><div class="quest-ui-event-search-shell">'+icon.replace('<svg ','<svg class="quest-ui-event-search-icon" ')+'<input class="quest-ui-event-search" value="" placeholder="Search"><span class="quest-ui-event-match-count">16 events</span></div><div class="quest-ui-event-log-actions"><div class="quest-ui-event-controls-main">'+button("quest-ui-event-flat-control quest-ui-event-sort-trigger",icon+"<span>Sort</span>")+button("quest-ui-event-flat-control quest-ui-event-filter-launcher",icon+'<span>Filter</span><span class="quest-ui-event-filter-count">1</span>')+'</div><div class="quest-ui-event-action-island">'+button("quest-ui-event-island-icon-button",icon.replace('<svg ','<svg class="quest-ui-event-folder-icon quest-ui-event-action-icon" '))+'<div class="quest-ui-event-clean-island is-expanded">'+button("quest-ui-event-clean-trigger",icon.replace('<svg ','<svg class="quest-ui-event-broom-icon quest-ui-event-action-icon" '))+'<div class="quest-ui-event-clear-confirm"><span class="quest-ui-event-clear-confirm-text">Clear log? 2s</span><div class="quest-ui-event-clear-confirm-actions">'+button("quest-ui-event-clear-confirm-button is-confirm",icon)+button("quest-ui-event-clear-confirm-button is-cancel",icon)+'</div></div></div></div></div><div class="quest-ui-event-list"><div class="quest-ui-event-day"><span>Today</span><span class="quest-ui-event-day-line"></span></div><article class="quest-ui-event-row is-info is-category-runtime"><div class="quest-ui-event-time-cell"><span>12:30</span></div><span class="quest-ui-event-severity is-info">'+icon+'</span><div class="quest-ui-event-copy"><div><span class="quest-ui-event-source is-questui">QuestUI</span><span class="quest-ui-event-category is-runtime">RUNTIME</span><strong>Quest event</strong></div><span>Sample event row</span></div><div class="quest-ui-event-row-actions">'+button("quest-ui-event-row-bug",icon)+button("quest-ui-event-view-detail","View details")+'</div></article></div><div class="quest-ui-event-page-footer">Scroll to continue…</div></div>'
+'<div class="quest-ui-theme quest-ui-theme-obsidian quest-ui-event-detail quest-ui-event-surface is-warning"><div class="quest-ui-event-detail-header">'+button("quest-ui-event-detail-back",icon+"<span>Back</span>")+'<div class="quest-ui-event-detail-header-actions">'+button("quest-ui-event-copy-report",icon+"<span>Copy report</span>")+'</div></div><div class="quest-ui-event-detail-hero"><span class="quest-ui-event-detail-hero-icon is-warning">'+icon+'</span><h3>Event detail</h3><span class="quest-ui-event-detail-category is-runtime">Runtime</span></div><div class="quest-ui-event-detail-meta-card"><div class="quest-ui-event-detail-meta-row"><span class="quest-ui-event-detail-meta-icon-wrap">'+icon+'</span><span class="quest-ui-event-detail-meta-label">Code</span><div class="quest-ui-event-detail-meta-value"><strong>TEST</strong></div></div></div><div class="quest-ui-event-detail-callout is-reason"><div class="quest-ui-event-detail-callout-heading"><strong>Reason</strong></div><p>Sample reason</p></div><div class="quest-ui-event-detail-diagnostic"><pre>diagnostic</pre></div></div>'
+'<div class="quest-ui-theme quest-ui-theme-obsidian quest-ui-history-steps"><div class="quest-ui-history-steps-track"><span class="quest-ui-history-steps-line"></span><span class="quest-ui-history-steps-fill"></span><div class="quest-ui-history-steps-nodes" role="radiogroup"><button class="is-reached is-selected" role="radio" aria-checked="true"><span class="quest-ui-history-step-node"><span></span></span><span class="quest-ui-history-step-label">7d</span></button><button role="radio" aria-checked="false"><span class="quest-ui-history-step-node"><span></span></span><span class="quest-ui-history-step-label">15d</span></button></div></div></div>'
+'<div class="quest-ui-theme quest-ui-theme-obsidian quest-ui-notification-center-panel"><div class="quest-ui-notification-center-header"><div><strong>Notification Center</strong></div><span class="quest-ui-notification-center-unread has-unread">5 unread</span></div><div class="quest-ui-notification-center-account"><span class="quest-ui-notification-center-avatar"></span><span class="quest-ui-notification-center-account-copy"><strong>bò biếc bay</strong><span>@pnuyn_</span></span><span class="quest-ui-notification-center-current-chip">Current account</span></div><div class="quest-ui-notification-center-actions">'+button("quest-ui-notification-center-action",icon+"<span>Mark all read</span>")+button("quest-ui-notification-center-action",icon+"<span>Mark all unread</span>")+button("quest-ui-notification-center-action is-danger",icon+"<span>Clear Notification</span>")+'</div><div class="quest-ui-notification-center-divider"></div><div class="quest-ui-notification-center-list"><article class="quest-ui-notification-center-row is-error"><span class="quest-ui-notification-center-row-artwork"><span class="quest-ui-notification-center-row-artwork-fallback">'+icon+'</span><span class="quest-ui-notification-center-task-badge">'+icon+'</span></span><div class="quest-ui-notification-center-row-main"><div class="quest-ui-notification-center-row-heading"><strong>Quest failed</strong><time>2m ago</time></div><span class="quest-ui-notification-center-row-meta">Reward: 840 Orbs</span></div></article></div></div>'
+'<div class="quest-ui-theme quest-ui-theme-obsidian quest-ui-update-panel quest-ui-update-panel-v16 quest-ui-update-surface"><header class="quest-ui-update-panel-heading"><div class="quest-ui-update-panel-title"><span class="quest-ui-update-panel-title-icon">'+icon+'</span><strong>Update Center</strong></div><div class="quest-ui-update-panel-heading-actions">'+button("quest-ui-update-check-button","Check now")+'<span class="quest-ui-update-panel-last-check">Last check · now</span></div></header><div class="quest-ui-update-banner is-current"><span class="quest-ui-update-banner-mark">'+icon+'</span><div><strong>You are up to date</strong><span>QuestUI and OrionQuest are current.</span></div></div><div class="quest-ui-update-product-list"><div class="quest-ui-update-product-entry is-current"><div class="quest-ui-update-product-row"><div class="quest-ui-update-product-identity"><strong>QuestUI</strong><span class="quest-ui-update-row-version">v1.6.0-beta2</span></div><div class="quest-ui-update-product-row-meta"><strong>Current</strong><span>Release date</span></div>'+button("quest-ui-update-github-button",icon)+'</div></div></div><div class="quest-ui-update-support-footer">Support</div></div>'
+'</div>';
const art = '<div class="quest-ui-artwork"><div class="quest-ui-artwork-fallback">'+icon+'</div><span class="quest-ui-type-badge">'+icon+'</span></div>';
const progressPath = "M28 10.5 H46.5 L54.5 18.5 V37.5 L43.5 45.5 H9.5 L1.5 37.5 V18.5 L12.5 10.5 H28 Z";
const claimed = '<article class="quest-ui-card quest-ui-card-claimed" data-obsidian-fracture="1">'+art+'<div class="quest-ui-card-main"><div class="quest-ui-card-title-cluster"><strong class="quest-ui-card-title">New Operator: Argent Flow</strong></div><div class="quest-ui-card-status-line"><span class="quest-ui-card-status-dot"></span><span class="quest-ui-card-status">Claimed</span></div><div class="quest-ui-card-meta-row"><span class="quest-ui-card-reward">Reward: <strong>840 Orbs</strong></span></div></div><div class="quest-ui-card-side"><div class="quest-ui-progress-ring quest-ui-progress-claimed"><svg viewBox="0 0 56 56"><path d="'+progressPath+'" pathLength="100" class="quest-ui-progress-track"/><path d="'+progressPath+'" pathLength="100" class="quest-ui-progress-state-ring"/></svg><svg viewBox="0 0 24 24" class="quest-ui-progress-state-icon is-claimed"><path d="M6.5 12.4 10.1 16 17.7 8.4"/></svg></div><span class="quest-ui-card-expiry">Expires in 13d 19h</span></div></article>';
const normalProgress = '<article class="quest-ui-card quest-ui-card-in-progress"><div class="quest-ui-card-side"><div class="quest-ui-progress-ring quest-ui-progress-in-progress"><svg viewBox="0 0 56 56"><path d="'+progressPath+'" pathLength="100" class="quest-ui-progress-track"/><path d="'+progressPath+'" pathLength="100" class="quest-ui-progress-value" stroke-dasharray="100" stroke-dashoffset="100"/></svg><span>0%</span></div></div></article>';
const partialProgress = '<article class="quest-ui-card quest-ui-card-in-progress"><div class="quest-ui-card-side"><div class="quest-ui-progress-ring quest-ui-progress-in-progress"><svg viewBox="0 0 56 56"><path d="'+progressPath+'" pathLength="100" class="quest-ui-progress-track"/><path d="'+progressPath+'" pathLength="100" class="quest-ui-progress-value" stroke-dasharray="100" stroke-dashoffset="97"/></svg><span>3%</span></div></div></article>';
const shortcutBadges = '<div class="quest-ui-icon-wrap"><svg></svg><span class="quest-ui-update-attention-badge is-routine"><svg viewBox="0 0 12 12"><path d="M6 2.1v4.2"></path><circle cx="6" cy="9.25" r=".9"></circle></svg></span><span class="quest-ui-detailed-count quest-ui-detail-available">9</span></div>';
const active = '<article class="quest-ui-card quest-ui-card-in-progress quest-ui-card-achievement" data-obsidian-fracture="0">'+art+'<div class="quest-ui-card-main"><div class="quest-ui-card-title-cluster"><strong class="quest-ui-card-title">Dune: Part Three</strong><span class="quest-ui-card-orion-state is-stopped">Stopped</span></div><div class="quest-ui-card-status-line"><span class="quest-ui-card-status-dot"></span><span class="quest-ui-card-status">In progress</span></div><div class="quest-ui-card-meta-row"><span class="quest-ui-card-reward">Reward: <strong>840 Orbs</strong></span><span class="quest-ui-card-actions">'+button("quest-ui-card-orion-control is-start",icon)+button("quest-ui-card-action quest-ui-card-action-ignore",icon)+'</span></div></div><div class="quest-ui-card-side is-achievement"><div class="quest-ui-achievement-progress"><div class="quest-ui-achievement-progress-copy"><strong>0/5</strong><span>tasks done</span></div><div class="quest-ui-achievement-progress-segments" style="grid-template-columns:repeat(5,minmax(0,1fr))"><span></span><span></span><span></span><span></span><span></span></div></div><span class="quest-ui-card-expiry">Expires in 13d 19h</span></div></article>';
const host = 'html,body{margin:0;background:#171820;color:#f2f3f5;font:14px Arial,sans-serif}body{--font-primary:Arial,sans-serif;--font-display:Arial,sans-serif;--font-code:monospace;--header-primary:#f2f3f5;--header-secondary:#b9bbbe;--text-default:#f2f3f5;--text-muted:#a5a8b0;--text-strong:#fff;--interactive-normal:#d6d7dc;--interactive-muted:#878991;--brand-360:#b2a7ff;--brand-500:#8272f4;--status-positive:#43d78b;--status-danger:#f24f5a;--status-warning:#f0b232;--background-base-lowest:#080a10;--background-base-low:#10121a;--background-mod-strong:#242630;--border-subtle:#363845}button{font:inherit}';
function fixture(alternate) {
    const left=product("Orion Quest","orion","v4.11.5","stable",alternate?runtimeRunning:runtimeIdle,alternate?update("error","Update check failed","!"):update("current","You are up to date","✓"));
    const right=product("QuestUI","questui","v1.6.0-beta2","beta","",alternate?update("available","v1.6.0-beta.22 available","↑"):update("current","You are up to date","✓"));
    return '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="theme.css"><style>'+host+'</style><div class="quest-ui-theme quest-ui-theme-obsidian quest-ui-dashboard-shell has-orion-control">'+topbar+toolbar+'<section class="quest-ui-dashboard"><header class="quest-ui-dashboard-header"><div class="quest-ui-default-status-strip">'+left+'<span class="quest-ui-status-bridge is-connected"><span class="quest-ui-status-bridge-line"></span><span class="quest-ui-status-bridge-node"></span><span class="quest-ui-status-bridge-line"></span></span>'+right+'</div><div class="quest-ui-dashboard-summary">'+summary+'</div>'+sort+'</header><div class="quest-ui-dashboard-content">'+active+claimed+normalProgress+partialProgress+shortcutBadges+'</div></section></div>'+overlayFixture+'<script>('+inspect.toString()+')()</script>';
}
function inspect(){
    const errors=[];
    const check=(ok,message)=>{if(!ok)errors.push(message)};
    const inside=(a,b,e=2)=>a.left>=b.left-e&&a.right<=b.right+e&&a.top>=b.top-e&&a.bottom<=b.bottom+e;
    const polygonPointCount=value=>value==="none"?0:(value.match(/,/g)||[]).length+1;
    const selectors=".quest-ui-orion-icon-button,.quest-ui-claim-all-button,.quest-ui-dashboard-boost-source-tag,.quest-ui-dashboard-orb-balance,.quest-ui-summary-chip,.quest-ui-dashboard-filter-control,.quest-ui-version-chip,.quest-ui-product-update-chip,.quest-ui-status-settings-button,.quest-ui-card-orion-control,.quest-ui-card-action,.quest-ui-card-orion-state,.quest-ui-dashboard-palette-button,.quest-ui-reload-icon-button,.quest-ui-update-center-button,.quest-ui-event-log-button,.quest-ui-market-button,.quest-ui-home-button,.quest-ui-dashboard-notification-island,.quest-ui-type-badge";
    for(const node of document.querySelectorAll(selectors)){
        const style=getComputedStyle(node),box=node.getBoundingClientRect();
        if(style.display==="none"||!box.width||!box.height)continue;
        check(style.clipPath==="none",node.className+": content clip");
        for(const pseudo of ["::before","::after"]){
            const paint=getComputedStyle(node,pseudo);
            check(paint.clipPath!=="none"&&paint.content!=="none",node.className+": missing "+pseudo);
            if(!node.classList.contains("quest-ui-summary-chip"))
                check(polygonPointCount(paint.clipPath)>=5,node.className+": "+pseudo+" regressed below five sides");
        }
        if(node.classList.contains("quest-ui-dashboard-notification-island"))continue;
        const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
        while(walker.nextNode()){
            const text=walker.currentNode;
            if(!text.textContent.trim())continue;
            const range=document.createRange();range.selectNodeContents(text);
            for(const rect of range.getClientRects())if(rect.width&&rect.height)check(inside(rect,box),node.className+": text outside box: "+text.textContent);
        }
    }
    for(const panel of document.querySelectorAll(".quest-ui-default-status-product")){
        check(getComputedStyle(panel).clipPath==="none","status panel content clip");
        for(const child of panel.children)check(inside(child.getBoundingClientRect(),panel.getBoundingClientRect()),"status panel overflow: "+child.className);
    }
    if(innerWidth>=820){
        const orion=document.querySelector(".quest-ui-default-status-product.is-orion");
        const runtime=orion.querySelector(".quest-ui-orion-runtime-chip");
        const updateChip=orion.querySelector(".quest-ui-product-update-chip");
        const settings=orion.querySelector(".quest-ui-status-settings-button");
        const o=orion.getBoundingClientRect(),r=runtime.getBoundingClientRect(),u=updateChip.getBoundingClientRect(),g=settings.getBoundingClientRect();
        check(Math.abs(r.top-u.top)<=3,"Orion runtime/update wrapped on desktop");
        check(u.right<=g.left+2,"Orion update overlaps Settings");
        check(g.right<=o.right+2,"Orion Settings escapes status slab");
    }
    for(const count of document.querySelectorAll(".quest-ui-summary-chip-count,.quest-ui-filter-count-badge,.quest-ui-claim-all-count")){
        const style=getComputedStyle(count),box=count.getBoundingClientRect();
        check(parseFloat(style.borderTopLeftRadius)>=box.height/2-1,"count is not circular: "+count.className);
        check(Math.abs(box.width-box.height)<=1,"count is not square/circular: "+count.className+" "+box.width+"x"+box.height);
    }
    for(const count of document.querySelectorAll(".quest-ui-summary-chip-count")){
        check(getComputedStyle(count,"::before").content==="none"&&getComputedStyle(count,"::after").content==="none","summary count still uses parentheses");
    }
    check(getComputedStyle(document.querySelector(".quest-ui-dashboard-notification-surface")).visibility==="hidden","old notification rectangle visible");
    for(const rail of document.querySelectorAll(".quest-ui-dashboard-actionbar-primary,.quest-ui-orion-controls,.quest-ui-dashboard-actionbar-destinations")){
        check(parseFloat(getComputedStyle(rail).columnGap)===(rail.classList.contains("quest-ui-orion-controls")?5:3),"toolbar gap: "+rail.className);
    }
    const controls=document.querySelector(".quest-ui-orion-controls");
    const claim=document.querySelector(".quest-ui-claim-all-button");
    check(parseFloat(getComputedStyle(claim).marginInlineStart)===-3,"primary claim gap");
    const controlsBox=controls.getBoundingClientRect(),claimBox=claim.getBoundingClientRect();
    if(Math.abs(controlsBox.top-claimBox.top)<4)check(claimBox.left>=controlsBox.right-0.5,"primary action hitboxes overlap");
    // Measure the painted gap at the centerline, not just the flex gap.
    // The generated polygons use pixel offsets on straight diagonal edges.
    const [start,stop]=controls.querySelectorAll(".quest-ui-orion-icon-button");
    function midEdges(node){
        const rim=getComputedStyle(node,"::before");
        const box=node.getBoundingClientRect(),style=getComputedStyle(node);
        const w=box.width-parseFloat(style.borderLeftWidth)-parseFloat(style.borderRightWidth);
        const h=box.height-parseFloat(style.borderTopWidth)-parseFloat(style.borderBottomWidth);
        const raw=rim.clipPath.match(/^polygon\((.*)\)$/)?.[1];
        const vertices=raw?.split(",").map(point=>{
            const xy=point.trim().match(/^(calc\(100% - [\d.]+px\)|[\d.]+(?:px|%)?)\s+(calc\(100% - [\d.]+px\)|[\d.]+(?:px|%)?)$/);
            if(!xy)return null;
            const px=(v,n)=>v.startsWith("calc")?n-Number(v.match(/- ([\d.]+)px/)[1]):v.endsWith("%")?parseFloat(v)*n/100:parseFloat(v);
            return [px(xy[1],w),px(xy[2],h)];
        });
        if(!vertices?.length||vertices.some(v=>!v))return null;
        const y=h/2,xs=[];
        for(let i=0;i<vertices.length;i++){
            const [x1,y1]=vertices[i],[x2,y2]=vertices[(i+1)%vertices.length];
            if(y1===y2)continue;
            if(y>=Math.min(y1,y2)&&y<=Math.max(y1,y2))xs.push(x1+(x2-x1)*(y-y1)/(y2-y1));
        }
        const left=box.left+parseFloat(style.borderLeftWidth);
        return xs.length?[left+Math.min(...xs),left+Math.max(...xs)]:null;
    }
    const a=midEdges(start),b=midEdges(stop),d=midEdges(claim);
    check(a&&b&&b[0]-a[1]>=5&&b[0]-a[1]<=11,"primary painted Start/Stop gap: "+(a&&b?b[0]-a[1]:"unknown"));
    if(Math.abs(controlsBox.top-claimBox.top)<4)check(b&&d&&d[0]-b[1]>=5&&d[0]-b[1]<=11,"primary painted Stop/Claim gap: "+(b&&d?d[0]-b[1]:"unknown"));
    check(getComputedStyle(document.querySelector(".quest-ui-dashboard-display-title > strong"),"::after").content==="none","Dashboard title still has // decoration");
    const vertexCount=node=>{
        const clip=getComputedStyle(node,"::before").clipPath;
        const raw=clip.match(/^polygon\((.*)\)$/)?.[1];
        return raw?raw.split(",").length:0;
    };
    check(vertexCount(document.querySelector(".quest-ui-default-status-product.is-orion"))>=9,"Orion status slab lost carved multi-corner silhouette");
    check(vertexCount(document.querySelector(".quest-ui-default-status-product.is-questui"))>=8,"QuestUI status slab lost carved multi-corner silhouette");
    check(vertexCount(document.querySelector(".quest-ui-sort-button"))>=6&&vertexCount(document.querySelector(".quest-ui-filter-button"))>=6,"Sort/Filter lost six-point silhouette");
    check(vertexCount(document.querySelector(".quest-ui-market-button"))>=7&&vertexCount(document.querySelector(".quest-ui-home-button"))>=7,"Destination socket lost multi-corner silhouette");
    check(vertexCount(document.querySelector(".quest-ui-dashboard-palette-button"))>=6,"Palette lost faceted silhouette");
    check(vertexCount(document.querySelector(".quest-ui-dashboard-orb-balance"))>=6,"Orb balance lost faceted silhouette");
    check(getComputedStyle(document.querySelector(".quest-ui-dashboard-list-title"),"::before").content==="none","Quest List ornament still visible");
    const utilities=[
        document.querySelector(".quest-ui-reload-icon-button"),
        document.querySelector(".quest-ui-update-center-button"),
        document.querySelector(".quest-ui-event-log-button"),
        document.querySelector(".quest-ui-dashboard-palette-button"),
        document.querySelector(".quest-ui-market-button"),
        document.querySelector(".quest-ui-home-button")
    ];
    const utilityCuts=utilities.map(node=>getComputedStyle(node,"::before").clipPath);
    check(utilityCuts.every(cut=>cut===utilityCuts[0]),"canonical utility silhouettes diverged");
    const settingsCut=getComputedStyle(document.querySelector(".quest-ui-status-settings-button"),"::before").clipPath;
    check(settingsCut!==utilityCuts[0],"settings incorrectly reuse utility silhouette");
    const versionCut=getComputedStyle(document.querySelector(".quest-ui-version-chip"),"::before").clipPath;
    const updateCut=getComputedStyle(document.querySelector(".quest-ui-product-update-chip"),"::before").clipPath;
    check(versionCut!==updateCut,"version/update chips incorrectly share silhouette");
    const orb=document.querySelector(".quest-ui-dashboard-orb-balance");
    const rim=getComputedStyle(orb,"::before");
    check(rim.backgroundImage.includes("rgb(213, 90, 255)"),"missing violet orb rim");
    const bell=document.querySelector(".quest-ui-dashboard-notification-bell");
    for(const [pseudo,inset] of [["::before",5],["::after",6]]){
        const layer=getComputedStyle(bell,pseudo);
        check(layer.content!=="none"&&layer.clipPath!=="none"&&parseFloat(layer.left)===inset,"missing angular bell child "+pseudo);
        check(layer.pointerEvents==="none","bell child intercepts pointer input");
    }
    check(getComputedStyle(document.querySelector(".quest-ui-status-bridge")).display==="none","Obsidian status bridge still visible");
    const eventMenu=document.querySelector(".quest-ui-event-menu-surface");
    check(Number.parseInt(getComputedStyle(eventMenu).zIndex,10)>=1000,"Event Log menu stacking is too low");
    for(const idleRadio of document.querySelectorAll(".quest-ui-dashboard-menu-surface .is-radio:not(.is-checked) .quest-ui-filter-list-box,.quest-ui-event-menu-surface .is-radio:not(.is-checked) .quest-ui-event-filter-list-box")){
        const style=getComputedStyle(idleRadio);
        check(style.clipPath==="none","idle single-choice content is clipped");
        check(parseFloat(style.borderTopLeftRadius)===0,"idle single-choice regained rounded geometry");
        check(polygonPointCount(getComputedStyle(idleRadio,"::before").clipPath)===8,"idle single-choice outer is not octagonal");
        check(polygonPointCount(getComputedStyle(idleRadio,"::after").clipPath)===8,"idle single-choice face is not octagonal");
    }
    for(const framed of document.querySelectorAll(".quest-ui-event-storage,.quest-ui-event-match-count")){
        const framedStyle=getComputedStyle(framed);
        check(framedStyle.position==="relative",framed.className+": pseudo frame has no local containing block");
        check(framedStyle.clipPath==="none",framed.className+": content is clipped");
        check(getComputedStyle(framed,"::before").clipPath!=="none",framed.className+": missing closed outer rim");
        check(getComputedStyle(framed,"::after").clipPath!=="none",framed.className+": missing closed inner face");
    }
    const accountName=document.querySelector(".quest-ui-notification-center-account-copy strong");
    const accountNameStyle=getComputedStyle(accountName);
    check(parseFloat(accountNameStyle.lineHeight)>=parseFloat(accountNameStyle.fontSize)*1.35,"notification display name line box can clip accents");
    const updateSurface=document.querySelector(".quest-ui-update-surface");
    check(getComputedStyle(updateSurface,"::before").clipPath!=="none"&&getComputedStyle(updateSurface,"::after").clipPath!=="none","Update Center missing Obsidian frame");
    const updateRow=document.querySelector(".quest-ui-update-surface .quest-ui-update-product-row");
    check(getComputedStyle(updateRow,"::before").clipPath!=="none"&&getComputedStyle(updateRow,"::after").clipPath!=="none","Update Center row missing Obsidian frame");
    const updateEntry=document.querySelector(".quest-ui-update-surface .quest-ui-update-product-entry");
    check(getComputedStyle(updateEntry).borderTopWidth==="0px"&&getComputedStyle(updateEntry).overflow==="visible","Update Center legacy product shell still clips the Obsidian row");
    const versionChip=document.querySelector(".quest-ui-update-surface .quest-ui-update-row-version");
    check((getComputedStyle(versionChip).clipPath.match(/,/g)||[]).length===5,"Update Center version chip is not a six-sided crystal");
    const updateBanner=document.querySelector(".quest-ui-update-surface .quest-ui-update-banner");
    check(getComputedStyle(updateBanner,"::before").clipPath!=="none"&&getComputedStyle(updateBanner,"::after").clipPath!=="none","Update Center banner missing closed Obsidian frame");
    const updateCheck=document.querySelector(".quest-ui-update-surface .quest-ui-update-check-button");
    check(getComputedStyle(updateCheck).borderTopWidth==="0px"&&getComputedStyle(updateCheck,"::before").clipPath!=="none","Update Center check button still uses legacy border geometry");
    const nitroBadge=document.querySelector(".quest-ui-dashboard-boost-source-tag.is-nitro");
    const nitroRim=getComputedStyle(nitroBadge,"::before").clipPath;
    check(nitroRim.includes("50%")&&(nitroRim.match(/,/g)||[]).length===5,"Nitro badge is not a six-sided hexagon");
    for(const root of document.querySelectorAll(".quest-ui-dashboard-menu-surface,.quest-ui-event-menu-surface,.quest-ui-event-surface")){
        const before=getComputedStyle(root,"::before"),after=getComputedStyle(root,"::after");
        check(before.content!=="none"&&before.clipPath!=="none",root.className+": missing outer frame");
        check(after.content!=="none"&&after.clipPath!=="none",root.className+": missing inner frame");
    }
    for(const node of document.querySelectorAll(".quest-ui-event-sort-trigger,.quest-ui-event-filter-launcher")) check(getComputedStyle(node).clipPath==="none"&&getComputedStyle(node,"::before").clipPath!=="none"&&getComputedStyle(node,"::after").clipPath!=="none",node.className+": missing closed faceted control");
    const searchShell=document.querySelector(".quest-ui-event-search-shell");
    const searchRect=searchShell.getBoundingClientRect();
    check(getComputedStyle(searchShell).clipPath==="none","Event Log search still clips its real border");
    check(getComputedStyle(searchShell,"::before").clipPath!=="none"&&getComputedStyle(searchShell,"::after").clipPath!=="none","Event Log search missing closed frame");
    check(searchRect.height>=38&&searchRect.height<=42,"Event Log search height is distorted: "+searchRect.height);
    const actionIsland=document.querySelector(".quest-ui-event-action-island");
    check(getComputedStyle(actionIsland).clipPath==="none"&&getComputedStyle(actionIsland,"::before").clipPath!=="none"&&getComputedStyle(actionIsland,"::after").clipPath!=="none","Event Log Dynamic Island geometry is not closed");
    const folderButton=document.querySelector(".quest-ui-event-island-icon-button");
    check(getComputedStyle(folderButton).clipPath==="none"&&getComputedStyle(folderButton,"::before").clipPath!=="none","Folder action is still clipped/deformed");
    const cleanIsland=document.querySelector(".quest-ui-event-clean-island");
    check(getComputedStyle(cleanIsland).clipPath==="none"&&getComputedStyle(cleanIsland,"::before").clipPath!=="none","Clear Log island is still clipped/deformed");
    const cleanTrigger=document.querySelector(".quest-ui-event-clean-trigger");
    check(getComputedStyle(cleanTrigger).clipPath==="none"&&getComputedStyle(cleanTrigger).borderTopWidth==="0px","Clear Log trigger still has legacy clipped geometry");
    for(const node of document.querySelectorAll(".quest-ui-event-row,.quest-ui-event-detail-meta-card,.quest-ui-event-detail-callout,.quest-ui-event-detail-diagnostic > pre,.quest-ui-event-view-detail")) check(getComputedStyle(node).clipPath!=="none",node.className+": missing faceted surface");
    const geometryNodes=[
        ".quest-ui-orion-icon-button",
        ".quest-ui-default-status-state .quest-ui-product-update-chip",
        ".quest-ui-card-orion-state",
        ".quest-ui-event-source",
        ".quest-ui-event-category",
        ".quest-ui-event-view-detail",
        ".quest-ui-event-detail-category"
    ];
    for(const selector of geometryNodes){
        const node=document.querySelector(selector);
        if(!node) continue;
        const own=polygonPointCount(getComputedStyle(node).clipPath);
        const before=polygonPointCount(getComputedStyle(node,"::before").clipPath);
        const after=polygonPointCount(getComputedStyle(node,"::after").clipPath);
        check(Math.max(own,before,after)>=5,selector+": rendered geometry has fewer than five sides");
    }
    for(const segment of document.querySelectorAll(".quest-ui-achievement-progress-segments > span"))
        check(polygonPointCount(getComputedStyle(segment).clipPath)>=5,"Achievement segment regressed below five sides");

    const updateTitleOuter="polygon(8px 0, calc(100% - 6px) 0, 100% 6px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 6px 100%, 0 calc(100% - 6px), 0 8px)";
    const updateTitleInner="polygon(7px 0, calc(100% - 5px) 0, 100% 5px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 5px 100%, 0 calc(100% - 5px), 0 7px)";
    for(const selector of [
        ".quest-ui-dashboard-palette-button",
        ".quest-ui-reload-icon-button",
        ".quest-ui-update-center-button",
        ".quest-ui-event-log-button",
        ".quest-ui-market-button",
        ".quest-ui-home-button"
    ]){
        const node=document.querySelector(selector);
        if(!node) continue;
        const style=getComputedStyle(node);
        check(style.getPropertyValue("--quest-ui-obsidian-cut").trim()===updateTitleOuter,selector+": outer geometry differs from Update Center title icon");
        check(style.getPropertyValue("--quest-ui-obsidian-face-cut").trim()===updateTitleInner,selector+": inner geometry differs from Update Center title icon");
        check(getComputedStyle(node,"::after").inset==="1px",selector+": inner face does not use the Update Center inset");
    }
    const equalUtilityNodes=[
        ".quest-ui-reload-icon-button",
        ".quest-ui-update-center-button",
        ".quest-ui-event-log-button"
    ].map(selector=>document.querySelector(selector)).filter(Boolean);
    const equalUtilityRects=equalUtilityNodes.map(node=>node.getBoundingClientRect());
    check(equalUtilityRects.every(rect=>Math.abs(rect.width-34)<.5&&Math.abs(rect.height-34)<.5),"Refresh / Update Center / Event Viewer are not exactly 34x34");

    for(const node of document.querySelectorAll(".quest-ui-event-clear-confirm-button")){
        check(getComputedStyle(node).clipPath==="none",node.className+": Clear Log confirm content is clipped");
        check(polygonPointCount(getComputedStyle(node,"::before").clipPath)===8,node.className+": Clear Log confirm outer is not octagonal");
        check(polygonPointCount(getComputedStyle(node,"::after").clipPath)===8,node.className+": Clear Log confirm face is not octagonal");
    }
    for(const node of document.querySelectorAll(".quest-ui-event-row-bug")){
        check(getComputedStyle(node).clipPath==="none","Event Row bug icon content is clipped");
        check(polygonPointCount(getComputedStyle(node,"::before").clipPath)===8,"Event Row bug icon outer is not octagonal");
        check(polygonPointCount(getComputedStyle(node,"::after").clipPath)===8,"Event Row bug icon face is not octagonal");
    }
    for(const reachedHistory of document.querySelectorAll(".quest-ui-history-steps-nodes > button.is-reached .quest-ui-history-step-node")){
        const dot=reachedHistory.querySelector(":scope > span");
        check(getComputedStyle(dot).backgroundColor!=="rgba(0, 0, 0, 0)","Reached Expired History milestone lost its selected dot");
        check(getComputedStyle(reachedHistory,"::after").backgroundImage!=="none","Reached Expired History milestone is not filled");
    }
    const idleHistory=document.querySelector(".quest-ui-history-steps-nodes > button:not(.is-selected):not(.is-reached) .quest-ui-history-step-node");
    if(idleHistory){
        check(getComputedStyle(idleHistory).clipPath==="none","Expired History idle node is clipped");
        check(polygonPointCount(getComputedStyle(idleHistory,"::before").clipPath)===8,"Expired History idle outer is not octagonal");
        check(polygonPointCount(getComputedStyle(idleHistory,"::after").clipPath)===8,"Expired History idle face is not octagonal");
    }

    const singleChoiceOuters=[
        ".quest-ui-dashboard-choice-list-radio",
        ".quest-ui-filter-list-row.is-radio .quest-ui-filter-list-box",
        ".quest-ui-event-sort-radio",
        ".quest-ui-event-filter-list-row.is-radio .quest-ui-event-filter-list-box",
        ".quest-ui-history-step-node"
    ].map(selector=>document.querySelector(selector)).filter(Boolean);
    for(const node of singleChoiceOuters){
        check(getComputedStyle(node).clipPath==="none",node.className+": single-choice content is clipped");
        check(polygonPointCount(getComputedStyle(node,"::before").clipPath)===8,node.className+": single-choice outer is not the canonical octagon");
        check(polygonPointCount(getComputedStyle(node,"::after").clipPath)===8,node.className+": single-choice face is not the canonical octagon");
    }
    const singleChoiceInners=[
        ".quest-ui-dashboard-choice-list-radio > span",
        ".quest-ui-filter-list-radio-dot",
        ".quest-ui-event-sort-radio > span",
        ".quest-ui-event-filter-list-radio-dot",
        ".quest-ui-history-step-node > span"
    ].map(selector=>document.querySelector(selector)).filter(Boolean);
    for(const node of singleChoiceInners)
        check(polygonPointCount(getComputedStyle(node).clipPath)===6,node.className+": single-choice center is not the canonical six-sided dot");
    for(const node of document.querySelectorAll(".quest-ui-dashboard-menu-surface .is-selected .quest-ui-dashboard-choice-list-radio,.quest-ui-dashboard-menu-surface .is-radio.is-checked .quest-ui-filter-list-box,.quest-ui-event-menu-surface .is-selected .quest-ui-event-sort-radio,.quest-ui-event-menu-surface .is-radio.is-checked .quest-ui-event-filter-list-box,.quest-ui-history-steps-nodes > button.is-selected .quest-ui-history-step-node")){
        const face=getComputedStyle(node,"::after").backgroundImage;
        check(face!=="none"&&face.includes("linear-gradient"),node.className+": selected single-choice face is not filled");
    }

    const notificationPanel=document.querySelector(".quest-ui-notification-center-panel");
    if(notificationPanel){
        check(polygonPointCount(getComputedStyle(notificationPanel,"::before").clipPath)===8,"Notification Center panel outer is not octagonal");
        check(polygonPointCount(getComputedStyle(notificationPanel,"::after").clipPath)===8,"Notification Center panel face is not octagonal");
        const account=document.querySelector(".quest-ui-notification-center-account");
        check(polygonPointCount(getComputedStyle(account,"::before").clipPath)===8,"Notification Center account outer is not octagonal");
        const unreadChip=document.querySelector(".quest-ui-notification-center-unread");
        check(getComputedStyle(unreadChip).clipPath==="none","Notification unread chip clips its real surface");
        check(polygonPointCount(getComputedStyle(unreadChip,"::before").clipPath)===6,"Notification unread chip outer is not hexagonal");
        check(polygonPointCount(getComputedStyle(unreadChip,"::after").clipPath)===6,"Notification unread chip face is not hexagonal");
        const currentChip=document.querySelector(".quest-ui-notification-center-current-chip");
        check(getComputedStyle(currentChip).clipPath==="none","Current account chip clips its real surface");
        check(polygonPointCount(getComputedStyle(currentChip,"::before").clipPath)===6,"Current account chip outer is not hexagonal");
        check(polygonPointCount(getComputedStyle(currentChip,"::after").clipPath)===6,"Current account chip face is not hexagonal");
        for(const action of document.querySelectorAll(".quest-ui-notification-center-action")){
            check(polygonPointCount(getComputedStyle(action,"::before").clipPath)===8,"Notification Center action outer is not octagonal");
            check(polygonPointCount(getComputedStyle(action,"::after").clipPath)===8,"Notification Center action face is not octagonal");
        }
        const artwork=document.querySelector(".quest-ui-notification-center-row-artwork");
        check(polygonPointCount(getComputedStyle(artwork).clipPath)===8,"Notification artwork is not octagonal");
        const taskBadge=document.querySelector(".quest-ui-notification-center-task-badge");
        check(polygonPointCount(getComputedStyle(taskBadge).clipPath)===8,"Notification task badge is not octagonal");
    }

    const progressFrames=[...document.querySelectorAll(".quest-ui-progress-ring")];
    const progressPaths=progressFrames.flatMap(node=>[...node.querySelectorAll(":scope > svg:first-child > path")].map(path=>path.getAttribute("d")));
    check(progressPaths.length>=4&&progressPaths.every(path=>path===progressPaths[0]),"Quest progress perimeter is not canonical across states");
    check(progressPaths[0]==="M28 10.5 H46.5 L54.5 18.5 V37.5 L43.5 45.5 H9.5 L1.5 37.5 V18.5 L12.5 10.5 H28 Z","Quest progress perimeter does not match the faceted Obsidian path");
    for(const node of progressFrames)
        check(getComputedStyle(node.querySelector(":scope > svg:first-child")).visibility==="visible","Obsidian progress SVG track is hidden");
    const zeroProgress=document.querySelector(".quest-ui-progress-in-progress .quest-ui-progress-value[stroke-dashoffset='100']");
    const partialProgressNode=document.querySelector(".quest-ui-progress-in-progress .quest-ui-progress-value[stroke-dashoffset='97']");
    check(Boolean(zeroProgress),"0% Obsidian progress fixture missing");
    check(Boolean(partialProgressNode),"3% Obsidian progress fixture missing");
    if(zeroProgress) check(zeroProgress.getAttribute("stroke-dasharray")==="100"&&zeroProgress.getAttribute("stroke-dashoffset")==="100","0% progress is not an empty track");
    if(partialProgressNode) check(partialProgressNode.getAttribute("stroke-dasharray")==="100"&&partialProgressNode.getAttribute("stroke-dashoffset")==="97","3% progress does not expose a partial perimeter");

    const detailedCount=document.querySelector(".quest-ui-detailed-count");
    if(detailedCount){
        const style=getComputedStyle(detailedCount),rect=detailedCount.getBoundingClientRect();
        check(parseFloat(style.borderTopLeftRadius)>=rect.height/2-1,"Detailed Status count is not round like Default");
    }
    const attention=document.querySelector(".quest-ui-update-attention-badge");
    if(attention){
        const style=getComputedStyle(attention),rect=attention.getBoundingClientRect();
        check(parseFloat(style.borderTopLeftRadius)>=rect.height/2-1,"Quest update attention badge is not circular");
        check(style.backgroundColor==="rgb(242, 79, 90)"||style.backgroundColor==="rgb(242, 63, 66)","Quest update attention badge is not red");
        const mark=attention.querySelector("circle");
        check(Boolean(mark),"Quest update attention exclamation dot is missing");
    }

    const detailCategory=document.querySelector(".quest-ui-event-detail-category");
    if(innerWidth>520) check(getComputedStyle(detailCategory).display!=="none","Event Detail category hidden on desktop");
    else check(getComputedStyle(detailCategory).display==="none","Event Detail category visible on narrow layout");
    const claimedProgress=document.querySelector(".quest-ui-progress-claimed");
    check(getComputedStyle(claimedProgress,"::before").content==="none","claimed progress regained a duplicate pseudo emblem");
    check(getComputedStyle(claimedProgress.querySelector(":scope > svg:first-child")).visibility==="visible","claimed progress perimeter is hidden");
    check(Boolean(claimedProgress.querySelector(".quest-ui-progress-state-ring")),"claimed full-state perimeter is missing");
    for(const image of document.querySelectorAll(".quest-ui-artwork-fallback"))check(inside(image.getBoundingClientRect(),image.parentElement.getBoundingClientRect()),"artwork escapes frame");
    if(innerWidth>=820){const chips=[...document.querySelectorAll(".quest-ui-summary-chip")];check(new Set(chips.map(chip=>Math.round(chip.getBoundingClientRect().top))).size===1,"desktop summary wraps")}
    // Ultra is a material extension, not another layout or interaction theme.
    // Exercise actual registry order, real portal markup and every responsive case.
    const ultraRoot=document.querySelector(".quest-ui-dashboard-shell");
    const controlSamples=[...ultraRoot.querySelectorAll(".quest-ui-dashboard-orb-balance,.quest-ui-summary-chip,.quest-ui-orion-icon-button,.quest-ui-card-action")];
    const snapshot=(node,pseudo)=>{const s=getComputedStyle(node,pseudo),r=node.getBoundingClientRect();return {clip:s.clipPath,image:s.backgroundImage,box:s.boxShadow,w:r.width,h:r.height,z:s.zIndex,isolation:s.isolation};};
    const controlsBefore=controlSamples.map(node=>snapshot(node,"::after"));
    ultraRoot.classList.add("quest-ui-quality-ultra");
    for(let i=0;i<controlSamples.length;i++){
        const before=controlsBefore[i],after=snapshot(controlSamples[i],"::after");
        check(after.clip===before.clip&&after.w===before.w&&after.h===before.h,"Ultra control changed geometry");
        if(after.w>0&&after.h>0)check(after.image.includes("data:image/jpeg"),"Ultra control missing stone material "+controlSamples[i].className);
    }
    ultraRoot.classList.remove("quest-ui-quality-ultra");
    for(let i=0;i<controlSamples.length;i++)check(snapshot(controlSamples[i],"::after").image===controlsBefore[i].image,"Ultra control material leaked into Max");
    const portalSamples=[...document.querySelectorAll(".quest-ui-notification-center-panel,.quest-ui-dashboard-menu-surface,.quest-ui-event-menu-surface,.quest-ui-event-log-panel,.quest-ui-event-detail,.quest-ui-update-panel")];
    for(const node of portalSamples){
        const pseudo=node.matches(".quest-ui-notification-center-panel,.quest-ui-dashboard-menu-surface,.quest-ui-event-menu-surface")?"::after":null;
        const before=snapshot(node,pseudo);
        node.classList.add("quest-ui-quality-ultra","quest-ui-ultra-secondary");
        const after=snapshot(node,pseudo);
        check(after.image.includes("data:image/jpeg"),"Ultra secondary material missing "+node.className);
        check(after.w===before.w&&after.h===before.h&&after.clip===before.clip&&after.z===before.z&&after.isolation===before.isolation,"Ultra portal changed geometry/stacking "+node.className);
        node.classList.remove("quest-ui-quality-ultra","quest-ui-ultra-secondary");
        check(snapshot(node,pseudo).image===before.image,"Ultra secondary paint leaked into Max");
    }
    parent.postMessage({width:innerWidth,errors},"*");
}

const chrome=process.env.CHROME_BIN||["google-chrome","chromium","chromium-browser"].find(name=>spawnSync(name,["--version"],{encoding:"utf8"}).status===0);
assert.ok(chrome,"Chrome/Chromium not found; set CHROME_BIN");
const dir=mkdtempSync(join(tmpdir(),"questui-obsidian-"));
try{
    writeFileSync(join(dir,"theme.css"),css);
    writeFileSync(join(dir,"normal.html"),fixture(false));
    writeFileSync(join(dir,"alternate.html"),fixture(true));
    const cases=[960,820,620,420].flatMap(width=>["normal","alternate"].map(state=>({width,state})));
    const html='<!doctype html><meta charset="utf-8"><body data-result="pending"><pre id="result"></pre><script>const results=[];window.addEventListener("message",e=>{if(!e.data||!Array.isArray(e.data.errors))return;results.push(e.data);if(results.length==='+cases.length+'){document.body.dataset.result=results.every(x=>!x.errors.length)?"pass":"fail";document.querySelector("#result").textContent=JSON.stringify(results)}});</script>'+cases.map(c=>'<iframe title="'+c.state+'-'+c.width+'" style="display:block;width:'+c.width+'px;height:900px;border:0" src="'+c.state+'.html"></iframe>').join("")+'</body>';
    writeFileSync(join(dir,"runner.html"),html);
    const proc=spawnSync(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-background-networking","--allow-file-access-from-files","--virtual-time-budget=5000","--dump-dom",pathToFileURL(join(dir,"runner.html")).href],{encoding:"utf8",timeout:45000,maxBuffer:4*1024*1024});
    assert.equal(proc.status,0,proc.error?.message||proc.stderr);
    const result=proc.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]??"";
    assert.ok(proc.stdout.includes('data-result="pass"'),"Obsidian browser smoke failed: "+(result||proc.stdout.slice(-3000)));
    console.log("Obsidian browser smoke passed: "+result);
}finally{rmSync(dir,{recursive:true,force:true})}
