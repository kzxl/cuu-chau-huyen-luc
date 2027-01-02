/**
 * Turns a settled battle into a turn-by-turn script for the battle scene. The engine has already decided
 * who wins; this only spreads the outcome over blows, so it holds no randomness and never changes a result.
 */

const MIN_TURNS = 3;
const DOWN_IN_LOSS_HP = 42;
/** Uneven blows read as a fight; an even split reads as a progress bar. */
const BLOW_WEIGHTS = [1, 0.7, 1.35, 0.85, 1.15];
const ENEMY_VERBS = ['lao tới đánh trả', 'dồn lực công tới', 'áp sát phản kích'];
const DODGES = ['né được', 'đỡ gọn', 'hóa giải'];
const PLAYER_VERBS = ['áp sát ra đòn vào', 'biến chiêu đánh tiếp', 'chớp sơ hở công vào'];

export function normalizeClashEnemies(clash) {
  if (Array.isArray(clash?.enemies) && clash.enemies.length > 0) {
    return clash.enemies.slice(0, 4).map((e, idx) => ({
      id: String(e?.id || `e${idx}`),
      nameVi: String(e?.nameVi || clash.enemyName || 'Yêu vật'),
      glyph: String(e?.glyph || (e?.isBoss ? '王' : (clash.enemyGlyph || '妖'))),
      art: String(e?.art || ''),
      role: String(e?.role || (e?.isBoss ? 'boss' : 'minion')),
      power: Math.max(1, Math.trunc(Number(e?.power) || 1)),
      maxHp: Math.max(1, Math.trunc(Number(e?.maxHp) || Number(e?.power) || 100)),
      isBoss: Boolean(e?.isBoss),
    }));
  }
  const p = Math.max(1, Math.trunc(Number(clash?.enemyPower) || 100));
  return [{
    id: 'e0',
    nameVi: String(clash?.enemyName || 'Yêu vật'),
    glyph: String(clash?.enemyGlyph || '妖'),
    role: 'solo',
    power: p,
    maxHp: p,
    isBoss: false,
  }];
}

/** Splits `total` into whole parts that follow `weights` and add up to exactly `total`. */
function split(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  let seen = 0;
  let given = 0;
  return weights.map((w) => {
    seen += w;
    const upTo = Math.round((total * seen) / sum);
    const part = upTo - given;
    given = upTo;
    return part;
  });
}

const weightAt = (i) => BLOW_WEIGHTS[i % BLOW_WEIGHTS.length];

/** For each enemy: the turns it is hit in and the turn it falls in (null when the player loses). */
function planTargets(clash, enemies, mode, hitIds) {
  const ids = enemies.map((e) => e.id);
  const primaryId = ids.includes(clash.primaryEnemyId)
    ? clash.primaryEnemyId
    : (enemies.find((e) => e.isBoss) ?? enemies.reduce((best, cur) => (cur.power > best.power ? cur : best))).id;
  // Weakest first, the leader last: that is how a pack would really be worn down.
  const order = enemies.filter((e) => e.id !== primaryId).sort((a, b) => a.power - b.power).map((e) => e.id);
  order.push(primaryId);

  if (ids.length === 1) return { turns: MIN_TURNS, targetsOf: () => ids, fallsAt: () => MIN_TURNS };
  if (mode === 'single') {
    const turns = Math.max(MIN_TURNS, ids.length);
    const fall = new Map(order.map((id, i) => [id, turns - (order.length - 1 - i)]));
    const targetsOf = (turn) => [order.find((id) => fall.get(id) >= turn) ?? primaryId];
    return { turns, targetsOf, fallsAt: (id) => fall.get(id) };
  }
  const early = Math.floor(order.length / 2);
  const fall = new Map(order.map((id, i) => [id, i < early ? 2 : MIN_TURNS]));
  const first = hitIds.length > 0 ? hitIds : ids;
  return {
    turns: MIN_TURNS,
    targetsOf: (turn) => (turn === 1 ? first : ids.filter((id) => fall.get(id) >= turn)),
    fallsAt: (id) => fall.get(id),
  };
}

