/**
 * 北海道ヒグマ出没情報 マルチソース定期収集スクリプト
 *
 * 収集対象:
 *   1. 札幌市オープンデータ（CKAN API / CSV）
 *   2. 北海道オープンデータポータル（HARP CKAN API / 各市町村CSV）
 *   3. 北海道警察・ほくとくん関連ニュース（RSS）
 *   4. 北海道内市町村・報道 ヒグマ出没情報（RSS）
 *
 * 出力:
 *   - data/collected-bears.json
 *   - dist/data/collected-bears.json（Cloudflare Workers 配信用）
 *
 * 実行:
 *   node scripts/collect-hokkaido-bears.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.resolve(__dirname, 'sources.config.json');
const OUTPUT_PATHS = [
  path.resolve(ROOT_DIR, 'data/collected-bears.json'),
  path.resolve(ROOT_DIR, 'dist/data/collected-bears.json')
];

// 北海道の主要市町村 簡易ジオコーディング辞書（RSS等の住所・見出しから代表座標を推定）
const MUNICIPALITY_COORDS = [
  { name: '札幌市南区', area: '石狩・札幌', lat: 42.9875, lng: 141.3531 },
  { name: '札幌市中央区', area: '石狩・札幌', lat: 43.0554, lng: 141.341 },
  { name: '札幌市西区', area: '石狩・札幌', lat: 43.0744, lng: 141.3014 },
  { name: '札幌市手稲区', area: '石狩・札幌', lat: 43.1225, lng: 141.2464 },
  { name: '札幌市清田区', area: '石狩・札幌', lat: 42.9968, lng: 141.4452 },
  { name: '札幌市厚別区', area: '石狩・札幌', lat: 43.0387, lng: 141.4728 },
  { name: '札幌市豊平区', area: '石狩・札幌', lat: 43.0282, lng: 141.3752 },
  { name: '札幌市', area: '石狩・札幌', lat: 43.0618, lng: 141.3545 },
  { name: '江別市', area: '石狩・札幌', lat: 43.1038, lng: 141.536 },
  { name: '千歳市', area: '石狩・札幌', lat: 42.8208, lng: 141.6508 },
  { name: '恵庭市', area: '石狩・札幌', lat: 42.8825, lng: 141.5764 },
  { name: '北広島市', area: '石狩・札幌', lat: 42.9854, lng: 141.5632 },
  { name: '石狩市', area: '石狩・札幌', lat: 43.1714, lng: 141.3142 },
  { name: '小樽市', area: '後志・小樽', lat: 43.1907, lng: 140.9947 },
  { name: '余市町', area: '後志・小樽', lat: 43.1967, lng: 140.7867 },
  { name: '倶知安町', area: '後志・小樽', lat: 42.9016, lng: 140.7586 },
  { name: 'ニセコ町', area: '後志・小樽', lat: 42.8047, lng: 140.6873 },
  { name: '旭川市', area: '上川・旭川', lat: 43.7706, lng: 142.365 },
  { name: '上川町', area: '上川・旭川', lat: 43.8474, lng: 142.7689 },
  { name: '富良野市', area: '上川・旭川', lat: 43.3421, lng: 142.3832 },
  { name: '美瑛町', area: '上川・旭川', lat: 43.5889, lng: 142.4694 },
  { name: '名寄市', area: '上川・旭川', lat: 44.3558, lng: 142.4633 },
  { name: '函館市', area: '渡島・函館', lat: 41.7687, lng: 140.7288 },
  { name: '北斗市', area: '渡島・函館', lat: 41.824, lng: 140.6525 },
  { name: '七飯町', area: '渡島・函館', lat: 41.8931, lng: 140.6914 },
  { name: '福島町', area: '渡島・函館', lat: 41.4822, lng: 140.2512 },
  { name: '八雲町', area: '渡島・函館', lat: 42.2533, lng: 140.2683 },
  { name: '登別市', area: '胆振・登別/室蘭', lat: 42.4128, lng: 141.1066 },
  { name: '室蘭市', area: '胆振・登別/室蘭', lat: 42.3152, lng: 140.974 },
  { name: '苫小牧市', area: '胆振・登別/室蘭', lat: 42.6342, lng: 141.6054 },
  { name: '伊達市', area: '胆振・登別/室蘭', lat: 42.4728, lng: 140.8655 },
  { name: '帯広市', area: '十勝・帯広', lat: 42.9239, lng: 143.1961 },
  { name: '新得町', area: '十勝・帯広', lat: 43.0819, lng: 142.8331 },
  { name: '音更町', area: '十勝・帯広', lat: 42.9908, lng: 143.2008 },
  { name: '浦幌町', area: '十勝・帯広', lat: 42.805, lng: 143.6531 },
  { name: '広尾町', area: '十勝・帯広', lat: 42.2886, lng: 143.3106 },
  { name: '釧路市', area: '釧路・根室', lat: 42.9849, lng: 144.3814 },
  { name: '厚岸町', area: '釧路・根室', lat: 43.0544, lng: 144.8475 },
  { name: '標茶町', area: '釧路・根室', lat: 43.2981, lng: 144.6022 },
  { name: '根室市', area: '釧路・根室', lat: 43.3301, lng: 145.5829 },
  { name: '斜里町', area: 'オホーツク・知床', lat: 43.9119, lng: 144.6664 },
  { name: '羅臼町', area: 'オホーツク・知床', lat: 44.0172, lng: 145.1897 },
  { name: '網走市', area: 'オホーツク・知床', lat: 44.0206, lng: 144.2735 },
  { name: '北見市', area: 'オホーツク・知床', lat: 43.8031, lng: 143.8908 },
  { name: '紋別市', area: 'オホーツク・知床', lat: 44.3564, lng: 143.3547 },
  { name: '稚内市', area: '宗谷・稚内', lat: 45.4157, lng: 141.6731 },
  { name: '豊富町', area: '宗谷・稚内', lat: 45.1022, lng: 141.7731 }
];

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCsv(csvText) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) rows.push(row);
  }
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, '').trim());
  return rows.slice(1).map((cols) => {
    const record = {};
    headers.forEach((h, idx) => {
      record[h] = cols[idx] ?? '';
    });
    return record;
  });
}

function detectType(text) {
  if (/被害|食害|人身|襲|農作物|けが|負傷|死亡/.test(text)) return 'damage';
  if (/痕跡|フン|糞|足跡|爪痕|食痕|毛/.test(text)) return 'trace';
  return 'sighting';
}

function normalizeDate(rawDate) {
  if (!rawDate) return null;
  const normalized = String(rawDate)
    .replace(/[年月]/g, '-')
    .replace(/日/g, '')
    .replace(/\//g, '-')
    .trim();
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function pickField(record, candidates) {
  for (const key of candidates) {
    const match = Object.keys(record).find((k) => k.includes(key));
    if (match && record[match]) return record[match];
  }
  return '';
}

function isWithinRetention(isoDate, retentionYears) {
  const target = new Date(isoDate).getTime();
  const cutoff = Date.now() - retentionYears * 365 * 24 * 60 * 60 * 1000;
  return target >= cutoff && target <= Date.now() + 24 * 3600 * 1000;
}

function matchMunicipality(text) {
  for (const entry of MUNICIPALITY_COORDS) {
    if (text.includes(entry.name)) return entry;
  }
  // 「市」「町」「村」を省略した表記への簡易マッチ（例: "札幌"）
  for (const entry of MUNICIPALITY_COORDS) {
    const shortName = entry.name.replace(/(市.*区|市|町|村)$/, '');
    if (shortName.length >= 2 && text.includes(shortName)) return entry;
  }
  return null;
}

async function fetchWithTimeout(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { 'User-Agent': 'HokkaidoBearNavCollector/2.0 (+https://github.com/masatacamera/hokkaido-bear-map)' },
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

async function collectFromCkan(source, retentionYears) {
  const res = await fetchWithTimeout(source.endpoint);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const packages = json?.result?.results ?? [];
  const csvResources = [];

  for (const pkg of packages) {
    for (const r of pkg.resources ?? []) {
      if ((r.format || '').toUpperCase() === 'CSV' && r.url) {
        csvResources.push({ name: r.name || pkg.title, url: r.url });
      }
    }
  }

  const items = [];
  for (const resource of csvResources) {
    try {
      const csvRes = await fetchWithTimeout(resource.url);
      if (!csvRes.ok) continue;
      const buf = Buffer.from(await csvRes.arrayBuffer());
      const text = new TextDecoder('utf-8').decode(buf);
      const rows = parseCsv(text);

      for (const row of rows) {
        const lat = Number.parseFloat(pickField(row, ['緯度', 'lat', 'latitude']));
        const lng = Number.parseFloat(pickField(row, ['経度', 'lng', 'lon', 'longitude']));
        const dateRaw = pickField(row, ['出没日', '発見日', '日付', 'date', '日時']);
        const isoDate = normalizeDate(dateRaw);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isoDate) continue;
        if (lat < 41.0 || lat > 45.6 || lng < 139.0 || lng > 146.0) continue;
        if (!isWithinRetention(isoDate, retentionYears)) continue;

        const location = pickField(row, ['場所', '住所', '地区', '町名', '地名']) || source.defaultMunicipality;
        const detail = pickField(row, ['内容', '状況', '備考', '出没内容', '区分']) || 'ヒグマ出没情報';
        const kindText = `${pickField(row, ['区分', '種別', '状況'])} ${detail}`;
        const matched = matchMunicipality(`${location} ${detail}`);

        items.push({
          id: `${source.id}-${isoDate.slice(0, 10)}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
          date: isoDate,
          area: matched?.area || source.defaultArea,
          municipality: matched?.name || source.defaultMunicipality,
          location,
          lat,
          lng,
          type: detectType(kindText),
          count: 1,
          description: detail,
          source: source.name,
          isDemo: false
        });
      }
    } catch {
      // 個別CSVの失敗はスキップして継続
    }
  }
  return items;
}

function parseRssItems(xml) {
  const itemBlocks = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  return itemBlocks.map((block) => {
    const title = decodeXmlEntities((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1]);
    const description = decodeXmlEntities((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1]);
    const link = decodeXmlEntities((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1]);
    const pubDateRaw = decodeXmlEntities((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1]);
    const isoDate = normalizeDate(pubDateRaw);
    return { title, description, link, isoDate };
  });
}

async function collectFromRss(source, retentionYears) {
  const res = await fetchWithTimeout(source.url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const entries = parseRssItems(xml);
  const items = [];

  for (const entry of entries) {
    if (!entry.title || !entry.isoDate) continue;
    if (!isWithinRetention(entry.isoDate, retentionYears)) continue;
    const text = `${entry.title} ${entry.description}`;
    if (!/(ヒグマ|クマ|熊)/.test(text)) continue;

    const matched = matchMunicipality(text);
    if (!matched) continue;

    items.push({
      id: `${source.id}-${entry.isoDate.slice(0, 10)}-${matched.name}-${entry.title.slice(0, 18)}`.replace(/\s+/g, '_'),
      date: entry.isoDate,
      area: matched.area,
      municipality: matched.name,
      location: `${matched.name}（報道・公式発表）`,
      lat: matched.lat,
      lng: matched.lng,
      type: detectType(text),
      count: 1,
      description: entry.title,
      source: source.sourceLabel,
      url: entry.link,
      isApproximate: true,
      isDemo: false
    });
  }
  return items;
}

async function main() {
  const configRaw = await fs.readFile(CONFIG_PATH, 'utf-8');
  const config = JSON.parse(configRaw);
  const retentionYears = config.retentionYears || 5;

  const allItems = [];
  const sourceStatus = [];

  for (const source of config.ckanSources || []) {
    if (!source.enabled) continue;
    try {
      const items = await collectFromCkan(source, retentionYears);
      allItems.push(...items);
      sourceStatus.push({ id: source.id, name: source.name, type: 'open-data', status: 'ok', count: items.length });
      console.log(`[OK] ${source.name}: ${items.length} 件`);
    } catch (err) {
      sourceStatus.push({ id: source.id, name: source.name, type: 'open-data', status: 'error', count: 0, error: err.message });
      console.warn(`[WARN] ${source.name}: ${err.message}`);
    }
  }

  for (const source of config.rssSources || []) {
    if (!source.enabled) continue;
    try {
      const items = await collectFromRss(source, retentionYears);
      allItems.push(...items);
      sourceStatus.push({ id: source.id, name: source.name, type: 'rss', status: 'ok', count: items.length });
      console.log(`[OK] ${source.name}: ${items.length} 件`);
    } catch (err) {
      sourceStatus.push({ id: source.id, name: source.name, type: 'rss', status: 'error', count: 0, error: err.message });
      console.warn(`[WARN] ${source.name}: ${err.message}`);
    }
  }

  // 重複排除・新しい順にソート
  const deduped = new Map();
  for (const item of allItems) {
    if (!deduped.has(item.id)) deduped.set(item.id, item);
  }
  const sightings = Array.from(deduped.values()).sort((a, b) => new Date(b.date) - new Date(a.date));

  const payload = {
    updatedAt: new Date().toISOString(),
    sourceCount: sightings.length,
    sources: sourceStatus,
    referenceLinks: config.referenceLinks || [],
    sightings
  };

  for (const outPath of OUTPUT_PATHS) {
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, JSON.stringify(payload, null, 2), 'utf-8');
  }
  console.log(`保存完了: ${sightings.length} 件（${sourceStatus.length} ソース）`);
}

main().catch((err) => {
  console.error('収集エラー:', err.message);
  process.exitCode = 1;
});
