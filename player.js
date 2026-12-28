// Only the selected recording is requested. A queue and a restored session
// contain catalog entries, never object URLs or access credentials.
const HISTORY = 'quxu.mobile.transport.v1';
const LISTENED = 'quxu.mobile.listened.v1.';
const MODES = ['order', 'random', 'one'];
const limit = (v, max) => Math.max(0, Math.min(Number(v) || 0, max));
const speedOf = (v) => Math.max(0.5, Math.min(2, Number(v) || 1));
const durationOf = (clip) => Math.max(0, Number(clip?.audio?.duration) || Number(clip?.duration) || 0);
const unique = (clips) => [...new Map(clips.filter((c) => c?.id).map((c) => [c.id, c])).values()];
const clock = (seconds) => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

// Start the SAME audio element during the tap, before awaiting an offline
// lookup or download. Never route actual playback through an AudioContext.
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
    if (canvas) this.wave = new Waveform(canvas, this);

    const audio = this.audio;
    const listen = (name, fn) => audio.addEventListener(name, () => {
      if (this.url && audio.currentSrc === this.url) fn();
    });
    listen('loadedmetadata', () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) this.duration = audio.duration;
      this.seek(this.position);
    });
    listen('playing', () => {
      if (!this.wanted || audio.paused) return;
      this.unlocked = this.playing = true;
      this.loading = false;
      this.error = '';
      this.recent = [this.clip.id, ...this.recent.filter((id) => id !== this.clip.id)].slice(0, 300);
      const started = !this.heard;
      this.heard = true;
      if (started) this.markListened(this.clip.id, true);
      this.remember();
      this.changed();
      this.scheduleLoop();
      this.frame();
    });
    listen('pause', () => {
      if (audio.paused && !audio.ended && this.wanted && !audio.error) this.pause();
    });
    listen('timeupdate', () => {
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
      if (this.queue.length > 1 && (this.mode === 'random' || !last)) this.next();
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
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.remember();
      else if (this.playing) this.update();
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
    this.queue = unique([...queue, clip]);
    this.duration = durationOf(clip);
    this.position = limit(offset, this.duration || Infinity);
    this.range = range;
    this.error = '';
    this.loading = this.wanted = true;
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
    else clearTimeout(this.boundary);
    this.changed();
  }

  clearRange() {
    this.range = null;
    clearTimeout(this.boundary);
    this.changed();
  }

  scheduleLoop() {
    clearTimeout(this.boundary);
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
    this.animation = requestAnimationFrame(() => {
      if (performance.now() - this.lastFrame > 65) this.update();
      this.frame();
    });
  }

  update() {
    if (!this.heard || !this.url || this.audio.ended) return;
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
