/** The city panel: what the place looks like, what is urgent there, who is around, and where to go next. */
import { formatInt } from '@kzxl/zerojs/text';
import { artFigure, el, leaderRow, portrait } from './dom-utils.js';

const ACTION_ICONS = {
  market: 'M4 9l1.5-5h13L20 9M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9M5.5 12v8h13v-8M10 20v-5h4v5',
  gate: 'M3 8c4 0 7-1.5 9-4 2 2.5 5 4 9 4M5 8v12M19 8v12M5 12h14M9 20v-4a3 3 0 0 1 6 0v4',
  home: 'M2.5 20L9 8l4 7M10.5 11L15 4l6.5 16zM13 20v-3a2 2 0 0 1 4 0v3',
  walk: 'M12 21s-6.5-5.700-6.5-11a6.5 6.5 0 0 1 13 0c0 5.300-6.5 11-6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  sit: 'M12 7.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 10c-3 0-4 2-4.5 5M12 10c3 0 4 2 4.5 5M4 20c0-2.5 4-3 8-3s8 .5 8 3c-2.5 1.300-13.5 1.300-16 0z',
};

function svgIcon(path) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  line.setAttribute('d', path);
  svg.appendChild(line);
  return svg;
}

/** Kept while the page is open, so the picture stays folded from one city to the next. */
let isSceneryOpen = true;

function button(className, onClick, ...children) {
  const node = el('button', className);
  node.type = 'button';
  node.append(...children);
  node.addEventListener('click', onClick);
  return node;
}

function section(className, titleVi, hintVi = '') {
  const node = el('section', `board-section ${className}`);
  const head = el('div', 'board-heading');
  head.appendChild(el('h3', '', titleVi));
  if (hintVi) head.appendChild(el('span', '', hintVi));
  node.appendChild(head);
  return node;
}

const daysLeftVi = (days) => (days == null ? '' : days > 0 ? `còn ${days} ngày` : 'hôm nay là hết');

/** Everything that will not wait, soonest first. A row without `run` only informs. */
export function urgentMatters(scene, city) {
  const sig = scene.signals || {};
  const isAt = (entry) => entry && Number(entry.cityId) === city.id;
  const isHere = city.id === scene.currentCityId;
  const rows = [];
  if (city.underSiege) rows.push({ textVi: 'Các tông môn tranh linh mạch, giá phường thị biến động mạnh' });
  if (isAt(sig.calamity)) rows.push({ textVi: `Cứu viện ${sig.calamity.titleVi}`, days: sig.calamity.daysRemaining, screen: 'society.espionage' });
  for (const letter of sig.letters || []) {
    if (isAt(letter)) rows.push({ textVi: letter.titleVi, days: letter.daysRemaining, screen: 'social.letters' });
  }
  for (const hunt of sig.hunts || []) {
    if (isAt(hunt)) rows.push({ textVi: `Truy nã ${hunt.titleVi}`, days: hunt.daysRemaining, screen: 'military.arena' });
  }
  for (const wound of isHere ? sig.wounded || [] : []) {
    rows.push({ textVi: `Lo thuốc cho ${wound.nameVi}`, days: wound.daysRemaining, screen: 'military.arena' });
  }
  for (const job of sig.jobs || []) {
    if (isAt(job)) rows.push({ textVi: job.titleVi, days: job.daysRemaining, command: isHere ? 'job:open' : null });
  }
  for (const escort of sig.escortCityIds || []) {
    if (isAt(escort)) rows.push({ textVi: `Hộ pháp ${escort.npcNameVi}`, command: `help_npc_bt:${escort.npcId}` });
  }
  if (isAt(sig.auction)) rows.push({ textVi: 'Tham gia Đấu Giá Hội', days: sig.auction.daysRemaining, command: 'auction:join' });
  if (isAt(sig.tournament)) rows.push({ textVi: `Vào ${sig.tournament.titleVi}`, days: sig.tournament.daysRemaining, command: 'tournament:enter' });
  for (const gate of scene.gates || []) {
    if (Number(gate.anchorCityId) === city.id) rows.push({ textVi: `Liệt phùng ${gate.rankVi}: ${gate.titleVi}`, days: gate.daysRemaining, gateId: gate.id });
  }
  if (isAt(sig.abode) && sig.abode.hasLoot) rows.push({ textVi: `Thu hoạch ${sig.abode.nameVi}`, command: 'abode:collect' });
  for (const lead of sig.leads || []) {
    if (isAt(lead)) rows.push({ textVi: `Lần theo dấu vết: ${lead.titleVi}`, quick: isHere ? 'explore' : null });
  }
  for (const clue of sig.questClues || []) {
    if (isAt(clue)) {
      rows.push({
        textVi: `Khảo cứu cổ tích (Hồi ${clue.act}/${clue.totalActs}): ${clue.label}`,
        command: isHere ? `quest_chain:resolve:${clue.cityId}:study` : null,
      });
    }
  }
  return rows.sort((a, b) => (a.days ?? Infinity) - (b.days ?? Infinity) || 0);
}

