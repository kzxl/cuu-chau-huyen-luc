/**
 * MapCanvas hover tooltip and entity inspector drawers (Gate, Wild Lair, Realm, City).
 * Split from map-canvas.js.
 */
import { formatInt } from '@kzxl/zerojs/text';
import { artFigure, el, isCompactLayout, leaderRow } from './dom-utils.js';

export const REALM_TIER_NAMES = [
  'Phàm Nhân',
  'Luyện Khí',
  'Trúc Cơ',
  'Kim Đan',
  'Nguyên Anh',
  'Hóa Thần',
];

export const ELEMENT_LABELS = {
  gold: 'Kim · Tiên Đạo',
  jade: 'Mộc · Linh Đạo',
  azure: 'Thủy · Huyền Minh',
  violet: 'Tinh · Tử Khí',
  crimson: 'Hỏa · Chu Tước',
};

export function elementVar(element) {
  switch (element) {
    case 'gold': return 'var(--mystic-gold)';
    case 'jade': return 'var(--mystic-jade)';
    case 'azure': return 'var(--mystic-azure)';
    case 'violet': return 'var(--mystic-violet)';
    case 'crimson': return 'var(--mystic-crimson)';
    default: return 'var(--seal)';
  }
}

export function elementSoftVar(element) {
  switch (element) {
    case 'gold': return 'var(--mystic-gold-soft)';
    case 'jade': return 'var(--mystic-jade-soft)';
    case 'azure': return 'var(--mystic-azure-soft)';
    case 'violet': return 'var(--mystic-violet-soft)';
    case 'crimson': return 'var(--mystic-crimson-soft)';
    default: return 'var(--seal-soft)';
  }
}

export function renderTooltip(entity, clientX, clientY) {
  const tip = this.tooltip;
  if (!tip) return;
  if (!entity) {
    tip.classList.add('hidden');
    return;
  }
  tip.innerHTML = '';
  if (entity.kind === 'city') {
    const c = entity.data;
    const heroes = c.presentHeroes?.length ? ` · ${c.presentHeroes.length} danh sĩ` : '';
    const sigs = this.scene?.signals || {};
    const sigLabels = [];
    if (sigs.auction && Number(sigs.auction.cityId) === c.id) sigLabels.push('Đấu Giá');
    if (sigs.tournament && Number(sigs.tournament.cityId) === c.id) sigLabels.push('Đại Hội');
    if (sigs.calamity && Number(sigs.calamity.cityId) === c.id) sigLabels.push('Đại Kiếp');
    if (sigs.abode && Number(sigs.abode.cityId) === c.id) sigLabels.push('Động Phủ');
    if ((sigs.escortCityIds || []).some((e) => Number(e.cityId) === c.id)) sigLabels.push('Hộ Pháp');
    tip.append(
      el('div', 'map-tooltip-title', `${c.nameVi}${c.underSiege ? ' (Tranh linh mạch)' : ''}`),
      el('div', 'map-tooltip-sub', `${c.regionVi}${c.factionNameVi ? ` · ${c.factionNameVi}` : ''} · Giá ${(c.priceFactorPermille / 1000).toFixed(2)}×${heroes}`)
    );
    if (c.wonderVi) tip.append(el('div', 'map-tooltip-sub', `Kỳ quan: ${c.wonderVi}`));
    if (sigLabels.length > 0) {
      tip.append(el('div', 'map-tooltip-sub', `Sự kiện: ${sigLabels.join(' · ')}`));
    }
    if (c.bestTradeHintVi) {
      tip.append(el('div', 'map-tooltip-sub', `Thương cơ: ${c.bestTradeHintVi}`));
    }
  } else if (entity.kind === 'event') {
    const { title, placeVi, daysLeft } = entity.data;
    tip.append(
      el('div', 'map-tooltip-title', title),
      el('div', 'map-tooltip-sub', `${placeVi}${daysLeft != null ? ` · Còn ${daysLeft} ngày` : ''}`)
    );
  } else if (entity.kind === 'gate') {
    const g = entity.data;
    tip.append(
      el('div', 'map-tooltip-title', `${g.titleVi} (Cấp ${g.rank})`),
      el('div', 'map-tooltip-sub', `${g.isRedGate ? 'Huyết Môn · ' : ''}Gần ${g.anchorCityNameVi} · Còn ${g.daysRemaining} ngày trước Bạo Động`)
    );
  } else if (entity.kind === 'wildSite') {
    const c = entity.data;
    tip.append(
      el('div', 'map-tooltip-title', c.wildSite.nameVi),
      el('div', 'map-tooltip-sub', `Ngoài thành ${c.nameVi} · ${c.wildSite.biomeNameVi}`)
    );
  } else if (entity.kind === 'realm') {
    const r = entity.data;
    const req = REALM_TIER_NAMES[r.minRealmTier] || 'Phàm Nhân';
    const cd = r.cooldownDays > 0 ? ` · Hồi ${r.cooldownDays}n` : '';
    tip.append(
      el('div', 'map-tooltip-title', `${r.nameHan} · ${r.nameVi}`),
      el('div', 'map-tooltip-sub', `${r.regionVi} · ${r.isUnlocked ? 'Đã mở' : `Cần ${req}`}${cd}`)
    );
  } else if (entity.kind === 'traveller') {
    const t = entity.data;
    const roleMap = {
      nemesis: 'Tử Địch',
      army: 'Đệ tử trợ trận',
      rival: 'Thương thủ',
      caravan: 'Linh chu',
      npc: 'Danh sĩ',
    };
    tip.append(
      el('div', 'map-tooltip-title', t.labelVi || 'Lữ khách'),
      el('div', 'map-tooltip-sub', roleMap[t.kind] || 'Hành giả')
    );
  }

  const rect = this.viewport.getBoundingClientRect();
  const x = Math.min(rect.width - 220, Math.max(12, clientX - rect.left + 14));
  const y = Math.min(rect.height - 64, Math.max(12, clientY - rect.top + 14));
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
  tip.classList.remove('hidden');
}

