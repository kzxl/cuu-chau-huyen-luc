import test from 'node:test';
import assert from 'node:assert/strict';
import { drawFogOfWarWorld } from '../public/js/map-world-layers.js';

function fakeCanvas() {
  const canvas = { width: 0, height: 0, calls: [], image: null };
  canvas.getContext = () => ({
    clearRect() {},
    beginPath() {},
    fill() {},
    arc: (x, y, r) => canvas.calls.push(['arc', x, y, r]),
    drawImage: (source) => canvas.calls.push(['drawImage', source]),
    createRadialGradient: () => ({ addColorStop() {} }),
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (image) => { canvas.image = image; },
  });
  return canvas;
}

test('fog layer paints clouds, clears explored cities, and reuses its cache', (t) => {
  const hadDocument = 'document' in globalThis;
  const previous = globalThis.document;
  t.after(() => {
    if (hadDocument) globalThis.document = previous;
    else delete globalThis.document;
  });
  const created = [];
  globalThis.document = {
    createElement() {
      const canvas = fakeCanvas();
      created.push(canvas);
      return canvas;
    },
  };

  const engine = {
    mapW: 1000,
    mapH: 500,
    offsetX: 0,
    offsetY: 0,
    fogSig: '1',
    fogCanvas: null,
    fogCacheKey: '',
    scene: {
      currentCityId: 1,
      cities: [
        { id: 1, x: 100, y: 100, discovered: false },
        { id: 2, x: 300, y: 200, discovered: true },
        { id: 3, x: 700, y: 400, discovered: false },
      ],
    },
  };
  const target = fakeCanvas();
  const ctx = target.getContext('2d');
  const palette = { scrollSea: '#102030' };

  drawFogOfWarWorld.call(engine, ctx, palette);

  const clouds = engine.cloudCanvas;
  assert.ok(clouds?.image, 'cloud texture is painted');
  assert.deepEqual([...clouds.image.data.slice(0, 3)], [16, 32, 48], 'clouds use the sea colour');
  assert.ok(clouds.image.data[3] > 0, 'clouds are visible');
  assert.deepEqual(engine.fogCanvas.calls[0], ['drawImage', clouds]);
  const holes = engine.fogCanvas.calls.filter(([name]) => name === 'arc');
  assert.deepEqual(holes.map(([, x, y]) => [x, y]), [[16, 16], [48, 32]], 'only current and discovered cities are cleared');
  assert.deepEqual(target.calls, [['drawImage', engine.fogCanvas]]);

  drawFogOfWarWorld.call(engine, ctx, palette);
  assert.equal(created.length, 2, 'an unchanged fog layer is served from cache');
});
