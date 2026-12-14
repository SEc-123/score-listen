// This client only uses the private listening repository's Contents API.
const ROOT = 'https://api.github.com/repos/SEc-123/score-listen-data/contents/';
const DEVICE = 'quxu-listen-device-v1';
const CACHE_BYTES = 96 * 1024 * 1024;
const LEASE = 24 * 3600 * 1000;
const utf8 = new TextEncoder();
const text = new TextDecoder('utf-8', { fatal: true });
const hashPattern = /^[a-f0-9]{64}$/;
const uuid = /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const tokenPattern = /^github_pat_[a-zA-Z0-9_]{16,220}$/;
const record = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const empty = () => ({ schema: 'quxu-listen-state/v1', favorites: {}, markers: {}, conflicts: [] });
const isId = (key) =>
  typeof key === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(key) && !(key in Object.prototype);
const strings = (list) => Array.isArray(list) && list.every((item) => typeof item === 'string');
const expired = '设备授权已失效，请重新连接私人曲库。';

class ListenError extends Error {
  constructor(message, status = 'error') {
    super(message);
    this.status = status;
  }
}

function requireValue(ok, message = '曲库内容格式异常，未覆盖已有记录。') {
  if (!ok) throw new ListenError(message);
}

function checkedCatalog(data) {
  requireValue(data?.schema === 'quxu-listen/v1' && Array.isArray(data.genres) && Array.isArray(data.clips));
  const ids = new Set();
  for (const g of data.genres) requireValue(isId(g?.id) && typeof g.label === 'string');
  for (const clip of data.clips) {
    const file = clip?.audio;
    requireValue(
      isId(clip?.id) &&
        !ids.has(clip.id) &&
        typeof clip.title === 'string' &&
        typeof clip.genre === 'string' &&
        strings(clip.subgenres) &&
        strings(clip.moods) &&
        Number.isFinite(clip.duration) &&
        clip.duration > 0 &&
        file?.format === 'mp3' &&
        hashPattern.test(file.sha256) &&
        file.path === 'audio/' + file.sha256 + '.mp3' &&
        Number.isSafeInteger(file.bytes) &&
        file.bytes > 0 &&
        file.bytes <= 100 * 1024 * 1024
    );
    ids.add(clip.id);
  }
  return data;
}

function checkedMarker(row) {
  requireValue(
    typeof row?.id === 'string' &&
      uuid.test(row.id) &&
      isId(row.clipId) &&
      Object.keys(row).length === 6 &&
      Number.isSafeInteger(row.startMs) &&
      row.startMs >= 0 &&
      row.startMs <= 7200000 &&
      typeof row.title === 'string' &&
      row.title.trim() &&
      [...row.title].length <= 240 &&
      typeof row.notes === 'string' &&
      [...row.notes].length <= 131072 &&
      typeof row.deleted === 'boolean',
    '时间标记格式无效，请检查时间和内容。'
  );
  return row;
}

function checkedState(data) {
  requireValue(
    data?.schema === 'quxu-listen-state/v1' &&
      Object.keys(data).length === 4 &&
      record(data.markers) &&
      record(data.favorites) &&
      Array.isArray(data.conflicts)
  );
  requireValue(
    utf8.encode(JSON.stringify(data)).byteLength <= 1024 * 1024,
    '标记和收藏共超过 1 MB，请先缩短笔记。'
  );
  for (const [id, value] of Object.entries(data.favorites))
    requireValue(isId(id) && typeof value === 'boolean');
  for (const [id, value] of Object.entries(data.markers)) requireValue(checkedMarker(value).id === id);
  return data;
}

function equalMarker(a, b) {
  return (
    a === b || (!!a && !!b && ['clipId', 'startMs', 'title', 'notes', 'deleted'].every((k) => a[k] === b[k]))
  );
}

// Keep a stable fork ID across retries, including a PUT whose response was lost.
function merge(remote, pending, detectConflicts = true) {
  const next = structuredClone(remote);
  const forks = new Map();
  for (const op of pending) {
    if (op.group === 'favorites') {
      next.favorites[op.id] = op.value;
      continue;
    }
    const current = next.markers[op.id];
    if (equalMarker(current, op.value)) continue;
    if (!detectConflicts || equalMarker(current, op.before) || (current?.deleted && op.value.deleted)) {
      next.markers[op.id] = op.value;
      continue;
    }
    const fork = { ...op.value, id: op.forkId };
    if (!Object.hasOwn(next.markers, fork.id)) {
      next.markers[fork.id] = fork;
      next.conflicts.push({ id: op.id, forkId: fork.id });
    } else requireValue(equalMarker(next.markers[fork.id], fork), '标记副本已有更新，请核对后再同步。');
    forks.set(op.id, fork.id);
  }
  return { next, forks };
}

