// Only the dialog geometry moves. Its controls, selection and audio session stay mounted.
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = n => Math.min(1, Math.max(0, n));
const marker = '__quxuMobilePanel';

export function createPanels() {
  const stack = [];
  const top = () => stack.at(-1);
  let drag, clicked, up, ignoreClick, pruning = false;
  // One same-document history entry for the whole stack. Never put document,
  // search, credentials or note data in history. Native cancel is handled too.
  function arm() {
    if (pruning || history.state?.[marker]) return;
    try { history.pushState({ ...history.state, [marker]: true }, ''); } catch {}
  }
  function disarm() {
    if (pruning || !history.state?.[marker]) return;
    pruning = true;
    history.back();
  }
  window.addEventListener('popstate', () => {
    if (pruning) pruning = false;
    else if (top() && !history.state?.[marker]) dismiss(top().dialog, {back:true});
    if (stack.length > 1 || top()?.goal === 1) arm();
  });
  // Safari doesn't always focus a tapped button.
  document.addEventListener('click', e => {
    if (e.target.closest('dialog[data-motion=closing]') ||
        (ignoreClick && e.detail && performance.now() < ignoreClick.until &&
        (ignoreClick.node.contains(e.target) || e.target === top()?.dialog))) {
      ignoreClick = null;
      e.stopImmediatePropagation();
      e.preventDefault();
      return;
    }
    clicked = e.target.closest('button,a,summary');
    setTimeout(() => { clicked = null; }, 0);
  }, true);
  document.addEventListener('submit', e => {
    if (e.target.closest('dialog[data-motion=closing]')) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  },true);
  const resize = new ResizeObserver(entries => {
    for (const {target} of entries) {
      const s = top();
      if (s?.dialog === target && s.frame && s.goal && !drag) {
        measure(s);
        paint(s,s.position);
      }
    }
  });

  function stopFrame(s) {
    cancelAnimationFrame(s.frame);
    s.frame = 0;
  }
  function measure(s) {
    const el = s.dialog;
    el.style.transform = '';
    const dest = el.getBoundingClientRect();
    const rect = s.anchor?.getBoundingClientRect();
    if (rect?.width && rect.height) s.origin = rect;
    const from = s.origin || {left: dest.left, top: dest.bottom, width: dest.width, height: 0};
    s.x = (from.left - dest.left) + (from.width - dest.width) / 2;
    s.y = from.top - dest.top;
    s.side = Math.max(0,(dest.width - from.width)/2);
    s.bottom = Math.max(0,dest.height - from.height);
    s.travel = Math.max(1, s.player ? Math.abs(s.y) : dest.height);
  }
  function paint(s, position) {
    s.position = clamp(position);
    const f = 1 - s.position;
    const el = s.dialog;
    el.style.setProperty('--shade', String(s.position));
    if (reduced.matches || !f) {
      el.style.transform = el.style.clipPath = el.style.opacity = '';
      return;
    }
    // Reveal from the original button without scaling text or stretching the waveform.
    // A downward pull always tracks the finger, even for a bottom sheet whose
    // original control is above it. Blend back to the anchor on release.
    const offset = s.pull ? s.pull.y * Math.min(1, Math.abs(s.position-s.goal)/s.pull.distance) : 0;
    el.style.transform = 'translate3d(' + s.x*f + 'px,' + (s.y*f+offset) + 'px,0)';
    el.style.clipPath = 'inset(0px ' + s.side*f + 'px ' + s.bottom*f + 'px round ' + 12*f + 'px)';
    el.style.opacity = String(clamp(s.position*2.8));
  }
  function finish(s) {
    stopFrame(s);
    const el = s.dialog;
    s.pull = null;
    paint(s,1);
    if (s.goal) {
      el.dataset.motion = 'open';
      return;
    }
    const i = stack.indexOf(s);
    if (i < 0) return;
    stack.splice(i,1);
    resize.unobserve(el);
    el.removeAttribute('data-motion');
    el.style.removeProperty('--shade');
    el.removeEventListener('cancel', cancel);
    s.beforeClose?.();
    el.close();
    if (s.trigger?.hasAttribute('aria-expanded')) s.trigger.setAttribute('aria-expanded','false');
    if (s.trigger?.isConnected && (!top() || top().dialog.contains(s.trigger)))
      s.trigger.focus({preventScroll:true});
    if (!stack.length) disarm();
  }
  function settle(s, goal, spring = false) {
    stopFrame(s);
    s.goal = goal;
    const from = s.position;
    const distance = Math.abs(goal-from);
    if (reduced.matches || !distance || document.hidden) return finish(s);
    if (s.pull) s.pull.distance = distance;
    const ms = (s.player ? goal ? 350 : 320 : goal ? 280 : 230) * Math.sqrt(distance);
    const start = performance.now();
    s.dialog.dataset.motion = goal ? 'opening' : 'closing';
    function step(now) {
      const t = clamp((now-start)/ms);
      if (t >= 1) return finish(s);
      const eased = spring || goal ? 1 - (1-t)**3 : t*t*(2-t);
      paint(s,from + (goal-from)*eased);
      s.frame = requestAnimationFrame(step);
    }
    s.frame = requestAnimationFrame(step);
  }
  function cancel(e) {
    e.preventDefault();
    if (top()?.dialog !== e.currentTarget) return;
    if (!top().goal) finish(top());
    if (top()) dismiss(top().dialog, {back:true});
  }
  function dismiss(el, {force=false, back=false}={}) {
    const s = top();
    if (!s || s.dialog !== el || !s.goal) return false;
    if (!force && ((s.canDismiss && !s.canDismiss()) || (back && s.back?.()))) {
      settle(s,1,true);
      return false;
    }
    if (drag?.layer === s) drag = null;
    if (s.position === 1) measure(s);
    settle(s,0);
    return true;
  }
  function show(el, opts={}) {
    if (el.open) {
      if (top()?.dialog === el && top().goal === 0) settle(top(),1,true);
      return;
    }
    const previous = top();
    if (previous) {
      if (!previous.goal) finish(previous);
      else if (previous.frame) finish(previous);
    }
    const trigger = opts.trigger || clicked || document.activeElement;
    const anchor = opts.anchor || (trigger === document.body ? null : trigger);
    const s = {...opts, trigger, anchor, origin:anchor?.getBoundingClientRect(), dialog:el,
      position:0, goal:1, player:el.id === 'player'};
    el.showModal();
    stack.push(s);
    if (opts.trigger || trigger?.hasAttribute('aria-haspopup')) trigger.setAttribute('aria-expanded','true');
    el.addEventListener('cancel',cancel);
    resize.observe(el);
    measure(s);
    paint(s,0);
    if (!opts.dragging) {
      settle(s,1);
      arm();
    }
  }
  function clear() {
    drag = null;
    while (top()) {
      top().goal = 0;
      finish(top());
    }
  }

  // Start only on the mini title or a sheet header. Native scrolling, keys,
  // buttons, scrubbing and wave selection own the rest of their surface.
  function interrupted() {
    const g = drag;
    drag = null;
    if (!g?.layer) return;
    settle(g.layer, g.initial, true);
  }
  function follow(g,dy) {
    const s = g.layer;
    const p = clamp(g.start - dy/s.travel);
    if (!s.player && p < 1) {
      s.pull = {y: (g.start-p)*(s.travel-s.y), distance:1-p};
    }
    paint(s,p);
  }
  document.addEventListener('pointerdown', e => {
    if (drag) { interrupted(); return; }
    if (!e.isPrimary || e.button !== 0) return;
    ignoreClick = null;
    const mini = e.target.closest('#openPlayer');
    const head = e.target.closest('.playtop, dialog .heading, dialog .qc-head');
    if (mini ? (top() || !up) : (!head || !top()?.dialog.contains(head) ||
        e.target.closest('button, a, input, textarea, select, [contenteditable]'))) return;
    const node = mini || head;
    drag = {node, mini, id:e.pointerId, x:e.clientX, y:e.clientY, initial:mini ? 0 : top().goal,
      samples:[[e.timeStamp,e.clientY]]};
    node.setPointerCapture(e.pointerId);
  },true);
  document.addEventListener('pointermove', e => {
    const g = drag;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.layer) {
      if (Math.hypot(dx,dy) < 8) return;
      ignoreClick = {node:g.node, until:performance.now()+600};
      if (Math.abs(dx) >= Math.abs(dy) || (g.initial ? dy < 0 : dy > 0)) {
        drag = null;
        return;
      }
      if (g.mini) up(true);
      const s = g.layer = top();
      if (!s) { drag = null; return; }
      if (!s.frame) measure(s);
      stopFrame(s);
      g.start = s.position;
      s.dialog.dataset.motion = 'dragging';
    }
    const s = g.layer;
    g.samples.push([e.timeStamp,e.clientY]);
    while (g.samples.length > 2 && e.timeStamp - g.samples[0][0] > 100) g.samples.shift();
    s.pending = dy;
    if (!s.frame) s.frame = requestAnimationFrame(() => {
      s.frame = 0;
      follow(g,s.pending);
    });
  },true);
  document.addEventListener('pointerup', e => {
    const g = drag;
    if (!g || g.id !== e.pointerId) return;
    drag = null;
    const s = g.layer;
    if (!s) return;
    ignoreClick = {node:g.node, until:performance.now()+500};
    stopFrame(s);
    const dy = e.clientY - g.y;
    follow(g,dy);
    const [t,y] = g.samples.find(([time])=>e.timeStamp-time<=110) || [0, e.clientY];
    const speed = 1000*(e.clientY-y)/Math.max(1,e.timeStamp-t);
    const open = Math.abs(speed) >= 700 ? speed < 0 :
      g.initial ? dy < s.travel*.35 : -dy >= s.travel*.35;
    if (open) {
      settle(s,1,true);
      arm();
    } else if (!g.initial) settle(s,0,true);
    else dismiss(s.dialog,{back:true});
  },true);
  for (const name of ['pointercancel','lostpointercapture']) {
    document.addEventListener(name, e => {
      if (drag?.id === e.pointerId) interrupted();
    },true);
  }
  window.addEventListener('blur',interrupted);
  function snap() {
    interrupted();
    if (top()?.frame) finish(top());
  }
  reduced.addEventListener('change',snap);
  document.addEventListener('visibilitychange', () => { if (document.hidden) snap(); });
  window.addEventListener('orientationchange',snap);
  window.addEventListener('resize', () => { if (drag) interrupted(); });
  // Safari's on-screen keyboard can cover bottom-aligned dialogs even when dvh
  // is unchanged. Fit only the focused form, leaving the waveform and dock alone.
  const viewport = window.visualViewport;
  if (viewport) {
    const align = () => {
      const bottom = Math.max(0,innerHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty('--input-height', Math.max(1,viewport.height-8)+'px');
      document.documentElement.style.setProperty('--input-bottom', bottom+'px');
      if (bottom && top()?.dialog.contains(document.activeElement) &&
          document.activeElement.matches('input,textarea'))
        document.activeElement.scrollIntoView({block:'nearest'});
    };
    viewport.addEventListener('resize',align);
    viewport.addEventListener('scroll',align);
    align();
  }
  return {
    show, dismiss, clear,
    // Show a save confirmation on the receiving layer, not the departing one.
    top: () => stack.findLast(layer => layer.goal)?.dialog,
    onPull:fn => {up=fn;}
  };
}
