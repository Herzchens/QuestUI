import assert from "node:assert/strict";
import { applyHomePreferences, DEFAULT_HOME_PREFERENCES, questHomeProgress, readHomePreferences, chooseHomePreset, editHomePreference, HOME_PRESETS } from "../../src/questHome/logic";
import type { HomeProgressQuest } from "../../src/questHome/logic";
const now=1000, future=2000;
const quest=(id:string,status:HomeProgressQuest["status"],expiresAt:number|null=future)=>({id,status,expiresAt});
const quests=[quest("a","available"),quest("b","available"),quest("c","available"),quest("d","available"),quest("e","in-progress"),quest("f","in-progress"),quest("g","in-progress"),quest("h","in-progress"),quest("i","claimable"),quest("j","claimed"),quest("k","available"),quest("l","in-progress"),quest("old","claimed",500),quest("unknown","claimed",null),quest("expired","expired"),quest("j","claimed")];
assert.deepEqual(questHomeProgress(quests,new Set(["k","l"]),now),{available:4,inProgress:4,claimable:1,claimed:1,ignored:2,total:10,completed:2,percent:20});
assert.equal(questHomeProgress([],new Set(),now).percent,null);
assert.equal(questHomeProgress([quest("a","available")],new Set(["a"]),now).percent,null);
assert.equal(questHomeProgress([quest("a","claimable")],new Set(),now).percent,100);
assert.equal(questHomeProgress([{...quest("preview","claimable"),rawQuest:{preview:true}},quest("real","available")],new Set(),now).percent,0);
assert.equal(questHomeProgress([{...quest("same","claimable"),rawQuest:{preview:true}},quest("same","available")],new Set(),now).total,1);
let session={accountId:"1",generation:1},raw="{}",writes=0,changeDuringRead=false;
const ports={capture:()=>session,read(){if(changeDuringRead){session={accountId:"2",generation:2};changeDuringRead=false;}return raw;},write(value:string){raw=value;writes++;}};
const original=readHomePreferences(raw,"1").value;
assert.equal(original.enabled,true);
const preview={...original,overall:false};
assert.equal(writes,0);
assert.equal(readHomePreferences(raw,"1").value.overall,true);
applyHomePreferences(ports,session,original,preview);
assert.equal(writes,1);assert.equal(readHomePreferences(raw,"1").value.overall,false);
assert.equal(readHomePreferences(raw,"2").value.overall,true);
const old=session;session={accountId:"2",generation:2};session={accountId:"1",generation:3};
assert.throws(()=>applyHomePreferences(ports,old,preview,original),/account changed/);
assert.throws(()=>applyHomePreferences(ports,session,original,preview),/settings changed/);
changeDuringRead=true;assert.throws(()=>applyHomePreferences(ports,session,preview,original),/account changed/);
assert.equal(writes,1);
assert.equal(readHomePreferences("{bad","1").ready,false);
assert.equal(readHomePreferences("{bad","1").value.enabled,false);
assert.equal(readHomePreferences(raw,null).ready,false);
applyHomePreferences(ports,session,DEFAULT_HOME_PREFERENCES,chooseHomePreset(DEFAULT_HOME_PREFERENCES,"native"));
assert.equal(readHomePreferences(raw,"2").value.enabled,false);
assert.equal(readHomePreferences(raw,"1").value.enabled,true);
console.log("Quest Home current progress, account isolation, stale draft, native fallback PASS");

