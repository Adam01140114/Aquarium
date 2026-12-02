// The living world in 3D (metres): an open seabed (ground(x, z)) under a surface at y = H.
// Each animal has a behaviour (BEHAVIORS) that steers it; animate() turns velocity into heading,
// banking and tail rhythm. One animal can be taken over by the viewer (see `control`).
// The world is large, so animals that drift far out of sight are quietly moved back near the
// viewer (recycle) — wherever you go, the reef is alive.

import * as THREE from 'three';
import { getSpecies } from '../species/index.js';
import { FORMS, formOf } from '../render/index.js';
import { clamp, lerp, rand, TAU, uid, hashStr } from '../util.js';
import { pulseCurve } from '../render/jelly.js';
import { Creature, SchoolBatch, batchProxy } from './creatures.js';

const MAX_ANIMALS = 1600;
const BATCH_MIN = 10; // species with this many animals are drawn as one instanced school
const UP = new THREE.Vector3(0, 1, 0);

export class World3D {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    scene.add(this.root);
    this.entities = [];
    this.groups = new Map();
    this.batches = new Map();
    this.big = [];
    this.t = 0;
    this.dims = { W: 8, H: 17, R: 75, vis: 48 };
    this.ground = () => 0;
    this.focus = { x: 0, y: 0, z: 0, fx: 0, fz: -1 };
    this.recycleTimer = 0;
    this.rockGrid = new Map();
    this.rocks = []; this.hosts = []; this.perches = [];
    this.control = { entity: null, yaw: 0, pitch: 0, boost: 0, active: false };
  }

  /** World shape: { W (sizing reference), H (surface), R (half-size), vis } and the seabed height function. */
  setWorld(dims, ground) { this.dims = dims; this.ground = ground; }

  setDecorInfo({ rocks, hosts, perches }) {
    this.rocks = rocks; this.hosts = hosts; this.perches = perches;
    this.rockGrid = new Map();
    for (const r of rocks) {
      const k = gridKey(Math.floor(r.x / 8), Math.floor(r.z / 8));
      let a = this.rockGrid.get(k); if (!a) this.rockGrid.set(k, a = []); a.push(r);
    }
    for (const e of this.entities) e.home = null;
  }

  nearest(list, x, z, maxD = 30) {
    let best = null, bd = maxD * maxD;
    for (const p of list) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = p; } }
    return best;
  }

  /** A random point within `radius` of (x, z), kept inside the world. */
  around(x, z, radius) {
    const a = rand(0, TAU), d = Math.sqrt(Math.random()) * radius, R = this.dims.R * 0.92;
    return [clamp(x + Math.cos(a) * d, -R, R), clamp(z + Math.sin(a) * d, -R, R)];
  }

  /** A spot near the viewer, mostly ahead of them, toward the edge of what can be seen. */
  spotNearFocus(minD, maxD, spread = 1.3) {
    const f = this.focus;
    const base = Math.atan2(f.fz, f.fx);
    const a = base + rand(-spread, spread), d = rand(minD, maxD), R = this.dims.R * 0.92;
    return [clamp(f.x + Math.cos(a) * d, -R, R), clamp(f.z + Math.sin(a) * d, -R, R)];
  }

  sizeFor(sp) {
    const { W } = this.dims, form = formOf(sp);
    const real = FORMS[form].lengthCm(sp) / 100;
    const uniform = W * (form === 'jelly' ? 0.06 : 0.075);
    const r = clamp(this.state.tank.realism, 0, 1);
    const L = Math.exp(lerp(Math.log(uniform), Math.log(Math.max(0.005, real)), r));
    const max = form === 'jelly' ? 0.2 : form === 'eel' ? 0.45 : 0.36;
    return clamp(L, W * 0.012, W * max);
  }

  sync(state) {
    this.state = state;
    const want = new Map();
    let total = 0;
    for (const f of state.fish) {
      const sp = getSpecies(f.id);
      if (!sp) continue;
      const n = clamp(Math.round(f.count), 0, MAX_ANIMALS - total);
      total += n;
      want.set(f.id, (want.get(f.id) || 0) + n);
    }
    const keep = [], have = new Map();
    for (const e of this.entities) {
      const n = have.get(e.sp.id) || 0;
      if (n < (want.get(e.sp.id) || 0) && getSpecies(e.sp.id) === e.sp) { keep.push(e); have.set(e.sp.id, n + 1); }
      else this.remove(e);
    }
    this.entities = keep;
    for (const [id, n] of want) {
      const sp = getSpecies(id);
      for (let i = have.get(id) || 0; i < n; i++) this.entities.push(this.spawn(sp));
    }
    for (const e of this.entities) e.L = this.sizeFor(e.sp) * e.sizeVar;
    this.buildRenderObjects();
    this.groups.clear();
    for (const e of this.entities) {
      let g = this.groups.get(e.sp.id);
      if (!g) { g = { members: [], tx: 0, ty: 0, tz: 0, timer: 0, cx: 0, cy: 0, cz: 0 }; this.groups.set(e.sp.id, g); }
      g.members.push(e);
    }
    for (const g of this.groups.values()) {
      const e = g.members[0];
      // each group starts somewhere around the viewer; a school starts together
      const reach = this.reach(e);
      const [x, z] = this.spotNearFocus(Math.min(4, reach * 0.4), reach * 0.7, 0.55); // start in view
      const school = e.behavior === 'school';
      for (const m of g.members) if (m.fresh) {
        const [mx, mz] = school ? [x + rand(-1, 1) * m.L * 4, z + rand(-1, 1) * m.L * 4] : this.around(this.focus.x, this.focus.z, reach * 0.8);
        m.x = mx; m.z = mz; m.y = this.zoneTarget(m, mx, mz); m.fresh = false;
        this.pickTarget(m);
      }
      g.tx = x; g.tz = z; g.ty = this.zoneTarget(e, x, z);
    }
    this.big = this.entities.filter((e) => e.form === 'shark' || e.L > this.dims.W * 0.16);
    if (this.control.entity && !this.entities.includes(this.control.entity)) this.control.entity = null;
  }

  remove(e) {
    if (e.obj && !e.obj.proxy) { this.root.remove(e.obj.group); e.obj.dispose(); }
    e.obj = null;
  }

  /** Big schools become one instanced batch per species; everyone else gets their own 3D object. */
  buildRenderObjects() {
    for (const b of this.batches.values()) { this.root.remove(b.group); b.dispose(); }
    this.batches.clear();
    const bySp = new Map();
    for (const e of this.entities) { if (!bySp.has(e.sp.id)) bySp.set(e.sp.id, []); bySp.get(e.sp.id).push(e); }
    for (const [id, list] of bySp) {
      const sp = list[0].sp, form = list[0].form;
      if ((form === 'fish' || form === 'shark') && list.length >= BATCH_MIN) {
        const b = new SchoolBatch(sp, list);
        list.forEach((e, i) => {
          if (e.obj && !e.obj.proxy) { this.root.remove(e.obj.group); e.obj.dispose(); }
          if (!e.obj?.proxy) e.obj = batchProxy();
          e.batch = b; e.index = i;
        });
        this.root.add(b.group);
        this.batches.set(id, b);
      } else {
        for (const e of list) {
          if (e.obj && !e.obj.proxy) continue;
          e.obj = new Creature(sp);
          e.batch = null;
          for (const p of e.obj.pickables) p.userData.entity = e;
          this.root.add(e.obj.group);
        }
      }
    }
  }

  spawn(sp) {
    const form = formOf(sp);
    const e = {
      id: uid(), sp, form, sizeVar: rand(0.86, 1.12), L: 0,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fresh: true,
      h: new THREE.Vector3(Math.random() < 0.5 ? 1 : -1, 0, rand(-0.3, 0.3)).normalize(),
      yaw: 0, pitch: 0, roll: 0, yawRate: 0,
      phase: rand(0, TAU), amp: 0.4, spdK: rand(0.85, 1.15), timer: 0, tx: 0, ty: 0, tz: 0, rest: 0,
      behavior: sp.behavior || defaultBehavior(sp, form), seed: hashStr(sp.id) + Math.floor(Math.random() * 100000),
      pulse: Math.random(), pulseC: 0, show: 1, home: null, hide: 0,
    };
    e.L = this.sizeFor(sp) * e.sizeVar;
    const V = this.speed(e) * 0.5;
    e.vx = e.h.x * V; e.vz = e.h.z * V;
    e.obj = null; // created in buildRenderObjects()
    return e;
  }

  speed(e) {
    const { W } = this.dims;
    return clamp(e.L * 0.65, W * 0.016, W * 0.09) * (e.sp.speed ?? 1) * e.spdK * (this.state.tank.activity ?? 1);
  }

  /** Height band an animal likes, measured from the seabed under (x, z). */
  zoneRange(e, x = e.x, z = e.z) {
    const { H } = this.dims;
    const floor = Math.max(this.ground(x, z), H - 40);
    const half = e.form === 'jelly' ? e.L * 0.7 : e.L * ((e.sp.body?.depth ?? 0.3) * 0.5 + 0.04);
    const depth = H - floor;
    const zn = e.sp.zone || 'mid';
    let r;
    if (this.ground(x, z) < H - 40) {
      // open ocean: no bottom in reach, so animals use the whole water column around the viewer
      r = zn === 'top' ? [H * 0.66, H * 0.8] : zn === 'bottom' ? [H * 0.4, H * 0.52] : [H * 0.46, H * 0.7];
      return r;
    }
    if (zn === 'top') r = [H - Math.min(depth * 0.45, 9), H - 0.8];
    else if (zn === 'bottom') r = [floor + half * 1.1, floor + Math.min(2.2, depth * 0.3)];
    else if (zn === 'all') r = [floor + 1, H - 1];
    else r = [floor + Math.min(1.2, depth * 0.15) + half, floor + Math.min(depth * 0.75, 10)];
    r[1] = Math.min(Math.max(r[1], r[0] + 0.05), H - half - 0.3);
    if (e.form === 'jelly') r[0] = Math.max(r[0], floor + e.L * 2.5);
    return r;
  }

  zoneTarget(e, x = e.x, z = e.z) { const [a, b] = this.zoneRange(e, x, z); return rand(a, b); }

  pickTarget(e) {
    const range = e.form === 'shark' || e.L > 1.2 ? 22 : e.sp.zone === 'bottom' ? 6 : 12;
    [e.tx, e.tz] = this.around(e.x, e.z, range);
    e.ty = this.zoneTarget(e, e.tx, e.tz);
    e.timer = rand(6, 16);
  }

  /** How far from the viewer an animal of this size is still worth keeping (small fish vanish sooner). */
  reach(e) { return clamp(e.L * 45, 8, this.dims.vis * 0.55); }

  /** Bring animals that wandered out of sight back to just beyond the edge of where they can be seen. */
  recycle() {
    const f = this.focus;
    const ctl = this.control.entity;
    for (const g of this.groups.values()) {
      const lead = g.members[0];
      const far = this.reach(lead), far2 = far * far;
      if (lead.behavior === 'school') {
        if ((g.cx - f.x) ** 2 + (g.cz - f.z) ** 2 < far2 || g.members.includes(ctl)) continue;
        const [x, z] = this.spotNearFocus(far * 0.55, far * 0.85);
        const dx = x - g.cx, dz = z - g.cz;
        const y0 = this.zoneTarget(lead, x, z), dy = y0 - g.cy;
        for (const m of g.members) { m.x += dx; m.z += dz; m.y += dy; m.home = null; }
        g.cx = x; g.cz = z; g.tx = x; g.tz = z; g.ty = y0;
      } else {
        for (const m of g.members) {
          if (m === ctl || (m.x - f.x) ** 2 + (m.z - f.z) ** 2 < far2) continue;
          [m.x, m.z] = this.spotNearFocus(far * 0.5, far * 0.85);
          m.y = this.zoneTarget(m);
          m.home = null;
          this.pickTarget(m);
        }
      }
    }
  }

  // ── update ─────────────────────────────────────────────────────────────

  update(dt) {
    this.t += dt;
    this.recycleTimer -= dt;
    if (this.recycleTimer <= 0) { this.recycleTimer = 0.5; this.recycle(); }
    for (const g of this.groups.values()) this.updateGroup(g, dt);
    const ctl = this.control;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (ctl.active && ctl.entity === e) BEHAVIORS.player(this, e, dt);
      else (BEHAVIORS[e.behavior] || BEHAVIORS.swim)(this, e, dt);
      this.animate(e, dt);
      if (!Number.isFinite(e.x + e.y + e.z + e.phase + e.amp + e.yaw + e.pitch)) {
        Object.assign(e, { x: 0, y: this.dims.H / 2, z: 0, vx: 0, vy: 0, vz: 0, phase: 0, amp: 0.3, yaw: 0, pitch: 0, roll: 0 });
        e.h.set(1, 0, 0);
      }
    }
  }

  updateGroup(g, dt) {
    const m = g.members;
    if (!m.length) return;
    let cx = 0, cy = 0, cz = 0;
    for (const e of m) { cx += e.x; cy += e.y; cz += e.z; }
    g.cx = cx / m.length; g.cy = cy / m.length; g.cz = cz / m.length;
    // spatial hash so schools of hundreds only look at nearby neighbours
    if (m.length > 40) {
      const cell = m[0].L * (m[0].sp.social === 'shoal' ? 4 : 3);
      const grid = g.grid || (g.grid = new Map());
      grid.clear();
      for (const e of m) {
        const k = cellKey(Math.floor(e.x / cell), Math.floor(e.y / cell), Math.floor(e.z / cell));
        let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(e);
      }
      g.cell = cell;
    } else g.grid = null;
    g.timer -= dt;
    const near = Math.hypot(g.tx - g.cx, (g.ty - g.cy) * 1.5, g.tz - g.cz) < m[0].L * 4;
    if (g.timer <= 0 || near) {
      [g.tx, g.tz] = this.around(g.cx, g.cz, 18);
      g.ty = this.zoneTarget(m[0], g.tx, g.tz);
      g.timer = rand(8, 18);
    }
  }

  steer(e, dvx, dvy, dvz, dt, agility = 1.4) {
    const k = Math.min(1, dt * agility);
    e.vx += (dvx - e.vx) * k;
    e.vy += (dvy - e.vy) * k;
    e.vz += (dvz - e.vz) * k;
    this.integrate(e, dt);
  }

  integrate(e, dt) {
    const { H, R } = this.dims;
    const driven = this.control.active && this.control.entity === e;
    if (!driven) {
      const [ya, yb] = this.zoneRange(e);
      if (e.y < ya) e.vy += (ya - e.y) * dt * 2;
      if (e.y > yb) e.vy -= (e.y - yb) * dt * 2;
    }
    // keep clear of coral heads and rocks (only the ones nearby)
    if (e.behavior !== 'lurk') {
      const ix = Math.floor(e.x / 8), iz = Math.floor(e.z / 8);
      for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) {
        const cell = this.rockGrid.get(gridKey(ix + gx, iz + gz));
        if (!cell) continue;
        for (const r of cell) {
          const dx = e.x - r.x, dy = e.y - r.y, dz = e.z - r.z;
          const rr = r.r + e.L * 0.35, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < rr * rr) {
            const d = Math.sqrt(d2) || 1, push = (rr - d) * 3;
            e.vx += dx / d * push * dt * 4; e.vy += Math.max(0, dy / d) * push * dt * 4; e.vz += dz / d * push * dt * 4;
          }
        }
      }
    }
    e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
    // the world edge turns animals around (the viewer just stops)
    const lim = R * 0.95;
    if (Math.abs(e.x) > lim) { e.x = Math.sign(e.x) * lim; e.vx = driven ? 0 : -e.vx * 0.5; }
    if (Math.abs(e.z) > lim) { e.z = Math.sign(e.z) * lim; e.vz = driven ? 0 : -e.vz * 0.5; }
    // never through the seabed or out of the water
    const floor = this.ground(e.x, e.z);
    const half = e.form === 'jelly' ? e.L * 0.2 : e.L * 0.12;
    if (e.y < floor + half && e.behavior !== 'burrow') { e.y = floor + half; if (e.vy < 0) e.vy = 0; }
    if (e.y > H - 0.15) { e.y = H - 0.15; if (e.vy > 0) e.vy = 0; }
  }

  animate(e, dt) {
    const V = this.speed(e) || 1;
    const s = Math.hypot(e.vx, e.vy, e.vz);
    const ratio = clamp(s / V, 0, 2);
    if (e.form === 'jelly') return;
    if (e.behavior !== 'burrow' && e.behavior !== 'lurk') {
      if (s > V * 0.04) {
        const driven = this.control.active && this.control.entity === e;
        const turn = driven ? 9 : (e.L > this.dims.W * 0.15 ? 1.3 : 2.8) * (e.form === 'seahorse' ? 0.5 : 1);
        const k = Math.min(1, dt * turn);
        const prevYaw = e.yaw;
        e.h.x += (e.vx / s - e.h.x) * k; e.h.y += (e.vy / s - e.h.y) * k; e.h.z += (e.vz / s - e.h.z) * k;
        e.h.normalize();
        const maxPitch = driven ? 0.92 : e.form === 'eel' ? 0.8 : e.form === 'seahorse' ? 0.15 : 0.55;
        e.h.y = clamp(e.h.y, -maxPitch, maxPitch);
        const yaw = Math.atan2(-e.h.z, e.h.x);
        let dy = yaw - prevYaw; if (dy > Math.PI) dy -= TAU; if (dy < -Math.PI) dy += TAU;
        e.yaw = yaw;
        e.yawRate += (dy / Math.max(dt, 1e-3) - e.yawRate) * Math.min(1, dt * 4);
        e.pitch = Math.asin(clamp(e.h.y, -1, 1));
      }
      const bank = e.form === 'ray' ? 0.9 : e.form === 'shark' ? 0.6 : 0.35;
      e.roll += (clamp(-e.yawRate * bank, -0.6, 0.6) - e.roll) * Math.min(1, dt * 3);
    }
    const big = clamp(1.6 - e.L / (this.dims.W * 0.22), 0.4, 1.5);
    if (e.form === 'ray') { e.phase += dt * (1.1 + 1.6 * ratio) * big * (e.rest > 0 ? 0.12 : 1); e.amp = e.rest > 0 ? 0.08 : 0.85; }
    else if (e.form === 'eel') { e.phase += dt * (2 + 4 * ratio); e.amp = e.behavior === 'burrow' || e.behavior === 'lurk' ? 0.35 : 0.9; }
    else if (e.form === 'seahorse') { e.phase += dt * 3; e.amp = 0.3; }
    else { e.phase += dt * (2.4 + 8.5 * ratio) * big; e.amp = 0.18 + 0.55 * Math.min(ratio, 1.3); }
  }

  /** Re-place the 3D objects from simulation state. */
  syncObjects(glow) {
    for (const e of this.entities) if (e.obj && !e.obj.proxy) e.obj.sync(e, this.t, glow);
    for (const b of this.batches.values()) b.sync();
  }
}

