import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ts from "typescript";
import * as logic from "../../src/questHome/logic";

const index = ts.createSourceFile("index.tsx", readFileSync(new URL("../../index.tsx", import.meta.url),"utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const targets: ts.ObjectLiteralExpression[] = [];
function property(node: ts.ObjectLiteralExpression, key: string) {
    return node.properties.find((p): p is ts.PropertyAssignment => ts.isPropertyAssignment(p) && p.name.getText(index) === key)?.initializer;
}
function visit(node: ts.Node) {
    if (ts.isObjectLiteralExpression(node)) {
        const find = property(node,"find");
        if (find && ts.isRegularExpressionLiteral(find) && find.getText(index).includes("matchingQuestIds:")) targets.push(node);
    }
    ts.forEachChild(node,visit);
}
visit(index);
assert.equal(targets.length,1);
const replacement = property(targets[0],"replacement");
assert.ok(replacement && ts.isObjectLiteralExpression(replacement));
const literal = property(replacement,"match");
const replace = property(replacement,"replace");
assert.ok(literal && ts.isRegularExpressionLiteral(literal) && replace && ts.isStringLiteral(replace));
const expression = literal.getText(index);
const regex = new RegExp(expression.slice(1,expression.lastIndexOf("/")),expression.slice(expression.lastIndexOf("/")+1));
const native = 'function list(){let{sections:m,isFetchingCurrentQuests:h,getSectionIdentifierForTargetedQuest:E}=lS()}return (0,c.jsxs)(Layout,{backdrop:backdrop,header:(0,c.jsx)(Tabs,{selectedTab:x,onSelectTab:J,tabs:C,endContent:buttons}),banner:banner,children:[a&&null!=b&&(0,c.jsx)(d,{matchingQuestIds:b}),x===ep.NC.CLAIMED?(0,c.jsx)(ln,{onSelectTab:J,className:a?lH.R:void 0}):x===ep.NC.PREVIEW_TOOL?(0,c.jsx)(sS,{className:a?lH.R:void 0}):w?(0,c.jsx)(lT,{}):nativeQuestList]})';
const findLiteral = property(targets[0],"find");
assert.ok(findLiteral && ts.isRegularExpressionLiteral(findLiteral));
const findSource = findLiteral.getText(index);
const findRegex = new RegExp(findSource.slice(1,findSource.lastIndexOf("/")));
assert.equal(findRegex.test(native),true);
assert.equal(findRegex.test("function analyticsToast(){track(analytics.QUEST_HOME_MOBILE_DEEP_LINK_MISSING_QUEST)}"),false);
assert.equal(findRegex.test("function search(){return jsx(Search,{matchingQuestIds:ids})}"),false);
assert.equal(native.replace(regex,replace.text),native.replace("(0,c.jsxs)(Layout,","$self.renderQuestHomeLayout(Layout,").replace("children:[","children:[$self.renderQuestHomeSlot({allTab:x===ep.NC.ALL,allTabId:ep.NC.ALL,claimedTabId:ep.NC.CLAIMED,searchActive:a,matchingQuestIds:b,useNativeSections:()=>lS(),NativeResults:d}),"));
assert.equal("children:[a&&null!=b&&(0,c.jsx)(d,{unrelatedIds:b})]".replace(regex,replace.text),"children:[a&&null!=b&&(0,c.jsx)(d,{unrelatedIds:b})]");


// Canary moved the native section hook into a separate list component and
// forwards its initial-fetch flag from the root layout. Keep the same flag
// when invoking the verified native hook in QuestUI's separate child.
const canary = 'let l3=function(){return{sections:x,isFetchingCurrentQuests:d,getSectionIdentifierForTargetedQuest:g}};function rt(e){let{waitForInitialFetch:t=!1}=e,{sections:x,isFetchingCurrentQuests:g,getSectionIdentifierForTargetedQuest:f}=l3(t);return nativeList(x)}function root(){return (0,r.jsxs)(rQ,{backdrop:f===eT.NC.ALL&&!ee&&(0,r.jsx)(z,{hero:K}),header:(0,r.jsx)(rU,{selectedTab:f,onSelectTab:Z,tabs:S,endContent:buttons}),banner:banner,children:[ee&&null!=L&&(0,r.jsx)(rv,{matchingQuestIds:L}),f===eT.NC.CLAIMED?(0,r.jsx)(lq,{onSelectTab:Z,className:ee?rc.R:void 0}):f===eT.NC.PREVIEW_TOOL?(0,r.jsx)(n9,{className:ee?rc.R:void 0}):B?(0,r.jsx)(s?rn:rt,{waitForInitialFetch:s,className:ee?rc.R:void 0,ref:W}):nativeList]})}';
assert.equal(findRegex.test(canary),true);
const patchedCanary=canary.replace(regex,replace.text);
assert.equal(patchedCanary.split("renderQuestHomeSlot(").length-1,1);
assert.ok(patchedCanary.includes("useNativeSections:()=>l3(s),NativeResults:rv"));
assert.ok(patchedCanary.includes("B?(0,r.jsx)(s?rn:rt,{waitForInitialFetch:s,"));
assert.ok(patchedCanary.includes("renderQuestHomeLayout(rQ,"));

// Discord 2026-12-10 Stable and Canary (module 957664): native backdrop was
// removed, while the hero moved to banner and the list owns the section hook.
const december = 'let lc=function(){return{sections:E,isFetchingCurrentQuests:d,getSectionIdentifierForTargetedQuest:g}};function lh(e){let{waitForInitialFetch:t=!1,ScrollQueueComponent:s,scrollQueueRef:n,deepLinkedQuestId:l,isLoadingQuestHomeHero:a,className:u,ref:d}=e,m=(0,c.zy)(),{sections:h,isFetchingCurrentQuests:E,getSectionIdentifierForTargetedQuest:g}=lc(t);return nativeList(h)}function root(){return (0,r.jsxs)(l$,{header:(0,r.jsx)(lK,{selectedTab:f,onSelectTab:ei,tabs:C,endContent:buttons}),banner:f===X.NC.ALL&&!eu&&(0,r.jsx)(J.y5,{source:tv.rE.QUEST_HOME_DESKTOP,children:en?(0,r.jsx)(lp,{hasSearchResults:ea}):(0,r.jsx)(lN,{isLoadingQuestHomeHero:es})},et?.id),children:[ea&&null!=L&&(0,r.jsx)(lI,{matchingQuestIds:L}),f===X.NC.CLAIMED?(0,r.jsx)(n5,{onSelectTab:ei,className:ea?lC.R:void 0}):f===X.NC.PREVIEW_TOOL?(0,r.jsx)(ng,{className:ea?lC.R:void 0}):z?(0,r.jsx)(s?lg:lh,{waitForInitialFetch:s,className:ea?lC.R:void 0,ref:$,deepLinkedQuestId:ee,isLoadingQuestHomeHero:es}):(0,r.jsx)(nq,{ref:$,GridComponent:s?lx:nU})]})}';
assert.equal(findRegex.test(december),true);
const patchedDecember=december.replace(regex,replace.text);
assert.equal(patchedDecember.split("renderQuestHomeSlot(").length-1,1);
assert.ok(patchedDecember.includes("renderQuestHomeLayout(l$,{header:"));
assert.ok(patchedDecember.includes("allTab:f===X.NC.ALL,allTabId:X.NC.ALL,claimedTabId:X.NC.CLAIMED,searchActive:ea,matchingQuestIds:L,useNativeSections:()=>lc(s),NativeResults:lI"));
assert.ok(patchedDecember.includes("banner:f===X.NC.ALL&&!eu"));
assert.ok(patchedDecember.includes("ref:$,deepLinkedQuestId:ee,isLoadingQuestHomeHero:es"));
assert.ok(patchedDecember.includes("GridComponent:s?lx:nU"));
assert.equal(december.replace(regex,replace.text).replace(/\$self\.renderQuestHomeSlot\(\{[^}]+\}\),/,"").replace("$self.renderQuestHomeLayout(l$,","(0,r.jsxs)(l$,"),december);

// Profile badge rows moved to a new analytics location and bot-specific overflow.
 const badgePatches: ts.ObjectLiteralExpression[] = [];
 function findBadgePatch(node: ts.Node) {
     if (ts.isObjectLiteralExpression(node) && property(node,"find")?.getText(index).includes("UserProfileBadgeList")) badgePatches.push(node);
     ts.forEachChild(node,findBadgePatch);
 }
 findBadgePatch(index);
 assert.equal(badgePatches.length,1);
 const badgeFind=property(badgePatches[0],"find")!.getText(index);
 const badgeReplacement=property(badgePatches[0],"replacement") as ts.ObjectLiteralExpression;
 const badgeMatch=property(badgeReplacement,"match")!.getText(index);
 const badgeReplace=property(badgeReplacement,"replace") as ts.StringLiteral;
 const badgeRx=new RegExp(badgeMatch.slice(1,badgeMatch.lastIndexOf("/")).replaceAll("\\i","[\\w$]+"));
 const badgeAnchor=new RegExp(badgeFind.slice(1,badgeFind.lastIndexOf("/")));
 const badgeFixtures=[
     'location:"UserProfileBadgeListRows";let R=r.useMemo(()=>{return S},[S]);if(0===R.length&&!f)return null;let x=T&&!f,y=x?Math.max(R.length-6,0):0;',
     'location:"UserProfileBadgeList";let R=r.useMemo(()=>{let e=S;if(null!=A){let t=new Set(S.map(e=>e.id));e=[...S,...A.filter(e=>!t.has(e.id))]}return f?(0,d.Rr)(e,O,{pendingBadgeDisplayOrder:N,pendingBadgeHiddenBadges:C}):e},[S,A,f,O,N,C]);if(0===R.length&&!f)return null;let y=T?0:Math.max(R.length-6,0);return t=T?o===eF.d.MODAL_V2?[R]:(0,a.chunk)(R,eB[o]):[R.slice(0,6)]'
 ];
 for(const fixture of badgeFixtures){
     assert.ok(badgeAnchor.test(fixture));
     const patched=fixture.replace(badgeRx,badgeReplace.text);
     assert.equal(patched.split("useHomeProfileBadges(").length-1,1);
     assert.ok(patched.includes("R=$self.useHomeProfileBadges(r.useMemo("));
     assert.ok(patched.includes("Math.max(R.length-6,0)"));
     assert.ok(!badgeRx.test(fixture.replace("R.length-6","R.length-12")));
 }
 assert.equal(badgeAnchor.test('location:"BadgeDirectoryPanel"'),false);


type Node = {type:any;props:Record<string,any>;key?:any};
const jsx=(type:any,props:Record<string,any>,key?:any):Node=>({type,props,key});
let session={accountId:"1",generation:1},raw="{}",writes=0;
let ignoredReady=true;
let hookValue:any=null;
let layoutContextValue:any=null;
let layoutHookIndex=-1;
const layoutHooks:any[]=[null,{fixtureDrawer:true},"all"];
function mockUseState() {
    if(layoutHookIndex<0) return [hookValue,(value:any)=>{hookValue=typeof value==="function"?value(hookValue):value;}];
    const index=layoutHookIndex++;
    return [layoutHooks[index],(value:any)=>{layoutHooks[index]=typeof value==="function"?value(layoutHooks[index]):value;}];
}
const modules: Record<string,any> = {
    "react/jsx-runtime":{jsx,jsxs:jsx,Fragment:"fragment"},
    "@components/ErrorBoundary":{__esModule:true,default:"boundary"},
    "@webpack":{findByCodeLazy:()=>"native-quest-icon"},
    "@webpack/common":{showToast:(_:unknown)=>{},React:{useState:(initial:any)=>[initial,()=>{}],createContext:()=>({Provider:"provider"}),useContext:()=>layoutContextValue,isValidElement:(v:any)=>!!v&&typeof v==="object"&&"type" in v&&"props" in v,cloneElement:(v:any,props:any,...children:any[])=>({...v,props:{...v.props,...props,...(children.length?{children:children.length===1?children[0]:children}:{})}})},ReactDOM:{createPortal:(node:any)=>node},useState:mockUseState},
    "../quests/ignored/logic":{effectiveRewardSelection:(store:any)=>store},
    "../quests/rewardFilters":{normalizeDashboardRewardPreset:(value:any)=>value??"all",parseDashboardRewardKinds:()=>[],serializeDashboardRewardKinds:()=>""},
    "../quests/data":{useQuestSnapshot:()=>[{id:"a",status:"claimable",expiresAt:Date.now()+60000},{id:"b",status:"available",expiresAt:Date.now()+60000}]},
    "../quests/ignored/runtime":{useIgnoredQuests:()=>({ready:ignoredReady,session,ids:new Set<string>()})},
    "../plugin/accountSession":{isCurrentAccountSession:(s:unknown)=>s===session},
    "./preferences":{
        useHomePreferences:()=>({...logic.readHomePreferences(raw,session.accountId),session}),
        saveHomePreferences:(owner:any,expected:any,next:any)=>logic.applyHomePreferences({capture:()=>session,read:()=>raw,write(value){raw=value;writes++;}},owner,expected,next)
    },
    "./ProductControls":{HomeProductControls:"product-controls"},
    "../dashboard/DashboardNoticeLane":{DashboardNoticeLane:"notification-control"},
    "../quests/reload/QuestReloadControl":{QuestReloadControl:"reload-control"},
    "../updates/UpdateCenter":{UpdateCenterIndicator:"update-control"},
    "../eventLog/EventLogViewer":{EventLogButton:"event-log-control"},
    "./BatchControls":{HomeBatchControls:"batch-controls"},
    "./heroArtwork":{DEFAULT_HOME_HERO_ARTWORK:"data:image/webp;base64,fixture"},
    "./themePreviewArtwork":{HOME_THEME_PREVIEW_ATLAS:"data:image/webp;base64,fixture"},
    "./contrast":{useHomeContrast:()=>()=>{}},
    "./nativePresentation":{useHomeNativePresentation:()=>{}},
    "./HomeCardActions":{HomeCardActions:"home-card-actions",blockIgnoredHomeAccept:()=>{}},
    "./PreviewFeatureBadge":{PreviewFeatureBadge:"preview-feature-badge"},
    "./HomeClaimedHistory":{HomeClaimedHistory:"claimed-history"},
    "./CategoryResults":{HomeCategoryResults:"category-results"},
    "./home.css":{},
    "../themes/runtime":{useSurfaceThemeClassName:(_home:boolean,...classes:unknown[])=>classes.filter(Boolean).join(" ")},
    "./logic":logic
};
const editorSource=readFileSync(new URL("../../src/questHome/SettingsEditor.tsx",import.meta.url),"utf8");
const editorCode=ts.transpileModule(editorSource,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const editorMod={exports:{} as any};
new Function("require","module","exports",editorCode)((name:string)=>{assert.ok(Object.hasOwn(modules,name),name);return modules[name];},editorMod,editorMod.exports);
modules["./SettingsEditor"]=editorMod.exports;
const source=readFileSync(new URL("../../src/questHome/Slot.tsx",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
const mod={exports:{} as any};
new Function("require","module","exports",code)((name:string)=>{assert.ok(Object.hasOwn(modules,name),name);return modules[name];},mod,mod.exports);
const root=()=>{const boundary:Node=mod.exports.renderQuestHomeSlot();assert.equal(boundary.type,"boundary");assert.equal(boundary.props.noop,true);return boundary.props.children.type(boundary.props.children.props);};
const render=()=>{const child=root();assert.ok(child);return child.type(child.props) as Node;};
function all(node:any,pred:(n:Node)=>boolean):Node[]{
    if(Array.isArray(node))return node.flatMap(x=>all(x,pred));
    if(!node||typeof node!=="object"||!node.props)return [];
    return [...(pred(node)?[node]:[]),...all(node.props.children,pred),...(node.type==="product-controls"?[...all(node.props.overall,pred),...all(node.props.actions,pred)]:[])];
}
function named(node:Node,name:string) {
    const buttons=all(node,n=>n.type==="button"&&(n.props.children===name||n.props["aria-label"]===name));
    assert.equal(buttons.length,1,name);
    return buttons[0].props;
}
function checks(node:Node){return all(node,n=>n.type==="input"&&n.props.type==="checkbox");}
function count(node:Node,name:string){return all(node,n=>n.props["aria-label"]===name).length;}
let ui=render();
assert.equal(count(ui,"Overall progress 50%"),1);
assert.equal(all(ui,n=>String(n.props.className??"").startsWith("quest-ui-home-summary-card ")).length,0);
assert.equal(all(ui,n=>n.props.className==="quest-ui-home-panel quest-ui-home-control-band").length,1);
assert.equal(all(ui,n=>n.type==="home-notice").length,0);
assert.equal(all(ui,n=>n.type==="graphics-control"||n.type==="event-log-control"||n.type==="reload-control"||n.type==="update-control"||n.type==="notification-control").length,0);
assert.equal(all(ui,n=>n.type==="strong"&&n.props.children==="1 / 2 completed").length,1);
named(ui,"Quest Home Settings").onClick();ui=render();
const themeGroup=all(ui,n=>n.props["aria-label"]==="Quest Home Theme Picker")[0];
assert.ok(themeGroup);
const themeCards=all(themeGroup,n=>n.type==="button");
assert.equal(themeCards.length,8);
assert.ok(named(ui,"Previous theme").onClick);
assert.ok(named(ui,"Next theme").onClick);
const cardsAccordion=all(ui,n=>n.type==="details").find(n=>all(n,x=>x.type==="summary").some(x=>all(x,y=>y.type==="span").some(y=>y.props.children==="Quest Cards")));
assert.ok(cardsAccordion);
assert.equal(all(cardsAccordion,n=>n.props.className==="quest-ui-home-density-grid").length,1);
assert.equal(all(cardsAccordion,n=>n.type==="input"&&n.props.role==="switch").length,5);
assert.equal(themeCards[0].props["aria-label"],"Default");
assert.equal(themeCards[0].props["aria-pressed"],true);
assert.equal(themeCards[0].props.disabled,false);
assert.deepEqual(themeCards.slice(1).map(n=>n.props["aria-label"]),["Liquid Glass","Obsidian","Sakura","Terminal","Origami","Christmas","Fireworks"].map(name=>name+" - Coming Soon"));
assert.ok(themeCards.slice(1).every(n=>n.props.disabled&&n.props["aria-pressed"]===false));
assert.equal(writes,0);
assert.deepEqual(all(ui,n=>n.type==="summary").map(n=>all(n,x=>x.type==="span")[0].props.children),["Layout & Visibility","Discord Promotions","Quest Cards","Behavior & Preferences"]);
assert.equal(all(ui,n=>n.type==="details").length,4);
assert.ok(all(ui,n=>n.type==="details").every(n=>n.props.open!==true),"all accordions start collapsed");
assert.equal(named(ui,"Apply").disabled,true);assert.ok(named(ui,"Cancel").onClick);
assert.equal(checks(ui).filter(n=>n.props.disabled).length,0);
checks(ui).find(n=>n.props["aria-label"]==="Quest Status Summary")!.props.onChange({currentTarget:{checked:false}});
ui=render();assert.equal(count(ui,"Overall progress 50%"),0);assert.equal(writes,0);
assert.equal(all(ui,n=>n.type==="button"&&n.props.children==="Apply").length,1);assert.equal(all(ui,n=>n.type==="button"&&n.props.children==="Cancel").length,1);
named(ui,"Cancel").onClick();ui=render();assert.equal(count(ui,"Quest Home settings preview"),0);assert.equal(count(ui,"Overall progress 50%"),1);assert.equal(writes,0);
assert.equal(count(render(),"Overall progress 50%"),1);assert.equal(writes,0);
named(render(),"Quest Home Settings").onClick();ui=render();checks(ui).find(n=>n.props["aria-label"]==="Quest Status Summary")!.props.onChange({currentTarget:{checked:false}});
named(render(),"Apply").onClick();assert.equal(writes,1);assert.equal(count(render(),"Overall progress 50%"),0);
assert.equal(count(render(),"Quest Home settings preview"),0);assert.equal(writes,1);
named(render(),"Quest Home Settings").onClick();ui=render();checks(ui).find(n=>n.props["aria-label"]==="Quest Home Integration")!.props.onChange({currentTarget:{checked:false}});
ui=render();assert.equal(count(ui,"Overall progress 50%"),0);assert.equal(writes,1);
const stale=named(ui,"Apply");const oldKey=root().key;session={accountId:"2",generation:2};assert.notEqual(root().key,oldKey);
stale.onClick();assert.equal(writes,1);
hookValue=null;assert.equal(count(render(),"Overall progress 50%"),1);
ignoredReady=false;assert.equal(count(render(),"Overall progress unavailable"),1);ignoredReady=true;
named(render(),"Quest Home Settings").onClick();checks(render()).find(n=>n.props["aria-label"]==="Quest Home Integration")!.props.onChange({currentTarget:{checked:false}});
named(render(),"Apply").onClick();assert.equal(writes,2);assert.equal(root(),null);
raw="{invalid";assert.equal(root(),null);
raw="{}";hookValue=null;named(render(),"Quest Home Settings").onClick();ui=render();
const preset=all(ui,n=>n.type==="button"&&n.props["aria-label"]==="Custom")[0];assert.equal(preset.props["aria-pressed"],true);
named(ui,"Minimal").onClick();ui=render();assert.equal(count(ui,"Overall progress 50%"),0);
assert.equal(writes,2);named(ui,"Close settings").onClick();assert.equal(count(render(),"Overall progress 50%"),1);
named(render(),"Quest Home Settings").onClick();named(render(),"Farming").onClick();
named(render(),"Apply").onClick();assert.equal(writes,3);assert.equal(logic.readHomePreferences(raw,"2").value.preset,"farming");
console.log("Quest Home native patch fixture, actual slot Apply/Cancel, locked themes, stale draft and fallback PASS");

raw="{}";hookValue=null;ui=render();assert.equal(all(ui,n=>n.type==="batch-controls").length,1);
named(ui,"Quest Home Settings").onClick();assert.equal(all(render(),n=>n.type==="batch-controls")[0].props.unavailable,false);
checks(render()).find(n=>n.props["aria-label"]==="Quest Status Summary")!.props.onChange({currentTarget:{checked:false}});
assert.equal(all(render(),n=>n.type==="batch-controls")[0].props.unavailable,true);

const search=jsx("search",{query:"",onChange:()=>{},onClear:()=>{}});
const balance=jsx("balance",{analyticsPage:1,cardAlignment:2,ctaOnClick:()=>{}});
const header=jsx("header",{endContent:jsx("end",{direction:"horizontal",children:[search,balance]})});
const moved=mod.exports.splitHomeHeader(header);
assert.equal(moved.search,search);
assert.equal(moved.header.props.endContent.props.children,balance);
assert.deepEqual(header.props.endContent.props.children,[search,balance]);
const unknown=jsx("header",{endContent:jsx("end",{children:[jsx("unknown",{}),balance]})});
assert.equal(mod.exports.splitHomeHeader(unknown).header,unknown);
const nativeProps={header,banner:jsx("banner",{}),children:[mod.exports.renderQuestHomeSlot(),jsx("native-card-list",{})]};
const wrapped=mod.exports.renderQuestHomeLayout("native-layout",nativeProps);
const fallback=wrapped.props.fallback({wrappedProps:wrapped.props.wrappedProps});
assert.equal(fallback.type,"native-layout");
assert.deepEqual(fallback.props.children,[nativeProps.children[1]]);
assert.equal(fallback.props.header,header);
assert.equal(fallback.props.banner,nativeProps.banner);

raw="{}";hookValue=null;
const beforeToggleWrites=writes;
const current=logic.readHomePreferences(raw,session.accountId).value;
const toggleNode=mod.exports.HomeSettingsTrigger({session,editing:false,onToggle:()=>{}});
assert.equal(toggleNode.props["aria-expanded"],false);
assert.equal(toggleNode.props.className,"quest-ui-home-quick-toggle");
assert.equal(toggleNode.props.title,"Quest Home Settings");
const gearNode=Array.isArray(toggleNode.props.children)?toggleNode.props.children[0]:toggleNode.props.children;
const gearGlyph=gearNode.type(gearNode.props);
assert.equal(gearGlyph.type,"svg");
assert.equal(gearGlyph.props.fill,"none");
assert.equal(gearGlyph.props.stroke,"currentColor");
assert.equal(gearGlyph.props.viewBox,"0 0 24 24");
assert.equal(gearGlyph.props.children.type,"g");
assert.equal(gearGlyph.props.children.props.children[1].type,"circle");
const injected=mod.exports.addHomeHeaderToggle(header,toggleNode);
assert.deepEqual(injected.props.endContent.props.children,[search,toggleNode,balance]);
assert.deepEqual(header.props.endContent.props.children,[search,balance]);
const movedToggle=mod.exports.addHomeHeaderToggle(moved.header,toggleNode);
assert.deepEqual(movedToggle.props.endContent.props.children,[toggleNode,balance]);
const peer=jsx("message-logger",{});
const withPeer=jsx("header",{endContent:jsx("end",{direction:"horizontal",children:[false,peer,balance]})});
assert.deepEqual(mod.exports.addHomeHeaderToggle(withPeer,toggleNode).props.endContent.props.children,[false,peer,toggleNode,balance]);
const afterBalance=jsx("header",{endContent:jsx("end",{direction:"horizontal",children:[balance,peer]})});
assert.deepEqual(mod.exports.addHomeHeaderToggle(afterBalance,toggleNode).props.endContent.props.children,[toggleNode,balance,peer]);
assert.deepEqual(mod.exports.addHomeHeaderToggle(unknown,toggleNode).props.endContent.props.children,[toggleNode,unknown.props.endContent]);
assert.equal(mod.exports.addHomeHeaderToggle(null,toggleNode),null);
function renderLayout():Node {
    const boundary=mod.exports.renderQuestHomeLayout("native-layout",nativeProps);
    const component=boundary.props.children.type(boundary.props.children.props);
    layoutHookIndex=0;
    let page:Node;
    try { page=component.type(component.props); } finally { layoutHookIndex=-1; }
    layoutContextValue=page.type==="provider"?page.props.value:null;
    return page;
}
function nativePage(page:Node):Node {
    return page.type==="provider"?page.props.children.props.children[0].props.children:page;
}
function headerButton(page:Node) {
    const siblings=nativePage(page).props.header.props.endContent.props.children;
    const candidates=(node:Node)=>all(node,n=>n.type===mod.exports.HomeSettingsTrigger||n.props?.trigger?.type===mod.exports.HomeSettingsTrigger);
    const wrapper=siblings.find((node:Node)=>candidates(node).length>0);
    assert.ok(wrapper);
    assert.equal(siblings[siblings.indexOf(wrapper)+1],balance);
    const item=candidates(wrapper)[0];
    const trigger=item.props.trigger??item;
    return trigger.type(trigger.props).props;
}
let page=renderLayout();
const headerChildren=nativePage(page).props.header.props.endContent.props.children;
assert.equal(all(headerChildren,n=>n.type==="preview-feature-badge").length,1);
const headerIsland=all(headerChildren,n=>!!n.props?.trigger)[0];
assert.ok(headerIsland);
const island=headerIsland.type(headerIsland.props);
assert.equal(all(island,n=>["reload-control","update-control","event-log-control","notification-control"].includes(n.type)).length,4);
assert.equal(all(island,n=>n.type==="select").length,0);
assert.equal(all(island,n=>["reload-control","update-control","event-log-control","notification-control"].includes(n.type)&&n.props.homeReveal).length,4);
let selectedNative:any=null,selectedFilter:any=null;
const nativeTabs=jsx("header",{selectedTab:"all-native",onSelectTab:(id:any)=>{selectedNative=id;},tabs:[{id:"all-native",label:"All Quests"},{id:"claimed-native",label:"Claimed Quests"}]});
const nativeScope={allTab:true,allTabId:"all-native",claimedTabId:"claimed-native",searchActive:false,matchingQuestIds:null,useNativeSections:null};
const extended=mod.exports.extendHomeTabs(nativeTabs,nativeScope,"all",(status:any)=>{selectedFilter=status;});
assert.deepEqual(extended.props.tabs.map((tab:any)=>tab.label),["All","Available","Started","Claimable","Claimed","Expired","Ignored"]);
const counted=mod.exports.extendHomeTabs(nativeTabs,nativeScope,"all",()=>{},logic.homeStatusCounts(modules["../quests/data"].useQuestSnapshot(),new Set(["b"])));
assert.deepEqual(counted.props.tabs.map((tab:any)=>tab.label),["All (1)","Available (0)","Started (0)","Claimable (1)","Claimed (0)","Expired (0)","Ignored (1)"]);
assert.deepEqual(counted.props.tabs.map((tab:any)=>tab.id),extended.props.tabs.map((tab:any)=>tab.id));
assert.equal(counted.props.selectedTab,extended.props.selectedTab);
const historyCounts={...logic.homeStatusCounts(modules["../quests/data"].useQuestSnapshot(),new Set(["b"])),claimed:3};
const historyTabs=mod.exports.extendHomeTabs(nativeTabs,nativeScope,"all",()=>{},historyCounts);
assert.equal(historyTabs.props.tabs[4].label,"Claimed (3)");
assert.equal(historyTabs.props.tabs[0].label,"All (1)");
assert.equal(historyTabs.props.tabs[4].id,"claimed-native");
const pendingHistory=mod.exports.extendHomeTabs(nativeTabs,nativeScope,"all",()=>{},{...historyCounts,claimed:undefined});
assert.equal(pendingHistory.props.tabs[4].label,"Claimed");
const bridgeSource=readFileSync(new URL("../../src/questHome/HomeClaimedHistory.tsx",import.meta.url),"utf8");
const bridgeCode=ts.transpileModule(bridgeSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const bridge={exports:{} as any};
let nativeHistory: any={claimedQuests:[{id:"old-1"},{id:"old-2"},{id:"old-3"}],isFetchingClaimedQuests:false};
let bridgeOwner=session;
const reportedCounts:(number|undefined)[]=[];
const bridgeModules:Record<string,any>={"@webpack":{findByCodeLazy:(...anchors:string[])=>{assert.deepEqual(anchors,[".claimedQuests.values()",".isFetchingClaimedQuests"]);return ()=>nativeHistory;}},"@webpack/common":{useEffect:(fn:()=>void)=>fn()},"../plugin/accountSession":{isCurrentAccountSession:(owner:unknown)=>owner===bridgeOwner},"./logic":logic};
new Function("require","module","exports",bridgeCode)((name:string)=>{assert.ok(Object.hasOwn(bridgeModules,name),name);return bridgeModules[name];},bridge,bridge.exports);
const bridgeProps={session,onCount:(n:number|undefined)=>reportedCounts.push(n)};
bridge.exports.HomeClaimedHistory(bridgeProps);
nativeHistory={claimedQuests:[],isFetchingClaimedQuests:true};bridge.exports.HomeClaimedHistory(bridgeProps);
nativeHistory={claimedQuests:[],isFetchingClaimedQuests:false};bridge.exports.HomeClaimedHistory(bridgeProps);
bridgeOwner={accountId:"2",generation:2};bridge.exports.HomeClaimedHistory(bridgeProps);
assert.deepEqual(reportedCounts,[3,undefined,0]);
extended.props.onSelectTab("questui-home-status-available");assert.equal(selectedFilter,"available");assert.equal(selectedNative,null);
extended.props.onSelectTab("claimed-native");assert.equal(selectedFilter,"claimed");assert.equal(selectedNative,"claimed-native");
assert.equal(mod.exports.extendHomeTabs(jsx("header",{tabs:[{}]}),nativeScope,"all",()=>{}),null);
layoutHooks[2]="available";page=renderLayout();
assert.equal(page.props.value.statusFilter,"available");
assert.equal(all(render(),n=>n.type==="batch-controls")[0].props.quests.length,1);
layoutHooks[2]="all";page=renderLayout();
assert.equal(headerButton(page)["aria-expanded"],false);
headerButton(page).onClick();
page=renderLayout();
assert.equal(headerButton(page)["aria-expanded"],true);
assert.equal(count(render(),"Quest Home settings preview"),1);
assert.equal(writes,beforeToggleWrites);
checks(render()).find(n=>n.props["aria-label"]==="Quest Home Integration")!.props.onChange({currentTarget:{checked:false}});
page=renderLayout();
assert.equal(count(render(),"Overall progress 50%"),0);
headerButton(page).onClick();
page=renderLayout();
assert.equal(headerButton(page)["aria-expanded"],false);
assert.equal(logic.readHomePreferences(raw,session.accountId).value.enabled,true);
assert.equal(writes,beforeToggleWrites);
modules["./preferences"].saveHomePreferences(session,current,logic.editHomePreference(current,{enabled:false}));
const offPage=renderLayout();
assert.equal(offPage.type,"native-layout");
assert.deepEqual(offPage.props.children,[nativeProps.children[1]]);
assert.equal(offPage.props.banner,nativeProps.banner);
assert.equal(root(),null);
headerButton(offPage).onClick();
page=renderLayout();
assert.equal(headerButton(page)["aria-expanded"],true);
assert.equal(count(render(),"Quest Home settings preview"),1);
assert.equal(count(render(),"Overall progress 50%"),0);
assert.equal(writes,beforeToggleWrites+1);
checks(render()).find(n=>n.props["aria-label"]==="Quest Home Integration")!.props.onChange({currentTarget:{checked:true}});
page=renderLayout();
assert.equal(count(render(),"Overall progress 50%"),1);
named(render(),"Close settings").onClick();
assert.equal(renderLayout().type,"native-layout");
assert.equal(writes,beforeToggleWrites+1);
headerButton(renderLayout()).onClick();
renderLayout();
checks(render()).find(n=>n.props["aria-label"]==="Quest Home Integration")!.props.onChange({currentTarget:{checked:true}});
renderLayout();
named(render(),"Apply").onClick();
assert.equal(writes,beforeToggleWrites+2);
assert.equal(logic.readHomePreferences(raw,session.accountId).value.enabled,true);
const staleButton=headerButton(renderLayout());
session={accountId:"3",generation:3};
staleButton.onClick();
assert.equal(layoutHooks[0],null);
assert.equal(writes,beforeToggleWrites+2);
assert.equal(logic.readHomePreferences(raw,"3").value.enabled,true);
console.log("Quest Home settings trigger: drawer, native recovery, preview, Apply/Cancel and stale session PASS");