for (const preset of HOME_PRESETS) {
    const next=chooseHomePreset(DEFAULT_HOME_PREFERENCES,preset);
    const persisted=JSON.stringify({"5":next});
    assert.deepEqual(readHomePreferences(persisted,"5"),{ready:true,value:next});
    assert.equal(next.enabled,preset!=="native");
}
assert.equal(chooseHomePreset(DEFAULT_HOME_PREFERENCES,"minimal").orion,false);
assert.equal(chooseHomePreset(DEFAULT_HOME_PREFERENCES,"farming").orion,true);
assert.equal(editHomePreference(chooseHomePreset(DEFAULT_HOME_PREFERENCES,"farming"),{overall:false}).preset,"custom");
assert.equal(readHomePreferences('{"5":{"enabled":true,"summary":false,"overall":true}}',"5").value.preset,"custom");
assert.equal(readHomePreferences('{"5":{"enabled":false,"summary":false,"overall":true}}',"5").value.preset,"native");
assert.equal(readHomePreferences(JSON.stringify({"5":{...chooseHomePreset(DEFAULT_HOME_PREFERENCES,"minimal"),orion:true}}),"5").ready,false);

import { homeScopeIds, homeBatchQuests } from "../../src/questHome/logic";
assert.deepEqual([...homeScopeIds({sections:[{questIds:["1","2"]},{questIds:["2","3"]}],isFetchingCurrentQuests:false},true)!],["1","2","3"]);
assert.equal(homeScopeIds({sections:[{questIds:["1"]}],isFetchingCurrentQuests:true},true),null);
assert.equal(homeScopeIds({sections:[{questIds:["1",{}]}],isFetchingCurrentQuests:false},true),null);
assert.equal(homeScopeIds(undefined),null);
assert.deepEqual([...homeScopeIds(new Set(["2"]))!],["2"]);
assert.deepEqual(homeBatchQuests([{id:"1",status:"available"},{id:"2",status:"claimable"},{id:"3",status:"available",rawQuest:{preview:true}},{id:"4",status:"claimed"},{id:"5",status:"available"}] as any,new Set(["1","2","3","4"])).map(q=>q.id),["1","2"]);
assert.deepEqual(homeBatchQuests([],null),[]);

import { homeStatusMatches, homeQuestState, homeStatusCounts, homeStatusLabel, homeNativeClaimedCount } from "../../src/questHome/logic";
assert.equal(homeStatusMatches({id:"1",status:"available"},"available",new Set()),true);
assert.equal(homeStatusMatches({id:"1",status:"available"},"available",new Set(["1"])),false);
assert.equal(homeStatusMatches({id:"1",status:"available"},"ignored",new Set(["1"])),true);
assert.equal(homeStatusMatches({id:"1",status:"available"},"all",new Set(["1"])),false);
assert.equal(homeStatusMatches({id:"1",status:"in-progress"},"all",new Set(["1"])),false);
assert.equal(homeStatusMatches({id:"1",status:"available"},"all",new Set()),true);
assert.equal(homeQuestState("expired",true),"expired");
assert.equal(homeQuestState("claimed",true),"claimed");
const countQuests = [
    {id:"1",status:"available"}, {id:"2",status:"in-progress"}, {id:"3",status:"claimable"},
    {id:"4",status:"claimed"}, {id:"5",status:"expired"}, {id:"6",status:"available"},
    {id:"7",status:"expired",rawQuest:{userStatus:{claimedAt:"2026-10-01"}}},
    {id:"8",status:"available",rawQuest:{preview:true}}, {id:"1",status:"available"}
] as any;
const counts = homeStatusCounts(countQuests,new Set(["6","5","4"]));
assert.deepEqual(counts,{all:6,available:1,"in-progress":1,claimable:1,claimed:2,expired:1,ignored:1});
assert.equal(homeStatusLabel("ignored",counts),"Ignored (1)");
assert.equal(homeStatusLabel("all"),"All");
assert.deepEqual(homeStatusCounts([],new Set()),{all:0,available:0,"in-progress":0,claimable:0,claimed:0,expired:0,ignored:0});
assert.equal(homeStatusCounts(countQuests,new Set()).all,7);
// Native claimed history can include campaigns absent from the live store.
assert.equal(homeNativeClaimedCount([{id:"old-1"},{id:"old-2"},{id:"old-3"}],false),3);
assert.equal(homeNativeClaimedCount([],true),undefined);
assert.equal(homeNativeClaimedCount([],false),0);
assert.equal(homeNativeClaimedCount(null,false),undefined);
assert.equal(homeNativeClaimedCount([],undefined),undefined);
assert.equal(homeNativeClaimedCount([{id:"old"}],true),1);
assert.equal(homeStatusLabel("claimed",{...counts,claimed:3}),"Claimed (3)");
assert.equal(homeStatusLabel("claimed",{...counts,claimed:undefined}),"Claimed");
assert.equal(homeStatusLabel("all",{...counts,claimed:3}),"All (6)");

