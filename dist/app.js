import { AREA_LIST, INITIAL_SIGHTINGS, TYPE_META } from './data/bear-sightings.js';
import {
  DEFAULT_ALERT_MESSAGE,
  VoiceAlertController,
  calculateDistanceMeters,
  formatDistance
} from './voice-alert.js';

const STORAGE_KEY_REPORTS = 'hokkaido_bear_user_reports_v1';
const STORAGE_KEY_SETTINGS = 'hokkaido_bear_settings_v1';

const state = {
  allSightings: [],
  filteredSightings: [],
  period: '5y',
  area: 'すべて',
  types: new Set(['sighting', 'trace', 'damage']),
  minYear: 2021, // 2021は「過去5年すべて」を表す
  viewMode: 'pins', // 'pins' | 'heat'
  userPos: null,
  watchId: null,
  simulateTapMove: false,
  selectedSighting: null,
  isNearbyAlertActive: false
};

// DOM参照
const els = {
  appShell: document.getElementById('app'),
  liveBadge: document.getElementById('liveBadge'),
  refreshDataBtn: document.getElementById('refreshDataBtn'),
  proximityBanner: document.getElementById('proximityBanner'),
  bannerDetail: document.getElementById('bannerDetail'),
  bannerSpeakBtn: document.getElementById('bannerSpeakBtn'),
  distanceLabel: document.getElementById('distanceLabel'),
  countLabel: document.getElementById('countLabel'),
  locateBtn: document.getElementById('locateBtn'),
  demoApproachBtn: document.getElementById('demoApproachBtn'),
  heatmapToggleBtn: document.getElementById('heatmapToggleBtn'),
  addReportBtn: document.getElementById('addReportBtn'),
  sheetHandle: document.getElementById('sheetHandle'),
  areaSelect: document.getElementById('areaSelect'),
  yearRange: document.getElementById('yearRange'),
  yearRangeLabel: document.getElementById('yearRangeLabel'),
  modePinsBtn: document.getElementById('modePinsBtn'),
  modeHeatBtn: document.getElementById('modeHeatBtn'),
  statTotal: document.getElementById('statTotal'),
  statSighting: document.getElementById('statSighting'),
  statTrace: document.getElementById('statTrace'),
  statDamage: document.getElementById('statDamage'),
  quickRadiusText: document.getElementById('quickRadiusText'),
  lastUpdatedLabel: document.getElementById('lastUpdatedLabel'),
  sourceStatusList: document.getElementById('sourceStatusList'),
  sightingsList: document.getElementById('sightingsList'),
  voiceEnabledToggle: document.getElementById('voiceEnabledToggle'),
  radiusSelect: document.getElementById('radiusSelect'),
  voiceMessageInput: document.getElementById('voiceMessageInput'),
  voiceSelect: document.getElementById('voiceSelect'),
  customAudioInput: document.getElementById('customAudioInput'),
  testVoiceBtn: document.getElementById('testVoiceBtn'),
  testVoiceQuickBtn: document.getElementById('testVoiceQuickBtn'),
  simulateTapToggleBtn: document.getElementById('simulateTapToggleBtn'),
  detailModal: document.getElementById('detailModal'),
  detailBadge: document.getElementById('detailBadge'),
  detailTitle: document.getElementById('detailTitle'),
  detailMeta: document.getElementById('detailMeta'),
  detailDesc: document.getElementById('detailDesc'),
  detailSource: document.getElementById('detailSource'),
  closeDetailBtn: document.getElementById('closeDetailBtn'),
  moveHereTestBtn: document.getElementById('moveHereTestBtn'),
  reportModal: document.getElementById('reportModal'),
  closeReportBtn: document.getElementById('closeReportBtn'),
  reportForm: document.getElementById('reportForm'),
  reportType: document.getElementById('reportType'),
  reportArea: document.getElementById('reportArea'),
  reportMunicipality: document.getElementById('reportMunicipality'),
  reportLocation: document.getElementById('reportLocation'),
  reportDesc: document.getElementById('reportDesc'),
  reportCoordsHint: document.getElementById('reportCoordsHint'),
  toast: document.getElementById('toast')
};

