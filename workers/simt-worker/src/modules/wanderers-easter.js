import { hash32 } from './skills/catalog.js';
import { chargeLiquid, payLiquid } from '../core/ledger.js';
import { addCultivationExp } from '../core/player-stats.js';
import { logChronicle } from '../core/state-utils.js';
import { SimError } from '../core/state.js';

export const WANDERING_LEGENDS = Object.freeze([
  { id: 'han_green_bottle', nameVi: 'Hàn Lập Tán Nhân', epithetVi: 'Lục Bình Cư Sĩ', iconCode: 'bottle', inspirationVi: 'Phàm nhân tu tiên', descVi: 'Tặng Linh Dịch Thúc Thảo.', actionLabelVi: 'Nhận linh dược', cooldownDays: 15 },
  { id: 'bai_alchemist', nameVi: 'Bạch Tiểu Tồn', epithetVi: 'Trường Sinh Đan Đồng', iconCode: 'pill', inspirationVi: 'Đan đạo trường sinh', descVi: 'Trao Kỳ Đan Ngẫu Nhiên.', actionLabelVi: 'Nhận kỳ đan', cooldownDays: 15 },
  { id: 'fang_cicada', nameVi: 'Phương Huyền Cổ', epithetVi: 'Xuân Thu Khách', iconCode: 'cicada', inspirationVi: 'Xuân thu thiền vận', descVi: 'Vay một phần vận mệnh.', actionLabelVi: 'Vay vận mệnh', cooldownDays: 15 },
  { id: 'old_ring_sage', nameVi: 'Lão Ăn Mày Cầm Nhẫn', epithetVi: 'Dược Trần Ảnh', iconCode: 'ring', inspirationVi: 'Tàn hồn trong nhẫn', descVi: 'Cúng dường linh thạch.', actionLabelVi: 'Cúng dường', cooldownDays: 15 },
  { id: 'black_iron_swordsman', nameVi: 'Hắc Thiết Kiếm Khách', epithetVi: 'Cự Kiếm Cuồng Đồ', iconCode: 'sword', inspirationVi: 'Kiếm đạo bá liệt', descVi: 'Kết giao và tỷ thí.', actionLabelVi: 'Lập lời thề', cooldownDays: 15 },
  { id: 'sun_daoist', nameVi: 'Mặt Trời Đạo Nhân', epithetVi: 'Thái Dương Tán Tu', iconCode: 'sun', inspirationVi: 'Thái dương chân ý', descVi: 'Tán tụng Thái Dương!', actionLabelVi: 'Tán tụng', cooldownDays: 15 },
  { id: 'void_merchant', nameVi: 'Hư Vô Thương Nhân', epithetVi: 'Kẻ Đếm Đồng Xu', iconCode: 'coin', inspirationVi: 'Thương đạo hư không', descVi: 'Đổi linh thạch lấy cơ duyên.', actionLabelVi: 'Giao dịch', cooldownDays: 15 },
  { id: 'bald_fist_hermit', nameVi: 'Vô Danh Quyền Sư', epithetVi: 'Hói Đầu Tán Nhân', iconCode: 'fist', inspirationVi: 'Một quyền phá vạn pháp', descVi: 'Tỷ thí với quyền sư.', actionLabelVi: 'Tỷ thí', cooldownDays: 15 },
]);

