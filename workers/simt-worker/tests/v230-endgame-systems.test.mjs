import test from 'node:test';
import assert from 'node:assert/strict';
import { executePresetCommand, getBuildPresetsView } from '../src/modules/build-presets.js';
import { executeTowerCommand, getEndlessTowerView } from '../src/modules/endless-tower.js';
import { executeHeartDemonCommand, getHeartDemonView } from '../src/modules/heart-demon.js';

const state=()=>({meta:{seed:44},clock:{dayIndex:3},ledger:{liquid:0,safe:0,entries:[]},player:{name:'Người thử',maxStamina:500,stamina:500,attributes:{war:100},equippedSkills:['slash'],skillSeals:{slash:['multistrike']},equipment:{sword:16},workshop:{artifactEssence:0}},social:{learnedSkills:['slash'],equippedSkills:['slash']},cultivation:{realmTier:2,daoPath:'sword',cultivationExp:0,heartDemon:40}});

test('build presets save, load owned skills and clear; empty load errors',()=>{const s=state();executePresetCommand(s,'preset:save:1');s.player.equippedSkills=['other'];s.social.learnedSkills=['slash'];assert.equal(executePresetCommand(s,'preset:load:1').daysAdvanced,0);assert.deepEqual(s.player.equippedSkills,['slash']);assert.equal(getBuildPresetsView(s)[0].saved,true);executePresetCommand(s,'preset:clear:1');assert.equal(getBuildPresetsView(s)[0].saved,false);assert.throws(()=>executePresetCommand(s,'preset:load:1'));});

test('tower wager, claim and deterministic progression preserve campaign RNG',()=>{const s=state(),rng=s.rngState;executeTowerCommand(s,'tower:wager');assert.equal(s.endlessTower.wager,true);s.endlessTower.pendingCash=50;s.endlessTower.pendingEssence=4;s.endlessTower.pendingExp=8;executeTowerCommand(s,'tower:claim');assert.equal(s.player.workshop.artifactEssence,4);assert.equal(s.endlessTower.pendingCash,0);s.endlessTower.floor=5;assert.equal(getEndlessTowerView(s).isGuardian,true);s.endlessTower.floor=1;const result=executeTowerCommand(s,'tower:challenge');assert.ok(result.clash);assert.equal(s.rngState,rng);});

test('heart demon challenge mirrors skills and keeps deterministic RNG untouched',()=>{const s=state(),rng=s.rngState;assert.deepEqual(getHeartDemonView(s).mirroredSkills,['slash']);const result=executeHeartDemonCommand(s,'heart_demon:challenge');assert.ok(result.clash);assert.equal(s.rngState,rng);if(result.clash.win){assert.equal(s.player.heartDemonTension,0);assert.equal(s.player.heartDemonsSlain,1);}});

test('endgame module text contains no standalone banned currency term',async()=>{const fs=await import('node:fs/promises');for(const file of ['../src/modules/build-presets.js','../src/modules/endless-tower.js','../src/modules/heart-demon.js']){const text=await fs.readFile(new URL(file,import.meta.url),'utf8');assert.doesNotMatch(text,/(^|[^\p{L}\p{N}_])quan([^\p{L}\p{N}_]|$)/iu);}});
