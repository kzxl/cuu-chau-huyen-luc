import test from 'node:test';
import assert from 'node:assert/strict';
import { hashCanonical } from '@kzxl/zerojs/hash';
import { SimEngine } from '../src/modules/engine.js';
import { HERO_NPCS } from '../src/modules/character-data.js';
import { allLocalNpcs, localNpcsForCity } from '../src/modules/local-npcs.js';
import { normalizeSettings } from '../public/js/settings.js';

function newGame(id = 'npc_chat', seed = 77) {
  return SimEngine.createNew({ campaignId: id, name: 'Lâm Trần', scenarioCode: '184', seed });
}

test('local_chat returns crisp 2-line dialogue, mentions cityMarks, and keeps +3 affinity and 1/day cooldown', () => {
  const engine = newGame('chat_local', 91);
  const cityId = engine.state.player.currentCityId;
  const person = localNpcsForCity(cityId)[0];
  engine.state.cityMarks = {
    [cityId]: {
      code: 'test_mark',
      day: engine.state.clock.dayIndex,
      pricePermille: 980,
      noteVi: 'Người trong thành vẫn bàn về bức họa cổ ở miếu đông.'
    }
  };

  const first = engine.executeCommand('social.heroes', `local_chat:${person.id}`);
  assert.equal(first.ok, true);
  assert.equal(engine.state.social.affinity[String(person.id)], 3);
  assert.ok(first.dialogue);
  assert.equal(first.dialogue.npcKind, 'local');
  assert.equal(first.dialogue.npcId, person.id);
  assert.equal(first.dialogue.messages.length, 2);
  assert.equal(first.dialogue.messages[0].side, 'npc');
  assert.equal(first.dialogue.messages[1].side, 'player');
  assert.equal(first.dialogue.isReplay, false);
  assert.equal(first.dialogue.affinity.before, 0);
  assert.equal(first.dialogue.affinity.after, 3);
  assert.equal(first.dialogue.affinity.delta, 3);
  assert.equal(first.dialogue.staminaCost, 2);
  assert.ok(
    first.dialogue.messages.some((m) => m.textVi.includes('bức họa cổ ở miếu đông')),
    'dialogue should mention active cityMark note'
  );
  assert.equal(first.dialogue.topics.length, 5);
  assert.equal(engine.state.social.chatLogs, undefined);

  const again = engine.executeCommand('social.heroes', `local_chat:${person.id}`);
  assert.equal(again.ok, false);
  assert.equal(again.errorCode, 'social.chat_cooldown');
});

test('chat returns crisp 2-line Hero dialogue and preserves affinity and cooldown', () => {
  const engine = newGame('chat_hero', 55);
  const hero = HERO_NPCS[0];
  const staminaBefore = engine.state.player.stamina;
  const first = engine.executeCommand('social.heroes', `chat:${hero.id}`);
  assert.equal(first.ok, true);
  assert.ok(first.dialogue);
  assert.equal(first.dialogue.npcKind, 'hero');
  assert.equal(first.dialogue.npcId, hero.id);
  assert.equal(first.dialogue.messages.length, 2);
  assert.equal(first.dialogue.isReplay, false);
  assert.equal(first.dialogue.staminaCost, 4);
  assert.equal(engine.state.player.stamina, staminaBefore - 4);
  assert.ok(first.dialogue.affinity.delta >= 6);
  assert.equal(engine.state.social.affinity[hero.id], first.dialogue.affinity.after);
  assert.equal(engine.state.social.chatLogs, undefined);

  const again = engine.executeCommand('social.heroes', `chat:${hero.id}`);
  assert.equal(again.ok, false);
  assert.equal(again.errorCode, 'social.chat_cooldown');
});