function encodeJSON(value) {
  const bytes = utf8.encode(JSON.stringify(value));
  let data = '';
  for (let start = 0; start < bytes.length; start += 8192)
    data += String.fromCharCode(...bytes.subarray(start, start + 8192));
  return btoa(data);
}

function parse(bytes) {
  try {
    return JSON.parse(text.decode(bytes));
  } catch {
    throw new ListenError('无法读取曲库内容，请稍后重试。');
  }
}

// Dedicated stores keep bulk audio separate from the encrypted edits and credential.
function database() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DEVICE, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('vault');
      req.result.createObjectStore('audio').createIndex('lru', ['at', 'size']);
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

function transaction(db, name, mode, use) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const result = use(tx);
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(tx.error);
  });
}

const read = (db, name, id) => transaction(db, name, 'readonly', (t) => t.objectStore(name).get(id));

// Web Locks coordinates the app tab and the installed shortcut. Never hold a lock during network I/O.
let localWrite = Promise.resolve();
function serialize(run) {
  if (navigator.locks) return navigator.locks.request(DEVICE, run);
  const result = localWrite.then(run);
  localWrite = result.catch(() => {});
  return result;
}

async function seal(key, name, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8.encode(name) },
    key,
    bytes
  );
  return { iv, ciphertext };
}

function decrypt(key, name, value) {
  return crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: value.iv, additionalData: utf8.encode(name) },
    key,
    value.ciphertext
  );
}

async function loadSession(db) {
  const box = await read(db, 'vault', 'session');
  if (!box) return null;
  return { key: box.key, data: parse(await decrypt(box.key, 'session', box)) };
}

async function saveSession(db, key, data) {
  const box = await seal(key, 'session', utf8.encode(JSON.stringify(data)));
  const write = () =>
    transaction(db, 'vault', 'readwrite', (t) => t.objectStore('vault').put({ key, ...box }, 'session'));
  try {
    await write();
  } catch (error) {
    if (error.name !== 'QuotaExceededError') throw error;
    // The user's unsent notes take priority over replaceable downloads.
    await transaction(db, 'audio', 'readwrite', (t) => t.objectStore('audio').clear());
    await write();
  }
}

async function cacheAudio(db, id, box) {
  // A key cursor reads just the LRU metadata, never every song in memory.
  await transaction(db, 'audio', 'readwrite', (tx) => {
    const files = tx.objectStore('audio');
    files.put({ ...box, at: Date.now() }, id);
    let total = 0;
    const cursor = files.index('lru').openKeyCursor(null, 'prev');
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      total += row.key[1];
      if (total > CACHE_BYTES) files.delete(row.primaryKey);
      row.continue();
    };
  });
}

async function verified(bytes, file) {
  if (bytes.byteLength !== file.bytes) return false;
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...hash].map((n) => n.toString(16).padStart(2, '0')).join('') === file.sha256;
}

