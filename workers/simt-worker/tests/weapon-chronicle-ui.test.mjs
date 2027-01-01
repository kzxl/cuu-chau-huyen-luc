import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const base = new URL('../public/', import.meta.url);

test('equipped renderer imports and wires the weapon chronicle card', async () => {
  const source = await readFile(new URL('js/screen-renderer.js', base), 'utf8');
  assert.match(source, /import\s*\{\s*renderWeaponChronicleCard\s*\}/);
  assert.match(source, /renderWeaponChronicleCard\(slot,\s*\(command\)\s*=>\s*this\.triggerCommand\(command\),\s*\{\s*compact:\s*Boolean\(slot\.provenance\)\s*\}\)/);
  assert.match(source, /slot\.provenance/);
  assert.match(source, /rem\.addEventListener\('click', \(\) => this\.triggerCommand\(gem\.command\)\)/);
});

test('card uses safe DOM construction and routes refine and mend commands', async () => {
  const source = await readFile(new URL('js/weapon-chronicle-card.js', base), 'utf8');
  assert.doesNotMatch(source, /innerHTML/);
  assert.match(source, /artifact:refine:/);
  assert.match(source, /artifact:mend:/);
});

test('ordinary equipped weapons get the card via ascension even without provenance', async () => {
  const source = await readFile(new URL('js/screen-renderer.js', base), 'utf8');
  assert.match(source, /slot\.equipped && \(slot\.provenance \|\| slot\.ascension\)/);
  assert.match(source, /if \(slot\.provenance\) card\.appendChild\(this\.renderProvenanceCard\(slot, \{ compact: Boolean\(weaponRecord\) \}\)\)/);
});

