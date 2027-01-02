/**
 * World geography: coastlines, islands, ranges, rivers and place names in world coordinates.
 * Pure data and geometry, no canvas calls; map-engine.js draws it.
 * Shapes named "home" were authored on the original 2800x1880 canvas and are moved by HOME_SHIFT.
 */
import { createMulberry32 } from '@kzxl/zerojs/rng';
import { sampleCatmullRom } from '@kzxl/zerojs/geom';
import { createNoise2D, fbm2D } from '@kzxl/zerojs/noise';

export const HOME_SHIFT = { x: 2300, y: 760 };

export function mulberry32(seed) {
  const rng = createMulberry32(seed);
  return () => rng.next();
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

/** Peak look by place on the home continent (authored on a 2800x1880 canvas). */
function inferPeakStyle(x, y) {
  const nx = x / 2800;
  const ny = y / 1880;
  if (ny < 0.25 || (nx < 0.30 && ny < 0.30)) return 'snow';
  if ((nx > 0.62 && ny > 0.72) || (nx < 0.14 && ny < 0.42)) return 'volcanic';
  if ((ny > 0.56 && nx < 0.55) || (nx > 0.72 && ny < 0.46)) return 'jade';
  return 'ink';
}

function makeMountainRange(anchors, seed, baseSpread, peakHeight, density, style = null) {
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
      style: style ?? inferPeakStyle(px - HOME_SHIFT.x, py - HOME_SHIFT.y),
    });
  }
  peaks.sort((a, b) => a.layer - b.layer || a.y - b.y);
  return peaks;
}