export const HOMAGE_EVENTS = Object.freeze([
  { id: 'midnight_auction', titleVi: 'Đấu Giá Ám Thị Nửa Đêm', summaryVi: 'Một món hàng bí ẩn đang chờ người trả giá.', cooldownDays: 30, choices: [{ key: 'bid', labelVi: 'Đặt giá (220 linh thạch)', costVi: '220 linh thạch' }, { key: 'observe', labelVi: 'Quan sát', costVi: '' }] },
  { id: 'shadow_monarch_gate', titleVi: 'Tượng Cổ Huyết Môn', summaryVi: 'Cổ môn thử thách ý chí người đến.', cooldownDays: 30, choices: [{ key: 'arise', labelVi: 'Đứng lên (15 linh khí)', costVi: '15 linh khí' }, { key: 'seal', labelVi: 'Phong ấn (+120 linh thạch)', costVi: '' }] },
  { id: 'heart_demon_mirror', titleVi: 'Thiên Kiếp Tâm Ma Kính Ảnh', summaryVi: 'Kính ảnh soi rõ tâm ma.', cooldownDays: 30, choices: [{ key: 'duel', labelVi: 'Đấu với kính ảnh', costVi: '' }, { key: 'calm', labelVi: 'Tĩnh tâm', costVi: '' }] },
  { id: 'gray_fog_council', titleVi: 'Hội Nghị Sương Xám', summaryVi: 'Hội nghị kín mở cửa cho khách hữu duyên.', cooldownDays: 30, choices: [{ key: 'exchange', labelVi: 'Trao đổi (80 linh thạch)', costVi: '80 linh thạch' }, { key: 'listen', labelVi: 'Lắng nghe', costVi: '' }] },
  { id: 'three_year_pact', titleVi: 'Đỉnh Cao Tông Môn — Hôm Nay Từ Hôn', summaryVi: 'Một lời hẹn ba năm được đặt ra.', cooldownDays: 30, choices: [{ key: 'vow', labelVi: 'Lập lời thề', costVi: '' }, { key: 'settle', labelVi: 'Nhận bồi thường', costVi: '' }] },
  { id: 'seven_color_pill_thunder', titleVi: 'Thất Sắc Đan Lôi', summaryVi: 'Đan lôi bảy sắc giáng xuống.', cooldownDays: 30, choices: [{ key: 'endure', labelVi: 'Chịu đựng', costVi: '' }, { key: 'vent', labelVi: 'Xả khí', costVi: '' }] },
  { id: 'past_life_stele', titleVi: 'Mộ Bia Kiếp Trước', summaryVi: 'Bia đá vọng lại ký ức xa xăm.', cooldownDays: 30, choices: [{ key: 'commune', labelVi: 'Cảm ngộ', costVi: '' }, { key: 'incense', labelVi: 'Dâng hương', costVi: '' }] },
]);

export const EASTER_EGGS = Object.freeze([
  { id: 'origin_name', titleVi: 'Danh tự nguyên sơ', hintVi: 'Tên tuổi gợi nhớ một cố nhân.', rewardVi: '+5 danh vọng' }, { id: 'poe_blood_flame_void', titleVi: 'Huyết Viêm Hư Không', hintVi: 'Hỏa, hư và hút sinh lực hội tụ.', rewardVi: '+2% xuyên kháng' },
  { id: 'ancient_slayer_3', titleVi: 'Kẻ Săn Cổ Thú', hintVi: 'Đánh bại ba cổ thú.', rewardVi: 'Mở khóa bí cảnh' }, { id: 'old_ring_heir', titleVi: 'Truyền Nhân Chiếc Nhẫn', hintVi: 'Ba lần cúng dường.', rewardVi: 'Cơ duyên Dược Trần' },
  { id: 'one_punch_survivor', titleVi: 'Sống Sót Sau Một Quyền', hintVi: 'Thắng quyền sư hói đầu.', rewardVi: 'Ngộ đạo quyền pháp' }, { id: 'arise_shadow', titleVi: 'Bóng Tối Đứng Lên', hintVi: 'Đáp lời cổ môn.', rewardVi: 'Danh hiệu bí ẩn' },
  { id: 'three_year_vow', titleVi: 'Lời Thề Ba Năm', hintVi: 'Lập khế ước ba năm.', rewardVi: 'Khế ước cơ duyên' }, { id: 'gray_fog_member', titleVi: 'Hội Viên Sương Xám', hintVi: 'Giao dịch tại hội nghị.', rewardVi: 'Được dự hội kín' },
  { id: 'mirror_breaker', titleVi: 'Phá Kính Tâm Ma', hintVi: 'Chiến thắng kính ảnh.', rewardVi: 'Tâm cảnh kiên định' }, { id: 'iron_abacus', titleVi: 'Bàn Tính Sắt', hintVi: 'Mặc cả thành công năm lần.', rewardVi: 'Thương vận hanh thông' },
]);

const ensureWs = (state) => {
  state.player ??= {};
  const ws = state.player.wandererState ??= {};
  ws.flags ??= {};
  ws.unlocked ??= [];
  ws.cooldowns ??= {};
  return ws;
};
const unlock = (ws, id) => { if (!ws.unlocked.includes(id)) ws.unlocked.push(id); };
const capped = (object, key, amount, maxKey) => { object[key] = Math.min(Number(object[maxKey] ?? Infinity), Math.max(0, Number(object[key]) || 0) + amount); };
const addEssence = (state, n) => {
  state.player ??= {};
  state.player.workshop = { ...(state.player.workshop || {}), artifactEssence: (Number(state.player.workshop?.artifactEssence) || 0) + n };
};
const fame = (state, n) => { state.player.fame = (Number(state.player.fame) || 0) + n; };
const qi = (state, n) => capped(state.cultivation, 'spiritQi', n, 'maxSpiritQi');
const exp = (state, n) => addCultivationExp(state, n);
const dayOf = (s) => Number(s.clock?.dayIndex) || 0;
const safeCharge = (...args) => {
  try { return chargeLiquid(...args); }
  catch (error) { throw new SimError(error?.code ?? 'resource.liquid', error?.message ?? 'Không đủ linh thạch.'); }
};