export function renderGateInspector(box, gate) {
  box.classList.remove('hidden');
  box.innerHTML = '';

  const scroller = el('div', 'map-inspector-scroll');
  const head = el('div', 'inspector-head');
  const titleWrap = el('div');
  titleWrap.append(
    el('div', 'inspector-title', gate.titleVi),
    el('div', 'inspector-sub', `${gate.rankTitleVi || `Cấp ${gate.rank}`} · Gần ${gate.anchorCityNameVi}`)
  );
  const badge = el('span', `gate-rank-badge is-${gate.colorKey || 'azure'}`, gate.isRedGate ? '血' : gate.rank);
  const headActions = el('div', 'inspector-head-actions');
  headActions.append(badge, this.buildCloseBtn());
  head.append(titleWrap, headActions);
  scroller.appendChild(head);

  if (gate.isRedGate) {
    const warn = el('div', 'advice-bar is-warn', 'Huyết Môn khóa đường lui! Cần đánh thắng Yêu Vương hoặc dùng Hộ Mạch Phù phá không.');
    warn.style.marginBottom = '8px';
    scroller.appendChild(warn);
  }
  scroller.appendChild(el('p', 'mystic-lore', gate.loreVi || ''));
  scroller.appendChild(leaderRow('Cảnh giới khuyên dùng', REALM_TIER_NAMES[gate.minRealmTier] || 'Phàm Nhân'));
  scroller.appendChild(leaderRow('Hạn Bạo Động', `Còn ${gate.daysRemaining} ngày`));
  scroller.appendChild(leaderRow('Phần thưởng lõi', gate.coreNameVi || 'Yêu Hạch'));
  if (gate.hasDoubleDungeon) {
    scroller.appendChild(leaderRow('Khí tức bất thường', 'Có dấu hiệu Song Trọng Bí Cảnh'));
  }

  const actions = el('div', 'travel-list');
  const enterBtn = el('button', `btn ${gate.isRedGate ? 'btn-danger' : 'btn-seal'}`, `Tiến Vào Cổng Cấp ${gate.rank}`);
  enterBtn.type = 'button';
  enterBtn.addEventListener('click', () => this.onMysticAction?.(`gate:enter:${gate.id}`));
  actions.appendChild(enterBtn);

  const anchorBtn = el('button', 'btn btn-ghost btn-sm', `Xem ${gate.anchorCityNameVi}`);
  anchorBtn.type = 'button';
  anchorBtn.addEventListener('click', () => this.focusCity(gate.anchorCityId));
  actions.appendChild(anchorBtn);

  scroller.appendChild(actions);
  box.appendChild(scroller);
}

