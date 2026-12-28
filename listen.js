import { createCollections } from './collections.js';
import { ListenStore } from './store.js';
import { MobilePlayer } from './player.js';
import { ParticleVisualizer } from './visualizer.js';
import { createPanels } from './motion.js';

const $ = (id) => document.getElementById(id);
const paths = {
  spectrum: 'M3 10v4m3-7v10m3-14v18m3-14v10m3-7v4m3-9v14m3-10v6',
  repeat: 'M3 12V8q0-3 3-3h12l-2-2m2 2-2 2M21 12v4q0 3-3 3H6l2 2m-2-2 2-2',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM8 3v4m8-4v4M3 10h18M12 13v5m-2.5-2.5h5',
  albums: 'M4 8h16v13H4zM6 5h12M9 2h6m-2 14V11l3 1m-3 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  collect: 'M3 5h18M3 11h10M3 17h7m7-4v8m-4-4h8',
  settings: 'M4 6h6m4 0h6M4 12h2m4 0h10M4 18h10m4 0h2M10 4v4m-4 2v4m8 2v4',
  eq: 'M4 4v7m0 5v4M12 4v2m0 5v9M20 4v9m0 5v2M2 13.5h4M10 8.5h4M18 15.5h4',
  sync: 'M4 11a8 8 0 0 1 14-5l2 2m0-5v5h-5M20 13a8 8 0 0 1-14 5l-2-2m0 5v-5h5',
  library: 'M4 5v14m5-16v18m5-15v12m5-10v8',
  disc: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 8l1-1m6 10 1-1',
  play: 'M7 4l13 8-13 8z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  previous: 'M5 5v14m14-14L8 12l11 7z',
  next: 'M19 5v14M5 5l11 7-11 7z',
  rewind: 'M9 1.8 5 5l4 3.2M5 5h7a8.4 8.4 0 1 1-8.3 7',
  forward: 'M15 1.8 19 5l-4 3.2M19 5h-7a8.4 8.4 0 1 0 8.3 7',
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
const panels = createPanels();
function action(button, name, text) {
  button.replaceChildren(icon(name));
  button.setAttribute('aria-label', text);
  button.title = text;
}
for (const button of document.querySelectorAll('[data-close]'))
  button.onclick = () => panels.dismiss(button.closest('dialog'));
let timer;
function toast(text) {
  const el = $('toast');
  (panels.top() || document.body).append(el);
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
// Prevent repeated commits while keeping sub-200 ms operations free of spinners.
async function pending(button, operation) {
  if (button.disabled) return;
  button.disabled = true;
  const delay = setTimeout(() => button.setAttribute('aria-busy','true'), 200);
  try {
    await operation();
  } finally {
    clearTimeout(delay);
    button.removeAttribute('aria-busy');
    button.disabled = false;
  }
}
const labels = { songs: '灵感库', finished: '成品库', stars: '我的收藏', marks: '灵感笔记' };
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
  listening = '',
  added = false,
  limit = 30,
  revision = null,
  catalog = [],
  finished = [],
  genres = new Map(),
  list = [],
  editing = null;
const store = new ListenStore(update);
const player = new MobilePlayer({
  load: (c) => store.audio(c),
  onChange: playback,
  onHistory: historyChange,
  onTime: progress,
  canvas: $('wave')
});
function setupVisualizer() {
  const toggle = $('visualizer-toggle');
  const canvas = $('spectrum');
  if (!toggle || !canvas) return;
  const key = 'quxu.mobile.visualizer';
  const display = new ParticleVisualizer(canvas);
  let enabled = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null) enabled = saved === 'on';
  } catch {}
  let lastFrame = 0;
  function updateVisibility() {
    toggle.hidden = !player.eq?.available;
    canvas.hidden = !enabled || toggle.hidden;
    toggle.setAttribute('aria-pressed', String(!canvas.hidden));
    const visible = !canvas.hidden && $('player').open;
    player.eq?.monitor(visible);
    if (visible) display.draw(player.eq.spectrum());
  }
  toggle.onclick = () => {
    enabled = !enabled;
    try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch {}
    updateVisibility();
  };
  player.onFrame = (now) => {
    if (!player.eq.visualizing || now - lastFrame < 32 || document.hidden || panels.top() !== $('player')) return;
    lastFrame = now;
    display.draw(player.eq.spectrum(), now);
  };
  $('player').addEventListener('close', updateVisibility);
  updateVisibility();
  return updateVisibility;
}
const showSpectrum = setupVisualizer();

