// Everything the viewer touches: the floating buttons, settings panel, species catalog,
// colour-variant editor, exhibit placards, clock and in-tank decor dragging.
// Built for a TV: hidden until the mouse moves or a key is pressed, keyboard friendly.

import { allSpecies, getSpecies, SHELVES } from '../species/index.js';
import { drawThumb, formOf } from '../render/index.js';
import { fishSpec } from '../render/fish.js';
import { THEMES } from '../themes.js';
import { DECOR, decorList, decorBox, decorColor } from '../decor.js';
import {
  PRESETS, SUBSTRATES, DECOR_STYLES, generateDecor, stateFromPreset, loadTanks, saveTanks, encodeShare,
} from '../config.js';
import { uid, clamp, hashStr } from '../util.js';

let app, opts;
const $ = (sel, root = document) => root.querySelector(sel);

/** Tiny DOM builder: h('div.cls', {attr}, ...children) */
function h(tag, attrs, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
}

const ICON = {
  close: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  search: '<svg viewBox="0 0 24 24" width="16" height="16"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
};

// ── shared helpers ────────────────────────────────────────────────────────

function toast(msg, action) {
  const t = $('#toast');
  t.replaceChildren(h('span', null, msg));
  if (action) t.append(h('button.btn.small', { style: { marginLeft: '12px', pointerEvents: 'auto' }, onclick: () => { action.fn(); t.classList.remove('show'); } }, action.label));
  t.style.pointerEvents = action ? 'auto' : 'none';
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), action ? 6000 : 2400);
}

let selfChange = false;
let pending = null;
/** Change the state from the UI. Slider drags are coalesced to one rebuild per frame. */
function commit(mut, what, { rerender = false, throttle = false } = {}) {
  mut(app.state);
  if (throttle) {
    pending = what;
    if (!commit.raf) commit.raf = requestAnimationFrame(() => { commit.raf = 0; selfChange = true; app.update(null, pending); selfChange = false; });
    return;
  }
  selfChange = !rerender;
  app.update(null, what);
  selfChange = false;
}

function slider({ label, min, max, step = 0.01, value, fmt = (v) => Math.round(v * 100) + '%', onInput }) {
  const out = h('output', null, fmt(value));
  const input = h('input', { type: 'range', min, max, step, value });
  const paint = () => input.style.setProperty('--p', ((input.value - min) / (max - min)) * 100 + '%');
  paint();
  input.addEventListener('input', () => { const v = parseFloat(input.value); out.textContent = fmt(v); paint(); onInput(v); });
  return h('div.field', null, h('label', null, label), out, input);
}

function toggle(label, checked, onChange) {
  const input = h('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return h('label.toggle', null, h('span', null, label), input);
}

function chips(options, current, onPick) {
  return h('div.seg', null, options.map(([id, label]) => h('button.chip', { type: 'button', 'aria-pressed': String(id === current), onclick: () => onPick(id) }, label)));
}

function section(title, ...kids) { return h('div.section', null, title ? h('h3', null, title) : null, ...kids); }

function thumbCanvas(sp, w, h_) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const c = h('canvas', { width: Math.round(w * dpr), height: Math.round(h_ * dpr) });
  try { drawThumb(c, sp); } catch (err) { console.warn('thumb failed', sp.id, err); }
  return c;
}

const fmtCm = (cm) => (cm >= 100 ? `${(cm / 100).toFixed(cm >= 1000 ? 0 : 1)} m` : `${Math.round(cm)} cm`);
const waterLabel = { fresh: 'Freshwater', salt: 'Saltwater', brackish: 'Brackish' };

// ── idle / HUD / keys ─────────────────────────────────────────────────────

let idleTimer = 0;
function wake() {
  document.body.classList.add('active');
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    document.body.classList.remove('active');
    if (!panelOpen() && !$('.modal')) document.body.classList.add('idle');
  }, 3200);
}

const panelOpen = () => !$('#panel').hidden;

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => toast('Full screen is not available here'));
}

function onKey(e) {
  wake();
  if (e.target.matches('input, textarea, select')) { if (e.key === 'Escape') e.target.blur(); return; }
  const k = e.key.toLowerCase();
  if (riding() && !$('.modal') && !panelOpen()) {
    if (DRIVE_KEYS.includes(k)) {
      keys.add(k);
      e.preventDefault();
      if (!app.world.control.active && k !== 'shift' && k !== 'control') setDriving(true); // touching the controls takes over
      return;
    }
    if (k === 'escape') { stopRide(); return; }
    if (k === 'v') { toggleView(); return; }
    if (k === 'p') { setDriving(!app.world.control.active); return; }
    if (k === ']' || k === 'tab' || k === 'n') { e.preventDefault(); cycleRide(e.shiftKey ? -1 : 1); return; }
    if (k === '[' || k === 'b') { cycleRide(-1); return; }
  }
  if (!riding() && k === 'r' && !$('.modal')) { const f = app.engine.feature(null); if (f) startRide(f); return; }
  if (k === 'escape') {
    const m = $('.modal');
    if (m) { m.remove(); return; }
    if (panelOpen()) closePanel();
  } else if (k === 's' || k === 'm' || (k === 'enter' && !panelOpen() && !$('.modal') && document.activeElement === document.body)) {
    if (!$('.modal')) panelOpen() ? closePanel() : openPanel();
  } else if (k === 'f') toggleFullscreen();
  else if (k === 'i' || k === ' ') { e.preventDefault(); showPlacard(true); }
  else if (k === ']' || k === '[') {
    const keys = Object.keys(PRESETS);
    const i = keys.indexOf(app.state.preset);
    loadPreset(keys[(i + (k === ']' ? 1 : keys.length - 1)) % keys.length]);
  }
}

// ── panel ─────────────────────────────────────────────────────────────────

let tab = 'life';
const TABS = [['life', 'Life'], ['scape', 'Scape'], ['water', 'Water & light'], ['tank', 'Tank'], ['display', 'Display']];

function openPanel(which) {
  if (which) tab = which;
  const p = $('#panel');
  p.hidden = false;
  document.body.classList.add('panel-open');
  renderPanel();
}

function closePanel() {
  $('#panel').hidden = true;
  document.body.classList.remove('panel-open', 'scape-edit');
}