export function renderWildLairInspector(box, lair) {
  box.classList.remove('hidden');
  box.innerHTML = '';

  const scroller = el('div', 'map-inspector-scroll');
  const head = el('div', 'inspector-head');
  const titleWrap = el('div');
  titleWrap.append(
    el('div', 'inspector-title', lair.nameVi),
    el('div', 'inspector-sub', `${lair.biomeNameVi || lair.biome} · Hệ ${lair.elementLabelVi || lair.element}`)
  );
  const badge = el('span', 'seal-stamp', lair.bossGlyph || '獸');
  badge.style.width = '28px';
  badge.style.height = '28px';
  badge.style.fontSize = '15px';
  const headActions = el('div', 'inspector-head-actions');
  headActions.append(badge, this.buildCloseBtn());
  head.append(titleWrap, headActions);
  scroller.appendChild(head);

  scroller.appendChild(el('p', 'mystic-lore', lair.loreVi || ''));
  scroller.appendChild(leaderRow('Thủ lĩnh hang ổ', lair.bossNameVi));
  scroller.appendChild(leaderRow('Cảnh giới khuyên dùng', REALM_TIER_NAMES[lair.minRealmTier] || 'Phàm Nhân'));
  scroller.appendChild(leaderRow('Nguy cơ', `${lair.danger}/5`));
  scroller.appendChild(leaderRow('Thành gần', lair.anchorCityNameVi || '—'));
  if (lair.dropNamesVi?.length) {
    scroller.appendChild(leaderRow('Có thể rơi', lair.dropNamesVi.join(' · ')));
  }

  const actions = el('div', 'travel-list');
  const enterBtn = el('button', 'btn btn-seal', 'Tiến Vào Hang Ổ (3 nhịp)');
  enterBtn.type = 'button';
  enterBtn.addEventListener('click', () => this.onMysticAction?.(`wild:enter:lair:${lair.code}`));
  actions.appendChild(enterBtn);

  const bestiaryBtn = el('button', 'btn btn-sm', 'Bách Khoa Yêu Quái');
  bestiaryBtn.type = 'button';
  bestiaryBtn.addEventListener('click', () => this.onOpenScreen?.('world.chronicle', { filterChip: 'bestiary' }));
  actions.appendChild(bestiaryBtn);

  if (lair.anchorCityId) {
    const anchorBtn = el('button', 'btn btn-ghost btn-sm', `Xem ${lair.anchorCityNameVi || 'thành gần'}`);
    anchorBtn.type = 'button';
    anchorBtn.addEventListener('click', () => this.focusCity(lair.anchorCityId));
    actions.appendChild(anchorBtn);
  }
  scroller.appendChild(actions);
  box.appendChild(scroller);
}