// Leaflet マップ & レイヤー
const map = L.map('map', {
  zoomControl: false,
  attributionControl: true
}).setView([43.18, 141.95], 7);

L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 18,
  attribution: '&copy; OpenStreetMap contributors'
}).addTo(map);

const clusterLayer = L.markerClusterGroup({
  showCoverageOnHover: false,
  maxClusterRadius: 46,
  spiderfyOnMaxZoom: true
});
map.addLayer(clusterLayer);

let heatLayer = null;
let userMarker = null;
let userRadiusCircle = null;

// 音声アナウンスコントローラ
const savedSettings = loadSettings();
let voiceAlert = null;
voiceAlert = new VoiceAlertController({
  message: savedSettings.message || DEFAULT_ALERT_MESSAGE,
  radiusMeters: savedSettings.radiusMeters || 500,
  enabled: savedSettings.voiceEnabled !== false,
  onStateChange: ({ voices, selectedVoiceUri }) => populateVoiceSelect(voices, selectedVoiceUri)
});

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY_SETTINGS) || '{}');
  } catch {
    return {};
  }
}

function saveSettings() {
  localStorage.setItem(
    STORAGE_KEY_SETTINGS,
    JSON.stringify({
      voiceEnabled: voiceAlert.enabled,
      radiusMeters: voiceAlert.radiusMeters,
      message: voiceAlert.message
    })
  );
}

function loadUserReports() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY_REPORTS) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveUserReport(report) {
  const existing = loadUserReports();
  existing.unshift(report);
  localStorage.setItem(STORAGE_KEY_REPORTS, JSON.stringify(existing));
}

async function loadCollectedOpenData() {
  try {
    const res = await fetch('./data/collected-bears.json', { cache: 'no-store' });
    if (!res.ok) return { sightings: [], sources: [], updatedAt: null };
    const json = await res.json();
    return {
      sightings: Array.isArray(json.sightings) ? json.sightings : [],
      sources: Array.isArray(json.sources) ? json.sources : [],
      updatedAt: json.updatedAt || null
    };
  } catch {
    return { sightings: [], sources: [], updatedAt: null };
  }
}

function renderSourceStatus(sources, updatedAt) {
  if (els.lastUpdatedLabel) {
    els.lastUpdatedLabel.textContent = updatedAt
      ? `最終更新: ${formatDateJa(updatedAt)}`
      : '未収集（定期実行待機中）';
  }
  if (!els.sourceStatusList) return;
  els.sourceStatusList.innerHTML = '';
  const list = sources.length > 0 ? sources : [];
  for (const s of list) {
    const li = document.createElement('li');
    li.className = 'source-status-item';
    const cls = s.status === 'ok' ? 'ok' : s.status === 'error' ? 'error' : 'pending';
    const label = s.status === 'ok' ? `${s.count}件` : s.status === 'error' ? 'スキップ' : '待機中';
    li.innerHTML = `<span>${s.name}</span><span class="source-pill ${cls}">${label}</span>`;
    els.sourceStatusList.appendChild(li);
  }
}

async function reloadAllData({ notify = false } = {}) {
  const { sightings: collected, sources, updatedAt } = await loadCollectedOpenData();
  const userReports = loadUserReports();
  const merged = new Map();

  for (const item of [...userReports, ...collected, ...INITIAL_SIGHTINGS]) {
    if (!merged.has(item.id)) merged.set(item.id, item);
  }

  state.allSightings = Array.from(merged.values()).sort(
    (a, b) => new Date(b.date) - new Date(a.date)
  );

  renderSourceStatus(sources, updatedAt);
  els.liveBadge.textContent = collected.length > 0 ? '● 実データ連携中' : '● 監視中';
  applyFilters();
  if (notify) {
    showToast(
      collected.length > 0
        ? `実データ ${collected.length}件を含め最新化しました`
        : `出没データ ${state.allSightings.length}件を再読込しました`
    );
  }
}

