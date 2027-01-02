import { hash32 } from './catalog.js';
import { deriveOpponentSeals, findSupportSeal } from './support-seals.js';

export const DOMAIN_DEFS = Object.freeze(Object.fromEntries([
  ['sword', 'Kiếm Vực', 'Kiếm ý gia tăng 15% sát thương mỗi lượt.'],
  ['body', 'Thể Vực', 'Thể phách giảm 15% sát thương nhận vào.'],
  ['alchemy', 'Đan Vực', 'Đan khí hồi phục sinh lực mỗi lượt.'],
  ['thunder', 'Lôi Vực', 'Lôi lực tích tụ chấn động lên đối thủ.'],
  ['formation', 'Trận Vực', 'Trận thế gây sát thương đều lên toàn địch.'],
  ['demon', 'Ma Vực', 'Ma khí bào mòn sinh lực đối thủ mỗi lượt.'],
  ['default', 'Đạo Vực', 'Đạo ý gia tăng 10% sức mạnh chiến đấu.'],
].map(([code, nameVi, descVi]) => [code, Object.freeze({ code, nameVi, durationTurns: 3, descVi })])));

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sealCount = (x) => (Array.isArray(x) ? x.length : Object.values(x || {}).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0));
const isSupportSkill = (skill) => Boolean(skill && (skill.targeting === 'support' || /heal|shield|guard|breath|spring/i.test(String(skill.code || ''))));

function formatStatus(unit) {
  return {
    burn: Number(unit?.debuffs?.burn) || 0,
    poison: Number(unit?.debuffs?.poison) || 0,
    paralysis: Number(unit?.debuffs?.shock) || 0,
    armorBreak: Number(unit?.debuffs?.shred) || 0,
    voidMark: Number(unit?.debuffs?.void_mark) || 0,
    renewal: Number(unit?.buffs?.regen) || 0,
    killingIntent: Number(unit?.buffs?.sword_intent) || 0,
  };
}

function hydrateSealList(ids) {
  const unique = [...new Set((ids || []).map((x) => (typeof x === 'string' ? x : x?.id)).filter(Boolean))];
  return unique.map((id) => {
    const found = findSupportSeal(id);
    return found ? { id: found.id, nameVi: found.nameVi, shortVi: found.shortVi } : { id, nameVi: id, shortVi: id };
  });
}