export function renderWildSiteInspector(box, city) {
  const site = city.wildSite;
  const isNear = city.id === this.scene.currentCityId;
  const isHere = isNear && Boolean(this.scene.isOutsideCity);
  box.classList.remove('hidden');
  box.innerHTML = '';

  const scroller = el('div', 'map-inspector-scroll');
  const head = el('div', 'inspector-head');
  const titleWrap = el('div');
  titleWrap.append(
    el('div', 'inspector-title', site.nameVi),
    el('div', 'inspector-sub', `Ngoài thành ${city.nameVi} · ${site.biomeNameVi}`)
  );
  const badge = el('span', 'seal-stamp', isHere ? '駐' : site.glyph);
  badge.style.width = '28px';
  badge.style.height = '28px';
  badge.style.fontSize = '15px';
  const headActions = el('div', 'inspector-head-actions');
  headActions.append(badge, this.buildCloseBtn());
  head.append(titleWrap, headActions);
  scroller.appendChild(head);

  scroller.appendChild(el('p', 'mystic-lore', site.descVi));
  scroller.appendChild(leaderRow('Nguy cơ', `${Math.max(1, city.dangerLevel ?? 1)}/5`));
  scroller.appendChild(leaderRow('Có thể gặp', 'Yêu thú · Linh liệu · Danh sĩ'));
  if (!isNear) scroller.appendChild(leaderRow('Đường đi', `Tới ${city.nameVi} trước`));

  const actions = el('div', 'travel-list');
  const addAction = (label, cls, run) => {
    const btn = el('button', cls, label);
    btn.type = 'button';
    btn.addEventListener('click', run);
    actions.appendChild(btn);
  };
  if (isHere) {
    addAction('Thám hiểm (3 nhịp)', 'btn btn-seal', () => this.onQuickAction?.('explore'));
    addAction(`Về ${city.nameVi}`, 'btn btn-sm', () => this.onMysticAction?.('wild:home'));
  } else if (isNear) {
    addAction('Ra ngoài thành', 'btn btn-seal', () => this.onMysticAction?.(`wild:site:${city.id}`));
  } else {
    addAction(`Xem ${city.nameVi}`, 'btn btn-seal', () => this.focusCity(city.id));
  }
  scroller.appendChild(actions);
  box.appendChild(scroller);
}

