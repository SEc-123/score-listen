// One editor for desktop and mobile. Only the adapters know where the snapshot lives.
function node(tag, cls, text) {
  const el = document.createElement(tag);
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}
function button(text, fn, cls = '', label = text) {
  const b = node('button', cls, text);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.title = label;
  b.onclick = fn;
  return b;
}
function change(before, value) {
  return { id: value.id, before, value };
}
function field(label, value = '') {
  const input = node('input', 'qc-input');
  input.setAttribute('aria-label', label);
  input.placeholder = label;
  input.autocomplete = 'off';
  input.value = value;
  return input;
}
function choice(label, checked, mixed = false) {
  const line = node('label', 'qc-choice');
  const box = node('input', '');
  box.type = 'checkbox';
  box.checked = checked;
  box.indeterminate = mixed;
  line.append(box, node('span', '', label));
  return { box, line };
}

export function createCollections({ read, write, clips, play, panels, decorateTitle }) {
  // A membership picker can apply several changes in one operation. Untouched
  // partially checked rows keep their original membership.
  return async function open(selection = []) {
    if (document.querySelector('dialog.qc[open]')) return;
    const ids = [...new Set(selection)];
    const dialog = node('dialog', 'qc');
    const title = node('h2', 'qc-title', '选集');
    const back = button('‹', null, 'qc-symbol', '返回选集');
    const close = button('×', () => dismiss(), 'qc-symbol', '关闭选集');
    const body = node('div', 'qc-content');
    const notice = node('div', 'qc-notice');
    notice.setAttribute('role', 'alert');
    const head = node('div', 'qc-head');
    head.append(back, title, close);
    dialog.append(head, body, notice);
    document.body.append(dialog);
    let data,
      busy = false,
      dirty = () => false,
      parentPanel = null,
      homeSpot,
      sizeMotion,
      pageMotion;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    function cancelMotion() {
      sizeMotion?.cancel();
      pageMotion?.cancel();
    }
    function beforeUnload(event) {
      if (!dialog.open || !(busy || dirty())) return;
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', beforeUnload);
    reduced.addEventListener('change', cancelMotion);
    dialog.onclose = () => {
      window.removeEventListener('beforeunload', beforeUnload);
      reduced.removeEventListener('change', cancelMotion);
      cancelMotion();
      dialog.remove();
    };
    function canDismiss() {
      return !busy && (!dirty() || confirm('放弃尚未保存的选集修改？'));
    }
    function returnToParent() {
      if (!parentPanel) return false;
      parentPanel();
      return true;
    }
    function dismiss(force = false) {
      if (panels) panels.dismiss(dialog, { force });
      else if (force || canDismiss()) dialog.close();
    }
    back.onclick = () => { if (canDismiss()) returnToParent(); };
    if (!panels) dialog.oncancel = (event) => {
      if (!canDismiss() || returnToParent()) event.preventDefault();
    };
    // Capture the actual activating row, including taps on browsers that do
    // not focus buttons on touch. Its title may change while editing.
    function spot(trigger) {
      return {
        list: body.querySelector('.qc-list')?.scrollTop || 0,
        top: dialog.scrollTop,
        key: trigger.dataset.collection || trigger.getAttribute('aria-label'),
        rect: trigger.getBoundingClientRect()
      };
    }
    function switchPage(draw, origin, returning = false) {
      const height = dialog.offsetHeight;
      cancelMotion();
      draw();
      let target;
      if (returning) {
        const list = body.querySelector('.qc-list');
        if (list) list.scrollTop = origin.list;
        dialog.scrollTop = origin.top;
        target = [...body.querySelectorAll('button')].find(b =>
          (b.dataset.collection || b.getAttribute('aria-label')) === origin.key
        );
        (target || close).focus({ preventScroll: true });
      } else if (!body.contains(document.activeElement)) {
        back.focus({ preventScroll: true });
      }
      if (!panels || reduced.matches || !body.animate || !dialog.open) return;
      const bounds = body.getBoundingClientRect();
      const rect = target?.getBoundingClientRect() || origin.rect;
      const x = Math.max(0, Math.min(bounds.width, rect.left + rect.width / 2 - bounds.left));
      const y = Math.max(0, Math.min(bounds.height, rect.top + rect.height / 2 - bounds.top));
      const timing = { duration: returning ? 175 : 210, easing: 'cubic-bezier(.22,.76,.24,1)' };
      const next = dialog.offsetHeight;
      if (height !== next) sizeMotion = dialog.animate([{ height: height + 'px' }, { height: next + 'px' }], timing);
      body.style.transformOrigin = x + 'px ' + y + 'px';
      pageMotion = body.animate([
        { opacity: .3, transform: returning ? 'translateX(-14px) scale(.99)' : 'translateX(14px) scale(.97)' },
        { opacity: 1, transform: 'none' }
      ], timing);
    }
    function panel(text, parent = null) {
      dialog.setAttribute('aria-label', text);
      title.textContent = text;
      parentPanel = parent;
      dirty = () => false;
      back.hidden = !parentPanel;
      body.replaceChildren();
      notice.replaceChildren();
    }
    panel(ids.length ? '加入选集' : '选集');
    body.append(node('p', 'qc-empty', '正在读取选集…'));
    if (panels) panels.show(dialog, { canDismiss, back: returnToParent });
    else dialog.showModal();
    function live() {
      return Object.values(data)
        .filter((c) => !c.deleted)
        .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    }
    function dictionary() {
      return new Map(clips().map((c) => [c.id, c]));
    }
    function checkedName(input, except = null) {
      const name = input.value.trim();
      if (!name || [...name].length > 64 || /[\u0000-\u001f\u007f-\u009f]/u.test(name))
        throw Error('选集名称请填写 1 至 64 个字符。');
      if (live().some((c) => c.id !== except && c.name === name)) throw Error('已有同名选集。');
      return name;
    }
    async function request(task, message) {
      const focus = document.activeElement;
      busy = body.inert = back.disabled = close.disabled = true;
      body.setAttribute('aria-busy', 'true');
      const timer = setTimeout(() => {
        if (dialog.open) {
          notice.setAttribute('role', 'status');
          notice.textContent = message;
        }
      }, 200);
      try {
        data = await task();
      } finally {
        clearTimeout(timer);
        notice.replaceChildren();
        notice.setAttribute('role', 'alert');
        busy = body.inert = back.disabled = close.disabled = false;
        body.removeAttribute('aria-busy');
        if (dialog.open && body.contains(focus)) focus.focus({ preventScroll: true });
      }
    }
    async function save(build, done) {
      if (busy) return;
      notice.textContent = '';
      try {
        const changes = build();
        if (changes.length) await request(() => write(changes), '正在保存…');
        if (!dialog.open) return;
        dirty = () => false;
        done();
      } catch (error) {
        if (!dialog.open) return;
        notice.textContent = error.message || '选集保存失败，请重试。';
        if (error.status === 409 || error.status === 'conflict') notice.append(button('重新读取', load));
      }
    }
    function nameForm(current, leave) {
      panel(current ? '重命名选集' : '新建选集', leave);
      const input = field('选集名称', current?.name);
      const id = current?.id || crypto.randomUUID();
      dirty = () => input.value !== (current?.name || '');
      const form = node('form', 'qc-form');
      const submit = node('button', 'qc-main', current ? '保存名称' : '创建');
      form.append(input, submit);
      form.onsubmit = (e) => {
        e.preventDefault();
        save(
          () => [
            change(current, {
              id,
              name: checkedName(input, id),
              clipIds: current?.clipIds || [],
              deleted: false
            })
          ],
          () => current ? leave() : switchPage(() => detail(data[id]), homeSpot)
        );
      };
      body.append(form);
      input.focus();
      input.select();
    }
    function home() {
      panel('选集');
      body.append(button('新建选集', event => {
        homeSpot = spot(event.currentTarget);
        switchPage(() => nameForm(null, backHome), homeSpot);
      }, 'qc-main'));
      const list = node('div', 'qc-list');
      const all = live();
      if (!all.length) list.append(node('p', 'qc-empty', '还没有选集'));
      for (const c of all) {
        const link = button('', event => {
          homeSpot = spot(event.currentTarget);
          switchPage(() => detail(c), homeSpot);
        }, 'qc-link qc-open', '打开选集《' + c.name + '》');
        link.dataset.collection = c.id;
        link.append(
          node('span', '', c.name),
          node('span', 'qc-count', c.clipIds.length + ' 首'),
          node('span', '', '›')
        );
        list.append(link);
      }
      body.append(list);
    }
    function backHome() {
      switchPage(home, homeSpot, true);
    }
    function detail(c, keep = 0) {
      if (!c || c.deleted) return home();
      panel(c.name, backHome);
      const index = dictionary();
      const songs = c.clipIds.map((id) => index.get(id)).filter(Boolean);
      const available = songs.filter((song) => ('audioUrl' in song ? song.audioUrl : song.audio?.path));
      const playable = new Set(available.map((song) => song.id));
      function begin(song) {
        if (!song) return;
        play(song, available);
        dismiss(true);
      }
      const child = render => event => {
        const origin = spot(event.currentTarget);
        const leave = () => switchPage(() => detail(data[c.id]), origin, true);
        switchPage(() => render(c, leave), origin);
      };
      const actions = node('div', 'qc-actions');
      const start = button('播放全部', () => begin(available[0]), 'qc-main');
      start.disabled = !available.length;
      actions.append(
        start,
        button('添加作品', child(pickSongs)),
        button('重命名', child(nameForm)),
        button(
          '删除',
          () => {
            if (confirm('删除选集《' + c.name + '》？原作品和收藏会保留。'))
              save(() => [change(c, { ...c, deleted: true, clipIds: [] })], backHome);
          },
          'qc-delete',
          '删除选集'
        )
      );
      body.append(actions);
      const list = node('div', 'qc-list');
      if (!c.clipIds.length) list.append(node('p', 'qc-empty', '还没有作品'));
      for (const [i, id] of c.clipIds.entries()) {
        const song = index.get(id);
        const caption = song?.title || '作品暂不可用';
        const line = node('div', 'qc-row');
        const link = button(
          caption,
          () => begin(song),
          'qc-link',
          '从第 ' + (i + 1) + ' 首播放《' + caption + '》'
        );
        link.disabled = !playable.has(id);
        if (song) decorateTitle?.(link, id);
        if (song && link.disabled) link.textContent += ' · 暂不可用';
        const edit = (delta) => {
          const order = c.clipIds.slice();
          order.splice(i, 1);
          if (delta) order.splice(i + delta, 0, id);
          const offset = list.scrollTop;
          save(
            () => [change(c, { ...c, clipIds: order })],
            () => detail(data[c.id], offset)
          );
        };
        const up = button('↑', () => edit(-1), 'qc-symbol', '上移《' + caption + '》');
        const down = button('↓', () => edit(1), 'qc-symbol', '下移《' + caption + '》');
        up.disabled = !i;
        down.disabled = i === c.clipIds.length - 1;
        line.append(
          node('span', 'qc-count', String(i + 1)),
          link,
          up,
          down,
          button('移除', () => edit(0), 'qc-delete', '移除《' + caption + '》')
        );
        list.append(line);
      }
      body.append(list);
      list.scrollTop = keep;
    }
    function pickSongs(c, leave) {
      panel('添加作品', leave);
      const search = field('搜索曲名');
      search.type = 'search';
      const list = node('div', 'qc-list');
      const selected = new Set(),
        known = new Set(c.clipIds);
      dirty = () => selected.size > 0;
      const commit = button(
        '添加',
        () =>
          save(
            () => [change(c, { ...c, clipIds: [...c.clipIds, ...selected] })],
            leave
          ),
        'qc-main'
      );
      commit.disabled = true;
      const entries = clips().filter((song) => !known.has(song.id));
      function filter() {
        const q = search.value.trim().toLowerCase();
        list.replaceChildren();
        for (const song of entries.filter((item) => item.title.toLowerCase().includes(q))) {
          const { box, line } = choice(song.title, selected.has(song.id));
          decorateTitle?.(line.lastElementChild, song.id);
          box.setAttribute('aria-label', song.title);
          box.onchange = () => {
            if (box.checked) selected.add(song.id);
            else selected.delete(song.id);
            commit.disabled = !selected.size;
            commit.textContent = selected.size ? '添加 ' + selected.size + ' 首' : '添加';
          };
          list.append(line);
        }
        if (!list.childElementCount)
          list.append(node('p', 'qc-empty', q ? '没有匹配的作品' : '没有可添加的作品'));
      }
      search.oninput = filter;
      body.append(search, list, commit);
      filter();
    }
    function membership() {
      panel('加入选集');
      const selected = new Set(ids);
      const text = ids.length === 1 ? dictionary().get(ids[0])?.title : '已选 ' + ids.length + ' 首';
      const list = node('div', 'qc-list');
      const changes = new Map();
      for (const c of live()) {
        const n = c.clipIds.filter((id) => selected.has(id)).length;
        const { box, line } = choice(c.name, n === ids.length, n > 0 && n < ids.length);
        box.onchange = () => {
          const clipIds = box.checked
            ? [...new Set([...c.clipIds, ...ids])]
            : c.clipIds.filter((id) => !selected.has(id));
          if (clipIds.length === c.clipIds.length) changes.delete(c.id);
          else changes.set(c.id, change(c, { ...c, clipIds }));
        };
        list.append(line);
      }
      const name = field(list.childElementCount ? '新建选集（可选）' : '选集名称');
      const nextId = crypto.randomUUID();
      dirty = () => changes.size > 0 || name.value !== '';
      const form = node('form', 'qc-form');
      const submit = node('button', 'qc-main', list.childElementCount ? '保存' : '创建并加入');
      form.append(name, submit);
      form.onsubmit = (e) => {
        e.preventDefault();
        save(
          () => {
            const result = [...changes.values()];
            if (name.value.trim() || !list.childElementCount) {
              const label = checkedName(name);
              result.push(change(null, { id: nextId, name: label, clipIds: ids, deleted: false }));
            }
            return result;
          },
          () => dismiss(true)
        );
      };
      body.append(node('p', 'qc-summary', text), list, form);
      if (!list.childElementCount) name.focus();
    }
    async function load() {
      if (!canDismiss()) return;
      notice.textContent = '';
      try {
        if (data) await request(read, '正在读取选集…');
        else data = await read();
        if (dialog.open) (ids.length ? membership : home)();
      } catch (e) {
        if (!dialog.open) return;
        if (!data) body.replaceChildren();
        notice.textContent = e.message || '选集暂时不可用。';
        notice.append(button('重试', load));
      }
    }
    await load();
  };
}
