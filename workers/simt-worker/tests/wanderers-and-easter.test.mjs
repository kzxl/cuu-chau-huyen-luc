import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WANDERING_LEGENDS, HOMAGE_EVENTS, EASTER_EGGS, wanderersAtCity,
  applyOriginNameEasterEgg, detectPoEHiddenSynergy, recordAncientKill,
  recordHaggleStreak, getEasterEggsView, previewWandererCommand,
  executeWandererCommand, renderWanderersSection, renderHomageEventsSection,
  renderEasterEggsSection,
} from '../src/modules/wanderers-easter.js';

const state = () => ({ clock: { dayIndex: 0 }, player: { name: 'A', currentCityId: 1, fame: 0, stamina: 30, maxStamina: 30, wandererState: { unlocked: [], flags: {}, cooldowns: {} } }, cultivation: { cultivationExp: 0, spiritQi: 30, maxSpiritQi: 50, qiEssence: 0, daoInsights: 0, heartDemon: 0, foundation: 80 }, ledger: { liquid: 1000, safe: 0, entries: [], nextId: 1 }, chronicle: [] });

test('catalogs expose all requested content', () => {
  assert.equal(WANDERING_LEGENDS.length, 8); assert.equal(HOMAGE_EVENTS.length, 7); assert.equal(EASTER_EGGS.length, 10);
  assert.ok(Object.isFrozen(WANDERING_LEGENDS)); assert.ok(Object.isFrozen(HOMAGE_EVENTS)); assert.ok(Object.isFrozen(EASTER_EGGS));
  assert.ok(WANDERING_LEGENDS.every(x => x.cooldownDays === 15)); assert.ok(HOMAGE_EVENTS.every(x => x.cooldownDays === 30));
});
test('city roster rotates deterministically and includes rotating home legend', () => {
  const s=state(); const a=wanderersAtCity(s,1); assert.equal(a.length,3); assert.ok(a.includes(WANDERING_LEGENDS[0])); assert.deepEqual(a,wanderersAtCity(s,1));
});
test('wanderer commands apply effects and enforce cooldowns', () => {
  const s=state(); const result=executeWandererCommand(s,'wanderer:meet:han_green_bottle'); assert.equal(result.daysAdvanced,0); assert.equal(s.cultivation.cultivationExp,18); assert.equal(s.ledger.liquid,1035); assert.equal(s.player.wandererState.flags.peacefulEscapeReady,true);
  assert.throws(()=>executeWandererCommand(s,'wanderer:meet:han_green_bottle'),e=>e.code==='wanderer.cooldown');
  for(const w of WANDERING_LEGENDS.slice(1)){const fresh=state(); assert.equal(executeWandererCommand(fresh,`wanderer:meet:${w.id}`).ok,true);}
});
test('all homage events accept both documented choices', () => {
  for(const e of HOMAGE_EVENTS) for(const c of e.choices){const s=state(); assert.equal(executeWandererCommand(s,`homage_event:act:${e.id}:${c.key}`).ok,true,`${e.id}:${c.key}`);}
});
test('easter egg helpers track unlocks and render without mutation', () => {
  const s=state(); s.player.name='Hàn Lập'; const found=applyOriginNameEasterEgg(s); assert.equal(found.unlocked,true); assert.equal(s.player.fame,5); assert.equal(applyOriginNameEasterEgg(s).unlocked,false);
  assert.deepEqual(detectPoEHiddenSynergy({conversions:{hỏa:1},extraDamage:{hư:1},leechHpPct:1}),{active:true,id:'poe_blood_flame_void',nameVi:'Huyết Viêm Hư Không',bonusElemPenPct:2,labelVi:'Cấm Chú Cộng Hưởng (+2% Xuyên Kháng)'});
  assert.equal(recordAncientKill(s).unlocked,false); recordAncientKill(s); assert.equal(recordAncientKill(s).unlocked,true);
  for(let i=0;i<5;i++)var streak=recordHaggleStreak(s,true); assert.equal(streak.unlocked,true); assert.equal(recordHaggleStreak(s,false).streak,0);
  const before=JSON.stringify(s.player.wandererState); const view=getEasterEggsView(s); assert.equal(view.total,10); assert.equal(JSON.stringify(s.player.wandererState),before);
});
test('renderers and previews are read-only and include command metadata', () => {
  const s=state(); const before=JSON.stringify(s); const sections=[renderWanderersSection(s),renderHomageEventsSection(s),renderEasterEggsSection(s)];
  assert.ok(sections.every(x=>x.heading&&x.columns&&Array.isArray(x.rows)&&x.viewMode)); assert.ok(sections[0].rows[0].commands[0].hasPreview); assert.match(previewWandererCommand(s,'homage_event:act:midnight_auction:bid'),/220 linh thạch/); assert.equal(JSON.stringify(s),before);
});
test('helpers and module source do not draw state rng or contain banned currency word', async () => {
  const s=state(); s.rngState=7; const before=s.rngState; wanderersAtCity(s,1); applyOriginNameEasterEgg(s); executeWandererCommand(s,'wanderer:meet:sun_daoist'); assert.equal(s.rngState,before);
  const { readFile }=await import('node:fs/promises'); const source=await readFile(new URL('../src/modules/wanderers-easter.js',import.meta.url),'utf8'); const banned=['qu','an'].join(''); assert.equal(new RegExp(`(?<![\\p{L}])${banned}(?![\\p{L}])`,'iu').test(source),false);
});
test('invalid commands and insufficient resources throw SimError instances', () => {
  assert.throws(()=>executeWandererCommand(state(),'bad'),e=>e.name==='SimError'); const s=state(); s.ledger.liquid=0; assert.throws(()=>executeWandererCommand(s,'wanderer:meet:old_ring_sage'),e=>e.name==='SimError');
});
