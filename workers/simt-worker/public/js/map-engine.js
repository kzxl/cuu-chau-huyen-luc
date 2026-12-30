/**
 * Procedural HiDPI Canvas 2D Ink-Wash Cartography Engine for Cửu Châu & Bát Hoang.
 * Zero external dependencies, zero static raster image dependency, crisp at any zoom/DPR.
 */

const DEFAULT_W = 2800;
const DEFAULT_H = 1880;
const DEFAULT_OX = 960;
const DEFAULT_OY = 580;
const MIN_ZOOM = 0.22;
const MAX_ZOOM = 3.8;

const TRAVELLER_GLYPHS = {
  army: '軍',
  rival: '商',
  caravan: '貨',
  npc: '仙',
  nemesis: '仇',
};

const REGION_LABELS = [
  { text: 'CỬU CHÂU', han: '九州', x: 1425, y: 845, size: 36, alpha: 0.48 },
  { text: 'TÂY VỰC', han: '西域', x: 550, y: 640, size: 28, alpha: 0.46 },
  { text: 'CÔN LÔN', han: '崑崙', x: 420, y: 415, size: 26, alpha: 0.48 },
  { text: 'BẮC MINH', han: '北冥', x: 1400, y: 210, size: 28, alpha: 0.46 },
  { text: 'LÔI VỰC', han: '雷域', x: 2220, y: 175, size: 26, alpha: 0.46 },
  { text: 'TU LA MẠC', han: '修羅', x: 195, y: 615, size: 26, alpha: 0.46 },
  { text: 'BỒNG LAI', han: '蓬萊', x: 2220, y: 585, size: 26, alpha: 0.48 },
  { text: 'ĐÔNG HẢI', han: '東海', x: 2040, y: 1120, size: 30, alpha: 0.42 },
  { text: 'VIỄN ĐÔNG', han: '遠東', x: 2560, y: 1160, size: 26, alpha: 0.44 },
  { text: 'THỤC SƠN', han: '蜀山', x: 640, y: 1220, size: 26, alpha: 0.46 },
  { text: 'NAM HOANG', han: '南荒', x: 1080, y: 1580, size: 28, alpha: 0.46 },
  { text: 'CỬU U', han: '九幽', x: 1360, y: 1775, size: 26, alpha: 0.46 },
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function sampleCatmullRom(points, segments = 12) {
  if (!points || points.length < 2) return points || [];
  const out = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 0; s < segments; s += 1) {
      const t = s / segments;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * (
        (2 * p1[0]) +
        (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
      );
      const y = 0.5 * (
        (2 * p1[1]) +
        (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
      );
      out.push([x, y]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

function tracePolyline(ctx, pts, close = false) {
  if (!pts || pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i][0], pts[i][1]);
  if (close) ctx.closePath();
}

function parseRgb(colorStr) {
  const s = String(colorStr || '').trim();
  if (!s) return null;
  if (s.startsWith('#')) {
    const raw = s.slice(1);
    if (raw.length === 3) {
      return [
        parseInt(raw[0] + raw[0], 16),
        parseInt(raw[1] + raw[1], 16),
        parseInt(raw[2] + raw[2], 16),
      ];
    }
    if (raw.length >= 6) {
      return [
        parseInt(raw.slice(0, 2), 16),
        parseInt(raw.slice(2, 4), 16),
        parseInt(raw.slice(4, 6), 16),
      ];
    }
  }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return null;
}

function withAlpha(colorStr, alpha) {
  const rgb = parseRgb(colorStr);
  if (!rgb) return colorStr;
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function fractalizePolyline(pts, seed, rough = 12, iterations = 2) {
  if (!pts || pts.length < 2) return pts || [];
  let cur = pts.slice();
  const rng = mulberry32(seed);
  let amp = rough;
  for (let it = 0; it < iterations; it += 1) {
    const next = [cur[0]];
    for (let i = 0; i < cur.length - 1; i += 1) {
      const a = cur[i];
      const b = cur[i + 1];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len > 4) {
        const nx = -dy / len;
        const ny = dx / len;
        const disp = (rng() - 0.5) * amp * Math.min(1, len / 28);
        next.push([(a[0] + b[0]) * 0.5 + nx * disp, (a[1] + b[1]) * 0.5 + ny * disp]);
      }
      next.push(b);
    }
    cur = next;
    amp *= 0.52;
  }
  return cur;
}

function makeIsland(cx, cy, rx, ry, seed, lobes = 14) {
  const rng = mulberry32(seed);
  const raw = [];
  for (let i = 0; i < lobes; i += 1) {
    const ang = (i / lobes) * Math.PI * 2;
    const jitter = 0.72 + rng() * 0.46;
    raw.push([cx + Math.cos(ang) * rx * jitter, cy + Math.sin(ang) * ry * jitter]);
  }
  const smooth = sampleCatmullRom([...raw, raw[0], raw[1]], 4);
  return fractalizePolyline(smooth, seed + 777, Math.min(rx, ry) * 0.14, 1);
}

function traceRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function inferPeakStyle(x, y, W, H) {
  const nx = x / Math.max(1, W);
  const ny = y / Math.max(1, H);
  if (ny < 0.25 || (nx < 0.30 && ny < 0.30)) return 'snow';
  if ((nx > 0.62 && ny > 0.72) || (nx < 0.14 && ny < 0.42)) return 'volcanic';
  if ((ny > 0.56 && nx < 0.55) || (nx > 0.72 && ny < 0.46)) return 'jade';
  return 'ink';
}

function makeMountainRange(anchors, seed, baseSpread, peakHeight, density, W = DEFAULT_W, H = DEFAULT_H) {
  const rng = mulberry32(seed);
  const spine = sampleCatmullRom(anchors, density);
  const peaks = [];
  for (let i = 0; i < spine.length; i += 1) {
    const [x, y] = spine[i];
    const edgeFade = Math.sin((i / Math.max(1, spine.length - 1)) * Math.PI);
    const scale = 0.48 + edgeFade * 0.62;
    const h = peakHeight * scale * (0.65 + rng() * 0.62);
    const w = baseSpread * scale * (0.72 + rng() * 0.56);
    const ox = (rng() - 0.5) * baseSpread * 0.65;
    const oy = (rng() - 0.5) * baseSpread * 0.5;
    const skew = (rng() - 0.5) * w * 0.28;
    const layer = rng() < 0.35 ? 0 : rng() < 0.72 ? 1 : 2;
    const px = x + ox;
    const py = y + oy;
    peaks.push({
      x: px,
      y: py,
      w,
      h,
      skew,
      layer,
      ridgeOffset: (rng() - 0.5) * 0.18,
      style: inferPeakStyle(px, py, W, H),
    });
  }
  peaks.sort((a, b) => a.layer - b.layer || a.y - b.y);
  return peaks;
}

function buildGeography(W, H) {
  const sx = (v) => (v / 2800) * W;
  const sy = (v) => (v / 1880) * H;
  const p = (x, y) => [sx(x), sy(y)];

  // Smooth mainland eastern/southern coastline defining the expanded ocean
  const coastControl = [
    p(2070, -40), p(2080, 180), p(2040, 360), p(1990, 490), p(1850, 540),
    p(1720, 585), p(1695, 670), p(1765, 725), p(1725, 805), p(1750, 875),
    p(1805, 945), p(1770, 1065), p(1710, 1210), p(1645, 1345), p(1590, 1445),
    p(1470, 1475), p(1355, 1420), p(1285, 1305), p(1235, 1290), p(1185, 1365),
    p(1165, 1510), p(1120, 1920),
  ];
  const coastSpline = fractalizePolyline(sampleCatmullRom(coastControl, 6), 8811, sx(22), 2);
  const seaPolygon = [
    ...coastSpline,
    [W + 80, H + 80],
    [W + 80, -80],
    p(2070, -40),
  ];

  // 9 Mythic archipelagos & islands across East & Far East Sea
  const islands = [
    { name: 'Phương Trượng', pts: makeIsland(sx(2400), sy(340), sx(98), sy(58), 101), ridge: makeMountainRange([p(2340, 350), p(2405, 325), p(2460, 348)], 201, sx(28), sy(30), 3) },
    { name: 'Phù Tang', pts: makeIsland(sx(2300), sy(520), sx(88), sy(54), 102), ridge: makeMountainRange([p(2245, 528), p(2305, 505), p(2355, 530)], 202, sx(24), sy(28), 3) },
    { name: 'Bồng Lai', pts: makeIsland(sx(2220), sy(660), sx(122), sy(66), 103), ridge: makeMountainRange([p(2145, 670), p(2218, 640), p(2295, 668)], 203, sx(30), sy(36), 4) },
    { name: 'Chu Sơn', pts: makeIsland(sx(2020), sy(840), sx(84), sy(52), 104), ridge: makeMountainRange([p(1975, 848), p(2022, 828), p(2068, 846)], 204, sx(24), sy(26), 3) },
    { name: 'Doanh Châu', pts: makeIsland(sx(2320), sy(960), sx(104), sy(58), 105), ridge: makeMountainRange([p(2255, 968), p(2320, 942), p(2385, 966)], 205, sx(28), sy(32), 4) },
    { name: 'Lưu Cầu', pts: makeIsland(sx(2140), sy(1320), sx(98), sy(56), 106), ridge: makeMountainRange([p(2080, 1328), p(2142, 1305), p(2198, 1326)], 206, sx(24), sy(26), 3) },
    { name: 'Quỳnh Châu', pts: makeIsland(sx(1620), sy(1570), sx(98), sy(56), 107), ridge: makeMountainRange([p(1565, 1578), p(1620, 1555), p(1678, 1576)], 207, sx(24), sy(30), 3) },
    { name: 'San Hô Đảo', pts: makeIsland(sx(2580), sy(1160), sx(110), sy(64), 108), ridge: makeMountainRange([p(2515, 1168), p(2580, 1142), p(2645, 1168)], 208, sx(26), sy(30), 3) },
    { name: 'Bích Lạc Đảo', pts: makeIsland(sx(2640), sy(940), sx(92), sy(56), 109), ridge: makeMountainRange([p(2590, 948), p(2640, 922), p(2690, 946)], 209, sx(24), sy(28), 3) },
  ];

  // 4 Great Lakes & Spirit Marshes
  const lakes = [
    { name: 'Vân Mộng Trạch', pts: makeIsland(sx(1395), sy(975), sx(56), sy(36), 601, 10) },
    { name: 'Thái Hồ', pts: makeIsland(sx(1620), sy(915), sx(44), sy(28), 602, 10) },
    { name: 'Thanh Hải', pts: makeIsland(sx(645), sy(785), sx(52), sy(30), 603, 10) },
    { name: 'Cửu U Minh Đàm', pts: makeIsland(sx(1285), sy(1735), sx(64), sy(34), 604, 10) },
  ];

  // 8 major rivers aligned to the 44-city coordinates (+160, +100 shift)
  const rivers = [
    { name: 'Hoàng Hà', width: 3.6, labelAt: 4, pts: sampleCatmullRom([p(950, 720), p(1093, 695), p(1200, 660), p(1293, 786), p(1406, 796), p(1472, 756), p(1542, 732), p(1730, 708)], 10) },
    { name: 'Trường Giang', width: 4.1, labelAt: 4, pts: sampleCatmullRom([p(930, 1060), p(1138, 962), p(1270, 982), p(1398, 962), p(1462, 976), p(1555, 936), p(1616, 904), p(1795, 890)], 10) },
    { name: 'Hán Thủy', width: 2.4, labelAt: 2, pts: sampleCatmullRom([p(1195, 850), p(1238, 874), p(1325, 892), p(1397, 905), p(1453, 969)], 8) },
    { name: 'Hoài Hà', width: 2.2, pts: sampleCatmullRom([p(1414, 872), p(1480, 882), p(1548, 888), p(1628, 852), p(1742, 842)], 8) },
    { name: 'Vị Thủy', width: 2.1, pts: sampleCatmullRom([p(1020, 818), p(1150, 825), p(1293, 822), p(1362, 806)], 7) },
    { name: 'Lạc Thủy', width: 1.8, pts: sampleCatmullRom([p(1330, 848), p(1406, 820), p(1455, 800)], 6) },
    { name: 'Châu Giang', width: 2.6, labelAt: 3, pts: sampleCatmullRom([p(800, 1320), p(970, 1285), p(1120, 1235), p(1205, 1185), p(1380, 1285), p(1520, 1392), p(1615, 1440)], 9) },
    { name: 'Linh Tuyền Hà', width: 2.0, labelAt: 2, pts: sampleCatmullRom([p(400, 540), p(590, 525), p(770, 570), p(1000, 660)], 7) },
  ];

  // Layered shan-shui mountain ranges
  const mountains = [
    ...makeMountainRange([p(240, 720), p(370, 615), p(525, 665), p(720, 595), p(900, 685)], 301, sx(44), sy(50), 5),
    ...makeMountainRange([p(255, 390), p(385, 285), p(545, 265), p(720, 320)], 302, sx(46), sy(54), 5),
    ...makeMountainRange([p(340, 1060), p(490, 995), p(630, 1055), p(790, 1095)], 303, sx(38), sy(46), 4),
    ...makeMountainRange([p(580, 1210), p(770, 1155), p(955, 1120), p(1115, 1060)], 304, sx(36), sy(42), 4),
    ...makeMountainRange([p(1080, 895), p(1195, 915), p(1290, 870)], 305, sx(30), sy(36), 4),
    ...makeMountainRange([p(1380, 695), p(1450, 620), p(1525, 595)], 306, sx(28), sy(34), 4),
    ...makeMountainRange([p(1605, 750), p(1665, 775), p(1698, 805)], 307, sx(24), sy(30), 3),
    ...makeMountainRange([p(970, 310), p(1170, 255), p(1385, 230), p(1635, 245), p(1875, 300)], 308, sx(44), sy(46), 4),
    ...makeMountainRange([p(700, 1485), p(900, 1420), p(1100, 1465), p(1300, 1525), p(1470, 1510)], 309, sx(40), sy(46), 4),
    ...makeMountainRange([p(1765, 1520), p(1875, 1465), p(1980, 1525)], 310, sx(36), sy(44), 4),
    ...makeMountainRange([p(1980, 210), p(2160, 145), p(2350, 175)], 311, sx(34), sy(40), 4),
    ...makeMountainRange([p(110, 440), p(205, 535), p(155, 680)], 312, sx(30), sy(36), 3),
  ];

  // Sacred forests & bamboo groves
  const rngForest = mulberry32(707);
  const forests = [];
  const forestCenters = [
    [920, 1460, 140], [1920, 520, 110], [320, 1420, 120], [790, 1480, 110], [1160, 1600, 120],
  ];
  for (const [fx, fy, fr] of forestCenters) {
    for (let i = 0; i < 16; i += 1) {
      const a = rngForest() * Math.PI * 2;
      const d = Math.sqrt(rngForest()) * fr;
      forests.push({ x: sx(fx + Math.cos(a) * d), y: sy(fy + Math.sin(a) * d * 0.6), r: sx(7 + rngForest() * 6) });
    }
  }

  // Desert dunes (Tây Vực & Tu La Mạc & Bạch Hổ Mạc)
  const rngDune = mulberry32(404);
  const dunes = [];
  for (let i = 0; i < 32; i += 1) {
    const x = sx(100 + rngDune() * 680);
    const y = sy(380 + rngDune() * 680);
    const len = sx(30 + rngDune() * 48);
    dunes.push({ x, y, len, h: sy(6 + rngDune() * 8) });
  }

  // Ink ocean waves
  const waves = [];
  const rngWave = mulberry32(505);
  for (let i = 0; i < 38; i += 1) {
    const x = sx(1820 + rngWave() * 860);
    const y = sy(90 + rngWave() * 1700);
    waves.push({ x, y, span: sx(22 + rngWave() * 16) });
  }

  // Big Dipper + Tử Vi star constellation in the north
  const dipper = [
    p(1200, 195), p(1285, 186), p(1360, 212), p(1435, 234),
    p(1498, 274), p(1598, 254), p(1692, 212),
  ];

  return { coastSpline, seaPolygon, islands, lakes, rivers, mountains, forests, dunes, waves, dipper };
}

function buildGrainPattern(ctx, isDark) {
  const size = 128;
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext('2d');
  const rng = mulberry32(isDark ? 9901 : 1990);
  for (let i = 0; i < 620; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 1 + rng() * 1.8;
    const a = isDark ? 0.025 + rng() * 0.035 : 0.02 + rng() * 0.035;
    tctx.fillStyle = isDark ? `rgba(226, 196, 138, ${a})` : `rgba(82, 65, 44, ${a})`;
    tctx.fillRect(x, y, w, 1);
  }
  return ctx.createPattern(tile, 'repeat');
}

const LANDMARKS = [
  { name: 'Thiên Sơn Tuyết Đỉnh', glyph: '峰', x: 350, y: 270 },
  { name: 'Nguyệt Nha Linh Tuyền', glyph: '湖', x: 430, y: 520 },
  { name: 'Kiếm Các Vân Hải', glyph: '峰', x: 1120, y: 890 },
  { name: 'Đào Hoa Cổ Viên', glyph: '林', x: 1520, y: 660 },
  { name: 'Xích Bích Hỏa Nhai', glyph: '峰', x: 1460, y: 990 },
  { name: 'Thái Hồ Thủy Quốc', glyph: '湖', x: 1620, y: 910 },
  { name: 'Hàn Uyên Cổ Kính', glyph: '淵', x: 1480, y: 270 },
  { name: 'Thần Mộc Tuyết Lâm', glyph: '林', x: 1940, y: 400 },
  { name: 'Bách Thảo U Cốc', glyph: '林', x: 880, y: 1360 },
  { name: 'Thập Vạn Đằng Sơn', glyph: '峰', x: 1180, y: 1470 },
  { name: 'Phượng Hoàng Hỏa Đảo', glyph: '島', x: 1640, y: 1560 },
  { name: 'Bích Lạc Hải Môn', glyph: '淵', x: 2560, y: 960 },
  { name: 'Côn Lôn Ngọc Trì', glyph: '湖', x: 640, y: 250 },
  { name: 'Lâu Lan Tàn Khuyết', glyph: '淵', x: 600, y: 690 },
  { name: 'Hắc Long Tuyết Nhai', glyph: '峰', x: 1760, y: 230 },
  { name: 'Thanh Khâu Vụ Lâm', glyph: '林', x: 1830, y: 560 },
  { name: 'Thái Bạch Kiếm Phong', glyph: '峰', x: 410, y: 1080 },
  { name: 'Vạn Thú Cổ Lâm', glyph: '林', x: 610, y: 1490 },
  { name: 'Minh Hà Độ Khẩu', glyph: '淵', x: 1460, y: 1690 },
  { name: 'Xích Vũ Hỏa Lĩnh', glyph: '峰', x: 1880, y: 1530 },
  { name: 'Phương Trượng Tiên Sơn', glyph: '島', x: 2400, y: 340 },
  { name: 'Lôi Trì Thiên Đỉnh', glyph: '淵', x: 2220, y: 170 },
  { name: 'Quy Khư Hải Nhãn', glyph: '淵', x: 2240, y: 1260 },
  { name: 'Bồng Lai Vân Điện', glyph: '島', x: 2220, y: 660 },
];

export class MapEngine {
  constructor({ viewport, canvas, getVisibleBounds, onSelectCity, onSelectRealm, onSelectGate, onHover }) {
    this.viewport = viewport;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.getVisibleBounds = getVisibleBounds;
    this.onSelectCity = onSelectCity;
    this.onSelectRealm = onSelectRealm;
    this.onSelectGate = onSelectGate;
    this.onHover = onHover;

    this.mapW = DEFAULT_W;
    this.mapH = DEFAULT_H;
    this.offsetX = DEFAULT_OX;
    this.offsetY = DEFAULT_OY;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.viewW = 1;
    this.viewH = 1;

    this.cam = {
      x: this.mapW / 2,
      y: this.mapH / 2,
      zoom: 0.6,
      targetX: this.mapW / 2,
      targetY: this.mapH / 2,
      targetZoom: 0.6,
    };

    this.scene = null;
    this.geo = buildGeography(this.mapW, this.mapH);
    this.geoKey = `${this.mapW}x${this.mapH}`;
    this.palette = null;
    this.grain = null;
    this.selectedCityId = null;
    this.selectedRealmCode = null;
    this.selectedGateId = null;
    this.hovered = null;

    this.showFactions = true;
    this.showLeyLines = true;
    this.showMystic = true;
    this.showTravellers = true;
    this.showAllRoutes = false;
    this.routeFocusActive = false;
    this.showFogOfWar = true;
    this.fogCanvas = null;
    this.fogCacheKey = '';

    this.hitCities = [];
    this.hitRealms = [];
    this.hitGates = [];
    this.hitTravellers = [];

    this.cityById = new Map();
    this.sampledLeyLines = [];
    this.factionCacheCanvas = null;
    this.factionCacheKey = '';
    this.labelWidthCache = new Map();
    this.cachedBounds = null;
    this.frameCenterShift = null;

    this.pointers = new Map();
    this.dragMoved = 0;
    this.lastPinchDist = 0;
    this.rafId = 0;
    this.lastTime = 0;
    this.lastQiRenderTs = 0;
    this.qiTime = 0;
    this.paused = false;
    this.docHidden = typeof document !== 'undefined' ? Boolean(document.hidden) : false;
    this.destroyed = false;

    this.reducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.onVisibilityChange = () => {
      this.docHidden = Boolean(document.hidden);
      if (this.docHidden) {
        if (this.rafId) {
          window.cancelAnimationFrame(this.rafId);
          this.rafId = 0;
        }
      } else if (!this.paused && !this.destroyed && this.scene) {
        this.lastTime = 0;
        this.requestRender();
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }

    this.refreshTheme();
    this.handleResize();
    this.bindEvents();
    this.scheduleFrame();
  }

  invalidateBounds() {
    this.cachedBounds = null;
  }

  setPaused(paused) {
    const next = Boolean(paused);
    if (this.paused === next) return;
    this.paused = next;
    if (next) {
      if (this.rafId) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    } else if (!this.docHidden && !this.destroyed && this.scene) {
      this.lastTime = 0;
      this.requestRender();
    }
  }

  measureTextCached(ctx, font, text) {
    const key = `${font}|${text}`;
    let w = this.labelWidthCache.get(key);
    if (w === undefined) {
      ctx.font = font;
      w = ctx.measureText(text).width;
      if (this.labelWidthCache.size > 512) this.labelWidthCache.clear();
      this.labelWidthCache.set(key, w);
    }
    return w;
  }

  hitKey(hit) {
    if (!hit) return '';
    if (hit.kind === 'city') return `c:${hit.data.id}`;
    if (hit.kind === 'realm') return `r:${hit.data.code}`;
    if (hit.kind === 'gate') return `g:${hit.data.id}`;
    return `t:${hit.data.labelVi || ''}`;
  }

  refreshTheme() {
    const cs = getComputedStyle(document.documentElement);
    const v = (name) => cs.getPropertyValue(name).trim();
    const isDark = document.documentElement.dataset.theme === 'lacquer';
    this.palette = {
      isDark,
      scrollBg: v('--scroll-bg'),
      scrollEdge: v('--scroll-edge'),
      scrollSea: v('--scroll-sea'),
      scrollWave: v('--scroll-wave'),
      mtDark: v('--scroll-mountain-dark'),
      mtMid: v('--scroll-mountain-mid'),
      mtLight: v('--scroll-mountain-light'),
      ice: v('--scroll-ice'),
      mist: v('--scroll-mist'),
      calligraphy: v('--scroll-calligraphy'),
      ink: v('--ink'),
      inkSecondary: v('--ink-secondary'),
      inkMuted: v('--ink-muted'),
      surface: v('--surface'),
      surfaceElevated: v('--surface-elevated'),
      border: v('--border'),
      borderStrong: v('--border-strong'),
      borderSubtle: v('--border-subtle'),
      seal: v('--seal'),
      sealInk: v('--seal-ink'),
      sealSoft: v('--seal-soft'),
      routeStroke: v('--route-stroke'),
      routeDanger: v('--route-danger'),
      gold: v('--mystic-gold'),
      jade: v('--mystic-jade'),
      azure: v('--mystic-azure'),
      violet: v('--mystic-violet'),
      crimson: v('--mystic-crimson'),
      goldSoft: v('--mystic-gold-soft'),
      jadeSoft: v('--mystic-jade-soft'),
      azureSoft: v('--mystic-azure-soft'),
      violetSoft: v('--mystic-violet-soft'),
      crimsonSoft: v('--mystic-crimson-soft'),
      fontDisplay: v('--font-display') || 'Georgia, serif',
      fontBody: v('--font-body') || 'sans-serif',
      fontBrush: v('--font-brush') || 'Georgia, serif',
    };
    this.grain = buildGrainPattern(this.ctx, isDark);
    this.geoCacheCanvas = null;
    this.geoCacheKey = '';
    this.factionCacheCanvas = null;
    this.factionCacheKey = '';
    this.labelWidthCache?.clear();
    this.requestRender();
  }

  elementColor(elName) {
    const p = this.palette;
    if (elName === 'gold') return p.gold;
    if (elName === 'jade') return p.jade;
    if (elName === 'azure') return p.azure;
    if (elName === 'violet') return p.violet;
    if (elName === 'crimson') return p.crimson;
    return p.seal;
  }

  elementSoft(elName) {
    const p = this.palette;
    if (elName === 'gold') return p.goldSoft;
    if (elName === 'jade') return p.jadeSoft;
    if (elName === 'azure') return p.azureSoft;
    if (elName === 'violet') return p.violetSoft;
    if (elName === 'crimson') return p.crimsonSoft;
    return p.sealSoft;
  }

  handleResize() {
    const rect = this.viewport.getBoundingClientRect();
    this.viewW = Math.max(1, Math.round(rect.width));
    this.viewH = Math.max(1, Math.round(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;
    this.invalidateBounds();
    this.requestRender();
  }

  bindEvents() {
    if (typeof ResizeObserver === 'function') {
      this.ro = new ResizeObserver(() => this.handleResize());
      this.ro.observe(this.viewport);
    } else {
      window.addEventListener('resize', () => this.handleResize());
    }

    this.canvas.addEventListener('pointerdown', (e) => {
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.dragMoved = 0;
        this.viewport.classList.add('is-dragging');
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
      this.canvas.setPointerCapture?.(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this.pointers.has(e.pointerId)) {
        const prev = this.pointers.get(e.pointerId);
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointers.size === 1) {
          const dx = e.clientX - prev.x;
          const dy = e.clientY - prev.y;
          this.dragMoved += Math.hypot(dx, dy);
          this.cam.targetX -= dx / this.cam.zoom;
          this.cam.targetY -= dy / this.cam.zoom;
          this.cam.x = this.cam.targetX;
          this.cam.y = this.cam.targetY;
          this.clampCamera();
          this.requestRender();
          this.onHover?.(null, e.clientX, e.clientY);
          return;
        }
        if (this.pointers.size === 2) {
          const pts = [...this.pointers.values()];
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          if (this.lastPinchDist > 8 && dist > 8) {
            const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
            const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
            this.zoomAt(midX, midY, dist / this.lastPinchDist, true);
          }
          this.lastPinchDist = dist;
          this.dragMoved = 999;
          return;
        }
      }

      const hit = this.hitTest(sx, sy);
      const changed = this.hitKey(hit) !== this.hitKey(this.hovered);
      this.hovered = hit;
      this.canvas.style.cursor = hit ? 'pointer' : 'grab';
      if (hit || changed) {
        this.onHover?.(hit, e.clientX, e.clientY);
      }
      if (changed) {
        this.requestRender();
      }
    });

    const endPointer = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const wasTap = this.pointers.size === 1 && this.dragMoved < 6;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.lastPinchDist = 0;
      if (this.pointers.size === 0) this.viewport.classList.remove('is-dragging');
      if (wasTap) {
        const rect = this.canvas.getBoundingClientRect();
        const hit = this.hitTest(e.clientX - rect.left, e.clientY - rect.top);
        if (hit?.kind === 'gate') this.onSelectGate?.(hit.data.id);
        else if (hit?.kind === 'realm') this.onSelectRealm?.(hit.data.code);
        else if (hit?.kind === 'city') {
          this.routeFocusActive = true;
          this.onSelectCity?.(hit.data.id);
        } else {
          this.routeFocusActive = false;
          this.onSelectCity?.(null);
        }
      }
    };
    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);
    this.canvas.addEventListener('pointerleave', (e) => {
      if (this.pointers.size === 0) {
        this.hovered = null;
        this.onHover?.(null, e.clientX, e.clientY);
        this.requestRender();
      }
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      this.zoomAt(sx, sy, factor, false);
    }, { passive: false });

    this.canvas.addEventListener('dblclick', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const hit = this.hitTest(sx, sy);
      if (!hit) this.zoomAt(sx, sy, 1.65, false);
    });
  }

  computeCenterShift() {
    if (!this.cachedBounds) {
      this.cachedBounds = this.getVisibleBounds ? this.getVisibleBounds() : null;
    }
    const b = this.cachedBounds;
    return {
      shiftX: b?.centerShiftX ?? 0,
      shiftY: b?.centerShiftY ?? 0,
      availW: b?.availW ?? this.viewW,
      availH: b?.availH ?? this.viewH,
    };
  }

  getCenterShift() {
    return this.frameCenterShift || this.computeCenterShift();
  }

  worldToScreen(wx, wy) {
    const { shiftX, shiftY } = this.getCenterShift();
    return {
      sx: this.viewW / 2 + shiftX + (wx - this.cam.x) * this.cam.zoom,
      sy: this.viewH / 2 + shiftY + (wy - this.cam.y) * this.cam.zoom,
    };
  }

  screenToWorld(sx, sy) {
    const { shiftX, shiftY } = this.getCenterShift();
    return {
      wx: this.cam.x + (sx - (this.viewW / 2 + shiftX)) / this.cam.zoom,
      wy: this.cam.y + (sy - (this.viewH / 2 + shiftY)) / this.cam.zoom,
    };
  }

  cityWorldPos(city) {
    return { wx: city.x + this.offsetX, wy: city.y + this.offsetY };
  }

  clampCamera() {
    const padX = this.mapW * 0.28;
    const padY = this.mapH * 0.28;
    this.cam.targetX = clamp(this.cam.targetX, -padX, this.mapW + padX);
    this.cam.targetY = clamp(this.cam.targetY, -padY, this.mapH + padY);
    this.cam.x = clamp(this.cam.x, -padX, this.mapW + padX);
    this.cam.y = clamp(this.cam.y, -padY, this.mapH + padY);
  }

  zoomAt(sx, sy, factor, instant = false) {
    const before = this.screenToWorld(sx, sy);
    const nextZoom = clamp(this.cam.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
    const { shiftX, shiftY } = this.getCenterShift();
    this.cam.targetZoom = nextZoom;
    this.cam.targetX = before.wx - (sx - (this.viewW / 2 + shiftX)) / nextZoom;
    this.cam.targetY = before.wy - (sy - (this.viewH / 2 + shiftY)) / nextZoom;
    if (instant || this.reducedMotion) {
      this.cam.zoom = this.cam.targetZoom;
      this.cam.x = this.cam.targetX;
      this.cam.y = this.cam.targetY;
    }
    this.clampCamera();
    this.requestRender();
  }

  setZoom(nextZoom) {
    const { shiftX, shiftY } = this.getCenterShift();
    const cx = this.viewW / 2 + shiftX;
    const cy = this.viewH / 2 + shiftY;
    this.zoomAt(cx, cy, nextZoom / Math.max(0.01, this.cam.targetZoom), false);
  }

  zoomBy(factor) {
    const { shiftX, shiftY } = this.getCenterShift();
    this.zoomAt(this.viewW / 2 + shiftX, this.viewH / 2 + shiftY, factor, false);
  }

  fitView(instant = false) {
    const { availW, availH } = this.getCenterShift();
    const scaleX = availW / this.mapW;
    const scaleY = availH / this.mapH;
    this.cam.targetZoom = clamp(Math.min(scaleX, scaleY) * 0.96, MIN_ZOOM, 1.5);
    this.cam.targetX = this.mapW / 2;
    this.cam.targetY = this.mapH / 2;
    if (instant || this.reducedMotion) {
      this.cam.zoom = this.cam.targetZoom;
      this.cam.x = this.cam.targetX;
      this.cam.y = this.cam.targetY;
    }
    this.requestRender();
  }

  focusWorld(wx, wy, zoom) {
    this.cam.targetX = wx;
    this.cam.targetY = wy;
    if (zoom != null) this.cam.targetZoom = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    if (this.reducedMotion) {
      this.cam.x = this.cam.targetX;
      this.cam.y = this.cam.targetY;
      this.cam.zoom = this.cam.targetZoom;
    }
    this.clampCamera();
    this.requestRender();
  }

  setScene(scene, selectedCityId, selectedRealmCode) {
    this.scene = scene;
    this.selectedCityId = selectedCityId;
    this.selectedRealmCode = selectedRealmCode;
    this.cityById = new Map((scene?.cities || []).map((c) => [c.id, c]));
    this.sampledLeyLines = (scene?.mystic?.leyLines || [])
      .map((line) => {
        const pts = (line.points || []).map((pt) => [pt.x, pt.y]);
        return pts.length >= 2 ? { element: line.element, sampled: sampleCatmullRom(pts, 12) } : null;
      })
      .filter(Boolean);
    this.factionCacheCanvas = null;
    this.factionCacheKey = '';
    if (scene?.mystic) {
      this.mapW = scene.mystic.canvasWidth || DEFAULT_W;
      this.mapH = scene.mystic.canvasHeight || DEFAULT_H;
      this.offsetX = scene.mystic.originOffsetX ?? DEFAULT_OX;
      this.offsetY = scene.mystic.originOffsetY ?? DEFAULT_OY;
    }
    const key = `${this.mapW}x${this.mapH}`;
    if (this.geoKey !== key) {
      this.geo = buildGeography(this.mapW, this.mapH);
      this.geoKey = key;
      this.geoCacheCanvas = null;
      this.geoCacheKey = '';
    }
    this.invalidateBounds();
    this.requestRender();
  }

  setSelection(cityId, realmCode, gateId = null) {
    this.selectedCityId = cityId;
    this.selectedRealmCode = realmCode;
    this.selectedGateId = gateId;
    this.requestRender();
  }

  hitTest(sx, sy) {
    if (this.showMystic) {
      for (let i = this.hitGates.length - 1; i >= 0; i -= 1) {
        const g = this.hitGates[i];
        if (Math.hypot(sx - g.sx, sy - g.sy) <= g.radius) return { kind: 'gate', data: g.gate };
      }
      for (let i = this.hitRealms.length - 1; i >= 0; i -= 1) {
        const r = this.hitRealms[i];
        if (Math.hypot(sx - r.sx, sy - r.sy) <= r.radius) return { kind: 'realm', data: r.realm };
      }
    }
    for (let i = this.hitCities.length - 1; i >= 0; i -= 1) {
      const c = this.hitCities[i];
      if (Math.hypot(sx - c.sx, sy - c.sy) <= 17) return { kind: 'city', data: c.city };
      if (c.box && sx >= c.box.x && sx <= c.box.x + c.box.w && sy >= c.box.y && sy <= c.box.y + c.box.h) {
        return { kind: 'city', data: c.city };
      }
    }
    if (this.showTravellers) {
      for (let i = this.hitTravellers.length - 1; i >= 0; i -= 1) {
        const t = this.hitTravellers[i];
        if (Math.hypot(sx - t.sx, sy - t.sy) <= 13) return { kind: 'traveller', data: t.traveller };
      }
    }
    return null;
  }

  requestRender() {
    this.dirty = true;
    this.scheduleFrame();
  }

  scheduleFrame() {
    if (this.rafId || this.destroyed || this.paused || this.docHidden) return;
    this.rafId = window.requestAnimationFrame((ts) => this.tick(ts));
  }

  tick(ts) {
    this.rafId = 0;
    if (this.destroyed || this.paused || this.docHidden) return;
    const dt = this.lastTime ? Math.min(0.05, (ts - this.lastTime) / 1000) : 0.016;
    this.lastTime = ts;

    const ease = this.reducedMotion ? 1 : 1 - Math.exp(-12 * dt);
    const dx = this.cam.targetX - this.cam.x;
    const dy = this.cam.targetY - this.cam.y;
    const dz = this.cam.targetZoom - this.cam.zoom;
    const animating = Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25 || Math.abs(dz) > 0.001;
    if (animating) {
      this.cam.x += dx * ease;
      this.cam.y += dy * ease;
      this.cam.zoom += dz * ease;
      this.dirty = true;
    } else {
      this.cam.x = this.cam.targetX;
      this.cam.y = this.cam.targetY;
      this.cam.zoom = this.cam.targetZoom;
    }

    const animateQi = !this.reducedMotion && this.showLeyLines && this.sampledLeyLines.length > 0 && Boolean(this.scene);
    if (animateQi) {
      if (this.dirty || animating || !this.lastQiRenderTs) {
        this.qiTime += dt * 0.14;
      } else if (ts - this.lastQiRenderTs >= 50) {
        this.qiTime += Math.min(0.1, (ts - this.lastQiRenderTs) / 1000) * 0.14;
        this.dirty = true;
      }
    }

    if (this.dirty) {
      this.dirty = false;
      this.draw();
      if (animateQi) this.lastQiRenderTs = ts;
    }

    if (animating || animateQi) this.scheduleFrame();
  }

  draw() {
    const ctx = this.ctx;
    const p = this.palette;
    if (!ctx || !p) return;

    this.frameCenterShift = this.computeCenterShift();
    try {
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = p.scrollBg;
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      // 1. World-space procedural geography & vector layers
      const { shiftX, shiftY } = this.frameCenterShift;
      ctx.save();
      ctx.translate(this.viewW / 2 + shiftX, this.viewH / 2 + shiftY);
      ctx.scale(this.cam.zoom, this.cam.zoom);
      ctx.translate(-this.cam.x, -this.cam.y);

      this.drawGeographyCached(ctx, p);
      if (this.scene) {
        if (this.showFactions) this.drawFactionWashWorld(ctx);
        if (this.showLeyLines) this.drawLeyLinesWorld(ctx, p);
        if (this.showFogOfWar) this.drawFogOfWarWorld(ctx, p);
        this.drawRoutesWorld(ctx, p);
      }
      ctx.restore();

      // 2. Screen-space crisp markers, labels, travellers & HUD flourishes
      this.hitCities = [];
      this.hitRealms = [];
      this.hitGates = [];
      this.hitTravellers = [];
      if (this.scene) {
        this.drawRouteDayPills(ctx, p);
        this.drawLandmarksScreen(ctx, p);
        if (this.showTravellers) this.drawTravellersScreen(ctx, p);
        if (this.showMystic) {
          this.drawRealmsScreen(ctx, p);
          this.drawGatesScreen(ctx, p);
        }
        this.drawCitiesScreen(ctx, p);
      }
    } finally {
      this.frameCenterShift = null;
    }
  }

  drawGeographyCached(ctx, p) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      this.drawGeographyWorld(ctx, p);
      return;
    }
    const cacheKey = `${this.mapW}x${this.mapH}:${p.isDark ? 'dark' : 'light'}`;
    if (!this.geoCacheCanvas || this.geoCacheKey !== cacheKey) {
      const off = document.createElement('canvas');
      off.width = this.mapW;
      off.height = this.mapH;
      const octx = off.getContext('2d');
      if (octx) {
        this.drawGeographyWorld(octx, p);
        this.geoCacheCanvas = off;
        this.geoCacheKey = cacheKey;
      } else {
        this.drawGeographyWorld(ctx, p);
        return;
      }
    }
    ctx.drawImage(this.geoCacheCanvas, 0, 0);
  }

  drawGeographyWorld(ctx, p) {
    const W = this.mapW;
    const H = this.mapH;
    const g = this.geo;
    const sx = (v) => (v / 2800) * W;
    const sy = (v) => (v / 1880) * H;

    // Base parchment rectangle
    ctx.fillStyle = p.scrollBg;
    ctx.fillRect(0, 0, W, H);

    // Subtle paper grain pattern
    if (this.grain) {
      ctx.fillStyle = this.grain;
      ctx.fillRect(0, 0, W, H);
    }

    // Soft regional painterly washes
    const northGrad = ctx.createLinearGradient(0, 0, 0, sy(460));
    northGrad.addColorStop(0, p.ice);
    northGrad.addColorStop(0.65, withAlpha(p.azure, p.isDark ? 0.08 : 0.06));
    northGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = northGrad;
    ctx.fillRect(0, 0, W, sy(460));

    const westGrad = ctx.createRadialGradient(sx(320), sy(580), sx(60), sx(320), sy(580), sx(620));
    westGrad.addColorStop(0, withAlpha(p.gold, p.isDark ? 0.14 : 0.16));
    westGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = westGrad;
    ctx.fillRect(0, 0, sx(1020), H);

    const heartGrad = ctx.createRadialGradient(sx(1420), sy(840), sx(80), sx(1420), sy(840), sx(480));
    heartGrad.addColorStop(0, withAlpha(p.jade, p.isDark ? 0.10 : 0.11));
    heartGrad.addColorStop(0.6, withAlpha(p.gold, p.isDark ? 0.05 : 0.06));
    heartGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = heartGrad;
    ctx.fillRect(sx(880), sy(360), sx(1080), sy(960));

    const shushanGrad = ctx.createRadialGradient(sx(640), sy(1120), sx(40), sx(640), sy(1120), sx(420));
    shushanGrad.addColorStop(0, withAlpha(p.jade, p.isDark ? 0.14 : 0.12));
    shushanGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shushanGrad;
    ctx.fillRect(sx(120), sy(720), sx(1020), sy(820));

    const southGrad = ctx.createRadialGradient(sx(1080), sy(1460), sx(60), sx(1080), sy(1460), sx(620));
    southGrad.addColorStop(0, withAlpha(p.jade, p.isDark ? 0.15 : 0.14));
    southGrad.addColorStop(0.65, withAlpha(p.violet, p.isDark ? 0.08 : 0.05));
    southGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = southGrad;
    ctx.fillRect(0, sy(900), sx(1840), H - sy(900));

    // Seamless Eastern & Southern ocean with shallow-to-deep bathymetry
    ctx.save();
    tracePolyline(ctx, g.seaPolygon, true);
    const seaGrad = ctx.createLinearGradient(sx(1680), 0, W, sy(420));
    seaGrad.addColorStop(0, withAlpha(p.azure, p.isDark ? 0.18 : 0.16));
    seaGrad.addColorStop(0.28, p.scrollSea);
    seaGrad.addColorStop(1, p.isDark ? withAlpha(p.scrollSea, 0.96) : p.scrollSea);
    ctx.fillStyle = seaGrad;
    ctx.fill();
    ctx.restore();

    // Shoreline ink contour ripples (4 layered traditional strokes)
    for (let i = 0; i < 4; i += 1) {
      ctx.save();
      ctx.translate(sx(i * 22), 0);
      tracePolyline(ctx, g.coastSpline);
      ctx.strokeStyle = i === 0
        ? withAlpha(p.inkMuted, 0.48)
        : i === 1
          ? withAlpha(p.azure, 0.34)
          : withAlpha(p.scrollWave, 0.56 - i * 0.14);
      ctx.lineWidth = i === 0 ? 2.4 : i === 1 ? 1.8 : 1.25;
      ctx.stroke();
      ctx.restore();
    }

    // Mythic aura glows (Zhuque Volcano, Guixu Maelstrom, Thunder Pool, Shura Battlefield, Jiuyou River)
    for (const [cx, cy, r, col] of [
      [1880, 1510, 185, p.crimson],
      [2380, 1360, 165, p.azure],
      [2340, 150, 175, p.gold],
      [130, 480, 165, p.crimson],
      [1380, 1760, 180, p.violet],
    ]) {
      const rg = ctx.createRadialGradient(sx(cx), sy(cy), sx(12), sx(cx), sy(cy), sx(r));
      rg.addColorStop(0, withAlpha(col, 0.24));
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(sx(cx), sy(cy), sx(r), 0, Math.PI * 2);
      ctx.fill();
    }

    // Classical sea wave brush strokes (Thủy Ba Văn)
    ctx.strokeStyle = withAlpha(p.scrollWave, p.isDark ? 0.65 : 0.72);
    ctx.lineWidth = 1.45;
    ctx.lineCap = 'round';
    for (const w of g.waves) {
      ctx.beginPath();
      ctx.moveTo(w.x, w.y);
      ctx.quadraticCurveTo(w.x + w.span * 0.5, w.y - 7, w.x + w.span, w.y);
      ctx.quadraticCurveTo(w.x + w.span * 1.5, w.y + 7, w.x + w.span * 2, w.y);
      ctx.stroke();
      // Delicate secondary crest echo
      ctx.beginPath();
      ctx.moveTo(w.x + w.span * 0.25, w.y + 6);
      ctx.quadraticCurveTo(w.x + w.span * 0.8, w.y + 2, w.x + w.span * 1.35, w.y + 6);
      ctx.stroke();
    }

    // Mythic islands + shoreline rings + mini-peaks
    for (const isl of g.islands) {
      tracePolyline(ctx, isl.pts, true);
      ctx.fillStyle = p.scrollBg;
      ctx.fill();
      ctx.strokeStyle = withAlpha(p.jade, 0.52);
      ctx.lineWidth = 1.8;
      ctx.stroke();
      this.drawMountainsBatch(ctx, isl.ridge, p);
    }

    // Whirlpool rings (Dragon Palace & Guixu)
    for (const [cx, cy, r1, r2] of [[2140, 980, 68, 36], [2220, 1260, 78, 40]]) {
      ctx.save();
      ctx.setLineDash([10, 6]);
      ctx.strokeStyle = withAlpha(p.azure, 0.52);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx(cx), sy(cy), sx(r1), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = p.ice;
      ctx.beginPath();
      ctx.arc(sx(cx), sy(cy), sx(r2), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Great Lakes & Spirit Marshes
    for (const lake of g.lakes || []) {
      tracePolyline(ctx, lake.pts, true);
      ctx.fillStyle = withAlpha(p.azure, p.isDark ? 0.28 : 0.20);
      ctx.fill();
      ctx.strokeStyle = withAlpha(p.azure, 0.48);
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Sacred Forests & Bamboo Groves
    ctx.fillStyle = withAlpha(p.jade, p.isDark ? 0.20 : 0.16);
    ctx.strokeStyle = withAlpha(p.jade, 0.34);
    ctx.lineWidth = 1;
    for (const tree of g.forests || []) {
      ctx.beginPath();
      ctx.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Major rivers (soft outer bed + crisp inner ink current + gleaming center sheen + calligraphy name)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const river of g.rivers) {
      tracePolyline(ctx, river.pts);
      ctx.strokeStyle = withAlpha(p.azure, 0.22);
      ctx.lineWidth = river.width * 2.8;
      ctx.stroke();

      tracePolyline(ctx, river.pts);
      ctx.strokeStyle = withAlpha(p.azure, 0.56);
      ctx.lineWidth = river.width;
      ctx.stroke();

      tracePolyline(ctx, river.pts);
      ctx.strokeStyle = withAlpha(p.ice, p.isDark ? 0.30 : 0.42);
      ctx.lineWidth = Math.max(0.8, river.width * 0.32);
      ctx.stroke();

      if (river.labelAt != null && river.pts[river.labelAt]) {
        const lp = river.pts[river.labelAt];
        ctx.save();
        ctx.font = `italic 600 12.5px ${p.fontDisplay}`;
        ctx.fillStyle = withAlpha(p.azure, 0.72);
        ctx.textAlign = 'center';
        ctx.fillText(river.name, lp[0], lp[1] - 11);
        ctx.restore();
      }
    }

    // Desert dune lines
    ctx.strokeStyle = withAlpha(p.gold, 0.34);
    ctx.lineWidth = 1.4;
    for (const d of g.dunes) {
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.quadraticCurveTo(d.x + d.len * 0.5, d.y - d.h, d.x + d.len, d.y);
      ctx.stroke();
    }

    // Layered shan-shui ink mountains (with fine brush hatch lines at higher zoom)
    this.drawMountainsBatch(ctx, g.mountains, p);

    // Arcane rings (Starfall Desert & White Tiger Desert)
    for (const [cx, cy, r, col] of [[480, 240, 52, p.violet], [430, 260, 26, p.violet], [150, 860, 54, p.gold], [210, 900, 28, p.gold]]) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.strokeStyle = withAlpha(col, 0.48);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(sx(cx), sy(cy), sx(r), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Northern Big Dipper constellation
    ctx.save();
    ctx.setLineDash([5, 4]);
    tracePolyline(ctx, g.dipper);
    ctx.strokeStyle = withAlpha(p.azure, 0.58);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = p.azure;
    for (const pt of g.dipper) {
      ctx.beginPath();
      ctx.arc(pt[0], pt[1], 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Calligraphy region labels (fade smoothly when zoomed in close)
    const labelFade = clamp(1 - (this.cam.zoom - 0.85) / 0.65, 0.14, 1);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const rl of REGION_LABELS) {
      ctx.save();
      ctx.globalAlpha = rl.alpha * labelFade;
      ctx.fillStyle = p.calligraphy;
      ctx.font = `400 ${rl.size + 14}px ${p.fontBrush}`;
      ctx.fillText(rl.han, sx(rl.x), sy(rl.y) - 18);
      ctx.font = `700 ${Math.max(12, Math.round(rl.size * 0.48))}px ${p.fontDisplay}`;
      ctx.fillText(rl.text, sx(rl.x), sy(rl.y) + 14);
      ctx.restore();
    }

    // Double classical scroll border with corner ornaments
    ctx.strokeStyle = withAlpha(p.borderStrong, 0.62);
    ctx.lineWidth = 2.4;
    ctx.strokeRect(20, 20, W - 40, H - 40);
    ctx.save();
    ctx.setLineDash([12, 7]);
    ctx.strokeStyle = withAlpha(p.borderSubtle, 0.85);
    ctx.lineWidth = 1.3;
    ctx.strokeRect(32, 32, W - 64, H - 64);
    ctx.setLineDash([]);
    ctx.strokeStyle = withAlpha(p.gold, 0.58);
    ctx.lineWidth = 2;
    const cl = 34;
    for (const [ox, oy, dx, dy] of [[24, 24, 1, 1], [W - 24, 24, -1, 1], [24, H - 24, 1, -1], [W - 24, H - 24, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(ox, oy + dy * cl);
      ctx.lineTo(ox, oy);
      ctx.lineTo(ox + dx * cl, oy);
      ctx.stroke();
      ctx.fillStyle = withAlpha(p.gold, 0.45);
      ctx.fillRect(ox + dx * 6 - 2, oy + dy * 6 - 2, 4, 4);
    }
    ctx.restore();

    // Bagua compass rose
    const cx = W - 130;
    const cy = H - 125;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = 0.48;
    ctx.strokeStyle = p.borderStrong;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(0, -52); ctx.lineTo(0, 52);
    ctx.moveTo(-52, 0); ctx.lineTo(52, 0);
    ctx.stroke();
    ctx.fillStyle = p.inkMuted;
    ctx.font = `400 18px ${p.fontBrush}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('北', 0, -64);
    ctx.fillText('南', 0, 66);
    ctx.fillText('東', 64, 0);
    ctx.fillText('西', -64, 0);
    ctx.restore();
  }

  drawMountainsBatch(ctx, peaks, p) {
    const showHatch = this.cam.zoom >= 0.82;
    for (const m of peaks) {
      const topX = m.x + m.skew;
      const topY = m.y - m.h;
      const leftX = m.x - m.w;
      const rightX = m.x + m.w;
      const style = m.style || 'ink';
      let baseCol = m.layer === 0 ? p.mtLight : m.layer === 1 ? p.mtMid : p.mtDark;
      if (style === 'jade' && m.layer >= 1) baseCol = p.jade;
      else if (style === 'volcanic' && m.layer >= 1) baseCol = p.crimson;
      const fill = withAlpha(baseCol, m.layer === 0 ? 0.30 : m.layer === 1 ? (style === 'ink' ? 0.42 : 0.24) : (style === 'ink' ? 0.48 : 0.30));
      const stroke = m.layer === 0 ? withAlpha(p.inkMuted, 0.16) : withAlpha(p.inkMuted, 0.42);

      // Soft mountain-base mist puff
      if (m.layer === 2) {
        ctx.fillStyle = withAlpha(p.mist || p.surfaceElevated, p.isDark ? 0.10 : 0.26);
        ctx.beginPath();
        ctx.ellipse(m.x, m.y + 2, m.w * 0.92, Math.max(4, m.h * 0.18), 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.moveTo(leftX, m.y);
      ctx.quadraticCurveTo(m.x - m.w * 0.35, m.y - m.h * 0.32, topX, topY);
      ctx.quadraticCurveTo(m.x + m.w * 0.35, m.y - m.h * 0.30, rightX, m.y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      // Sunlit / ink-shaded ridge split
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.lineTo(m.x + m.w * m.ridgeOffset, m.y);
      ctx.lineTo(rightX, m.y);
      ctx.quadraticCurveTo(m.x + m.w * 0.35, m.y - m.h * 0.30, topX, topY);
      ctx.closePath();
      ctx.fillStyle = withAlpha(p.mtDark, m.layer === 2 ? 0.24 : 0.12);
      ctx.fill();

      // Snow ridge caps on northern / Kunlun peaks
      if (style === 'snow' && m.layer >= 1) {
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.lineTo(topX - m.w * 0.26, topY + m.h * 0.32);
        ctx.lineTo(topX + m.w * 0.04, topY + m.h * 0.26);
        ctx.lineTo(topX + m.w * 0.24, topY + m.h * 0.34);
        ctx.closePath();
        ctx.fillStyle = withAlpha(p.ice, p.isDark ? 0.65 : 0.78);
        ctx.fill();
      }

      ctx.beginPath();
      ctx.moveTo(leftX, m.y);
      ctx.quadraticCurveTo(m.x - m.w * 0.35, m.y - m.h * 0.32, topX, topY);
      ctx.quadraticCurveTo(m.x + m.w * 0.35, m.y - m.h * 0.30, rightX, m.y);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = m.layer === 2 ? 1.45 : 1;
      ctx.stroke();

      if (showHatch && m.layer >= 1) {
        ctx.strokeStyle = withAlpha(p.inkMuted, 0.22);
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(topX + m.w * 0.08, topY + m.h * 0.22);
        ctx.lineTo(topX + m.w * 0.22, m.y - m.h * 0.18);
        ctx.moveTo(topX + m.w * 0.22, topY + m.h * 0.45);
        ctx.lineTo(topX + m.w * 0.42, m.y - m.h * 0.12);
        ctx.stroke();
      }
    }
  }

  drawFactionWashWorld(ctx) {
    const cities = this.scene.cities || [];
    if (!cities.length) return;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      this.renderFactionWashInto(ctx, cities);
      return;
    }
    let sig = '';
    for (let i = 0; i < cities.length; i += 1) {
      const c = cities[i];
      sig += `${c.id}:${c.factionColor || ''}|`;
    }
    const cacheKey = `${this.mapW}x${this.mapH}:${this.palette.isDark ? 'dark' : 'light'}:${sig}`;
    if (!this.factionCacheCanvas || this.factionCacheKey !== cacheKey) {
      const off = document.createElement('canvas');
      off.width = this.mapW;
      off.height = this.mapH;
      const octx = off.getContext('2d');
      if (octx) {
        this.renderFactionWashInto(octx, cities);
        this.factionCacheCanvas = off;
        this.factionCacheKey = cacheKey;
      } else {
        this.renderFactionWashInto(ctx, cities);
        return;
      }
    }
    ctx.drawImage(this.factionCacheCanvas, 0, 0);
  }

  drawFogOfWarWorld(ctx, p) {
    const cities = this.scene?.cities || [];
    if (!cities.length) return;
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;

    const scale = 0.25;
    const fw = Math.max(1, Math.round(this.mapW * scale));
    const fh = Math.max(1, Math.round(this.mapH * scale));
    let keyBits = '';
    for (let i = 0; i < cities.length; i += 1) {
      const c = cities[i];
      if (c.discovered !== false || c.id === this.scene.currentCityId) {
        keyBits += `${c.id},`;
      }
    }
    const cacheKey = `${fw}x${fh}:${p.isDark ? 'd' : 'l'}:${keyBits}`;
    if (!this.fogCanvas || this.fogCacheKey !== cacheKey) {
      const off = this.fogCanvas || document.createElement('canvas');
      off.width = fw;
      off.height = fh;
      const fctx = off.getContext('2d');
      if (!fctx) return;
      fctx.globalCompositeOperation = 'source-over';
      fctx.clearRect(0, 0, fw, fh);
      fctx.fillStyle = withAlpha(p.scrollBg, p.isDark ? 0.72 : 0.78);
      fctx.fillRect(0, 0, fw, fh);

      fctx.globalCompositeOperation = 'destination-out';
      for (const c of cities) {
        if (c.discovered === false && c.id !== this.scene.currentCityId) continue;
        const cx = (c.x + this.offsetX) * scale;
        const cy = (c.y + this.offsetY) * scale;
        const r = (c.id === this.scene.currentCityId ? 330 : 275) * scale;
        const grad = fctx.createRadialGradient(cx, cy, r * 0.42, cx, cy, r);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.62, 'rgba(0,0,0,0.88)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        fctx.fillStyle = grad;
        fctx.beginPath();
        fctx.arc(cx, cy, r, 0, Math.PI * 2);
        fctx.fill();
      }
      fctx.globalCompositeOperation = 'source-over';
      this.fogCanvas = off;
      this.fogCacheKey = cacheKey;
    }

    ctx.drawImage(this.fogCanvas, 0, 0, this.mapW, this.mapH);
  }

  renderFactionWashInto(ctx, cities) {
    const alpha = this.palette.isDark ? 0.13 : 0.09;
    for (const city of cities) {
      if (!city.factionColor) continue;
      if (this.showFogOfWar && city.discovered === false) continue;
      const { wx, wy } = this.cityWorldPos(city);
      const r = city.id <= 20 ? 96 : 138;
      const grad = ctx.createRadialGradient(wx, wy, 10, wx, wy, r);
      grad.addColorStop(0, withAlpha(city.factionColor, alpha));
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(wx, wy, r, 0, Math.PI * 2);
      ctx.fill();

      if (city.tier === 'capital') {
        ctx.save();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = withAlpha(city.factionColor, this.palette.isDark ? 0.24 : 0.20);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(wx, wy, r * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  drawLeyLinesWorld(ctx, p) {
    for (const line of this.sampledLeyLines) {
      const sampled = line.sampled;
      const col = this.elementColor(line.element);

      // Delicate mystical silk aura
      tracePolyline(ctx, sampled);
      ctx.strokeStyle = withAlpha(col, 0.08);
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Core dashed vein
      ctx.save();
      ctx.setLineDash([10, 9]);
      tracePolyline(ctx, sampled);
      ctx.strokeStyle = withAlpha(col, 0.38);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      // Traveling qi-motes
      if (sampled.length > 2) {
        const idxA = Math.floor((this.qiTime % 1) * (sampled.length - 1));
        const idxB = Math.floor(((this.qiTime + 0.5) % 1) * (sampled.length - 1));
        ctx.fillStyle = p.surfaceElevated;
        for (const idx of [idxA, idxB]) {
          const [qx, qy] = sampled[idx];
          ctx.beginPath();
          ctx.arc(qx, qy, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }
    }
  }

  buildActiveHighlight() {
    const pathEdges = new Set();
    const neighborEdges = new Set();
    const cityById = this.cityById;
    let focusCityId = null;

    if (this.hovered?.kind === 'city') {
      focusCityId = this.hovered.data.id;
    } else if (this.routeFocusActive && !this.selectedRealmCode && !this.selectedGateId && this.selectedCityId) {
      focusCityId = this.selectedCityId;
    }

    if (focusCityId != null) {
      for (const r of this.scene.routes || []) {
        if (r.fromId === focusCityId || r.toId === focusCityId) {
          neighborEdges.add(`${Math.min(r.fromId, r.toId)}-${Math.max(r.fromId, r.toId)}`);
        }
      }
      const sel = cityById.get(focusCityId);
      if (sel && sel.id !== this.scene.currentCityId) {
        const pathIds = sel.quotes?.[0]?.pathNodeIds || [];
        for (let i = 0; i < pathIds.length - 1; i += 1) {
          const a = pathIds[i];
          const b = pathIds[i + 1];
          pathEdges.add(`${Math.min(a, b)}-${Math.max(a, b)}`);
        }
      }
    }

    return { cityById, pathEdges, neighborEdges, focusCityId };
  }

  drawRoutesWorld(ctx, p) {
    const { cityById, pathEdges, neighborEdges } = this.buildActiveHighlight();
    for (const r of this.scene.routes || []) {
      const key = `${Math.min(r.fromId, r.toId)}-${Math.max(r.fromId, r.toId)}`;
      const isPath = pathEdges.has(key);
      const isNeighbor = neighborEdges.has(key);
      if (!this.showAllRoutes && !isPath && !isNeighbor) continue;

      const from = cityById.get(r.fromId);
      const to = cityById.get(r.toId);
      if (!from || !to) continue;
      const a = this.cityWorldPos(from);
      const b = this.cityWorldPos(to);
      const isBad = r.danger >= 3 || Boolean(r.blockedReasonVi);
      const isSea = r.kind === 'sea';
      const mx = (a.wx + b.wx) / 2;
      const my = (a.wy + b.wy) / 2 - (isSea ? 26 : 0);

      const traceRoute = () => {
        ctx.beginPath();
        ctx.moveTo(a.wx, a.wy);
        if (isSea) ctx.quadraticCurveTo(mx, my, b.wx, b.wy);
        else ctx.lineTo(b.wx, b.wy);
      };

      ctx.save();
      if (isPath) {
        traceRoute();
        ctx.strokeStyle = withAlpha(p.seal, 0.24);
        ctx.lineWidth = 8;
        ctx.lineCap = 'round';
        ctx.stroke();

        traceRoute();
        ctx.strokeStyle = p.seal;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        // Midpoint directional diamond
        const ang = Math.atan2(b.wy - a.wy, b.wx - a.wx);
        ctx.translate(mx, my);
        ctx.rotate(ang);
        ctx.fillStyle = p.sealInk;
        ctx.beginPath();
        ctx.moveTo(5, 0);
        ctx.lineTo(-4, -3.5);
        ctx.lineTo(-4, 3.5);
        ctx.closePath();
        ctx.fill();
      } else if (isNeighbor) {
        traceRoute();
        ctx.setLineDash([7, 5]);
        ctx.strokeStyle = isBad
          ? withAlpha(p.routeDanger, 0.85)
          : isSea
            ? withAlpha(p.azure, 0.82)
            : withAlpha(p.gold, 0.82);
        ctx.lineWidth = 2.1;
        ctx.stroke();
      } else {
        traceRoute();
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = isBad
          ? withAlpha(p.routeDanger, 0.30)
          : isSea
            ? withAlpha(p.azure, 0.28)
            : withAlpha(p.routeStroke, 0.35);
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawRouteDayPills(ctx, p) {
    const { cityById, pathEdges, neighborEdges } = this.buildActiveHighlight();
    if (!pathEdges.size && !neighborEdges.size) return;
    ctx.font = `700 10.5px ${p.fontBody}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const r of this.scene.routes || []) {
      const key = `${Math.min(r.fromId, r.toId)}-${Math.max(r.fromId, r.toId)}`;
      const isPath = pathEdges.has(key);
      const isNeighbor = neighborEdges.has(key) && this.cam.zoom >= 0.72;
      if (!isPath && !isNeighbor) continue;
      const from = cityById.get(r.fromId);
      const to = cityById.get(r.toId);
      if (!from || !to) continue;
      const a = this.worldToScreen(from.x + this.offsetX, from.y + this.offsetY);
      const b = this.worldToScreen(to.x + this.offsetX, to.y + this.offsetY);
      const mx = (a.sx + b.sx) / 2;
      const my = (a.sy + b.sy) / 2 - (r.kind === 'sea' ? 12 * this.cam.zoom : 0);
      const txt = r.blockedReasonVi ? '×' : `${r.days}n`;
      const tw = ctx.measureText(txt).width + 11;
      traceRoundedRect(ctx, mx - tw / 2, my - 8.5, tw, 17, 5);
      ctx.fillStyle = isPath ? p.seal : p.surfaceElevated;
      ctx.fill();
      ctx.strokeStyle = isPath ? p.sealInk : p.borderStrong;
      ctx.lineWidth = isPath ? 1.2 : 1;
      ctx.stroke();
      ctx.fillStyle = isPath ? p.sealInk : p.ink;
      ctx.fillText(txt, mx, my + 0.5);
    }
  }

  drawTravellersScreen(ctx, p) {
    const cityById = this.cityById;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.scene.travellers || []) {
      const from = cityById.get(t.fromId);
      const to = cityById.get(t.toId);
      if (!from || !to) continue;
      const prog = clamp(Number(t.progress ?? 0.5), 0.12, 0.88);
      const wx = lerp(from.x + this.offsetX, to.x + this.offsetX, prog);
      const wy = lerp(from.y + this.offsetY, to.y + this.offsetY, prog);
      const { sx, sy } = this.worldToScreen(wx, wy);
      if (sx < -30 || sx > this.viewW + 30 || sy < -30 || sy > this.viewH + 30) continue;

      const isArmy = t.kind === 'army';
      const r = isArmy ? 11 : 9.5;
      const col = t.color || (isArmy ? p.seal : t.kind === 'rival' ? p.gold : p.jade);
      ctx.fillStyle = p.surfaceElevated;
      ctx.strokeStyle = col;
      ctx.lineWidth = isArmy ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.font = `400 ${isArmy ? 12 : 10.5}px ${p.fontBrush}`;
      ctx.fillText(TRAVELLER_GLYPHS[t.kind] || '行', sx, sy + 0.5);

      this.hitTravellers.push({ sx, sy, traveller: t });
    }
  }

  drawRealmsScreen(ctx, p) {
    const realms = this.scene.mystic?.realms || [];
    const showLabelGlobal = this.cam.zoom >= 0.55;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const realm of realms) {
      const { sx, sy } = this.worldToScreen(realm.x, realm.y);
      if (sx < -60 || sx > this.viewW + 60 || sy < -60 || sy > this.viewH + 60) continue;

      const isSel = realm.code === this.selectedRealmCode;
      const isHov = this.hovered?.kind === 'realm' && this.hovered.data.code === realm.code;
      const col = this.elementColor(realm.element);
      const soft = this.elementSoft(realm.element);
      const r = isSel ? 15 : isHov ? 14 : 12;

      ctx.save();
      if (!realm.isUnlocked) ctx.globalAlpha = 0.68;

      if (isSel || isHov) {
        ctx.fillStyle = withAlpha(col, 0.24);
        ctx.beginPath();
        ctx.arc(sx, sy, r + 6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Diamond seal
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r, sy);
      ctx.closePath();
      ctx.fillStyle = isSel ? soft : p.surfaceElevated;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = isSel ? 2.4 : 1.6;
      if (!realm.isUnlocked) ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = col;
      ctx.font = `400 ${isSel ? 12.5 : 11}px ${p.fontBrush}`;
      ctx.fillText((realm.nameHan || '').slice(0, 2), sx, sy + 0.5);

      if (realm.cooldownDays > 0) {
        const badge = `${realm.cooldownDays}n`;
        ctx.font = `700 9.5px ${p.fontBody}`;
        ctx.fillStyle = p.surface;
        ctx.fillRect(sx + r - 4, sy - r - 6, 18, 12);
        ctx.fillStyle = p.inkMuted;
        ctx.fillText(badge, sx + r + 5, sy - r + 0.5);
      }

      if (showLabelGlobal || isSel || isHov) {
        ctx.font = `600 10.5px ${p.fontBody}`;
        const tw = ctx.measureText(realm.nameVi).width + 10;
        ctx.fillStyle = withAlpha(p.surfaceElevated, 0.9);
        ctx.fillRect(sx - tw / 2, sy + r + 3, tw, 15);
        ctx.strokeStyle = withAlpha(col, 0.55);
        ctx.lineWidth = 1;
        ctx.strokeRect(sx - tw / 2, sy + r + 3, tw, 15);
        ctx.fillStyle = p.ink;
        ctx.fillText(realm.nameVi, sx, sy + r + 10.5);
      }

      ctx.restore();
      this.hitRealms.push({ sx, sy, radius: r + 8, realm });
    }
  }

  drawLandmarksScreen(ctx, p) {
    if (this.cam.zoom < 0.58) return;
    ctx.save();
    ctx.font = `italic 10px ${p.fontDisplay || p.fontBody}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const lm of LANDMARKS) {
      const { sx, sy } = this.worldToScreen((lm.x / 2800) * this.mapW, (lm.y / 1880) * this.mapH);
      if (sx < -60 || sx > this.viewW + 60 || sy < -30 || sy > this.viewH + 30) continue;
      if (lm.glyph) {
        ctx.fillStyle = withAlpha(p.gold, 0.58);
        ctx.font = `400 11px ${p.fontBrush}`;
        ctx.fillText(lm.glyph, sx, sy - 9);
      }
      ctx.fillStyle = withAlpha(p.inkMuted, 0.72);
      ctx.font = `italic 10px ${p.fontDisplay || p.fontBody}`;
      ctx.fillText(lm.name, sx, sy + 2);
    }
    ctx.restore();
  }

  drawGatesScreen(ctx, p) {
    const gates = this.scene.gates || [];
    if (!gates.length) return;
    const rankColor = (g) => {
      if (g.isRedGate || g.colorKey === 'crimson') return p.routeDanger;
      if (g.colorKey === 'gold') return p.gold;
      if (g.colorKey === 'violet') return p.violet;
      if (g.colorKey === 'azure') return p.azure;
      return p.jade;
    };
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const gate of gates) {
      const anchor = this.cityById?.get(Number(gate.anchorCityId));
      const hiddenInFog = this.showFogOfWar && anchor && anchor.discovered === false && !gate.isRedGate;
      if (hiddenInFog) continue;
      const { sx, sy } = this.worldToScreen(gate.x, gate.y);
      if (sx < -40 || sx > this.viewW + 40 || sy < -40 || sy > this.viewH + 40) continue;
      const isSel = Number(this.selectedGateId) === Number(gate.id);
      const isHov = this.hovered?.kind === 'gate' && Number(this.hovered.data.id) === Number(gate.id);
      const col = rankColor(gate);
      const rx = isSel || isHov ? 11 : 9.5;
      const ry = isSel || isHov ? 15 : 13;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(sx, sy - ry);
      ctx.lineTo(sx + rx, sy - ry * 0.42);
      ctx.lineTo(sx + rx, sy + ry * 0.42);
      ctx.lineTo(sx, sy + ry);
      ctx.lineTo(sx - rx, sy + ry * 0.42);
      ctx.lineTo(sx - rx, sy - ry * 0.42);
      ctx.closePath();
      ctx.fillStyle = p.surfaceElevated;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = isSel || isHov ? 2.4 : 1.8;
      ctx.stroke();

      ctx.fillStyle = col;
      ctx.font = `700 10.5px ${p.fontBody}`;
      ctx.fillText(gate.isRedGate ? '血' : String(gate.rank || 'E'), sx, sy + 0.5);

      if (gate.daysRemaining != null) {
        const badge = `${gate.daysRemaining}n`;
        ctx.font = `700 9px ${p.fontBody}`;
        ctx.fillStyle = gate.daysRemaining <= 3 || gate.isRedGate ? p.routeDanger : p.surface;
        ctx.fillRect(sx - 11, sy + ry + 2, 22, 12);
        ctx.fillStyle = gate.daysRemaining <= 3 || gate.isRedGate ? p.sealInk : p.inkMuted;
        ctx.fillText(badge, sx, sy + ry + 8.5);
      }
      ctx.restore();
      this.hitGates.push({ sx, sy, radius: ry + 6, gate });
    }
  }

  drawCitiesScreen(ctx, p) {
    const citiesAll = [...(this.scene.cities || [])];
    const discoveredSet = new Set(
      citiesAll.filter((c) => c.discovered !== false || c.id === this.scene.currentCityId).map((c) => c.id)
    );
    const frontierSet = new Set();
    if (this.showFogOfWar) {
      for (const r of this.scene.routes || []) {
        const aD = discoveredSet.has(r.fromId);
        const bD = discoveredSet.has(r.toId);
        if (aD && !bD) frontierSet.add(r.toId);
        else if (bD && !aD) frontierSet.add(r.fromId);
      }
    }
    const cities = this.showFogOfWar
      ? citiesAll.filter((c) => discoveredSet.has(c.id))
      : citiesAll;
    const priority = (c) => {
      if (c.id === this.scene.currentCityId) return 0;
      if (!this.selectedRealmCode && c.id === this.selectedCityId) return 1;
      if (this.hovered?.kind === 'city' && this.hovered.data.id === c.id) return 2;
      if (c.underSiege) return 3;
      if (c.id <= 20) return 4;
      return 5;
    };
    cities.sort((a, b) => priority(a) - priority(b) || a.id - b.id);

    // Subtle mist pins for frontier undiscovered neighbors
    if (this.showFogOfWar && frontierSet.size > 0) {
      for (const c of citiesAll) {
        if (!frontierSet.has(c.id)) continue;
        const { sx, sy } = this.worldToScreen(c.x + this.offsetX, c.y + this.offsetY);
        if (sx < -30 || sx > this.viewW + 30 || sy < -30 || sy > this.viewH + 30) continue;
        ctx.save();
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = p.inkMuted;
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        this.hitCities.push({ sx, sy, box: null, city: c });
      }
    }

    const occupied = [];
    const pad = 4;
    const overlaps = (b) => occupied.some((o) => !(b.x + b.w + pad < o.x || b.x - pad > o.x + o.w || b.y + b.h + pad < o.y || b.y - pad > o.y + o.h));

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Reserve city pins first so labels avoid covering neighbor dots
    for (const city of cities) {
      const { sx, sy } = this.worldToScreen(city.x + this.offsetX, city.y + this.offsetY);
      if (sx < -60 || sx > this.viewW + 60 || sy < -60 || sy > this.viewH + 60) continue;
      occupied.push({ x: sx - 8, y: sy - 8, w: 16, h: 16 });
    }

    // Try 4 candidate label positions around each pin to eliminate stacking at every zoom
    const drawQueue = [];
    for (const city of cities) {
      const { sx, sy } = this.worldToScreen(city.x + this.offsetX, city.y + this.offsetY);
      if (sx < -60 || sx > this.viewW + 60 || sy < -60 || sy > this.viewH + 60) continue;
      const isCur = city.id === this.scene.currentCityId;
      const isSel = !this.selectedRealmCode && city.id === this.selectedCityId;
      const isHov = this.hovered?.kind === 'city' && this.hovered.data.id === city.id;
      const label = city.nameVi;
      const labelFont = `${isCur || isSel ? '700' : '600'} 11.5px ${p.fontBody}`;
      const lw = this.measureTextCached(ctx, labelFont, label) + 14 + (city.underSiege ? 13 : 0);
      const lh = 19;
      const candidates = [
        { x: sx - lw / 2, y: sy + 10, w: lw, h: lh },
        { x: sx - lw / 2, y: sy - 10 - lh, w: lw, h: lh },
        { x: sx + 11, y: sy - lh / 2, w: lw, h: lh },
        { x: sx - 11 - lw, y: sy - lh / 2, w: lw, h: lh },
      ];
      const forceLabel = isCur || isSel || isHov;
      let chosenBox = candidates[0];
      let showLabel = false;
      for (const cand of candidates) {
        if (!overlaps(cand)) {
          chosenBox = cand;
          showLabel = true;
          occupied.push(cand);
          break;
        }
      }
      if (!showLabel && forceLabel) {
        showLabel = true;
        occupied.push(chosenBox);
      }
      drawQueue.push({ city, sx, sy, isCur, isSel, isHov, label, box: chosenBox, showLabel });
    }

    drawQueue.reverse();
    const signals = this.scene.signals || {};
    const escortCities = new Set((signals.escortCityIds || []).map((e) => Number(e.cityId)));
    for (const item of drawQueue) {
      const { city, sx, sy, isCur, isSel, isHov, label, box, showLabel } = item;
      const dotR = isCur ? 8 : isSel ? 7 : isHov ? 7 : city.id <= 20 ? 5.5 : 5;
      const fillCol = this.showFactions && city.factionColor ? city.factionColor : p.inkMuted;
      const isCalamity = signals.calamity && Number(signals.calamity.cityId) === city.id;
      const isAuction = signals.auction && Number(signals.auction.cityId) === city.id;
      const isAbode = signals.abode && Number(signals.abode.cityId) === city.id;

      if (isCur || isSel || city.underSiege || isCalamity || isAuction || isAbode) {
        ctx.strokeStyle = isCalamity
          ? p.routeDanger
          : isCur || isSel
            ? p.seal
            : city.underSiege
              ? p.routeDanger
              : isAuction
                ? p.gold
                : p.violet;
        ctx.lineWidth = isCalamity ? 2.4 : isCur ? 2 : isSel ? 1.5 : city.underSiege ? 1.5 : 1;
        ctx.beginPath();
        ctx.arc(sx, sy, dotR + (isCalamity ? 7 : 4.5), 0, Math.PI * 2);
        ctx.stroke();
      }

      if (city.tier === 'village' && !isCur) {
        const half = dotR + 0.5;
        ctx.fillStyle = fillCol;
        ctx.fillRect(sx - half, sy - half, half * 2, half * 2);
        ctx.strokeStyle = p.jade;
        ctx.lineWidth = 1.6;
        ctx.strokeRect(sx - half, sy - half, half * 2, half * 2);
      } else {
        ctx.fillStyle = isCur ? p.seal : fillCol;
        ctx.beginPath();
        ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isCur ? p.sealInk : p.surfaceElevated;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        if (city.tier === 'capital' && !isCur) {
          ctx.strokeStyle = withAlpha(p.gold, 0.85);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(sx, sy, dotR + 2.8, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Living world event signal pills above city node
      const sigBadges = [];
      if (signals.auction && Number(signals.auction.cityId) === city.id) sigBadges.push({ glyph: '拍', color: p.gold });
      if (signals.tournament && Number(signals.tournament.cityId) === city.id) sigBadges.push({ glyph: '會', color: p.jade });
      if (isCalamity) sigBadges.push({ glyph: '劫', color: p.routeDanger });
      if (signals.abode && Number(signals.abode.cityId) === city.id) sigBadges.push({ glyph: '府', color: p.violet });
      if (escortCities.has(city.id)) sigBadges.push({ glyph: '渡', color: p.gold });
      if (sigBadges.length > 0) {
        const bw = 15;
        const gap = 3;
        const totalW = sigBadges.length * bw + (sigBadges.length - 1) * gap;
        let bx = sx - totalW / 2;
        const by = sy - dotR - 18;
        ctx.font = `700 9.5px ${p.fontBrush}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const sb of sigBadges) {
          ctx.fillStyle = p.surfaceElevated;
          ctx.fillRect(bx, by, bw, 14);
          ctx.strokeStyle = sb.color;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bx, by, bw, 14);
          ctx.fillStyle = sb.color;
          ctx.fillText(sb.glyph, bx + bw / 2, by + 7.5);
          bx += bw + gap;
        }
      }

      if (showLabel) {
        const lcx = box.x + box.w / 2;
        const lcy = box.y + box.h / 2 + 0.5;
        const labelTxt = city.underSiege ? `${label} 戰` : label;
        const isFramed = isCur || isSel || isHov;

        if (isFramed) {
          traceRoundedRect(ctx, box.x, box.y, box.w, box.h, 4);
          ctx.fillStyle = isCur ? p.seal : withAlpha(p.surface, p.isDark ? 0.92 : 0.96);
          ctx.fill();
          ctx.strokeStyle = p.seal;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = isCur ? p.sealInk : p.ink;
          ctx.font = `700 11.5px ${p.fontBody}`;
          ctx.textAlign = 'center';
          ctx.fillText(labelTxt, lcx, lcy);
        } else {
          // Borderless Ink-on-Paper Typography with soft scroll halo
          ctx.font = `${city.tier === 'capital' ? '700' : '600'} 11.5px ${p.fontBody}`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 3.5;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = withAlpha(p.scrollBg, p.isDark ? 0.88 : 0.92);
          ctx.strokeText(labelTxt, lcx, lcy);
          ctx.fillStyle = city.underSiege ? p.routeDanger : city.tier === 'capital' ? p.ink : p.inkSecondary;
          ctx.fillText(labelTxt, lcx, lcy);
        }

        // Rich LOD details when zoomed in
        if (this.cam.zoom >= 1.05) {
          const badges = [];
          if (city.presentHeroes?.length > 0) badges.push(`仙×${city.presentHeroes.length}`);
          if (city.spyLevel > 0) badges.push(`探${city.spyLevel}`);
          if (city.marketShockDelta > 0) badges.push('▲');
          else if (city.marketShockDelta < 0) badges.push('▼');
          if (badges.length > 0) {
            const sub = badges.join(' ');
            ctx.font = `600 9.5px ${p.fontBody}`;
            const sw = ctx.measureText(sub).width + 8;
            traceRoundedRect(ctx, lcx - sw / 2, box.y + box.h + 2, sw, 13, 3);
            ctx.fillStyle = p.surfaceElevated;
            ctx.fill();
            ctx.strokeStyle = p.border;
            ctx.lineWidth = 0.8;
            ctx.stroke();
            ctx.fillStyle = p.inkSecondary;
            ctx.fillText(sub, lcx, box.y + box.h + 9);
          }
        }
      }

      this.hitCities.push({ sx, sy, box: showLabel ? box : null, city });
    }
  }

  destroy() {
    this.destroyed = true;
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    this.ro?.disconnect();
    if (this.onVisibilityChange && typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
  }
}
