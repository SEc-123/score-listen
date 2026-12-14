import { ListenStore } from './store.js';
import { MobilePlayer } from './player.js';

const $ = (id) => document.getElementById(id);
const paths = {
  settings: 'M4 6h6m4 0h6M4 12h2m4 0h10M4 18h10m4 0h2M10 4v4m-4 2v4m8 2v4',
  sync: 'M4 11a8 8 0 0 1 14-5l2 2m0-5v5h-5M20 13a8 8 0 0 1-14 5l-2-2m0 5v-5h5',
  library: 'M4 5v14m5-16v18m5-15v12m5-10v8',
  play: 'M7 4l13 8-13 8z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  previous: 'M5 5v14m14-14L8 12l11 7z',
  next: 'M19 5v14M5 5l11 7-11 7z',
  heart: 'M12 21C4 15 2 12 2 8.5c0-5.5 6.5-7.5 10-3 3.5-4.5 10-2.5 10 3C22 12 20 15 12 21Z',
  note: 'M12 4H5a2 2 0 0 0-2 2v13c0 1 .9 2 2 2h13a2 2 0 0 0 2-2v-7M18 3l3 3-10 10-4 1 1-4z',
  close: 'M6 6l12 12M6 18L18 6',
  down: 'M4 9l8 8 8-8',
  out: 'M8 16L20 4M12 4h8v8M18 14v6H4V6h6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  key: 'M14 14a6 6 0 1 0-4-4L3 17v4h4v-3h3v-2zM16 8h.5',
  list: 'M3 5h17M3 12h10M3 19h9m5-6v7l5-3.5z',
  order: 'M3 6h18M3 12h18M3 18h11m3-3 4 3-4 3',
  shuffle: 'M3 6h2c7 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3-1 4-3m5-6c1-2 2-3 4-3h3m-3-3 3 3-3 3',
  one: 'M3 12V8q0-3 3-3h12l-2-2m2 2-2 2M21 12v4q0 3-3 3H6l2 2m-2-2 2-2M11 11l2-2v6',
  wait: 'M20 13a8 8 0 1 1-9-9'
};
function icon(key) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[key]);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  if (['play', 'pause'].includes(key)) svg.style.fill = 'currentColor';
  if (key === 'wait') svg.classList.add('busy');
  svg.append(path);
  return svg;
}
for (const i of document.querySelectorAll('[data-icon]')) i.replaceWith(icon(i.dataset.icon));
const make = (type, cls, text = '') => {
  const el = document.createElement(type);
  el.className = cls;
  el.textContent = text;
  return el;
};
const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
function show(dialog) {
  if (!dialog.open) dialog.showModal();
}
function action(button, name, text) {
  button.replaceChildren(icon(name));
  button.setAttribute('aria-label', text);
  button.title = text;
}
for (const button of document.querySelectorAll('[data-close]'))
  button.onclick = () => button.closest('dialog').close();
let timer;
function toast(text) {
  const el = $('toast');
  (Array.from(document.querySelectorAll('dialog[open]')).at(-1) || document.body).append(el);
  el.textContent = text;
  el.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => {
    el.hidden = true;
  }, 3100);
}
const run = (fn) => async () => {
  try {
    await fn();
  } catch (e) {
    toast(e.message || '暂时无法完成，请重试。');
  }
};
const labels = { songs: '灵感库', stars: '我的收藏', marks: '灵感笔记' };
const syncText = {
  synced: '已同步',
  pending: '待同步',
  syncing: '同步中',
  offline: '离线',
  error: '同步异常',
  expired: '授权失效'
};
let tab = 'songs',
  facet = '',
  limit = 30,
  revision = null,
  catalog = [],
  genres = new Map(),
  list = [],
  editing = null;
const store = new ListenStore(update);
const player = new MobilePlayer({
  load: (c) => store.audio(c),
  onChange: playback,
  onTime: progress,
  canvas: $('wave')
});
const color = (c) =>
  ['#e3b786', '#8ecfb9', '#aab3e3', '#e2a3aa', '#cfb483', '#93bdcf'][parseInt(c.audio.sha256[0], 16) % 6];
