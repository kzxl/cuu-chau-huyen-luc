import { hash32 } from './skills/catalog.js';

const definitions = [
 ['armored_carapace','Giáp Xác Huyền Quy','defense','nemesis_defense',8,0.2,8,0],
 ['elemental_ward','Ngũ Hành Hộ Thể','defense','nemesis_defense',8,0,0,25],
 ['hexproof_shell','Tịnh Tâm Hộ Giáp','defense','nemesis_defense',6,0,4,15],
 ['regenerating_blood','Huyết Mạch Trường Sinh','defense','nemesis_defense',7,0,0,0],
 ['extra_fire','Viêm Linh Gia Trì','element','extra_dmg',8,0,0,0],
 ['extra_thunder','Lôi Linh Gia Trì','element','extra_dmg',8,0,0,0],
 ['extra_water','Hàn Linh Gia Trì','element','extra_dmg',8,0,0,0],
 ['phys_to_chaos','Hư Không Hóa Kình','conversion','convert_dmg',7,0,0,0],
 ['frenzied_strikes','Cuồng Chiến Tâm Pháp','combat','extra_dmg',12,0,0,0],
 ['armor_breaker','Phá Giáp Chân Ý','combat','convert_dmg',8,0,0,0],
 ['wealth_hoarder','Tụ Bảo Linh Thú','loot','loot_hoarder',5,0,0,0],
 ['scroll_bearer','Tàng Kinh Dị Thú','loot','loot_hoarder',5,0,0,0],
 ['essence_touched','Linh Tủy Nhiễm Thể','loot','loot_hoarder',6,0,0,0],
 ['volatile_flame','Bạo Viêm Linh Thể','element','extra_dmg',10,0,0,0],
];
const details = [
 {flatPdr:8,armorPct:20},{allRes:25},{elemPenResistPct:15,flatPdr:4},{armorPct:10},
 {extraElement:'hỏa',extraDmgPct:18},{extraElement:'lôi',extraDmgPct:18},{extraElement:'thủy',extraDmgPct:18},{physToVoidPct:30},
 {extraDmgPct:25},{armorBreakPct:20},{iiqPct:30,iirPct:20},{scrollBonusPct:40},{essenceBonus:4,iiqPct:12},{extraElement:'hỏa',extraDmgPct:30,fireRes:10}
];
export const MONSTER_MODS = Object.freeze(definitions.map(([id,nameVi,category,iconCode,threatPct,armorPct,flatPdr,allRes],i)=>{const d={threatPct,armorPct:Math.round(armorPct*100),flatPdr,allRes,fireRes:0,...details[i],nameVi};const effects=[];for(const [key,label] of [['threatPct','uy áp'],['flatPdr','giảm ST vật lý'],['allRes','kháng ngũ hành'],['fireRes','kháng Hỏa'],['armorBreakPct','Phá giáp'],['elemPenResistPct','kháng xuyên ngũ hành'],['iiqPct','số lượng rơi'],['iirPct','phẩm chất rơi'],['scrollBonusPct','tỉ lệ đồ phổ']])if(d[key])effects.push(`+${d[key]}% ${label}`);if(d.armorPct)effects.push(`+${d.armorPct}% giáp`);if(d.extraDmgPct)effects.push(`+${d.extraDmgPct}% ${({hỏa:'ST Hỏa',lôi:'ST Lôi',thủy:'ST Thủy'})[d.extraElement]||'ST thêm'}`);if(d.physToVoidPct)effects.push(`Chuyển ${d.physToVoidPct}% vật → hư không`);if(d.essenceBonus)effects.push(`+${d.essenceBonus} Khí Tinh Hoa`);return Object.freeze({id,nameVi,category,iconCode,descVi:effects.join(' · '),threatPct,armorPct,flatPdr,allRes,fireRes:0,...details[i],extraElement:details[i].extraElement??null,extraDmgPct:details[i].extraDmgPct??0,physToVoidPct:details[i].physToVoidPct??0,armorBreakPct:details[i].armorBreakPct??0,elemPenResistPct:details[i].elemPenResistPct??0,iiqPct:details[i].iiqPct??0,iirPct:details[i].iirPct??0,scrollBonusPct:details[i].scrollBonusPct??0,essenceBonus:details[i].essenceBonus??0});}));
export const MONSTER_RARITIES=Object.freeze({normal:Object.freeze({minMods:0,maxMods:0,nameVi:'Thường',iconCode:null}),magic:Object.freeze({minMods:1,maxMods:1,nameVi:'Ma Hóa',iconCode:'magic_seal'}),rare:Object.freeze({minMods:2,maxMods:3,nameVi:'Hiếm',iconCode:'rare_seal'}),ancient:Object.freeze({minMods:4,maxMods:4,nameVi:'Cổ Yêu',iconCode:'ancient_seal'})});
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export function rollMonsterMods({seed='',danger=1,isBoss=false,isElite=false,isRedGate=false,countOverride=null}={}){const d=Math.max(0,Number(danger)||0);let count;if(countOverride!=null)count=clamp(Math.trunc(Number(countOverride)||0),0,4);else count=clamp(Math.floor(d/3)+(isElite?1:0)+(isBoss?1:0)+(isRedGate?1:0),0,4);const mods=[];for(let i=0;i<count;i++){const pool=MONSTER_MODS.filter(m=>!mods.some(x=>x.id===m.id));mods.push(pool[hash32(`${seed}|monster-mod|${i}`)%pool.length]);}const rarity=count===0?'normal':count===1?'magic':count===4?'ancient':'rare';const sum=k=>mods.reduce((n,m)=>n+(Number(m[k])||0),0);const extraElemental={hỏa:0,lôi:0,thủy:0};for(const m of mods)if(m.extraElement in extraElemental)extraElemental[m.extraElement]+=m.extraDmgPct;return {rarity,rarityVi:MONSTER_RARITIES[rarity].nameVi,iconCode:MONSTER_RARITIES[rarity].iconCode,mods,count,threatMult:Math.min(1.65,1+sum('threatPct')/100),armorMult:Math.min(1.75,1+sum('armorPct')/100),flatPdrBonus:Math.min(18,sum('flatPdr')),allResBonus:Math.min(35,sum('allRes')),fireResBonus:Math.min(35,sum('fireRes')),extraElemental,physToVoidPct:Math.min(40,sum('physToVoidPct')),armorBreakPct:Math.min(30,sum('armorBreakPct')),elemPenResistPct:Math.min(20,sum('elemPenResistPct')),iiqPct:Math.min(160,45*count+sum('iiqPct')),iirPct:Math.min(200,55*count+sum('iirPct')),scrollBonusPct:Math.min(120,sum('scrollBonusPct')),essenceBonus:Math.min(12,sum('essenceBonus'))};}
export function computeMonsterLootScaling(modProfile,playerMods=null){const add=(key)=>Math.max(0,Number(modProfile?.[key])||0)+Math.max(0,Number(playerMods?.[key])||0);const iiqPct=add('iiqPct'),iirPct=add('iirPct');return {iiqPct,iirPct,quantityMult:clamp(1+iiqPct/100,1,2.8),rarityMult:clamp(1+iirPct/100,1,3.2),extraDropChance:clamp(iiqPct/300,0,.65),scrollChanceMult:clamp(1+(Number(modProfile?.scrollBonusPct)||0)/100,1,2.5),bonusEssence:clamp(Number(modProfile?.essenceBonus)||0,0,12)};}
export function formatMonsterModsVi(profile,lootScaling=null){if(!profile)return '';const names=(profile.mods||[]).map(m=>m.nameVi).join(', ')||'Không có dị biến';const loot=lootScaling?` | Vật phẩm +${Math.round(lootScaling.iiqPct||0)}%, phẩm chất +${Math.round(lootScaling.iirPct||0)}%`:'';return `${profile.rarityVi||'Thường'} (${profile.count||0}): ${names}${loot}`;}