function formatDateJa(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}/${m}/${day} ${hh}:${mm}`;
}

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 2600);
}

function populateSelects() {
  els.areaSelect.innerHTML = '';
  els.reportArea.innerHTML = '';
  AREA_LIST.forEach((area) => {
    const opt = document.createElement('option');
    opt.value = area;
    opt.textContent = area;
    els.areaSelect.appendChild(opt);

    if (area !== 'すべて') {
      const opt2 = document.createElement('option');
      opt2.value = area;
      opt2.textContent = area;
      els.reportArea.appendChild(opt2);
    }
  });
}

function populateVoiceSelect(voices, selectedVoiceUri = '') {
  const current = els.voiceSelect.value || selectedVoiceUri || (voiceAlert ? voiceAlert.selectedVoiceUri : '');
  els.voiceSelect.innerHTML = '<option value="">自動選択（女性ボイス優先）</option>';
  voices.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.uri;
    opt.textContent = `${v.name}${v.isLikelyFemale ? '（女性候補）' : ''} [${v.lang}]`;
    if (v.uri === current) opt.selected = true;
    els.voiceSelect.appendChild(opt);
  });
}

function applyFilters() {
  const now = Date.now();
  const periodLimitMap = {
    '24h': 24 * 3600 * 1000,
    '7d': 7 * 24 * 3600 * 1000,
    '30d': 30 * 24 * 3600 * 1000,
    '1y': 365 * 24 * 3600 * 1000,
    '5y': 5 * 365 * 24 * 3600 * 1000
  };
  const maxAge = periodLimitMap[state.period] ?? periodLimitMap['5y'];

  state.filteredSightings = state.allSightings.filter((s) => {
    const t = new Date(s.date).getTime();
    if (Number.isNaN(t)) return false;
    if (now - t > maxAge) return false;
    if (state.area !== 'すべて' && s.area !== state.area) return false;
    if (!state.types.has(s.type)) return false;
    if (state.minYear > 2021 && new Date(s.date).getFullYear() !== state.minYear) return false;
    return true;
  });

  renderMap();
  renderStats();
  renderList();
  updateProximityStatus({ forceAlert: false });
}

function renderMap() {
  clusterLayer.clearLayers();
  if (heatLayer) {
    map.removeLayer(heatLayer);
    heatLayer = null;
  }

  if (state.viewMode === 'heat' && typeof L.heatLayer === 'function') {
    const points = state.filteredSightings.map((s) => {
      const intensity = s.type === 'damage' ? 1.0 : s.type === 'sighting' ? 0.85 : 0.55;
      return [s.lat, s.lng, intensity];
    });
    heatLayer = L.heatLayer(points, {
      radius: 26,
      blur: 18,
      maxZoom: 13
    }).addTo(map);
    return;
  }

  const markers = state.filteredSightings.map((s) => {
    const meta = TYPE_META[s.type] || TYPE_META.sighting;
    const icon = L.divIcon({
      className: '',
      html: `<div class="bear-marker" style="background:${meta.color}">${meta.emoji}</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });
    const marker = L.marker([s.lat, s.lng], { icon });
    marker.on('click', () => openDetail(s));
    return marker;
  });

  clusterLayer.addLayers(markers);
}

function renderStats() {
  let sighting = 0;
  let trace = 0;
  let damage = 0;

  for (const s of state.filteredSightings) {
    if (s.type === 'sighting') sighting += 1;
    else if (s.type === 'trace') trace += 1;
    else if (s.type === 'damage') damage += 1;
  }

  els.statTotal.textContent = String(state.filteredSightings.length);
  els.statSighting.textContent = String(sighting);
  els.statTrace.textContent = String(trace);
  els.statDamage.textContent = String(damage);
  els.countLabel.textContent = `${state.filteredSightings.length} 件`;
}

function renderList() {
  const items = state.filteredSightings.slice(0, 25);
  if (items.length === 0) {
    els.sightingsList.innerHTML =
      '<p class="data-note">条件に一致する出没情報はありません。</p>';
    return;
  }

  els.sightingsList.innerHTML = '';
  for (const s of items) {
    const meta = TYPE_META[s.type] || TYPE_META.sighting;
    const distText = state.userPos
      ? `・現在地から ${formatDistance(
          calculateDistanceMeters(state.userPos.lat, state.userPos.lng, s.lat, s.lng)
        )}`
      : '';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sighting-item';
    btn.innerHTML = `
      <div class="sighting-item-top">
        <span class="sighting-tag" style="background:${meta.bg};color:${meta.color}">${meta.emoji} ${meta.label}</span>
        <span class="sighting-date">${formatDateJa(s.date)}</span>
      </div>
      <div class="sighting-loc">${s.municipality} ${s.location}</div>
      <div class="sighting-sub">${s.area}${distText}</div>
    `;
    btn.addEventListener('click', () => {
      map.flyTo([s.lat, s.lng], 14, { duration: 0.7 });
      openDetail(s);
    });
    els.sightingsList.appendChild(btn);
  }
}

