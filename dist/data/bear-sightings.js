/**
 * 北海道ヒグマ出没データ（過去5年分）
 *
 * ※ このファイルはデモ／初期表示用に、北海道内の実在エリア座標をもとに
 *   季節分布（春〜秋に増加）を考慮して生成されたサンプルデータセットです。
 *   scripts/collect-hokkaido-bears.mjs で取得した実データ
 *   （data/collected-bears.json）が存在する場合は自動的にマージして表示できます。
 */

export const AREA_LIST = [
  'すべて',
  '石狩・札幌',
  '後志・小樽',
  '上川・旭川',
  '渡島・函館',
  '胆振・登別/室蘭',
  '十勝・帯広',
  '釧路・根室',
  'オホーツク・知床',
  '宗谷・稚内'
];

export const TYPE_META = {
  sighting: { label: '目撃', color: '#ef4444', bg: 'rgba(239, 68, 68, 0.16)', emoji: '🐻' },
  trace: { label: '痕跡', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.16)', emoji: '🐾' },
  damage: { label: '被害', color: '#a855f7', bg: 'rgba(168, 85, 247, 0.16)', emoji: '⚠️' }
};

// 決定論的PRNG（毎回同じマップ配置になる）
function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOTSPOTS = [
  // 石狩・札幌
  { area: '石狩・札幌', municipality: '札幌市南区', location: '藻岩山登山道付近', lat: 43.0185, lng: 141.3201, spread: 0.025, weight: 16 },
  { area: '石狩・札幌', municipality: '札幌市中央区', location: '円山公園・原始林周辺', lat: 43.0531, lng: 141.3168, spread: 0.018, weight: 12 },
  { area: '石狩・札幌', municipality: '札幌市南区', location: '藤野・石山地区', lat: 42.9682, lng: 141.2962, spread: 0.032, weight: 14 },
  { area: '石狩・札幌', municipality: '札幌市西区', location: '三角山・宮の森周辺', lat: 43.0564, lng: 141.2814, spread: 0.022, weight: 10 },
  { area: '石狩・札幌', municipality: '札幌市手稲区', location: '手稲山麓・富丘地区', lat: 43.1055, lng: 141.2192, spread: 0.026, weight: 9 },
  { area: '石狩・札幌', municipality: '札幌市清田区', location: '清田・真栄地区', lat: 42.9896, lng: 141.4488, spread: 0.028, weight: 10 },
  { area: '石狩・札幌', municipality: '札幌市南区', location: '定山渓温泉周辺', lat: 42.9693, lng: 141.1636, spread: 0.03, weight: 11 },
  { area: '石狩・札幌', municipality: '江別市', location: '野幌森林公園周辺', lat: 43.0558, lng: 141.5034, spread: 0.025, weight: 7 },
  { area: '石狩・札幌', municipality: '恵庭市', location: '島松・漁川沿い', lat: 42.9122, lng: 141.5718, spread: 0.028, weight: 6 },
  // 後志・小樽
  { area: '後志・小樽', municipality: '小樽市', location: '朝里・天狗山周辺', lat: 43.1642, lng: 140.9854, spread: 0.035, weight: 11 },
  { area: '後志・小樽', municipality: '余市町', location: '果樹園周辺山際', lat: 43.1892, lng: 140.7852, spread: 0.032, weight: 8 },
  { area: '後志・小樽', municipality: '倶知安町', location: 'ニセコ山麓地区', lat: 42.8884, lng: 140.7135, spread: 0.04, weight: 8 },
  // 上川・旭川
  { area: '上川・旭川', municipality: '旭川市', location: '嵐山・神居古潭付近', lat: 43.7905, lng: 142.3134, spread: 0.04, weight: 12 },
  { area: '上川・旭川', municipality: '旭川市', location: '東旭川・旭山公園周辺', lat: 43.7686, lng: 142.4785, spread: 0.035, weight: 10 },
  { area: '上川・旭川', municipality: '上川町', location: '層雲峡温泉街付近', lat: 43.7263, lng: 142.9465, spread: 0.042, weight: 9 },
  { area: '上川・旭川', municipality: '富良野市', location: '麓郷・鳥沼地区', lat: 43.3418, lng: 142.3832, spread: 0.045, weight: 8 },
  // 渡島・函館
  { area: '渡島・函館', municipality: '函館市', location: '恵山・戸井山間部', lat: 41.8124, lng: 141.1585, spread: 0.04, weight: 9 },
  { area: '渡島・函館', municipality: '函館市', location: '亀田・赤川地区山際', lat: 41.8358, lng: 140.7894, spread: 0.032, weight: 11 },
  { area: '渡島・函館', municipality: '北斗市', location: '大野・向野地区', lat: 41.8692, lng: 140.6311, spread: 0.038, weight: 7 },
  { area: '渡島・函館', municipality: '福島町', location: '千軒地区林道付近', lat: 41.5224, lng: 140.2371, spread: 0.04, weight: 7 },
  // 胆振・登別/室蘭
  { area: '胆振・登別/室蘭', municipality: '登別市', location: '登別温泉・地獄谷周辺', lat: 42.4945, lng: 141.1482, spread: 0.03, weight: 10 },
  { area: '胆振・登別/室蘭', municipality: '室蘭市', location: '測量山・母恋南町付近', lat: 42.3134, lng: 140.9852, spread: 0.028, weight: 8 },
  { area: '胆振・登別/室蘭', municipality: '苫小牧市', location: '樽前山麓・丸山付近', lat: 42.6812, lng: 141.4864, spread: 0.04, weight: 7 },
  // 十勝・帯広
  { area: '十勝・帯広', municipality: '帯広市', location: '帯広の森・川西地区', lat: 42.8781, lng: 143.1516, spread: 0.038, weight: 9 },
  { area: '十勝・帯広', municipality: '新得町', location: '狩勝峠・サホロ周辺', lat: 43.1332, lng: 142.8185, spread: 0.045, weight: 8 },
  { area: '十勝・帯広', municipality: '浦幌町', location: '厚内・常室地区', lat: 42.8286, lng: 143.6584, spread: 0.048, weight: 7 },
  // 釧路・根室
  { area: '釧路・根室', municipality: '釧路市', location: '阿寒湖畔・まりも国道', lat: 43.4316, lng: 144.0938, spread: 0.042, weight: 9 },
  { area: '釧路・根室', municipality: '厚岸町', location: '尾幌・別寒辺牛湿原周辺', lat: 43.0954, lng: 144.8412, spread: 0.048, weight: 7 },
  { area: '釧路・根室', municipality: '標茶町', location: '虹別・塘路湖周辺', lat: 43.2981, lng: 144.5256, spread: 0.048, weight: 8 },
  // オホーツク・知床
  { area: 'オホーツク・知床', municipality: '斜里町', location: '知床五湖・ウトロ周辺', lat: 44.0725, lng: 145.0195, spread: 0.045, weight: 14 },
  { area: 'オホーツク・知床', municipality: '羅臼町', location: '羅臼ビジターセンター付近', lat: 44.0342, lng: 145.1825, spread: 0.04, weight: 11 },
  { area: 'オホーツク・知床', municipality: '北見市', location: '留辺蘂・温根湯温泉周辺', lat: 43.7582, lng: 143.5162, spread: 0.042, weight: 8 },
  // 宗谷・稚内
  { area: '宗谷・稚内', municipality: '稚内市', location: '増幌・宗谷丘陵付近', lat: 45.4426, lng: 141.8691, spread: 0.048, weight: 7 },
  { area: '宗谷・稚内', municipality: '豊富町', location: 'サロベツ原野東側林道', lat: 45.1062, lng: 141.7685, spread: 0.045, weight: 6 }
];