/**
 * Every turn the player strikes, then each enemy still standing strikes back on its own.
 * A beat's `text` is the move, `outcome` what it did: shown when the blow lands, not before.
 * Returns `{ turns, beats, playerStart, playerMax, playerHp, enemyHp }`; the last two are the end state. The
 * player's points are the real vital energy when the battle carries it, enemies' are out of 100.
 */
export function buildClashTurns(clash, autoSkillOn = true) {
  if (Array.isArray(clash?.battleSim?.beats) && clash.battleSim.beats.length > 0) {
    const battleSim = clash.battleSim;
    const foes = normalizeClashEnemies(clash);
    const rawEndHp = battleSim.enemyEndHp;
    const enemyHp = Array.isArray(rawEndHp)
      ? Object.fromEntries(foes.map((e, i) => [e.id, Math.max(0, Math.min(100, Number(rawEndHp[i] ?? 0)))]))
      : Object.fromEntries(foes.map((e) => [e.id, Math.max(0, Math.min(100, Number(rawEndHp?.[e.id] ?? (clash.win ? 0 : 100))))]));
    return {
      turns: battleSim.turns,
      beats: battleSim.beats,
      playerStart: battleSim.playerStartHp,
      playerMax: battleSim.playerMaxHp,
      playerHp: battleSim.playerEndHp,
      playerShield: battleSim.playerEndShield || 0,
      playerDomain: battleSim.playerDomain || null,
      enemyDomain: battleSim.enemyDomain || null,
      opponentSeals: battleSim.opponentSeals || [],
      enemyHp,
    };
  }
  const enemies = normalizeClashEnemies(clash);
  const isMulti = enemies.length >= 2;
  const skill = autoSkillOn ? clash.autoSkill : null;
  const dao = clash.daoTech && clash.daoTech.path && skill?.code !== `dao:${clash.daoTech.path}` ? clash.daoTech : null;
  const mode = isMulti ? (skill?.targeting || clash.targeting?.mode || (clash.skill ? 'aoe' : 'single')) : 'single';
  const isWide = mode === 'aoe' || mode === 'cleave';
  const known = new Set(enemies.map((e) => e.id));
  const plan = planTargets(clash, enemies, isWide ? mode : 'single', (clash.targeting?.hitIds || []).filter((id) => known.has(id)));
  const win = Boolean(clash.win);
  const nameOf = new Map(enemies.map((e) => [e.id, e.nameVi]));

  const hits = [];
  for (let turn = 1; turn <= plan.turns; turn += 1) for (const id of plan.targetsOf(turn)) hits.push({ turn, id });
  const damage = new Map();
  for (const e of enemies) {
    const own = hits.filter((h) => h.id === e.id && (!win || h.turn <= plan.fallsAt(e.id)));
    split(win ? 100 : 100 - DOWN_IN_LOSS_HP, own.map((h) => weightAt(h.turn - 1))).forEach((d, i) => damage.set(`${own[i].turn}:${e.id}`, d));
  }

  const blows = [];
  for (let turn = 1; turn <= plan.turns; turn += 1) {
    for (const e of enemies) if (!win || turn < plan.fallsAt(e.id)) blows.push({ turn, enemy: e });
  }
  const blood = clash.playerBlood;
  const playerMax = blood ? Math.max(1, blood.max) : 100;
  const playerStart = blood ? blood.before : 100;
  const playerHp = blood ? blood.after : win ? Math.max(22, 100 - Math.round((Number(clash.enemyPower) || 0) * 0.4)) : 8;
  const taken = split(playerStart - playerHp, blows.map((b, i) => weightAt(i) * Math.sqrt(b.enemy.power)));

  const enemyHp = Object.fromEntries(enemies.map((e) => [e.id, 100]));
  const beats = [];
  let hp = playerStart;
  let blowIndex = 0;
  for (let turn = 1; turn <= plan.turns; turn += 1) {
    const isLast = turn === plan.turns;
    const move = turn === 2 && dao ? dao : skill;
    const targets = plan.targetsOf(turn);
    const strikes = targets.map((id) => {
      const dealt = damage.get(`${turn}:${id}`) ?? 0;
      enemyHp[id] = Math.max(0, enemyHp[id] - dealt);
      return { enemyId: id, damage: dealt, hpAfter: enemyHp[id], downed: enemyHp[id] <= 0 };
    });
    const aim = targets.length > 1 ? `${targets.length} mục tiêu` : nameOf.get(targets[0]);
    const verb = move ? `thi triển ${move.nameVi} vào` : `${PLAYER_VERBS[(turn - 1) % PLAYER_VERBS.length]}`;
    const downed = strikes.filter((s) => s.downed).map((s) => nameOf.get(s.enemyId));
    beats.push({
      turn,
      side: 'player',
      kind: isLast && win ? 'finisher' : move ? 'skill' : 'strike',
      mode: targets.length > 1 ? (mode === 'cleave' ? 'cleave' : 'aoe') : 'single',
      vfx: move?.vfx || (clash.weaponTagVi ? 'slash' : 'palm'),
      glyph: move?.glyph || (clash.weaponTagVi ? '劍' : '掌'),
      skillCode: move === dao && dao ? `dao:${dao.path}` : move?.code || null,
      skillName: move?.nameVi || '',
      isAuto: Boolean(move && move === skill && (skill.source === 'equipped_skill' || skill.source === 'learned_skill')),
      isCrit: (isLast && win) || Boolean(move),
      text: `${clash.playerName} ${verb} ${aim}.`,
      outcome: downed.length > 0 ? `${downed.join(', ')} gục ngã!` : '',
      hits: strikes,
      playerHp: hp,
      playerDamage: 0,
    });

    while (blowIndex < blows.length && blows[blowIndex].turn === turn) {
      const { enemy } = blows[blowIndex];
      const dealt = taken[blowIndex];
      hp -= dealt;
      const isKnockdown = !win && blowIndex === blows.length - 1;
      beats.push({
        turn,
        side: 'enemy',
        kind: isKnockdown ? 'finisher' : 'counter',
        mode: 'single',
        vfx: 'enemy',
        glyph: enemy.glyph,
        skillCode: null,
        skillName: '',
        isAuto: false,
        isCrit: isKnockdown,
        text: isKnockdown
          ? `${enemy.nameVi} đánh bật ${clash.playerName} khỏi thế công!`
          : `${enemy.nameVi} ${ENEMY_VERBS[blowIndex % ENEMY_VERBS.length]}.`,
        outcome: dealt > 0 ? `${clash.playerName} mất ${dealt} khí huyết.` : `${clash.playerName} ${DODGES[blowIndex % DODGES.length]}!`,
        hits: [],
        attackerIds: [enemy.id],
        playerHp: hp,
        playerDamage: dealt,
      });
      blowIndex += 1;
    }
  }
  return { turns: plan.turns, beats, playerStart, playerMax, playerHp, enemyHp };
}