function updateUserLocation(lat, lng, { pan = false, forceAlert = false } = {}) {
  state.userPos = { lat, lng };

  if (!userMarker) {
    const icon = L.divIcon({
      className: '',
      html: '<div class="user-marker"></div>',
      iconSize: [18, 18],
      iconAnchor: [9, 9]
    });
    userMarker = L.marker([lat, lng], { icon, zIndexOffset: 1000 }).addTo(map);
  } else {
    userMarker.setLatLng([lat, lng]);
  }

  if (!userRadiusCircle) {
    userRadiusCircle = L.circle([lat, lng], {
      radius: voiceAlert.radiusMeters,
      color: '#38bdf8',
      fillColor: '#38bdf8',
      fillOpacity: 0.12,
      weight: 1.5,
      dashArray: '5,5'
    }).addTo(map);
  } else {
    userRadiusCircle.setLatLng([lat, lng]);
    userRadiusCircle.setRadius(voiceAlert.radiusMeters);
  }

  if (pan) {
    map.flyTo([lat, lng], Math.max(map.getZoom(), 14), { duration: 0.7 });
  }

  updateProximityStatus({ forceAlert });
  renderList();
}

function updateProximityStatus({ forceAlert = false } = {}) {
  if (!state.userPos) {
    els.distanceLabel.textContent = '最寄り出没点: 位置情報未取得';
    els.proximityBanner.classList.add('hidden');
    return;
  }

  // 接近警告は「過去5年すべての表示対象ポイント」で判定
  const { nearest, nearby, triggered } = voiceAlert.evaluateProximity(
    state.userPos.lat,
    state.userPos.lng,
    state.filteredSightings,
    { forceAlert }
  );

  if (!nearest) {
    els.distanceLabel.textContent = '最寄り出没点: 該当なし';
    els.proximityBanner.classList.add('hidden');
    return;
  }

  els.distanceLabel.textContent = `最寄り: ${nearest.sighting.municipality} (${formatDistance(
    nearest.distance
  )})`;

  if (nearby.length > 0) {
    const closest = nearby[0];
    state.isNearbyAlertActive = true;
    els.proximityBanner.classList.remove('hidden');
    els.bannerDetail.textContent = `${closest.sighting.municipality} ${closest.sighting.location}（約 ${formatDistance(
      closest.distance
    )}）`;
    if (triggered) {
      showToast('🔊 接近アナウンスを再生しました');
    }
  } else {
    state.isNearbyAlertActive = false;
    els.proximityBanner.classList.add('hidden');
  }
}