function deviceReady() {
  requireValue(
    globalThis.isSecureContext && globalThis.crypto?.subtle && globalThis.indexedDB,
    '请用支持本地安全存储的浏览器，通过 HTTPS 打开曲序。'
  );
  let url = location.pathname + location.search + location.hash;
  try {
    url = decodeURIComponent(url);
  } catch {
    /* Ignore malformed non-credential parameters. */
  }
  requireValue(
    !/github_pat_|(?:^|[#?&])(token|access_token|pat|authorization|github_token)=/i.test(url),
    '不接受链接中的授权信息，请从干净的地址打开后手动输入。'
  );
}

async function request(session, path, { raw = false, put, signal } = {}) {
  const state = path === 'state.json';
  const audio = /^audio\/[0-9a-f]{64}\.mp3$/.test(path);
  requireValue((path === 'catalog.json' || state || audio) && (!put || state));
  const url = ROOT + path + (put ? '' : '?ref=' + (state ? 'feedback' : 'main'));
  const headers = {
    Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
    Authorization: 'Bearer ' + session.token
  };
  if (put) headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, audio ? 90000 : 20000);
  try {
    if (signal.aborted) throw new ListenError('操作已取消。', 'locked');
    const response = await fetch(url, {
      headers,
      method: put ? 'PUT' : 'GET',
      body: put && JSON.stringify(put),
      signal: controller.signal,
      mode: 'cors',
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer'
    });
    if (
      response.status === 429 ||
      (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
    )
      throw new ListenError('GitHub 请求频繁，请稍后再同步。');
    if ([401, 403, 404].includes(response.status)) throw new ListenError(expired, 'expired');
    if (put && [409, 422].includes(response.status))
      throw new ListenError('远端资料已有更新，请重试。', 'conflict');
    if (response.status >= 500) throw new ListenError('暂时无法连接曲库，联网后请重试。', 'offline');
    if (!response.ok) throw new ListenError('曲库读取失败，请稍后再试。');
    const until = Date.parse(response.headers.get('github-authentication-token-expiration'));
    if (Number.isFinite(until)) session.expires = Math.min(session.expires, until);
    if (session.expires <= Date.now()) throw new ListenError(expired, 'expired');
    return await response.arrayBuffer();
  } catch (error) {
    if (error instanceof ListenError) throw error;
    throw new ListenError('网络不可用，已保存的更改将在联网后同步。', 'offline');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

async function documentFile(session, path, signal) {
  const entry = parse(await request(session, path, { signal }));
  requireValue(entry.type === 'file' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(entry.sha));
  let bytes;
  if (entry.encoding === 'base64') {
    requireValue(typeof entry.content === 'string');
    try {
      bytes = Uint8Array.from(atob(entry.content), (c) => c.charCodeAt(0));
    } catch {
      throw new ListenError('曲库内容无法解码，未覆盖已有记录。');
    }
  } else {
    requireValue(entry.encoding === 'none');
    bytes = await request(session, path, { raw: true, signal });
  }
  return { sha: entry.sha, value: parse(bytes) };
}

async function exchange(session, pending, signal) {
  const catalog = checkedCatalog((await documentFile(session, 'catalog.json', signal)).value);
  for (let attempt = 0; attempt < 3; attempt++) {
    const file = await documentFile(session, 'state.json', signal);
    const remote = checkedState(file.value);
    const { next, forks } = merge(remote, pending);
    checkedState(next);
    if (JSON.stringify(remote) === JSON.stringify(next)) return { catalog, state: remote, forks };
    try {
      const commit = parse(
        await request(session, 'state.json', {
          signal,
          put: {
            branch: 'feedback',
            message: '同步曲序收藏和标记',
            sha: file.sha,
            content: encodeJSON(next)
          }
        })
      );
      requireValue(commit?.content?.sha, '远端未确认保存结果，请稍后再同步。');
      return { catalog, state: next, forks };
    } catch (error) {
      if (error.status !== 'conflict' || attempt === 2) throw error;
    }
  }
}

const cancelled = () => new ListenError('已退出，请重新连接。', 'locked');
const friendly = (error) =>
  error instanceof ListenError ? error : new ListenError('设备存储不可用，请检查浏览器权限和剩余空间。');

function remaining(pending, sent, forks) {
  // A second tap while PUT was in flight must survive the acknowledgement.
  return pending.flatMap((op) => {
    const previous = sent.find((p) => p.group === op.group && p.id === op.id);
    if (!previous) return [op];
    if (previous.change === op.change) return [];
    const id = op.group === 'markers' && forks.get(op.id);
    if (id)
      return [
        {
          ...op,
          id,
          forkId: crypto.randomUUID(),
          value: { ...op.value, id },
          before: { ...previous.value, id }
        }
      ];
    return [{ ...op, before: previous.value }];
  });
}

export class ListenStore {
  #change;
  #db;
  #session = null;
  #catalog = null;
  #view = empty();
  #status = 'locked';
  #error = '';
  #controller = new AbortController();
  #channel;
  #timer;
  #scheduled;
  #syncing;

  constructor(onChange = () => {}) {
    this.#change = onChange;
    if (typeof BroadcastChannel !== 'undefined') {
      this.#channel = new BroadcastChannel(DEVICE);
      this.#channel.onmessage = ({ data }) => {
        if (data === 'locked' || data === 'expired') this.#lock(data);
      };
    }
    window.addEventListener('online', () => this.#schedule());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.#session) this.#ensureLease();
    });
  }

  #ensureLease() {
    if (this.#session && this.#session.until <= Date.now()) this.#lock('expired');
    return !!this.#session;
  }
  get catalog() {
    return this.#ensureLease() ? this.#catalog : null;
  }
  get state() {
    return this.#ensureLease() ? this.#view : empty();
  }
  get status() {
    this.#ensureLease();
    return this.#status;
  }
  get pendingCount() {
    return this.#ensureLease() ? this.#session.pending.length : 0;
  }
  get error() {
    return this.#error;
  }

  #notify(status, message = '') {
    this.#status = status;
    this.#error = message;
    this.#change();
  }
  #lock(status) {
    this.#controller.abort();
    this.#controller = new AbortController();
    this.#session = this.#catalog = this.#syncing = null;
    this.#view = empty();
    clearTimeout(this.#timer);
    clearTimeout(this.#scheduled);
    this.#notify(status, status === 'expired' ? expired : '');
  }
  #activate(data, status, message) {
    if (data.until <= Date.now()) throw new ListenError(expired, 'expired');
    this.#session = data;
    this.#catalog = structuredClone(data.catalog);
    this.#view = merge(data.base, structuredClone(data.pending), false).next;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#ensureLease(), data.until - Date.now() + 1);
    this.#notify(status || (data.pending.length ? 'pending' : 'synced'), message);
  }
  #guard(signal) {
    if (signal.aborted) throw cancelled();
  }
  #authorized() {
    if (!this.#ensureLease()) throw new ListenError(this.#error || '请先连接私人曲库。', this.#status);
    return this.#session;
  }
  async #open() {
    if (!this.#db) this.#db = await database();
    return this.#db;
  }
  async #persist(signal, id, update) {
    return serialize(async () => {
      this.#guard(signal);
      const box = await loadSession(this.#db);
      if ((box?.data.id || null) !== id) throw cancelled();
      const key =
        box?.key ||
        (await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));
      const data = update(box?.data);
      this.#guard(signal);
      await saveSession(this.#db, key, data);
      this.#guard(signal);
      return data;
    });
  }
  async #failure(error, signal, id) {
    const failure = friendly(error);
    if (signal.aborted) return cancelled();
    if (failure.status === 'expired' || failure.status === 'locked') {
      if (id && failure.status === 'expired') {
        // Forget a rejected credential but retain encrypted unsent edits for a new authorization.
        try {
          await this.#persist(signal, id, (data) => ({ ...data, token: '', until: 0 }));
        } catch {}
        if (signal.aborted) return cancelled();
        this.#channel?.postMessage('expired');
      }
      this.#lock(failure.status);
    } else this.#notify(failure.status === 'offline' ? 'offline' : 'error', failure.message);
    return failure;
  }
  #schedule() {
    if (!this.#ensureLease()) return;
    clearTimeout(this.#scheduled);
    this.#scheduled = setTimeout(() => this.sync().catch(() => {}), 350);
  }

  async #refresh(signal, previous, newToken) {
    const credentials = {
      token: newToken || previous.token,
      expires: newToken ? Number.MAX_SAFE_INTEGER : previous.expires
    };
    const sent = previous?.pending || [];
    const { catalog, state, forks } = await exchange(credentials, sent, signal);
    const data = await this.#persist(signal, previous?.id || null, (current) => ({
      id: newToken ? crypto.randomUUID() : current.id,
      ...credentials,
      until: Math.min(Date.now() + LEASE, credentials.expires),
      catalog,
      base: state,
      pending: remaining(current?.pending || [], sent, forks)
    }));
    this.#activate(data);
    if (data.pending.length) this.#schedule();
  }

  async connect(token) {
    if (typeof token !== 'string' || !tokenPattern.test(token.trim()))
      throw new ListenError('请直接输入仅授权曲序数据仓库的 GitHub 细粒度令牌。');
    this.#lock('syncing');
    const signal = this.#controller.signal;
    try {
      deviceReady();
      const box = await loadSession(await this.#open());
      this.#guard(signal);
      await this.#refresh(signal, box?.data, token.trim());
      if (box?.data) this.#channel?.postMessage('locked');
    } catch (error) {
      throw await this.#failure(error, signal);
    }
  }

  async restore() {
    this.#lock('locked');
    const signal = this.#controller.signal;
    let previous;
    try {
      deviceReady();
      previous = (await loadSession(await this.#open()))?.data;
      this.#guard(signal);
      if (!previous?.token) return false;
      if (!tokenPattern.test(previous.token) || previous.expires <= Date.now())
        throw new ListenError(expired, 'expired');
      this.#notify('syncing');
      await this.#refresh(signal, previous);
      return true;
    } catch (error) {
      if (signal.aborted) return false;
      if (error.status === 'offline' && previous?.token) {
        if (previous.until > Date.now()) {
          this.#activate(previous, 'offline', error.message);
          return true;
        }
        this.#lock('expired');
      } else await this.#failure(error, signal, previous?.id);
      return false;
    }
  }

  async logout() {
    this.#lock('locked');
    this.#channel?.postMessage('locked');
    try {
      const db = await this.#open();
      await serialize(() =>
        transaction(db, ['vault', 'audio'], 'readwrite', (tx) => {
          tx.objectStore('audio').clear();
          tx.objectStore('vault').clear();
        })
      );
    } catch {
      throw new ListenError('设备存储未能清除，请清除此站点的本地数据。');
    }
  }

  async sync() {
    if (this.#syncing) return this.#syncing;
    const session = this.#authorized();
    const signal = this.#controller.signal;
    clearTimeout(this.#scheduled);
    this.#notify('syncing');
    this.#syncing = this.#refresh(signal, session)
      .catch(async (error) => {
        throw await this.#failure(error, signal, session.id);
      })
      .finally(() => {
        if (!signal.aborted) this.#syncing = null;
      });
    return this.#syncing;
  }

  async #edit(group, id, value) {
    const session = this.#authorized();
    const signal = this.#controller.signal;
    const before = this.#view[group][id];
    try {
      const next = await this.#persist(signal, session.id, (data) => {
        const pending = data.pending;
        const index = pending.findIndex((op) => op.group === group && op.id === id);
        const op = index >= 0 ? pending[index] : { group, id, before, forkId: crypto.randomUUID() };
        pending[index >= 0 ? index : pending.length] = { ...op, value, change: crypto.randomUUID() };
        return data;
      });
      this.#activate(next);
      this.#schedule();
    } catch (error) {
      throw await this.#failure(error, signal, session.id);
    }
  }

  async favorite(clipId, value) {
    requireValue(
      typeof value === 'boolean' && this.#authorized().catalog.clips.some((c) => c.id === clipId),
      '曲目或收藏状态无效。'
    );
    await this.#edit('favorites', clipId, value);
  }

  async mark({ id = crypto.randomUUID(), clipId, startMs, title, notes, deleted = false }) {
    const clip = this.#authorized().catalog.clips.find((c) => c.id === clipId);
    const previous = this.#view.markers[id];
    const row = checkedMarker({
      id,
      clipId,
      startMs,
      title: title ?? previous?.title ?? '时间标记',
      notes: notes ?? previous?.notes ?? '',
      deleted
    });
    requireValue(clip && startMs <= Math.round(clip.duration * 1000), '请检查标记时间、名称和笔记长度。');
    requireValue(!previous || previous.clipId === clipId, '时间标记不属于此曲目。');
    await this.#edit('markers', id, row);
    return row;
  }

  async audio(clip) {
    const session = this.#authorized();
    const signal = this.#controller.signal;
    const file = session.catalog.clips.find((c) => c.id === clip?.id)?.audio;
    requireValue(
      file &&
        file.path === clip.audio?.path &&
        file.sha256 === clip.audio?.sha256 &&
        file.bytes === clip.audio?.bytes,
      '曲目版本已变化，请同步后再播放。'
    );
    try {
      const box = await loadSession(this.#db);
      if (box?.data.id !== session.id) throw cancelled();
      const id = file.sha256;
      const cached = await read(this.#db, 'audio', id);
      let bytes,
        hit = false;
      if (cached) {
        try {
          const data = await decrypt(box.key, id, cached);
          if (await verified(data, file)) {
            bytes = data;
            hit = true;
          }
        } catch {
          /* Replace an unreadable cached object only with verified bytes. */
        }
      }
      this.#guard(signal);
      if (!bytes) {
        bytes = await request(session, file.path, { raw: true, signal });
        requireValue(await verified(bytes, file), '音频大小或校验值不符，未播放或缓存。请同步后重试。');
      }
      this.#guard(signal);
      if (file.bytes <= CACHE_BYTES) {
        const item = { ...(hit ? cached : await seal(box.key, id, bytes)), size: file.bytes };
        await serialize(async () => {
          // A logout in another tab must win even before its notification arrives.
          if ((await loadSession(this.#db))?.data.id !== session.id) throw cancelled();
          if (!signal.aborted) await cacheAudio(this.#db, id, item).catch(() => {});
        });
      }
      this.#guard(signal);
      this.#authorized();
      return new Blob([bytes], { type: 'audio/mpeg' });
    } catch (error) {
      throw await this.#failure(error, signal, session.id);
    }
  }
}