// Coast control points. Every continent is invented: a sickle, a ring around an inner sea, a crescent desert,
// a lotus, spread wings, a coiling serpent... `cities must stay on land` is checked in tests/world-map.test.mjs.
export const CONTINENT_COASTS = [
  // Cực Bắc
  [
    [3530, 48], [3600, 43], [3730, 81], [4080, 123], [4370, 215], [4476, 270], [4610, 294], [4670, 330], [4728, 390],
    [4749, 430], [4753, 490], [4740, 530], [4690, 604], [4660, 625], [4590, 646], [4440, 610], [4360, 573],
    [4250, 558], [4140, 490], [4040, 452], [3910, 473], [3820, 458], [3660, 500], [3610, 486], [3540, 448],
    [3471, 440], [3410, 447], [3270, 568], [3200, 594], [3140, 584], [3060, 548], [2910, 532], [2820, 547],
    [2730, 548], [2550, 595], [2410, 615], [2340, 598], [2290, 570], [2268, 540], [2265, 500], [2369, 370],
    [2412, 290], [2440, 266], [2620, 272], [2970, 166], [3110, 196], [3240, 144], [3400, 127],
  ],
  // Vụ Ẩn
  [
    [740, 128], [780, 136], [812, 190], [840, 208], [1060, 188], [1270, 252], [1350, 308], [1450, 342], [1580, 411],
    [1730, 520], [1831, 650], [1853, 720], [1834, 870], [1770, 1041], [1766, 1090], [1830, 1185], [1930, 1283],
    [1946, 1320], [1890, 1471], [1870, 1477], [1820, 1464], [1770, 1476], [1660, 1428], [1580, 1374], [1530, 1361],
    [1370, 1390], [1250, 1441], [980, 1414], [912, 1380], [871, 1300], [839, 1210], [797, 1140], [731, 1080],
    [650, 1041], [621, 1010], [609, 830], [645, 770], [700, 745], [767, 760], [870, 818], [910, 913], [937, 940],
    [980, 951], [1064, 950], [1130, 1007], [1230, 1032], [1280, 1015], [1390, 900], [1450, 860], [1484, 810],
    [1493, 760], [1477, 730], [1440, 709], [1310, 698], [1230, 656], [1143, 630], [1040, 616], [900, 625], [770, 608],
    [640, 639], [570, 601], [529, 550], [525, 500], [541, 470], [632, 380], [695, 290], [720, 150],
  ],
  // Tinh Sa
  [
    [1390, 1619], [1440, 1616], [1479, 1630], [1555, 1730], [1600, 1753], [1707, 1750], [1810, 1683], [2020, 1667],
    [2090, 1695], [2135, 1750], [2138, 1780], [2121, 1810], [2003, 1870], [1920, 1950], [1791, 2030], [1701, 2110],
    [1692, 2150], [1710, 2280], [1746, 2340], [1768, 2410], [1760, 2440], [1720, 2460], [1650, 2462], [1400, 2380],
    [1300, 2376], [1150, 2341], [1020, 2223], [907, 2170], [829, 2030], [827, 1980], [869, 1900], [906, 1770],
    [930, 1739], [1010, 1708], [1120, 1698], [1210, 1637],
  ],
  // Xích Dương
  [
    [1430, 2529], [1490, 2537], [1530, 2557], [1655, 2690], [1652, 2780], [1638, 2820], [1490, 2922], [1420, 2947],
    [1402, 3000], [1412, 3080], [1434, 3130], [1517, 3240], [1631, 3360], [1686, 3450], [1689, 3520], [1656, 3580],
    [1620, 3607], [1570, 3600], [1410, 3439], [1320, 3387], [1210, 3354], [1176, 3370], [1090, 3484], [937, 3620],
    [830, 3661], [730, 3786], [700, 3806], [500, 3825], [440, 3806], [401, 3770], [389, 3730], [388, 3640],
    [420, 3606], [460, 3581], [520, 3500], [610, 3432], [700, 3339], [780, 3302], [868, 3280], [900, 3260],
    [963, 3150], [970, 3050], [960, 3020], [940, 3007], [770, 3019], [680, 3068], [510, 3138], [410, 3222],
    [308, 3240], [289, 3230], [285, 3210], [320, 3060], [309, 2950], [328, 2910], [470, 2829], [590, 2781],
    [690, 2678], [729, 2680], [790, 2732], [840, 2742], [930, 2676], [1090, 2629], [1200, 2576], [1320, 2564],
  ],
  // Phạm Âm
  [
    [2530, 2879], [2580, 2876], [2646, 2920], [2740, 3143], [2760, 3163], [2905, 3130], [2940, 3102], [2990, 3030],
    [3040, 3003], [3090, 3003], [3123, 3050], [3128, 3110], [3100, 3176], [2979, 3270], [2890, 3396], [2880, 3440],
    [2882, 3510], [2920, 3650], [2890, 3695], [2840, 3706], [2730, 3651], [2640, 3583], [2614, 3590], [2570, 3639],
    [2500, 3667], [2410, 3635], [2364, 3580], [2364, 3500], [2426, 3410], [2432, 3360], [2379, 3250], [2280, 3188],
    [2254, 3160], [2235, 3100], [2235, 3050], [2260, 3000], [2300, 2971], [2330, 2973], [2410, 3008], [2450, 3004],
    [2487, 2930],
  ],
  // Nam Minh
  [
    [3670, 2819], [3750, 2829], [3860, 2811], [3930, 2819], [3975, 2870], [3990, 2960], [3950, 2999], [3800, 3068],
    [3792, 3180], [3770, 3227], [3700, 3284], [3600, 3339], [3490, 3454], [3450, 3466], [3270, 3471], [3191, 3430],
    [3178, 3410], [3180, 3380], [3390, 3160], [3474, 3030], [3570, 2920], [3610, 2850],
  ],
  // Lôi Nguyên
  [
    [5540, 240], [5641, 270], [5677, 320], [5715, 490], [5699, 690], [5727, 830], [5727, 950], [5750, 1002],
    [5800, 1033], [5850, 1024], [5890, 990], [5940, 900], [5983, 780], [6130, 623], [6164, 570], [6182, 500],
    [6210, 474], [6250, 466], [6280, 475], [6374, 590], [6383, 650], [6331, 800], [6329, 840], [6362, 890],
    [6440, 914], [6505, 910], [6546, 890], [6604, 810], [6690, 738], [6740, 669], [6768, 600], [6754, 480],
    [6782, 410], [6779, 330], [6800, 284], [6830, 273], [6950, 272], [6980, 279], [7006, 300], [7012, 340],
    [6975, 410], [6940, 523], [6934, 610], [6966, 690], [6967, 730], [6900, 818], [6840, 938], [6798, 1160],
    [6750, 1219], [6668, 1280], [6630, 1402], [6570, 1432], [6510, 1431], [6460, 1403], [6360, 1315], [6330, 1307],
    [6250, 1358], [6030, 1375], [6013, 1400], [5988, 1530], [5960, 1547], [5900, 1544], [5810, 1521], [5775, 1500],
    [5716, 1370], [5590, 1214], [5477, 1120], [5457, 1090], [5463, 1060], [5505, 990], [5507, 840], [5502, 810],
    [5455, 740], [5437, 690], [5440, 645], [5481, 580], [5492, 540], [5441, 360], [5491, 270],
  ],
  // Vũ Xà
  [
    [5680, 1838], [5720, 1832], [5890, 1845], [6100, 1879], [6260, 1856], [6400, 1877], [6650, 1976], [6780, 2067],
    [6836, 2160], [6896, 2230], [6916, 2280], [6929, 2420], [6899, 2530], [6860, 2599], [6740, 2704], [6690, 2714],
    [6550, 2708], [6518, 2720], [6479, 2770], [6467, 2840], [6480, 2881], [6520, 2911], [6580, 2923], [6700, 2920],
    [6840, 2957], [6880, 2979], [6953, 3090], [6976, 3170], [6970, 3191], [6940, 3206], [6870, 3179], [6680, 3194],
    [6570, 3133], [6380, 3139], [6250, 3094], [6214, 3070], [6197, 3020], [6191, 2820], [6176, 2750], [6183, 2710],
    [6260, 2610], [6330, 2565], [6394, 2480], [6481, 2410], [6497, 2380], [6495, 2350], [6470, 2323], [6400, 2283],
    [6270, 2236], [6196, 2180], [6160, 2166], [6100, 2174], [6030, 2243], [5910, 2268], [5860, 2265], [5770, 2215],
    [5657, 2120], [5540, 2057], [5509, 2020], [5520, 1994], [5598, 1950], [5632, 1870],
  ],
  // Hồng Hoang
  [
    [5050, 3059], [5090, 3064], [5310, 3166], [5380, 3183], [5448, 3240], [5490, 3253], [5690, 3200], [5740, 3158],
    [5820, 3058], [5860, 3055], [5910, 3074], [5927, 3090], [5933, 3120], [5902, 3200], [5876, 3350], [5833, 3420],
    [5760, 3491], [5740, 3527], [5722, 3610], [5690, 3643], [5650, 3653], [5500, 3651], [5450, 3678], [5330, 3785],
    [5260, 3802], [5209, 3790], [5188, 3750], [5196, 3670], [5181, 3580], [5193, 3500], [5184, 3450], [5160, 3418],
    [5046, 3340], [5021, 3270], [4971, 3190], [4973, 3160], [5001, 3100], [5020, 3074],
  ],
  // Vĩnh Dạ
  [
    [2050, 3667], [2190, 3692], [2209, 3790], [2308, 3840], [2399, 3930], [2421, 3990], [2417, 4020], [2390, 4042],
    [2360, 4042], [2300, 4006], [2270, 4001], [2100, 4073], [2020, 4078], [1920, 4033], [1830, 4047], [1770, 4043],
    [1713, 4010], [1693, 3970], [1700, 3943], [1720, 3924], [1810, 3908], [1850, 3850], [1929, 3790],
  ],
  // Trung Thổ
  [
    [2430, 960], [2500, 880], [2600, 850], [2700, 905], [2800, 880], [2880, 800], [2990, 790], [3080, 850],
    [3130, 950], [3200, 985], [3290, 930], [3360, 840], [3480, 790], [3620, 800], [3740, 770], [3860, 820],
    [3960, 890], [4060, 865], [4170, 835], [4280, 865], [4380, 940], [4340, 1120], [4290, 1250], [4150, 1300],
    [4020, 1345], [3995, 1430], [4065, 1485], [4025, 1565], [4050, 1635], [4105, 1705], [4070, 1825], [4010, 1970],
    [3945, 2105], [3890, 2205], [3770, 2235], [3655, 2180], [3585, 2065], [3535, 2050], [3485, 2125], [3465, 2270],
    [3480, 2345], [3590, 2385], [3720, 2370], [3850, 2400], [3900, 2475], [3830, 2560], [3690, 2600], [3560, 2600],
    [3450, 2560], [3370, 2470], [3270, 2400], [3170, 2430], [3060, 2475], [2950, 2440], [2870, 2360], [2760, 2330],
    [2650, 2370], [2520, 2370], [2410, 2300], [2390, 2200], [2450, 2110], [2430, 2000], [2500, 1910], [2560, 1830],
    [2520, 1740], [2420, 1690], [2330, 1610], [2300, 1500], [2345, 1400], [2300, 1300], [2310, 1180], [2370, 1080],
  ],
];