export function simulateTurnBattle({
  seed = '',
  playerName = 'Ngươi',
  playerPower = 50,
  playerMaxHp = 120,
  playerStartHp = null,
  playerEndHpHint = null,
  playerDefense = null,
  attackMods = null,
  equippedSkills = [],
  skillSeals = {},
  daoPath = '',
  enemies = [],
  enemyDefense = null,
  monsterMods = null,
  isBoss = false,
  isNpc = false,
  realmTier = 0,
  legacyWin = null,
  sealProgress = {}, allies = [], playerPassives = [], tacticalPlan = null, isHeartDemon = false,
} = {}) {
  const normalizedSkills = (Array.isArray(equippedSkills) ? equippedSkills : []).map((s) => (typeof s === 'string' ? { code: s, nameVi: s } : { ...s, code: String(s?.code || ''), nameVi: String(s?.nameVi || s?.code || '') })).filter((s) => s.code);
  const allPlayerSealIds = [...new Set(Object.values(skillSeals || {}).flat().filter(Boolean))];
  const totalSeals = sealCount(skillSeals);
  const elite = Boolean(isBoss || isNpc || (enemies || []).some((e) => e?.isBoss || e?.elite || e?.role === 'elite'));
  const scale = elite ? 1 + Math.min(0.45, Math.max(0, (normalizedSkills.length - 3) * 0.08) + totalSeals * 0.03) : 1;
  const corruptedEquipped = allPlayerSealIds.some((id) => sealProgress?.[id]?.corrupted);
  const maxHp = Math.max(1, Math.round((Number(playerMaxHp) || 120) * (corruptedEquipped ? 0.94 : 1)));
  const startHp = clamp(Math.round(Number(playerStartHp ?? maxHp)), 0, maxHp);

  const p = {
    hp: startHp,
    maxHp,
    shield: 0,
    battleQi: 40,
    domainCharge: 0,
    domain: null,
    buffs: { regen: 0, sword_intent: 0 },
    debuffs: { burn: 0, poison: 0, shock: 0, shred: 0, void_mark: 0 },
  };

  const rawEnemies = isHeartDemon && (!Array.isArray(enemies) || enemies.length <= 1)
    ? [{ id:'heart-demon', nameVi:'Tâm Ma Hóa Thân', isBoss:true, hp:Math.max(35,Math.round(playerPower*2)), power:playerPower, seals:allPlayerSealIds, daoPath }]
    : Array.isArray(enemies) && enemies.length > 0
    ? enemies.slice(0, 4)
    : [{ id: 'e0', nameVi: 'Yêu thú', glyph: '妖', hp: Math.max(35, Math.round(playerPower * 1.8)), power: Math.max(12, Math.round(playerPower * 0.55)) }];

  const foes = rawEnemies.map((e, i) => {
    const id = String(e?.id ?? `e${i}`);
    const basePower = Math.max(1, Number(e?.power) || Math.max(12, playerPower * 0.55));
    const maxFoeHp = Math.max(25, Math.round(Number(e?.maxHp ?? e?.hp ?? basePower * 2.4) || 100));
    const curHp = clamp(Math.round(Number(e?.hp ?? maxFoeHp)), 0, maxFoeHp);
    const seals = Array.isArray(e?.seals)
      ? [...new Set(e.seals.map((x) => (typeof x === 'string' ? x : x?.id)).filter(Boolean))]
      : deriveOpponentSeals({
        seed: `${seed}:${id}`,
        monsterMods: e?.mods ?? monsterMods,
        isBoss: Boolean(e?.isBoss ?? isBoss),
        realmTier,
        daoPath: e?.daoPath ?? daoPath,
        isNpc: Boolean(e?.isNpc ?? isNpc),
      });
    return {
      id,
      nameVi: String(e?.nameVi || 'Địch thủ'),
      glyph: String(e?.glyph || (e?.isBoss ? '王' : '妖')),
      isBoss: Boolean(e?.isBoss),
      daoPath: String(e?.daoPath || ''),
      maxHp: maxFoeHp,
      hp: curHp,
      shield: Math.max(0, Math.round(Number(e?.shield) || 0)),
      power: basePower * scale,
      buffs: { regen: 0, sword_intent: 0, ...(e?.buffs || {}) },
      debuffs: { burn: 0, poison: 0, shock: 0, shred: 0, void_mark: 0, ...(e?.debuffs || {}) },
      battleQi: 40,
      seals,
      cooldown: 0,
    };
  });

  const rollChance = (key, pct) => (hash32(`${seed}:${turn}:${key}`) % 100) < pct;
  const resolveConvertedDamage = (rawAmount, seals) => {
    const s = Array.isArray(seals) ? seals : [];
    const hasVoid = s.includes('convert_void');
    const hasFire = s.includes('convert_fire');
    const hasThunder = s.includes('convert_thunder');
    // 50% physical converted to element; Hư ignores armor/shred reduction while Hỏa/Lôi carry elemental resonance
    const convertedElement = hasVoid ? 'hư' : hasFire ? 'hỏa' : hasThunder ? 'lôi' : null;
    const effective = hasVoid ? rawAmount * 1.12 : (hasFire || hasThunder) ? rawAmount * 1.05 : rawAmount;
    return { effective, convertedElement, hasVoid };
  };

  const toPct = (e) => clamp(Math.round((Math.max(0, e.hp) / Math.max(1, e.maxHp)) * 100), 0, 100);
  const firstLivingFoe = () => foes.find((e) => e.hp > 0) || foes[0];
  const totalEnemyShield = () => foes.reduce((sum, e) => sum + (e.hp > 0 ? e.shield : 0), 0);
  const hasAnyPlayerSeal = (id) => allPlayerSealIds.includes(id);
  const sealScale = (id) => { const x=sealProgress?.[id]; return 1+(Math.max(1,Number(x?.tier)||1)-1)*0.15+(x?.corrupted?0.3:0); };
  const enemySealScale = 1+Math.min(0.45,Math.max(0,Number(realmTier)-1)*0.12);
  let totalHeal=0,totalShield=0,revived=false;

  const beats = [];
  const cds = Object.create(null);
  let enemyCharge = 0;
  let enemyDomain = null;
  let turn = 0;

  const snapshot = () => foes.map((e) => ({ id: e.id, nameVi: e.nameVi, hp: e.hp, maxHp: e.maxHp, hpPct: toPct(e), shield: e.shield, debuffs: { ...e.debuffs } }));
  const emit = (side, kind, text, extra = {}) => {
    const refFoe = firstLivingFoe();
    beats.push({
      turn,
      side,
      kind,
      mode: extra.mode ?? 'single',
      vfx: extra.vfx ?? kind,
      glyph: extra.glyph ?? '✦',
      skillCode: extra.skillCode ?? null,
      skillName: extra.skillName ?? '',
      isAuto: Boolean(extra.isAuto),
      isCrit: Boolean(extra.isCrit),
      text,
      outcome: extra.outcome ?? '',
      hits: Array.isArray(extra.hits) ? extra.hits : [],
      attackerIds: Array.isArray(extra.attackerIds) ? extra.attackerIds : [],
      playerHp: p.hp,
      playerShield: p.shield,
      playerDamage: Math.max(0, Math.round(Number(extra.playerDamage) || 0)),
      playerHeal: Math.max(0, Math.round(Number(extra.playerHeal) || 0)),
      playerBuffs: { ...p.buffs },
      playerDebuffs: { ...p.debuffs },
      playerStatus: formatStatus(p),
      enemyStatus: formatStatus(refFoe),
      enemyShield: totalEnemyShield(),
      enemyStates: snapshot(),
      triggeredSeals: Array.isArray(extra.triggeredSeals) ? extra.triggeredSeals : [],
      domainEvent: extra.domainEvent ?? null,
    });
  };

  function damageEnemy(e, rawAmount, ignoreDomain = false) {
    let mult = 1 + 0.15 * Math.max(0, turn - 12);
    if (e.debuffs.void_mark > 0) mult *= 1 + Math.min(3, e.debuffs.void_mark) * 0.12;
    if (!ignoreDomain && p.domain) {
      if (p.domain.code === 'sword') mult *= 1.15;
      else if (p.domain.code === 'default') mult *= 1.1;
    }
    let d = Math.max(1, Math.round(rawAmount * mult));
    const absorbed = Math.min(e.shield, d);
    e.shield -= absorbed;
    d -= absorbed;
    e.hp = Math.max(0, e.hp - d);
    return d;
  }

  function damagePlayer(rawAmount, ignoreDomain = false) {
    if (tacticalPlan?.stance === 'burst') rawAmount *= 1.12;
    if (tacticalPlan?.stance === 'guard') rawAmount *= 0.82;
    let mult = 1 + 0.15 * Math.max(0, turn - 12);
    if (p.debuffs.shred > 0) mult *= 1 + Math.min(3, p.debuffs.shred) * 0.12;
    if (p.debuffs.void_mark > 0) mult *= 1 + Math.min(3, p.debuffs.void_mark) * 0.12;
    if (!ignoreDomain && p.domain?.code === 'body') mult *= 0.85;
    if (!ignoreDomain && enemyDomain) {
      if (enemyDomain.code === 'sword') mult *= 1.15;
      else if (enemyDomain.code === 'default') mult *= 1.1;
    }
    let d = Math.max(1, Math.round(rawAmount * mult));
    const absorbed = Math.min(p.shield, d);
    p.shield -= absorbed;
    d -= absorbed;
    p.hp = Math.max(0, p.hp - d);
    return d;
  }

  const pickActiveSeals = (skill) => {
    if (skill?.code && Array.isArray(skillSeals?.[skill.code])) return skillSeals[skill.code];
    if (normalizedSkills.length === 0) return allPlayerSealIds;
    return allPlayerSealIds.length > 0 && !Object.keys(skillSeals || {}).some((k) => normalizedSkills.some((s) => s.code === k))
      ? allPlayerSealIds
      : [];
  };

  while (turn < 20 && p.hp > 0 && foes.some((e) => e.hp > 0)) {
    turn += 1;
    p.battleQi = Math.min(80, p.battleQi + 5);
    if (p.buffs.regen > 0) {
      const h = Math.min(p.maxHp - p.hp, p.buffs.regen);
      if (h > 0) { p.hp += h; totalHeal += h; }
    }
    if (playerPassives.includes('water_meridian')) {
      const r = Math.min(p.maxHp - p.hp, 6);
      if (r > 0) { p.hp += r; totalHeal += r; }
    }
    if (playerPassives.includes('sword_heart')) p.buffs.sword_intent += 1;
    if (p.debuffs.burn > 0 || p.debuffs.poison > 0) {
      const dot = (p.debuffs.burn + p.debuffs.poison) * Math.max(2, Math.round(playerPower * 0.08));
      p.hp = Math.max(0, p.hp - dot);
      if (p.hp <= 0) break;
    }

    // Player turn
    if (p.debuffs.shock >= 3) {
      p.debuffs.shock = 0;
      emit('player', 'stun', `${playerName} bị tê liệt, mất một lượt.`, { outcome: 'Choáng!' });
    } else {
      const living = foes.filter((e) => e.hp > 0);
      const ready = normalizedSkills.filter((s) => (cds[s.code] || 0) <= 0);
      const skill = ready.find((s) => isSupportSkill(s) && p.hp < p.maxHp * (tacticalPlan?.stance==='focus_heal'?0.75:0.55)) || ready[0] || null;
      const activeSeals = pickActiveSeals(skill);
      const quickDelta = activeSeals.includes('quick_cycle') ? 1 : 0;

      if (isSupportSkill(skill)) {
        const healAmt = Math.min(p.maxHp - p.hp, Math.max(8, Math.round(playerPower * 0.55)));
        p.hp += healAmt;
        p.buffs.regen = Math.max(p.buffs.regen, Math.max(4, Math.round(playerPower * 0.12)));
        p.domainCharge = Math.min(100, p.domainCharge + 25);
        cds[skill.code] = Math.max(1, (Number(skill.cooldown) || 3) - quickDelta);
        emit('player', 'skill', `${playerName} thi triển ${skill.nameVi}, hồi ${healAmt} khí huyết.`, {
          vfx: skill.vfx || 'heal',
          glyph: skill.glyph || '生',
          skillCode: skill.code,
          skillName: skill.nameVi,
          isAuto: true,
          playerHeal: healAmt,
          outcome: healAmt > 0 ? `Hồi ${healAmt}` : 'Hộ thể',
          triggeredSeals: quickDelta ? ['quick_cycle'] : [],
        });
      } else {
        const chain = activeSeals.includes('chain_aoe');
        const multi = activeSeals.includes('multistrike');
        const concentrated = activeSeals.includes('concentrated');
        const targets = chain && !concentrated ? living.slice(0, 3) : [living[0]];
        const hitList = [];
        const triggered = [];
        if (quickDelta) triggered.push('quick_cycle');
        const corruptCost=activeSeals.some((id)=>sealProgress?.[id]?.corrupted)?4:0;
        if (corruptCost) p.battleQi=Math.max(0,p.battleQi-corruptCost);
        const castQiSurge = activeSeals.includes('qi_surge') && p.battleQi >= 8;
        if (castQiSurge) {
          p.battleQi -= 8;
          triggered.push('qi_surge');
        }
        let totalDealt = 0;

        for (let tIdx = 0; tIdx < targets.length; tIdx += 1) {
          const target = targets[tIdx];
          let base = playerPower * (1 + Math.min(0.15, p.buffs.sword_intent * 0.05)) * (tacticalPlan?.stance==='burst'?1.15:1) * activeSeals.reduce((m,id)=>m*sealScale(id),1);
          if (castQiSurge && tIdx === 0) base *= 1.38;
          if (concentrated) base *= 1.45;
          if (chain && !concentrated) base *= 0.75;
          const conv = resolveConvertedDamage(base, activeSeals);
          base = conv.effective;

          const strikes = multi ? 2 : 1;
          let targetDealt = 0;
          for (let s = 0; s < strikes; s += 1) {
            targetDealt += damageEnemy(target, base * (multi ? 0.62 : 1));
          }
          if (multi && !triggered.includes('multistrike')) triggered.push('multistrike');
          if (chain && !concentrated && !triggered.includes('chain_aoe')) triggered.push('chain_aoe');
          if (concentrated && !triggered.includes('concentrated')) triggered.push('concentrated');

          if (activeSeals.includes('convert_fire')) {
            if (!triggered.includes('convert_fire')) triggered.push('convert_fire');
            for (let s = 0; s < strikes; s += 1) {
              if (rollChance(`p:fire:${target.id}:${s}`, 35)) target.debuffs.burn = Math.min(5, target.debuffs.burn + 1);
            }
          }
          if (activeSeals.includes('convert_thunder')) {
            if (!triggered.includes('convert_thunder')) triggered.push('convert_thunder');
            const shockPct = playerPassives.includes('thunder_body') ? 50 : 35;
            for (let s = 0; s < strikes; s += 1) {
              if (rollChance(`p:thunder:${target.id}:${s}`, shockPct)) target.debuffs.shock = Math.min(5, target.debuffs.shock + 1);
            }
          }
          if (activeSeals.includes('convert_void')) {
            if (!triggered.includes('convert_void')) triggered.push('convert_void');
            for (let s = 0; s < strikes; s += 1) {
              if (rollChance(`p:void:${target.id}:${s}`, 30)) target.debuffs.void_mark = Math.min(3, target.debuffs.void_mark + 1);
            }
          }
          if (activeSeals.includes('detonate_ailment') && (target.debuffs.burn > 0 || target.debuffs.poison > 0)) {
            const stacks = target.debuffs.burn + target.debuffs.poison;
            targetDealt += damageEnemy(target, playerPower * 1.8 * stacks);
            target.debuffs.burn = 0;
            target.debuffs.poison = 0;
            if (!triggered.includes('detonate_ailment')) triggered.push('detonate_ailment');
          }

          totalDealt += targetDealt;
          hitList.push({ enemyId: target.id, damage: targetDealt, hpAfter: toPct(target), downed: target.hp <= 0 });
        }

        let healAmt = 0;
        if (activeSeals.includes('life_leech')) {
          healAmt = Math.min(p.maxHp - p.hp, Math.max(1, Math.round(totalDealt * 0.1)));
          p.hp += healAmt;
          if (!triggered.includes('life_leech')) triggered.push('life_leech');
        }
        if (activeSeals.includes('fortify_shield')) {
          const gained=Math.max(1, Math.round(totalDealt * 0.25)); p.shield += gained; totalShield+=gained;
          if (!triggered.includes('fortify_shield')) triggered.push('fortify_shield');
        }

        p.domainCharge = Math.min(100, p.domainCharge + 25 + (triggered.length ? 12 : 0));
        if (skill) cds[skill.code] = Math.max(1, (Number(skill.cooldown) || 2) - quickDelta);

        const downedNames = hitList.filter((h) => h.downed).map((h) => foes.find((f) => f.id === h.enemyId)?.nameVi).filter(Boolean);
        emit('player', skill ? 'skill' : 'strike', `${playerName} gây ${totalDealt} sát thương.`, {
          mode: targets.length > 1 ? 'aoe' : 'single',
          vfx: skill?.vfx || 'slash',
          glyph: skill?.glyph || '劍',
          skillCode: skill?.code || null,
          skillName: skill?.nameVi || '',
          isAuto: Boolean(skill),
          isCrit: triggered.includes('detonate_ailment') || hitList.some((h) => h.downed),
          hits: hitList,
          playerHeal: healAmt,
          outcome: downedNames.length ? `${downedNames.join(', ')} gục ngã!` : '',
          triggeredSeals: triggered,
        });

        if (p.domainCharge >= 100 && !p.domain && (!tacticalPlan?.holdDomain || toPct(firstLivingFoe()) < 60 || enemyDomain)) {
          const d = DOMAIN_DEFS[daoPath] || DOMAIN_DEFS.default;
          p.domain = { ...d, turnsLeft: d.durationTurns };
          p.domainCharge = 0;
          emit('player', 'domain', `${playerName} khai mở ${d.nameVi}.`, {
            vfx: 'domain',
            glyph: '域',
            outcome: d.descVi,
            domainEvent: { side: 'player', code: d.code, nameVi: d.nameVi },
          });
        }

        // Enemy counter_strike fires only when player hits a surviving foe with counter_strike
        for (const hit of hitList) {
          if (p.hp <= 0 || hit.downed) continue;
          const target = foes.find((f) => f.id === hit.enemyId);
          if (!target || target.hp <= 0 || !target.seals.includes('counter_strike')) continue;
          const taken = damagePlayer(target.power * 0.35);
          emit('enemy', 'counter', `${target.nameVi} phản chấn gây ${taken} sát thương.`, {
            vfx: 'enemy',
            glyph: target.glyph,
            attackerIds: [target.id],
            playerDamage: taken,
            triggeredSeals: ['counter_strike'],
            outcome: `Phản kích ${taken}`,
          });
        }
      }
    }

    if (p.hp <= 0 && playerPassives.includes('immortal_body') && !revived) { p.hp=Math.max(1,Math.round(p.maxHp*0.25)); revived=true; }
    if (p.hp <= 0 || foes.every((e) => e.hp <= 0)) break;
    const allyHits=[]; for (const ally of allies) { const foe=firstLivingFoe(); if(!foe||foe.hp<=0) break; const dealt=damageEnemy(foe,Math.max(1,Number(ally?.power)||0)); allyHits.push({enemyId:foe.id,damage:dealt,hpAfter:toPct(foe),downed:foe.hp<=0}); }
    if(allyHits.length) emit('player','ally',`${allyHits.length} đồng minh trợ chiến.`,{hits:allyHits,attackerIds:allies.map(a=>a.id)});
    if(allies.some(a=>a?.isDaoCompanion)&&turn%3===0){const foe=firstLivingFoe();const dealt=foe?.hp>0?damageEnemy(foe,playerPower*0.25):0;const heal=Math.min(6,p.maxHp-p.hp);p.hp+=heal;totalHeal+=heal;emit('player','combo','Song Tu Hợp Kích!',{hits:foe?[{enemyId:foe.id,damage:dealt,hpAfter:toPct(foe),downed:foe.hp<=0}]:[],playerHeal:heal});}
    if(tacticalPlan?.stance==='guard'){const shield=Math.round(playerPower*0.18);p.shield+=shield;totalShield+=shield;}

    // Enemy turns
    for (const e of foes.filter((x) => x.hp > 0)) {
      e.battleQi = Math.min(80, (Number(e.battleQi) || 40) + 5);
      e.cooldown = Math.max(0, (Number(e.cooldown) || 0) - 1);
      if (e.debuffs.burn > 0 || e.debuffs.poison > 0) {
        const burnMult = e.debuffs.burn > 0 && playerPassives.includes('flame_blood') ? 1.15 : 1;
        const dot = Math.round((e.debuffs.burn * burnMult + e.debuffs.poison) * Math.max(2, Math.round(playerPower * 0.08)));
        damageEnemy(e, dot, true);
        if (e.hp <= 0) continue;
      }
      if (e.debuffs.shock >= 3) {
        e.debuffs.shock = 0;
        emit('enemy', 'stun', `${e.nameVi} bị chấn động, mất lượt.`, { attackerIds: [e.id], outcome: 'Choáng!' });
        continue;
      }

      const eMulti = e.seals.includes('multistrike');
      const eChain = e.seals.includes('chain_aoe') && !e.seals.includes('concentrated');
      const eConc = e.seals.includes('concentrated');
      const eQuick = e.seals.includes('quick_cycle');
      const triggered = [];
      let eBase = e.power;
      if (e.seals.includes('qi_surge') && e.battleQi >= 8 && e.cooldown <= 0) {
        e.battleQi -= 8;
        eBase *= 1.38;
        e.cooldown = Math.max(1, 2 - (eQuick ? 1 : 0));
        triggered.push('qi_surge');
        if (eQuick) triggered.push('quick_cycle');
      }
      if (eConc) {
        eBase *= 1.45;
        triggered.push('concentrated');
      }
      if (eChain) {
        eBase *= 0.75;
        triggered.push('chain_aoe');
      }
      const eConv = resolveConvertedDamage(eBase, e.seals);
      eBase = eConv.effective;

      const eStrikes = eMulti ? 2 : 1;
      if (eMulti) triggered.push('multistrike');
      let taken = 0;
      for (let s = 0; s < eStrikes; s += 1) {
        taken += damagePlayer(eBase * (eMulti ? 0.62 : 1));
      }
      if (eChain && p.hp > 0 && turn % 2 === 1) {
        taken += damagePlayer(eBase * 0.25);
      }

      if (e.seals.includes('convert_fire')) {
        triggered.push('convert_fire');
        for (let s = 0; s < eStrikes; s += 1) {
          if (rollChance(`e:${e.id}:fire:${s}`, 35)) p.debuffs.burn = Math.min(5, p.debuffs.burn + 1);
        }
      }
      if (e.seals.includes('convert_thunder')) {
        triggered.push('convert_thunder');
        for (let s = 0; s < eStrikes; s += 1) {
          if (rollChance(`e:${e.id}:thunder:${s}`, 35)) p.debuffs.shock = Math.min(5, p.debuffs.shock + 1);
        }
      }
      if (e.seals.includes('convert_void')) {
        triggered.push('convert_void');
        for (let s = 0; s < eStrikes; s += 1) {
          if (rollChance(`e:${e.id}:void:${s}`, 30)) p.debuffs.void_mark = Math.min(3, p.debuffs.void_mark + 1);
        }
      }
      if (eConc) {
        p.debuffs.shred = Math.min(3, p.debuffs.shred + 1);
      }
      if (e.seals.includes('fortify_shield')) {
        e.shield += Math.max(1, Math.round(e.power * 0.25));
        triggered.push('fortify_shield');
      }
      if (e.seals.includes('life_leech')) {
        e.hp = Math.min(e.maxHp, e.hp + Math.max(1, Math.round(taken * 0.1)));
        triggered.push('life_leech');
      }
      if (e.seals.includes('detonate_ailment') && (p.debuffs.burn > 0 || p.debuffs.poison > 0)) {
        const stacks = p.debuffs.burn + p.debuffs.poison;
        const burst = damagePlayer(e.power * 0.9 * stacks);
        p.debuffs.burn = 0;
        p.debuffs.poison = 0;
        triggered.push('detonate_ailment');
        emit('enemy', 'attack', `${e.nameVi} dẫn bạo dị trạng gây ${taken + burst} sát thương.`, {
          vfx: 'enemy',
          glyph: e.glyph,
          attackerIds: [e.id],
          playerDamage: taken + burst,
          triggeredSeals: triggered,
          outcome: `Bạo ${burst}`,
        });
      } else {
        emit('enemy', 'attack', `${e.nameVi} tấn công gây ${taken} sát thương.`, {
          vfx: 'enemy',
          glyph: e.glyph,
          attackerIds: [e.id],
          playerDamage: taken,
          triggeredSeals: triggered,
          outcome: taken > 0 ? `Mất ${taken}` : 'Đã đỡ',
        });
      }

      if (hasAnyPlayerSeal('counter_strike') && e.hp > 0 && p.hp > 0) {
        const cd = damageEnemy(e, playerPower * 0.45);
        emit('player', 'counter', `${playerName} phản chấn ${e.nameVi} gây ${cd} sát thương.`, {
          vfx: 'slash',
          glyph: '反',
          isAuto: true,
          hits: [{ enemyId: e.id, damage: cd, hpAfter: toPct(e), downed: e.hp <= 0 }],
          triggeredSeals: ['counter_strike'],
          outcome: e.hp <= 0 ? `${e.nameVi} gục ngã!` : `Phản ${cd}`,
        });
      }
      if (p.hp <= 0) break;
    }

    // End-of-turn Domain ticks
    if (p.domain) {
      if (p.domain.code === 'alchemy') p.hp = Math.min(p.maxHp, p.hp + 8);
      else if (p.domain.code === 'thunder') {
        const livingFoe = foes.find((f) => f.hp > 0);
        if (livingFoe) livingFoe.debuffs.shock = Math.min(5, livingFoe.debuffs.shock + 1);
      } else if (p.domain.code === 'formation') {
        for (const f of foes.filter((x) => x.hp > 0)) damageEnemy(f, 8, true);
      } else if (p.domain.code === 'demon') {
        for (const f of foes.filter((x) => x.hp > 0)) {
          damageEnemy(f, 8, true);
          p.hp = Math.min(p.maxHp, p.hp + 4);
        }
      }
      p.domain.turnsLeft -= 1;
      if (p.domain.turnsLeft <= 0) p.domain = null;
    }

    const canEnemyDomain = foes.some((e) => e.hp > 0 && (e.isBoss || e.seals.length >= 2 || (isNpc && realmTier >= 2)));
    if (canEnemyDomain && p.hp > 0) {
      enemyCharge = Math.min(100, enemyCharge + 25);
      if (enemyCharge >= 100 && !enemyDomain) {
        const enemyDomainKey = foes.find((e) => e.hp > 0 && e.daoPath)?.daoPath || (isNpc ? daoPath : 'demon');
        const d = DOMAIN_DEFS[enemyDomainKey] || DOMAIN_DEFS.demon;
        enemyDomain = { ...d, turnsLeft: d.durationTurns };
        enemyCharge = 0;
        emit('enemy', 'domain', `Đối thủ khai mở ${d.nameVi}.`, {
          vfx: 'domain',
          glyph: '魔',
          outcome: d.descVi,
          domainEvent: { side: 'enemy', code: d.code, nameVi: d.nameVi },
        });
      }
    }
    if (enemyDomain && p.hp > 0) {
      if (enemyDomain.code === 'formation' || enemyDomain.code === 'demon') damagePlayer(8, true);
      else if (enemyDomain.code === 'thunder') p.debuffs.shock = Math.min(5, p.debuffs.shock + 1);
      else if (enemyDomain.code === 'alchemy') {
        const f = firstLivingFoe();
        if (f && f.hp > 0) f.hp = Math.min(f.maxHp, f.hp + 8);
      }
      enemyDomain.turnsLeft -= 1;
      if (enemyDomain.turnsLeft <= 0) enemyDomain = null;
    }

    for (const k of Object.keys(cds)) cds[k] = Math.max(0, cds[k] - 1);
  }

  const simWin = foes.every((e) => e.hp <= 0) && p.hp > 0;
  const win = legacyWin == null ? simWin : Boolean(legacyWin);
  if (legacyWin != null && win !== simWin) {
    emit('system', 'verdict', win ? 'Kết quả trận đấu được xác nhận thắng.' : 'Kết quả trận đấu được xác nhận bại.', { outcome: win ? 'win' : 'loss' });
  }

  const enemyEndHp = Object.fromEntries(foes.map((e) => [e.id, win ? 0 : toPct(e)]));
  if (!win && Object.values(enemyEndHp).every((v) => v <= 0) && foes.length > 0) {
    enemyEndHp[foes[0].id] = 1;
  }
  const playerEndHp = playerEndHpHint != null
    ? clamp(Math.round(Number(playerEndHpHint)), 0, maxHp)
    : (win ? Math.max(1, p.hp) : p.hp);

  const opponentSeals = hydrateSealList(foes.flatMap((e) => e.seals));
  const enrageNote = turn > 12 ? ` (Sát Khí Bạo Phát hiệp ${turn})` : '';
  const staminaMitigationPct=clamp(Math.round((totalHeal+totalShield)/Math.max(1,maxHp)*100),0,45);
  return {
    turns: turn,
    beats,
    win,
    simWin,
    playerStartHp: startHp,
    playerEndHp,
    playerMaxHp: maxHp,
    playerEndShield: p.shield,
    enemyEndHp,
    playerDomain: p.domain,
    enemyDomain,
    opponentSeals,
    staminaMitigationPct, totalHeal, totalShield,
    summaryVi: win ? `Giao tranh ${turn} hiệp${enrageNote}: Đạo hữu chiến thắng.` : `Giao tranh ${turn} hiệp${enrageNote}: trận chiến khép lại.`,
  };
}