test('npc_chat:topic supports all 5 topics returning 2 fresh messages with 0 stamina/affinity/rng side effects', () => {
  const engine = newGame('chat_topics', 101);
  const cityId = engine.state.player.currentCityId;
  const person = localNpcsForCity(cityId)[0];
  const staminaStart = engine.state.player.stamina;
  const rngStart = engine.state.rngState;

  for (const key of ['city', 'dao', 'rumor', 'personal', 'banter']) {
    const res = engine.executeCommand('social.heroes', `npc_chat:topic:${person.id}:${key}`);
    assert.equal(res.ok, true, `topic ${key} failed: ${res.message}`);
    assert.equal(res.newMessages.length, 2);
    assert.equal(res.dialogue.messages.length, 2);
    assert.equal(res.newMessages[0].side, 'player');
    assert.equal(res.newMessages[1].side, 'npc');
    assert.ok(res.newMessages[1].textVi.trim().length > 0);
    assert.equal(res.dialogue.topics.find((t) => t.key === key)?.asked, true);
    assert.equal(engine.state.player.stamina, staminaStart);
    assert.equal(engine.state.social.affinity[String(person.id)] ?? 0, 0);
    assert.equal(engine.state.rngState, rngStart);
  }
  assert.equal(engine.state.social.chatLogs, undefined);

  const hero = HERO_NPCS[0];
  const heroStamina = engine.state.player.stamina;
  const heroRng = engine.state.rngState;
  const heroBanter = engine.executeCommand('social.heroes', `npc_chat:topic:${hero.id}:banter`);
  assert.equal(heroBanter.ok, true);
  assert.equal(heroBanter.newMessages.length, 2);
  assert.ok(heroBanter.newMessages[1].textVi.trim().length > 0);
  assert.equal(engine.state.player.stamina, heroStamina);
  assert.equal(engine.state.rngState, heroRng);

  const distantLocal = allLocalNpcs().find((p) => p.cityId !== cityId);
  const blocked = engine.executeCommand('social.heroes', `npc_chat:open:${distantLocal.id}`);
  assert.equal(blocked.ok, false);
});

test('chat topic picker uses an even grid and keeps asked topics marked', async () => {
  const { readFile } = await import('node:fs/promises');
  const modals = await readFile(new URL('../public/js/modals/place-npc-modals.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../public/styles/app.css', import.meta.url), 'utf8');
  assert.match(modals, /npc-chat-topic-grid/);
  assert.match(modals, /Chọn chuyện để nói/);
  assert.match(css, /\.npc-chat-topic-grid/);
  assert.match(css, /content: 'đã nói'/);
});

test('social.heroes keeps a single Đàm đạo button and fixes local NPC progress hint', () => {
  const engine = newGame('chat_screen', 77);
  const screen = engine.getScreen('social.heroes');
  const rows = screen.sections[0].rows;
  const heroRow = rows.find((r) => r.key.startsWith('hero:'));
  const localRow = rows.find((r) => r.key.startsWith('local:') && r.isHere);
  assert.ok(heroRow);
  assert.ok(localRow);

  assert.equal(heroRow.commands.some((c) => c.id.startsWith('npc_chat:open:')), false);
  assert.ok(heroRow.commands.some((c) => c.id.startsWith('chat:') && c.label === 'Đàm đạo'));
  assert.equal(localRow.commands.filter((c) => c.label === 'Đàm đạo').length, 1);
  assert.ok(localRow.commands[0].id.startsWith('local_chat:'));
  assert.equal(localRow.commands[0].label, 'Đàm đạo');
  assert.doesNotMatch(localRow.progress?.hint || '', /học tuyệt kỹ/i);
  assert.match(heroRow.progress?.hint || '', /học tuyệt kỹ/i);
});

test('settings chatDialog defaults to true and normalizes false', () => {
  assert.equal(normalizeSettings(null, false).chatDialog, true);
  assert.equal(normalizeSettings({ chatDialog: false }).chatDialog, false);
  assert.equal(normalizeSettings({ chatDialog: true }).chatDialog, true);
});

test('seeded determinism holds across local and hero chat dialogues', () => {
  const stripMetaTime = (snap) => {
    const copy = structuredClone(snap);
    delete copy.meta.createdUtc;
    delete copy.meta.lastPlayedUtc;
    return copy;
  };
  const a = newGame('det_a', 2026);
  const b = newGame('det_a', 2026);
  const local = localNpcsForCity(a.state.player.currentCityId)[0];

  const la = a.executeCommand('social.heroes', `local_chat:${local.id}`);
  const lb = b.executeCommand('social.heroes', `local_chat:${local.id}`);
  assert.deepEqual(la.dialogue, lb.dialogue);

  const ha = a.executeCommand('social.heroes', `chat:${HERO_NPCS[0].id}`);
  const hb = b.executeCommand('social.heroes', `chat:${HERO_NPCS[0].id}`);
  assert.deepEqual(ha.dialogue, hb.dialogue);

  const ta = a.executeCommand('social.heroes', `npc_chat:topic:${HERO_NPCS[0].id}:dao`);
  const tb = b.executeCommand('social.heroes', `npc_chat:topic:${HERO_NPCS[0].id}:dao`);
  assert.deepEqual(ta.dialogue, tb.dialogue);

  assert.equal(hashCanonical(stripMetaTime(a.serialize())), hashCanonical(stripMetaTime(b.serialize())));
});