export const ISLE_COASTS = [
  [
    [300, 359], [354, 370], [388, 420], [373, 480], [320, 562], [300, 570], [270, 557], [242, 520], [230, 480],
    [255, 400],
  ],
  [
    [4970, 549], [5050, 552], [5090, 570], [5105, 590], [5108, 620], [5070, 652], [5010, 665], [4970, 650],
    [4947, 590], [4955, 560],
  ],
  [
    [2110, 828], [2140, 830], [2163, 870], [2166, 900], [2140, 922], [2110, 915], [2093, 890], [2091, 850],
  ],
  [
    [330, 1018], [370, 1020], [400, 1037], [435, 1120], [429, 1150], [406, 1180], [340, 1205], [300, 1196],
    [270, 1176], [232, 1110], [246, 1070],
  ],
  [
    [5160, 1298], [5190, 1320], [5185, 1360], [5160, 1378], [5110, 1387], [5080, 1375], [5081, 1350], [5120, 1316],
  ],
  [
    [6920, 1667], [6950, 1673], [6974, 1700], [6978, 1730], [6960, 1751], [6930, 1751], [6906, 1730], [6905, 1690],
  ],
  [
    [5310, 1678], [5340, 1685], [5380, 1729], [5487, 1790], [5507, 1850], [5480, 1885], [5450, 1884], [5400, 1854],
    [5343, 1780], [5305, 1750], [5287, 1700],
  ],
  [
    [360, 1825], [380, 1825], [397, 1840], [402, 1860], [390, 1881], [370, 1882], [345, 1860], [344, 1840],
  ],
  [
    [150, 2220], [190, 2216], [228, 2240], [230, 2270], [200, 2306], [170, 2311], [134, 2280], [127, 2250],
  ],
  [
    [1110, 2559], [1136, 2560], [1132, 2590], [1103, 2610], [1073, 2610], [1050, 2588],
  ],
  [
    [5600, 2579], [5630, 2586], [5649, 2610], [5657, 2700], [5640, 2724], [5597, 2740], [5610, 2780], [5591, 2810],
    [5550, 2826], [5514, 2820], [5474, 2790], [5467, 2730], [5500, 2690], [5560, 2702], [5543, 2640], [5547, 2610],
    [5570, 2587],
  ],
  [
    [4900, 2617], [4930, 2617], [4944, 2630], [4943, 2660], [4920, 2687], [4890, 2683], [4873, 2660], [4878, 2630],
  ],
  [
    [2140, 2680], [2164, 2690], [2181, 2720], [2170, 2750], [2150, 2758], [2130, 2749], [2111, 2720], [2118, 2690],
  ],
  [
    [5380, 2788], [5420, 2794], [5447, 2810], [5453, 2830], [5430, 2847], [5400, 2848], [5368, 2830], [5358, 2800],
  ],
  [
    [4260, 3040], [4310, 3056], [4346, 3090], [4350, 3120], [4330, 3149], [4290, 3158], [4262, 3140], [4241, 3060],
  ],
  [
    [1850, 3058], [1870, 3056], [1896, 3070], [1962, 3150], [1975, 3180], [2001, 3320], [1980, 3347], [1937, 3360],
    [1900, 3361], [1880, 3350], [1809, 3210], [1812, 3180], [1847, 3140], [1829, 3090],
  ],
  [
    [4580, 3138], [4620, 3135], [4640, 3160], [4630, 3189], [4584, 3220], [4580, 3310], [4550, 3344], [4477, 3390],
    [4431, 3460], [4400, 3470], [4380, 3460], [4378, 3420], [4437, 3360], [4460, 3256], [4540, 3209],
  ],
  [
    [3970, 3177], [4010, 3172], [4036, 3190], [4043, 3240], [4025, 3270], [3990, 3275], [3962, 3250], [3950, 3210],
  ],
  [
    [4170, 3275], [4240, 3291], [4269, 3310], [4279, 3350], [4260, 3384], [4230, 3398], [4200, 3382], [4168, 3300],
  ],
  [
    [3720, 3425], [3760, 3430], [3830, 3480], [3840, 3500], [3816, 3550], [3780, 3576], [3750, 3581], [3720, 3577],
    [3670, 3598], [3652, 3570], [3686, 3460],
  ],
  [
    [6370, 3477], [6390, 3481], [6410, 3502], [6420, 3560], [6384, 3640], [6340, 3677], [6316, 3670], [6299, 3650],
    [6285, 3580], [6311, 3530],
  ],
  [
    [4210, 3519], [4248, 3530], [4256, 3560], [4243, 3620], [4200, 3701], [4160, 3734], [4090, 3717], [4023, 3660],
    [4022, 3630], [4041, 3590], [4090, 3534],
  ],
  [
    [6900, 3630], [6930, 3625], [6956, 3640], [6953, 3690], [6905, 3760], [6850, 3772], [6802, 3740], [6788, 3690],
    [6810, 3664],
  ],
  [
    [2600, 3687], [2640, 3698], [2679, 3740], [2693, 3780], [2680, 3811], [2640, 3807], [2602, 3770], [2584, 3710],
  ],
  [
    [6010, 3739], [6070, 3749], [6096, 3810], [6045, 3920], [6020, 3936], [5980, 3939], [5940, 3926], [5915, 3900],
    [5895, 3860], [5893, 3820], [5920, 3776],
  ],
  [
    [4710, 3814], [4750, 3818], [4786, 3850], [4771, 3880], [4730, 3909], [4690, 3916], [4662, 3890], [4674, 3850],
  ],
  [
    [2900, 3829], [2930, 3825], [2966, 3840], [2980, 3860], [2971, 3890], [2940, 3897], [2911, 3880], [2891, 3850],
  ],
  [
    [3580, 3868], [3605, 3880], [3597, 3920], [3570, 3951], [3530, 3956], [3507, 3940], [3506, 3910], [3530, 3885],
  ],
];

function closedCoast(points, seed, rough) {
  const ring = sampleCatmullRom([...points, points[0]], 4);
  return fractalizePolyline(ring, seed, rough, 3);
}

/** Small rocks and islets scattered just off a coast. */
function offshoreRocks(coast, seed) {
  const rng = mulberry32(seed);
  const rocks = [];
  for (let i = 4; i < coast.length - 4; i += 6 + Math.floor(rng() * 34)) {
    const [ax, ay] = coast[i - 4];
    const [bx, by] = coast[i + 4];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    const out = 14 + rng() * rng() * 60;
    for (const side of [1, -1]) {
      const x = coast[i][0] + ((by - ay) / len) * out * side;
      const y = coast[i][1] - ((bx - ax) / len) * out * side;
      if (!isInside(coast, x, y)) {
        const size = 3 + rng() * rng() * 13;
        rocks.push(makeIsland(x, y, size * (0.8 + rng() * 0.7), size, seed + i, 7));
        break;
      }
    }
  }
  return rocks;
}

/** Bounding box of a list of [x, y] points. */
export function boundsOf(pts) {
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const [x, y] of pts) {
    if (x < box.x0) box.x0 = x;
    if (x > box.x1) box.x1 = x;
    if (y < box.y0) box.y0 = y;
    if (y > box.y1) box.y1 = y;
  }
  return box;
}