/** One log row for a blow: damage dealt on a player beat, damage taken on an enemy beat. */
export function clashLogEntry(beat, clash, enemies) {
  const names = new Map((enemies || []).map((e) => [e.id, e.nameVi]));
  if (beat?.side === 'system') {
    return { turn: beat?.turn || 0, tone: 'deal', text: String(beat?.text || 'Xác nhận kết quả.'), detail: '' };
  }
  if (beat?.kind === 'domain') {
    const owner = beat?.side === 'enemy' ? 'Yêu Vực' : 'Đạo Vực';
    return {
      turn: beat?.turn || 0,
      tone: beat?.side === 'enemy' ? 'take' : 'deal',
      text: `${owner} · ${beat?.domainEvent?.nameVi || beat?.text || 'Khai mở'}`,
      detail: String(beat?.outcome || ''),
    };
  }
  if (beat?.kind === 'stun') {
    return {
      turn: beat?.turn || 0,
      tone: beat?.side === 'enemy' ? 'deal' : 'take',
      text: String(beat?.text || 'Bị tê liệt, mất lượt.'),
      detail: String(beat?.outcome || 'Choáng!'),
    };
  }
  if (beat?.side === 'player') {
    const hits = Array.isArray(beat.hits) ? beat.hits : [];
    const dealt = hits.reduce((sum, hit) => sum + (Number(hit.damage) || 0), 0);
    const parts = hits.map((hit) => {
      const name = names.get(hit.enemyId) || 'Yêu vật';
      return hit.downed ? `${name} −${hit.damage} · gục` : `${name} −${hit.damage}`;
    });
    const who = beat.skillName || clash?.playerName || 'Ngươi';
    const text = dealt === 0 && Number(beat.playerHeal) > 0 ? `${who} · hồi ${beat.playerHeal}` : `${who} · gây ${dealt}`;
    return {
      turn: beat.turn,
      tone: 'deal',
      text,
      detail: [parts.join(' · '), beat.triggeredSeals?.length ? `Ấn: ${beat.triggeredSeals.map((seal) => seal.nameVi || seal).join(', ')}` : '', dealt > 0 && beat.playerHeal > 0 ? `Hồi ${beat.playerHeal}` : '', beat.domainEvent?.nameVi || ''].filter(Boolean).join(' · '),
    };
  }
  const foeId = beat?.attackerIds?.[0];
  const foe = names.get(foeId) || clash?.enemyName || 'Yêu vật';
  const taken = Math.max(0, Number(beat?.playerDamage) || 0);
  return {
    turn: beat?.turn || 0,
    tone: 'take',
    text: `${foe} · nhận ${taken}`,
    detail: [taken > 0 ? '' : String(beat?.outcome || ''), beat?.playerShield > 0 ? `Thuẫn ${beat.playerShield}` : '', beat?.playerHeal > 0 ? `Hồi ${beat.playerHeal}` : '', beat?.triggeredSeals?.length ? `Ấn: ${beat.triggeredSeals.map((seal) => seal.nameVi || seal).join(', ')}` : '', beat?.domainEvent?.nameVi || ''].filter(Boolean).join(' · '),
  };
}