function setupEqualizer(eq) {
  const panel = $('equalizer');
  const triggers = document.querySelectorAll('.open-eq');
  const modes = [
    { id: 'flat', label: '原声' },
    { id: 'auto', label: '自动均衡' },
    { id: 'custom', label: '手动调节' }
  ];
  const presets = [...modes, ...eq.presets.filter((preset) => preset.id !== 'flat')];
  function showSpace(space) {
    $('eqToneTab').setAttribute('aria-pressed', String(!space));
    $('eqSpaceTab').setAttribute('aria-pressed', String(space));
    $('eqPresets').hidden = space;
    $('eqSpace').hidden = !space;
    panel.scrollTop = 0;
  }
  $('eqToneTab').onclick = () => showSpace(false);
  $('eqSpaceTab').onclick = () => showSpace(true);
  for (const trigger of triggers) {
    trigger.onclick = () => {
      showSpace(false);
      panels.show(panel);
    };
  }
  const buttons = [];
  function addPresets(container, rows) {
    for (const { id, label } of rows) {
      const button = make('button', '', label);
      button.dataset.preset = id;
      button.onclick = () => eq.select(id);
      container.append(button);
      buttons.push(button);
    }
  }
  addPresets($('eqModes'), modes);
  const groups = new Map([['听感', []], ['人声与乐器', []], ['曲风', []]]);
  for (const item of eq.presets) {
    if (item.id === 'flat') continue;
    if (['bass', 'treble', 'clear', 'soft', 'warm', 'night', 'lofi'].includes(item.id))
      groups.get('听感').push(item);
    else if (['vocal', 'female', 'male', 'gospel', 'acoustic', 'piano', 'strings', 'drums'].includes(item.id))
      groups.get('人声与乐器').push(item);
    else groups.get('曲风').push(item);
  }
  for (const [label, items] of groups) {
    $('eqStyles').append(make('h3', '', label));
    addPresets($('eqStyles'), items);
  }
  const scenes = eq.scenes.map(({ id, label }) => {
    const button = make('button', '', label);
    button.dataset.scene = id;
    button.onclick = () => eq.setScene(id);
    $('eqScenes').append(button);
    return button;
  });
  $('eqAmount').oninput = () => eq.setAmount($('eqAmount').valueAsNumber);
  const sliders = eq.bands.map((hz, index) => {
    const band = make('label', 'eq-band');
    const level = make('span', 'eq-level');
    const rail = make('span', 'eq-rail');
    const slider = make('input', '');
    Object.assign(slider, { type: 'range', min: '-12', max: '12', step: '1' });
    slider.setAttribute('aria-label', hz + ' Hz');
    slider.setAttribute('aria-orientation', 'vertical');
    slider.oninput = () => eq.setBand(index, slider.valueAsNumber);
    rail.append(slider);
    band.append(level, rail, make('span', '', hz >= 1000 ? hz / 1000 + 'k' : hz));
    $('eqBands').append(band);
    return { slider, level, rail };
  });
  $('eqToggle').onclick = () => eq.setEnabled(!eq.enabled);
  $('eqReset').onclick = () => eq.reset();
  function sync() {
    const name = eq.preset === 'auto'
      ? '自动 · ' + eq.autoLabel
      : presets.find((item) => item.id === eq.preset).label;
    const scene = eq.scenes.find((item) => item.id === eq.scene);
    const spatial = eq.scene !== 'off' && eq.amount > 0;
    const active = eq.needsGraph;
    for (const button of triggers) {
      button.dataset.active = String(active);
      button.title = 'EQ · ' + (active ? name + (spatial ? ' · ' + scene.label : '') : '原声');
    }
    $('eqName').textContent = name;
    $('eqSceneName').textContent = scene.label;
    if ($('eqDescription').textContent !== scene.description) $('eqDescription').textContent = scene.description;
    $('eqAmount').disabled = !eq.available || eq.scene === 'off';
    $('eqAmount').value = eq.amount;
    $('eqAmount').setAttribute('aria-valuetext', eq.amount + '%');
    $('eqPercent').value = eq.amount + '%';
    $('eqStatus').textContent = eq.error || '';
    $('eqToggle').setAttribute('aria-checked', String(eq.enabled));
    $('eqToggle').disabled = $('eqReset').disabled = !eq.available;
    $('eqMode').textContent = eq.enabled ? '开启' : '关闭';
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(eq.preset === button.dataset.preset));
      button.disabled = !eq.available;
    }
    for (const button of scenes) {
      button.setAttribute('aria-pressed', String(eq.scene === button.dataset.scene));
      button.disabled = !eq.available;
    }
    sliders.forEach(({ slider, level, rail }, index) => {
      const gain = eq.gains[index];
      slider.disabled = !eq.available;
      slider.value = gain;
      level.textContent = (gain > 0 ? '+' : '') + gain;
      slider.setAttribute('aria-valuetext', level.textContent + ' dB');
      rail.style.setProperty('--gain', String(gain));
    });
  }
  eq.onChange = sync;
  sync();
}
// Installed players can briefly have a mix of old and new shell files while updating.
if ($('equalizer') && player.eq?.scenes) setupEqualizer(player.eq);
else for (const button of document.querySelectorAll('.open-eq')) button.hidden = true;
const openCollections = createCollections({
  panels,
  clips: () => catalog,
  decorateTitle: (node, id) => {
    node.dataset.listeningId = id;
    listeningState(node, id);
  },
  read: () => store.state.collections || {},
  write: async (changes) => {
    await store.changeCollections(changes);
    return store.state.collections;
  },
  play: (song, queue) => {
    player.clearRange();
    player.play(song, queue);
  }
});
$('collections').onclick = () => openCollections();
$('collect').onclick = () => player.clip && openCollections([player.clip.id]);