const tags = (c) => [genres.get(c.genre), ...c.subgenres, ...c.moods].filter(Boolean).join(' · ');
const marks = () => Object.values(store.state.markers).filter((n) => !n.deleted);
function theme(name) {
  const skin = ['jade', 'amber', 'indigo'].includes(name) ? name : 'jade';
  document.documentElement.dataset.theme = skin;
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement)
    .getPropertyValue('--bg')
    .trim();
  for (const b of $('themes').children) b.setAttribute('aria-pressed', String(b.dataset.skin === skin));
  try {
    localStorage.setItem('quxu.theme.v1', skin);
  } catch {}
  player.redraw();
}
for (const b of $('themes').children) b.onclick = () => theme(b.dataset.skin);
try {
  theme(localStorage.getItem('quxu.theme.v1'));
} catch {
  theme('jade');
}
function stars(button, c) {
  const saved = !!store.state.favorites[c.id];
  action(button, 'heart', (saved ? '取消收藏' : '收藏') + '《' + c.title + '》');
  button.setAttribute('aria-pressed', String(saved));
  button.onclick = run(() => store.favorite(c.id, !store.state.favorites[c.id]));
}
const title = (c) => c.title.replace(/^曲序\s*·\s*/, '');
function row(c, fromQueue = false) {
  const el = make('div', 'entry');
  el.dataset.clip = c.id;
  const trigger = make('button', 'track'),
    record = make('span', 'record'),
    info = make('span', 'info');
  record.style.setProperty('--cover', color(c));
  trigger.setAttribute('aria-label', '试听《' + c.title + '》');
  info.append(make('strong', '', title(c)), make('small', '', tags(c)));
  trigger.append(record, info);
  trigger.onclick = () => {
    if (fromQueue) $('lineup').close();
    if (player.clip?.id === c.id) player.toggle();
    else player.play(c, fromQueue ? player.queue : list);
  };
  const heart = make('button', 'icon heart');
  stars(heart, c);
  el.append(trigger, make('time', '', clock(c.duration)), heart);
  return el;
}
function markRow(note) {
  const c = catalog.find((c) => c.id === note.clipId);
  if (!c) return document.createDocumentFragment();
  const el = make('div', 'mark-line'),
    jump = make('button', 'at', clock(note.startMs / 1000)),
    info = make('div', 'info');
  const text =
    note.title.startsWith('标记 ') || note.title === '时间标记'
      ? note.notes
      : [note.title, note.notes].filter(Boolean).join(' · ');
  info.append(make('p', '', text || '时间标记'), make('small', '', title(c)));
  const edit = make('button', 'icon');
  action(edit, 'note', '编辑笔记');
  edit.onclick = () => editMark(note);
  jump.onclick = () => {
    const t = note.startMs / 1000;
    if (player.clip?.id === c.id) {
      player.clearRange();
      player.seek(t);
      if (!player.wanted) player.toggle();
    } else player.play(c, catalog, t);
    openPlayer();
  };
  el.append(jump, info, edit);
  return el;
}
function filters() {
  const used = new Set(catalog.map((c) => c.genre));
  const scroll = $('genres').scrollLeft;
  const choices = [['', '全部'], ['recent', '最近听过'], ...[...genres].filter(([k]) => used.has(k))];
  if (!choices.some(([k]) => k === facet)) facet = '';
  $('genres').replaceChildren(
    ...choices.map(([k, label]) => {
      const b = make('button', '', label);
      b.setAttribute('aria-pressed', String(facet === k));
      b.onclick = () => {
        facet = k;
        limit = 30;
        renderList();
      };
      return b;
    })
  );
  $('genres').scrollLeft = scroll;
}
function renderList() {
  if (!revision) return;
  $('heading').textContent = labels[tab];
  filters();
  const q = $('query').value.trim().normalize('NFKC').toLowerCase();
  const all = marks(),
    byId = new Map(catalog.map((c) => [c.id, c]));
  const accepts = (c, note = '') =>
    c &&
    (!facet || (facet === 'recent' ? player.recent.includes(c.id) : c.genre === facet)) &&
    [c.title, tags(c), note].some((s) => s.normalize('NFKC').toLowerCase().includes(q));
  const isNotes = tab === 'marks';
  list = catalog.filter(
    (c) =>
      (tab !== 'stars' || store.state.favorites[c.id]) &&
      accepts(
        c,
        all
          .filter((n) => n.clipId === c.id)
          .map((n) => n.title + ' ' + n.notes)
          .join(' ')
      )
  );
  if (facet === 'recent') list.sort((a, b) => player.recent.indexOf(a.id) - player.recent.indexOf(b.id));
  const rows = isNotes
    ? all
        .filter((n) => accepts(byId.get(n.clipId), n.title + ' ' + n.notes))
        .sort((a, b) => (a.clipId === b.clipId ? a.startMs - b.startMs : 0))
    : list;
  $('shuffle').hidden = isNotes || !rows.length;
  $('count').textContent = rows.length + (isNotes ? ' 条' : ' 首');
  $('entries').replaceChildren(...rows.slice(0, limit).map((r) => (isNotes ? markRow(r) : row(r))));
  if (rows.length > limit) {
    const more = make('button', '', '显示更多');
    more.id = 'more';
    more.onclick = () => {
      limit += 30;
      renderList();
    };
    $('entries').append(more);
  }
  $('empty').textContent =
    q || facet
      ? '没有匹配的内容'
      : tab === 'stars'
        ? '还没有收藏'
        : isNotes
          ? '播放时点「记灵感」留下时间笔记。'
          : '曲库暂无作品';
  $('empty').hidden = !!rows.length;
  highlight();
}
function highlight() {
  for (const el of document.querySelectorAll('.entry')) {
    const active = el.dataset.clip === player.clip?.id;
    el.classList.toggle('current', active);
    el.querySelector('.record').replaceChildren(
      ...(active ? [icon(player.loading ? 'wait' : player.playing ? 'pause' : 'play')] : [])
    );
  }
}
function progress() {
  const t = player.position || 0,
    d = player.duration || 0,
    r = player.range;
  $('mini').querySelector('progress').value = d ? t / d : 0;
  $('time').textContent = clock(t);
  $('duration').textContent = clock(d);
  $('range').textContent = r
    ? 'A ' + clock(r.start) + ' — ' + (r.end == null ? '…' : 'B ' + clock(r.end))
    : '';
}
function playback() {
  const c = player.clip;
  $('mini').hidden = !c;
  if (!c || !revision) return;
  $('mini').querySelector('strong').textContent = title(c);
  $('mini').querySelector('small').textContent = player.error || (player.loading ? '正在读取音频…' : tags(c));
  $('song').textContent = title(c);
  $('tags').textContent = tags(c);
  for (const el of [$('mini'), document.querySelector('.sleeve')]) el.style.setProperty('--cover', color(c));
  $('playError').textContent = player.error;
  stars($('star'), c);
  for (const b of [$('miniPlay'), $('play')])
    action(
      b,
      player.loading ? 'wait' : player.playing ? 'pause' : 'play',
      player.loading ? '取消加载' : player.playing ? '暂停' : player.error ? '重试' : '播放'
    );
  action(
    $('mode'),
    player.mode === 'random' ? 'shuffle' : player.mode,
    { random: '随机播放', one: '单曲循环', order: '顺序播放' }[player.mode]
  );
  $('speed').textContent = player.speed + '×';
  const r = player.range;
  $('pointA').textContent = r ? '重设 A' : '设 A 点';
  $('pointB').textContent = r?.end != null ? '清除' : '设 B 点';
  $('pointB').disabled = !r;
  $('loop').disabled = r?.end == null;
  $('loop').setAttribute('aria-pressed', String(!!r?.looping));
  $('trackMarks').replaceChildren(
    ...marks()
      .filter((n) => n.clipId === c.id)
      .sort((a, b) => a.startMs - b.startMs)
      .map(markRow)
  );
  highlight();
  progress();
}
function openPlayer() {
  show($('player'));
  player.redraw();
}
$('openPlayer').onclick = openPlayer;
$('miniPlay').onclick = $('play').onclick = () => player.toggle();
$('miniNext').onclick = $('next').onclick = () => player.next();
$('prev').onclick = () => player.previous();
$('queue').onclick = () => {
  $('queued').replaceChildren(...player.queue.map((c) => row(c, true)));
  highlight();
  show($('lineup'));
  $('queued').querySelector('.current')?.scrollIntoView({ block: 'center' });
};
$('shuffle').onclick = () => {
  if (!list.length) return;
  player.setMode('random');
  player.play(list[Math.floor(Math.random() * list.length)], list);
};
$('mode').onclick = () => {
  player.setMode({ order: 'random', random: 'one', one: 'order' }[player.mode]);
  toast($('mode').title);
};
$('speed').onclick = () => {
  const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
  player.setSpeed(speeds[(speeds.indexOf(player.speed) + 1) % speeds.length]);
};
$('pointA').onclick = () => player.setRange(player.position, null);
$('pointB').onclick = () => {
  if (player.range?.end != null) return player.clearRange();
  if (player.position <= player.range.start + 0.08) return toast('B 点要在 A 点之后');
  player.setRange(player.range.start, player.position, true);
};
$('loop').onclick = () => player.setRange(player.range.start, player.range.end, !player.range.looping);
function editMark(note) {
  const c = catalog.find((x) => x.id === note.clipId);
  if (!c) return;
  editing = { ...note };
  $('memoTitle').textContent = note.id ? '编辑笔记' : '记录灵感';
  $('at').textContent = clock(note.startMs / 1000) + '　' + title(c);
  $('words').value = note.notes || '';
  $('discard').hidden = !note.id;
  show($('editor'));
  $('words').focus();
}
$('note').onclick = () =>
  editMark({
    clipId: player.clip.id,
    startMs: Math.round(Math.min(player.position, player.clip.duration) * 1000),
    title: '时间标记'
  });