/** The part of a closed ring inside a box (Sutherland-Hodgman); its cut edges run along the box sides. */
export function clipRing(ring, { x0, y0, x1, y1 }) {
  let pts = ring;
  for (const [axis, limit, sign] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) {
    if (!pts.length) break;
    const kept = [];
    let prev = pts[pts.length - 1];
    let prevIn = (prev[axis] - limit) * sign >= 0;
    for (const pt of pts) {
      const isIn = (pt[axis] - limit) * sign >= 0;
      if (isIn !== prevIn) {
        const t = (limit - prev[axis]) / (pt[axis] - prev[axis]);
        kept.push([prev[0] + (pt[0] - prev[0]) * t, prev[1] + (pt[1] - prev[1]) * t]);
      }
      if (isIn) kept.push(pt);
      prev = pt;
      prevIn = isIn;
    }
    pts = kept;
  }
  return pts;
}

export function isInside(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Smooth 0..1 noise for deciding where woods and hills gather. */
export function makePatchNoise(seed) {
  const noise = createNoise2D(seed);
  return (x, y) => Math.max(0, Math.min(1, 0.5 + 0.5 * fbm2D((nx, ny) => noise.value(nx, ny), x, y, { octaves: 2 })));
}

/** Covers land with thousands of tiny trees and hills in patches, row by row so each row crosses the coast once. */
function scatterTerrain(coasts, dunes) {
  const rng = mulberry32(6161);
  const woods = makePatchNoise(71);
  const hills = makePatchNoise(72);
  const trees = [];
  const knolls = [];
  const top = 60;
  const step = 13;
  const rows = Array.from({ length: 318 }, () => []);
  for (const ring of coasts) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const [low, high] = ring[i][1] < ring[j][1] ? [ring[i], ring[j]] : [ring[j], ring[i]];
      const last = Math.min(rows.length - 1, Math.ceil((high[1] - top) / step) - 1);
      for (let row = Math.max(0, Math.ceil((low[1] - top) / step)); row <= last; row += 1) {
        rows[row].push(low[0] + ((high[0] - low[0]) * (top + row * step - low[1])) / (high[1] - low[1]));
      }
    }
  }
  for (const [row, cuts] of rows.entries()) {
    const y = top + row * step;
    cuts.sort((a, b) => a - b);
    for (let c = 0; c + 1 < cuts.length; c += 2) {
      for (let x = cuts[c] + 9 + rng() * 8; x < cuts[c + 1] - 9; x += 13 + rng() * 9) {
        const wood = woods(x / 210, y / 170) * 0.72 + woods(x / 62 + 9, y / 54) * 0.28;
        const hill = hills(x / 240, y / 190) * 0.75 + hills(x / 70 + 5, y / 60) * 0.25;
        if (wood < 0.56 && hill < 0.62) continue;
        if (dunes.some(([cx, cy, hw, hh]) => Math.abs(x - cx) < hw && Math.abs(y - cy) < hh)) continue;
        if (rng() < 0.18) continue;
        const mark = { x: x + (rng() - 0.5) * 6, y: y + (rng() - 0.5) * 12, r: 4.2 + rng() * 2.6 };
        if (wood >= 0.56) trees.push(mark);
        else knolls.push({ ...mark, r: mark.r * 1.5 });
      }
    }
  }
  return { trees, knolls };
}