test('compact NPC detail panel avoids duplicate role row, folds traits under Xem them, and caps mobile height', async () => {
  const engine = newGame('compact_npc_panel', 77);
  const screen = engine.getScreen('social.heroes');
  const localRow = screen.sections[0].rows.find((r) => r.key.startsWith('local:') && r.isHere);
  assert.ok(localRow);
  assert.equal(localRow.details.some((d) => d.label === 'Vai trò'), false);
  assert.equal(localRow.details.find((d) => d.label === 'Thể chất')?.isMore, undefined);
  const trait = localRow.details.find((d) => d.label === 'Đặc tính');
  if (trait) assert.equal(trait.isMore, true);

  const heroRow = screen.sections[0].rows.find((r) => r.key.startsWith('hero:'));
  const heroTrait = heroRow.details.find((d) => d.label === 'Đặc tính');
  if (heroTrait) assert.equal(heroTrait.isMore, true);

  const fs = await import('node:fs/promises');
  const mobileCss = await fs.readFile(new URL('../public/styles/mobile.css', import.meta.url), 'utf8');
  assert.match(mobileCss, /\.appraisal-bar\s*\{[^}]*max-height:\s*48%/);
  assert.match(mobileCss, /\.appraisal-bar\s+\.appraisal-head\s*\{[^}]*padding-right:\s*44px/);
  assert.doesNotMatch(mobileCss, /\.appraisal-bar\s+\.appraisal-info\s*\{[^}]*padding-right:\s*48px/);
});

test('NPC chat waits outside a rift, and beside a city event it is not hijacked by that event', async () => {
  const e = SimEngine.createNew({ campaignId: 'chat_during_gate', name: 'Lâm Trần', scenarioCode: '184', seed: 88, startCityId: 45 });
  e.state.player.stamina = 120;
  const gate = e.state.worldSim.gates.find((g) => g.anchorCityId === 45 && g.rank === 'E') || e.state.worldSim.gates[0];
  const entered = e.executeCommand('world.realms', `gate:enter:${gate.id}`);
  assert.equal(entered.ok, true, entered.message);
  assert.equal(entered.sessionUpdated, true);
  assert.equal(e.state.activeSession?.kind, 'gate');

  const local = localNpcsForCity(e.state.player.currentCityId)[0];
  for (const command of [`npc_chat:open:${local.id}`, `local_chat:${local.id}`]) {
    assert.equal(e.executeCommand('social.heroes', command).errorCode, 'session.active', 'townsfolk are out of reach inside a rift');
  }
  e.state.activeSession = { kind: 'npc_spar', titleVi: 'Luận đạo', choices: [] };
  const opened = e.executeCommand('social.heroes', `npc_chat:open:${local.id}`);
  assert.equal(opened.ok, true, opened.message);
  assert.ok(opened.dialogue);
  assert.equal(opened.sessionUpdated, false);
  assert.equal(e.state.activeSession?.kind, 'npc_spar');

  const chatted = e.executeCommand('social.heroes', `local_chat:${local.id}`);
  assert.equal(chatted.ok, true, chatted.message);
  assert.ok(chatted.dialogue);
  assert.equal(chatted.sessionUpdated, false);
  assert.equal(e.state.activeSession?.kind, 'npc_spar');

  const fs = await import('node:fs/promises');
  const appJs = await fs.readFile(new URL('../public/js/app.js', import.meta.url), 'utf8');
  const dlgIdx = appJs.indexOf('if (res.dialogue &&');
  const sesIdx = appJs.indexOf('else if (hasUpdatedSession && !isChatCmd)');
  assert.ok(dlgIdx > 0 && sesIdx > dlgIdx, 'app.js must check res.dialogue before res.session');
  assert.match(appJs, /const hasUpdatedSession = Boolean\(res\.session && \(isHeldBySession \|\| res\.sessionUpdated !== false\)\)/);
});