/**
 * Cast share of each skill in this fight: player turns that skill is used, over player turns.
 * Selection is already settled, so an unused skill is 0%.
 */
export function skillCastPercents(script) {
  const player = (script?.beats || []).filter((beat) => beat.side === 'player');
  const total = player.length;
  const counts = {};
  for (const beat of player) {
    if (!beat.skillCode) continue;
    counts[beat.skillCode] = (counts[beat.skillCode] || 0) + 1;
  }
  const pct = {};
  for (const [code, count] of Object.entries(counts)) {
    pct[code] = total > 0 ? Math.round((count / total) * 100) : 0;
  }
  return { total, counts, pct };
}

/** A fight may stay readable, but a crowded loss must not sit on screen past this. */
export const CLASH_PLAYBACK_CAP_MS = 16000;

/** Wind-up and hold times of one beat, in milliseconds. A crowd's blows come quicker than a duel's. */
export function clashBeatTiming(beat, enemyCount = 1, fast = false, pace = 1) {
  const crowd = beat.side === 'enemy' && enemyCount >= 3;
  const windUp = crowd ? 260 : 420;
  const hold = beat.kind === 'finisher' ? 1000 : crowd ? 520 : 820;
  const scale = (fast ? 0.45 : 1) * (Number(pace) > 0 ? Number(pace) : 1);
  return { windUp: Math.round(windUp * scale), hold: Math.round(hold * scale) };
}

/** Shrink only the fights whose natural beat time runs past the playback cap. */
export function clashPace(beats, enemyCount = 1) {
  const total = (beats || []).reduce((sum, beat) => {
    const timing = clashBeatTiming(beat, enemyCount, false);
    return sum + timing.windUp + timing.hold;
  }, 0);
  if (total <= CLASH_PLAYBACK_CAP_MS) return 1;
  return CLASH_PLAYBACK_CAP_MS / total;
}
