import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEnemyDefenseProfile,
  buildFoeSight,
  buildPlayerDefenseProfile,
  resolveCombatMitigation,
} from '../src/modules/skills/mitigation.js';

test('legacy mitigation remains exact when mods are absent', () => {
  const enemyDefense = buildEnemyDefenseProfile({ danger: 4, element: 'hỏa', isBoss: true });
  assert.deepEqual(enemyDefense, {
    armor: 1380, flatPdrPct: 10, element: 'hỏa',
    resists: { kim: 37, mộc: 37, thủy: 12, hỏa: 65, thổ: 37, lôi: 37 },
    weaknessElements: ['thủy'],
  });
  const p = { armor: 700, resists: { hỏa: 50 }, armorPenPct: 0, elemPenPct: 0 };
  const result = resolveCombatMitigation({ rawPlayerPower: 340, rawEnemyThreat: 294, enemyDefense: enemyDefense, playerDefense: p, skillElement: null });
  assert.equal(result.offenseMult, 0.452);
  assert.equal(result.effectivePlayerDamage, 154);
  assert.equal(result.effectiveEnemyThreat, 149);
  assert.equal(result.conversionNotesVi.length, 0);
  assert.equal(result.extraNotesVi.length, 0);
});

test('conversion and extra damage bypass defenses and monster mods remain bounded', () => {
  const enemyDefense = { armor: 100000, flatPdrPct: 0, element: 'thổ', resists: { kim: 75, mộc: 75, thủy: 75, hỏa: -50, thổ: 75, lôi: 75 }, weaknessElements: [] };
  const playerDefense = { armor: 100, resists: { hỏa: 0, lôi: 0, thủy: 0 }, armorPenPct: 0, elemPenPct: 0 };
  const baseline = resolveCombatMitigation({ rawPlayerPower: 100, rawEnemyThreat: 80, enemyDefense, playerDefense });
  const converted = resolveCombatMitigation({ rawPlayerPower: 100, rawEnemyThreat: 80, enemyDefense, playerDefense, attackMods: { conversions: { hỏa: 100 }, extraDamage: {} } });
  const extra = resolveCombatMitigation({ rawPlayerPower: 100, rawEnemyThreat: 80, enemyDefense, playerDefense, attackMods: { extraDamage: { hỏa: 50, hư: 50 } } });
  assert.ok(converted.effectivePlayerDamage > baseline.effectivePlayerDamage);
  assert.ok(extra.effectivePlayerDamage > baseline.effectivePlayerDamage);
  assert.ok(Number.isFinite(converted.effectivePlayerDamage) && converted.effectivePlayerDamage >= 1);
});

test('monster mods adjust profiles, incoming threat, and foe sight badges', () => {
  const mods = { count: 6, armorMult: 1.4, flatPdrBonus: 8, allResBonus: 20, fireResBonus: 10, threatMult: 1.2, armorBreakPct: 20, physToVoidPct: 50, elemPenResistPct: 15, extraElemental: { hỏa: 20 }, rarity: 'rare', rarityVi: 'Hiếm', mods: [
    { id: 'armored_carapace', nameVi: 'Thiết Giáp', category: 'defense', iconCode: 'armor', descVi: 'Giáp tăng' },
    { id: 'elemental_ward', nameVi: 'Tụ Bảo Yêu', category: 'resist', iconCode: 'ward', descVi: 'Kháng tăng' },
    { id: 'extra_fire', nameVi: 'Hỏa Linh', category: 'offense', iconCode: 'fire', descVi: 'Hỏa tăng' },
    { id: 'phys_to_chaos', nameVi: 'Hư Hóa', category: 'offense', iconCode: 'void', descVi: 'Vật chuyển hư' },
    { id: 'armor_breaker', nameVi: 'Phá Giáp', category: 'offense', iconCode: 'break', descVi: 'Giảm giáp' },
    { id: 'hexproof_shell', nameVi: 'Hộ Thể', category: 'defense', iconCode: 'shell', descVi: 'Kháng xuyên' },
  ] };
  const profile = buildEnemyDefenseProfile({ danger: 3, element: 'hỏa', monsterMods: mods });
  assert.equal(profile.armor, 784);
  assert.equal(profile.flatPdrPct, 10);
  assert.equal(profile.resists.hỏa, 75);
  assert.equal(profile.monsterMods, mods);
  const result = resolveCombatMitigation({ rawPlayerPower: 100, rawEnemyThreat: 80, enemyDefense: profile, playerDefense: { armor: 100, resists: { hỏa: 0 }, armorPenPct: 0, elemPenPct: 0 } });
  assert.equal(result.monsterMods, mods);
  assert.ok(result.effectiveEnemyThreat > 40);
  const sight = buildFoeSight({ monsterMods: mods, lootScaling: { quantityPct: 48, rarityPct: 66 } });
  assert.deepEqual(sight.modBadges.mods.map((m) => m.id), mods.mods.map((m) => m.id));
  assert.ok(sight.lines.some((line) => line.includes('6 mod')));
  assert.equal(sight.modBadges.lootLineVi, 'Rơi +48% lượng · +66% hiếm');
});

test('player defense folds affix penetration and all mod families stay finite', () => {
  const p = buildPlayerDefenseProfile({ player: { attributes: { con: 50 }, equipment: {} }, cultivation: { resistances: {} } });
  assert.equal(typeof p.armorPenPct, 'number');
  assert.ok(p.armorPenPct <= 60 && p.elemPenPct <= 65);
});