import { homeCategoryQuestIds } from "../../src/questHome/logic";
const categoryCandidates=[{id:"1",rawQuest:{}},{id:"2",rawQuest:{}},{id:"3",rawQuest:{preview:true}},{id:"1",rawQuest:{}},{id:"bad",rawQuest:{}}] as any;
assert.deepEqual(homeCategoryQuestIds(categoryCandidates,null),["1","2"]);
assert.deepEqual(homeCategoryQuestIds(categoryCandidates,new Set(["2","3"])),["2"]);
assert.deepEqual(homeCategoryQuestIds(categoryCandidates,new Set()),[]);

import { homeCatalogueSelection, homeCatalogueState, DEFAULT_HOME_CATALOGUE_FILTERS } from "../../src/questHome/logic";
const historyQuest={id:"9",status:"expired",rawQuest:{userStatus:{claimedAt:"2026-10-01"}}} as any;
assert.equal(homeCatalogueState(historyQuest,new Set()),"claimed");
assert.equal(homeStatusMatches(historyQuest,"expired",new Set()),false);
const catalogue=[{id:"1",name:"Zeta",status:"available",tasks:[{type:"video"}],reward:{kind:"orbs"},rawQuest:{}},{id:"2",name:"Alpha",status:"available",tasks:[{type:"play"}],reward:{kind:"in-game"},rawQuest:{}},{id:"3",name:"Preview",status:"available",rawQuest:{preview:true}}] as any;
assert.deepEqual(homeCatalogueSelection(catalogue,{...DEFAULT_HOME_CATALOGUE_FILTERS,sort:"name-asc"}).map(q=>q.id),["2","1"]);
assert.deepEqual(homeCatalogueSelection(catalogue,{...DEFAULT_HOME_CATALOGUE_FILTERS,task:"video",reward:"orbs"}).map(q=>q.id),["1"]);
assert.deepEqual(homeCatalogueSelection(catalogue,{...DEFAULT_HOME_CATALOGUE_FILTERS,task:"video",reward:"in-game"}),[]);

import { questConfiguredTaskTypes } from "../../src/quests/model";
import { homeTileTaskLabel } from "../../src/questHome/logic";
assert.equal(homeTileTaskLabel(questConfiguredTaskTypes({config:{taskConfigV2:{tasks:{PLAY_ACTIVITY:{}}}}})),"Activity");
assert.equal(homeTileTaskLabel(questConfiguredTaskTypes({config:{taskConfig:{tasks:new Map([["PLAY_ON_DESKTOP",{}]])}}})),"Playing");
assert.equal(homeTileTaskLabel(questConfiguredTaskTypes({config:{taskConfigV2:{tasks:{WATCH_VIDEO:{},PLAY_ON_DESKTOP:{}}}}})),"Multiple tasks");
assert.equal(homeTileTaskLabel(questConfiguredTaskTypes({config:{taskConfigV2:{tasks:{STREAM_ON_DESKTOP:{}}},taskConfig:{tasks:{WATCH_VIDEO:{}}}}})),"Streaming");
assert.equal(homeTileTaskLabel(questConfiguredTaskTypes({})),"Quest");

