// Only the selected recording is requested. A queue and a restored session
// contain catalog entries, never object URLs or access credentials.
import { SoundStage, scenes } from './soundstage.js';

const HISTORY = 'quxu.mobile.transport.v1';
const LISTENED = 'quxu.mobile.listened.v1.';
const MODES = ['order', 'random', 'one', 'list'];
const limit = (v, max) => Math.max(0, Math.min(Number(v) || 0, max));
const speedOf = (v) => Math.max(0.5, Math.min(2, Number(v) || 1));
const durationOf = (clip) => Math.max(0, Number(clip?.audio?.duration) || Number(clip?.duration) || 0);
const unique = (clips) => [...new Map(clips.filter((c) => c?.id).map((c) => [c.id, c])).values()];
const clock = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

const EQ_STORAGE = 'quxu.mobile.eq.v1';
const EQ_BANDS = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_Q = 1.4;
const EQ_PRESETS = [
  ['flat', '原声',       [ 0,  0,  0,  0,  0,  0,  0,  0,  0,  0]],
  ['bass', '低音增强',    [ 5,  6,  4,  1, -1,  0,  0,  0,  0,  0]],
  ['treble', '高音增强',  [ 0,  0, -1, -1,  0,  0,  1,  3,  5,  4]],
  ['vocal', '人声突出',   [-4, -3, -2, -1,  1,  3,  4,  2, -1,  0]],
  ['clear', '清晰通透',   [-2,  0,  0, -3, -2,  0,  2,  2,  3,  3]],
  ['soft', '柔和耐听',    [ 0,  0,  1,  1,  1,  0, -1, -3, -4, -2]],
  ['warm', '温暖醇厚',    [ 0,  1,  3,  3,  1,  0,  0, -1, -2, -3]],
  ['night', '夜间轻听',   [-6, -4, -2,  0,  1,  2,  1, -1, -3, -5]],
  ['pop', '流行',        [ 1,  3,  1, -1, -2,  1,  3,  1,  2,  1]],
  ['rock', '摇滚',       [ 3,  4,  2, -1, -3, -1,  2,  4,  3,  1]],
  ['folk', '民谣',       [-2,  0,  1,  2,  0,  1,  2,  1,  0, -1]],
  ['jazz', '爵士',       [ 1,  2,  3,  0, -1,  0,  1, -1,  2,  2]],
  ['classical', '古典',  [ 2,  1,  0,  0, -1, -1,  0,  1,  1,  3]],
  ['electronic', '电子', [ 5,  3,  1, -2, -3, -1,  0,  2,  4,  4]],
  ['hiphop', '嘻哈',     [ 5,  4,  3,  0, -2,  0,  2,  1,  1, -1]],
  ['rnb', '节奏蓝调',     [ 3,  4,  1, -1,  1,  2,  1, -2,  1,  2]],
  ['dance', '舞曲',      [ 2,  5,  4, -2, -3, -2,  1,  3,  3,  0]],
  ['acoustic', '原声吉他', [-4, -2,  0,  2, -2,  0,  3,  3,  1,  0]],
  ['piano', '钢琴',      [-2,  0,  2,  0, -1,  1,  2,  1,  2,  0]],
  ['strings', '弦乐',    [-3, -1,  0,  1,  2,  0,  1,  2,  3,  1]],
  ['drums', '鼓点',      [ 1,  4,  3, -3, -2,  0,  2,  4,  0,  2]],
  ['female', '女声',     [-4, -2, -1,  0,  1,  1,  3,  3, -2,  2]],
  ['male', '男声',       [-3, -1,  2,  2, -1,  2,  3,  1, -1, -2]],
  ['country', '乡村',    [-1,  1,  2,  0, -1,  2,  1,  3,  1, -1]],
  ['metal', '重金属',    [ 2,  5,  1, -3, -4,  1,  4,  2,  0,  2]],
  ['punk', '朋克',       [ 0,  3,  2, -2, -1,  3,  3,  2, -1,  0]],
  ['soundtrack', '电影原声', [ 5,  2,  0, -1, -2,  0,  1,  2,  0,  3]],
  ['ambient', '氛围',    [ 3,  1,  0,  1,  0, -2, -2, -1,  2,  4]],
  ['latin', '拉丁',      [ 0,  2,  3, -1, -2,  1,  2,  3,  3,  1]],
  ['reggae', '雷鬼',     [ 2,  4,  4,  1, -2, -1,  2,  0,  1, -2]],
  ['world', '世界音乐',   [ 0,  2,  0, -1,  2,  1, -1,  2,  2,  1]],
  ['gospel', '合唱',     [-2, -1,  0,  0,  2,  3,  2,  0,  1,  3]],
  ['blues', '布鲁斯',    [ 1,  1,  3,  1,  0,  2,  1,  0, -2, -1]],
  ['lofi', '复古磁带',    [-1,  2,  2,  1,  2,  0, -1, -2, -4, -6]],
  ['chinese', '国风',    [-1,  0,  1, -1,  0,  2,  2,  0,  3,  2]]
].map(([id, label, gains]) => ({ id, label, gains }));
const EQ_BY_ID = new Map(EQ_PRESETS.map((p) => [p.id, p]));