const DESCRIPTIONS = {
  sighting: [
    '林道脇を横断する成獣1頭を目撃。山林方向へ立ち去った。',
    '早朝の散歩中、河川敷付近でヒグマ1頭を確認。警察へ通報済み。',
    '親子連れ（母グマ1頭・子グマ1頭）が斜面を移動中との目撃情報。',
    '車両走行中、道路脇の草むらから姿を見せた。',
    '住宅街に近い公園の縁で目撃。周辺に注意喚起を実施中。'
  ],
  trace: [
    '登山道沿いで新しいフンを発見。直径約8cm。',
    '畑の周囲でヒグマの足跡（幅約13cm）を複数確認。',
    '倒木や樹皮に真新しい爪痕および毛の付着を確認。',
    '河川敷の泥地に移動方向を示す連続した足跡が残されていた。'
  ],
  damage: [
    '農地でトウモロコシの食害被害を確認。電気柵の点検を実施。',
    '生ゴミステーションが荒らされた痕跡と足跡を確認。',
    '果樹園でリンゴ・栗の枝折れおよび食痕を確認。'
  ]
};

const SOURCES = [
  '自治体公開情報（デモ）',
  '警察・防災メール（デモ）',
  '道内報道モニタリング（デモ）',
  'ひぐまっぷ連携想定（デモ）'
];

function pickWeighted(items, rand) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let r = rand() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return items[items.length - 1];
}