function urgentSection(map, city) {
  const rows = urgentMatters(map.scene, city);
  if (rows.length === 0) return null;
  const node = section('city-urgent', 'Trước mắt', `${rows.length} việc`);
  const list = el('ol', 'urgent-list');
  rows.forEach((row, index) => {
    const parts = [el('span', 'urgent-number', `${index + 1}.`), el('span', 'urgent-text', row.textVi)];
    if (row.days != null) parts.push(el('span', `urgent-days${row.days <= 3 ? ' is-soon' : ''}`, daysLeftVi(row.days)));
    let run = null;
    if (row.screen) run = () => map.onOpenScreen?.(row.screen);
    else if (row.command) run = () => map.onMysticAction?.(row.command);
    else if (row.gateId != null) run = () => map.focusGate(row.gateId);
    else if (row.quick) run = () => map.onQuickAction?.(row.quick);
    const item = el('li');
    if (run) item.appendChild(button('urgent-row', run, ...parts));
    else {
      const note = el('div', 'urgent-row is-note');
      note.append(...parts);
      item.appendChild(note);
    }
    list.appendChild(item);
  });
  node.appendChild(list);
  return node;
}

/** Splits the text around the landmarks it names, so those stand out. */
function introWithNames(introVi, names) {
  const node = el('p', 'city-intro');
  const ordered = [...names].sort((a, b) => b.length - a.length).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = ordered.length ? introVi.split(new RegExp(`(${ordered.join('|')})`)) : [introVi];
  for (const part of parts) {
    if (part) node.appendChild(names.includes(part) ? el('strong', '', part) : document.createTextNode(part));
  }
  return node;
}

function governorRow(map, city) {
  const { governor } = city;
  if (!governor) return null;
  const text = el('span', 'governor-text');
  text.append(`${governor.titleVi}: `, el('strong', '', governor.nameVi));
  if (governor.aliasVi) text.append(el('span', 'governor-alias', governor.aliasVi));
  const face = portrait(governor.portrait, governor.nameVi);
  return button('city-governor', () => map.onOpenPerson?.(governor.id), face, text, el('span', 'governor-view', 'Xem'));
}

function placesSection(map) {
  const node = section('city-places', 'Ghé vào');
  const list = el('div', 'place-list');
  for (const place of map.scene.places) {
    const text = el('span', 'place-keeper-text');
    text.append(el('strong', '', place.nameVi), el('span', 'place-keeper-role', place.keeperVi));
    list.appendChild(button('place-door', () => map.onMysticAction?.(`place:open:${place.kind}`), portrait(place.portrait, place.keeperVi), text));
  }
  node.appendChild(list);
  return node;
}

function peopleSection(map, city) {
  const isHere = city.id === map.scene.currentCityId;
  const node = section('city-people', 'Người ở đây', `${city.presentHeroes.length} người`);
  const list = el('div', 'hero-pill-list');
  for (const person of city.presentHeroes) {
    const tag = person.isNemesis ? ' [Tử Địch]' : person.escortPending ? ' [Hộ Pháp]' : person.isCompanion ? ' [Đi cùng]' : '';
    const pill = button('hero-pill', () => map.onOpenPerson?.(person.id));
    pill.title = `${person.nameVi} · Hảo cảm ${person.affinity ?? 0}/100`;
    const face = isHere ? map.scene.facesHere?.[person.id] : '';
    if (face) pill.appendChild(portrait(face, person.nameVi));
    pill.append(`${person.nameVi}${tag}`);
    list.appendChild(pill);
  }
  node.appendChild(list);
  return node;
}

function lairsSection(map, lairs) {
  const node = section('city-people', 'Hang ổ lân cận');
  const list = el('div', 'hero-pill-list');
  for (const lair of lairs) list.appendChild(button('hero-pill', () => map.focusWildLair(lair.id), `${lair.bossGlyph || '獸'} ${lair.nameVi}`));
  node.appendChild(list);
  return node;
}

function tradeDetails(city) {
  const node = el('details', 'city-facts');
  node.appendChild(el('summary', '', 'Sản vật và giá cả'));
  const facts = [
    ['Hệ số giá', `${(city.priceFactorPermille / 1000).toFixed(2)}×`],
    ['Đặc sản chính', city.primarySpecialtyVi || '—'],
    ['Đặc sản phụ', city.secondarySpecialtyVi],
    ['Tài nguyên', city.resourceNamesVi?.join(' · ')],
    ['Hàng ký gửi', city.storedItemsSummaryVi],
    ['Địa hình', city.topographyVi || city.biomeVi],
    ['Khí hậu', city.climateVi],
    ['Nguy cơ', `${city.dangerLevel}/5`],
    ['Truyền âm phù', city.spyLevel > 0 ? `Cấp ${city.spyLevel}` : ''],
  ];
  for (const [label, value] of facts) if (value) node.appendChild(leaderRow(label, value));
  return node;
}