function renderPanel() {
  const p = $('#panel');
  const s = app.state;
  const nAnimals = s.fish.reduce((a, f) => a + f.count, 0);
  const nameInput = h('input', { value: s.name, 'aria-label': 'Tank name', maxLength: 40 });
  nameInput.addEventListener('change', () => commit((st) => { st.name = nameInput.value.trim() || 'My Aquarium'; }, 'display'));
  p.replaceChildren(
    h('div.p-head', null,
      h('div.p-title', null, nameInput, h('div.p-sub', null, `${nAnimals} animal${nAnimals === 1 ? '' : 's'} · ${s.fish.length} species · ${THEMES[s.theme].label}`)),
      h('button.icon-btn', { type: 'button', 'aria-label': 'Close', html: ICON.close, onclick: closePanel })),
    h('div.tabs', { role: 'tablist' }, TABS.map(([id, label]) => h('button.tab', { type: 'button', role: 'tab', 'aria-selected': String(id === tab), onclick: () => { tab = id; renderPanel(); } }, label))),
    h('div.p-body', null, ({ life: lifeTab, scape: scapeTab, water: waterTab, tank: tankTab, display: displayTab })[tab]()),
  );
  document.body.classList.toggle('scape-edit', tab === 'scape');
}

// Life ─────────────────────────────────────────────────────────────────────

function lifeTab() {
  const s = app.state;
  const list = h('div.life-list');
  for (const f of s.fish) {
    const sp = getSpecies(f.id);
    if (!sp) continue;
    const input = h('input', { type: 'number', min: 0, max: 1000, value: f.count, 'aria-label': `${sp.name} count` });
    const set = (n) => {
      n = clamp(Math.round(n) || 0, 0, 1000);
      input.value = n;
      commit((st) => { const x = st.fish.find((y) => y.id === f.id); if (x) x.count = n; }, 'fish');
      $('.p-sub').textContent = `${app.state.fish.reduce((a, y) => a + y.count, 0)} animals · ${app.state.fish.length} species · ${THEMES[app.state.theme].label}`;
    };
    input.addEventListener('change', () => set(input.valueAsNumber));
    const step = Math.max(1, Math.round((sp.count?.[1] ?? 1) / 4));
    list.append(h('div.life', null,
      thumbCanvas(sp, 58, 38),
      h('div', { style: { minWidth: 0 } },
        h('button.nm', { type: 'button', onclick: () => openCatalog(sp.id) }, sp.name, sp.custom ? h('span.badge', null, 'custom') : null),
        h('div.sc', null, sp.sci)),
      h('div.stepper', null,
        h('button', { type: 'button', 'aria-label': 'Fewer', onclick: () => set(+input.value - step) }, '−'), input,
        h('button', { type: 'button', 'aria-label': 'More', onclick: () => set(+input.value + step) }, '+')),
      h('button.x', { type: 'button', 'aria-label': `Remove ${sp.name}`, onclick: () => { commit((st) => { st.fish = st.fish.filter((y) => y.id !== f.id); }, 'fish', { rerender: true }); } }, '×')));
  }
  const water = new Set(s.fish.map((f) => getSpecies(f.id)?.water).filter(Boolean));
  return [
    section(null,
      h('button.btn.primary.block', { type: 'button', onclick: () => openCatalog() }, '+  Add animals'),
      water.has('fresh') && water.has('salt') ? h('p.hint.warn', null, 'This tank mixes freshwater and saltwater animals — fine for a dream tank, impossible in real life.') : null),
    section('In this tank', s.fish.length ? list : h('p.hint', null, 'No animals yet. Add some from the catalog.')),
    s.fish.length ? h('button.btn.ghost.small', { type: 'button', onclick: () => {
      const prev = structuredClone(app.state.fish);
      commit((st) => { st.fish = []; }, 'fish', { rerender: true });
      toast('Removed every animal', { label: 'Undo', fn: () => commit((st) => { st.fish = prev; }, 'fish', { rerender: true }) });
    } }, 'Remove all animals') : null,
  ];
}

// Scape ────────────────────────────────────────────────────────────────────

function scapeTab() {
  const s = app.state;
  const styles = [['reef', 'Reef'], ['amazon', 'Amazon'], ['nano', 'Planted'], ['kelp', 'Kelp'], ['ocean', 'Rocky ocean'], ['gallery', 'Empty']];
  const items = h('div.decor-items');
  for (const it of s.decor) {
    const T = DECOR[it.type];
    if (!T) continue;
    const color = h('input', { type: 'color', value: decorColor(it), 'aria-label': `${T.label} colour` });
    color.addEventListener('change', () => commit((st) => { const x = st.decor.find((d) => d.id === it.id); if (x) x.color = color.value; }, 'decor'));
    const size = h('input', { type: 'range', min: 0.4, max: 2.2, step: 0.05, value: it.scale ?? 1, 'aria-label': `${T.label} size` });
    size.addEventListener('change', () => commit((st) => { const x = st.decor.find((d) => d.id === it.id); if (x) x.scale = parseFloat(size.value); }, 'decor'));
    items.append(h('div.decor-item', null, h('span', null, T.label), color, size,
      h('button.x', { type: 'button', 'aria-label': `Remove ${T.label}`, onclick: () => commit((st) => { st.decor = st.decor.filter((d) => d.id !== it.id && d.on !== it.id); }, 'decor', { rerender: true }) }, '×')));
  }
  const add = (type) => commit((st) => {
    st.decor.push({ id: uid(), type, x: 0.15 + Math.random() * 0.7, z: 0.2 + Math.random() * 0.55, scale: 1, seed: Math.floor(Math.random() * 1e9), flip: Math.random() < 0.5 });
  }, 'decor', { rerender: true });
  const groups = [['fresh', 'Freshwater'], ['salt', 'Marine'], ['any', 'Anywhere']];
  const subColor = h('input', { type: 'color', value: s.substrate.color || THEMES[s.theme].sand, 'aria-label': 'Substrate colour' });
  subColor.addEventListener('input', () => commit((st) => { st.substrate.color = subColor.value; }, 'substrate', { throttle: true }));
  return [
    section('Layout',
      chips(styles, null, (id) => commit((st) => { st.decor = generateDecor(id); }, 'decor', { rerender: true })),
      h('p.hint', null, 'Pick a style to rebuild the aquascape. Drag any piece in the tank to move it — up and down moves it nearer or further.')),
    section('Substrate',
      chips(Object.entries(SUBSTRATES).map(([id, v]) => [id, v.label]), s.substrate.type, (id) => commit((st) => { st.substrate.type = id; }, 'substrate', { rerender: true })),
      h('div.row', { style: { marginTop: '10px' } }, h('label.color', null, subColor, 'Colour'), h('button.btn.ghost.small', { type: 'button', onclick: () => commit((st) => { st.substrate.color = null; }, 'substrate', { rerender: true }) }, 'Reset'))),
    section('Add decor', ...groups.map(([g, label]) => h('div', { style: { marginBottom: '10px' } },
      h('div.hint', { style: { margin: '0 0 6px' } }, label),
      h('div.decor-grid', null, decorList().filter((d) => d.group === g).map((d) => h('button.btn', { type: 'button', onclick: () => add(d.id) }, d.label)))))),
    section(`In the tank (${s.decor.length})`, s.decor.length ? items : h('p.hint', null, 'Nothing here yet.')),
  ];
}