export function wanderersAtCity(state, cityId) {
  const day = Math.floor((Number(state.clock?.dayIndex) || 0) / 10);
  const city = Number(cityId);
  const rotated = WANDERING_LEGENDS.map((legend, i) => ({ legend, rank: hash32(`${legend.id}:${city}:${day}`), i }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i).slice(0, 3).map(({ legend }) => legend);
  if (city === Number(state.player?.currentCityId ?? 1) && rotated.length && !rotated.some((x) => x.id === WANDERING_LEGENDS[day % 8].id)) rotated[0] = WANDERING_LEGENDS[day % 8];
  return rotated;
}
export function applyOriginNameEasterEgg(state) {
  const ws = ensureWs(state); const normalized = String(state.player?.name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
  const matches = ['han lap','tieu viem','phuong nguyen','diep pham','bach tieu thuan','saitama','guts','klein','sung jin','doc co'].some((x) => normalized.includes(x));
  if (!matches || ws.unlocked.includes('origin_name')) return { unlocked: false, id: 'origin_name', noteVi: 'Chưa phát hiện danh tự nguyên sơ.' };
  unlock(ws, 'origin_name'); fame(state, 5); const noteVi = 'Danh tự nguyên sơ được ghi vào sử sách.'; logChronicle(state, 'Danh tự nguyên sơ', noteVi); return { unlocked: true, id: 'origin_name', noteVi };
}
export function detectPoEHiddenSynergy(mods) { return (mods?.conversions?.['hỏa'] || 0) > 0 && (mods?.extraDamage?.['hư'] || 0) > 0 && (mods?.leechHpPct || 0) > 0 ? { active: true, id: 'poe_blood_flame_void', nameVi: 'Huyết Viêm Hư Không', bonusElemPenPct: 2, labelVi: 'Cấm Chú Cộng Hưởng (+2% Xuyên Kháng)' } : null; }
export function recordAncientKill(state) { const ws = ensureWs(state); ws.ancientKills = (Number(ws.ancientKills) || 0) + 1; const unlocked = ws.ancientKills >= 3 && !ws.unlocked.includes('ancient_slayer_3'); if (ws.ancientKills >= 3) unlock(ws, 'ancient_slayer_3'); return { count: ws.ancientKills, unlocked }; }
export function recordHaggleStreak(state, succeeded) { const ws = ensureWs(state); ws.haggleStreak = succeeded ? (Number(ws.haggleStreak) || 0) + 1 : 0; const unlocked = ws.haggleStreak >= 5 && !ws.unlocked.includes('iron_abacus'); if (ws.haggleStreak >= 5) unlock(ws, 'iron_abacus'); return { streak: ws.haggleStreak, unlocked }; }
export function getEasterEggsView(state) { const ids = state.player?.wandererState?.unlocked ?? []; return { unlockedIds: [...ids], total: EASTER_EGGS.length, entries: EASTER_EGGS.map((e) => ({ ...e, unlocked: ids.includes(e.id) })) }; }
export function previewWandererCommand(state, commandId) { const [, type, id, choice] = String(commandId).split(':'); if (type === 'meet') { const w = WANDERING_LEGENDS.find((x) => x.id === id); return w ? `${w.actionLabelVi}: ${w.descVi}` : 'Không tìm thấy lữ khách.'; } if (type === 'act') { const e = HOMAGE_EVENTS.find((x) => x.id === id); const c = e?.choices.find((x) => x.key === choice); return c ? `${e.titleVi}: ${c.labelVi}.` : 'Lựa chọn sự kiện không hợp lệ.'; } return 'Lệnh cơ duyên không hợp lệ.'; }
export function executeWandererCommand(state, commandId) {
  const ws = ensureWs(state); const parts = String(commandId).split(':'); const now = dayOf(state); let beats = [];
  const fail = (code, msg) => { throw new SimError(code, msg); };
  if (parts[0] === 'wanderer' && parts[1] === 'meet') {
    const w = WANDERING_LEGENDS.find((x) => x.id === parts[2]); if (!w) fail('wanderer.invalid', 'Không tìm thấy lữ khách.');
    const cd = ws.cooldowns[w.id]; if (cd != null && now < cd) fail('wanderer.cooldown', 'Lữ khách cần thêm thời gian nghỉ chân.');
    const c = state.cultivation; const p = state.player; const id = w.id;
    if (id === 'han_green_bottle') { exp(state,18); payLiquid(state,35,'WANDERER.GIFT','Quà tặng lữ khách','wanderer'); ws.flags.peacefulEscapeReady = true; }
    if (id === 'bai_alchemist') { if (hash32(`${id}:${now}:${p.name}`) % 2 === 0) { exp(state,25); qi(state,10); } else { addEssence(state,6); fame(state,12); } }
    if (id === 'fang_cicada') { addEssence(state,12); payLiquid(state,180,'WANDERER.LOAN','Vay vận mệnh','wanderer'); c.heartDemon=(Number(c.heartDemon)||0)+8; }
    if (id === 'old_ring_sage') { safeCharge(state,60,'WANDERER.ALMS','Cúng dường lão nhân','wanderer'); ws.almsgivings=(Number(ws.almsgivings)||0)+1; if(ws.almsgivings>=3) { unlock(ws,'old_ring_heir'); addEssence(state,10); exp(state,25); fame(state,15); } }
    if (id === 'black_iron_swordsman') { fame(state,15); payLiquid(state,80,'WANDERER.OATH','Lời thề kiếm khách','wanderer'); exp(state,15); ws.blackIronMeetings=(Number(ws.blackIronMeetings)||0)+1; if((Number(state.gatesCleared)||0)>=1||ws.blackIronMeetings>=2) ws.flags.nightCleaver=true; }
    if (id === 'sun_daoist') { capped(p,'stamina',20,'maxStamina'); qi(state,15); fame(state,10); }
    if (id === 'void_merchant') { const cost=(ws.unlocked.includes('ancient_slayer_3')?126:180); safeCharge(state,cost,'WANDERER.TRADE','Giao dịch thương nhân','wanderer'); addEssence(state,14); c.daoInsights=(Number(c.daoInsights)||0)+1; }
    if (id === 'bald_fist_hermit') { p.stamina=Math.max(1,(Number(p.stamina)||1)-Math.min(12,Math.max(0,(Number(p.stamina)||1)-1))); c.daoInsights=(Number(c.daoInsights)||0)+1; exp(state,20); unlock(ws,'one_punch_survivor'); }
    ws.cooldowns[id]=now+w.cooldownDays; beats=[w.descVi];
  } else if(parts[0]==='homage_event'&&parts[1]==='act') {
    const e=HOMAGE_EVENTS.find(x=>x.id===parts[2]); const key=parts[3]; if(!e||!e.choices.some(x=>x.key===key)) fail('homage.invalid','Sự kiện hoặc lựa chọn không hợp lệ.');
    const cd=ws.cooldowns[`event:${e.id}`]; if(cd!=null&&now<cd) fail('homage.cooldown','Sự kiện đang hồi phục.'); const c=state.cultivation; const p=state.player;
    const spendQi=(n)=>{if((Number(c.spiritQi)||0)<n)fail('resource.qi','Không đủ linh khí.'); c.spiritQi-=n;}; const spend=(n)=>safeCharge(state,n,'HOMAGE.CHOICE',e.titleVi,'wanderer');
    if(e.id==='midnight_auction'&&key==='bid'){spend(220);if(hash32(`${e.id}:${now}:${p.name}`)%2===0){addEssence(state,22);fame(state,30);}else{addEssence(state,6);c.daoInsights=(Number(c.daoInsights)||0)+1;}}
    if(e.id==='midnight_auction'&&key==='observe')exp(state,10);
    if(e.id==='shadow_monarch_gate'&&key==='arise'){spendQi(15);addEssence(state,12);exp(state,25);unlock(ws,'arise_shadow');} if(e.id==='shadow_monarch_gate'&&key==='seal'){payLiquid(state,120,'HOMAGE.SEAL','Phong ấn cổ môn','wanderer');c.heartDemon=Math.max(0,(Number(c.heartDemon)||0)-5);}
    if(e.id==='heart_demon_mirror'&&key==='duel'){c.heartDemon=Math.max(0,(Number(c.heartDemon)||0)-15);c.foundation=Math.min(100,(Number(c.foundation)||0)+5);unlock(ws,'mirror_breaker');} if(e.id==='heart_demon_mirror'&&key==='calm'){c.heartDemon=Math.max(0,(Number(c.heartDemon)||0)-6);exp(state,10);}
    if(e.id==='gray_fog_council'&&key==='exchange'){spend(80);exp(state,20);c.daoInsights=(Number(c.daoInsights)||0)+1;addEssence(state,8);unlock(ws,'gray_fog_member');} if(e.id==='gray_fog_council'&&key==='listen')exp(state,12);
    if(e.id==='three_year_pact'&&key==='vow'){state.player.threeYearPact={startedDay:now,targetDay:now+1080,active:true};fame(state,25);c.daoInsights=(Number(c.daoInsights)||0)+1;unlock(ws,'three_year_vow');} if(e.id==='three_year_pact'&&key==='settle'){payLiquid(state,260,'HOMAGE.SETTLE','Bồi thường từ hôn','wanderer');c.heartDemon=(Number(c.heartDemon)||0)+4;}
    if(e.id==='seven_color_pill_thunder'&&key==='endure'){p.stamina=Math.max(1,(Number(p.stamina)||1)-10);exp(state,30);addEssence(state,12);ws.flags.pill_thunder_tamer=true;} if(e.id==='seven_color_pill_thunder'&&key==='vent')exp(state,10);
    if(e.id==='past_life_stele'&&key==='commune'){exp(state,25);c.daoInsights=(Number(c.daoInsights)||0)+1;addEssence(state,10);ws.flags.past_life_echo=true;} if(e.id==='past_life_stele'&&key==='incense'){fame(state,15);c.heartDemon=Math.max(0,(Number(c.heartDemon)||0)-4);}
    ws.cooldowns[`event:${e.id}`]=now+e.cooldownDays; beats=[e.titleVi,key];
  } else fail('command.invalid','Lệnh cơ duyên không hợp lệ.');
  const message=previewWandererCommand(state,commandId); logChronicle(state,'Cơ duyên lữ khách',message); return {ok:true,message,daysAdvanced:0,beats};
}

const section=(heading,rows)=>({heading,columns:['Danh xưng','Mô tả','Trạng thái'],rows,viewMode:'DefaultTable'});
export function renderWanderersSection(state){return section('Kỳ Nhân Du Hiệp',wanderersAtCity(state,state.player?.currentCityId??1).map(w=>({key:`wanderer:${w.id}`,title:w.nameVi,subtitle:w.epithetVi,cells:[w.nameVi,w.descVi,'Đang dừng chân'],details:[{label:'Cảm hứng',value:w.inspirationVi},{label:'Hồi',value:`${w.cooldownDays} ngày`}],commands:[{id:`wanderer:meet:${w.id}`,label:w.actionLabelVi,kind:'Secondary',requiresQuantity:false,hasPreview:true,cost:w.id==='old_ring_sage'?'60 LT':w.id==='void_merchant'?'180 LT':'0 LT'}],isMuted:false})));}
export function renderHomageEventsSection(){return section('Kỳ Ngộ & Dị Sự',HOMAGE_EVENTS.map(e=>({key:`homage:${e.id}`,title:e.titleVi,subtitle:e.summaryVi,cells:[e.titleVi,e.summaryVi,'Có thể tham dự'],details:e.choices.map(c=>({label:c.labelVi,value:c.costVi||'Không tốn'})),commands:e.choices.map(c=>({id:`homage_event:act:${e.id}:${c.key}`,label:c.labelVi,kind:'Secondary',requiresQuantity:false,hasPreview:true,cost:c.costVi||''})),isMuted:false})));}
export function renderEasterEggsSection(state){return section('Bí Mật & Cơ Duyên Ẩn',getEasterEggsView(state).entries.map(e=>({key:`easter:${e.id}`,title:e.titleVi,subtitle:e.unlocked?'Đã mở khóa':'Chưa khám phá',cells:[e.titleVi,e.unlocked?e.rewardVi:e.hintVi,e.unlocked?'Đã mở':'Ẩn'],details:[{label:'Gợi ý',value:e.hintVi},{label:'Phần thưởng',value:e.rewardVi}],commands:[],isMuted:!e.unlocked})));}