function profileFor(clip) {
  const style = [clip.title, ...(clip.subgenres || [])].join(' ');
  for (const [pattern, profile] of [
    [/钢琴|\bpiano\b/i, 'piano'], [/原声吉他|木吉他|acoustic guitar/i, 'acoustic'],
    [/弦乐|提琴|\bstrings\b/i, 'strings'], [/女声/, 'female'], [/男声/, 'male'],
    [/合唱|福音|\bchoir\b/i, 'gospel'], [/重金属|\bmetal\b/i, 'metal'],
    [/朋克|\bpunk\b/i, 'punk'], [/嘻哈|说唱|hip[- ]?hop|\brap\b/i, 'hiphop'],
    [/雷鬼|\breggae\b/i, 'reggae'], [/布鲁斯|蓝调摇滚|\bblues\b/i, 'blues'],
    [/古筝|琵琶|国风|中国风/, 'chinese'], [/lo[- ]?fi|低保真/i, 'lofi'],
    [/舞曲|\bedm\b/i, 'dance']
  ]) if (pattern.test(style)) return profile;
  if (EQ_BY_ID.has(clip.genre)) return clip.genre;
  const mood = (clip.moods || []).join(' ');
  if (/温暖|怀旧/.test(mood)) return 'warm';
  if (/舒缓|治愈|安静/.test(mood)) return 'soft';
  if (/明亮|清新/.test(mood)) return 'clear';
  return 'flat';
}

// Estimate the peak of the actual cascade, including overlap between nearby
// bands. Each row evaluates the squared peaking-filter response at one pitch.
function responseGrid(frequencies, sampleRate) {
  const centers = frequencies.map((hz) => Math.tan(Math.PI * hz / sampleRate));
  const grid = [];
  for (const [index, center] of centers.entries()) {
    const next = centers[index + 1] || center;
    for (let step = 0; step < 8; step++) {
      const pitch = center * (next / center) ** (step / 8);
      grid.push(centers.map((f) => (EQ_Q * (pitch / f - f / pitch)) ** 2));
      if (next === center) break;
    }
  }
  return grid;
}

function preampLevel(grid, gains) {
  const amplitudes = gains.map((db) => 10 ** (db / 20));
  let peak = 1;
  for (const row of grid) {
    let power = 1;
    for (let i = 0; i < row.length; i++) {
      const gain = amplitudes[i];
      power *= (row[i] + gain) / (row[i] + 1 / gain);
    }
    peak = Math.max(peak, power);
  }
  return 1 / Math.sqrt(peak);
}

class Equalizer {
  constructor(audio) {
    this.audio = audio;
    this.bands = EQ_BANDS;
    this.presets = EQ_PRESETS;
    this.scenes = scenes;
    this.scene = 'off';
    this.amount = 50;
    this.onChange = () => {};
    this.context = this.source = this.filters = this.preamp = null;
    this.Context = window.AudioContext || window.webkitAudioContext;
    this.available = !!this.Context;
    this.error = this.available ? '' : '当前浏览器不支持均衡器。';
    this.enabled = this.available;
    this.preset = 'flat';
    this.custom = [...this.presets[0].gains];
    this.setClip(null);
    try {
      const data = JSON.parse(localStorage.getItem(EQ_STORAGE));
      if (Array.isArray(data?.custom) && data.custom.length === this.bands.length &&
          data.custom.every((n) => Number.isInteger(n) && Math.abs(n) <= 12)) {
        this.custom = data.custom;
      }
      if (['auto', 'custom'].includes(data?.preset) || EQ_BY_ID.has(data?.preset)) this.preset = data.preset;
      if (scenes.some((s) => s.id === data?.scene)) this.scene = data.scene;
      if (Number.isInteger(data?.amount) && data.amount >= 0 && data.amount <= 100) this.amount = data.amount;
      if (data?.enabled === false) this.enabled = false;
    } catch {} // Playback also works without persistent device settings.
  }

  get gains() {
    if (this.preset === 'auto') return this.autoGains;
    if (this.preset === 'custom') return this.custom;
    return EQ_BY_ID.get(this.preset).gains;
  }

  setClip(clip) {
    this.stopMeasuring();
    this.autoPreset = clip ? profileFor(clip) : 'flat';
    this.autoGains = EQ_BY_ID.get(this.autoPreset).gains;
    this.autoLabel = this.autoPreset === 'flat' ? (clip ? '分析中' : '随曲调整') : EQ_BY_ID.get(this.autoPreset).label;
    this.measured = !clip;
    if (this.preset === 'auto') {
      this.apply();
      this.onChange();
    }
  }

  stopMeasuring() {
    if (this.analyser) this.source.disconnect(this.analyser);
    this.analyser = null;
  }