import { homeOrionLabel, isNativeHomeFilterLabel, isNativeHomeSortLabel } from "../../src/questHome/presentationLogic";
import { orionQuestTagState } from "../../src/orion/controls";
assert.equal(homeOrionLabel(orionQuestTagState({running:true,quests:{"1":"queued"}},"1")),"Waiting");
assert.equal(homeOrionLabel(orionQuestTagState({running:true,quests:{"1":"running"}},"1")),"Started");
assert.equal(homeOrionLabel(orionQuestTagState({running:false,quests:{"1":"running"}},"1")),"Stopped");
assert.equal(homeOrionLabel(orionQuestTagState({running:true,quests:{"1":"paused"}},"1")),"Paused");
assert.equal(homeOrionLabel(orionQuestTagState(null,"1")),null);
assert.equal(isNativeHomeFilterLabel("Filters (2)"),true);
assert.equal(isNativeHomeFilterLabel("Filter by task"),false);
assert.equal(isNativeHomeSortLabel("Suggested"),true);
assert.equal(isNativeHomeSortLabel("View Reward"),false);

import { isHomeFeaturedLabel } from "../../src/questHome/presentationLogic";
assert.equal(isHomeFeaturedLabel("FEATURED"),true);
assert.equal(isHomeFeaturedLabel(" featured "),true);
assert.equal(isHomeFeaturedLabel("Featured Quests"),false);
assert.equal(isHomeFeaturedLabel("View Featured Reward"),false);

import { DEFAULT_HOME_DISPLAY_FILTERS, homeDisplayFilterCount } from "../../src/questHome/logic";
const displayFixture={...DEFAULT_HOME_DISPLAY_FILTERS,dashboardShowVideo:false,dashboardShowIgnored:false};
assert.equal(homeDisplayFilterCount(displayFixture),2);
const displayQuests=[{id:"1",name:"One",status:"available",tasks:[{type:"play"}],rawQuest:{}},{id:"2",name:"Two",status:"available",tasks:[{type:"video"}],rawQuest:{}},{id:"3",name:"Three",status:"available",tasks:[{type:"play"}],rawQuest:{}}] as any;
assert.deepEqual(homeCatalogueSelection(displayQuests,{...DEFAULT_HOME_CATALOGUE_FILTERS,display:displayFixture},new Set(["3"])).map(q=>q.id),["1"]);

assert.equal(readHomePreferences(JSON.stringify({"5":{...DEFAULT_HOME_PREFERENCES,density:"compact"}}),"5").value.density,"compact");
assert.equal(readHomePreferences(JSON.stringify({"5":{...DEFAULT_HOME_PREFERENCES,density:"invalid"}}),"5").ready,false);

assert.equal(DEFAULT_HOME_PREFERENCES.density,"compact");
const legacyFocus={...chooseHomePreset(DEFAULT_HOME_PREFERENCES,"farming"),preset:"focus",density:"comfortable",orion:false,batch:false};
assert.equal(readHomePreferences(JSON.stringify({"5":legacyFocus}),"5").ready,true);
assert.equal(readHomePreferences(JSON.stringify({"5":legacyFocus}),"5").value.density,"comfortable");

const cardPrefs=editHomePreference(DEFAULT_HOME_PREFERENCES,{cardTint:false,taskBadge:false,orionBadge:true});
assert.equal(readHomePreferences(JSON.stringify({"5":cardPrefs}),"5").value.cardTint,false);
assert.equal(readHomePreferences(JSON.stringify({"5":cardPrefs}),"5").value.taskBadge,false);
assert.equal(readHomePreferences(JSON.stringify({"5":{...cardPrefs,cardTint:"no"}}),"5").ready,false);
assert.equal(chooseHomePreset(cardPrefs,"farming").cardTint,false);