function startGeolocation() {
  voiceAlert.unlock();
  if (!('geolocation' in navigator)) {
    showToast('この端末はGPS位置情報に対応していません');
    return;
  }

  if (state.watchId !== null) {
    navigator.geolocation.clearWatch(state.watchId);
    state.watchId = null;
  }

  showToast('GPSで現在地を取得しています...');
  state.watchId = navigator.geolocation.watchPosition(
    (pos) => {
      updateUserLocation(pos.coords.latitude, pos.coords.longitude, { pan: true });
    },
    () => {
      showToast('位置情報の取得が許可されていません。「接近デモ」で試せます');
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
  );
}

function runDemoApproach(targetSighting = null) {
  voiceAlert.unlock();
  const target =
    targetSighting ||
    state.filteredSightings.find((s) => s.municipality.includes('札幌')) ||
    state.filteredSightings[0];

  if (!target) {
    showToast('デモ対象の出没ポイントがありません');
    return;
  }

  // 出没ポイントの約180m手前へ仮想移動し、音声アナウンスを確実に鳴らす
  const demoLat = target.lat - 0.0014;
  const demoLng = target.lng + 0.0008;
  updateUserLocation(demoLat, demoLng, { pan: true, forceAlert: true });
  showToast(`接近デモ: ${target.municipality} 付近に移動しました`);
}

function openDetail(s) {
  state.selectedSighting = s;
  const meta = TYPE_META[s.type] || TYPE_META.sighting;
  els.detailBadge.textContent = `${meta.emoji} ${meta.label}`;
  els.detailBadge.style.background = meta.bg;
  els.detailBadge.style.color = meta.color;
  els.detailTitle.textContent = `${s.municipality} ${s.location}`;
  els.detailMeta.textContent = `${formatDateJa(s.date)} / ${s.area} / 推定頭数: ${s.count || 1}頭`;
  els.detailDesc.textContent = s.description || '詳細情報はありません。';
  els.detailSource.textContent = `出典: ${s.source || '不明'}`;
  els.detailModal.classList.remove('hidden');
}

function openReportModal() {
  const center = state.userPos || map.getCenter();
  els.reportCoordsHint.textContent = `登録座標: ${center.lat.toFixed(5)}, ${center.lng.toFixed(5)}（${
    state.userPos ? '現在地' : 'マップ中心'
  }）`;
  els.reportModal.classList.remove('hidden');
}

function bindEvents() {
  // 期間チップ
  document.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      state.period = chip.dataset.period;
      if (state.period !== '5y') {
        state.minYear = 2021;
        els.yearRange.value = '2021';
        els.yearRangeLabel.textContent = '期間チップ優先';
      } else {
        els.yearRangeLabel.textContent = '2022年〜2026年（すべて）';
      }
      applyFilters();
    });
  });

  // シート開閉
  els.sheetHandle.addEventListener('click', () => {
    els.appShell.classList.toggle('sheet-collapsed');
  });

  // タブ切替
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-pane').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
      els.appShell.classList.remove('sheet-collapsed');
    });
  });

  // エリア
  els.areaSelect.addEventListener('change', (e) => {
    state.area = e.target.value;
    applyFilters();
  });

  // 種別
  document.querySelectorAll('.type-toggles input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener('change', () => {
      if (cb.checked) state.types.add(cb.value);
      else state.types.delete(cb.value);
      applyFilters();
    });
  });

  // 年別スライダー
  els.yearRange.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    state.minYear = val;
    els.yearRangeLabel.textContent =
      val <= 2021 ? '2022年〜2026年（すべて）' : `${val}年のみ`;
    if (val > 2021) {
      state.period = '5y';
      document.querySelectorAll('.chip').forEach((c) => {
        c.classList.toggle('active', c.dataset.period === '5y');
      });
    }
    applyFilters();
  });

  // マップ表示モード
  const setViewMode = (mode) => {
    state.viewMode = mode;
    els.modePinsBtn.classList.toggle('active', mode === 'pins');
    els.modeHeatBtn.classList.toggle('active', mode === 'heat');
    els.heatmapToggleBtn.classList.toggle('active', mode === 'heat');
    renderMap();
  };
  els.modePinsBtn.addEventListener('click', () => setViewMode('pins'));
  els.modeHeatBtn.addEventListener('click', () => setViewMode('heat'));
  els.heatmapToggleBtn.addEventListener('click', () =>
    setViewMode(state.viewMode === 'heat' ? 'pins' : 'heat')
  );

  // 右下FAB
  els.locateBtn.addEventListener('click', startGeolocation);
  els.demoApproachBtn.addEventListener('click', () => runDemoApproach());
  els.addReportBtn.addEventListener('click', openReportModal);
  els.refreshDataBtn.addEventListener('click', () => reloadAllData({ notify: true }));

  // 音声設定
  els.voiceEnabledToggle.checked = voiceAlert.enabled;
  els.radiusSelect.value = String(voiceAlert.radiusMeters);
  els.voiceMessageInput.value = voiceAlert.message;
  els.quickRadiusText.textContent =
    voiceAlert.radiusMeters >= 1000
      ? `${voiceAlert.radiusMeters / 1000}km`
      : `${voiceAlert.radiusMeters}m`;

  els.voiceEnabledToggle.addEventListener('change', (e) => {
    voiceAlert.setEnabled(e.target.checked);
    saveSettings();
    showToast(e.target.checked ? '接近アナウンスをONにしました' : '接近アナウンスをOFFにしました');
  });

  els.radiusSelect.addEventListener('change', (e) => {
    const r = Number(e.target.value);
    voiceAlert.setRadius(r);
    els.quickRadiusText.textContent = r >= 1000 ? `${r / 1000}km` : `${r}m`;
    if (userRadiusCircle) userRadiusCircle.setRadius(r);
    saveSettings();
    updateProximityStatus({ forceAlert: false });
  });

  els.voiceMessageInput.addEventListener('change', (e) => {
    voiceAlert.setMessage(e.target.value);
    saveSettings();
  });

  els.voiceSelect.addEventListener('change', (e) => {
    voiceAlert.setVoice(e.target.value);
  });

  els.customAudioInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0] || null;
    voiceAlert.setCustomAudioFile(file);
    if (file) showToast(`音声ファイルを設定しました: ${file.name}`);
  });

  const testSpeak = () => {
    voiceAlert.unlock();
    const ok = voiceAlert.speak(voiceAlert.message, { force: true });
    showToast(
      ok
        ? `再生中: 「${voiceAlert.message}」`
        : 'このブラウザは音声読み上げに対応していません'
    );
  };
  els.testVoiceBtn.addEventListener('click', testSpeak);
  els.testVoiceQuickBtn.addEventListener('click', testSpeak);
  els.bannerSpeakBtn.addEventListener('click', testSpeak);

  // マップタップ移動シミュレーション
  els.simulateTapToggleBtn.addEventListener('click', () => {
    state.simulateTapMove = !state.simulateTapMove;
    els.simulateTapToggleBtn.textContent = `マップタップで移動: ${
      state.simulateTapMove ? 'ON' : 'OFF'
    }`;
    showToast(
      state.simulateTapMove
        ? 'マップをタップした位置へ仮想移動できます'
        : 'マップタップ移動をOFFにしました'
    );
  });

  map.on('click', (e) => {
    if (!state.simulateTapMove) return;
    voiceAlert.unlock();
    updateUserLocation(e.latlng.lat, e.latlng.lng, { pan: false });
  });

  // 詳細モーダル
  els.closeDetailBtn.addEventListener('click', () => els.detailModal.classList.add('hidden'));
  els.detailModal.addEventListener('click', (e) => {
    if (e.target === els.detailModal) els.detailModal.classList.add('hidden');
  });
  els.moveHereTestBtn.addEventListener('click', () => {
    els.detailModal.classList.add('hidden');
    if (state.selectedSighting) runDemoApproach(state.selectedSighting);
  });

  // 投稿モーダル
  els.closeReportBtn.addEventListener('click', () => els.reportModal.classList.add('hidden'));
  els.reportModal.addEventListener('click', (e) => {
    if (e.target === els.reportModal) els.reportModal.classList.add('hidden');
  });
  els.reportForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const center = state.userPos || map.getCenter();
    const report = {
      id: `user-${Date.now()}`,
      date: new Date().toISOString(),
      area: els.reportArea.value,
      municipality: els.reportMunicipality.value.trim(),
      location: els.reportLocation.value.trim(),
      lat: Number(center.lat.toFixed(5)),
      lng: Number(center.lng.toFixed(5)),
      type: els.reportType.value,
      count: 1,
      description: els.reportDesc.value.trim() || 'ユーザーからの目撃報告',
      source: 'ユーザー投稿（ローカル保存）'
    };
    saveUserReport(report);
    els.reportForm.reset();
    els.reportModal.classList.add('hidden');
    reloadAllData({ notify: false });
    map.flyTo([report.lat, report.lng], 14, { duration: 0.7 });
    showToast('目撃情報を登録しました');
  });
}

// 初期化
// スマホ幅では初期状態で下部シートを折りたたみ、地図とボタン類を広く表示する
if (window.innerWidth < 768) {
  els.appShell.classList.add('sheet-collapsed');
}
populateSelects();
bindEvents();
reloadAllData();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
