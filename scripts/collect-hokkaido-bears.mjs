/**
 * 北海道ヒグマ出没情報 リアルタイム収集スクリプト（CKANオープンデータ対応）
 *
 * 実行例:
 *   node scripts/collect-hokkaido-bears.mjs
 *
 * 主な取得対象:
 *   - 札幌市オープンデータ（DATA-SMART CITY SAPPORO / CKAN API）
 *   - 必要に応じて他自治体（室蘭市・上砂川町・ひぐまっぷ公開自治体等）を追加可能
 *
 * 出力:
 *   data/collected-bears.json
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.resolve(__dirname, '../data/collected-bears.json');

// 札幌市オープンデータポータル（CKAN互換API）検索エンドポイント
const SAPPORO_CKAN_SEARCH =
  'https://ckan.pf-sapporo.jp/api/3/action/package_search?q=%E3%83%92%E3%82%B0%E3%83%9E&rows=20';

// 簡易CSVパーサ（ダブルクォート対応）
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
  if (/被害|食害|人身|襲|農作物/.test(text)) return 'damage';
  if (/痕跡|フン|糞|足跡|爪痕|食痕|毛/.test(text)) return 'trace';
  return 'sighting';
}

function normalizeDate(rawDate) {
  if (!rawDate) return null;
  const normalized = rawDate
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

function isWithinLastFiveYears(isoDate) {
  const target = new Date(isoDate).getTime();
  const fiveYearsAgo = Date.now() - 5 * 365 * 24 * 60 * 60 * 1000;
  return target >= fiveYearsAgo;
}

async function fetchSapporoOpenData() {
  const res = await fetch(SAPPORO_CKAN_SEARCH, {
    headers: { 'User-Agent': 'HokkaidoBearNavCollector/1.0' }
  });
  if (!res.ok) {
    throw new Error(`CKAN search failed: HTTP ${res.status}`);
  }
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

  const collected = [];
  for (const resource of csvResources) {
    try {
      const csvRes = await fetch(resource.url, {
        headers: { 'User-Agent': 'HokkaidoBearNavCollector/1.0' }
      });
      if (!csvRes.ok) continue;
      const buf = Buffer.from(await csvRes.arrayBuffer());
      // UTF-8優先でデコード（文字化け時は必要に応じてShift_JISデコーダを導入）
      const text = new TextDecoder('utf-8').decode(buf);
      const rows = parseCsv(text);

      for (const row of rows) {
        const lat = Number.parseFloat(pickField(row, ['緯度', 'lat', 'latitude']));
        const lng = Number.parseFloat(pickField(row, ['経度', 'lng', 'lon', 'longitude']));
        const dateRaw = pickField(row, ['出没日', '発見日', '日付', 'date', '日時']);
        const isoDate = normalizeDate(dateRaw);

        if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isoDate) continue;
        if (lat < 41.0 || lat > 45.6 || lng < 139.0 || lng > 146.0) continue;
        if (!isWithinLastFiveYears(isoDate)) continue;

        const location = pickField(row, ['場所', '住所', '地区', '町名', '地名']) || '札幌市内';
        const detail = pickField(row, ['内容', '状況', '備考', '出没内容', '区分']) || 'ヒグマ出没情報';
        const kindText = `${pickField(row, ['区分', '種別', '状況'])} ${detail}`;

        collected.push({
          id: `sapporo-${isoDate.slice(0, 10)}-${lat.toFixed(4)}-${lng.toFixed(4)}`,
          date: isoDate,
          area: '石狩・札幌',
          municipality: '札幌市',
          location,
          lat,
          lng,
          type: detectType(kindText),
          count: 1,
          description: detail,
          source: '札幌市オープンデータ (CKAN)'
        });
      }
    } catch (err) {
      console.warn(`Skipped resource ${resource.name}: ${err.message}`);
    }
  }

  // 重複排除
  const deduped = new Map();
  for (const item of collected) {
    if (!deduped.has(item.id)) deduped.set(item.id, item);
  }
  return Array.from(deduped.values()).sort((a, b) => new Date(b.date) - new Date(a.date));
}

async function main() {
  console.log('北海道ヒグマ出没情報の収集を開始します...');
  const data = await fetchSapporoOpenData();
  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(
    OUTPUT_PATH,
    JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        sourceCount: data.length,
        sightings: data
      },
      null,
      2
    ),
    'utf-8'
  );
  console.log(`保存完了: ${OUTPUT_PATH} (${data.length} 件)`);
}

main().catch((err) => {
  console.error('収集エラー:', err.message);
  process.exitCode = 1;
});
