/**
 * MapCanvas hover tooltip and entity inspector drawers (Gate, Wild Lair, Realm, City).
 * Split from map-canvas.js.
 */
import { el, leaderRow } from './dom-utils.js';
import { t } from '../engine/core/i18n.js';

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
  tip.replaceChildren();
  if (entity.kind === 'city') {
    const c = entity.data;
    const heroes = c.presentHeroes?.length ? t('mapInspector.heroesCount', { n: c.presentHeroes.length }) : '';
    const sigs = this.scene?.signals || {};
    const sigLabels = [];
    if (sigs.auction && Number(sigs.auction.cityId) === c.id) sigLabels.push(t('legend.auction'));
    if (sigs.tournament && Number(sigs.tournament.cityId) === c.id) sigLabels.push(t('legend.tournament'));
    if (sigs.calamity && Number(sigs.calamity.cityId) === c.id) sigLabels.push(t('legend.calamity'));
    if (sigs.abode && Number(sigs.abode.cityId) === c.id) sigLabels.push(t('legend.abode'));
    if (sigs.sect && Number(sigs.sect.cityId) === c.id) sigLabels.push(sigs.sect.nameVi || t('screenTitle.politics.court'));
    if ((sigs.escortCityIds || []).some((e) => Number(e.cityId) === c.id)) sigLabels.push(t('legend.escort'));
    tip.append(
      el('div', 'map-tooltip-title', `${c.nameVi}${c.underSiege ? t('mapInspector.siegeTag') : ''}`),
      el('div', 'map-tooltip-sub', `${c.regionVi}${c.factionNameVi ? ` · ${c.factionNameVi}` : ''}${t('mapInspector.pricePrefix', { val: (c.priceFactorPermille / 1000).toFixed(2) })}${heroes}`)
    );
    if (c.wonderVi) tip.append(el('div', 'map-tooltip-sub', t('mapInspector.wonderPrefix', { name: c.wonderVi })));
    if (sigLabels.length > 0) {
      tip.append(el('div', 'map-tooltip-sub', t('mapInspector.eventsPrefix', { list: sigLabels.join(' · ') })));
    }
    if (c.bestTradeHintVi) {
      tip.append(el('div', 'map-tooltip-sub', t('mapInspector.tradeHintPrefix', { text: c.bestTradeHintVi })));
    }
  } else if (entity.kind === 'event') {
    const { title, placeVi, daysLeft } = entity.data;
    tip.append(
      el('div', 'map-tooltip-title', title),
      el('div', 'map-tooltip-sub', `${placeVi}${daysLeft != null ? t('mapInspector.daysLeftPrefix', { n: daysLeft }) : ''}`)
    );
  } else if (entity.kind === 'gate') {
    const g = entity.data;
    tip.append(
      el('div', 'map-tooltip-title', `${g.titleVi}${t('mapInspector.rankLevel', { rank: g.rank })}`),
      el('div', 'map-tooltip-sub', `${g.isRedGate ? t('mapInspector.redGatePrefix') : ''}${t('mapInspector.nearCity', { city: g.anchorCityNameVi, n: g.daysRemaining })}`)
    );
  } else if (entity.kind === 'wildSite') {
    const c = entity.data;
    tip.append(
      el('div', 'map-tooltip-title', c.wildSite.nameVi),
      el('div', 'map-tooltip-sub', t('mapInspector.outsideCity', { city: c.nameVi, biome: c.wildSite.biomeNameVi }))
    );
  } else if (entity.kind === 'realm') {
    const r = entity.data;
    const req = REALM_TIER_NAMES[r.minRealmTier] || t('saves.mortal');
    const cd = r.cooldownDays > 0 ? t('mapInspector.cooldownShort', { n: r.cooldownDays }) : '';
    tip.append(
      el('div', 'map-tooltip-title', `${r.nameHan} · ${r.nameVi}`),
      el('div', 'map-tooltip-sub', `${r.regionVi} · ${r.isUnlocked ? t('mapInspector.unlocked') : t('mapInspector.requiresRealm', { realm: req })}${cd}`)
    );
  } else if (entity.kind === 'traveller') {
    const tr = entity.data;
    const roleMap = {
      nemesis: t('mapInspector.role.nemesis'),
      army: t('mapInspector.role.army'),
      rival: t('mapInspector.role.rival'),
      caravan: t('mapInspector.role.caravan'),
      npc: t('mapInspector.role.npc'),
      seeker: t('mapInspector.role.seeker'),
    };
    tip.append(
      el('div', 'map-tooltip-title', tr.labelVi || t('mapInspector.travellerFallback')),
      el('div', 'map-tooltip-sub', roleMap[tr.kind] || t('mapInspector.role.default'))
    );
    if (tr.kind === 'seeker') {
      const dest = this.cityById?.get(Number(tr.toId))?.nameVi;
      const purpose = tr.purposeVi || t('mapInspector.seekerDefaultPurpose');
      tip.appendChild(el('div', 'map-tooltip-sub', dest ? t('mapInspector.goingTo', { city: dest, purpose }) : purpose));
    }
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
  box.replaceChildren();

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
  box.replaceChildren();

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
  box.replaceChildren();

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
  box.replaceChildren();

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