  // Sample actual, unprocessed playback. Skip silence and stop polling once
  // the profile settles. This also works when the waveform has never opened.
  measure() {
    if (this.preset !== 'auto' || !this.enabled || this.measured || !this.source || this.context.state !== 'running') return;
    if (!this.analyser) {
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 4096;
      this.analyser.smoothingTimeConstant = 0;
      this.source.connect(this.analyser);
      this.bins = new Float32Array(this.analyser.frequencyBinCount);
      this.energy = this.bands.map(() => 0);
      this.samples = 0;
      this.nextSample = 0;
    }
    const now = this.context.currentTime;
    if (now < this.nextSample) return;
    this.nextSample = now + 0.1;
    this.analyser.getFloatFrequencyData(this.bins);
    const binWidth = this.context.sampleRate / this.analyser.fftSize;
    const energy = this.bands.map((center) => {
      const start = Math.ceil(center / Math.SQRT2 / binWidth);
      const end = Math.min(this.bins.length, Math.ceil(center * Math.SQRT2 / binWidth));
      let value = 0;
      for (let b = start; b < end; b++) value += 10 ** (this.bins[b] / 10);
      return value;
    });
    const total = energy.reduce((sum, band) => sum + band, 0);
    if (!(total > 1e-7)) return;
    energy.forEach((band, i) => { this.energy[i] += band / total; });
    if (++this.samples < 12) return;
    this.measured = true;
    this.stopMeasuring();
    // Compare octave energy to a gently tilted reference. Avoid boosting
    // empty bands, and keep the correction small relative to the style.
    const target = [0.06, 0.14, 0.16, 0.15, 0.13, 0.11, 0.095, 0.075, 0.055, 0.025];
    this.autoGains = this.autoGains.map((db, i) => {
      const share = this.energy[i] / this.samples;
      const delta = share < 0.001 ? 0 : Math.round(3 * Math.log10(target[i] / share));
      return db + Math.max(-3, Math.min(2, delta));
    });
    this.autoLabel = this.autoPreset === 'flat' ? '智能平衡' : EQ_BY_ID.get(this.autoPreset).label + ' · 频谱微调';
    this.apply();
    this.onChange();
  }

  select(id) {
    if (!this.available || (!['custom', 'auto'].includes(id) && !EQ_BY_ID.has(id))) return;
    this.preset = id;
    this.setEnabled(true);
  }

  reset() {
    this.scene = 'off';
    this.amount = 50;
    this.select('flat');
  }

  setScene(id) {
    if (!this.available || !scenes.some((s) => s.id === id)) return;
    this.scene = id;
    this.setEnabled(true);
  }

  setAmount(value) {
    if (!this.available || !Number.isFinite(Number(value))) return;
    this.amount = Math.round(limit(value, 100));
    this.setEnabled(true);
  }

  setBand(index, value) {
    if (!this.available || !Number.isInteger(index) || index < 0 || index >= this.bands.length) return;
    const gain = Math.round(Number(value));
    if (!Number.isFinite(gain)) return;
    this.custom = [...this.gains];
    this.custom[index] = Math.max(-12, Math.min(12, gain));
    this.select('custom');
  }

  setEnabled(enabled) {
    if (!this.available) return;
    this.enabled = Boolean(enabled);
    this.error = '';
    if (!this.enabled || this.preset !== 'auto') this.stopMeasuring();
    this.resume();
    this.apply();
    try {
      const { preset, custom, enabled, scene, amount } = this;
      localStorage.setItem(EQ_STORAGE, JSON.stringify({ preset, custom, enabled, scene, amount }));
    } catch {}
    this.onChange();
  }

  apply() {
    if (!this.available || !this.stage) return;
    const gains = this.enabled ? this.gains : this.presets[0].gains;
    const now = this.context.currentTime;
    this.filters.forEach((filter, index) => filter.gain.setTargetAtTime(gains[index], now, 0.015));
    this.preamp.gain.setTargetAtTime(preampLevel(this.grid, gains), now, 0.015);
    try {
      this.stage.set(this.enabled ? this.scene : 'off', this.amount);
    } catch {
      // Older browsers can support the filter chain without positional audio.
      this.stage.set('off', 0);
      this.scene = 'off';
      this.error = '当前浏览器无法使用此空间音效。';
    }
  }

  get needsGraph() {
    return this.enabled && (this.preset === 'auto' || this.gains.some(Boolean) || (this.scene !== 'off' && this.amount > 0));
  }

  monitor(enabled) {
    this.visualizing = enabled && this.available;
    if (this.visualizing) this.resume();
    else if (this.meter) {
      this.stage.output.disconnect(this.meter);
      this.meter = null;
    }
  }