export function renderCityInspector(box, city) {
  box.classList.remove('hidden');
  box.replaceChildren();
  const { scene } = this;
  const isHere = city.id === scene.currentCityId;

  const scroller = el('div', 'map-inspector-scroll');
  const head = el('div', 'inspector-head');
  const titleWrap = el('div');
  const subVi = [city.tierVi, city.factionNameVi && `đất ${city.factionNameVi}`, city.regionVi].filter(Boolean).join(' · ');
  titleWrap.append(el('div', 'inspector-title', city.nameVi), el('div', 'inspector-sub', subVi));

  const cityGlyph = isHere && !scene.isOutsideCity ? '駐' : city.tier === 'village' ? '村' : city.tier === 'capital' ? '都' : '城';
  const badge = el('span', 'seal-stamp', cityGlyph);
  badge.style.width = '28px';
  badge.style.height = '28px';
  badge.style.fontSize = '15px';

  const headActions = el('div', 'inspector-head-actions');
  headActions.append(badge, this.buildCloseBtn());
  head.append(titleWrap, headActions);
  scroller.appendChild(head);

  const add = (node) => { if (node) scroller.appendChild(node); };
  add(urgentSection(this, city));
  add(governorRow(this, city));

  if (city.art) {
    const scenery = el('details', 'city-scenery');
    scenery.open = isSceneryOpen;
    scenery.addEventListener('toggle', () => { isSceneryOpen = scenery.open; });
    scenery.append(el('summary', '', 'Cảnh trí'), artFigure(city.art, city.wonderVi ? `Kỳ quan: ${city.wonderVi}` : ''));
    add(scenery);
  }
  const landmarks = city.landmarksVi || [];
  if (city.introVi) add(introWithNames(city.introVi, landmarks));
  const danger = scene.dangerNotes?.[city.dangerLevel];
  if (danger) add(el('p', `city-danger is-${danger.tone}`, `Với tu vi của ngươi, ${danger.textVi}`));
  if (landmarks.length > 0) add(el('p', 'city-landmarks', `Nơi này có: ${landmarks.join(', ')}.`));

  const looks = el('div', 'city-looks');
  looks.appendChild(button('btn btn-sm', () => this.onOpenCityFinds?.(city), 'Ở đây có gì?'));
  if (isHere && !scene.isOutsideCity) {
    const count = scene.jobOfferCount || 0;
    looks.appendChild(button('btn btn-sm', () => this.onMysticAction?.('job:open'), count > 0 ? `Bảng việc (${count})` : 'Bảng việc'));
  }
  add(looks);

  if (city.marketShockVi) {
    const sign = city.marketShockDelta >= 0 ? '+' : '';
    add(el('div', 'advice-bar mystic-boost-bar', `Giá biến động (${sign}${Math.round((city.marketShockDelta || 0) / 10)}%): ${city.marketShockVi}`));
  }
  if (city.bestTradeHintVi) add(el('div', 'advice-bar', `Thương cơ: ${city.bestTradeHintVi}`));

  if (isHere && scene.places?.length > 0) add(placesSection(this));
  if (city.presentHeroes?.length > 0) add(peopleSection(this, city));
  const lairs = (scene.wildLairs || []).filter((lair) => Number(lair.anchorCityId) === city.id && lair.discovered);
  if (lairs.length > 0) add(lairsSection(this, lairs));

  add(isHere ? homeActions(this, city) : travelActions(this, city));
  add(tradeDetails(city));
  box.appendChild(scroller);
}

function homeActions(map, city) {
  const { isOutsideCity } = map.scene;
  const goOutside = () => {
    map.selectWildSite(city.id);
    map.onMysticAction?.(`wild:site:${city.id}`);
  };
  const bar = el('div', 'city-hub-actions');
  const action = (icon, label, onClick) => bar.appendChild(button('city-action', onClick, svgIcon(ACTION_ICONS[icon]), el('span', '', label)));
  action('market', 'Phường Thị', () => map.onOpenScreen?.('trade.bazaar'));
  if (isOutsideCity) action('gate', 'Về thành', () => map.onMysticAction?.('wild:home'));
  else action('gate', 'Ra ngoài', goOutside);
  action('home', 'Động Phủ', () => map.onOpenScreen?.('trade.estate'));
  action('walk', isOutsideCity ? 'Thám hiểm' : 'Du ngoạn', () => map.onQuickAction?.('explore'));
  action('sit', 'Tĩnh tọa', () => map.onQuickAction?.('rest'));
  return bar;
}

function travelActions(map, city) {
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
    btn.addEventListener('click', () => map.onTravel(city.id, q.modeKey));
    travelList.appendChild(btn);
  }

  const tp = map.scene.mystic?.teleport;
  if (tp) {
    const cult = map.scene.mystic.cultivation;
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
    tpBtn.addEventListener('click', () => map.onMysticAction?.(`mystic:teleport:${city.id}`));
    travelList.appendChild(tpBtn);
  }

  const spyBtn = el('button', 'btn btn-ghost btn-sm', 'Thiên Cơ & Truyền âm phù');
  spyBtn.type = 'button';
  spyBtn.addEventListener('click', () => map.onOpenScreen?.('society.espionage'));
  travelList.appendChild(spyBtn);

  return travelList;
}