/** Turns an island outline around its centre; `deg` is clockwise on screen. */
function turn(pts, cx, cy, deg) {
  const a = (deg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return pts.map(([x, y]) => [cx + (x - cx) * cos - (y - cy) * sin, cy + (x - cx) * sin + (y - cy) * cos]);
}

// name, centre x/y, radius x/y, turn, peak style (null = flat)
const WIDE_ISLANDS = [
  ['Lôi Vực', 4560, 945, 205, 88, 0, 'ink'],
  ['Phượng Hoàng Lĩnh', 4180, 2295, 112, 62, 0, 'volcanic'],
  ['Thanh Khâu', 4205, 1310, 128, 62, 0, 'jade'],
  ['Cự Tích Đảo', 4340, 3560, 78, 44, 0, 'jade'],
  ['Huyền Vũ Đảo', 5160, 2900, 64, 38, 0, 'volcanic'],
];

const WIDE_RANGES = [
  // points, seed, spread, height, density, style
  // Cực Bắc: a frozen spine with volcanoes at the east end
  [[[2470, 440], [2620, 400], [2800, 350]], 401, 30, 46, 5, 'ink'],
  [[[2960, 240], [3200, 210], [3440, 190], [3640, 170]], 402, 30, 50, 5, 'snow'],
  [[[3900, 230], [4120, 250], [4300, 290]], 403, 30, 46, 5, 'snow'],
  [[[4420, 350], [4560, 400], [4660, 480]], 404, 26, 44, 4, 'volcanic'],
  // Vụ Ẩn: a ring of peaks around the inner sea
  [[[760, 360], [900, 280], [1080, 270], [1240, 300]], 405, 28, 48, 5, 'snow'],
  [[[1420, 350], [1580, 480], [1680, 640]], 406, 30, 52, 5, 'snow'],
  [[[1720, 820], [1680, 980], [1580, 1080]], 407, 28, 44, 4, 'ink'],
  [[[880, 1020], [960, 1100], [1100, 1190]], 408, 24, 34, 4, 'ink'],
  // Tinh Sa: low red ridges
  [[[1120, 2120], [1240, 2220], [1400, 2280]], 409, 26, 30, 4, 'volcanic'],
  [[[1640, 1900], [1760, 1830], [1900, 1780]], 410, 24, 28, 4, 'ink'],
  // Xích Dương
  [[[1120, 2960], [1180, 3070], [1280, 3160]], 411, 28, 60, 4, 'snow'],
  [[[620, 3480], [700, 3420], [800, 3440]], 412, 24, 30, 4, 'volcanic'],
  [[[460, 3700], [500, 3790]], 413, 20, 28, 3, 'ink'],
  // Phạm Âm: petals meet at a holy massif
  [[[2560, 3240], [2640, 3200], [2760, 3200], [2820, 3260]], 414, 26, 50, 5, 'jade'],
  [[[2660, 3010], [2650, 3110]], 415, 16, 26, 4, 'jade'],
  // Nam Minh
  [[[3420, 3300], [3520, 3230], [3620, 3140]], 416, 20, 30, 4, 'jade'],
  [[[3760, 2930], [3860, 2870]], 417, 18, 28, 4, 'jade'],
  [[[4080, 3660], [4180, 3650]], 418, 18, 36, 4, 'volcanic'],
  // Lôi Điểu: both wings and the breast
  [[[5500, 380], [5530, 560], [5560, 760], [5620, 940]], 419, 28, 54, 5, 'snow'],
  [[[6170, 760], [6190, 880], [6120, 1060]], 420, 26, 40, 4, 'ink'],
  [[[6840, 400], [6830, 600], [6760, 820], [6640, 980]], 421, 28, 50, 5, 'snow'],
  // Vũ Xà: a ridge that follows the serpent's back
  [[[5800, 1960], [6000, 1990], [6260, 2020], [6480, 2050]], 422, 26, 34, 5, 'jade'],
  [[[6660, 2140], [6780, 2300], [6720, 2480]], 423, 26, 44, 5, 'jade'],
  [[[6440, 2620], [6300, 2740], [6240, 2900]], 424, 26, 58, 5, 'snow'],
  [[[6480, 3050], [6640, 3040], [6800, 3080]], 425, 22, 46, 4, 'snow'],
  // Hồng Hoang
  [[[5200, 3300], [5320, 3400], [5400, 3420]], 426, 24, 30, 4, 'volcanic'],
  [[[5600, 3380], [5740, 3310], [5860, 3220]], 427, 22, 28, 4, 'ink'],
  // Vĩnh Dạ
  [[[1860, 4020], [1980, 3930], [2060, 3790]], 428, 28, 54, 5, 'snow'],
  [[[2160, 3930], [2280, 3990]], 429, 22, 40, 4, 'snow'],
];

const WIDE_LAKES = [
  ['Băng Kính Hồ', 3240, 380, 74, 26], ['Vụ Nguyệt Hồ', 1500, 720, 44, 26], ['Kiếm Hồ', 1130, 400, 30, 16],
  ['Nguyệt Nhãn Ốc Đảo', 1500, 2010, 46, 22], ['Song Hà Trạch', 1080, 2030, 34, 18], ['Hỏa Nguyên Hồ', 960, 3170, 46, 28],
  ['Tâm Liên Trì', 2690, 3330, 40, 20], ['Ngũ Hồ', 6480, 1010, 66, 26], ['Ngũ Hồ Đông', 6640, 1090, 34, 18],
  ['Hồ Tâm', 5880, 2060, 48, 24], ['Thiên Kính Hồ', 6330, 2940, 52, 20], ['Vân Đỉnh Trì', 6560, 2520, 28, 14], ['Mộng Tuyền', 5480, 3580, 30, 16],
];

const WIDE_RIVERS = [
  ['Thần Hà', 3.6, 2, [[1130, 2980], [1240, 2880], [1330, 2800], [1430, 2700], [1530, 2620], [1600, 2560]]],
  ['Xích Hà', 2.8, 2, [[960, 3190], [860, 3280], [720, 3290], [600, 3380]]],
  ['Vụ Hà', 2.8, 2, [[1560, 520], [1500, 720], [1420, 860], [1390, 960]]],
  ['Bạch Dương Hà', 2.6, 2, [[1660, 900], [1740, 860], [1830, 760], [1900, 700]]],
  ['Tinh Lộ Hà', 2.6, 2, [[1720, 1900], [1600, 1960], [1500, 2010], [1300, 2000], [1080, 2030], [900, 2060]]],
  ['Phạm Hà', 3, 2, [[2690, 3330], [2600, 3240], [2540, 3130], [2560, 2990], [2600, 2880]]],
  ['Liên Hà', 2.6, 2, [[3500, 3260], [3620, 3200], [3700, 3080], [3820, 3040], [3920, 3000]]],
  ['Lôi Hà', 3.2, 2, [[6480, 1010], [6340, 1090], [6200, 1100], [6060, 1220], [5960, 1400], [5900, 1540]]],
  ['Hồng Hiệp Hà', 2.4, 2, [[5660, 880], [5780, 1020], [5860, 1180], [5760, 1290]]],
  ['Hắc Hà', 4.4, 3, [[6250, 2050], [6420, 2140], [6560, 2200], [6660, 2340], [6600, 2480], [6440, 2480], [6320, 2520]]],
  ['Hàn Hà', 2.6, 2, [[3240, 370], [3120, 420], [3080, 500], [3140, 580]]],
  ['Mộng Hà', 2.4, 2, [[5330, 3420], [5420, 3560], [5400, 3700], [5320, 3800]]],
];

const WIDE_FORESTS = [
  [900, 1000, 90, 18, 0.7], [1500, 1160, 120, 22, 0.6], [1660, 700, 90, 16, 0.7], [2620, 480, 110, 14, 0.5], [3440, 330, 130, 16, 0.4],
  [980, 2820, 120, 20, 0.6], [720, 3400, 100, 18, 0.6], [2480, 3420, 90, 18, 0.8], [2860, 3280, 80, 16, 0.8], [3560, 3100, 110, 26, 0.6],
  [3900, 2900, 70, 12, 0.6], [5600, 1060, 80, 20, 0.9], [6640, 960, 90, 18, 0.8], [6080, 2110, 140, 26, 0.5], [6640, 2320, 150, 40, 0.9],
  [6460, 2660, 90, 16, 0.6], [5160, 3240, 70, 10, 0.6],
];

// Desert dunes: centre x/y, half width/height, count
const WIDE_DUNES = [
  [1340, 1930, 300, 130, 30], [1720, 1960, 120, 80, 9], [520, 2900, 190, 90, 12], [620, 3600, 70, 80, 5], [5420, 3480, 200, 110, 14],
  [6300, 3060, 110, 50, 6], [6260, 1180, 110, 60, 5],
];

// Open water for wave strokes: x/y/width/height, count
const OPEN_SEAS = [
  [60, 540, 160, 420, 5], [80, 1300, 640, 500, 12], [60, 2000, 640, 460, 10], [700, 640, 480, 180, 5], [2100, 1000, 160, 600, 5],
  [1900, 2200, 380, 900, 14], [80, 3300, 300, 760, 8], [1100, 3720, 560, 360, 9], [2500, 3860, 1700, 260, 14], [3050, 2700, 420, 300, 8],
  [4320, 2500, 1100, 600, 20], [4700, 3400, 260, 600, 8], [5050, 700, 420, 1000, 14], [4960, 1900, 420, 700, 12], [5500, 2200, 640, 340, 10],
  [6000, 1600, 900, 180, 8], [5700, 2640, 480, 420, 8], [6980, 1300, 140, 1500, 8], [6500, 3360, 540, 640, 10], [2100, 640, 220, 240, 3], [2500, 680, 1900, 60, 8],
];

export function buildGeography() {
  const sx = (v) => v + HOME_SHIFT.x;
  const sy = (v) => v + HOME_SHIFT.y;
  const p = (x, y) => [sx(x), sy(y)];

  const landmasses = CONTINENT_COASTS.map((pts, i) => closedCoast(pts, 8811 + i, 34));

  // 9 Mythic archipelagos & islands across East & Far East Sea
  const islands = [
    { name: 'Phương Trượng', pts: makeIsland(...p(2400, 340), 98, 58, 101), ridge: makeMountainRange([p(2340, 350), p(2405, 325), p(2460, 348)], 201, 28, 30, 3) },
    { name: 'Phù Tang', pts: makeIsland(...p(2300, 520), 88, 54, 102), ridge: makeMountainRange([p(2245, 528), p(2305, 505), p(2355, 530)], 202, 24, 28, 3) },
    { name: 'Bồng Lai', pts: makeIsland(...p(2220, 660), 122, 66, 103), ridge: makeMountainRange([p(2145, 670), p(2218, 640), p(2295, 668)], 203, 30, 36, 4) },
    { name: 'Chu Sơn', pts: makeIsland(...p(2020, 840), 84, 52, 104), ridge: makeMountainRange([p(1975, 848), p(2022, 828), p(2068, 846)], 204, 24, 26, 3) },
    { name: 'Doanh Châu', pts: makeIsland(...p(2320, 960), 104, 58, 105), ridge: makeMountainRange([p(2255, 968), p(2320, 942), p(2385, 966)], 205, 28, 32, 4) },
    { name: 'Lưu Cầu', pts: makeIsland(...p(2140, 1320), 98, 56, 106), ridge: makeMountainRange([p(2080, 1328), p(2142, 1305), p(2198, 1326)], 206, 24, 26, 3) },
    { name: 'Quỳnh Châu', pts: makeIsland(...p(1620, 1570), 98, 56, 107), ridge: makeMountainRange([p(1565, 1578), p(1620, 1555), p(1678, 1576)], 207, 24, 30, 3) },
    { name: 'San Hô Đảo', pts: makeIsland(...p(2580, 1160), 110, 64, 108), ridge: makeMountainRange([p(2515, 1168), p(2580, 1142), p(2645, 1168)], 208, 26, 30, 3) },
    { name: 'Bích Lạc Đảo', pts: makeIsland(...p(2640, 940), 92, 56, 109), ridge: makeMountainRange([p(2590, 948), p(2640, 922), p(2690, 946)], 209, 24, 28, 3) },
  ];

  ISLE_COASTS.forEach((pts, i) => islands.push({ name: '', pts: closedCoast(pts, 8850 + i, 20), ridge: [] }));
  WIDE_ISLANDS.forEach(([name, x, y, rx, ry, deg, style], i) => {
    const span = Math.max(rx, ry) * 0.55;
    const along = ry > rx ? 90 + deg : deg;
    const ridge = style
      ? makeMountainRange(turn([[x - span, y], [x, y - 4], [x + span, y]], x, y, along), 520 + i, Math.min(30, Math.min(rx, ry) * 0.5), Math.min(38, 16 + span * 0.18), 4, style)
      : [];
    islands.push({ name, pts: turn(makeIsland(x, y, rx, ry, 480 + i), x, y, deg), ridge });
  });

  // 4 Great Lakes & Spirit Marshes
  const lakes = [
    { name: 'Vân Mộng Trạch', pts: makeIsland(...p(1395, 975), 56, 36, 601, 10) },
    { name: 'Thái Hồ', pts: makeIsland(...p(1620, 915), 44, 28, 602, 10) },
    { name: 'Thanh Hải', pts: makeIsland(...p(645, 785), 52, 30, 603, 10) },
    { name: 'Cửu U Minh Đàm', pts: makeIsland(...p(1285, 1735), 64, 34, 604, 10) },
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
    ...makeMountainRange([p(240, 720), p(370, 615), p(525, 665), p(720, 595), p(900, 685)], 301, 44, 50, 5),
    ...makeMountainRange([p(255, 390), p(385, 285), p(545, 265), p(720, 320)], 302, 46, 54, 5),
    ...makeMountainRange([p(340, 1060), p(490, 995), p(630, 1055), p(790, 1095)], 303, 38, 46, 4),
    ...makeMountainRange([p(580, 1210), p(770, 1155), p(955, 1120), p(1115, 1060)], 304, 36, 42, 4),
    ...makeMountainRange([p(1080, 895), p(1195, 915), p(1290, 870)], 305, 30, 36, 4),
    ...makeMountainRange([p(1380, 695), p(1450, 620), p(1525, 595)], 306, 28, 34, 4),
    ...makeMountainRange([p(1605, 750), p(1665, 775), p(1698, 805)], 307, 24, 30, 3),
    ...makeMountainRange([p(970, 310), p(1170, 255), p(1385, 230), p(1635, 245), p(1875, 300)], 308, 44, 46, 4),
    ...makeMountainRange([p(700, 1485), p(900, 1420), p(1100, 1465), p(1300, 1525), p(1470, 1510)], 309, 40, 46, 4),
    ...makeMountainRange([p(1765, 1520), p(1875, 1465), p(1980, 1525)], 310, 36, 44, 4),
    ...makeMountainRange([p(1980, 210), p(2160, 145), p(2350, 175)], 311, 34, 40, 4),
    ...makeMountainRange([p(110, 440), p(205, 535), p(155, 680)], 312, 30, 36, 3),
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
      forests.push({ x: sx(fx + Math.cos(a) * d), y: sy(fy + Math.sin(a) * d * 0.6), r: 7 + rngForest() * 6 });
    }
  }

  // Desert dunes (Tây Vực & Tu La Mạc & Bạch Hổ Mạc)
  const rngDune = mulberry32(404);
  const dunes = [];
  for (let i = 0; i < 32; i += 1) {
    const x = sx(100 + rngDune() * 680);
    const y = sy(380 + rngDune() * 680);
    const len = 30 + rngDune() * 48;
    dunes.push({ x, y, len, h: 6 + rngDune() * 8 });
  }

  // Ink ocean waves
  const waves = [];
  const rngWave = mulberry32(505);
  for (let i = 0; i < 38; i += 1) {
    const x = sx(1820 + rngWave() * 860);
    const y = sy(90 + rngWave() * 1700);
    waves.push({ x, y, span: 22 + rngWave() * 16 });
  }

  // Big Dipper + Tử Vi star constellation in the north
  const dipper = [
    p(1200, 195), p(1285, 186), p(1360, 212), p(1435, 234),
    p(1498, 274), p(1598, 254), p(1692, 212),
  ];

  for (const [name, x, y, rx, ry] of WIDE_LAKES) lakes.push({ name, pts: makeIsland(x, y, rx, ry, 640 + lakes.length, 12) });
  for (const [name, width, labelAt, pts] of WIDE_RIVERS) {
    rivers.push({ name, width, labelAt: labelAt * 8, pts: sampleCatmullRom(pts, 8) });
  }
  for (const [pts, seed, spread, height, density, style] of WIDE_RANGES) {
    mountains.push(...makeMountainRange(pts, seed, spread, height, density, style));
  }
  for (const [fx, fy, fr, count, squash] of WIDE_FORESTS) {
    for (let i = 0; i < count; i += 1) {
      const a = rngForest() * Math.PI * 2;
      const d = Math.sqrt(rngForest()) * fr;
      forests.push({ x: fx + Math.cos(a) * d, y: fy + Math.sin(a) * d * squash, r: 7 + rngForest() * 6 });
    }
  }
  for (const [cx, cy, hw, hh, count] of WIDE_DUNES) {
    for (let i = 0; i < count; i += 1) {
      dunes.push({ x: cx + (rngDune() * 2 - 1) * hw, y: cy + (rngDune() * 2 - 1) * hh, len: 30 + rngDune() * 48, h: 6 + rngDune() * 8 });
    }
  }
  for (const [x, y, w, h, count] of OPEN_SEAS) {
    for (let i = 0; i < count; i += 1) waves.push({ x: x + rngWave() * w, y: y + rngWave() * h, span: 22 + rngWave() * 16 });
  }

  const { trees, knolls } = scatterTerrain([...landmasses, ...islands.map((isl) => isl.pts)], WIDE_DUNES);
  for (const f of forests) trees.push({ x: f.x, y: f.y, r: 5 + f.r * 0.2 });
  const rocks = landmasses.flatMap((coast, i) => offshoreRocks(coast, 9100 + i * 1000));

  return { landmasses, islands, rocks, lakes, rivers, mountains, trees, knolls, dunes, waves, dipper };
}