const isFinished = (c) => finished.some((item) => item.id === c.id);
const tags = (c) => isFinished(c)
  ? c.version || ''
  : [genres.get(c.genre), ...c.subgenres, ...c.moods].filter(Boolean).join(' · ');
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
const savingStars = new Set();
function stars(button, c) {
  const saved = !!store.state.favorites[c.id];
  action(button, 'heart', (saved ? '取消收藏' : '收藏') + '《' + c.title + '》');
  button.setAttribute('aria-pressed', String(saved));
  button.onclick = run(() => pending(button, async () => {
    if (savingStars.has(c.id)) return;
    savingStars.add(c.id);
    try { await store.favorite(c.id, !store.state.favorites[c.id]); }
    finally { savingStars.delete(c.id); }
  }));
}
const title = (c) => c.title.replace(/^曲序\s*·\s*/, '');
const week = 7 * 24 * 60 * 60 * 1000;
const recentAdditions = new Map();
let additionsTimer;
function refreshAdditions() {
  clearTimeout(additionsTimer);
  recentAdditions.clear();
  const now = Date.now();
  let next = Infinity;
  for (const c of catalog) {
    const t = typeof c.created === 'string' ? Date.parse(c.created) : NaN;
    if (!Number.isFinite(t) || now - t >= week) continue;
    if (t <= now) recentAdditions.set(c.id, t);
    next = Math.min(next, t > now ? t : t + week);
  }
  // A playlist can stay open as a home-screen app for days.
  if (next < Infinity) additionsTimer = setTimeout(() => {
    refreshAdditions();
    renderList();
  }, Math.min(next - now, week));
}
function listeningState(el, id) {
  const heard = player.listened.has(id);
  el.classList.toggle('listened', heard);
  if (el.closest('.qc') || el.matches('.qc-link, .qc-choice span'))
    el.classList.toggle('recent-addition', recentAdditions.has(id));
  const control = el.querySelector('.listen-state');
  if (!control) return;
  const name = control.dataset.title;
  control.querySelector('span').textContent = heard ? '听过' : '没听过';
  control.title = '标为' + (heard ? '没听过' : '听过');
  control.setAttribute('aria-label', '将《' + name + '》' + control.title);
  control.setAttribute('aria-pressed', String(heard));
  el.querySelector('.track').setAttribute('aria-description',
    (recentAdditions.has(id) ? '最近添加，' : '') + (heard ? '听过' : '没听过'));
}
function historyChange(id) {
  if (!revision) return;
  if (listening || facet === 'recent') renderList();
  for (const row of document.querySelectorAll('[data-listening-id]')) {
    if (!id || id === row.dataset.listeningId) listeningState(row, row.dataset.listeningId);
  }
}
// Long press invokes the same picker as the adjacent add button. Leave the
// browser in charge of scrolling, and never toggle playback on release.
let hold;
function clearHold() {
  clearTimeout(hold?.timer);
  hold = null;
}
window.addEventListener('blur',clearHold);
window.addEventListener('pointerdown',clearHold,true);
document.addEventListener('visibilitychange',clearHold);
function holdForCollection(trigger, add) {
  let ignoreClick = false;
  trigger.oncontextmenu = e => { if (hold || ignoreClick) e.preventDefault(); };
  trigger.onpointerdown = e => {
    ignoreClick = false;
    if (e.pointerType !== 'touch' || !e.isPrimary) return;
    hold = {x:e.clientX,y:e.clientY,timer:setTimeout(() => {
      clearHold();
      if (!trigger.isConnected) return;
      ignoreClick = true;
      add.click();
    },480)};
  };
  trigger.onpointermove = e => {
    if (hold && Math.hypot(e.clientX-hold.x,e.clientY-hold.y) >= 8) clearHold();
  };
  trigger.onpointerup = trigger.onpointercancel = trigger.onlostpointercapture = clearHold;
  trigger.addEventListener('click',e => {
    if (!ignoreClick || !e.detail) return;
    ignoreClick = false;
    e.preventDefault();
    e.stopImmediatePropagation();
  },true);
}
function row(c, index, fromQueue = false) {
  const el = make('div', 'entry');
  el.dataset.listeningId = el.dataset.clip = c.id;
  const trigger = make('button', 'track'),
    number = make('span', 'track-index', String(index + 1).padStart(2, '0')),
    info = make('span', 'info');
  number.setAttribute('aria-hidden', 'true');
  number.dataset.index = number.textContent;
  trigger.setAttribute('aria-label', '试听《' + c.title + '》');
  const meta = make('small', '');
  if (recentAdditions.has(c.id)) meta.append(make('span', 'new-track', '最近添加'));
  meta.append(tags(c));
  info.append(make('strong', '', title(c)));
  if (meta.textContent) info.append(meta);
  trigger.append(number, info);
  trigger.onclick = () => {
    if (fromQueue) panels.dismiss($('lineup'));
    if (player.clip?.id === c.id) player.toggle();
    else player.play(c, fromQueue ? player.queue : list);
  };
  if (isFinished(c)) {
    el.classList.add('finished-entry');
    el.append(trigger, make('time', 'finished-time', clock(c.duration)));
    listeningState(el, c.id);
    return el;
  }
  const heart = make('button', 'icon heart');
  stars(heart, c);
  const add = make('button', 'icon');
  action(add, 'collect', '加入选集《' + c.title + '》');
  add.setAttribute('aria-haspopup', 'dialog');
  add.onclick = () => openCollections([c.id]);
  holdForCollection(trigger, add);
  const status = make('button', 'listen-state');
  status.dataset.title = c.title;
  status.append(make('time', '', clock(c.duration)), make('span'));
  status.onclick = () => {
    const next = !player.listened.has(c.id);
    player.markListened(c.id, next);
    toast('已标为「' + (next ? '听过' : '没听过') + '」');
  };
  el.append(trigger, status, heart, add);
  listeningState(el, c.id);
  return el;
}
function noteTime(note) {
  const at = (ms) => clock(ms / 1000) + (ms % 1000 ? '.' + String(ms % 1000).padStart(3, '0').replace(/0+$/, '') : '');
  return note.endMs == null ? clock(note.startMs / 1000) : at(note.startMs) + ' – ' + at(note.endMs);
}
function markRow(note) {
  const c = catalog.find((c) => c.id === note.clipId);
  if (!c) return document.createDocumentFragment();
  const el = make('div', 'mark-line'),
    jump = make('button', 'at', noteTime(note)),
    info = make('div', 'info');
  const text =
    note.title.startsWith('标记 ') || note.title === '时间标记'
      ? note.notes
      : [note.title, note.notes].filter(Boolean).join(' · ');
  const source = make('small', 'note-source', title(c));
  source.dataset.listeningId = c.id;
  listeningState(source, c.id);
  if (recentAdditions.has(c.id)) source.prepend(make('span', 'new-track', '最近添加'));
  info.append(make('p', '', text || '时间标记'), source);
  const edit = make('button', 'icon');
  action(edit, 'note', '编辑笔记');
  edit.onclick = () => editMark(note);
  if (note.endMs != null) {
    jump.classList.add('interval');
    jump.setAttribute('aria-label', '循环试听 ' + noteTime(note));
  }
  jump.onclick = () => {
    const t = note.startMs / 1000;
    if (player.clip?.id !== c.id) player.play(c, catalog, t);
    if (note.endMs != null) {
      player.setRange(t, note.endMs / 1000, true);
    } else {
      player.clearRange();
      player.seek(t);
    }
    if (!player.wanted) player.toggle();
    openPlayer(false, true);
  };
  el.append(jump, info, edit);
  return el;
}
function filters() {
  $('added').setAttribute('aria-pressed', String(added));
  for (const b of $('listening').children) b.setAttribute('aria-pressed', String(listening === b.dataset.listening));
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
        if (k === 'recent' && listening === 'unheard') listening = '';
        limit = 30;
        renderList();
        const current = $('genres').querySelector('[aria-pressed=true]');
        current?.focus({preventScroll:true});
        current?.scrollIntoView({block:'nearest', inline:'nearest'});
      };
      return b;
    })
  );
  $('genres').scrollLeft = scroll;
}
$('added').onclick = () => {
  added = !added;
  limit = 30;
  renderList();
};
for (const b of $('listening').children) b.onclick = () => {
  listening = b.dataset.listening;
  if (listening === 'unheard' && facet === 'recent') facet = '';
  limit = 30;
  renderList();
};
function renderList() {
  if (!revision) return;
  $('heading').textContent = labels[tab];
  const inFinished = tab === 'finished', isNotes = tab === 'marks';
  $('inspirationFilters').hidden = $('genres').hidden = inFinished;
  $('query').placeholder = inFinished ? '搜索歌名或版本' : '搜索曲名、风格、情绪或笔记';
  if (!inFinished) filters();
  const q = $('query').value.trim().normalize('NFKC').toLowerCase();
  const all = inFinished ? [] : marks(),
    byId = new Map(catalog.map((c) => [c.id, c])),
    notes = new Map();
  if (q) {
    for (const n of all) {
      if (!notes.has(n.clipId)) notes.set(n.clipId, []);
      notes.get(n.clipId).push(n.title, n.notes);
    }
  }
  const matches = (fields) => fields.some((s) => s.normalize('NFKC').toLowerCase().includes(q));
  const accepts = (c, note = '') =>
    c &&
    (!added || recentAdditions.has(c.id)) &&
    (!listening || (listening === 'heard') === player.listened.has(c.id)) &&
    (!facet || (facet === 'recent' ? player.listened.has(c.id) && player.recent.includes(c.id) : c.genre === facet)) &&
    matches([c.title, tags(c), note]);
  if (inFinished) list = finished.filter((c) => matches([c.title, tags(c)]));
  else {
    list = catalog.filter(
      (c) =>
        (tab !== 'stars' || store.state.favorites[c.id]) &&
        accepts(c, notes.get(c.id)?.join(' '))
    );
    if (facet === 'recent') list.sort((a, b) => player.recent.indexOf(a.id) - player.recent.indexOf(b.id));
    else if (added) list.sort((a, b) => recentAdditions.get(b.id) - recentAdditions.get(a.id));
  }
  const rows = isNotes
    ? all
        .filter((n) => accepts(byId.get(n.clipId), n.title + ' ' + n.notes))
        .sort((a, b) => (a.clipId === b.clipId ? a.startMs - b.startMs : 0))
    : list;
  $('shuffle').hidden = isNotes || !rows.length;
  $('count').textContent = rows.length + (isNotes ? ' 条' : ' 首');
  const elements = rows.slice(0, limit).map((r, i) => (isNotes ? markRow(r) : row(r, i)));
  $('entries').replaceChildren(...elements);
  if (rows.length > limit) {
    const more = make('button', '', '显示更多');
    more.id = 'more';
    more.onclick = () => {
      const first = limit;
      limit += 30;
      renderList();
      $('entries').children[first]?.querySelector('button')?.focus();
    };
    $('entries').append(more);
  }
  const filtered = q || (!inFinished && (facet || added || listening));
  $('empty').textContent =
    filtered
      ? added && !recentAdditions.size ? '过去 7 天没有新添加的曲目' : '没有匹配的内容'
      : tab === 'stars'
        ? '还没有收藏'
        : isNotes
          ? '播放时点「记灵感」留下时间笔记。'
          : inFinished ? '还没有同步的成品音频' : '曲库暂无作品';
  $('empty').hidden = !!rows.length;
  $('clearFilters').hidden = !!rows.length || !filtered;
  highlight();
}
function highlight() {
  for (const el of document.querySelectorAll('.entry')) {
    const active = el.dataset.clip === player.clip?.id;
    el.classList.toggle('current', active);
    const track = el.querySelector('.track');
    if (active) track.setAttribute('aria-current', 'true');
    else track.removeAttribute('aria-current');
    const number = el.querySelector('.track-index');
    const state = active
      ? (player.loading ? 'wait' : player.playing ? 'pause' : 'play')
      : (el.classList.contains('finished-entry') ? 'play' : '');
    if (number.dataset.state === state || (!state && !number.dataset.state)) continue;
    number.dataset.state = state;
    number.replaceChildren(state ? icon(state) : number.dataset.index);
  }
}
let shownSecond;
const rangeTime = t => {
  const ticks = Math.round(t * 100);
  return clock(ticks / 100) + '.' + String(ticks % 100).padStart(2, '0');
};
function progress() {
  const t = player.position || 0,
    d = player.duration || 0,
    r = player.range;
  $('mini').querySelector('progress').value = d ? t / d : 0;
  const next = Math.floor(t) + ':' + d;
  if (shownSecond !== next) {
    shownSecond = next;
    $('time').textContent = clock(t);
    $('duration').textContent = clock(d);
    if (!player.error && !player.loading) $('mini').querySelector('small').textContent = clock(t) + ' / ' + clock(d);
  }
  const text = r ? 'A ' + rangeTime(r.start) + ' — ' + (r.end == null ? '…' : 'B ' + rangeTime(r.end)) : '';
  if ($('range').textContent !== text) $('range').textContent = text;
}
let markRevision, markClip;
function showMarks(c) {
  if (markRevision === revision && markClip === c) return;
  markRevision = revision;
  markClip = c;
  const notes = isFinished(c) ? [] : marks().filter(n => n.clipId === c.id).sort((a,b) => a.startMs - b.startMs);
  $('pins').replaceChildren(...notes.map(n => {
    const pin = make('i');
    const percent = value => Math.min(100, 100 * value / (1000 * c.duration));
    pin.style.left = percent(n.startMs) + '%';
    if (n.endMs) pin.style.width = (percent(n.endMs) - percent(n.startMs)) + '%';
    return pin;
  }));
  $('markCount').textContent = notes.length ? String(notes.length) : '';
  $('trackMarks').replaceChildren(...(notes.length ? notes.map(markRow) :
    [make('p', 'no-marks', '拖动波形可循环选段，点「记灵感」保存时间和想法。')]));
}
function playback() {
  const c = player.clip;
  $('mini').hidden = !c;
  if (!c || !revision) return;
  if (shownSong !== c.id) {
    shownSong = c.id;
    savedScroll = $('player').scrollTop = 0;
  }
  $('mini').querySelector('strong').textContent = title(c);
  for (const el of [$('mini').querySelector('strong'), $('song')]) {
    el.dataset.listeningId = c.id;
    listeningState(el, c.id);
  }
  shownSecond = null;
  $('mini').querySelector('small').textContent = player.error || (player.loading ? '正在读取音频…' : '');
  $('song').textContent = title(c);
  $('tags').textContent = tags(c);
  $('playState').textContent = player.error ? '播放失败' : player.loading ? '正在加载' : player.playing ? '正在播放' : '已暂停';
  const index = player.queue.findIndex(item => item.id === c.id);
  $('queueIndex').textContent = index < 0 ? '' : (index + 1) + ' / ' + player.queue.length;
  $('playError').textContent = player.error;
  const inFinished = isFinished(c);
  for (const id of ['quickNote', 'note', 'songNotes', 'collect', 'star']) $(id).hidden = inFinished;
  if (!inFinished) stars($('star'), c);
  for (const b of [$('miniPlay'), $('play')])
    action(
      b,
      player.loading ? 'wait' : player.playing ? 'pause' : 'play',
      player.loading ? '取消加载' : player.playing ? '暂停' : player.error ? '重试' : '播放'
    );
  action(
    $('mode'),
    { random: 'shuffle', list: 'repeat', one: 'one', order: 'order' }[player.mode],
    { random: '随机播放', one: '单曲循环', list: '列表循环', order: '顺序播放' }[player.mode]
  );
  $('mode').append($('mode').title);
  $('speed').value = String(player.speed);
  const r = player.range;
  $('pointA').textContent = r ? '重设 A' : '设 A 点';
  $('pointB').textContent = r?.end != null ? '清除' : '设 B 点';
  $('pointB').disabled = !r;
  $('loop').disabled = r?.end == null;
  $('loop').setAttribute('aria-pressed', String(!!r?.looping));
  showMarks(c);
  highlight();
  progress();
}
let shownSong, savedScroll = 0;
function openPlayer(dragging = false, fromNote = false) {
  const dialog = $('player');
  panels.show(dialog, {
    anchor: $('mini'),
    trigger: fromNote ? undefined : $('openPlayer'),
    dragging,
    beforeClose: () => { savedScroll = dialog.scrollTop; }
  });
  dialog.scrollTop = fromNote ? 0 : savedScroll;
  showSpectrum?.();
  player.redraw();
}
panels.onPull(openPlayer);
$('openPlayer').onclick = () => openPlayer();
$('miniPlay').onclick = $('play').onclick = () => player.toggle();
$('miniNext').onclick = $('next').onclick = () => player.next();
$('prev').onclick = () => player.previous();
$('rewind').onclick = () => player.seek(player.position - 5);
$('forward').onclick = () => player.seek(player.position + 5);
$('queue').onclick = () => {
  $('queued').replaceChildren(...player.queue.map((c, i) => row(c, i, true)));
  highlight();
  panels.show($('lineup'));
  $('queued').querySelector('.current')?.scrollIntoView({ block: 'center' });
};
$('shuffle').onclick = () => {
  if (!list.length) return;
  player.setMode('random');
  player.play(list[Math.floor(Math.random() * list.length)], list);
};
$('mode').onclick = () => {
  player.setMode({ order: 'random', random: 'one', one: 'list', list: 'order' }[player.mode]);
};
$('speed').onchange = () => player.setSpeed(Number($('speed').value));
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
  $('at').textContent = (note.endMs == null ? '' : '循环区间 ') + noteTime(note) + '　' + title(c);
  $('words').value = note.notes || '';
  $('discard').hidden = !note.id;
  panels.show($('editor'), {canDismiss: () => !$('save').disabled &&
    (!dirtyNote() || confirm('放弃尚未保存的笔记修改？'))});
  $('words').focus();
}
$('quickNote').onclick = $('note').onclick = () => {
  const { clip, range } = player;
  if (!clip || isFinished(clip)) return;
  const ms = (time) => Math.round(Math.min(time, clip.duration) * 1000);
  const hasRange = range?.end != null && ms(range.end) - ms(range.start) >= 80;
  editMark({
    clipId: clip.id,
    startMs: ms(hasRange ? range.start : player.position),
    ...(hasRange ? { endMs: ms(range.end) } : {}),
    title: '时间标记'
  });
};
async function commitMark(removing) {
  if (!editing || $('save').disabled) return;
  if (!removing && !$('words').value.trim()) return toast('请写下笔记内容');
  await pending($('save'), async () => {
    $('discard').disabled = $('words').readOnly = true;
    try {
      await store.mark({ ...editing, notes: $('words').value.trim(), deleted: removing });
      panels.dismiss($('editor'), {force:true});
      toast(removing ? '已删除' : '已在本机保存笔记');
    } finally {
      $('discard').disabled = $('words').readOnly = false;
    }
  });
}
$('memo').onsubmit = (e) => {
  e.preventDefault();
  run(() => commitMark(false))();
};
$('discard').onclick = () => {
  if (confirm('删除这条时间笔记？')) run(() => commitMark(true))();
};
const dirtyNote = () => editing && $('words').value !== (editing.notes || '');
window.addEventListener('beforeunload', event => {
  if ($('editor').open && dirtyNote()) {
    event.preventDefault();
    event.returnValue = '';
  }
});
$('editor').onclose = () => {
  editing = null;
  $('words').value = '';
};
// Keep browse positions in this tab only. They may include private search terms.
const browse = new Map();
function go(id, reset = false) {
  const direction = Object.keys(labels).indexOf(id) - Object.keys(labels).indexOf(tab);
  if (!reset && id !== tab) browse.set(tab, {
    q: $('query').value, facet, added, listening, limit, y: window.scrollY, x: $('genres').scrollLeft
  });
  const previous = !reset && id !== tab ? browse.get(id) : null;
  tab = id;
  facet = previous?.facet ?? '';
  added = previous?.added ?? false;
  listening = previous?.listening ?? '';
  limit = previous?.limit ?? 30;
  $('query').value = previous?.q ?? '';
  for (const b of document.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  renderList();
  $('genres').scrollLeft = previous?.x ?? 0;
  window.scrollTo(0, previous?.y ?? 0);
  if (direction && !reset && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const list = $('entries');
    list.getAnimations().forEach(a => a.cancel());
    list.animate([
      {transform:'translateX(' + Math.sign(direction)*12 + 'px)',opacity:.65},
      {transform:'none',opacity:1}
    ], {duration:220,easing:'cubic-bezier(.2,.7,.2,1)'});
  }
}
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => go(b.dataset.tab);
$('query').oninput = () => {
  limit = 30;
  renderList();
};
$('clearFilters').onclick = () => {
  go(tab, true);
  $('query').focus();
};
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--dock', $('dock').offsetHeight + 'px');
}).observe($('dock'));
function update() {
  const c = store.catalog;
  $('collection').hidden = $('dock').hidden = $('account').hidden = $('sync').hidden = !c;
  $('locked').hidden = !!c;
  if (!c) {
    if (revision) {
      revision = markRevision = markClip = null;
      browse.clear();
      catalog = [];
      finished = [];
      refreshAdditions();
      list = [];
      genres.clear();
      player.clearHistory();
      panels.clear();
      shownSong = undefined;
      savedScroll = 0;
      for (const id of [
        'genres',
        'entries',
        'trackMarks',
        'markCount',
        'pins',
        'playState',
        'queueIndex',
        'queued',
        'song',
        'tags',
        'at',
        'details',
        'playError'
      ])
        $(id).replaceChildren();
      $('query').value = $('words').value = '';
      for (const el of [$('mini').querySelector('strong'), $('song')]) {
        delete el.dataset.listeningId;
        el.classList.remove('listened');
      }
      for (const el of $('mini').querySelectorAll('strong,small')) el.textContent = '';
      $('star').removeAttribute('aria-label');
      $('star').title = '';
      $('star').onclick = null;
    }
    $('lockMessage').textContent =
      store.error ||
      (store.status === 'syncing' ? '正在核验设备…' : '首次连接需要 GitHub 授权。');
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
      : (syncText[status] || '') + ' · ' + c.clips.length + ' 首灵感 · ' + (c.finished?.length || 0) + ' 首成品');
  if (store.state.conflicts.length) $('details').textContent += ' · 同时编辑的笔记已保留副本';
  if (c !== revision) {
    const first = !revision;
    revision = c;
    catalog = c.clips;
    finished = c.finished || [];
    refreshAdditions();
    genres = new Map(c.genres.map((g) => [g.id, g.label]));
    player.restore([...catalog, ...finished], store.listeningScope, (clip) => isFinished(clip) ? finished : catalog);
    if (first) go('songs', true);
    else renderList();
    if ($('lineup').open) $('queued').replaceChildren(...player.queue.map((x,i) => row(x, i, true)));
    playback();
  }
}
$('settings').onclick = () => panels.show($('prefs'), {canDismiss: () => !$('logout').disabled});
$('unlock').onclick = () => {
  $('authError').textContent = '';
  $('authSteps').open = true;
  panels.show($('connect'), {canDismiss: () => !$('submit').disabled});
  $('connect').scrollTop = 0;
};
$('copyRepo').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('repoName').textContent);
    toast('已复制仓库名，可在 GitHub 搜索框粘贴。');
  } catch {
    toast('请长按仓库名，选择「复制」。');
  }
};
const tokenGuide = $('tokenGuide').textContent;
$('github').onclick = () => {
  $('authSteps').open = false;
  $('tokenGuide').textContent = '在 GitHub 复制生成的令牌，粘贴到下方。点第 1 步可重新查看授权设置。';
};
$('connect').onclose = () => {
  $('token').value = '';
  $('tokenGuide').textContent = tokenGuide;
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
    panels.dismiss($('connect'), {force:true});
  } catch (e) {
    $('authError').textContent = e.status === 'expired'
      ? '无法访问私人曲库。请检查令牌是否过期，以及第 1 步中的仓库和读写权限。'
      : e.status === 'offline'
        ? '连接失败，请检查网络后重新粘贴令牌。'
        : e.message;
    if ($('connect').open) $('authError').scrollIntoView({ block: 'nearest' });
  } finally {
    $('submit').disabled = false;
    $('submit').textContent = '连接并记住此设备';
  }
};
$('logout').onclick = run(async () => {
  if ($('logout').disabled) return;
  if (store.pendingCount && !confirm('尚有未上传的修改。退出会清除本机待传记录，仍要退出？')) return;
  $('logout').disabled = true;
  try {
    await store.logout();
    panels.dismiss($('prefs'), {force:true});
  } finally {
    $('logout').disabled = false;
  }
});
$('sync').onclick = $('refresh').onclick = run(() => pending($('sync'), async () => {
  await store.sync();
  toast(syncText[store.status] || '同步状态已更新');
}));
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
