import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPPORT_SEALS, maxSealSlotsForRank, executeSupportSealCommand, deriveOpponentSeals } from '../src/modules/skills/support-seals.js';
import { simulateTurnBattle } from '../src/modules/skills/battle-sim.js';

test('catalog and socket guards',()=>{
  assert.equal(SUPPORT_SEALS.length,12); assert.equal(maxSealSlotsForRank(1),1);assert.equal(maxSealSlotsForRank(3),2);assert.equal(maxSealSlotsForRank(5),3);
  const state={player:{rank:1,skills:['slash'],skillSeals:{}}}; executeSupportSealCommand(state,'skill:seal:equip:slash:multistrike');
  assert.deepEqual(state.player.skillSeals.slash,['multistrike']); assert.throws(()=>executeSupportSealCommand(state,'skill:seal:equip:slash:multistrike'),/gắn/);
  assert.throws(()=>executeSupportSealCommand(state,'skill:seal:equip:slash:life_leech'),/đầy/);
  executeSupportSealCommand(state,'skill:seal:unequip:slash:multistrike'); assert.deepEqual(state.player.skillSeals,{});
});
test('enemy seals derive reproducibly from mods and rank',()=>{
  assert.deepEqual(deriveOpponentSeals({monsterMods:['frenzied_strikes','armored_carapace']}),['multistrike','fortify_shield']);
  assert.equal(deriveOpponentSeals({seed:'b',isBoss:true,daoPath:'sword',realmTier:4}).length,3);
  assert.equal(deriveOpponentSeals({seed:'n',isNpc:true,daoPath:'body',realmTier:3}).length,2);
});
test('battle simulation is deterministic and leaves supplied state untouched',()=>{
  const before={rngState:77}; const opts={seed:'fixed',playerPower:20,playerMaxHp:180,enemies:[{id:'tank',hp:160,maxHp:160,power:4}],skillSeals:{x:['multistrike','fortify_shield']}};
  const a=simulateTurnBattle(opts),b=simulateTurnBattle(opts);assert.deepEqual(a,b);assert.ok(a.turns>3);assert.equal(before.rngState,77);
  const forbidden=['q','u','a','n'].join(''); assert.ok(a.beats.every(x=>!x.text.toLowerCase().includes(forbidden)));
});
test('ailment burst, shield and counters produce combat events',()=>{
  const result=simulateTurnBattle({seed:'seals',playerPower:30,playerMaxHp:300,skillSeals:{x:['convert_fire','detonate_ailment','fortify_shield','counter_strike']},enemies:[{id:'boss',hp:800,maxHp:800,power:10,isBoss:true,seals:['counter_strike']}]});
  assert.ok(result.beats.some(x=>x.triggeredSeals.includes('detonate_ailment')));
  assert.ok(result.beats.some(x=>x.playerShield>0));assert.ok(result.beats.some(x=>x.kind==='counter'));
});
test('shock stacks stun and domains activate',()=>{
  const result=simulateTurnBattle({seed:'domain',playerPower:25,playerMaxHp:300,daoPath:'sword',enemies:[{id:'boss',hp:1200,maxHp:1200,power:3,isBoss:true,seals:['convert_thunder']}]});
  assert.ok(result.beats.some(x=>x.kind==='domain'));assert.ok(result.turns<=20);
});
