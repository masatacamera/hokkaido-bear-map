/**
 * 接近検知 & 女性音声アナウンスモジュール
 *
 * ユーザーが過去のヒグマ出没ポイントへ一定距離内に接近した際、
 * 「ここは出没ポイントの近くです」と日本語の女性音声でアナウンスする。
 */

export const DEFAULT_ALERT_MESSAGE = 'ここは出没ポイントの近くです';

// 日本語女性ボイスの優先候補名（iOS / Android / Windows / macOS / Chrome / Edge）
const FEMALE_VOICE_HINTS = [
  'kyoko',
  'o-ren',
  'nanami',
  'haruka',
  'ayumi',
  'sayaka',
  'mizuki',
  'hina',
  'female',
  'woman',
  'google 日本語',
  'mayumi',
  'yukari',
  'akane'
];

const MALE_VOICE_HINTS = ['otoya', 'ichiro', 'keita', 'takumi', 'hattori', 'male', 'man'];

/**
 * 2点間の距離（メートル）をHaversine式で計算
 */
export function calculateDistanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return '--';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export class VoiceAlertController {
  constructor({
    message = DEFAULT_ALERT_MESSAGE,
    radiusMeters = 500,
    cooldownMs = 90000,
    enabled = true,
    onStateChange = () => {}
  } = {}) {
    this.message = message;
    this.radiusMeters = radiusMeters;
    this.cooldownMs = cooldownMs;
    this.enabled = enabled;
    this.onStateChange = onStateChange;

    this.selectedVoiceUri = '';
    this.voices = [];
    this.lastAlertByPoint = new Map();
    this.lastGlobalAlertAt = 0;
    this.isSpeaking = false;
    this.customAudioUrl = null;
    this.audioEl = null;

    this.initVoices();
  }

  initVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const load = () => {
      const all = window.speechSynthesis.getVoices() || [];
      this.voices = all.filter((v) => /^ja/i.test(v.lang) || /日本語|japan/i.test(v.name));
      if (!this.selectedVoiceUri && this.voices.length > 0) {
        const best = this.pickBestFemaleVoice(this.voices);
        this.selectedVoiceUri = best ? best.voiceURI : this.voices[0].voiceURI;
      }
      this.onStateChange({
        voices: this.getJapaneseVoices(),
        selectedVoiceUri: this.selectedVoiceUri
      });
    };

    load();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', load);
    } else {
      window.speechSynthesis.onvoiceschanged = load;
    }
  }

  getJapaneseVoices() {
    return this.voices.map((v) => ({
      uri: v.voiceURI,
      name: v.name,
      lang: v.lang,
      isLikelyFemale: this.scoreFemaleVoice(v) > 0
    }));
  }

  scoreFemaleVoice(voice) {
    const name = `${voice.name} ${voice.voiceURI}`.toLowerCase();
    let score = 0;
    if (/^ja-jp/i.test(voice.lang)) score += 2;
    FEMALE_VOICE_HINTS.forEach((hint, idx) => {
      if (name.includes(hint)) score += 20 - Math.min(idx, 10);
    });
    MALE_VOICE_HINTS.forEach((hint) => {
      if (name.includes(hint)) score -= 30;
    });
    return score;
  }

  pickBestFemaleVoice(voices) {
    return [...voices].sort((a, b) => this.scoreFemaleVoice(b) - this.scoreFemaleVoice(a))[0] || null;
  }

  setVoice(voiceUri) {
    this.selectedVoiceUri = voiceUri;
  }

  setRadius(radiusMeters) {
    this.radiusMeters = Number(radiusMeters) || 500;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.stopSpeaking();
    }
  }

  setMessage(message) {
    this.message = (message || '').trim() || DEFAULT_ALERT_MESSAGE;
  }

  setCustomAudioFile(file) {
    if (this.customAudioUrl) {
      URL.revokeObjectURL(this.customAudioUrl);
      this.customAudioUrl = null;
    }
    if (file) {
      this.customAudioUrl = URL.createObjectURL(file);
    }
  }

  /**
   * ブラウザの自動再生制限を解除するためのサイレント初期化
   */
  unlock() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
      } catch {
        // ignore
      }
    }
  }

  stopSpeaking() {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.isSpeaking = false;
  }

  /**
   * 女性音声でアナウンスを実行する
   */
  speak(text = this.message, { force = false } = {}) {
    if (!this.enabled && !force) return false;

    // カスタム音声ファイル（録音・外部TTSのMP3など）が指定されている場合は優先再生
    if (this.customAudioUrl) {
      this.stopSpeaking();
      this.audioEl = new Audio(this.customAudioUrl);
      this.isSpeaking = true;
      this.audioEl.onended = () => {
        this.isSpeaking = false;
      };
      this.audioEl.onerror = () => {
        this.isSpeaking = false;
        this.speakWithSpeechSynthesis(text);
      };
      this.audioEl.play().catch(() => {
        this.isSpeaking = false;
        this.speakWithSpeechSynthesis(text);
      });
      return true;
    }

    return this.speakWithSpeechSynthesis(text);
  }

  speakWithSpeechSynthesis(text) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'ja-JP';
      // 落ち着いた女性の聞き取りやすいトーンに調整
      utter.rate = 0.96;
      utter.pitch = 1.1;
      utter.volume = 1.0;

      const selected =
        this.voices.find((v) => v.voiceURI === this.selectedVoiceUri) ||
        this.pickBestFemaleVoice(this.voices);
      if (selected) {
        utter.voice = selected;
      }

      this.isSpeaking = true;
      utter.onend = () => {
        this.isSpeaking = false;
      };
      utter.onerror = () => {
        this.isSpeaking = false;
      };

      window.speechSynthesis.speak(utter);
      return true;
    } catch {
      this.isSpeaking = false;
      return false;
    }
  }

  /**
   * 現在地と全出没ポイントの距離を評価し、接近時は音声＋バイブレーション通知を行う
   */
  evaluateProximity(userLat, userLng, sightings, { forceAlert = false } = {}) {
    if (!Number.isFinite(userLat) || !Number.isFinite(userLng) || !Array.isArray(sightings)) {
      return { nearest: null, nearby: [], triggered: false };
    }

    let nearest = null;
    const nearby = [];

    for (const s of sightings) {
      const dist = calculateDistanceMeters(userLat, userLng, s.lat, s.lng);
      if (!nearest || dist < nearest.distance) {
        nearest = { sighting: s, distance: dist };
      }
      if (dist <= this.radiusMeters) {
        nearby.push({ sighting: s, distance: dist });
      }
    }

    nearby.sort((a, b) => a.distance - b.distance);

    const now = Date.now();
    // 範囲外に出たポイントのクールダウンはリセットし、再接近時に再び鳴るようにする
    const nearbyIds = new Set(nearby.map((item) => item.sighting.id));
    for (const [id, lastTime] of this.lastAlertByPoint.entries()) {
      if (!nearbyIds.has(id) && now - lastTime > 15000) {
        this.lastAlertByPoint.delete(id);
      }
    }

    let triggered = false;
    if (nearby.length > 0 && this.enabled) {
      const closest = nearby[0];
      const lastForPoint = this.lastAlertByPoint.get(closest.sighting.id) || 0;
      const canGlobal = now - this.lastGlobalAlertAt > 12000;
      const canPoint = now - lastForPoint > this.cooldownMs;

      if (forceAlert || (canGlobal && canPoint)) {
        this.lastGlobalAlertAt = now;
        this.lastAlertByPoint.set(closest.sighting.id, now);
        triggered = this.speak(this.message);
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([220, 120, 220]);
        }
      }
    }

    return { nearest, nearby, triggered };
  }
}