assert.equal(readHomePreferences(JSON.stringify({"5":legacyFocus}),"5").value.preset,"custom");
assert.equal(HOME_PRESETS.length,4);
const less=editHomePreference(DEFAULT_HOME_PREFERENCES,{hideNitroUpsell:true,lessClutter:true});
assert.equal(readHomePreferences(JSON.stringify({"5":less}),"5").value.lessClutter,true);
assert.equal(chooseHomePreset(less,"farming").hideNitroUpsell,true);
import { isHomeNitroUpsellLabel, isHomeOverflowMenuLabel } from "../../src/questHome/presentationLogic";
assert.equal(isHomeNitroUpsellLabel("Unlock 1.2x"),true);
assert.equal(isHomeNitroUpsellLabel("Claim Reward"),false);
assert.equal(isHomeOverflowMenuLabel("More Options"),true);
assert.equal(isHomeOverflowMenuLabel("Learn More"),false);

import { homeExecutionProgress, homePrimaryAction, isHomeSecondaryAction, homeCampaignActionLabel, isHomeNativeAcceptControl } from "../../src/questHome/presentationLogic";
const suggestedQuests = [
    {id:"expired",name:"Expired",status:"expired",expiresAt:1},
    {id:"later",name:"Later",status:"available",expiresAt:90},
    {id:"running",name:"Running",status:"in-progress",expiresAt:5},
    {id:"soon",name:"Soon",status:"available",expiresAt:30},
    {id:"claim",name:"Claim",status:"claimable",expiresAt:10},
    {id:"claimed",name:"Claimed",status:"claimed",expiresAt:2},
    {id:"ignored",name:"Ignored",status:"available",expiresAt:100}
] as any;
assert.deepEqual(homeCatalogueSelection(suggestedQuests,DEFAULT_HOME_CATALOGUE_FILTERS,new Set(["ignored"])).map(q=>q.id),["soon","later","running","claim","ignored","claimed","expired"]);
assert.equal(homePrimaryAction("available","Watching",["Learn More","Watch 30s+"]),1);
assert.equal(homePrimaryAction("available","Watching",["Start Video Quest"]),0);
assert.equal(homePrimaryAction("in-progress","Watching",["Learn More","Watch 30s+"]),1);
assert.equal(homePrimaryAction("claimed","Watching",["See Code"]),0);
assert.equal(homePrimaryAction("in-progress","Multiple tasks",["Learn More","Launch Activity"]),1);
assert.equal(isHomeNativeAcceptControl("Watching","Watch 30s+"),true);
assert.equal(isHomeNativeAcceptControl("Activity","Launch Activity"),true);
assert.equal(isHomeNativeAcceptControl("Playing","Learn More"),false);
for (const text of ["Learn More","Download","Download Now","Play Now","Get Tickets"]) assert.equal(isHomeSecondaryAction("available",text),true);
assert.equal(isHomeSecondaryAction("in-progress","Discover the Game","Discover the Game"),true);
assert.equal(isHomeSecondaryAction("available","Select a platform"),false);
for (const text of ["Accept Quest","See Code","Claim Reward","View Reward","Launch Activity","Watch 30s+"]) assert.equal(isHomeSecondaryAction("in-progress",text,text),false);
assert.equal(homeCampaignActionLabel("  Discover the Game  "),"Discover the Game");
assert.equal(homeCampaignActionLabel("a".repeat(161)),undefined);
assert.equal(homePrimaryAction("claimable","Watching",["Play Now","Claim Reward"]),1);
assert.equal(homePrimaryAction("claimable","Activity",["Launch Quest","Claim Reward"]),1);
assert.equal(homePrimaryAction("in-progress","Activity",["Get Tickets","Launch Quest"]),1);
assert.equal(homePrimaryAction("in-progress","Activity",["Launch Activity"]),0);
assert.equal(homePrimaryAction("in-progress","Watching",["Watch Video"]),0);
assert.equal(homePrimaryAction("claimed","Watching",["View Code"]),0);
assert.equal(homePrimaryAction("available","Activity",["Accept Quest","Launch Quest"]),0);
assert.equal(homePrimaryAction("available","Playing",["Select a platform"]),-1);
assert.equal(homePrimaryAction("claimed","Playing",["Learn More","View Reward"]),1);
assert.equal(homePrimaryAction("in-progress","Playing",["Download","Play Now"]),-1);
assert.equal(isHomeOverflowMenuLabel("More"),true);
assert.equal(isHomeOverflowMenuLabel("More Options for Firefox"),true);
assert.equal(isHomeOverflowMenuLabel("Learn More"),false);