const gridKey = (x, z) => ((x * 73856093) ^ (z * 83492791)) | 0;
const cellKey = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) | 0;
function* neighbours(g, e) {
  const c = g.cell, ix = Math.floor(e.x / c), iy = Math.floor(e.y / c), iz = Math.floor(e.z / c);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const a = g.grid.get(cellKey(ix + dx, iy + dy, iz + dz));
    if (a) yield* a;
  }
}

function defaultBehavior(sp, form) {
  if (form === 'jelly') return 'pulse';
  if (form === 'shark') return sp.zone === 'bottom' ? 'bottom' : 'cruise';
  if (form === 'ray') return 'glide';
  if (form === 'seahorse') return 'perch';
  if (sp.social === 'school' || sp.social === 'baitball' || sp.social === 'shoal') return 'school';
  if (sp.zone === 'bottom') return 'bottom';
  return 'swim';
}

// ── behaviours ─────────────────────────────────────────────────────────────

function toward(e, tx, ty, tz, speed) {
  const dx = tx - e.x, dy = ty - e.y, dz = tz - e.z;
  const d = Math.hypot(dx, dy * 1.4, dz) || 1;
  const slow = Math.min(1, d / (e.L * 1.5));
  return [dx / d * speed * slow, dy / d * speed * slow * 0.6, dz / d * speed * slow, d];
}