  // Tap the mix the listener hears, separately from the pre-EQ reading used by
  // automatic mode. Each particle band covers an equal fraction of an octave.
  spectrum() {
    if (!this.visualizing || !this.source || this.context.state !== 'running') return null;
    if (!this.meter) {
      this.meter = this.context.createAnalyser();
      this.meter.fftSize = 4096;
      this.meter.smoothingTimeConstant = 0.64;
      this.stage.output.connect(this.meter);
      this.spectrumBins = new Float32Array(this.meter.frequencyBinCount);
      this.levels = new Float32Array(48);
      const scale = this.meter.fftSize / this.context.sampleRate;
      this.edges = Array.from({ length: this.levels.length + 1 }, (_, i) =>
        Math.min(this.spectrumBins.length, Math.round(31 * 2 ** (9 * i / this.levels.length) * scale))
      );
    }
    this.meter.getFloatFrequencyData(this.spectrumBins);
    for (let i = 0; i < this.levels.length; i++) {
      let peak = -85;
      const end = Math.min(this.spectrumBins.length, Math.max(this.edges[i] + 1, this.edges[i + 1]));
      for (let j = this.edges[i]; j < end; j++) peak = Math.max(peak, this.spectrumBins[j]);
      this.levels[i] = limit((peak + 85) / 66, 1);
    }
    return this.levels;
  }

  connect() {
    const ctx = this.context;
    if (this.source || !(this.needsGraph || this.visualizing) || ctx.state !== 'running') return;
    const frequencies = this.bands.map((hz) => Math.min(hz, ctx.sampleRate * 0.48));
    this.grid = responseGrid(frequencies, ctx.sampleRate);
    this.preamp = ctx.createGain();
    let last = this.preamp;
    this.filters = frequencies.map((hz) => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'peaking';
      filter.frequency.value = hz;
      filter.Q.value = EQ_Q;
      last.connect(filter);
      last = filter;
      return filter;
    });
    this.stage = new SoundStage(ctx, last, ctx.destination);
    this.apply();
    // Creating a MediaElementAudioSourceNode redirects the element permanently.
    // Leave native playback intact until the entire graph is ready and running.
    this.source = ctx.createMediaElementSource(this.audio);
    this.source.connect(this.preamp);
  }

  resume() {
    if (!this.available || (!this.context && !this.needsGraph && !this.visualizing)) return;
    const failed = () => {
      if (!this.source) {
        this.context?.close().catch(() => {});
        this.available = this.enabled = false;
        this.error = '均衡器无法启用，已保留原声播放。';
      } else {
        this.error = '均衡器已暂停，请点播放继续。';
      }
      this.onChange();
    };
    try {
      const context = this.context ??= new this.Context();
      if (context.state === 'running') {
        this.connect();
      } else {
        context.resume().then(() => {
          if (!this.available) return;
          this.error = '';
          this.connect();
          this.onChange();
        }).catch(failed);
      }
    } catch { failed(); }
  }
}

// Unlock the same audio element during the tap, before awaiting an offline
// lookup or download. Its source can change without rebuilding the EQ graph.
function silentWav() {
  const bytes = new Uint8Array(44 + 1600);
  const view = new DataView(bytes.buffer);
  const text = (at, value) => bytes.set(new TextEncoder().encode(value), at);
  text(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, bytes.length - 44, true);
  return new Blob([bytes], { type: 'audio/wav' });
}