export function renderRealmInspector(box, realm) {
  const cult = this.scene.mystic?.cultivation;
  box.classList.remove('hidden');
  box.innerHTML = '';

  const scroller = el('div', 'map-inspector-scroll');
  const head = el('div', 'inspector-head');
  const titleWrap = el('div');
  titleWrap.append(
    el('div', 'inspector-title', realm.nameVi),
    el('div', 'inspector-sub', `${realm.regionVi} · ${ELEMENT_LABELS[realm.element] || realm.element}`)
  );

  const badge = el('span', 'mystic-realm-seal', realm.nameHan);
  badge.style.borderColor = elementVar(realm.element);
  badge.style.color = elementVar(realm.element);
  badge.style.background = elementSoftVar(realm.element);

  const headActions = el('div', 'inspector-head-actions');
  headActions.append(badge, this.buildCloseBtn());
  head.append(titleWrap, headActions);
  scroller.appendChild(head);

  scroller.appendChild(el('p', 'mystic-lore', realm.loreVi));
  scroller.appendChild(leaderRow('Kỳ bảo đặc hữu', realm.specialtyVi));
  scroller.appendChild(leaderRow('Cảnh giới yêu cầu', REALM_TIER_NAMES[realm.minRealmTier] || 'Phàm Nhân'));
  scroller.appendChild(leaderRow('Độ hiểm trở', `${realm.dangerLevel}/5`));
  scroller.appendChild(leaderRow('Thành trì tiếp giáp', realm.anchorCityNameVi));
  scroller.appendChild(leaderRow('Trạng thái', realm.isDiscovered ? 'Đã khám phá' : 'Chưa từng đặt chân'));
  if (realm.cooldownDays > 0) {
    scroller.appendChild(leaderRow('Hồi phục linh khí', `Còn ${realm.cooldownDays} ngày`));
  }

  if (realm.celestialBoostVi) {
    const boost = el('div', 'advice-bar mystic-boost-bar', `Thiên tượng cộng hưởng: ${realm.celestialBoostVi}`);
    boost.style.marginTop = '8px';
    scroller.appendChild(boost);
  }

  const actions = el('div', 'travel-list');
  const delveBtn = el('button', 'travel-btn mystic-action-btn');
  delveBtn.type = 'button';
  delveBtn.disabled = !realm.isUnlocked || realm.cooldownDays > 0;
  const dlvTop = el('div', 'travel-btn-top');
  dlvTop.append(el('span', '', 'Thám hiểm 3 tầng (Mạo hiểm)'), el('span', 'tabular', realm.cooldownDays > 0 ? `Chờ ${realm.cooldownDays}n` : '3 tầng'));
  delveBtn.append(
    dlvTop,
    el('div', 'travel-btn-meta',
      !realm.isUnlocked
        ? `Tạm khóa: cần cảnh giới ${REALM_TIER_NAMES[realm.minRealmTier] || ''}`
        : realm.cooldownDays > 0
          ? `Linh khí đang hội tụ, mở lại sau ${realm.cooldownDays} ngày.`
          : 'Ngoại Vi → Nội Điện → Cấm Địa. Tự chọn rút lui giữ bảo hay tiến sâu săn cực phẩm!')
  );
  delveBtn.addEventListener('click', () => this.onMysticAction?.(`delve:start:${realm.code}`));
  actions.appendChild(delveBtn);

  const exploreBtn = el('button', 'travel-btn');
  exploreBtn.type = 'button';
  exploreBtn.disabled = !realm.isUnlocked || realm.cooldownDays > 0;
  const expTop = el('div', 'travel-btn-top');
  expTop.append(el('span', '', 'Thám hiểm nhanh'), el('span', 'tabular', realm.cooldownDays > 0 ? `Chờ ${realm.cooldownDays}n` : 'Kỳ bảo'));
  exploreBtn.append(
    expTop,
    el('div', 'travel-btn-meta',
      !realm.isUnlocked
        ? `Tạm khóa: cần cảnh giới ${REALM_TIER_NAMES[realm.minRealmTier] || ''}`
        : realm.cooldownDays > 0
          ? `Linh khí đang hội tụ, mở lại sau ${realm.cooldownDays} ngày.`
          : 'Thu hoạch kỳ trân, nhận Tu Vi, Linh khí, Danh vọng và vật phẩm.')
  );
  exploreBtn.addEventListener('click', () => this.onMysticAction?.(`mystic:explore:${realm.code}`));
  actions.appendChild(exploreBtn);

  const medBtn = el('button', 'travel-btn');
  medBtn.type = 'button';
  medBtn.disabled = !realm.isUnlocked;
  const medTop = el('div', 'travel-btn-top');
  medTop.append(el('span', '', 'Tĩnh tọa hấp linh'), el('span', 'tabular', '1 ngày'));
  medBtn.append(
    medTop,
    el('div', 'travel-btn-meta',
      !realm.isUnlocked
        ? `Tạm khóa: cần cảnh giới ${REALM_TIER_NAMES[realm.minRealmTier] || ''}`
        : 'Hồi phục Linh khí, tăng Tu Vi, giảm 15 Mệt mỏi & 22 Căng thẳng.')
  );
  medBtn.addEventListener('click', () => this.onMysticAction?.(`mystic:meditate:${realm.code}`));
  actions.appendChild(medBtn);

  if (cult?.canBreakthrough) {
    const btBtn = el('button', 'btn btn-seal', 'Đột phá cảnh giới ngay');
    btBtn.type = 'button';
    btBtn.addEventListener('click', () => this.onMysticAction?.('mystic:breakthrough'));
    actions.appendChild(btBtn);
  }

  const anchorBtn = el('button', 'btn btn-ghost btn-sm', `Xem thành ${realm.anchorCityNameVi}`);
  anchorBtn.type = 'button';
  anchorBtn.addEventListener('click', () => this.focusCity(realm.anchorCitadelId));
  actions.appendChild(anchorBtn);

  scroller.appendChild(actions);
  box.appendChild(scroller);
}