// Water & light ───────────────────────────────────────────────────────────

function waterTab() {
  const s = app.state;
  const cards = h('div.cards', null, Object.entries(THEMES).map(([id, t]) => h('button.card', {
    type: 'button', 'aria-pressed': String(id === s.theme),
    onclick: () => commit((st) => {
      st.theme = id;
      st.water = { top: null, mid: null, bottom: null, light: null };
      Object.assign(st.light, { rays: t.rays, caustics: t.caustics, surface: t.surface, particles: t.particles, glow: t.glow });
    }, 'theme', { rerender: true }),
  }, h('div.sw', { style: { background: `linear-gradient(180deg, ${t.waterTop}, ${t.waterMid} 55%, ${t.waterBottom})` } }), h('div.lb', null, t.label))));
  const T = THEMES[s.theme];
  const colorField = (key, label, def) => {
    const input = h('input', { type: 'color', value: s.water[key] || def });
    input.addEventListener('input', () => commit((st) => { st.water[key] = input.value; }, 'theme', { throttle: true }));
    return h('label.color', null, input, label);
  };
  const L = s.light;
  const sl = (label, key, min, max, what = 'light') => slider({ label, min, max, value: L[key], onInput: (v) => commit((st) => { st.light[key] = v; }, what, { throttle: true }) });
  return [
    section('Lighting', cards),
    section('Water colour',
      h('div.colors', null, colorField('top', 'Surface', T.waterTop), colorField('mid', 'Middle', T.waterMid), colorField('bottom', 'Depths', T.waterBottom), colorField('light', 'Light', T.light)),
      h('button.btn.ghost.small', { type: 'button', style: { marginTop: '8px' }, onclick: () => commit((st) => { st.water = { top: null, mid: null, bottom: null, light: null }; }, 'theme', { rerender: true }) }, 'Reset colours')),
    section('Light & atmosphere',
      sl('Brightness', 'brightness', 0.3, 1.2, 'display'), sl('Sun rays', 'rays', 0, 1.2, 'display'), sl('Caustics', 'caustics', 0, 1.2, 'display'),
      sl('Surface shimmer', 'surface', 0, 1.2), sl('Floating particles', 'particles', 0, 1.5), sl('Bubbles', 'bubbles', 0, 2, 'display'), sl('Glow (jellies & corals)', 'glow', 0, 1.2, 'display'),
      toggle('Follow the time of day (dim at night)', s.display.dayNight, (v) => commit((st) => { st.display.dayNight = v; }, 'display'))),
  ];
}

// Tank ────────────────────────────────────────────────────────────────────

function loadPreset(key) {
  const prev = structuredClone(app.state);
  app.load(stateFromPreset(key));
  if (panelOpen()) renderPanel();
  toast(`${PRESETS[key].name}`, { label: 'Undo', fn: () => { app.load(prev); if (panelOpen()) renderPanel(); } });
}

function tankTab() {
  const s = app.state;
  const presets = h('div.cards', null, Object.entries(PRESETS).map(([id, p]) => {
    const t = THEMES[p.theme];
    return h('button.card', { type: 'button', 'aria-pressed': String(id === s.preset), onclick: () => loadPreset(id) },
      h('div.sw', { style: { background: `linear-gradient(180deg, ${t.waterTop}, ${t.waterMid} 60%, ${t.waterBottom})` } }), h('div.lb', null, p.name));
  }));
  const widthToSlider = (m) => Math.log(m / 0.4) / Math.log(100) * 100;
  const sliderToWidth = (v) => 0.4 * Math.pow(100, v / 100);
  const fmtW = (v) => { const m = sliderToWidth(v); return m < 10 ? `${m.toFixed(1)} m` : `${Math.round(m)} m`; };

  const saved = loadTanks();
  const savedList = h('div.saved', null, saved.length ? saved.map((t) => h('div.saved-row', null,
    h('div', { style: { flex: 1, minWidth: 0 } }, h('div', null, t.name), h('div.when', null, new Date(t.savedAt).toLocaleString())),
    h('button.btn.small', { type: 'button', onclick: () => { app.load(t.state); renderPanel(); toast(`Opened ${t.name}`); } }, 'Open'),
    h('button.x', { type: 'button', 'aria-label': `Delete ${t.name}`, onclick: () => { saveTanks(loadTanks().filter((x) => x.id !== t.id)); renderPanel(); } }, '×'))) : h('p.hint', null, 'Saved tanks appear here.'));

  const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.variants) mergeVariants(data.variants);
      app.load(data.state || data);
      renderPanel();
      toast('Tank imported');
    } catch { toast('That file is not an aquarium export'); }
  });

  return [
    section('Start from', presets, h('p.hint', null, 'Choosing one replaces this tank (you can undo). Keys [ and ] flip through them.')),
    section('Tank',
      slider({ label: 'Tank width', min: 0, max: 100, step: 0.5, value: widthToSlider(s.tank.widthM), fmt: fmtW, onInput: (v) => commit((st) => { st.tank.widthM = sliderToWidth(v); }, 'tank', { throttle: true }) }),
      h('p.hint', { style: { margin: '-6px 0 12px' } }, 'A wider tank makes every animal look smaller, as in a big public aquarium.'),
      slider({ label: 'Size realism', min: 0, max: 1, value: s.tank.realism, onInput: (v) => commit((st) => { st.tank.realism = v; }, 'tank', { throttle: true }) }),
      slider({ label: 'Activity', min: 0.3, max: 2, value: s.tank.activity, fmt: (v) => v.toFixed(1) + '×', onInput: (v) => commit((st) => { st.tank.activity = v; }, 'display', { throttle: true }) }),
      toggle('Gentle camera drift', s.tank.drift, (v) => commit((st) => { st.tank.drift = v; }, 'display'))),
    section('Saved tanks',
      h('div.row', { style: { marginBottom: '8px' } },
        h('button.btn', { type: 'button', onclick: () => {
          const list = loadTanks();
          list.unshift({ id: uid(), name: app.state.name, savedAt: Date.now(), state: structuredClone(app.state) });
          saveTanks(list.slice(0, 40));
          renderPanel();
          toast(`Saved “${app.state.name}”`);
        } }, 'Save this tank'),
        h('button.btn', { type: 'button', onclick: shareLink }, 'Copy link')),
      savedList,
      h('p.hint', null, 'Copy link opens this exact tank on another screen — set it up on your laptop, open the link on the TV.'),
      h('div.row', { style: { marginTop: '10px' } },
        h('button.btn.small', { type: 'button', onclick: exportTank }, 'Export file'),
        h('button.btn.small', { type: 'button', onclick: () => fileIn.click() }, 'Import file'), fileIn)),
  ];
}