export class MobilePlayer {
  constructor({ load, onChange = () => {}, onTime = () => {}, onHistory = () => {}, canvas }) {
    this.load = load;
    this.onChange = onChange;
    this.onTime = onTime;
    this.onHistory = onHistory;
    this.clip = null;
    this.queue = [];
    this.recent = [];
    this.listened = new Set();
    this.scope = null;
    this.positions = new Map();
    this.speed = 1;
    this.mode = 'order';
    this.range = null;
    this.duration = this.position = 0;
    this.playing = this.loading = this.wanted = false;
    this.error = '';
    this.epoch = 0;
    this.url = this.primer = '';
    this.audio = new Audio();
    this.audio.playsInline = true;
    this.audio.preload = 'auto';
    this.eq = new Equalizer(this.audio);
    if (canvas) this.wave = new Waveform(canvas, this);

    const audio = this.audio;
    const listen = (name, fn) => audio.addEventListener(name, () => {
      if (this.url && audio.currentSrc === this.url) fn();
    });
    listen('loadedmetadata', () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) this.duration = audio.duration;
      this.seek(this.position);
    });
    const started = () => {
      // Headset, lock screen and browser controls can resume the element
      // without first calling our toggle(). The playing element takes priority.
      if (audio.paused || audio.ended || audio.error) return;
      this.wanted = this.unlocked = this.playing = true;
      this.eq.resume();
      this.loading = false;
      this.error = '';
      this.recent = [this.clip.id, ...this.recent.filter((id) => id !== this.clip.id)].slice(0, 300);
      const firstPlay = !this.heard;
      this.heard = true;
      if (firstPlay) this.markListened(this.clip.id, true);
      this.remember();
      this.changed();
      this.scheduleLoop();
      this.frame();
    };
    const reconcile = () => {
      if (!this.url || audio.currentSrc !== this.url || audio.error || audio.ended || audio.seeking) return;
      if (audio.paused) {
        if (this.playing && !this.loading) this.pause();
      } else if (!this.playing && audio.readyState >= audio.HAVE_FUTURE_DATA) started();
    };
    listen('playing', started);
    listen('pause', () => {
      if (audio.paused && !audio.ended && this.wanted && !audio.error) this.pause();
    });
    listen('timeupdate', () => {
      reconcile();
      if (!audio.ended && audio.readyState) this.update();
    });
    listen('ended', () => {
      if (!audio.ended || !this.wanted) return;
      if (this.range?.looping || this.mode === 'one') {
        this.seek(this.range?.looping ? this.range.start : 0);
        this.start();
        return;
      }
      this.position = this.duration;
      this.remember();
      const last = this.queue.at(-1)?.id === this.clip.id;
      if (this.mode === 'list' || this.mode === 'random' || !last) this.next();
      else this.pause();
    });
    listen('error', () => {
      if (audio.error) this.failed('音频无法解码，请重新加载这首曲子。');
    });
    window.addEventListener('pagehide', () => this.remember());
    window.addEventListener('storage', (e) => {
      if (this.scope && e.key === LISTENED + this.scope && e.newValue) {
        this.listened = this.savedListened() ?? this.listened;
        this.onHistory();
      }
    });
    const restorePlayback = () => {
      reconcile();
      if (this.playing) {
        this.eq.resume();
        this.update();
      }
    };
    window.addEventListener('pageshow', restorePlayback);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.remember();
      else restorePlayback();
    });
  }

  // The transport's 300-item recent list is independent of long-term listening
  // status. A manual correction should never reorder a queue or lose a position.
  savedListened() {
    try {
      const saved = JSON.parse(localStorage.getItem(LISTENED + this.scope));
      if (Array.isArray(saved)) return new Set(saved.filter(id => typeof id === 'string'));
    } catch {}
    return null;
  }

  markListened(id, value) {
    if (!this.scope) return;
    const next = this.savedListened() ?? this.listened;
    if (value) next.add(id);
    else next.delete(id);
    this.listened = next;
    try { localStorage.setItem(LISTENED + this.scope, JSON.stringify([...next])); } catch {}
    this.onHistory(id);
  }

  restore(clips, scope = 'local', defaultQueue = () => clips) {
    if (this.scope && this.scope !== scope) this.clearHistory();
    const first = this.scope !== scope;
    this.scope = scope;
    const catalog = new Map(clips.map((clip) => [clip.id, clip]));
    const latest = catalog.get(this.clip?.id);
    if (latest && latest.audio?.sha256 === this.clip.audio?.sha256) {
      // Updating a catalog must not reset playback or start another request.
      this.clip = latest;
      this.queue = this.queue.map((c) => catalog.get(c.id)).filter(Boolean);
      this.recent = this.recent.filter((id) => catalog.has(id));
      this.changed();
      return;
    }
    if (this.clip) this.stop();
    let data;
    try { data = JSON.parse(localStorage.getItem(HISTORY)); } catch {}
    if (data?.scope && data.scope !== scope) data = null;
    const ids = (rows) => Array.isArray(rows) ? [...new Set(rows.filter((id) => catalog.has(id)))] : [];
    if (first) this.listened = this.savedListened() ?? new Set(ids(data?.recent));
    if (!data) return;
    this.recent = ids(data.recent);
    this.positions = new Map(this.recent.map((id) => [id, limit(data.positions?.[id], durationOf(catalog.get(id)))]));
    this.clip = catalog.get(this.recent[0]) || null;
    this.mode = MODES.includes(data.mode) ? data.mode : 'order';
    this.speed = speedOf(data.speed);
    if (this.clip) {
      this.eq.setClip(this.clip);
      this.queue = ids(data.queue).map((id) => catalog.get(id));
      if (!this.queue.includes(this.clip)) this.queue = unique([this.clip, ...defaultQueue(this.clip)]);
      this.duration = durationOf(this.clip);
      this.position = this.positions.get(this.clip.id) || 0;
    }
    this.changed();
  }

  remember() {
    if (!this.clip || this.recent[0] !== this.clip.id) return;
    const value = this.duration && this.position >= this.duration ? 0 : this.position;
    this.positions.set(this.clip.id, value);
    this.lastSaved = performance.now();
    try {
      localStorage.setItem(HISTORY, JSON.stringify({
        scope: this.scope,
        recent: this.recent, positions: Object.fromEntries(this.recent.map((id) => [id, this.positions.get(id)])),
        queue: this.queue.map((c) => c.id), mode: this.mode, speed: this.speed
      }));
    } catch {} // Storage may be disabled. Keep playing in memory.
  }

  clearHistory() {
    try { localStorage.removeItem(LISTENED + this.scope); } catch {}
    this.scope = null;
    this.listened.clear();
    this.recent = [];
    this.positions.clear();
    this.speed = 1;
    this.mode = 'order';
    try { localStorage.removeItem(HISTORY); } catch {}
    this.stop();
  }

  release() {
    ++this.epoch;
    this.wanted = this.playing = this.loading = false;
    this.heard = false;
    clearTimeout(this.boundary);
    cancelAnimationFrame(this.animation);
    const url = this.url || this.primer;
    this.url = this.primer = '';
    this.audio.loop = false;
    this.audio.pause();
    if (url) {
      this.audio.removeAttribute('src');
      this.audio.load();
      URL.revokeObjectURL(url);
    }
    this.wave?.reset();
  }

  stop() {
    this.remember();
    this.release();
    this.clip = this.range = null;
    this.eq.setClip(null);
    this.queue = [];
    this.error = '';
    this.duration = this.position = 0;
    this.mediaControls(false);
    this.changed();
  }

  async play(clip, queue = [clip], offset = 0) {
    if (!clip?.id) return;
    this.remember();
    const range = this.clip?.id === clip.id ? this.range : null;
    this.release();
    const epoch = this.epoch;
    this.clip = clip;
    this.eq.setClip(clip);
    this.queue = unique([...queue, clip]);
    this.duration = durationOf(clip);
    this.position = limit(offset, this.duration || Infinity);
    this.range = range;
    this.error = '';
    this.loading = this.wanted = true;
    this.eq.resume();
    if (!this.unlocked) {
      this.primer = URL.createObjectURL(silentWav());
      this.audio.src = this.primer;
      this.audio.play().catch(() => {});
    }
    this.mediaControls(true);
    this.changed();
    try {
      const blob = await this.load(clip);
      if (epoch !== this.epoch) return;
      if (!(blob instanceof Blob) || !blob.size) throw new Error('empty audio');
      this.url = URL.createObjectURL(blob);
      this.audio.src = this.url;
      this.scheduleLoop();
      if (this.primer) {
        URL.revokeObjectURL(this.primer);
        this.primer = '';
      }
      this.audio.defaultPlaybackRate = this.audio.playbackRate = this.speed;
      this.audio.preservesPitch = true;
      this.wave?.setSource(blob);
      await this.start();
    } catch (error) {
      if (epoch !== this.epoch) return;
      if (error?.status === 'locked' || error?.status === 'expired') {
        this.clearHistory();
      } else {
        this.failed(navigator.onLine === false || error?.status === 'offline'
          ? '当前离线，这首曲子暂时不可用。联网后点播放重试。'
          : '未能加载音频，请检查网络后点播放重试。');
      }
    }
  }

  async start() {
    const epoch = this.epoch;
    this.error = '';
    this.wanted = this.loading = true;
    this.changed();
    this.eq.resume();
    try {
      await this.audio.play();
    } catch (error) {
      if (epoch !== this.epoch || !this.wanted) return;
      if (error.name === 'NotAllowedError') {
        this.unlocked = false;
        this.error = '浏览器暂停了自动播放，点播放继续。';
        this.pause();
      } else if (error.name !== 'AbortError' || this.audio.paused) {
        this.failed('无法播放这首曲子，请点播放重试。');
      }
    }
  }

  failed(message) {
    this.remember();
    this.release();
    this.error = message;
    this.changed();
  }

  pause() {
    if (!this.clip) return;
    if (!this.url) this.release();
    this.playing = this.loading = this.wanted = false;
    this.audio.pause();
    if (this.url && this.audio.readyState) this.position = this.audio.currentTime;
    clearTimeout(this.boundary);
    cancelAnimationFrame(this.animation);
    this.remember();
    this.changed();
  }

  toggle() {
    if (!this.clip) return;
    if (this.wanted) return this.pause();
    if (!this.url) return this.play(this.clip, this.queue, this.position);
    if (this.audio.ended || this.position >= this.duration) this.seek(0);
    return this.start();
  }

  move(step) {
    if (!this.clip || !this.queue.length) return;
    const i = this.queue.findIndex((c) => c.id === this.clip.id);
    const n = this.queue.length;
    let index = (i + n + step) % n;
    if (this.mode === 'random' && n > 1) {
      const prior = this.queue.findIndex((c) => c.id === this.recent[1]);
      index = step < 0 && prior >= 0 && prior !== i ? prior : (i + 1 + Math.floor(Math.random() * (n - 1))) % n;
    }
    return this.play(this.queue[index], this.queue);
  }
  next() { return this.move(1); }
  previous() { return this.move(-1); }

  seek(seconds) {
    if (!this.clip || !Number.isFinite(seconds)) return;
    let at = limit(seconds, this.duration);
    if (this.range?.looping) {
      at = Math.max(this.range.start, Math.min(this.range.end, at));
      if (at >= this.range.end) at = this.range.start;
    }
    this.position = at;
    if (this.url && this.audio.readyState && Math.abs(this.audio.currentTime - at) > 0.001) {
      this.audio.currentTime = at;
    }
    this.scheduleLoop();
    this.remember();
    this.tick(true);
  }

  setSpeed(rate) {
    this.speed = speedOf(rate);
    this.audio.defaultPlaybackRate = this.audio.playbackRate = this.speed;
    this.scheduleLoop();
    this.remember();
    this.changed();
  }

  setMode(mode) {
    if (!MODES.includes(mode)) return;
    this.mode = mode;
    // A deliberate queue mode change takes over from an active A/B loop.
    if (this.range?.looping) this.range.looping = false;
    this.scheduleLoop();
    this.remember();
    this.changed();
  }

  setRange(a, b, looping = false) {
    if (!this.clip || !this.duration) return;
    const start = limit(a, this.duration);
    const end = b == null ? null : limit(b, this.duration);
    const valid = end != null && Math.round(end * 1000) - Math.round(start * 1000) >= 80;
    this.range = { start, end: valid ? end : null, looping: Boolean(valid && looping) };
    if (this.range.looping) this.seek(start);
    else this.scheduleLoop();
    this.changed();
  }

  clearRange() {
    this.range = null;
    this.scheduleLoop();
    this.changed();
  }

  scheduleLoop() {
    clearTimeout(this.boundary);
    // Keep repeating inside the media engine. A new play() after ended can be
    // blocked in the background. Never repeat the short unlock sound.
    const repeatTrack = this.mode === 'one' || (this.mode !== 'order' && this.queue.length === 1);
    this.audio.loop = !!this.url && repeatTrack && !this.range?.looping;
    if (!this.range?.looping || !this.playing) return;
    const ms = (this.range.end - this.audio.currentTime) * 1000 / this.speed;
    this.boundary = setTimeout(() => {
      if (!this.range?.looping || !this.playing) return;
      if (this.audio.currentTime >= this.range.end - 0.005) this.seek(this.range.start);
      else this.scheduleLoop();
    }, Math.max(12, ms));
  }

  frame() {
    cancelAnimationFrame(this.animation);
    if (!this.playing) return;
    this.animation = requestAnimationFrame((now) => {
      if (now - this.lastFrame > 65) this.update();
      this.frame();
      this.onFrame?.(now);
    });
  }

  update() {
    if (!this.heard || !this.url || this.audio.ended) return;
    if (this.playing) this.eq.measure();
    if (this.range?.looping && this.audio.currentTime >= this.range.end) return this.seek(this.range.start);
    this.position = this.audio.currentTime;
    if (performance.now() - this.lastSaved > 2400) this.remember();
    this.tick();
  }

  tick(force = false) {
    this.lastFrame = performance.now();
    this.onTime();
    this.redraw();
    if (this.url && this.duration && (force || this.lastFrame - this.lastSession > 1000)) {
      this.lastSession = this.lastFrame;
      try {
        navigator.mediaSession?.setPositionState({
          duration: this.duration, playbackRate: this.speed, position: limit(this.position, this.duration)
        });
      } catch {}
    }
  }

  changed() {
    if (this.clip && this.hasControls) {
      try { navigator.mediaSession.playbackState = this.playing ? 'playing' : 'paused'; } catch {}
    }
    this.onChange();
    this.tick(true);
  }

  mediaControls(enabled) {
    if (!navigator.mediaSession) return;
    this.hasControls = enabled;
    const actions = {
      play: () => { if (!this.wanted) this.toggle(); },
      pause: () => this.pause(),
      stop: () => this.stop(),
      nexttrack: () => this.next(),
      previoustrack: () => this.previous(),
      seekto: (e) => this.seek(e.seekTime),
      seekforward: (e) => this.seek(this.position + (e.seekOffset || 10)),
      seekbackward: (e) => this.seek(this.position - (e.seekOffset || 10))
    };
    for (const [action, handler] of Object.entries(actions)) {
      try { navigator.mediaSession.setActionHandler(action, enabled ? handler : null); } catch {}
    }
    try {
      navigator.mediaSession.metadata = enabled ? new MediaMetadata({ title: this.clip.title, artist: '曲序' }) : null;
      if (!enabled) {
        navigator.mediaSession.playbackState = 'none';
        navigator.mediaSession.setPositionState();
      }
    } catch {}
  }

  redraw() { this.wave?.draw(); }
}