import { homeHiddenPromotionMask, homePromotionProps, homePanelSurface, homeProfileBadges } from "../../src/questHome/promotionPolicy";
const promoPref=editHomePreference(DEFAULT_HOME_PREFERENCES,{friendsListPromo:false,membersListPromo:false,accountPanelPromo:false,accountPanelProgress:false,profileQuestBadges:false});
assert.equal(homeHiddenPromotionMask(promoPref),31);
assert.equal(homeHiddenPromotionMask(chooseHomePreset(promoPref,"native")),0);
assert.equal(homeHiddenPromotionMask(chooseHomePreset(promoPref,"minimal")),31);
assert.equal(homeHiddenPromotionMask(readHomePreferences(JSON.stringify({"1":promoPref}),"2").value),0);
assert.equal(homeHiddenPromotionMask(readHomePreferences(JSON.stringify({"1":promoPref}),"1").value),31);
assert.equal(readHomePreferences(JSON.stringify({"1":{...promoPref,membersListPromo:"false"}}),"1").ready,false);
const member={hasQuest:true,unrelated:7};
assert.equal(homePromotionProps(member,"membersListPromo",false),member);
assert.deepEqual(homePromotionProps(member,"membersListPromo",true),{hasQuest:false,unrelated:7});
assert.equal(member.hasQuest,true);
const friend={quest:{id:"1"},party:"untouched"};
assert.deepEqual(homePromotionProps(friend,"friendsListPromo",true),{quest:null,party:"untouched"});
assert.equal(homePanelSurface({type:1,quest:{id:"1",userStatus:null}},1),"accountPanelPromo");
assert.equal(homePanelSurface({type:1,quest:{id:"1",userStatus:{enrolledAt:"now"}}},1),"accountPanelProgress");
assert.equal(homePanelSurface({type:1,quest:{id:"1",userStatus:{claimedAt:"now"}}},1),null);
assert.equal(homePanelSurface({type:2,quest:{id:"1"}},1),null);
assert.equal(homePanelSurface({type:1},1),null);
const badges=[{id:"quest_completed"},{id:"orb_profile_badge"},{id:"other"}];
assert.deepEqual(homeProfileBadges(badges,true),[{id:"other"}]);
assert.equal(homeProfileBadges(badges,false),badges);
assert.equal(badges.length,3);

import { homeFeaturedIds, partitionHomeCatalogue, homeCatalogueGroups, homeCatalogueDisplayIds } from "../../src/questHome/logic";
const sectionFixture={isFetchingCurrentQuests:false,questUIFeaturedSectionId:7,sections:[{identifier:7,questIds:["1","2","2"]},{identifier:8,questIds:["2","3"]}]};
assert.deepEqual([...homeFeaturedIds(sectionFixture)!],["1","2"]);
assert.deepEqual(partitionHomeCatalogue(["3","2","1","2","4"],homeFeaturedIds(sectionFixture)),{featured:["2","1"],regular:["3","4"]});
assert.deepEqual(partitionHomeCatalogue(["3","2","1"],null),{featured:[],regular:["3","2","1"]});
assert.equal(homeFeaturedIds({...sectionFixture,isFetchingCurrentQuests:true}),null);
assert.equal(homeFeaturedIds({...sectionFixture,questUIFeaturedSectionId:undefined}),null);
assert.equal(homeFeaturedIds({...sectionFixture,sections:[{identifier:7,questIds:["x"]}]}),null);
assert.equal(readHomePreferences(JSON.stringify({"1":{...DEFAULT_HOME_PREFERENCES,featuredSection:"yes"}}),"1").ready,false);
assert.equal(readHomePreferences(JSON.stringify({"1":editHomePreference(DEFAULT_HOME_PREFERENCES,{featuredSection:true})}),"1").value.featuredSection,true);

