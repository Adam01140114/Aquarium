// Boot, state management and the render loop (Three.js).

import { Engine } from './three/engine.js';
import { THEMES } from './themes.js';
import { setVariants } from './species/index.js';
import { stateFromPreset, normalizeState, loadCurrent, saveCurrent, loadVariants, saveVariants, decodeShare } from './config.js';
import { clamp } from './util.js';
import { initUI } from './ui/ui.js';

const canvas = document.getElementById('tank');
let engine;
try {
  engine = new Engine(canvas);
} catch (err) {
  document.body.insertAdjacentHTML('beforeend', '<p class="noscript">This aquarium needs WebGL. Try a recent version of Chrome, Edge, Safari or Firefox.</p>');
  throw err;
}

export const app = {
  state: null,
  variants: [],
  engine,
  world: engine.world,
  listeners: new Set(),
  quality: { scale: 1 },
  stats: { fps: 60 },

  /**
   * Change the state. `what` says what must be rebuilt:
   * 'fish' | 'decor' | 'theme' | 'light' | 'substrate' | 'tank' | 'display' | 'all'
   */
  update(mutator, what = 'all') {
    mutator?.(this.state);
    this.apply(what);
    this.save();
    for (const fn of this.listeners) fn(what);
  },

  apply(what) {
    const s = this.state;
    if (what === 'all' || what === 'tank') engine.configure(s);
    else if (what === 'theme') engine.configureLook(s);
    else if (what === 'substrate' || what === 'decor' || what === 'world') { engine.configureLook(s); engine.buildWorld(); }
    else if (what === 'light') engine.buildParticles();
    else if (what === 'fish') engine.world.sync(s);
  },

  load(state) {
    engine.exitRide();
    this.state = normalizeState(state);
    this.apply('all');
    this.save();
    for (const fn of this.listeners) fn('all');
  },

  setVariants(list) {
    this.variants = list;
    setVariants(list);
    saveVariants(list);
  },

  saveTimer: 0,
  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => saveCurrent(this.state), 400);
  },

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
};

// ── sizing / quality ─────────────────────────────────────────────────────

function pixelRatio() {
  const dpr = window.devicePixelRatio || 1;
  const q = app.state?.display.quality || 'auto';
  if (q === 'ultra') return Math.min(dpr, 2);
  if (q === 'high') return Math.min(dpr, 1.5);
  if (q === 'balanced') return 1;
  if (q === 'low') return 0.75;
  return app.quality.scale;
}

let lastKey = '';
export function resize(force = false) {
  const pr = pixelRatio();
  const key = `${innerWidth}x${innerHeight}@${pr.toFixed(2)}`;
  if (!force && key === lastKey) return;
  lastKey = key;
  engine.renderer.shadowMap.enabled = (app.state?.display.quality || 'auto') !== 'low';
  engine.resize(innerWidth, innerHeight, pr);
}

// ── loop ─────────────────────────────────────────────────────────────────

let last = performance.now();
const frameTimes = [];
let adaptTimer = 0;

function nightFactor() {
  if (!app.state.display.dayNight) return 0;
  const d = new Date();
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 7.5 && h <= 20.5) return 0;
  if (h > 20.5 && h < 22) return (h - 20.5) / 1.5;
  if (h > 6 && h < 7.5) return 1 - (h - 6) / 1.5;
  return 1;
}

function step(dt) {
  const s = app.state, T = THEMES[s.theme];
  const night = nightFactor();
  const brightness = clamp(s.light.brightness * T.ambient * (1 - night * 0.55), 0.1, 1.25);
  const glow = clamp(s.light.glow * (0.45 + 0.55 * Math.max(1 - brightness, night)), 0, 1.3);
  engine.update(dt, { brightness, glow });
  engine.render();
}

function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  step(dt);
  // adaptive resolution keeps motion smooth on any TV box
  frameTimes.push(dt);
  if (frameTimes.length > 90) frameTimes.shift();
  adaptTimer += dt;
  if (adaptTimer > 2.5 && (app.state.display.quality || 'auto') === 'auto' && frameTimes.length >= 60) {
    adaptTimer = 0;
    const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
    app.stats.fps = Math.round(1 / avg);
    const max = Math.min(window.devicePixelRatio || 1, 1.5);
    if (avg > 1 / 40 && app.quality.scale > 0.55) { app.quality.scale = Math.max(0.55, app.quality.scale * 0.85); resize(); }
    else if (avg < 1 / 58 && app.quality.scale < max) { app.quality.scale = Math.min(max, app.quality.scale * 1.08); resize(); }
  }
  requestAnimationFrame(frame);
}

/** Debug helper: simulate `seconds` without a visible window, then draw. */
app.advance = (seconds = 1, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) engine.update(dt, { brightness: 1, glow: 0.3 }); step(0.0001); };

// ── boot ─────────────────────────────────────────────────────────────────

async function boot() {
  app.quality.scale = Math.min(window.devicePixelRatio || 1, 1.25);
  app.setVariants(loadVariants());
  let state = null;
  const m = location.hash.match(/[#&]t=([^&]+)/);
  if (m) {
    const shared = await decodeShare(m[1]);
    if (shared) {
      const merged = [...app.variants];
      for (const v of shared.variants) if (!merged.some((x) => x.id === v.id)) merged.push(v);
      app.setVariants(merged);
      state = shared.state;
      history.replaceState(null, '', location.pathname + location.search);
    }
  }
  if (!state) state = loadCurrent();
  app.state = normalizeState(state || stateFromPreset('reef'));
  resize(true);
  if (!engine.state) app.apply('all');
  addEventListener('resize', () => resize());
  initUI(app, { resize });
  requestAnimationFrame((t) => { last = t; frame(t); });
}

boot();
window.__aquarium = app; // handy for debugging from the console