export function runWoodenDummySim({turns=10,targetPower=60,equippedSkills=[],skillSeals={},sealProgress={},daoPath='',allies=[],playerPassives=[],tacticalPlan=null}={}) {
  const result=simulateTurnBattle({seed:'wooden-dummy',playerPower:targetPower,equippedSkills,skillSeals,sealProgress,daoPath,allies,playerPassives,tacticalPlan,enemies:[{id:'dummy',nameVi:'Mộc Nhân',hp:99999,maxHp:99999,power:Math.max(8,targetPower*0.35)}]});
  const sampleBeats=result.beats.filter(b=>b.side==='player').slice(0,Math.max(0,Math.min(4,turns)));
  const totalDamage=result.beats.flatMap(b=>b.hits||[]).reduce((n,h)=>n+(h.damage||0),0);
  return {turns:Math.min(result.turns,Math.max(0,turns)),totalDamage,avgDpsPerTurn:totalDamage/Math.max(1,result.turns),totalHeal:result.totalHeal||0,totalShield:result.totalShield||0,domainActivations:result.beats.filter(b=>b.kind==='domain'&&b.side==='player').length,sealTriggers:result.beats.flatMap(b=>b.triggeredSeals||[]),summaryVi:`Mộc Nhân: ${totalDamage} sát thương trong ${result.turns} lượt.`,sampleBeats};
}