export function renderCityInspector(box, city) {
  box.classList.remove('hidden');
  box.innerHTML = '';

  const scroller = el('div', 'map-inspector-scroll');
  const head = el('div', 'inspector-head');
  const titleWrap = el('div');
  titleWrap.append(
    el('div', 'inspector-title', city.nameVi),
    el('div', 'inspector-sub', `${city.regionVi}${city.factionNameVi ? ` · ${city.factionNameVi}` : ''}`)
  );

  const cityGlyph = city.id === this.scene.currentCityId && !this.scene.isOutsideCity ? '駐' : city.tier === 'village' ? '村' : city.tier === 'capital' ? '都' : '城';
  const badge = el('span', 'seal-stamp', cityGlyph);
  badge.style.width = '28px';
  badge.style.height = '28px';
  badge.style.fontSize = '15px';

  const headActions = el('div', 'inspector-head-actions');
  headActions.append(badge, this.buildCloseBtn());
  head.append(titleWrap, headActions);
  scroller.appendChild(head);
  if (city.art) scroller.appendChild(artFigure(city.art, city.wonderVi ? `Kỳ quan: ${city.wonderVi}` : ''));

  if (city.underSiege) {
    const warNote = el('div', 'advice-bar is-warn', 'Các tông môn đang tranh linh mạch tại đây! Giá phường thị biến động mạnh.');
    warNote.style.marginBottom = '8px';
    scroller.appendChild(warNote);
  }

  if (city.marketShockVi) {
    const shockSign = city.marketShockDelta >= 0 ? '+' : '';
    const shockPct = Math.round((city.marketShockDelta || 0) / 10);
    const shockNote = el('div', 'advice-bar mystic-boost-bar', `Giá biến động (${shockSign}${shockPct}%): ${city.marketShockVi}`);
    shockNote.style.marginBottom = '8px';
    scroller.appendChild(shockNote);
  }

  scroller.appendChild(leaderRow('Hệ số giá', `${(city.priceFactorPermille / 1000).toFixed(2)}×`));
  scroller.appendChild(leaderRow('Đặc sản chính', city.primarySpecialtyVi || '—'));
  if (city.secondarySpecialtyVi) {
    scroller.appendChild(leaderRow('Đặc sản phụ', city.secondarySpecialtyVi));
  }
  scroller.appendChild(leaderRow('Địa hình', city.topographyVi || city.biomeVi || '—'));
  scroller.appendChild(leaderRow('Nguy cơ', `${city.dangerLevel}/5`));
  if (city.governorNameVi) {
    scroller.appendChild(leaderRow('Trấn thủ', city.governorNameVi));
  }
  if (city.spyLevel > 0) {
    scroller.appendChild(leaderRow('Truyền âm phù', `Cấp ${city.spyLevel}`));
  }
  if (city.storedItemsSummaryVi) {
    scroller.appendChild(leaderRow('Hàng ký gửi', city.storedItemsSummaryVi));
  }

  if (city.resourceNamesVi?.length > 0) {
    scroller.appendChild(leaderRow('Tài nguyên địa phương', city.resourceNamesVi.join(' · ')));
  }
  const localLairs = (this.scene.wildLairs || []).filter((l) => Number(l.anchorCityId) === city.id && l.discovered);
  if (localLairs.length > 0) {
    const lWrap = el('div', 'city-present-heroes');
    lWrap.appendChild(el('div', 'vital-label', `Hang ổ lân cận (${localLairs.length}):`));
    const lList = el('div', 'hero-pill-list');
    for (const l of localLairs) {
      const lp = el('button', 'hero-pill', `${l.bossGlyph || '獸'} ${l.nameVi}`);
      lp.type = 'button';
      lp.addEventListener('click', () => this.focusWildLair(l.id));
      lList.appendChild(lp);
    }
    lWrap.appendChild(lList);
    scroller.appendChild(lWrap);
  }
  const localGates = (this.scene.gates || []).filter((g) => Number(g.anchorCityId) === city.id);
  if (localGates.length > 0) {
    const gWrap = el('div', 'city-present-heroes');
    gWrap.appendChild(el('div', 'vital-label', `Liệt phùng gần đây (${localGates.length}):`));
    const gList = el('div', 'hero-pill-list');
    for (const g of localGates) {
      const gp = el('button', 'hero-pill', `${g.rank}: ${g.titleVi}`);
      gp.type = 'button';
      gp.addEventListener('click', () => this.focusGate(g.id));
      gList.appendChild(gp);
    }
    gWrap.appendChild(gList);
    scroller.appendChild(gWrap);
  }
  if (city.bestTradeHintVi) {
    const tradeNote = el('div', 'advice-bar', `Thương cơ: ${city.bestTradeHintVi}`);
    tradeNote.style.marginBottom = '8px';
    scroller.appendChild(tradeNote);
  }

  if (city.presentHeroes && city.presentHeroes.length > 0) {
    const wrap = el('div', 'city-present-heroes');
    wrap.appendChild(el('div', 'vital-label', `Người có mặt (${city.presentHeroes.length}):`));
    const list = el('div', 'hero-pill-list');
    for (const h of city.presentHeroes) {
      const tag = h.isNemesis ? ' [Tử Địch]' : h.escortPending ? ' [Hộ Pháp]' : '';
      const pill = el('button', 'hero-pill', `${h.nameVi}${tag}`);
      pill.type = 'button';
      pill.title = `${h.nameVi} · Hảo cảm ${h.affinity ?? 0}/100`;
      pill.addEventListener('click', () => this.onOpenScreen?.('social.heroes', { filterChip: 'here' }));
      list.appendChild(pill);
    }
    wrap.appendChild(list);
    scroller.appendChild(wrap);
  }

  const sig = this.scene.signals || {};
  const sigActions = [];
  if (sig.auction && Number(sig.auction.cityId) === city.id) {
    sigActions.push({ label: 'Tham gia Đấu Giá Hội', cls: 'btn btn-sm btn-seal', run: () => this.onMysticAction?.('auction:join') });
  }
  if (sig.tournament && Number(sig.tournament.cityId) === city.id) {
    sigActions.push({ label: `Vào ${sig.tournament.titleVi}`, cls: 'btn btn-sm btn-seal', run: () => this.onMysticAction?.('tournament:enter') });
  }
  if (sig.calamity && Number(sig.calamity.cityId) === city.id) {
    sigActions.push({ label: `Cứu viện ${sig.calamity.titleVi}`, cls: 'btn btn-sm btn-danger', run: () => this.onOpenScreen?.('society.espionage') });
  }
  if (sig.abode && Number(sig.abode.cityId) === city.id && sig.abode.hasLoot) {
    sigActions.push({ label: `Thu hoạch ${sig.abode.nameVi}`, cls: 'btn btn-sm', run: () => this.onMysticAction?.('abode:collect') });
  }
  for (const letter of sig.letters || []) {
    if (Number(letter.cityId) === city.id) {
      sigActions.push({ label: letter.titleVi, cls: 'btn btn-sm btn-seal', run: () => this.onOpenScreen?.('social.letters') });
    }
  }
  for (const esc of (sig.escortCityIds || [])) {
    if (Number(esc.cityId) === city.id) {
      sigActions.push({ label: `Hộ pháp ${esc.npcNameVi}`, cls: 'btn btn-sm btn-seal', run: () => this.onMysticAction?.(`help_npc_bt:${esc.npcId}`) });
    }
  }
  if (sigActions.length > 0) {
    const sigWrap = el('div', 'city-hub-actions');
    for (const sa of sigActions) {
      const b = el('button', sa.cls, sa.label);
      b.type = 'button';
      b.addEventListener('click', sa.run);
      sigWrap.appendChild(b);
    }
    scroller.appendChild(sigWrap);
  }

  if (city.id === this.scene.currentCityId) {
    const actionsGrid = el('div', 'city-hub-actions');
    const items = [
      { label: 'Phường Thị', cls: 'btn btn-sm btn-seal', run: () => this.onOpenScreen?.('trade.bazaar') },
      this.scene.isOutsideCity
        ? { label: 'Về thành', cls: 'btn btn-sm', run: () => this.onMysticAction?.('wild:home') }
        : { label: 'Ra ngoài thành', cls: 'btn btn-sm', run: () => { this.selectWildSite(city.id); this.onMysticAction?.(`wild:site:${city.id}`); } },
      { label: 'Động Phủ', cls: 'btn btn-sm', run: () => this.onOpenScreen?.('trade.estate') },
      this.scene.isOutsideCity
        ? { label: 'Thám hiểm', cls: 'btn btn-sm', run: () => this.onQuickAction?.('explore') }
        : { label: 'Du ngoạn', cls: 'btn btn-sm', run: () => this.onQuickAction?.('explore') },
      { label: 'Tĩnh tọa', cls: 'btn btn-sm btn-ghost', run: () => this.onQuickAction?.('rest') },
    ];
    for (const item of items) {
      const btn = el('button', item.cls, item.label);
      btn.type = 'button';
      btn.addEventListener('click', item.run);
      actionsGrid.appendChild(btn);
    }
    scroller.appendChild(actionsGrid);
    box.appendChild(scroller);
    return;
  }

  const travelList = el('div', 'travel-list');
  for (const q of city.quotes || []) {
    const btn = el('button', 'travel-btn');
    btn.type = 'button';
    const blocked = Boolean(q.blockedReasonVi);
    btn.disabled = blocked;

    const top = el('div', 'travel-btn-top');
    top.append(
      el('span', '', `${q.nameVi} · ${q.actualDays} ngày`),
      el('span', 'tabular', q.fee > 0 ? `${formatInt(Math.round(Number(q.fee) || 0))} linh thạch` : 'Miễn phí')
    );
    const meta = el(
      'div',
      'travel-btn-meta',
      blocked
        ? `Tạm khóa: ${q.blockedReasonVi}`
        : `${q.noteVi} · Lương\u00A0${q.rations} · Mệt\u00A0+${q.fatigue}`
    );

    btn.append(top, meta);
    btn.addEventListener('click', () => this.onTravel(city.id, q.modeKey));
    travelList.appendChild(btn);
  }

  const tp = this.scene.mystic?.teleport;
  if (tp) {
    const cult = this.scene.mystic.cultivation;
    const hasQi = cult.spiritQi >= tp.qiCost;
    const tpBtn = el('button', 'travel-btn mystic-action-btn');
    tpBtn.type = 'button';
    tpBtn.disabled = !tp.unlocked || !hasQi;

    const top = el('div', 'travel-btn-top');
    top.append(
      el('span', '', 'Độn Pháp Linh Mạch · 1 ngày'),
      el('span', 'tabular', tp.feeCost > 0 ? `${formatInt(Math.round(Number(tp.feeCost) || 0))} linh thạch` : 'Miễn phí')
    );
    const meta = el(
      'div',
      'travel-btn-meta',
      !tp.unlocked
        ? tp.requirementVi
        : !hasQi
          ? `Thiếu Linh khí (${cult.spiritQi}/${tp.qiCost}). Tĩnh tọa tại huyền cảnh để hồi.`
          : `Vượt long mạch trong 1 ngày · Tốn ${tp.qiCost} Linh khí`
    );
    tpBtn.append(top, meta);
    tpBtn.addEventListener('click', () => this.onMysticAction?.(`mystic:teleport:${city.id}`));
    travelList.appendChild(tpBtn);
  }

  const spyBtn = el('button', 'btn btn-ghost btn-sm', 'Thiên Cơ & Truyền âm phù');
  spyBtn.type = 'button';
  spyBtn.addEventListener('click', () => this.onOpenScreen?.('society.espionage'));
  travelList.appendChild(spyBtn);

  scroller.appendChild(travelList);
  box.appendChild(scroller);
}