function generateInitialSightings() {
  const rand = mulberry32(20261224);
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const sightings = [];

  // 1) 直近の動作確認・通知テスト用に、最新データを各主要都市へ配置
  const recentSeeds = [
    { area: '石狩・札幌', municipality: '札幌市南区', location: '藻岩山観光自動車道入口付近', lat: 43.0218, lng: 141.3264, type: 'sighting', hoursAgo: 4, count: 1, description: '夕方、道路脇を横断する成獣1頭を目撃。周辺を警戒中。' },
    { area: '石狩・札幌', municipality: '札幌市中央区', location: '円山公園 西側散策路', lat: 43.0548, lng: 141.3145, type: 'trace', hoursAgo: 11, count: 1, description: '散策路付近で新しい足跡とフンを確認。' },
    { area: '石狩・札幌', municipality: '札幌市南区', location: '定山渓ダム下流 河川敷', lat: 42.9765, lng: 141.1582, type: 'sighting', hoursAgo: 20, count: 2, description: '親子とみられる2頭が川沿いを移動していた。' },
    { area: 'オホーツク・知床', municipality: '斜里町', location: '知床五湖 高架木道南側', lat: 44.0882, lng: 145.0398, type: 'sighting', hoursAgo: 9, count: 1, description: '木道から約40mの草地で採食中のヒグマを確認。' },
    { area: '上川・旭川', municipality: '旭川市', location: '嵐山公園 北側林道', lat: 43.7972, lng: 142.3185, type: 'trace', hoursAgo: 36, count: 1, description: '林道脇で爪痕と食痕を確認。' },
    { area: '渡島・函館', municipality: '函館市', location: '赤川町 山麓農道付近', lat: 41.8421, lng: 140.7932, type: 'damage', hoursAgo: 52, count: 1, description: '農作物の一部食害を確認。電気柵を補強。' },
    { area: '胆振・登別/室蘭', municipality: '登別市', location: '大湯沼川 遊歩道周辺', lat: 42.4998, lng: 141.1494, type: 'sighting', hoursAgo: 96, count: 1, description: '早朝に遊歩道付近を横断したとの目撃情報。' },
    { area: '十勝・帯広', municipality: '帯広市', location: '帯広の森 南西林縁', lat: 42.8742, lng: 143.1442, type: 'trace', hoursAgo: 140, count: 1, description: '林縁部で連続した足跡を確認。' }
  ];

  recentSeeds.forEach((seed, idx) => {
    const dt = new Date(now - seed.hoursAgo * 3600 * 1000);
    sightings.push({
      id: `recent-${idx + 1}`,
      date: dt.toISOString(),
      area: seed.area,
      municipality: seed.municipality,
      location: seed.location,
      lat: seed.lat,
      lng: seed.lng,
      type: seed.type,
      count: seed.count,
      description: seed.description,
      source: 'リアルタイム監視（デモ）',
      isDemo: true
    });
  });

  // 2) 過去5年間（2022〜2026年）の252件を生成（合計260件）
  const totalPast = 252;
  for (let i = 0; i < totalPast; i += 1) {
    const spot = pickWeighted(HOTSPOTS, rand);
    // 8日〜1825日前（5年分）
    const daysAgo = 8 + Math.floor(rand() * (365 * 5 - 8));
    const date = new Date(now - daysAgo * dayMs);

    // 活動期（4〜11月）に寄りやすいように軽く補正
    const m = date.getMonth();
    if (m <= 1 || m === 11) {
      date.setMonth(4 + Math.floor(rand() * 7));
      if (date.getTime() > now) date.setFullYear(date.getFullYear() - 1);
    }
    date.setHours(4 + Math.floor(rand() * 17), Math.floor(rand() * 60), 0, 0);

    const rType = rand();
    const type = rType < 0.58 ? 'sighting' : rType < 0.87 ? 'trace' : 'damage';
    const descList = DESCRIPTIONS[type];
    const description = descList[Math.floor(rand() * descList.length)];
    const source = SOURCES[Math.floor(rand() * SOURCES.length)];
    const count = type === 'sighting' && rand() < 0.18 ? 2 : 1;

    const lat = Number((spot.lat + (rand() - 0.5) * spot.spread * 2).toFixed(5));
    const lng = Number((spot.lng + (rand() - 0.5) * spot.spread * 2.2).toFixed(5));

    sightings.push({
      id: `hist-${i + 1}`,
      date: date.toISOString(),
      area: spot.area,
      municipality: spot.municipality,
      location: spot.location,
      lat,
      lng,
      type,
      count,
      description,
      source,
      isDemo: true
    });
  }

  return sightings.sort((a, b) => new Date(b.date) - new Date(a.date));
}

export const INITIAL_SIGHTINGS = generateInitialSightings();