test('provenance + weapon card pair dedupes the name/LOT header via is-compact', async () => {
  const [renderer, card] = await Promise.all([
    readFile(new URL('js/screen-renderer.js', base), 'utf8'),
    readFile(new URL('js/weapon-chronicle-card.js', base), 'utf8'),
  ]);
  assert.match(renderer, /renderProvenanceCard\(slot, \{ compact = false \} = \{\}\)/);
  assert.match(renderer, /inv-provenance-card\$\{compact \? ' is-compact' : ''\}/);
  assert.match(renderer, /this\.triggerCommand\(command\), \{ compact: Boolean\(slot\.provenance\) \}\)/);
  assert.match(card, /export function renderWeaponChronicleCard\(slotDto, triggerCommand, options = \{\}\)/);
  assert.match(card, /compact \? 'wk-card is-compact' : 'wk-card'/);
  assert.match(card, /if \(!compact\) title\.appendChild\(el\('h3'/);
  assert.match(card, /if \(!compact\) stats\.appendChild\(el\('span', '', `LOT /);
});

test('weapon card hosts the 2-column action grid with backend-verified commands', async () => {
  const card = await readFile(new URL('js/weapon-chronicle-card.js', base), 'utf8');
  assert.match(card, /el\('div', 'wk-action-grid'\)/);
  assert.match(card, /wk-action-wide/);
  assert.match(card, /if \(!isNatal\) grid\.appendChild\(actionButton\('Kết Bản Mệnh', \{ id: `artifact:bond:\$\{slotDto\.key\}` \}/);
  assert.match(card, /if \(grade >= 1\) grid\.appendChild\(actionButton\('Khắc Khí Văn', \{ id: `workshop:imprint:\$\{slotDto\.key\}` \}/);
  assert.match(card, /if \(scarCount > 0\) grid\.appendChild\(actionButton\('Sửa vết nứt', \{ id: `artifact:mend:\$\{slotDto\.key\}` \}/);
  assert.match(card, /devourChoices\.slice\(0, 3\)/);
  assert.match(card, /Tế luyện · Nâng cấp vũ khí đang cầm/);
  assert.match(card, /btn\.type = 'button'/);
  assert.doesNotMatch(card, /innerHTML|outerHTML|insertAdjacentHTML/);
});

test('backend owns every command the action grid emits', async () => {
  const src = new URL('../src/modules/', import.meta.url);
  const [artifact, workshop] = await Promise.all([
    readFile(new URL('artifact-abode-wards.js', src), 'utf8'),
    readFile(new URL('crafting-workshop.js', src), 'utf8'),
  ]);
  for (const verb of ['bond', 'refine', 'devour', 'mend']) assert.match(artifact, new RegExp(`cmd\\?\\.verb === '${verb}'`));
  assert.match(workshop, /if \(action === 'imprint'\) return imprintArtifactAffix/);
});

test('empty sockets are real buttons and the slot footer pairs Bách Nghệ with Tháo', async () => {
  const source = await readFile(new URL('js/screen-renderer.js', base), 'utf8');
  assert.match(source, /el\('button', `inv-socket-empty\$\{socketHint \? ' has-match' : ''\}`, '○ Trống'\)/);
  assert.match(source, /startsWith\(prefix\)/);
  assert.match(source, /const prefix = `socket:\$\{slotKey\}:`/);
  assert.match(source, /this\.onOpenScreen\?\.\('trade\.crafts'\)/);
  assert.doesNotMatch(source, /this\.onNavigate/);
  assert.match(source, /el\('div', 'inv-slot-footer'\)/);
  assert.match(source, /'Bách Nghệ →'/);
  assert.match(source, /footer\.appendChild\(this\.slotButton\(slot\.command\)\)/);
  assert.doesNotMatch(source, /\.(outerHTML|insertAdjacentHTML)/);
  assert.doesNotMatch(source, /innerHTML\s*=\s*[^'\s]/);
});

test('action grid, empty socket and footer styles are tokenized, focusable and touch-sized', async () => {
  const [app, mobile] = await Promise.all([
    readFile(new URL('styles/app.css', base), 'utf8'),
    readFile(new URL('styles/mobile.css', base), 'utf8'),
  ]);
  assert.match(app, /\.wk-action-grid \{[^}]*grid-template-columns:repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(app, /\.inv-slot-footer \{[^}]*grid-template-columns:repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(app, /button\.inv-socket-empty:focus-visible/);
  assert.match(app, /\.wk-card\.is-compact/);
  assert.match(mobile, /\.wk-action-grid \.wk-action,\.inv-slot-footer > \.btn,button\.inv-socket-empty \{ min-height:44px; \}/);
});

test('card renders upgrade log and devour quick buttons with preview', async () => {
  const source = await readFile(new URL('js/weapon-chronicle-card.js', base), 'utf8');
  assert.match(source, /Lịch Sử Nâng Cấp/);
  assert.match(source, /upgradeLog/);
  assert.match(source, /\.reverse\(\)/);
  assert.match(source, /Chưa có nâng cấp nào/);
  assert.match(source, /el\('details'/);
  assert.match(source, /devourChoices/);
  assert.match(source, /artifact:devour:\$\{slotDto\.key\}:\$\{c\.itemId\}/);
  assert.match(source, /hasPreview: true/);
  assert.match(source, /Nâng cấp vũ khí đang cầm/);
  assert.match(source, /Lôi Văn/);
  assert.doesNotMatch(source, /innerHTML/);
});

test('weapon card styles use tokens, focus states, reduced motion, and mobile targets', async () => {
  const [app, mobile] = await Promise.all([
    readFile(new URL('styles/app.css', base), 'utf8'),
    readFile(new URL('styles/mobile.css', base), 'utf8'),
  ]);
  const addedCss = `${app.slice(app.indexOf('/* Compact sumi-e weapon chronicle */'))}\n${mobile.slice(mobile.lastIndexOf('.wk-card button'))}`;
  assert.doesNotMatch(addedCss, /#[\da-f]{3,8}\b/i);
  assert.match(addedCss, /:focus-visible/);
  assert.match(addedCss, /prefers-reduced-motion/);
  assert.match(addedCss, /min-height:\s*44px/);
});
