import { HERO_NPCS, findHero } from './character-data.js';
import { adjustNpcGrudge } from './world-sim/npcs.js';
import { transferProvenanceToNpc, claimBagProvenance } from './gear-provenance.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { findCity } from '../core/world-data.js';
import { appraisalLevelForPoints, appraisalPointsOf, countRevealedCurios, countSelfAppraisedItems, countUnderstoodRelics } from './item-appraisal.js';

export const CRAFT_DISCIPLINES = Object.freeze(['forging', 'alchemy', 'talisman', 'cooking', 'appraisal']);
const CRAFT_DISCIPLINE_LABELS_VI = Object.freeze({ forging: 'Rèn Khí', alchemy: 'Luyện Đan', talisman: 'Chế Phù', cooking: 'Linh Thiện', appraisal: 'Giám Bảo' });
/** Read-only Vietnamese profession label; unknown keys fall back to the raw key. */
export function getCraftDisciplineLabelVi(discipline) { return CRAFT_DISCIPLINE_LABELS_VI[discipline] ?? String(discipline ?? ''); }
/** Item each discipline's patron asks for; appraisal patrons bring a dusty bundle (curio 115) to be read. */
const REQUEST_ITEM_IDS = Object.freeze({ forging: 36, alchemy: 45, talisman: 39, cooking: 60, appraisal: 115 });
export const CRAFT_STANDING_TIERS = Object.freeze([
  Object.freeze({ minScore: 0, titleVi: 'Vô Danh', feeDiscountPct: 0, rewardMult: 1, vipAuctionAccess: false }),
  Object.freeze({ minScore: 20, titleVi: 'Khắc Ấn Sư', feeDiscountPct: 5, rewardMult: 1.1, vipAuctionAccess: false }),
  Object.freeze({ minScore: 45, titleVi: 'Danh Sư', feeDiscountPct: 10, rewardMult: 1.25, vipAuctionAccess: false }),
  Object.freeze({ minScore: 70, titleVi: 'Tông Sư', feeDiscountPct: 15, rewardMult: 1.45, vipAuctionAccess: true }),
  Object.freeze({ minScore: 90, titleVi: 'Vạn Cổ Đan Khí Tông', feeDiscountPct: 22, rewardMult: 1.7, vipAuctionAccess: true }),
]);
export const DEMONIC_FACTION_IDS = Object.freeze([3, 6]);
export const MAX_ACTIVE_REQUESTS = 2, MAX_PENDING_REQUESTS = 3, MAX_SEEKING_HEROES = 3;
export const NPC_REQUEST_COOLDOWN_DAYS = 30, RARE_REQUEST_COOLDOWN_DAYS = 10;
const day = s => Math.max(0, Math.trunc(Number(s.clock?.dayIndex) || 0));
const n = v => Number.isFinite(Number(v)) ? Number(v) : 0;
function creditCraftReward(state, amount, code, desc) {
  if (Number.isFinite(Number(state.ledger?.liquid)) && Array.isArray(state.ledger?.entries)) {
    return payLiquid(state, amount, code, desc, 'craft_renown');
  }
  state.ledger ??= {};
  state.ledger.cash = n(state.ledger.cash) + amount;
}
function debitCraftFee(state, amount, code, desc) {
  if (Number.isFinite(Number(state.ledger?.liquid)) && Array.isArray(state.ledger?.entries)) {
    return chargeLiquid(state, amount, code, desc, 'craft_renown');
  }
  state.ledger ??= {};
  state.ledger.cash = n(state.ledger.cash) - amount;
}
export function ensureCraftRenownState(state) {
  state.player ??= {};
  const c = state.player.craftRenown ??= {};
  c.rep ??= {}; for (const d of CRAFT_DISCIPLINES) c.rep[d] = n(c.rep[d]);
  c.feastsServed = n(c.feastsServed); c.requests ??= []; c.npcCooldowns ??= {};
  c.lastRareRequestDay ??= -99; c.lastNotifyDay ??= -99; c.seq = n(c.seq);
  return c;
}
export function computeCraftRenown(state, discipline) {
  // Read-only: rendering a fresh save must not create state.player.craftRenown.
  const c = state.player?.craftRenown ?? {}, p = state.player ?? {}, craft = state.crafting ?? {};
  // Appraisal has no workshop: its station is the skill level its points reach, its rank counts once learned.
  // A save that never touched the skill (not learned, zero points) scores 0 here.
  const appraisalPoints = discipline === 'appraisal' ? appraisalPointsOf(state) : 0;
  const appraisalLv = discipline === 'appraisal' && (p.appraisal?.learned || appraisalPoints > 0) ? appraisalLevelForPoints(appraisalPoints) : 0;
  const station = discipline === 'appraisal' ? Math.min(20, appraisalLv * 4) : Math.min(20, n(p.workshop?.tier ?? craft.stationTier) * 4);
  const rank = discipline === 'appraisal'
    ? Math.min(20, n(p.appraisal?.learned ? appraisalLv : 0) * 4)
    : Math.min(20, n(craft.ranks?.[discipline] ?? p.professions?.[discipline]?.rank) * 4);
  const guild = p.guild ? 15 : state.court?.founded ? 15 : 0;
  let achievements = 0;
  if (discipline === 'forging') { const legends = (p.gearProvenance?.legends ?? []).filter(x => !x?.creatorId || x.creatorId === 'player'); achievements = legends.reduce((a,x)=>a+(x.masterSeal?6:0)+(x.legendTier===2?4:0)+(x.legendTier>=3?8:0),0); }
  if (discipline === 'alchemy') achievements = n(state.alchemy?.perfectCount);
  if (discipline === 'talisman') achievements = Math.floor(n(state.bag?.[39])+n(state.bag?.[40])+n(state.bag?.[41])+n(state.bag?.[42])+n(state.bag?.[43]))/8;
  if (discipline === 'cooking') achievements = n(c.feastsServed) * 4;
  if (discipline === 'appraisal') achievements = countRevealedCurios(state) * 3 + countSelfAppraisedItems(state) * 3 + countUnderstoodRelics(state) * 4;
  achievements = Math.min(30, achievements);
  const fame = Math.min(15, n(p.fame)/60) + (state.court?.founded ? 5 : 0);
  const breakdown = { station, rank, guild, achievements, fame, rep: Math.max(-20,Math.min(20,n(c.rep?.[discipline]))) };
  const score = Math.max(0,Math.min(100,Object.values(breakdown).reduce((a,b)=>a+b,0)));
  return { score, breakdown };
}
export function computeAllCraftRenown(state) { return Object.fromEntries(CRAFT_DISCIPLINES.map(d=>[d,computeCraftRenown(state,d)])); }
export function getCraftStanding(state, discipline = null) {
  const c = state.player?.craftRenown ?? {};
  const completedOrders = Math.max(0, n(c.completedCount));
  const legends = state.player?.gearProvenance?.legends ?? [];
  const sealedLegends = Array.isArray(legends) ? legends.filter(x => x?.masterSeal).length : 0;
  const base = discipline && CRAFT_DISCIPLINES.includes(discipline)
    ? computeCraftRenown(state, discipline).score
    : Math.max(...CRAFT_DISCIPLINES.map(d => computeCraftRenown(state, d).score));
  const score = Math.max(0, Math.min(100, base + completedOrders + sealedLegends));
  let tierIndex = 0;
  for (let i = 1; i < CRAFT_STANDING_TIERS.length; i++) if (score >= CRAFT_STANDING_TIERS[i].minScore) tierIndex = i;
  const tier = CRAFT_STANDING_TIERS[tierIndex], next = CRAFT_STANDING_TIERS[tierIndex + 1] ?? null;
  return { score, tierIndex, titleVi: tier.titleVi, nextTitleVi: next?.titleVi ?? null, nextMinScore: next?.minScore ?? null,
    feeDiscountPct: tier.feeDiscountPct, rewardMult: tier.rewardMult, vipAuctionAccess: tier.vipAuctionAccess, completedOrders };
}
export function computeGravityPull(state, discipline) { const r=computeCraftRenown(state,discipline).score; return { score:r, gravity:r*(0.7+0.3*Math.min(100,n(state.player?.fame)/10)/100), active:r>=15 }; }
function tierFor(npc, score) { if(score>=75||npc?.masterSeal)return 'hero'; if(score>=55)return 'elder'; if(score>=45&&DEMONIC_FACTION_IDS.includes(npc?.factionId))return 'demonic'; if(score>=35)return 'governor'; if(score>=15)return 'pilgrim'; return null; }
export function spawnCraftRequest(state, npcId, discipline='forging') {
  const c=ensureCraftRenownState(state), npc=findHero(npcId); if(!npc||!CRAFT_DISCIPLINES.includes(discipline))return null;
  if(c.requests.filter(x=>x.status==='pending').length>=MAX_PENDING_REQUESTS)return null;
  const standing=getCraftStanding(state,discipline), tier=tierFor(npc,standing.score); if(!tier)return null;
  const d=day(state); if(c.npcCooldowns[npcId]!=null&&n(d-c.npcCooldowns[npcId])<NPC_REQUEST_COOLDOWN_DAYS)return null;
  c.npcCooldowns[npcId]=d; c.seq++;
  const material=discipline==='forging'?{itemId:3,qty:2,refValue:40}:null;
  const multiplier=standing.rewardMult;
  const req={id:`cr_${c.seq}`,npcId:Number(npcId),npcNameVi:npc.nameVi,patronTier:tier,discipline,itemId:REQUEST_ITEM_IDS[discipline],qty:1,requireMasterSeal:discipline==='forging'&&tier==='hero',requireSuperiorPill:discipline==='alchemy'&&tier==='elder',escrowMaterial:material,depositFee:discipline==='appraisal'?15:20,rewardCash:Math.round((100+computeCraftRenown(state,discipline).score*3)*multiplier),rewardFame:Math.round(8*multiplier),rewardGuildXp:10,rewardRecipeId:null,createdDay:d,expiresDay:d+7,status:'pending',isDemonic:DEMONIC_FACTION_IDS.includes(npc.factionId)};
  c.requests.push(req); return req;
}
export function tickCraftGravity(state) {
 const c=ensureCraftRenownState(state), world=state.worldSim; if(!world?.npcStates)return [];
 const d=day(state); c.requests=c.requests.filter(r=>!['completed','failed','declined','expired'].includes(r.status)||d-r.expiresDay<=15);
 for(const r of c.requests) if(['pending','active'].includes(r.status)&&d>r.expiresDay){r.status='expired';c.rep[r.discipline]-=3;adjustNpcGrudge(state,r.npcId,10,'ủy thác quá hạn');}
 for(const npc of HERO_NPCS){const st=world.npcStates[npc.id]; if(st?.goal==='seek_craft'&&isNpcStateDead(st))clearSeekCraft(st);}
 let count=0; for(const npc of HERO_NPCS){if(count>=MAX_SEEKING_HEROES)break; const st=world.npcStates[npc.id]; if(st?.goal==='seek_craft')count++;}
 if(count<MAX_SEEKING_HEROES) for(const discipline of CRAFT_DISCIPLINES){if(!computeGravityPull(state,discipline).active)continue;for(const npc of HERO_NPCS){const st=world.npcStates[npc.id];if(count>=MAX_SEEKING_HEROES)break;if(!st||isNpcStateDead(st)||st.goal==='seek_craft'||(c.npcCooldowns[npc.id]!=null&&n(c.npcCooldowns[npc.id])+NPC_REQUEST_COOLDOWN_DAYS>d))continue; st.goal='seek_craft';st.goalTargetId=craftGoalCityId(state,discipline);st.craftDiscipline=discipline;count++;break;}}
 return c.requests;
}
function isNpcStateDead(st) { return st?.alive===false||st?.dead===true; }
function clearSeekCraft(st) { delete st.goal; delete st.goalTargetId; delete st.craftDiscipline; }
/** Founded court city for renown >= 60, else the player's city; always a valid city id (fallback 1). */
function craftGoalCityId(state, discipline) {
  const courtCity=Number(state.court?.founded?.cityId);
  if(state.court?.founded&&computeCraftRenown(state,discipline).score>=60&&findCity(courtCity))return courtCity;
  const playerCity=Number(state.player?.currentCityId)||1;
  return findCity(playerCity)?playerCity:1;
}
export function previewCraftRequestCommand(state,id){const [,action,key]=String(id).split(':');const r=(state.player?.craftRenown?.requests??[]).find(x=>x.id===key);return r?`${action} ủy thác ${r.npcNameVi} (${r.discipline}).`:'Không tìm thấy ủy thác.';}
export function executeCraftRequestCommand(state,id){const [,action,key]=String(id).split(':');const c=ensureCraftRenownState(state),r=c.requests.find(x=>x.id===key);if(!r)return{ok:false,message:'Ủy thác không tồn tại.'};
 const invalid='Trạng thái ủy thác không phù hợp với lệnh này.';
 if(action==='accept'){if(r.status!=='pending')return{ok:false,message:invalid};if(c.requests.filter(x=>x.status==='active').length>=MAX_ACTIVE_REQUESTS)return{ok:false,message:'Đã đủ ủy thác đang làm.'};r.status='active';r.expiresDay=day(state)+Math.max(30,21+(Number(r.tier)||0)*10);state.social??={};state.social.affinity??={};state.social.affinity[r.npcId]=Math.max(0,Math.min(100,(Number(state.social.affinity[r.npcId])||0)+2));}
 else if(action==='haggle'){if(!['pending','active'].includes(r.status)||r.haggled)return{ok:false,message:invalid};r.haggled=true;const npc=findHero(r.npcId),traits=[npc?.trait,npc?.personality,npc?.temperament].join(' ').toLowerCase(),bias=/arrogant|scheming|kiêu|xảo/.test(traits)?-20:/generous|kind|hào sảng|nhân hậu/.test(traits)?12:0;const charm=n(state.player?.attributes?.cha??state.player?.charm??state.player?.attributes?.charm);const roll=((n(state.rngState)*1664525+1013904223)>>>0)%100;const success=roll<Math.max(15,Math.min(90,45+charm+bias));if(success){if(roll%2){r.rewardCash=Math.ceil(r.rewardCash*1.25);}else{r.rewardFame+=4;r.rewardGuildXp+=5;}}else if(/arrogant|scheming|kiêu|xảo/.test(traits))adjustNpcGrudge(state,r.npcId,5,'mặc cả thất lễ');}
 else if(action==='decline'){if(r.status!=='pending')return{ok:false,message:invalid};r.status='declined';adjustNpcGrudge(state,r.npcId,4*(r.patronTier==='elder'?2:r.isDemonic?1.5:1),'từ chối ủy thác');}
 else if(action==='abandon'||action==='compensate'){if(!['pending','active'].includes(r.status))return{ok:false,message:invalid};r.status='failed';if(action==='compensate')debitCraftFee(state,Math.ceil(n(r.escrowMaterial?.refValue)*1.5),'CRAFT.COMPENSATE','Bồi thường ủy thác chế tác');else{c.rep[r.discipline]-=15;adjustNpcGrudge(state,r.npcId,15,'bỏ dở ủy thác');}}
 else if(action==='deliver'||action==='deliver_flawed'){if(action==='deliver_flawed'){if(r.status!=='active')return{ok:false,message:invalid};const npc=findHero(r.npcId),int=n(npc?.intelligence??npc?.attributes?.int);const roll=((n(state.rngState)*1664525+1013904223)>>>0)%100;const detected=roll<Math.max(10,Math.min(95,45+int));r.status='failed';if(detected){adjustNpcGrudge(state,r.npcId,30,'phát hiện giao phẩm lỗi');c.rep[r.discipline]-=8;state.player.fame=Math.max(0,n(state.player.fame)-15);}else{state.karma??={};state.karma.virtue=n(state.karma.virtue)+(r.isDemonic?1:0);state.karma.sin=n(state.karma.sin)+(r.isDemonic?0:1);}}else{if(r.status!=='active')return{ok:false,message:invalid};const cityId=r.cityId??state.player.currentCityId;const useCityBag=state.bag?.[cityId]?.[r.itemId]!=null&&state.bag[r.itemId]==null;const owned=n(useCityBag?state.bag[cityId][r.itemId]:state.bag?.[r.itemId]);const qty=Math.max(1,n(r.qty,1));if(owned<qty)return{ok:false,message:'Không đủ thành phẩm trong túi để giao ủy thác.'};r.status='completed';c.completedCount=n(c.completedCount)+1;r.completedDay=day(state);state.bag??={};if(useCityBag)state.bag[cityId][r.itemId]=Math.max(0,owned-qty);else state.bag[r.itemId]=Math.max(0,owned-qty);creditCraftReward(state,r.rewardCash,'CRAFT.REWARD','Phần thưởng ủy thác chế tác');state.player.fame=n(state.player.fame)+r.rewardFame;c.rep[r.discipline]+=6;if(r.requireMasterSeal){const rec=claimBagProvenance(state,r.itemId);if(rec)transferProvenanceToNpc(state,rec,{npcId:r.npcId,npcNameVi:r.npcNameVi});}if(r.discipline==='cooking')c.feastsServed++;}}
 else return{ok:false,message:'Lệnh ủy thác không hợp lệ.'};
 return{ok:true,message:`Ủy thác ${r.status}.`};}
export const CRAFT_PATRONAGE_HEADING = 'Khách Cầu Nghệ · Ủy Thác Danh Sư';
/** Read-only screen section; empty (and hidden) until a patron request is pending or active. */
export function renderCraftPatronageSection(state){
 const open=(state.player?.craftRenown?.requests??[]).filter(r=>['pending','active'].includes(r.status));
 const rows=open.length?[
  ...CRAFT_DISCIPLINES.map(d=>{const standing=getCraftStanding(state,d);return{key:`craft_renown:${d}`,cells:[getCraftDisciplineLabelVi(d),`${standing.titleVi} · ${Math.round(standing.score)} Danh Nghệ`],commands:[]};}),
  ...open.map(r=>({key:`craft_req:${r.id}`,cells:[r.npcNameVi,getCraftDisciplineLabelVi(r.discipline),r.status],commands:['accept','haggle','deliver','decline','abandon'].map(a=>({id:`craft_req:${a}:${r.id}`,label:a}))})),
 ]:[];
 return{heading:CRAFT_PATRONAGE_HEADING,title:CRAFT_PATRONAGE_HEADING,filterKey:'commission',isHiddenWhenEmpty:true,rows};
}
