import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { meridianLayout } from '../public/js/qi-meridian-graph.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (relativePath) => readFile(path.resolve(here, relativePath), 'utf8');

test('meridian layout keeps node spacing accessible at 358px', () => {
  assert.ok(meridianLayout(358).minNodeGap >= 44);
});

test('meridian graph and stylesheet follow safe SVG and motion contracts', async () => {
  const css = await read('../public/styles/qi-meridian.css');
  const js = await read('../public/js/qi-meridian-graph.js');
  const html = await read('../public/index.html');
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(js, /innerHTML|outerHTML|⇄/);

  const keyframes = [...css.matchAll(/@keyframes\s+[\w-]+\s*\{([\s\S]*?)\n\}/g)];
  assert.ok(keyframes.length > 0, 'expected compositor-only keyframes');
  for (const [, body] of keyframes) {
    assert.doesNotMatch(body, /stroke-dashoffset/i);
    const properties = [...body.matchAll(/(?:^|[;{])\s*([\w-]+)\s*:/gm)].map((match) => match[1]);
    assert.ok(properties.length > 0);
    for (const property of properties) assert.ok(['opacity', 'transform'].includes(property), `unexpected animated property ${property}`);
  }
  assert.match(html, /qi-meridian\.css\?v=73/);
});