function usedVariants() {
  const ids = new Set(app.state.fish.map((f) => f.id));
  return app.variants.filter((v) => ids.has(v.id));
}

async function shareLink() {
  const code = await encodeShare(app.state, usedVariants());
  const url = `${location.origin}${location.pathname}#t=${code}`;
  try { await navigator.clipboard.writeText(url); toast('Link copied — open it on any screen'); }
  catch { prompt('Copy this link:', url); }
}

function exportTank() {
  const blob = new Blob([JSON.stringify({ state: app.state, variants: usedVariants() }, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `${app.state.name.replace(/[^\w -]+/g, '').trim() || 'aquarium'}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function mergeVariants(list) {
  const merged = [...app.variants];
  for (const v of list || []) { const i = merged.findIndex((x) => x.id === v.id); if (i >= 0) merged[i] = v; else merged.push(v); }
  app.setVariants(merged);
}

// Display ─────────────────────────────────────────────────────────────────

function displayTab() {
  const s = app.state, D = s.display;
  const set = (k) => (v) => commit((st) => { st.display[k] = v; }, 'display');
  return [
    section('On screen',
      toggle('Exhibit placards', D.placards, (v) => { set('placards')(v); if (v) showPlacard(true); else hidePlacard(); }),
      toggle('Highlight the featured animal', D.rings, set('rings')),
      slider({ label: 'Placard every', min: 15, max: 180, step: 5, value: D.placardEvery, fmt: (v) => `${v} s`, onInput: (v) => commit((st) => { st.display.placardEvery = v; }, 'display', { throttle: true }) }),
      toggle('Clock', D.clock, (v) => { set('clock')(v); updateClock(); })),
    section('Picture quality',
      chips([['auto', 'Auto'], ['ultra', 'Ultra'], ['high', 'High'], ['balanced', 'Balanced'], ['low', 'Low']], D.quality, (q) => { commit((st) => { st.display.quality = q; }, 'display', { rerender: true }); opts.resize(true); }),
      h('p.hint', null, 'Auto adjusts the resolution to keep motion smooth. Use Ultra on a powerful machine driving a 4K TV.')),
    section('Keyboard',
      h('div.keys', null,
        h('kbd', null, 'S'), 'Open or close these settings',
        h('kbd', null, 'F'), 'Full screen',
        h('kbd', null, 'Click'), 'Ride any animal (or press R)',
        h('kbd', null, 'Arrows'), 'Steer while riding (or click to steer with the mouse)',
        h('kbd', null, 'W S'), 'Swim faster / slower · Shift sprint · Space up · C down',
        h('kbd', null, 'V'), '1st person / 3rd person',
        h('kbd', null, 'P'), 'Autopilot on / off',
        h('kbd', null, 'I'), 'Show a placard now',
        h('kbd', null, '[ ]'), 'Previous / next tank (or animal while riding)',
        h('kbd', null, 'Esc'), 'Close')),
    h('p.hint', null, 'Controls hide after a few seconds. Move the mouse or press any key to bring them back.'),
  ];
}

// ── catalog ───────────────────────────────────────────────────────────────

let shelf = 'all';
let query = '';

function openCatalog(focusId) {
  closeModal();
  const modal = h('div.modal', { onclick: (e) => { if (e.target === modal) closeModal(); } });
  const grid = h('div.catalog-grid');
  const detail = h('div.detail', null, h('div.empty', null, 'Choose an animal to see it up close.'));
  const search = h('input', { type: 'search', placeholder: `Search ${allSpecies().length} animals`, value: query, 'aria-label': 'Search animals' });
  const shelfBar = h('div.seg');
  const shelves = [['all', 'All'], ...SHELVES.map((s) => [s.id, s.label]), ['custom', 'My colours']];
  let selected = focusId || null;

  const observer = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) {
      const c = en.target;
      observer.unobserve(c);
      try { drawThumb(c, getSpecies(c.dataset.id)); } catch (err) { console.warn(err); }
    }
  }, { root: grid, rootMargin: '200px' });

  const inTank = () => new Set(app.state.fish.map((f) => f.id));

  function renderShelves() {
    shelfBar.replaceChildren(...shelves.map(([id, label]) => h('button.chip', { type: 'button', 'aria-pressed': String(id === shelf), onclick: () => { shelf = id; renderShelves(); renderGrid(); } }, label)));
  }

  function renderGrid() {
    const q = query.trim().toLowerCase();
    const have = inTank();
    const list = allSpecies().filter((sp) => (shelf === 'all' || (shelf === 'custom' ? sp.custom : sp.group === shelf && !sp.custom))
      && (!q || `${sp.name} ${sp.sci} ${sp.family} ${sp.region}`.toLowerCase().includes(q)));
    list.sort((a, b) => a.name.localeCompare(b.name));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    grid.replaceChildren(...list.map((sp) => {
      const c = h('canvas', { width: 176 * dpr, height: 106 * dpr });
      c.dataset.id = sp.id;
      observer.observe(c);
      return h('button.sp-card', { type: 'button', 'aria-pressed': String(sp.id === selected), onclick: () => { selected = sp.id; renderGrid(); renderDetail(); } },
        c, h('div.nm', null, sp.name), h('div.sc', null, sp.sci),
        h('div.meta', null, h('span.tag', null, fmtCm(sp.sizeCm)), h('span.tag', null, waterLabel[sp.water] || ''), have.has(sp.id) ? h('span.tag.in', null, 'In tank') : null, sp.custom ? h('span.tag.in', null, 'Custom') : null));
    }));
    if (!list.length) grid.append(h('p.hint', null, shelf === 'custom' ? 'No colour variants yet — pick any animal and choose “Make a colour variant”.' : 'Nothing matches that search.'));
  }

  function renderDetail() {
    const sp = selected && getSpecies(selected);
    if (!sp) { detail.replaceChildren(h('div.empty', null, 'Choose an animal to see it up close.')); return; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const big = h('canvas', { width: 300 * dpr, height: 190 * dpr });
    drawThumb(big, sp, { pad: 0.1 });
    const current = app.state.fish.find((f) => f.id === sp.id);
    const def = sp.count ? Math.round((sp.count[0] + sp.count[1]) / 2) : 1;
    const count = h('input', { type: 'number', min: 1, max: 1000, value: def, 'aria-label': 'How many' });
    const tankWater = new Set(app.state.fish.map((f) => getSpecies(f.id)?.water).filter(Boolean));
    const mismatch = tankWater.size && !tankWater.has(sp.water) && !(sp.water === 'brackish');
    detail.replaceChildren(...[
      big,
      h('h4', null, sp.name, sp.custom ? h('span.badge', null, 'custom') : null),
      h('div.sci', null, sp.sci),
      h('dl.facts', null,
        h('dt', null, 'Family'), h('dd', null, sp.family),
        h('dt', null, 'Lives in'), h('dd', null, sp.region),
        h('dt', null, 'Size'), h('dd', null, `${fmtCm(sp.sizeCm)}${sp.form === 'ray' ? ' across' : sp.form === 'jelly' ? ' bell' : ''}`),
        h('dt', null, 'Water'), h('dd', null, waterLabel[sp.water]),
        h('dt', null, 'Social'), h('dd', null, ({ solo: 'Solitary', pair: 'Pairs', shoal: 'Loose groups', school: 'Schools', baitball: 'Huge schools' })[sp.social] || 'Solitary')),
      h('p', null, sp.fact),
      mismatch ? h('p.warn', null, `Heads up: this tank is ${[...tankWater].map((w) => waterLabel[w].toLowerCase()).join(' & ')}.`) : null,
      h('div.row', { style: { marginTop: '6px' } },
        h('div.stepper', null, h('button', { type: 'button', onclick: () => { count.value = Math.max(1, +count.value - 1); } }, '−'), count, h('button', { type: 'button', onclick: () => { count.value = +count.value + 1; } }, '+')),
        h('button.btn.primary', { type: 'button', style: { flex: 1 }, onclick: () => {
          const n = clamp(Math.round(count.valueAsNumber) || 1, 1, 1000);
          commit((st) => { const f = st.fish.find((x) => x.id === sp.id); if (f) f.count += n; else st.fish.push({ id: sp.id, count: n }); }, 'fish');
          toast(`Added ${n} ${sp.name}`);
          renderGrid(); renderDetail();
          if (panelOpen()) renderPanel();
        } }, current ? `Add more (${current.count} now)` : 'Add to tank')),
      h('button.btn', { type: 'button', onclick: () => openEditor(sp) }, sp.custom ? 'Edit colours' : 'Make a colour variant'),
      sp.custom ? h('button.btn.ghost.danger.small', { type: 'button', onclick: () => {
        app.setVariants(app.variants.filter((v) => v.id !== sp.id));
        commit((st) => { st.fish = st.fish.filter((f) => f.id !== sp.id); }, 'fish');
        selected = null; renderGrid(); renderDetail();
        if (panelOpen()) renderPanel();
      } }, 'Delete this variant') : null,
    ].filter(Boolean));
  }

  search.addEventListener('input', () => { query = search.value; renderGrid(); });
  modal.append(h('div.sheet', null,
    h('div.sheet-head', null, h('h2', null, 'Add life'), h('div.search', null, h('span', { html: ICON.search, style: { color: 'var(--muted)', display: 'grid' } }), search), shelfBar,
      h('div.spacer'), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', html: ICON.close, onclick: closeModal })),
    h('div.sheet-body', null, grid, detail)));
  $('#modal-root').append(modal);
  if (focusId) { const sp = getSpecies(focusId); if (sp) shelf = sp.custom ? 'custom' : 'all'; }
  renderShelves(); renderGrid(); renderDetail();
  setTimeout(() => (focusId ? grid.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'center' }) : search.focus()), 30);
}

function closeModal() { for (const m of document.querySelectorAll('.modal')) m.remove(); }

// ── colour-variant editor ────────────────────────────────────────────────

const SLOT_NAMES = {
  back: 'Back', side: 'Flank', belly: 'Belly', fin: 'Fins', finEdge: 'Fin edges', eye: 'Eye', top: 'Top', body: 'Body',
  leaf: 'Leafy flaps', bell: 'Bell', rim: 'Bell rim', inner: 'Bell centre', glow: 'Glow', gonad: 'Gonads', tail: 'Tail',
};
const PART_NAMES = { tail: 'Tail', dorsal: 'Dorsal fin', dorsal2: 'Second dorsal', anal: 'Anal fin', pelvic: 'Pelvic fins', pectoral: 'Pectoral fins' };

function colorSlots(sp) {
  const out = [];
  const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v);
  const add = (path, value, label) => out.push({ path, value, label });
  const form = formOf(sp);
  if (form === 'fish' || form === 'shark') {
    const c = fishSpec(sp).colors;
    for (const k of ['back', 'side', 'belly', 'fin', 'eye']) add(['colors', k], c[k], SLOT_NAMES[k]);
    if (c.finEdge) add(['colors', 'finEdge'], c.finEdge, SLOT_NAMES.finEdge);
  } else {
    for (const [k, v] of Object.entries(sp.colors || {})) if (isHex(v)) add(['colors', k], v, SLOT_NAMES[k] || k);
  }
  for (const part of Object.keys(PART_NAMES)) {
    const p = sp[part];
    if (!p || typeof p !== 'object') continue;
    for (const k of ['color', 'edge', 'spots']) if (isHex(p[k])) add([part, k], p[k], `${PART_NAMES[part]}${k === 'color' ? '' : k === 'edge' ? ' edge' : ' spots'}`);
  }
  if (sp.jelly) {
    for (const [part, name] of [['tentacles', 'Tentacles'], ['arms', 'Oral arms'], ['stripes', 'Bell stripes'], ['spots', 'Bell spots']]) {
      if (isHex(sp.jelly[part]?.color)) add(['jelly', part, 'color'], sp.jelly[part].color, name);
    }
  }
  (sp.pattern || []).forEach((p, i) => {
    const nm = `Marking ${i + 1} · ${({ band: 'band', bars: 'bars', stripe: 'stripe', spots: 'spots', patch: 'patch', eyespot: 'eye-spot', maze: 'swirls', lines: 'lines', reticulate: 'net', rim: 'outline', split: 'colour block', gradient: 'blend', bands: 'bands' })[p.type] || p.type}`;
    if (isHex(p.color)) add(['pattern', i, 'color'], p.color, nm);
    if (isHex(p.edge)) add(['pattern', i, 'edge'], p.edge, `${nm} edge`);
    if (isHex(p.ring)) add(['pattern', i, 'ring'], p.ring, `${nm} ring`);
    if (p.colors) p.colors.forEach((c, j) => isHex(c) && add(['pattern', i, 'colors', j], c, `${nm} ${j + 1}`));
  });
  return out;
}

function setPath(obj, path, value) {
  let o = obj;
  for (let i = 0; i < path.length - 1; i++) {
    if (o[path[i]] === undefined || o[path[i]] === null) o[path[i]] = typeof path[i + 1] === 'number' ? [] : {};
    o = o[path[i]];
  }
  o[path[path.length - 1]] = value;
}

function hsl(hh, s, l) {
  hh = ((hh % 360) + 360) % 360; s /= 100; l /= 100;
  const k = (n) => (n + hh / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

function openEditor(sp) {
  closeModal();
  const baseId = sp.custom ? sp.base : sp.id;
  const base = getSpecies(baseId);
  const work = structuredClone({ ...sp });
  const slots = colorSlots(work);
  const modal = h('div.modal.editor', { onclick: (e) => { if (e.target === modal) closeModal(); } });
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const canvas = h('canvas', { width: 600 * dpr, height: 380 * dpr });
  const name = h('input.text-in', { value: sp.custom ? sp.name : `${['Midnight', 'Sunset', 'Ghost', 'Neon', 'Ember', 'Arctic', 'Golden', 'Orchid'][hashStr(sp.id + Date.now()) % 8]} ${base.name}`, maxLength: 48, 'aria-label': 'Variant name' });
  let raf = 0;
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => drawThumb(canvas, { ...work, id: work.id }, { pad: 0.1 })); };
  const inputs = slots.map((sl) => {
    const input = h('input', { type: 'color', value: sl.value.length === 4 ? '#' + sl.value.slice(1).split('').map((x) => x + x).join('') : sl.value });
    input.addEventListener('input', () => { setPath(work, sl.path, input.value); redraw(); });
    sl.input = input;
    return h('label.slot', null, input, h('span', null, sl.label));
  });
  const shuffle = () => {
    const hue = Math.random() * 360, comp = hue + 150 + Math.random() * 60;
    const pick = (sl) => {
      const p = sl.path.join('.');
      if (p.includes('eye')) return hsl(hue + 30, 70, 55);
      if (p.endsWith('back') || p.endsWith('top') || p.endsWith('body')) return hsl(hue, 60, 32);
      if (p.endsWith('side') || p.endsWith('bell')) return hsl(hue, 72, 52);
      if (p.endsWith('belly') || p.endsWith('inner')) return hsl(hue + 15, 60, 78);
      if (p.startsWith('pattern')) return Math.random() < 0.3 ? (Math.random() < 0.5 ? '#f5f3ee' : '#141414') : hsl(comp + Math.random() * 40, 75, 45 + Math.random() * 25);
      if (p.includes('edge')) return hsl(comp, 80, 60);
      if (p.includes('glow')) return hsl(hue, 90, 70);
      return hsl(hue + 25, 70, 55);
    };
    for (const sl of slots) { const c = pick(sl); setPath(work, sl.path, c); sl.input.value = c; }
    redraw();
  };
  const save = (addToTank) => {
    const v = { id: sp.custom ? sp.id : 'v-' + uid(), base: baseId, name: name.value.trim() || `${base.name} (custom)`, created: Date.now() };
    for (const k of ['colors', 'pattern', 'tail', 'dorsal', 'dorsal2', 'anal', 'pelvic', 'pectoral', 'jelly']) if (work[k] !== undefined) v[k] = structuredClone(work[k]);
    const list = app.variants.filter((x) => x.id !== v.id);
    list.push(v);
    app.setVariants(list);
    commit((st) => {
      if (addToTank && !st.fish.some((f) => f.id === v.id)) {
        const n = base.count ? Math.round((base.count[0] + base.count[1]) / 2) : 1;
        st.fish.push({ id: v.id, count: n });
      }
    }, 'fish');
    closeModal();
    toast(addToTank ? `${v.name} added to the tank` : `Saved ${v.name}`);
    if (panelOpen()) renderPanel();
  };
  modal.append(h('div.sheet', null,
    h('div.sheet-head', null, h('h2', null, sp.custom ? 'Edit colours' : 'New colour variant'), h('span.hint', { style: { margin: 0 } }, `Based on the ${base.name}`),
      h('div.spacer'), h('button.icon-btn', { type: 'button', 'aria-label': 'Close', html: ICON.close, onclick: closeModal })),
    h('div.sheet-body', null,
      h('div.preview', null, canvas),
      h('div.slots', null,
        h('label', null, h('div.hint', { style: { margin: '0 0 6px' } }, 'Name'), name),
        h('div.row', null, h('button.btn.small', { type: 'button', onclick: shuffle }, 'Surprise me'), h('button.btn.small.ghost', { type: 'button', onclick: () => {
          for (const sl of slots) { setPath(work, sl.path, sl.value); sl.input.value = sl.input.defaultValue; }
          redraw();
        } }, 'Reset')),
        h('div.colors', null, inputs),
        h('div.row', { style: { marginTop: 'auto', paddingTop: '8px' } },
          h('button.btn', { type: 'button', onclick: () => save(false) }, 'Save'),
          h('button.btn.primary', { type: 'button', style: { flex: 1 }, onclick: () => save(true) }, sp.custom ? 'Save' : 'Save & add to tank'))))));
  $('#modal-root').append(modal);
  redraw();
}

// ── placards & clock ─────────────────────────────────────────────────────

let placardTimer = 0, lastFeatured = null;

function showPlacard(force = false) {
  const s = app.state;
  clearTimeout(placardTimer);
  if (s.display.placards || force) {
    const e = riding() ? null : app.engine.feature(lastFeatured);
    if (e) {
      const sp = e.sp, el = $('#placard');
      lastFeatured = sp.id;
      $('.pl-kicker', el).textContent = `${sp.family} · ${sp.region}`;
      $('.pl-name', el).textContent = sp.name;
      $('.pl-sci', el).textContent = sp.sci;
      $('.pl-fact', el).textContent = sp.fact;
      el.classList.add('show');
      const now = performance.now();
      app.featured = { entity: e, at: now, until: now + 11000 };
      setTimeout(hidePlacard, 11000);
    }
  }
  const every = clamp(s.display.placardEvery, 15, 600) * 1000;
  placardTimer = setTimeout(() => showPlacard(false), every * (0.85 + Math.random() * 0.3));
}

function hidePlacard() { if (riding()) return; $('#placard').classList.remove('show'); }

function updateClock() {
  const el = $('#clock');
  el.hidden = !app.state.display.clock;
  if (!el.hidden) el.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

// ── dragging decor in the tank ───────────────────────────────────────────

function initDrag() {
  const canvas = $('#tank');
  let drag = null, down = null;
  canvas.addEventListener('pointerdown', (ev) => {
    down = { x: ev.clientX, y: ev.clientY, t: performance.now() };
    if (document.body.classList.contains('scape-edit')) {
      const hit = app.engine.pickDecor(ev.clientX, ev.clientY);
      if (!hit) return;
      const it = app.state.decor.find((x) => x.id === hit.item.id);
      const p0 = app.engine.floorPoint(ev.clientX, ev.clientY);
      if (!it || !p0) return;
      canvas.setPointerCapture(ev.pointerId);
      document.body.classList.add('dragging');
      const rec = (id) => app.engine.decor.items.find((r) => r.item.id === id);
      drag = {
        it, rec: hit, start: p0, o0: hit.object.position.clone(),
        kids: app.state.decor.filter((k) => k.on === it.id).map((k) => ({ k, rec: rec(k.id), o0: rec(k.id)?.object.position.clone() })),
      };
      if (it.on) { delete it.on; hit.object.position.y = 0; drag.o0.y = 0; } // lifting it off a rock puts it on the sand
      return;
    }
    // drag in the gallery view to look around
    if (!riding()) { down.look = { az: app.engine.rig.userAz, el: app.engine.rig.userEl }; canvas.setPointerCapture(ev.pointerId); }
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (drag) {
      const p = app.engine.floorPoint(ev.clientX, ev.clientY);
      if (!p) return;
      const dx = p.x - drag.start.x, dz = p.z - drag.start.z;
      const o = drag.rec.object.position;
      o.x = drag.o0.x + dx; o.z = drag.o0.z + dz;
      const c = app.engine.itemCoords(o.x, o.z);
      drag.it.x = c.x; drag.it.z = c.z;
      for (const kid of drag.kids) {
        if (!kid.rec) continue;
        kid.rec.object.position.x = kid.o0.x + dx; kid.rec.object.position.z = kid.o0.z + dz;
        const kc = app.engine.itemCoords(kid.rec.object.position.x, kid.rec.object.position.z);
        kid.k.x = kc.x; kid.k.z = kc.z;
      }
      return;
    }
    if (down?.look) {
      const R = app.engine.rig;
      R.userAz = clamp(down.look.az - (ev.clientX - down.x) / innerWidth * 1.6, -0.9, 0.9);
      R.userEl = clamp(down.look.el + (ev.clientY - down.y) / innerHeight * 0.8, -0.25, 0.35);
      R.idle = 0;
      return;
    }
    if (!riding() && !document.body.classList.contains('scape-edit') && performance.now() - lastHover > 120) {
      lastHover = performance.now();
      document.body.classList.toggle('can-pick', !!app.engine.pickAnimal(ev.clientX, ev.clientY));
    }
  });
  const end = (ev) => {
    if (drag) {
      drag = null;
      document.body.classList.remove('dragging');
      app.engine.refreshDecorInfo();
      app.save();
      down = null;
      return;
    }
    // a click (not a drag) on an animal: ride it
    if (!riding() && down && ev && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) < 6 && performance.now() - down.t < 500 && !document.body.classList.contains('scape-edit')) {
      const e = app.engine.pickAnimal(ev.clientX, ev.clientY);
      if (e) startRide(e);
    }
    down = null;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', () => { drag = null; down = null; document.body.classList.remove('dragging'); });
  canvas.addEventListener('wheel', (ev) => {
    if (riding()) return;
    const R = app.engine.rig;
    R.zoom = clamp(R.zoom * (1 + Math.sign(ev.deltaY) * 0.08), 0.45, 1.4);
    R.idle = 0;
  }, { passive: true });
}
let lastHover = 0;

// ── riding an animal ─────────────────────────────────────────────────────

const riding = () => app.engine.rig.mode !== 'gallery' && !!app.engine.rig.target;
const keys = new Set();

function startRide(e, mode) {
  closePanel();
  closeModal();
  app.engine.ride(e, mode || app.engine.rig.lastMode || 'ride');
  $('#ride').hidden = false;
  updateRideBar();
  showPlacardFor(e.sp);
}

function stopRide() {
  if (document.pointerLockElement) document.exitPointerLock();
  app.engine.exitRide();
  $('#ride').hidden = true;
  keys.clear();
  hidePlacard();
}

function setView(m) {
  if (!riding()) return;
  app.engine.rig.lastMode = m;
  const keepDriving = app.world.control.active;
  app.engine.ride(app.engine.rig.target, m);
  app.world.control.active = keepDriving;
  updateRideBar();
}
const toggleView = () => setView(app.engine.rig.mode === 'ride' ? 'chase' : 'ride');

function setDriving(on) {
  const c = app.world.control;
  c.active = on;
  c.for = null; // re-read the fish's current heading next frame
  if (!on && document.pointerLockElement) document.exitPointerLock();
  updateRideBar();
}

function cycleRide(dir) {
  const list = app.world.entities;
  if (!list.length) return;
  const cur = app.engine.rig.target;
  // step through species, so each press visits a different animal
  const species = [...new Set(list.map((x) => x.sp.id))];
  const si = cur ? species.indexOf(cur.sp.id) : -1;
  const next = species[(si + dir + species.length) % species.length];
  const pool = list.filter((x) => x.sp.id === next);
  const driving = app.world.control.active;
  startRide(pool[Math.floor(Math.random() * pool.length)]);
  setDriving(driving);
}

function updateRideBar() {
  const e = app.engine.rig.target;
  if (!e) return;
  $('#ride-name').textContent = e.sp.name;
  for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b.dataset.view === app.engine.rig.mode));
  const you = app.world.control.active;
  for (const b of document.querySelectorAll('[data-drive]')) b.setAttribute('aria-pressed', String((b.dataset.drive === 'you') === you));
}

const DRIVE_KEYS = ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', 'shift', ' ', 'c', 'control'];

function steerTick() {
  if (riding()) {
    const c = app.world.control;
    const has = (...k) => k.some((x) => keys.has(x));
    c.yaw = (has('arrowleft', 'a') ? 1 : 0) - (has('arrowright', 'd') ? 1 : 0);
    c.pitch = (has('arrowup') ? 1 : 0) - (has('arrowdown') ? 1 : 0);
    c.fast = has('w');
    c.brake = has('s');
    c.boost = has('shift');
    c.rise = (has(' ') ? 1 : 0) - (has('c', 'control') ? 1 : 0);
    c.mouseActive = !!document.pointerLockElement;
  } else if (!$('#ride').hidden) {
    $('#ride').hidden = true;
  }
  requestAnimationFrame(steerTick);
}

function showPlacardFor(sp) {
  const el = $('#placard');
  $('.pl-kicker', el).textContent = `${sp.family} · ${sp.region}`;
  $('.pl-name', el).textContent = sp.name;
  $('.pl-sci', el).textContent = sp.sci;
  $('.pl-fact', el).textContent = sp.fact;
  el.classList.add('show');
}

function initRideControls() {
  const canvas = $('#tank');
  // mouse steering: click the view while riding to grab the mouse, Esc lets go
  canvas.addEventListener('click', () => {
    if (!riding() || document.pointerLockElement) return;
    if (!app.world.control.active) setDriving(true);
    canvas.requestPointerLock?.();
  });
  document.addEventListener('pointerlockchange', () => document.body.classList.toggle('pointer-locked', !!document.pointerLockElement));
  document.addEventListener('mousemove', (ev) => {
    if (!riding() || document.pointerLockElement !== canvas) return;
    const c = app.world.control;
    c.mouseX = (c.mouseX || 0) - ev.movementX * 0.0024;
    c.mouseY = (c.mouseY || 0) - ev.movementY * 0.0024;
  });
  canvas.addEventListener('wheel', (ev) => {
    if (!riding()) return;
    const R = app.engine.rig;
    R.chaseZoom = clamp((R.chaseZoom || 1) * (1 + Math.sign(ev.deltaY) * 0.1), 0.6, 3);
    if (R.mode === 'ride' && ev.deltaY > 0) setView('chase'); // scrolling out from the eyes steps back to 3rd person
  }, { passive: true });
  for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => setView(b.dataset.view));
  for (const b of document.querySelectorAll('[data-drive]')) b.addEventListener('click', () => setDriving(b.dataset.drive === 'you'));
  $('#ride-exit').addEventListener('click', stopRide);
  $('#ride-next').addEventListener('click', () => cycleRide(1));
  $('#ride-prev').addEventListener('click', () => cycleRide(-1));
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
  requestAnimationFrame(steerTick);
}


// ── init ──────────────────────────────────────────────────────────────────

export function initUI(a, o) {
  app = a; opts = o;
  $('#btn-menu').addEventListener('click', () => openPanel());
  $('#btn-fs').addEventListener('click', toggleFullscreen);
  for (const ev of ['pointermove', 'pointerdown', 'wheel', 'touchstart']) window.addEventListener(ev, wake, { passive: true });
  window.addEventListener('keydown', onKey);
  initRideControls();
  app.onChange((what) => {
    if (!selfChange && panelOpen()) renderPanel();
    if ((what === 'all' || what === 'fish') && !riding()) $('#ride').hidden = true;
    if (what === 'all' && !riding()) $('#placard').classList.remove('show');
    if (what === 'all' || what === 'display') updateClock();
  });
  initDrag();
  updateClock();
  setInterval(updateClock, 10000);
  placardTimer = setTimeout(() => showPlacard(false), 9000);
  wake();
  if (!localStorage.getItem('aquarium.seenHint')) {
    setTimeout(() => toast('Move the mouse or press S to customize'), 1500);
    try { localStorage.setItem('aquarium.seenHint', '1'); } catch { /* private mode */ }
  }
}