async function commitMark(removing) {
  if (!editing || $('save').disabled) return;
  if (!removing && !$('words').value.trim()) return toast('请写下笔记内容');
  $('save').disabled = $('discard').disabled = true;
  try {
    await store.mark({ ...editing, notes: $('words').value.trim(), deleted: removing });
    $('editor').close();
    toast(removing ? '已删除' : '已保存时间笔记');
  } finally {
    $('save').disabled = $('discard').disabled = false;
  }
}
$('memo').onsubmit = (e) => {
  e.preventDefault();
  run(() => commitMark(false))();
};
$('discard').onclick = () => {
  if (confirm('删除这条时间笔记？')) run(() => commitMark(true))();
};
$('editor').onclose = () => {
  editing = null;
  $('words').value = '';
};
function go(id) {
  tab = id;
  facet = '';
  limit = 30;
  $('query').value = '';
  for (const b of document.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  renderList();
  window.scrollTo(0, 0);
}
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => go(b.dataset.tab);
$('query').oninput = () => {
  limit = 30;
  renderList();
};
function update() {
  const c = store.catalog;
  $('collection').hidden = $('dock').hidden = $('account').hidden = $('sync').hidden = !c;
  $('locked').hidden = !!c;
  if (!c) {
    if (revision) {
      revision = null;
      catalog = [];
      list = [];
      genres.clear();
      player.clearHistory();
      for (const d of document.querySelectorAll('dialog[open]')) d.close();
      for (const id of [
        'genres',
        'entries',
        'trackMarks',
        'queued',
        'song',
        'tags',
        'at',
        'details',
        'playError'
      ])
        $(id).replaceChildren();
      $('query').value = $('words').value = '';
      for (const el of $('mini').querySelectorAll('strong,small')) el.textContent = '';
      $('star').removeAttribute('aria-label');
      $('star').title = '';
      $('star').onclick = null;
    }
    $('lockMessage').textContent =
      store.error ||
      (store.status === 'syncing' ? '正在核验设备…' : '连接后，即可听歌、收藏旋律和记录时间笔记。');
    $('unlock').hidden = store.status === 'syncing';
    $('reconnect').hidden = !store.error;
    return;
  }
  const status = store.status;
  $('sync').querySelector('span').textContent = syncText[status] || '同步';
  $('sync').dataset.alert = String(['error', 'pending', 'offline'].includes(status));
  $('details').textContent =
    store.error ||
    (store.pendingCount
      ? store.pendingCount + ' 项更改待上传'
      : (syncText[status] || '') + ' · ' + c.clips.length + ' 首');
  if (store.state.conflicts.length) $('details').textContent += ' · 同时编辑的笔记已保留副本';
  if (c !== revision) {
    const first = !revision;
    revision = c;
    catalog = c.clips;
    genres = new Map(c.genres.map((g) => [g.id, g.label]));
    player.restore(catalog);
    if (first) go('songs');
    else renderList();
    if ($('lineup').open) $('queued').replaceChildren(...player.queue.map((x) => row(x, true)));
    playback();
  }
}
$('settings').onclick = () => show($('prefs'));
$('unlock').onclick = () => {
  $('authError').textContent = '';
  show($('connect'));
};
$('connect').onclose = () => {
  $('token').value = '';
};
$('auth').onsubmit = async (e) => {
  e.preventDefault();
  if ($('submit').disabled) return;
  const connection = store.connect($('token').value.trim());
  $('token').value = '';
  $('submit').disabled = true;
  $('submit').textContent = '正在连接…';
  $('authError').textContent = '';
  try {
    await connection;
    $('connect').close();
  } catch (e) {
    $('authError').textContent = e.message;
  } finally {
    $('submit').disabled = false;
    $('submit').textContent = '连接并记住此设备';
  }
};
$('logout').onclick = run(async () => {
  if (store.pendingCount && !confirm('尚有未上传的修改。退出会清除本机待传记录，仍要退出？')) return;
  await store.logout();
  $('prefs').close();
});
$('sync').onclick = $('refresh').onclick = run(async () => {
  await store.sync();
  toast('已同步');
});
$('reconnect').onclick = run(() => store.restore());
const poll = () => {
  if (revision && !document.hidden && navigator.onLine) store.sync().catch(() => {});
};
setInterval(poll, 60000);
document.addEventListener('visibilitychange', poll);
if (self === top) {
  store
    .restore()
    .then(update)
    .catch(() => {
      $('lockMessage').textContent = '请启用设备存储再重试。';
      $('unlock').hidden = false;
    });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
} else $('lockMessage').textContent = '请在独立的浏览器页面打开曲序。';