class Waveform {
  constructor(canvas, player) {
    this.canvas = canvas;
    this.player = player;
    this.ctx = canvas.getContext('2d');
    canvas.style.touchAction = 'pan-y';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'slider');
    canvas.setAttribute('aria-valuemin', '0');
    canvas.setAttribute('aria-description', '轻点定位，拖动波形循环选段，拖动底部时间轴跳转。');
    if (!canvas.hasAttribute('aria-label')) canvas.setAttribute('aria-label', '波形进度');
    const point = (e) => {
      const rect = canvas.getBoundingClientRect();
      return limit((e.clientX - rect.left) / rect.width, 1) * player.duration;
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!player.duration || this.drag || e.button !== 0 || !e.isPrimary) return;
      const rect = canvas.getBoundingClientRect();
      const time = point(e);
      const seek = e.clientY > rect.bottom - 25 ||
        Math.abs(time - player.position) * rect.width / player.duration <= 12;
      this.drag = { id: e.pointerId, x: e.clientX, a: time, b: time, seek };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      d.b = point(e);
      d.moved ||= Math.abs(e.clientX - d.x) >= 5;
      this.draw();
    });
    canvas.addEventListener('pointerup', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      const end = point(e);
      if (!d.seek && (d.moved || Math.abs(e.clientX - d.x) >= 5) && Math.abs(d.a - end) >= 0.08) {
        player.setRange(Math.min(d.a, end), Math.max(d.a, end), true);
      } else player.seek(end);
    });
    const cancel = (e) => {
      if (this.drag?.id !== e.pointerId) return;
      this.drag = null;
      this.draw();
    };
    canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('lostpointercapture', cancel);
    canvas.addEventListener('keydown', (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || !player.duration) return;
      const step = e.shiftKey ? 5 : 1;
      const keys = {
        ArrowRight: player.position + step, ArrowLeft: player.position - step,
        ArrowUp: player.position + step, ArrowDown: player.position - step,
        Home: 0, End: player.duration
      };
      if (!Object.hasOwn(keys, e.key)) return;
      e.preventDefault();
      player.seek(keys[e.key]);
    });
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(canvas);
  }

  reset() {
    this.source = this.drag = this.peaks = null;
  }

  setSource(blob) {
    this.source = blob;
    this.decode();
  }

  async decode() {
    if (!this.source || this.decoding || this.peaks || !this.canvas.clientWidth) return;
    const source = this.source;
    this.decoding = true;
    try {
      // Decode a downsampled copy for display only, one job at a time. A
      // browser without offline decoding can still play and scrub natively.
      const bytes = await source.arrayBuffer();
      if (source !== this.source) return;
      const pcm = await new OfflineAudioContext(1, 1, 12000).decodeAudioData(bytes);
      if (source !== this.source) return;
      const peaks = new Float32Array(Math.min(pcm.length, 1600));
      for (let ch = 0; ch < pcm.numberOfChannels; ch++) {
        const samples = pcm.getChannelData(ch);
        for (let i = 0; i < samples.length; i++) {
          const bin = Math.floor(i * peaks.length / samples.length);
          peaks[bin] = Math.max(peaks[bin], Math.abs(samples[i]));
        }
      }
      this.peaks = peaks;
      this.scale = Math.max(0.001, ...peaks);
    } catch {
      if (source === this.source) this.peaks = new Float32Array(0);
    } finally {
      this.decoding = false;
      this.draw();
    }
  }

  draw() {
    const { canvas, ctx, player, drag, peaks } = this;
    const { duration, position, range } = player;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const now = drag?.seek && drag.moved ? drag.b : position;
    canvas.setAttribute('aria-valuemax', String(duration));
    canvas.setAttribute('aria-valuenow', String(now));
    canvas.setAttribute('aria-valuetext', clock(now) + ' / ' + clock(duration));
    canvas.setAttribute('aria-disabled', String(!duration));
    if (!ctx || !width || !height) return;
    const scale = Math.min(window.devicePixelRatio || 1, 3);
    if (canvas.width !== Math.round(width * scale)) canvas.width = Math.round(width * scale);
    if (canvas.height !== Math.round(height * scale)) canvas.height = Math.round(height * scale);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!duration) return;
    this.decode();
    const style = getComputedStyle(canvas);
    const color = (key) => style.getPropertyValue('--' + key).trim();
    const accent = color('accent'), muted = color('muted');
    const x = (t) => width * limit(t / duration, 1);
    const head = x(now), rail = Math.max(0, height - 8), center = rail / 2;
    const preview = drag?.moved && !drag.seek;
    const a = preview ? Math.min(drag.a, drag.b) : range?.start;
    const b = preview ? Math.max(drag.a, drag.b) : range?.end;
    if (a != null && b != null) {
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = accent;
      ctx.fillRect(x(a), 0, x(b) - x(a), rail);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = color('line');
    ctx.fillRect(0, rail, width, 2);
    ctx.fillRect(0, center, width, 1);
    if (peaks?.length) {
      for (let i = 0; i < width; i += 3) {
        const end = Math.min(peaks.length, Math.ceil((i + 3) * peaks.length / width));
        let top = 0;
        for (let j = Math.floor(i * peaks.length / width); j < end; j++) top = Math.max(top, peaks[j]);
        const h = Math.sqrt(top / this.scale) * Math.max(0, center - 5);
        ctx.fillStyle = i <= head ? accent : muted;
        ctx.fillRect(i, center - h, 2, 2 * h);
      }
    }
    ctx.fillStyle = accent;
    ctx.fillRect(0, rail, head, 2);
    ctx.fillRect(Math.min(width - 2, head), 0, 2, rail);
    ctx.beginPath();
    ctx.arc(head, rail + 1, 4, 0, 2 * Math.PI);
    ctx.fill();
    ctx.font = '11px system-ui';
    for (const [at, label] of [[a, 'A'], [b, 'B']]) {
      if (at == null) continue;
      ctx.fillStyle = color('text');
      ctx.fillRect(Math.min(width - 1, x(at)), 0, 1, rail);
      ctx.fillText(label, Math.min(width - 10, x(at) + 3), 12);
    }

  }
}
