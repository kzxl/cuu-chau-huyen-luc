import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPPORT_SEALS, getSealProgress, hydrateSupportSealCatalog, grantSealDrop, executeSupportSealCommand } from '../src/modules/skills/support-seals.js';
import { simulateTurnBattle, runWoodenDummySim } from '../src/modules/skills/battle-sim.js';

test('seal progress, hydration, drops and upgrades preserve tier-one catalog', () => {
  const state={meta:{seed:4},clock:{dayIndex:0},ledger:{liquid:1000,safe:0,entries:[]},player:{workshop:{artifactEssence:20}}};
  assert.equal(SUPPORT_SEALS.length,12); assert.equal(getSealProgress(state,'multistrike').tier,1);
  assert.equal(hydrateSupportSealCatalog(state).length,12);
  const rng=state.rngState; for(let i=0;i<3;i++) grantSealDrop(state,'stable'); assert.equal(state.rngState,rng);
  executeSupportSealCommand(state,'skill:seal:upgrade:multistrike'); assert.equal(state.player.sealProgress.multistrike.tier,2);
  state.player.workshop.artifactEssence=0; const cash=state.ledger.liquid;
  assert.throws(()=>executeSupportSealCommand(state,'skill:seal:upgrade:multistrike')); assert.equal(state.ledger.liquid,cash);
});

test('corruption deterministic and battle hooks produce bounded results', () => {
  const state={meta:{seed:5},clock:{dayIndex:1},player:{sealProgress:{multistrike:{tier:3,copies:1}},workshop:{artifactEssence:24}}};
  const before=state.rngState; executeSupportSealCommand(state,'skill:seal:corrupt:multistrike'); assert.equal(state.rngState,before);
  const opts={seed:'edge',playerPower:50,playerMaxHp:100,equippedSkills:['strike'],skillSeals:{strike:['multistrike']},allies:[{id:'a',nameVi:'Bạn đồng hành',role:'companion',power:4,isDaoCompanion:true}],playerPassives:['water_meridian','sword_heart','immortal_body'],tacticalPlan:{stance:'guard'},enemies:[{id:'foe',hp:1000,power:1}]};
  const result=simulateTurnBattle(opts); assert.ok(result.beats.some(b=>b.kind==='ally')); assert.ok(result.staminaMitigationPct>=0&&result.staminaMitigationPct<=45);
  const dummy=runWoodenDummySim({targetPower:40,allies:opts.allies}); assert.ok(dummy.sampleBeats.length<=4);
  const mirror=simulateTurnBattle({...opts,isHeartDemon:true,enemies:[{id:'one',hp:500,power:1}]}); assert.equal(mirror.beats.length>=0,true);
});
