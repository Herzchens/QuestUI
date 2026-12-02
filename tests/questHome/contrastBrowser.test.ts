import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const css=readFileSync(new URL("../../src/questHome/home.css",import.meta.url),"utf8");
const slot=readFileSync(new URL("../../src/questHome/Slot.tsx",import.meta.url),"utf8");
const scrollPath=slot.match(/function SettingsIcon[\s\S]*?<path d="([^"]+)"/)?.[1];
assert.ok(scrollPath,"Missing production settings geometry");
const script=`
const check=(ok,message)=>{if(!ok)throw Error(message);};
const get=id=>document.getElementById(id);
const rgb=value=>value.match(/[\\d.]+/g).map(Number);
function luminance(color){
    return rgb(color).slice(0,3).map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((s,n,i)=>s+n*[.2126,.7152,.0722][i],0);
}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
try{
    const host=get("host"), outside=get("outside"), outsideBefore=getComputedStyle(outside).color;
    const sectionHost=document.createElement("div");sectionHost.className="quest-ui-home-enhanced";
    sectionHost.innerHTML='<div class="quest-ui-home-catalogue-sections"><div style="height:100px">Featured grid</div><div style="height:100px">Other grid</div></div>';
    host.append(sectionHost);
    const [firstSection,secondSection]=sectionHost.firstElementChild.children;
    check(Math.abs(secondSection.getBoundingClientRect().top-firstSection.getBoundingClientRect().bottom-24)<.5,"native catalogue sections must not touch");
    sectionHost.remove();
    for(const mode of ["theme-dark","theme-light",""]){
        host.className=mode;
        for(const custom of [false,true]){
            host.style.setProperty("--text-normal",custom?"#31334c":"#ffffff");
            host.style.setProperty("--background-secondary",custom?"transparent":"#111111");
            host.style.setProperty("--background-modifier-hover",custom?"transparent":"#111111");
            host.style.setProperty("--brand-500","transparent");
            host.style.setProperty("--interactive-icon-default", mode==="theme-light"?"#45475b":"#b5bac1");
            const toggle=get("home-toggle"), toggleStyle=getComputedStyle(toggle);
            check(toggleStyle.backgroundColor==="rgba(0, 0, 0, 0)","header action must be transparent");
            check(toggleStyle.borderTopWidth==="0px"&&toggleStyle.boxShadow==="none","header action has unwanted decoration");
            check(toggleStyle.color===(mode==="theme-light"?"rgb(69, 71, 91)":"rgb(181, 186, 193)"),"header action ignores native icon color");
            const tb=toggle.getBoundingClientRect(), sb=toggle.querySelector("svg").getBoundingClientRect();
            check(Math.abs(tb.width-32)<.5&&Math.abs(sb.width-20)<.5,"header icon target geometry");
            check(Math.abs((tb.left+tb.right-sb.left-sb.right)/2)<.5&&Math.abs((tb.top+tb.bottom-sb.top-sb.bottom)/2)<.5,"header icon not centered");
            check(getComputedStyle(toggle.querySelector("path")).stroke===toggleStyle.color,"scroll outline not native color");
            check(getComputedStyle(toggle.querySelector("path")).fill==="none","scroll outline must not be filled");
            const single=get("single-header"), gear=get("single-gear"), glyph=gear.querySelector("svg");
            const sr=single.getBoundingClientRect(), gr=gear.getBoundingClientRect(), ir=glyph.getBoundingClientRect();
            check(Math.abs(gr.left-sr.left-(sr.right-gr.right))<.5,"single header island is not horizontally centered");
            check(Math.abs(ir.left-gr.left-(gr.right-ir.right))<.5,"settings glyph is not horizontally centered");
            const sort=get("sort-preview"), enabledSort=getComputedStyle(sort).backgroundColor;
            sort.disabled=true;
            check(getComputedStyle(sort).backgroundColor===enabledSort,"preview changed child island background");
            sort.disabled=false;
            const switchInput=get("settings-switch");
            check(getComputedStyle(switchInput).appearance==="none","settings checkbox is not styled as a switch");
            const drawer=get("reference-settings"), presets=get("reference-presets"), previewGrid=get("reference-themes"), previewCards=[...previewGrid.children];
            check(getComputedStyle(presets).gridTemplateColumns.split(" ").length===4,"four preset columns");
            check(getComputedStyle(previewGrid).gridAutoFlow==="column","horizontal carousel");
            check(previewGrid.scrollWidth>previewGrid.clientWidth,"remaining previews must scroll");
            check(Math.abs(previewCards[0].getBoundingClientRect().top-previewCards[2].getBoundingClientRect().top)<.5,"theme cards must share a row");
            check(Math.abs(previewCards[3].getBoundingClientRect().top-previewCards[0].getBoundingClientRect().top)<.5,"theme previews must never wrap");
            check(previewCards[3].getBoundingClientRect().left>=previewGrid.getBoundingClientRect().right-.5,"fourth theme must start outside viewport");
            check(getComputedStyle(previewGrid).scrollSnapType==="x mandatory","carousel snap missing");
            check(getComputedStyle(get("reference-switch")).fontSize==="13px","readable settings labels");
            check(getComputedStyle(drawer).gridTemplateRows.split(" ").length===3,"drawer header/body/footer geometry");
            check(getComputedStyle(drawer.querySelector(".quest-ui-home-settings-body")).scrollbarWidth==="none","settings scrollbar must be hidden");
            const densityHost=get("density-host"), densityGrid=get("density-fixture");
            check(densityGrid.children[0].getBoundingClientRect().right<=densityGrid.children[1].getBoundingClientRect().left+.5,"compact native tiles must not overlap");
            const stableTile=densityGrid.children[0];
            stableTile.style.cssText+=";transform:translateY(6px);contain:layout;overflow:hidden;will-change:transform;transition:opacity 200ms";
            check(getComputedStyle(stableTile).transform!=="none","native positioning transform must be preserved");
            check(getComputedStyle(stableTile).contain==="layout","native containment must be preserved");
            check(getComputedStyle(stableTile).overflow==="hidden","native clipping must be preserved");
            check(getComputedStyle(stableTile).willChange==="transform","native layer hints must be preserved");
            const motion=document.createElement("span");motion.style.cssText="display:block;transition:transform 200ms;animation:slide 200ms;will-change:transform;content-visibility:auto";
            stableTile.append(motion);
            check(getComputedStyle(motion).transitionDuration==="0.2s","do not replace native nested transitions");
            check(getComputedStyle(motion).animationName==="slide","do not replace native nested animations");
            check(getComputedStyle(motion).contentVisibility==="auto","do not replace native visibility policy");
            motion.remove();
            stableTile.style.cssText="width:350px;min-width:350px;height:80px";
            const actions=document.createElement("div");actions.className="quest-ui-home-native-action-row";actions.innerHTML='<button class="quest-ui-home-native-secondary-action">Play Now</button><button class="quest-ui-home-native-primary-action">Claim Reward</button>';stableTile.append(actions);
            check(getComputedStyle(actions.children[0]).display==="none","secondary CTA hidden");
            const rewardRow=document.createElement("div");rewardRow.className="quest-ui-home-native-action-row";rewardRow.innerHTML='<button class="quest-ui-home-native-primary-action">See Code</button><span class="quest-ui-home-card-actions-host"><span class="quest-ui-home-card-actions" data-questui-home-action-state="claimed"><button class="quest-ui-card-action-view-code">View Code</button></span></span>';stableTile.append(rewardRow);
            check(getComputedStyle(rewardRow.firstElementChild).display!=="none","native See Code must never be hidden by the old portal");
            rewardRow.remove();
            check(Math.abs(actions.children[1].getBoundingClientRect().width-actions.getBoundingClientRect().width)<1,"primary CTA fills action row");
            densityHost.setAttribute("data-questui-home-status","claimed");
            check(getComputedStyle(actions.children[0]).display!=="none","native Claimed actions untouched");
            densityHost.removeAttribute("data-questui-home-status");
            check(getComputedStyle(densityGrid).overflowAnchor==="auto","native scroll anchoring must be preserved");
            densityHost.setAttribute("data-questui-home-card-tint","false");
            check(getComputedStyle(stableTile).borderTopWidth!=="4px","card tint preference must restore native border");
            densityHost.removeAttribute("data-questui-home-card-tint");
            // Card controls must not inherit native or custom-theme foregrounds
            // or blend into a card whose status has the same semantic color.
            const controlHost=document.createElement("div");
            controlHost.className="quest-ui-home-enhanced";
            const controlTile=document.createElement("article");
            controlTile.className="quest-ui-home-tile quest-ui-home-tile-in-progress";
            controlTile.innerHTML='<div class="quest-ui-home-card-actions-host"><span class="quest-ui-home-card-actions" data-questui-home-action-state="in-progress"><span class="quest-ui-card-actions"><button class="quest-ui-card-orion-control is-pause"><svg><path/></svg></button><button class="quest-ui-card-orion-control is-resume"><svg><path/></svg></button><button class="quest-ui-card-orion-control is-start"><svg><path/></svg></button><button class="quest-ui-card-action-ignore"><svg class="quest-ui-card-action-ignore-glyph"><path/></svg></button><button class="quest-ui-card-action-ignore is-unignore"><svg class="quest-ui-card-action-ignore-glyph"><path/></svg></button></span></span></div>';
            controlHost.append(controlTile);host.append(controlHost);
            controlHost.style.setProperty("--button-secondary-background","transparent");
            controlHost.style.setProperty("--text-normal","#e0b54a");
            const cardControls=[...controlTile.querySelectorAll("button")];
            const expectedColors=["rgb(62, 53, 34)","rgb(160, 246, 184)","rgb(160, 246, 184)","rgb(255, 208, 233)","rgb(255, 208, 233)"];
            const expectedBackgrounds=["rgb(240, 178, 50)","rgb(35, 97, 62)","rgb(35, 97, 62)","rgb(116, 55, 89)","rgb(116, 55, 89)"];
            for(const tint of [true,false]){
                controlHost.dataset.questuiHomeCardTint=String(tint);
                for(const surface of ["#575040","#e0b54a","#42b978","#e05261","#a17ae8","#ffffff","#111111"]){
                    controlTile.style.setProperty("--background-surface-high",surface);
                    controlTile.style.backgroundColor=surface;
                    cardControls.forEach((button,i)=>{
                        const style=getComputedStyle(button),box=button.getBoundingClientRect(),icon=button.querySelector("svg").getBoundingClientRect();
                        check(style.backgroundColor===expectedBackgrounds[i], "card control must be opaque and tint-independent");
                        check(style.color===expectedColors[i],"semantic action color "+i);
                        check(contrast(style.color,style.backgroundColor)>=4.5,"card control icon contrast");
                        check(Math.abs(box.width-44)<.5&&Math.abs(box.height-44)<.5,"icon-only card action hit target");
                        check(Math.abs(icon.width-18)<.5&&Math.abs(icon.height-18)<.5,"card action icon size");
                        button.disabled=true;
                        const disabled=getComputedStyle(button);
                        check(disabled.opacity==="0.5","disabled control must fade like Orion Dynamic Island");
                        check(disabled.color===(i===0?"rgb(255, 212, 117)":expectedColors[i]),"disabled control preserves semantic hue");
                        const expected=document.createElement("button");
                        expected.style.color=disabled.color;
                        expected.style.backgroundColor="color-mix(in srgb, currentColor 13%, transparent)";
                        expected.style.borderColor="color-mix(in srgb, currentColor 48%, transparent)";
                        controlHost.append(expected);
                        const expectedStyle=getComputedStyle(expected);
                        check(disabled.backgroundColor===expectedStyle.backgroundColor&&disabled.borderTopColor===expectedStyle.borderTopColor,"disabled fill and border must match Orion island");
                        expected.remove();
                        check(disabled.cursor==="not-allowed","disabled action cursor");
                        button.disabled=false;
                    });
                }
            }
            // In-progress: two icon-only controls followed by native or fallback CTA, on one row.
            const glyphs='<span class="quest-ui-card-actions"><button class="quest-ui-card-orion-control is-resume"><svg></svg></button><button class="quest-ui-card-action-ignore"><svg></svg></button></span>';
            for(const width of [270,330,400]){
                controlTile.style.width=width+"px";
                for(const native of [true,false]){
                    const shared='<span class="quest-ui-home-card-actions" data-questui-home-action-state="in-progress">'+glyphs+(native?'':'<button class="quest-ui-card-open-quest">Watch Video</button>')+'</span>';
                    controlTile.innerHTML=native?'<div class="quest-ui-home-native-action-row"><button class="quest-ui-home-native-primary-action">Launch Quest</button><div class="quest-ui-home-card-actions-host">'+shared+'</div></div>':'<div class="quest-ui-home-card-actions-host">'+shared+'</div>';
                    const pauseResume=controlTile.querySelector(".quest-ui-card-orion-control"),ignoreButton=controlTile.querySelector(".quest-ui-card-action-ignore"),manual=controlTile.querySelector(native?".quest-ui-home-native-primary-action":".quest-ui-card-open-quest");
                    check(!pauseResume.textContent&&!ignoreButton.textContent,"per-quest controls remain icon-only");
                    const [resume,ignore,launch]=[pauseResume,ignoreButton,manual].map(b=>b.getBoundingClientRect());
                    check([launch,resume,ignore].every(b=>Math.abs(b.height-44)<.5),"all action heights must match");
                    check(Math.abs(resume.width-44)<.5&&Math.abs(ignore.width-44)<.5,"icon-only controls are square");
                    check(Math.abs(resume.top-ignore.top)<.5&&Math.abs(resume.top-launch.top)<.5,"all three actions must share one row");
                    check(resume.right<=ignore.left&&ignore.right<=launch.left,"control order must be Resume, Ignore, Launch");
                    check(launch.width>88&&launch.right<=controlTile.getBoundingClientRect().right+.5,"manual CTA gets remaining width without overflow");
                }
            }
            controlTile.innerHTML='<div class="quest-ui-home-card-actions" data-questui-home-action-state="available"><span class="quest-ui-card-actions"><button class="quest-ui-card-action quest-ui-card-action-enroll">Accept Quest</button><button class="quest-ui-card-action-ignore"><svg></svg></button></span></div>';
            const [accept,ignore]=[...controlTile.querySelectorAll("button")].map(b=>b.getBoundingClientRect());
            check(Math.abs(accept.height-44)<.5&&Math.abs(ignore.height-44)<.5&&Math.abs(accept.top-ignore.top)<.5&&accept.width>ignore.width,"Accept and icon-only Ignore share a row");
            const availableShared=controlTile.innerHTML;
            controlTile.innerHTML='<div class="quest-ui-home-native-action-row"><button class="quest-ui-home-native-secondary-action">Learn More</button><button class="quest-ui-home-native-primary-action">Watch 30s+</button><span class="quest-ui-home-card-actions-host">'+availableShared+'</span></div>';
            const nativeRow=controlTile.firstElementChild;
            check(getComputedStyle(nativeRow.children[0]).display==="none"&&getComputedStyle(nativeRow.children[1]).display==="none","available video only shows shared Accept and Ignore");
            check(Math.abs(nativeRow.children[2].getBoundingClientRect().width-nativeRow.getBoundingClientRect().width)<1,"shared available row fills native footer");
            nativeRow.children[2].remove();
            check(getComputedStyle(nativeRow.children[1]).display!=="none","native enrollment remains when shared replacement unavailable");
            controlTile.innerHTML='<div class="quest-ui-home-card-actions" data-questui-home-action-state="claimable"><span class="quest-ui-card-actions"><button class="quest-ui-card-action quest-ui-card-action-claim">Claim Reward</button></span></div>';
            check(Math.abs(controlTile.querySelector("button").getBoundingClientRect().height-44)<.5,"Claim Reward must match native CTA height");
            controlHost.remove();
            // Geometry regression: scroll multiple rows in both directions
            // and check native child positions relative to each card. This
            // exercises layout, not GPU compositor correctness.
            const scroller=document.createElement("div");scroller.style.cssText="width:720px;height:220px;overflow:auto";
            scroller.className="quest-ui-home-enhanced";scroller.dataset.questuiHomeDensity="compact";
            const scrollGrid=document.createElement("div");scrollGrid.className="quest-ui-home-density-grid-native";scrollGrid.style.display="grid";
            for(let i=0;i<20;i++){
                const card=document.createElement("article");card.className="quest-ui-home-tile quest-ui-home-tile-available";card.style.cssText="position:relative;height:112px";
                const body=document.createElement("div");body.style.cssText="position:relative;height:100%";
                const glyph=document.createElement("span");glyph.style.cssText="position:absolute;top:28px;left:16px;transform:translateY(4px)";glyph.textContent="Reward";
                body.append(glyph);card.append(body);scrollGrid.append(card);
            }
            scroller.append(scrollGrid);host.append(scroller);
            const offsets=()=>[...scrollGrid.children].map(card=>{const r=card.getBoundingClientRect(),g=card.querySelector("span").getBoundingClientRect();return [g.top-r.top,g.left-r.left];});
            const initial=offsets();
            for(const top of [100,460,800,270,0]){
                scroller.scrollTop=top;
                const current=offsets();
                check(current.every((offset,i)=>offset.every((v,j)=>Math.abs(v-initial[i][j])<.5)),"native child drifted relative to card while scrolling");
            }
            scroller.remove();
            const panel=getComputedStyle(get("panel"));
            check(panel.backdropFilter==="none","Default must not use glass");
            check(panel.backgroundColor.startsWith("rgb("),"panel must be opaque");
            for(const id of ["text","status","error","warning","progress"]){
                check(contrast(getComputedStyle(get(id)).color,panel.backgroundColor)>=4.5,mode+" "+id+" contrast");
            }
            for(const id of ["settings","batch","stop","locked"]){
                const s=getComputedStyle(get(id));
                check(s.backgroundColor.startsWith("rgb("),id+" opaque");
                check(contrast(s.color,s.backgroundColor)>=4.5,mode+" "+id+" contrast");
            }
            check(getComputedStyle(get("locked")).opacity==="1","locked labels not faded");
            check(getComputedStyle(get("root")).colorScheme===(mode==="theme-light"?"light":"dark"),"incorrect mode");
            check(getComputedStyle(outside).color===outsideBefore,"native UI changed");
            for(const width of [1374,1100,720,360]){
                host.style.width=width+"px";
                const root=get("root"),band=get("band"),primary=get("primary"),overview=get("overview"),actions=get("actions");
                check(getComputedStyle(get("ring-fill")).stroke!==getComputedStyle(get("ring-complete")).stroke,"running and complete ring colors must differ");
                band.style.setProperty("--home-dock-ink",mode==="theme-light"?"var(--home-ink-dark)":"var(--home-ink-light)");
                band.style.setProperty("--home-dock-positive",mode==="theme-light"?"var(--home-positive-dark)":"var(--home-positive-light)");
                band.style.setProperty("--home-dock-danger",mode==="theme-light"?"var(--home-danger-dark)":"var(--home-danger-light)");
                const bounds=el=>el.getBoundingClientRect();
                check(band.scrollWidth<=band.clientWidth+1,"band overflow at "+width);
                check(getComputedStyle(band).backdropFilter==="none","control band must not use glass blur");
                check(getComputedStyle(band).boxShadow!=="none","dock depth");
                check(getComputedStyle(get("header-tools")).boxShadow!=="none","header depth");
                const headerButtons=[...get("header-tools").querySelectorAll("button")];
                check(headerButtons.length===5&&headerButtons.every(t=>Math.abs(bounds(t).width-32)<.5&&Math.abs(bounds(t).height-32)<.5),"header controls hit target");
                const reveal=headerButtons[3].querySelector(".quest-ui-home-header-reveal");
                check(getComputedStyle(reveal).position==="static","reveal must remain inline");
                check(getComputedStyle(reveal).transitionDelay.includes("0.22s"),"collapse grace period missing");
                check(getComputedStyle(reveal).transitionDuration.includes("0.48s"),"collapse must be slower");
                const before=bounds(band).top;
                const bell=headerButtons[3], noticeText=bell.querySelector(".quest-ui-home-header-reveal span");
                bell.classList.add("quest-ui-home-notification-visible");
                noticeText.textContent="A new Quest is available";
                check(getComputedStyle(bell.querySelector(".quest-ui-home-header-reveal")).transitionDuration.includes("0.18s"),"bell notice animation missing");
                check(Math.abs(bounds(band).top-before)<.5,"bell notice shifted the page");
                bell.classList.remove("quest-ui-home-notification-visible");
                noticeText.textContent="Notification Center";
                const green=getComputedStyle(get("dock-start")), red=getComputedStyle(get("dock-stop"));
                check(green.backgroundColor!==red.backgroundColor&&green.borderTopColor!==red.borderTopColor,"colored action fills and borders");
                const filter=get("filter-host");
                filter.setAttribute("data-questui-home-status","claimable");
                check(getComputedStyle(get("video-tile")).display!=="none"&&getComputedStyle(get("play-tile")).display==="none","task filter must hide nonmatching native tiles");
                filter.setAttribute("data-questui-home-status","all");
                check(getComputedStyle(get("play-tile")).display!=="none","reset type filter restores tiles");
                const availablePaint=getComputedStyle(get("play-tile")), claimablePaint=getComputedStyle(get("video-tile"));
                check(availablePaint.borderTopWidth==="4px"&&claimablePaint.borderTopWidth==="4px","single native state border");
                check(availablePaint.borderTopColor!==claimablePaint.borderTopColor,"distinct state borders");
                check(availablePaint.outlineStyle==="none","no second outline");
                check(getComputedStyle(get("play-tile"),"::before").content==="none","no separate foreground rim");
                const body=getComputedStyle(get("play-tile-body")), otherBody=getComputedStyle(get("video-tile-body"));
                check(body.backgroundColor!==otherBody.backgroundColor,"state tints must be distinct on the native body");
                check(body.boxShadow==="none","flat tint must not create a second shadow layer");
                check(getComputedStyle(get("tile-description")).color===getComputedStyle(get("claimed-description")).color,"description foreground changed");
                check(getComputedStyle(get("tile-cta")).backgroundColor===getComputedStyle(get("claimed-cta")).backgroundColor,"native CTA background changed");
                check(getComputedStyle(get("tile-cta")).color===getComputedStyle(get("claimed-cta")).color,"native CTA foreground changed");
                // All intentionally tints claimed tiles blue; verify native Claimed separately.
                get("filter-host").setAttribute("data-questui-home-status","claimed");
                check(getComputedStyle(get("claimed-tile-body")).boxShadow==="none","claimed body must not receive a glow in Claimed");
                get("filter-host").removeAttribute("data-questui-home-status");
                check(getComputedStyle(get("tile-chips")).position==="absolute","chips preserve native layout");
                check(getComputedStyle(get("claimed-tile")).borderTopWidth!=="4px","claimed must remain native outside All");
                get("filter-host").setAttribute("data-questui-home-status","all");
                check(getComputedStyle(get("claimed-tile")).borderTopWidth==="4px","All must show blue claimed border");
                check(getComputedStyle(get("claimed-tile")).getPropertyValue("--home-tile-accent").trim()==="#49a9f8","claimed must use Dashboard blue");
                get("filter-host").setAttribute("data-questui-home-status","claimed");
                check(getComputedStyle(get("claimed-tile")).borderTopWidth!=="4px","Claimed tab must remain native");
                get("filter-host").removeAttribute("data-questui-home-status");
                if(width>=1100){
                    check(bounds(band).height<=132,"oversized control band");
                    check(Math.abs(bounds(overview).top-bounds(actions).top)<18,"overview and actions must share row");
                    check(Math.abs(bounds(get("overall")).height-bounds(get("dock-start")).height)<1,"dock children must share height");
                }
                check(root.scrollWidth<=root.clientWidth+1,"layout overflow at "+width);

            }
        }
    }
    document.body.dataset.result="pass";
}catch(error){document.body.dataset.result="fail";get("result").textContent=String(error.stack||error);}
`;
const html='<!doctype html><meta charset="utf-8"><style>body{color:#123456} #host{background:linear-gradient(90deg,#315078,#076575);color:#37394a;font-family:monospace} '+css+'</style><body data-result="pending"><div id="host"><div><div id="header-tools" class="quest-ui-home-header-island"><div class="quest-ui-home-header-item"><button aria-label="Refresh"></button></div><div class="quest-ui-home-header-item"><button aria-label="Updates"></button></div><div class="quest-ui-home-header-item"><button aria-label="Event Log"><svg></svg><span class="quest-ui-home-header-reveal"><span>Event Log</span></span></button></div><div class="quest-ui-home-header-item"><button aria-label="Notifications"><svg></svg><span class="quest-ui-home-header-reveal"><span>Notification Center</span></span></button></div><div class="quest-ui-home-header-item"><button aria-label="Settings"></button></div></div><button id="home-toggle" class="quest-ui-home-quick-toggle" aria-pressed="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+scrollPath+'"></path></svg></button></div><div id="single-header" class="quest-ui-home-header-island quest-ui-home-header-single"><div class="quest-ui-home-header-item"><button id="single-gear" class="quest-ui-home-quick-toggle"><svg></svg></button></div></div><section id="root" class="quest-ui-home-slot"><div class="quest-ui-home-catalogue-tools"><button id="sort-preview" class="quest-ui-home-catalogue-sort">Suggested</button></div><input id="settings-switch" class="quest-ui-home-switch-input" type="checkbox" role="switch"><div id="panel" class="quest-ui-home-panel"><span id="text">Text</span><span id="status" class="quest-ui-product-update-chip is-current">Current</span><span id="error" class="is-error">Error</span><span id="warning" class="is-warning">Warning</span><span id="progress">100%</span><button id="settings">Settings</button><button id="batch" class="quest-ui-claim-all-button">Accept All</button><button id="stop" class="quest-ui-orion-icon-button is-stop">Stop</button><button id="locked" disabled>Coming Soon</button></div><div id="dock-row" class="quest-ui-home-dock-row"><div id="band" class="quest-ui-home-panel quest-ui-home-control-band"><div class="quest-ui-home-products"><div id="primary" class="quest-ui-home-primary"><div id="overview" class="quest-ui-home-overview"><div id="overall" class="quest-ui-home-overall"><svg width="38" height="38"><circle id="ring-fill" class="quest-ui-home-ring-fill"/><circle id="ring-complete" class="quest-ui-home-ring-complete"/></svg><div class="quest-ui-home-overall-copy"><span>Overall Progress</span><strong>2/10</strong></div></div></div><div id="actions" class="quest-ui-home-action-group quest-ui-home-actions-divided"><fieldset class="quest-ui-home-orion-field"><span class="quest-ui-orion-controls"><button id="dock-start" class="quest-ui-orion-icon-button is-start" disabled><svg></svg>Start</button><button id="dock-stop" class="quest-ui-orion-icon-button is-stop" disabled><svg></svg>Stop</button></span></fieldset><div class="quest-ui-home-batch-actions"><button class="quest-ui-claim-all-button">Accept All <span class="quest-ui-claim-all-count">4</span></button><button class="quest-ui-claim-all-button">Claim All <span class="quest-ui-claim-all-count">1</span></button></div></div></div></div></div></div></section></div><div id="filter-host" class="quest-ui-home-enhanced"><div id="play-tile" class="quest-ui-home-tile quest-ui-home-tile-available"><div id="play-tile-body"><p id="tile-description" style="color:#a9abb5">Native description</p><button id="tile-cta" style="background:#5865f2;color:white">Native CTA</button></div><div id="tile-chips" class="quest-ui-home-tile-chips"></div></div><div id="video-tile" class="quest-ui-home-tile quest-ui-home-tile-claimable"><div id="video-tile-body">Native body</div></div><div id="claimed-tile" class="quest-ui-home-tile quest-ui-home-tile-claimed"><div id="claimed-tile-body"><p id="claimed-description" style="color:#a9abb5">Native description</p><button id="claimed-cta" style="background:#5865f2;color:white">Native CTA</button></div></div></div><div class="quest-ui-home-drawer-host" style="width:390px;height:720px"><section id="reference-settings" class="quest-ui-home-slot quest-ui-home-panel quest-ui-home-settings"><div>Settings</div><div class="quest-ui-home-settings-body"><div id="reference-presets" class="quest-ui-home-preset-grid"><button>Custom</button><button>Focus</button><button>Minimal</button><button>Native</button></div><label id="reference-switch" class="quest-ui-home-settings-switch"><span>Hero Banner</span><input class="quest-ui-home-switch-input" type="checkbox"></label><div id="reference-themes" class="quest-ui-home-theme-previews"><button class="quest-ui-home-theme-preview quest-ui-home-theme-preview-selected"><div class="quest-ui-home-theme-preview-image"><svg class="quest-ui-home-theme-art quest-ui-home-theme-art-default"></svg></div><span class="quest-ui-home-theme-preview-name">Theme</span></button><button class="quest-ui-home-theme-preview" disabled><div class="quest-ui-home-theme-preview-image"><svg class="quest-ui-home-theme-art quest-ui-home-theme-art-default"></svg></div><span class="quest-ui-home-theme-preview-name">Theme</span></button><button class="quest-ui-home-theme-preview" disabled><div class="quest-ui-home-theme-preview-image"><svg class="quest-ui-home-theme-art quest-ui-home-theme-art-default"></svg></div><span class="quest-ui-home-theme-preview-name">Theme</span></button><button class="quest-ui-home-theme-preview" disabled><div class="quest-ui-home-theme-preview-image"><svg class="quest-ui-home-theme-art quest-ui-home-theme-art-default"></svg></div><span class="quest-ui-home-theme-preview-name">Theme</span></button></div></div><div class="quest-ui-home-settings-footer"><button>Reset</button><button>Done</button></div></section></div><div id="density-host" class="quest-ui-home-enhanced" data-questui-home-density="compact" style="width:720px"><div id="density-fixture" class="quest-ui-home-density-grid-native" style="display:grid"><div class="quest-ui-home-tile quest-ui-home-tile-available" style="width:350px;min-width:350px;height:80px"></div><div class="quest-ui-home-tile quest-ui-home-tile-available" style="width:350px;min-width:350px;height:80px"></div></div></div><span id="outside">Native</span><pre id="result"></pre><script>'+script+'</script>';
const chrome=process.env.CHROME_BIN||["google-chrome","chromium","chromium-browser"].find(n=>spawnSync(n,["--version"]).status===0);
assert.ok(chrome,"Chrome/Chromium not found");
const dir=mkdtempSync(join(tmpdir(),"questui-home-"));
try{
    const file=join(dir,"fixture.html");writeFileSync(file,html);
    const result=spawnSync(chrome,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-background-networking","--dump-dom",pathToFileURL(file).href],{encoding:"utf8",timeout:45000,maxBuffer:1024*1024});
    assert.equal(result.status,0,result.error?.message||result.stderr);
    assert.ok(result.stdout.includes('data-result="pass"'),result.stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1]||"Quest Home contrast fixture failed");
}finally{rmSync(dir,{recursive:true,force:true});}
console.log("Quest Home Default dark/light/custom token contrast and CSS isolation PASS");