function flee(w, e) {
  let fx = 0, fy = 0, fz = 0;
  if (!w.big.length || e.L > w.dims.W * 0.1) return [0, 0, 0];
  for (const p of w.big) {
    if (p === e) continue;
    const dx = e.x - p.x, dy = e.y - p.y, dz = e.z - p.z;
    const r = p.L * 0.9, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < r * r) { const d = Math.sqrt(d2) || 1, k = (1 - d / r) * 2.5; fx += dx / d * k; fy += dy / d * k; fz += dz / d * k; }
  }
  return [fx, fy, fz];
}

export const BEHAVIORS = {
  swim(w, e, dt) {
    const V = w.speed(e);
    e.timer -= dt;
    if (e.rest > 0) {
      e.rest -= dt;
      w.steer(e, e.h.x * V * 0.06, Math.sin(w.t + e.seed) * V * 0.05, e.h.z * V * 0.06, dt, 1);
      return;
    }
    const [dx, dy, dz, d] = toward(e, e.tx, e.ty, e.tz, V);
    if (d < e.L * 1.2 || e.timer <= 0) { w.pickTarget(e); if (Math.random() < 0.22) e.rest = rand(1.5, 5); }
    const [fx, fy, fz] = flee(w, e);
    w.steer(e, dx + fx * V, dy + fy * V, dz + fz * V, dt, e.L > w.dims.W * 0.15 ? 0.6 : 1.4);
  },

  cruise(w, e, dt) {
    const V = w.speed(e);
    e.timer -= dt;
    const [dx, dy, dz, d] = toward(e, e.tx, e.ty, e.tz, V);
    if (d < e.L * 1.5 || e.timer <= 0) { w.pickTarget(e); e.timer = rand(10, 22); }
    const s = Math.hypot(dx, dy, dz) || 1, k = V / s;
    w.steer(e, dx * k, dy * k * 0.5, dz * k, dt, 0.45);
  },

  school(w, e, dt) {
    const g = w.groups.get(e.sp.id);
    const V = w.speed(e);
    const ball = e.sp.social === 'baitball', loose = e.sp.social === 'shoal';
    let sx = 0, sy = 0, sz = 0, ax = 0, ay = 0, az = 0, cx = 0, cy = 0, cz = 0, n = 0;
    const R = e.L * (loose ? 4 : 3), R2 = R * R, sepR = e.L * (loose ? 1.4 : 0.95);
    let seen = 0;
    const near = g.grid ? neighbours(g, e) : g.members;
    for (const o of near) {
      if (o === e) continue;
      if (++seen > 40) break;
      const dx = o.x - e.x, dy = o.y - e.y, dz = o.z - e.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > R2) continue;
      n++; cx += dx; cy += dy; cz += dz; ax += o.vx; ay += o.vy; az += o.vz;
      if (d2 < sepR * sepR) { const d = Math.sqrt(d2) || 1, k = (sepR - d) / sepR; sx -= dx / d * k; sy -= dy / d * k; sz -= dz / d * k; }
    }
    let dvx, dvy, dvz;
    if (ball) {
      const rx = e.x - g.cx, rz = e.z - g.cz, ry = e.y - g.cy;
      const rad = Math.hypot(rx, rz) || 1;
      const R0 = Math.sqrt(g.members.length) * e.L * 0.42;
      const myR = R0 * Math.sqrt(0.08 + ((e.seed >> 5) % 97) / 105); // own orbit radius: a filled ball, not a ring
      const pull = (myR - rad) / R0;
      dvx = (-rz / rad + rx / rad * pull * 1.2) * V * 1.1;
      dvz = (rx / rad + rz / rad * pull * 1.2) * V * 1.1;
      const layer = (((e.seed >> 2) % 11) / 10 - 0.5) * R0 * 1.3; // each fish keeps its own height, so the ball is round
      dvy = ((g.cy + layer - e.y) / R0) * V * 0.9;
      const [gx, gy, gz] = toward({ x: g.cx, y: g.cy, z: g.cz, L: e.L }, g.tx, g.ty, g.tz, V * 0.25);
      dvx += gx + sx * V * 1.5; dvy += gy + sy * V * 1.5; dvz += gz + sz * V * 1.5;
    } else {
      const [tx, ty, tz] = toward(e, g.tx + ((e.seed % 7) - 3) * e.L * 0.6, g.ty + (((e.seed >> 3) % 5) - 2) * e.L * 0.5, g.tz + (((e.seed >> 6) % 5) - 2) * e.L * 0.5, V);
      dvx = tx; dvy = ty; dvz = tz;
      if (n) {
        const coh = loose ? 0.35 : 0.6, ali = loose ? 0.25 : 0.7;
        dvx += (cx / n) / R * V * coh + ((ax / n) - e.vx) * ali;
        dvy += (cy / n) / R * V * coh + ((ay / n) - e.vy) * ali;
        dvz += (cz / n) / R * V * coh + ((az / n) - e.vz) * ali;
      }
      dvx += sx * V * 1.6; dvy += sy * V * 1.6; dvz += sz * V * 1.6;
    }
    const [fx, fy, fz] = flee(w, e);
    dvx += fx * V * 1.5; dvy += fy * V * 1.5; dvz += fz * V * 1.5;
    const s = Math.hypot(dvx, dvy, dvz), max = V * 1.5;
    if (s > max) { dvx *= max / s; dvy *= max / s; dvz *= max / s; }
    w.steer(e, dvx, dvy, dvz, dt, 2.2);
  },

  bottom(w, e, dt) {
    const V = w.speed(e) * 0.7;
    const floorY = w.ground(e.x, e.z) + e.L * ((e.sp.body?.depth ?? 0.25) * 0.45 + 0.02);
    e.timer -= dt;
    if (e.rest > 0) { e.rest -= dt; w.steer(e, 0, (floorY - e.y) * 0.8, 0, dt, 1.5); return; }
    if (e.timer <= 0 || Math.hypot(e.tx - e.x, e.tz - e.z) < e.L) {
      [e.tx, e.tz] = w.around(e.x, e.z, 6); e.timer = rand(4, 10);
      if (Math.random() < 0.45) e.rest = rand(2, 7);
    }
    const [dx, , dz] = toward(e, e.tx, floorY, e.tz, V);
    w.steer(e, dx, (floorY - e.y) * 1.2, dz, dt, 1);
  },

  hover(w, e, dt) {
    if (!e.home) {
      const r = w.nearest(w.rocks, e.x, e.z);
      e.home = r ? { x: r.x + rand(-0.6, 0.6) * r.r, y: r.top + e.L * rand(0.3, 1.2), z: r.z + rand(-0.6, 0.6) * r.r }
        : { x: e.x, y: w.zoneTarget(e), z: e.z };
      e.tx = e.home.x; e.ty = e.home.y; e.tz = e.home.z;
    }
    const V = w.speed(e) * 0.5;
    e.timer -= dt;
    if (e.rest > 0) { e.rest -= dt; w.steer(e, 0, Math.sin(w.t * 1.3 + e.seed) * V * 0.1, 0, dt, 2); return; }
    const [dx, dy, dz, d] = toward(e, e.tx, e.ty, e.tz, V);
    if (d < e.L * 0.6 || e.timer <= 0) {
      e.tx = e.home.x + rand(-3, 3) * e.L; e.ty = e.home.y + rand(-1, 1.5) * e.L; e.tz = e.home.z + rand(-2, 2) * e.L;
      e.timer = rand(3, 7);
      e.rest = Math.random() < 0.55 ? rand(1.5, 5) : 0;
      if (Math.random() < 0.04) e.home = null;
    }
    w.steer(e, dx, dy, dz, dt, 1.6);
  },

  host(w, e, dt) {
    if (!w.hosts.length) return BEHAVIORS.hover(w, e, dt);
    if (!e.home || !e.home.host) { const h = w.nearest(w.hosts, e.x, e.z, 60); if (!h) return BEHAVIORS.hover(w, e, dt); e.home = { ...h, host: true }; }
    const V = w.speed(e) * 0.55;
    e.timer -= dt;
    const [dx, dy, dz, d] = toward(e, e.tx, e.ty, e.tz, V);
    if (d < e.L * 0.5 || e.timer <= 0) {
      e.tx = e.home.x + rand(-1.6, 1.6) * e.L; e.ty = e.home.y + rand(0, 1.8) * e.L; e.tz = e.home.z + rand(-1.6, 1.6) * e.L;
      e.timer = rand(1.5, 4);
    }
    w.steer(e, dx, dy, dz, dt, 2.4);
  },

  glide(w, e, dt) {
    const V = w.speed(e) * 0.85;
    e.timer -= dt;
    const bottom = e.sp.zone === 'bottom';
    const gy = w.ground(e.x, e.z);
    if (e.rest > 0) { e.rest -= dt; w.steer(e, 0, (gy + e.L * 0.05 - e.y), 0, dt, 1); return; }
    const [dx, dy, dz, d] = toward(e, e.tx, bottom ? w.ground(e.tx, e.tz) + e.L * 0.18 : e.ty, e.tz, V);
    if (d < e.L * 1.5 || e.timer <= 0) { w.pickTarget(e); if (bottom && Math.random() < 0.35) e.rest = rand(5, 14); }
    w.steer(e, dx, dy * 0.6, dz, dt, 0.55);
  },

  lurk(w, e, dt) {
    if (!e.home) {
      const r = w.nearest(w.rocks, e.x, e.z, 40);
      if (!r) return BEHAVIORS.bottom(w, e, dt);
      const a = rand(-0.9, 0.9) + (Math.random() < 0.5 ? 0 : Math.PI);
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a) * 0.6 + 0.5).normalize();
      const base = w.ground(r.x, r.z);
      e.home = { r, dir, y: base + Math.max(e.L * 0.06, Math.min((r.top - base) * 0.35, r.r * 0.5)) };
      e.h.copy(dir);
    }
    const { r, dir } = e.home;
    e.show = 0.45 + 0.15 * Math.sin(w.t * 0.13 + e.seed);
    const sway = Math.sin(w.t * 0.4 + e.seed) * 0.18;
    const c = Math.cos(sway), s = Math.sin(sway);
    const hx = dir.x * c - dir.z * s, hz = dir.x * s + dir.z * c;
    const reach = r.r * 0.8 + e.L * (e.show - 0.5);
    e.x = r.x + hx * reach; e.z = r.z + hz * reach; e.y = e.home.y;
    e.vx = e.vy = e.vz = 0;
    e.yaw = Math.atan2(-hz, hx);
    e.pitch = 0.08 + Math.sin(w.t * 0.3 + e.seed) * 0.06;
    e.roll = 0;
  },

  burrow(w, e, dt) {
    if (!e.home) {
      e.home = { x: e.x, z: e.z };
      e.x = e.home.x + ((e.seed % 9) - 4) * e.L * 0.25; e.z = e.home.z + (((e.seed >> 4) % 7) - 3) * e.L * 0.2;
      e.show = rand(0.3, 0.55);
    }
    let scared = false;
    const gy = w.ground(e.x, e.z);
    for (const p of w.big) if (Math.hypot(p.x - e.x, p.z - e.z) < p.L * 1.5 && p.y < gy + 3) scared = true;
    if (scared) e.hide = 3;
    e.hide = Math.max(0, e.hide - dt);
    const target = e.hide > 0 ? 0.03 : 0.38 + 0.15 * Math.sin(w.t * 0.07 + e.seed);
    e.show += (target - e.show) * Math.min(1, dt * (e.hide > 0 ? 4 : 0.4));
    e.y = gy + (e.show - 0.5) * e.L;
    e.vx = e.vy = e.vz = 0;
    e.yaw = Math.sin(w.t * 0.05 + e.seed) * 0.6;
    e.pitch = Math.PI / 2 - 0.15 + Math.sin(w.t * 0.5 + e.seed * 0.1) * 0.15;
    e.roll = 0;
  },

  perch(w, e, dt) {
    if (!e.home) {
      const p = w.nearest(w.perches, e.x, e.z, 40);
      e.home = p ? { x: p.x + rand(-0.6, 0.6) * e.L, y: p.y, z: p.z + rand(-0.6, 0.6) * e.L } : { x: e.x, y: w.zoneTarget(e), z: e.z };
      e.tx = e.home.x; e.ty = e.home.y; e.tz = e.home.z;
    }
    const V = w.speed(e) * 0.6;
    e.timer -= dt;
    const [dx, dy, dz, d] = toward(e, e.tx, e.ty + Math.sin(w.t * 0.6 + e.seed) * e.L * 0.15, e.tz, V);
    if (d < e.L * 0.3 || e.timer <= 0) {
      e.tx = e.home.x + rand(-0.8, 0.8) * e.L; e.ty = e.home.y + rand(-0.6, 0.6) * e.L; e.tz = e.home.z + rand(-0.5, 0.5) * e.L;
      e.timer = rand(6, 14);
      if (Math.random() < 0.08) e.home = null;
    }
    w.steer(e, dx, dy, dz, dt, 0.8);
  },

  pulse(w, e, dt) {
    const V = w.speed(e);
    const rate = 0.45 * (e.sp.speed ?? 0.4) / 0.4 * (0.85 + (e.seed % 10) / 30);
    e.pulse = (e.pulse + dt * rate) % 1;
    e.pulseC = pulseCurve(e.pulse);
    e.timer -= dt;
    if (e.timer <= 0) { [e.tx, e.tz] = w.around(e.x, e.z, 10); e.ty = w.zoneTarget(e, e.tx, e.tz); e.timer = rand(10, 25); }
    const dx = e.tx - e.x, dz = e.tz - e.z, dyE = (e.ty - e.y) + 4;
    const wantP = clamp(-Math.atan2(dx, Math.max(0.05, dyE)) * 0.35, -0.28, 0.28);
    const wantR = clamp(Math.atan2(dz, Math.max(0.05, dyE)) * 0.35, -0.28, 0.28);
    e.pitch += (wantP - e.pitch) * Math.min(1, dt * 0.2);
    e.roll += (wantR - e.roll) * Math.min(1, dt * 0.2);
    const below = clamp((e.ty - e.y) / 2.5, -1, 1);
    const effort = below > 0 ? 0.55 + 0.45 * below : 0.18;
    const thrust = e.pulse < 0.28 ? e.pulseC * V * 2.6 * effort : 0;
    const ux = -Math.sin(e.pitch), uy = Math.cos(e.pitch) * Math.cos(e.roll), uz = Math.sin(e.roll);
    e.vx += ux * thrust * dt * 2.2; e.vy += uy * thrust * dt * 2.2; e.vz += uz * thrust * dt * 2.2;
    const drag = Math.exp(-dt * 0.9);
    e.vx *= drag; e.vy *= drag; e.vz *= drag;
    e.vy -= V * (below < 0 ? 0.3 : 0.08) * dt;
    e.yaw = 0;
    w.integrate(e, dt);
    const k = Math.min(1, dt * 2);
    e.dragX = (e.dragX || 0) + (clamp(e.vx / e.L * 0.5, -0.3, 0.3) - (e.dragX || 0)) * k;
    e.dragY = (e.dragY || 0) + (clamp(e.vy / e.L * 0.5, -0.3, 0.3) - (e.dragY || 0)) * k;
    e.dragZ = (e.dragZ || 0) + (clamp(e.vz / e.L * 0.5, -0.3, 0.3) - (e.dragZ || 0)) * k;
  },

  /**
   * The viewer is driving. Controls (see ui.js): turn with arrows / A D / mouse, W swims faster,
   * S slows to a hover, Shift sprints, Space rises, C sinks.
   */
  player(w, e, dt) {
    const c = w.control;
    const base = w.speed(e);
    if (c.for !== e) {
      c.for = e;
      c.heading = Math.atan2(-e.h.z, e.h.x);
      c.climb = Math.asin(clamp(e.h.y, -1, 1));
      c.speed = Math.max(base * 0.8, Math.hypot(e.vx, e.vy, e.vz));
    }
    c.heading += c.yaw * 1.9 * dt + (c.mouseX || 0);
    c.climb = clamp(c.climb + c.pitch * 1.25 * dt + (c.mouseY || 0), -1.05, 1.05);
    c.mouseX = c.mouseY = 0;
    c.climb += (0 - c.climb) * Math.min(1, dt * (c.pitch || c.mouseActive ? 0 : 0.6)); // level out when you let go
    const target = base * (c.brake ? 0.12 : 1) * (1 + (c.fast ? 1.2 : 0) + (c.boost ? 2.6 : 0));
    c.speed += (target - c.speed) * Math.min(1, dt * 2.2);
    if (e.form === 'jelly') {
      e.pulse = (e.pulse + dt * (0.5 + (c.fast || c.boost ? 0.7 : 0))) % 1; e.pulseC = pulseCurve(e.pulse);
      e.pitch += ((-c.yaw * 0.35) - e.pitch) * Math.min(1, dt * 2);
      e.vx += -c.yaw * base * dt * 1.5; e.vy += ((c.rise || 0) + c.pitch + (c.fast ? 0.6 : 0)) * base * dt * 1.5 - base * 0.05 * dt;
      e.vx *= 0.98; e.vy *= 0.98; e.vz *= 0.95;
      w.integrate(e, dt);
      return;
    }
    const dir = new THREE.Vector3(Math.cos(c.heading) * Math.cos(c.climb), Math.sin(c.climb), -Math.sin(c.heading) * Math.cos(c.climb));
    const rise = (c.rise || 0) * base * 1.1;
    w.steer(e, dir.x * c.speed, dir.y * c.speed + rise, dir.z * c.speed, dt, 6);
    void UP;
  },
};