const legacySaved=JSON.stringify({"7":{...DEFAULT_HOME_PREFERENCES,summary:false,versions:false}});
const legacyRead=readHomePreferences(legacySaved,"7");
assert.equal(legacyRead.ready,true);
assert.equal(legacyRead.value.overall,true);
assert.equal(Object.hasOwn(legacyRead.value,"summary"),false);
assert.equal(Object.hasOwn(legacyRead.value,"versions"),false);
assert.equal(readHomePreferences(legacySaved,"7").value,legacyRead.value);
assert.equal(Object.isFrozen(legacyRead.value),true);
assert.equal(readHomePreferences(JSON.stringify({"7":{...DEFAULT_HOME_PREFERENCES,membersListPromo:null}}),"7").ready,false);
assert.equal(readHomePreferences(JSON.stringify({"7":{...DEFAULT_HOME_PREFERENCES,density:null}}),"7").ready,false);
const fullAccounts=Object.fromEntries(Array.from({length:128},(_,j)=>[String(j+1),j%2?promoPref:DEFAULT_HOME_PREFERENCES]));
const fullRaw=JSON.stringify(fullAccounts);
assert.ok(fullRaw.length<=65536);
for(let j=0;j<128;j++) assert.equal(homeHiddenPromotionMask(readHomePreferences(fullRaw,String(j+1)).value),j%2?31:0);
assert.equal(readHomePreferences(JSON.stringify({...fullAccounts,"129":DEFAULT_HOME_PREFERENCES}),"1").ready,false);
assert.equal(readHomePreferences(" ".repeat(65537),"1").ready,false);
const ids10k=Array.from({length:10000},(_,j)=>String(j+1));
assert.equal(homeScopeIds(ids10k)?.size,10000);
assert.equal(homeScopeIds([...ids10k,"10001"]),null);
assert.equal(partitionHomeCatalogue(ids10k,new Set(ids10k.filter((_,j)=>j%2===0))).featured.length,5000);
console.log("Quest Home bounded preference/cache and large catalogue stress - PASS");

// Featured only partitions the display. Native sections exclude historical
// campaigns, but All must show the claimed/expired entries in the live store.
{
    const items = [
        {id:"1",name:"Soon",status:"available",expiresAt:10},
        {id:"2",name:"Later",status:"available",expiresAt:20},
        {id:"3",name:"Featured reward",status:"claimed",expiresAt:30},
        {id:"4",name:"Reward",status:"claimed",expiresAt:40},
        {id:"5",name:"Expired",status:"expired",expiresAt:1},
        {id:"6",name:"Not in current scope",status:"available",expiresAt:50},
        {id:"7",name:"Preview",status:"expired",rawQuest:{preview:true}}
    ] as any;
    const featured = new Set(["2","3"]);
    const native = new Set(["1","2","3"]);
    const ignored = new Set<string>();
    const ids = () => homeCatalogueDisplayIds(items,"all",native,false,ignored);
    assert.deepEqual(ids(),["1","2","3","4","5"]);
    const all = () => homeCatalogueGroups(ids(),"all",featured);
    assert.deepEqual(all(),[
        {key:"featured",heading:"Featured Quests",ids:["2","3"]},
        {key:"catalogue",heading:"Other Quests",ids:["1","4","5"]}
    ]);
    assert.deepEqual(homeCatalogueGroups(["1","2"],"available",featured),[{key:"catalogue",heading:"Available Quests",ids:["1","2"]}]);
    assert.deepEqual(all(),homeCatalogueGroups(ids(),"all",featured));
    assert.deepEqual(homeCatalogueGroups(ids(),"all",null),[{key:"catalogue",heading:"All Quests",ids:["1","2","3","4","5"]}]);
    assert.deepEqual(homeCatalogueDisplayIds(items,"all",native,true,ignored),["1","2","3"]);
    assert.deepEqual(homeCatalogueDisplayIds(items,"available",native,false,ignored),["1","2","3"]);
    assert.deepEqual(homeCatalogueDisplayIds(items,"expired",new Set(["5"]),true,ignored),["5"]);
    assert.deepEqual(homeBatchQuests(items,native).map(q=>q.id),["1","2"]);
    assert.deepEqual(homeCatalogueGroups([],"all",featured),[]);
}