const HOME_LANDMARKS = [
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

const HOME_LABELS = [
  { text: 'Cửu Châu', x: 1425, y: 845, size: 36, alpha: 0.48 },
  { text: 'Tây Vực', x: 550, y: 640, size: 28, alpha: 0.46 },
  { text: 'Côn Lôn', x: 420, y: 415, size: 26, alpha: 0.48 },
  { text: 'Bắc Minh', x: 1400, y: 210, size: 28, alpha: 0.46 },
  { text: 'Lôi Vực', x: 2220, y: 175, size: 26, alpha: 0.46 },
  { text: 'Tu La Mạc', x: 195, y: 615, size: 26, alpha: 0.46 },
  { text: 'Bồng Lai', x: 2220, y: 585, size: 26, alpha: 0.48 },
  { text: 'Đông Hải', x: 2040, y: 1120, size: 30, alpha: 0.42 },
  { text: 'Viễn Đông', x: 2560, y: 1160, size: 26, alpha: 0.44 },
  { text: 'Thục Sơn', x: 640, y: 1220, size: 26, alpha: 0.46 },
  { text: 'Nam Hoang', x: 1080, y: 1580, size: 28, alpha: 0.46 },
  { text: 'Cửu U', x: 1360, y: 1775, size: 26, alpha: 0.46 },
];


// Sights beyond the home continent, in world coordinates.
const WIDE_LANDMARKS = [
  ['Vạn Lý Băng Tùng', '林', 2560, 500], ['Thiên Khanh Vẫn Thạch', '淵', 2880, 400], ['Bạch Hồ Tuyết Nhai', '峰', 3420, 180], ['Hàn Triều Cảng', '島', 3560, 380],
  ['Vô Thanh Băng Lâm', '林', 4060, 330], ['Bách Khẩu Hỏa Sơn', '峰', 4480, 510],
  ['Lôi Chùy Nhai', '峰', 720, 540], ['Long Thuyền Cổ Táng', '淵', 1040, 460], ['Trầm Nguyệt Nội Hải', '淵', 1080, 760], ['Cự Nhân Thạch Lộ', '峰', 760, 940],
  ['Nguyệt Quang Bạch Dương', '林', 1760, 700], ['Hắc Sâm Vạn Tùng', '林', 960, 1020], ['Hải Yêu Eo Biển', '淵', 700, 780], ['Tháp Chuông Không Người', '塔', 1380, 1280],
  ['Lưu Tinh Cổ Trường', '原', 1560, 1840], ['Hồ Lô Ốc Đảo', '湖', 1500, 2060], ['Bạch Cốt Sa Lộ', '原', 1260, 1920], ['Ca Sa Phong', '峰', 1420, 2310],
  ['Kính Sa Bình Nguyên', '原', 1760, 1990], ['Phong Thực Ma Thành', '淵', 1010, 2140],
  ['Vạn Thú Đại Nguyên', '原', 1080, 3250], ['Hỏa Nguyên Tuyết Đỉnh', '峰', 1240, 3060], ['Thần Mộc Trầm Hà', '湖', 1360, 2880], ['Khô Cốt Hải Ngạn', '原', 440, 3600],
  ['Tinh Kim Đại Khanh', '淵', 680, 3560], ['Hắc Diệu Nhai', '峰', 1500, 3420], ['Ba Mươi Sáu Muối Tỉnh', '淵', 840, 2920],
  ['Vô Ưu Lâm', '林', 2480, 3440], ['Thiên Diệp Liên Đầm', '湖', 2700, 3370], ['Kim Cương Tọa', '峰', 2740, 3150], ['Vạn Chuông Nhai', '峰', 2920, 3120],
  ['Bồ Đề Cổ Đạo', '林', 2640, 3090], ['Ngũ Sắc Hải Môn', '淵', 2680, 3640],
  ['Cửu Khúc Liên Hà', '湖', 3700, 3120], ['Hồng Thụ Thủy Lâm', '林', 3380, 3340], ['Thang Vân Điền', '峰', 3820, 3000], ['Phi Ngư Đảo', '島', 4000, 3300],
  ['Thiên Điểu Lâm', '林', 4300, 3090], ['Xích Viêm Tế Đàn', '峰', 4180, 3580], ['Trân Châu Hoàn', '島', 4480, 3400],
  ['Bắc Dực Tuyết Phong', '峰', 5540, 300], ['Cự Hùng Cốc', '林', 5580, 720], ['Thiên Trụ Sâm Lâm', '林', 5640, 1110], ['Hồng Nhai Vạn Tầng', '淵', 5880, 1370],
  ['Quỷ Môn Thạch Trụ', '峰', 6040, 1180], ['Lôi Ức Hẻm Núi', '淵', 6240, 640], ['Bách Lý Hồng Phong', '林', 6700, 1020], ['Đông Dực Hàn Uyên', '淵', 6860, 500],
  ['Bạc Long Vịnh', '湖', 5760, 700],
  ['Vũ Lân Cổ Lâm', '林', 6360, 2060], ['Thiên Xà Đầu Giác', '島', 5640, 1960], ['Đằng La Thiên Khanh', '淵', 6540, 2100], ['Phi Bạo Thiên Nhai', '峰', 6820, 2420],
  ['Hắc Hà Ngư Long', '湖', 6580, 2380], ['Cổ Tuyến Thiên Đồ', '原', 6360, 2700], ['Xà Vĩ Hỏa Giác', '峰', 6760, 3040], ['Lam Băng Tháp Phong', '峰', 6560, 3140], ['Loan Nguyệt Nội Loan', '淵', 6100, 2360],
  ['Hồng Sa Vô Tận', '原', 5520, 3440], ['Thập Nhị Hải Trụ', '峰', 5220, 3800], ['Mộng Ca Cốc', '淵', 5340, 3700], ['Bạch Kình Hải Lộ', '淵', 4960, 3360], ['Huỳnh Quang Động', '淵', 5960, 3760], ['Tam Giác Quỷ Hải', '淵', 5900, 2680],
  ['Tuyệt Đối Hàn Cực', '原', 2200, 4040], ['Vạn Niên Băng Phách', '淵', 1820, 4060], ['Cực Quang Nam Môn', '峰', 2110, 3700],
  ['Hàn Sa Cô Đảo', '島', 5028, 606], ['Vụ Môn Thạch Đảo', '島', 2129, 875], ['Lôi Vực Tiêu Đảo', '島', 5135, 1344],
  ['Đông Hải Vọng Đảo', '島', 6940, 1710], ['Tây Mạc Hỏa Tiêu', '島', 180, 2263], ['Vô Biên Đá Ngầm', '淵', 4908, 2652],
  ['Tinh Trầm Cổ Đảo', '島', 2146, 2719], ['Hồng San Thạch Hoàn', '島', 5406, 2820], ['Bích San Đảo', '島', 4224, 3336],
  ['Thiên Nhai Băng Đảo', '島', 6873, 3699], ['Nam Cực Hỏa Đảo', '島', 4724, 3865], ['Phạm Hải Thiền Đảo', '島', 2935, 3861],
  ['Minh Triều Cô Đảo', '島', 3554, 3913],
  ['Cực Bắc Ngân Tùng', '林', 3800, 300], ['Băng Tủy Thiên Khanh', '淵', 4300, 390], ['Tuyết Tê Bình Nguyên', '原', 3000, 430], ['Huyền Băng Cổ Tháp', '塔', 4500, 540],
  ['Lôi Điểu Thạch Trận', '峰', 5700, 460], ['Thiên Lôi Cổ Hồ', '湖', 6400, 1100],
  ['Vụ Ẩn Thanh Trúc', '林', 800, 320], ['Bạch Vụ Linh Hồ', '湖', 1120, 520], ['Cửu Khúc Thạch Lâm', '林', 1640, 1120], ['Ẩn Long Cổ Phong', '峰', 720, 880],
  ['Tinh Sa Lưu Ly Hồ', '湖', 1160, 1780], ['Tàn Nguyệt Sa Lĩnh', '峰', 1740, 2360], ['Kim Vũ Thạch Nguyên', '原', 1520, 1700],
  ['Xích Dương Hỏa Tùng', '林', 680, 3380], ['Đan Hà Thiên Trụ', '峰', 1140, 2860], ['Hỏa Tinh Cổ Hồ', '湖', 960, 3200], ['Liệt Nhật Thạch Lâm', '林', 1500, 3500],
  ['Phạm Âm Bồ Đề Lâm', '林', 2540, 3220], ['Tịnh Tâm Liên Hồ', '湖', 2860, 3500], ['Kim Chung Cổ Tháp', '塔', 2380, 3220],
  ['Vạn Thú Thanh Nguyên', '原', 5360, 3300], ['Hồng Hoang Thạch Phong', '峰', 5600, 3560], ['Cổ Mộc U Lâm', '林', 5240, 3160], ['Địa Mạch Linh Hồ', '湖', 5800, 3240],
  ['Vũ Xà Linh Thụ', '林', 6040, 1980], ['Thanh Lân Thạch Lâm', '峰', 6600, 2180], ['Xà Vĩ Cổ Hồ', '湖', 6320, 2860], ['Vạn Vũ Bình Nguyên', '原', 6720, 2700],
  ['Nam Minh San Hô Lâm', '林', 3820, 2900], ['Bích Triều Linh Hồ', '湖', 3520, 3200], ['Vạn Đảo Thiên Tháp', '塔', 3740, 3220],
].map(([name, glyph, x, y]) => ({ name, glyph, x, y }));

const OCEAN_LABELS = [
  { text: 'Vụ Hải', x: 420, y: 1800, size: 32, alpha: 0.42 },
  { text: 'Tinh Trầm Dương', x: 2100, y: 2640, size: 32, alpha: 0.42 },
  { text: 'Vô Biên Hải', x: 4900, y: 2380, size: 42, alpha: 0.42 },
  { text: 'Lôi Trạch Dương', x: 5240, y: 1080, size: 28, alpha: 0.42 },
  { text: 'Nam Minh Hải', x: 3540, y: 3780, size: 34, alpha: 0.42 },
  { text: 'Hàn Triều', x: 3700, y: 640, size: 26, alpha: 0.42 },
  { text: 'Trầm Nguyệt Nội Hải', x: 1080, y: 690, size: 22, alpha: 0.4 },
  { text: 'Xà Loan', x: 6040, y: 2460, size: 24, alpha: 0.4 },
  { text: 'Bắc Minh Đại Dương', x: 1980, y: 430, size: 30, alpha: 0.42 },
  { text: 'Hồng Hoang Ngoại Hải', x: 5260, y: 2940, size: 30, alpha: 0.42 },
  { text: 'Đông Lôi Hải', x: 7140, y: 980, size: 28, alpha: 0.42 },
  { text: 'Tây Xích Hải', x: 180, y: 2800, size: 28, alpha: 0.42 },
  { text: 'Nam Cực U Hải', x: 4700, y: 4100, size: 30, alpha: 0.42 },
];

const fromHome = (item) => ({ ...item, x: item.x + HOME_SHIFT.x, y: item.y + HOME_SHIFT.y });

export const LANDMARKS = [...HOME_LANDMARKS.map(fromHome), ...WIDE_LANDMARKS];
export const REGION_LABELS = [...HOME_LABELS.map(fromHome), ...OCEAN_LABELS];

// Shown when the camera is too far out for region names.
export const CONTINENT_LABELS = [
  { code: 'central_earth', text: 'Trung Thổ Cửu Châu', x: 3240, y: 1700 },
  { code: 'far_north', text: 'Cực Bắc Tuyết Nguyên', x: 3520, y: 300 },
  { code: 'sacred_chant', text: 'Phạm Âm Phật Thổ', x: 2680, y: 3300 },
  { code: 'myriad_isles', text: 'Nam Minh Vạn Đảo', x: 3860, y: 3230 },
  { code: 'star_sands', text: 'Tinh Sa Đại Mạc', x: 1420, y: 2070 },
  { code: 'mist_hidden', text: 'Vụ Ẩn Cổ Lục', x: 1440, y: 560 },
  { code: 'crimson_sun', text: 'Xích Dương Đại Lục', x: 1000, y: 3230 },
  { code: 'thunder_plain', text: 'Lôi Điểu Thần Châu', x: 6080, y: 1080 },
  { code: 'feathered_serpent', text: 'Vũ Xà Lâm Châu', x: 6560, y: 2420 },
  { code: 'primordial_wilds', text: 'Hồng Hoang Thạch Châu', x: 5440, y: 3390 },
  { code: 'endless_night', text: 'Vĩnh Dạ Băng Uyên', x: 2060, y: 3960 },
];