assert.equal(isHomeSecondaryAction("in-progress","Quest Accepted"),true);
assert.equal(isHomeSecondaryAction("available","Quest Accepted"),false);
assert.equal(isHomeSecondaryAction("in-progress","Accept Quest"),false);
{
    const task={key:"PLAY_ON_DESKTOP",type:"play" as const,current:72,target:900,hasProgress:true,applicationId:null};
    assert.deepEqual(homeExecutionProgress(task,"started",72,false),{label:"Executing",time:"01:12 / 15:00"});
    assert.deepEqual(homeExecutionProgress(task,"paused",61,false),{label:"Paused",time:"01:01 / 15:00"});
    assert.deepEqual(homeExecutionProgress(task,"waiting",0,false),{label:"Waiting",time:"00:00 / 15:00"});
    assert.equal(homeExecutionProgress({...task,type:"video"},null,72,true),null);
    assert.equal(homeExecutionProgress({...task,type:"activity"},"started",72,true),null);
    assert.equal(homeExecutionProgress(task,"started",72,false,true),null);
}

// The test reader stands in for Discord's native localized message catalogue.
import { createHomeNativeLabelMatcher } from "../../src/questHome/nativeLabels";
const germanMessages: Record<string, string> = { Jt6u7B: "Empfohlen", kUQLMJ: "Quest annehmen", cfY4PE: "Belohnung abholen", vTgCWx: "Belohnung anzeigen", DEoVWZ: "Weitere Optionen", gBfXPZ: "Vorgeschlagen", LLLLPD: "Mehr erfahren", "9KoPyB": "Quest angenommen" };
const german = createHomeNativeLabelMatcher((hash, values) => {
    if (hash === "CEfkXl") return "Filter: " + values?.numSelectedFilters;
    if (hash === "lPlIMo") return "Sortieren nach: " + values?.selected;
    if (hash === "G+mKoo") return "Schalte " + new Intl.NumberFormat("de-DE").format(Number(values?.bonusOrbMultiplier)) + "× frei";
    return germanMessages[hash];
});
assert.equal(isNativeHomeFilterLabel("Filter: 2", german), true);
assert.equal(isNativeHomeSortLabel("Sortieren nach: Vorgeschlagen", german), true);
assert.equal(isHomeFeaturedLabel("Empfohlen", german), true);
assert.equal(isHomeOverflowMenuLabel("Weitere Optionen", german), true);
assert.equal(isHomeNitroUpsellLabel("Schalte 1,2× frei", german), true);
assert.equal(isHomeNitroUpsellLabel("Schalte eine Belohnung frei", german), false);
assert.equal(homePrimaryAction("available", "Watching", ["Mehr erfahren", "Quest annehmen"], german), 1);
assert.equal(homePrimaryAction("claimable", "Playing", ["Mehr erfahren", "Belohnung abholen"], german), 1);
assert.equal(homePrimaryAction("claimed", "Playing", ["Belohnung anzeigen"], german), 0);
assert.equal(isHomeNativeAcceptControl("Watching", "Quest annehmen", german), true);
assert.equal(isHomeSecondaryAction("available", "Quest annehmen", "Quest annehmen", german), false);
assert.equal(isHomeSecondaryAction("available", "Mehr erfahren", null, german), true);
assert.equal(isHomeSecondaryAction("in-progress", "Quest angenommen", null, german), true);
