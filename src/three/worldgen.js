// Open worlds: a wide seabed you can glide over or swim through, instead of a tank.
//   reef  – coral heads (bommies) and coral gardens split by sand channels, falling away at a reef wall
//   kelp  – a towering kelp forest over rocky ground
//   river – a clear or tea-coloured riverbed with driftwood, grass meadows and sword plants
//   ocean – open blue water with no bottom in sight
// Decor is generated from noise, built once per variant, and drawn with InstancedMesh in chunks so
// thousands of corals stay cheap (whole chunks are skipped when they are out of view).

import * as THREE from 'three';
import { BUILD, noiseFor } from './decor3d.js';
import { CORALS, CORAL_SIZES, CORAL_PALETTES } from './corals.js';

const MODELS = { ...BUILD, ...CORALS };
import { DECOR } from '../decor.js';
import { makeNoise } from './noise.js';
import { rng, clamp, smoothstep, lerp, TAU } from '../util.js';

/** R = half-size of the explorable area (m), H = surface height, size = reference length for animal sizing, vis = visibility (m). */
export const WORLDS = {
  reef: { label: 'Coral reef', R: 75, H: 17, size: 8, vis: 48, floor: true },
  kelp: { label: 'Kelp forest', R: 60, H: 22, size: 8, vis: 36, floor: true },
  river: { label: 'River', R: 32, H: 4.2, size: 2.4, vis: 18, floor: true },
  ocean: { label: 'Open ocean', R: 90, H: 45, size: 10, vis: 55, floor: false },
};

export const worldOf = (state) => WORLDS[state.world?.type] ? state.world.type : 'reef';

export function makeGround(type, seed) {
  const N = makeNoise(seed + 101);
  let fn;
  if (type === 'ocean') fn = () => -600;
  else if (type === 'river') {
    fn = (x, z) => N.fbm(x * 0.05, 0.5, z * 0.05, 3) * 0.7 + Math.abs(N.noise(x * 0.025, 3.1, z * 0.025)) * 0.6 - smoothstep(18, 34, Math.abs(x)) * -1.6;
  } else if (type === 'kelp') {
    fn = (x, z) => N.fbm(x * 0.02, 0.3, z * 0.02, 4) * 3 + Math.max(0, N.fbm(x * 0.07, 9, z * 0.07, 3)) * 2.4 - smoothstep(-25, -65, z) ** 2 * 20;
  } else {
    fn = (x, z) => {
      let y = N.fbm(x * 0.017, 1.3, z * 0.017, 4) * 3.4;            // rolling seabed
      y += Math.max(0, N.fbm(x * 0.055 + 7, 2.1, z * 0.055, 3)) * 1.8; // reef mounds
      const drop = smoothstep(-24, -62, z);                         // the reef wall falls away to the deep
      return y - drop * drop * 40;
    };
  }
  const mask = (x, z) => smoothstep(-0.34, -0.04, N.fbm(x * 0.04 + 40, 3.3, z * 0.04, 3)); // coral vs narrow sand channels (mostly coral)
  return { ground: fn, mask, N };
}

const VIVID = {
  branchcoral: ['#ff4f8f', '#3fe6d0', '#ffcf2e', '#a070ff', '#3aa8ff', '#ff7a3a', '#a8ff4a', '#ff3f6a'],
  tablecoral: ['#d8b85a', '#5fd6a8', '#ef86c8', '#a9e04a', '#ffb45a', '#7fb8ff'],
  braincoral: ['#9fe04a', '#ffae3a', '#4fe0a0', '#ff8a8a', '#c08aff', '#ffe04a'],
  softcoral: ['#ffe48a', '#b8ff7a', '#ffb0a0', '#9fe8ff', '#e0a8ff', '#ff9ad0'],
  tubesponge: ['#9b4fff', '#ff7a1a', '#ffd21a', '#ff2f6a', '#2fb0ff', '#3affb0'],
  seafan: ['#e8443f', '#9b4fd1', '#ffcc3f', '#ff7a2e', '#ff5fae'],
  anemone: ['#d9a46e', '#86d86a', '#e57a9a'],
  liverock: ['#b0907a', '#a6886f', '#9d8a76', '#b89a80'],
  rock: ['#8a8680', '#94897a', '#7d7f84'],
  starfish: ['#ff6a2a', '#d62f45', '#3a72e0', '#ffb43a'],
  seagrass: ['#62a34a', '#71b24e', '#518f3f'],
  kelp: ['#a08a33', '#b09438', '#8f7a2b'],
  driftwood: ['#5e4129', '#6e4e33', '#4a3322'],
  vallisneria: ['#5a9a3e', '#4d8a36', '#6fae4c'],
  swordplant: ['#4f9a3c', '#3f8a35', '#62a84a'],
  javafern: ['#3d6e2f', '#2f5f28'],
  stones: ['#8b8a86', '#9b8f80', '#6f7276'],
  carpet: ['#6cae3e', '#5c9e3a'],
  stemplant: ['#c8463a', '#d86a3a', '#b33a5a'],
};

/** Base size of one decor model (metres) before per-instance scaling. */
function baseSize(type) { return { h: 1, w: CORAL_SIZES[type] ?? DECOR[type].w }; }

/** Builds `n` colour/shape variants of a decor type, each a { geometry, material } pair. */
function variants(type, n, seed, palette) {
  const out = [];
  const cols = palette || CORAL_PALETTES[type] || VIVID[type] || DECOR[type].palette;
  for (let i = 0; i < n; i++) {
    const s = (seed * 31 + i * 977) >>> 0;
    const it = { id: `${type}-${i}`, type, seed: s, lod: 3 };
    const { h, w } = baseSize(type);
    const built = MODELS[type](it, w, h, cols[i % cols.length], rng(s), noiseFor(s));
    out.push({ geometry: built.object.geometry, material: built.object.material, built });
  }
  return out;
}

const CHUNK = 64;

/**
 * Scatters decor over the world and returns { group, rocks, hosts, perches, corals }.
 * `rocks` feed fish avoidance and hiding places; `hosts` are anemones; `perches` are fans/grass/kelp.
 */
export function buildWorld(type, seed, ground, mask, density = 1) {
  const W = WORLDS[type];
  const r = rng(seed * 7 + 3);
  const placements = new Map(); // `${type}:${variant}` -> [{x,y,z,s,rot}]
  const out = { group: new THREE.Group(), rocks: [], hosts: [], perches: [], corals: [] };
  const put = (t, v, x, y, z, s, rot = r() * TAU) => {
    const key = `${t}:${v}`;
    if (!placements.has(key)) placements.set(key, []);
    placements.get(key).push({ x, y, z, s, rot });
  };
  const R = W.R + 10;
  const scatter = (spacing, fn) => {
    for (let gx = -R; gx < R; gx += spacing) for (let gz = -R; gz < R; gz += spacing) {
      const x = gx + r() * spacing, z = gz + r() * spacing;
      fn(x, z);
    }
  };
  const V = 3; // variants per type
  const pick = () => Math.floor(r() * V);
  const d = clamp(density, 0.2, 2);

  if (type === 'reef') {
    // a realistic mix: stony corals dominate, with soft corals, sponges, fans and the odd anemone
    const MIX = [
      ['branchcoral', 0.16, 0.8, 0.9, -0.05], ['elkhorn', 0.06, 0.7, 0.8, -0.05], ['tablecoral', 0.09, 0.7, 0.7, -0.1],
      ['braincoral', 0.12, 0.5, 0.8, -0.2], ['pillarcoral', 0.05, 0.8, 1, -0.05], ['platecoral', 0.08, 0.5, 0.5, -0.05],
      ['bubblecoral', 0.04, 0.3, 0.25, -0.05], ['softcoral', 0.1, 0.6, 0.6, -0.1], ['tubesponge', 0.07, 0.6, 0.7, -0.1],
      ['barrelsponge', 0.04, 0.8, 0.9, -0.1], ['seawhip', 0.06, 0.8, 0.8, -0.05], ['seafan', 0.07, 1, 1.2, -0.1],
      ['anemone', 0.03, 0.7, 0.5, -0.05], ['zoanthids', 0.03, 0.25, 0.15, -0.01],
    ];
    const total = MIX.reduce((a, m) => a + m[1], 0);
    const coral = (cx, cy, cz, big = 1) => {
      let roll = r() * total, m = MIX[0];
      for (const it of MIX) { if ((roll -= it[1]) <= 0) { m = it; break; } }
      const [t, , s0, sv, dy] = m;
      const sc = (s0 + r() * sv) * (t === 'anemone' || t === 'zoanthids' ? 1 : big);
      put(t, t === 'anemone' ? Math.floor(r() * 3) : pick(), cx, cy + dy, cz, sc);
      if (t === 'anemone') out.hosts.push({ x: cx, y: cy + 0.45, z: cz });
      if (t === 'seafan' || t === 'seawhip') out.perches.push({ x: cx, y: cy + 0.7, z: cz });
    };
    // coral heads, crowned with gardens
    scatter(4.6 / Math.sqrt(d), (x, z) => {
      const m = mask(x, z);
      if (r() > m * 0.95) return;
      const y = ground(x, z);
      const s = 1.2 + r() * 2.4; // height of the head
      put('liverock', pick(), x, y - 0.25, z, s);
      out.rocks.push({ x, y: y + s * 0.4, z, r: s * 0.75, top: y + s * 0.85 });
      const n = 4 + Math.floor(r() * 6);
      for (let i = 0; i < n; i++) {
        const ang = r() * TAU, rr = Math.sqrt(r()) * s * 0.55;
        coral(x + Math.cos(ang) * rr, y + s * (0.5 + r() * 0.3), z + Math.sin(ang) * rr);
      }
      // encrusting colour on the rock itself: zoanthid carpets and the occasional giant clam
      for (let i = 0; i < 1 + Math.floor(r() * 3); i++) {
        const ang = r() * TAU, rr = s * (0.3 + r() * 0.35);
        put('zoanthids', pick(), x + Math.cos(ang) * rr, y + s * (0.35 + r() * 0.35), z + Math.sin(ang) * rr, 0.2 + r() * 0.2, ang);
      }
      if (r() < 0.12) put('giantclam', pick(), x + (r() - 0.5) * s, y + s * 0.55, z + (r() - 0.5) * s, 0.25 + r() * 0.2);
    });
    // coral gardens carpeting the ground between heads
    scatter(2.2 / Math.sqrt(d), (x, z) => {
      const m = mask(x, z);
      if (r() > m * 0.8) return;
      coral(x, ground(x, z), z, 0.85);
    });
    // seagrass and sea stars in the sand channels
    scatter(2.4, (x, z) => {
      const m = mask(x, z);
      if (m > 0.4 || r() > 0.45) return;
      const y = ground(x, z);
      if (r() < 0.8) { put('seagrass', Math.floor(r() * 3), x, y - 0.03, z, 0.35 + r() * 0.4); if (r() < 0.1) out.perches.push({ x, y: y + 0.3, z }); }
      else put('starfish', Math.floor(r() * 4), x, y + 0.01, z, 0.14 + r() * 0.12);
    });
    // big sea fans and table corals along the wall
    scatter(3.6, (x, z) => {
      if (z > -24 || r() > 0.55) return;
      const y = ground(x, z);
      if (r() < 0.6) put('seafan', pick(), x, y - 0.1, z, 1.6 + r() * 2.2);
      else put('tablecoral', pick(), x, y - 0.1, z, 1.2 + r() * 1.2);
    });
  } else if (type === 'kelp') {
    scatter(7.5 / Math.sqrt(d), (x, z) => {
      if (r() > mask(x, z) * 0.8) return;
      const y = ground(x, z);
      put('kelp', Math.floor(r() * 3), x, y - 0.1, z, W.H - y - 0.6 - r() * 3);
      out.perches.push({ x, y: y + 4 + r() * 6, z });
    });
    scatter(9, (x, z) => {
      if (r() > 0.45) return;
      const y = ground(x, z), s = 1 + r() * 2.5;
      put('rock', Math.floor(r() * 3), x, y - 0.2, z, s);
      out.rocks.push({ x, y: y + s * 0.4, z, r: s * 0.8, top: y + s * 0.9 });
    });
    scatter(3, (x, z) => {
      if (r() > 0.25) return;
      const y = ground(x, z);
      if (r() < 0.8) put('seagrass', Math.floor(r() * 3), x, y - 0.03, z, 0.4 + r() * 0.4);
      else put('starfish', Math.floor(r() * 4), x, y + 0.01, z, 0.15 + r() * 0.1);
    });
  } else if (type === 'river') {
    scatter(8 / Math.sqrt(d), (x, z) => {
      if (r() > 0.4) return;
      const y = ground(x, z), s = 0.9 + r() * 1.3;
      put('driftwood', Math.floor(r() * 3), x, y - 0.05, z, s);
      out.rocks.push({ x, y: y + s * 0.3, z, r: s * 0.6, top: y + s * 0.7 });
      if (r() < 0.5) put('javafern', Math.floor(r() * 2), x + 0.3, y + s * 0.3, z, 0.35 + r() * 0.2);
    });
    scatter(2.8 / Math.sqrt(d), (x, z) => {
      const m = mask(x, z);
      if (r() > m * 0.7) return;
      const y = ground(x, z), roll = r();
      if (roll < 0.55) { put('vallisneria', Math.floor(r() * 3), x, y - 0.03, z, 0.8 + r() * 1.3); if (r() < 0.1) out.perches.push({ x, y: y + 0.6, z }); }
      else if (roll < 0.75) put('swordplant', Math.floor(r() * 3), x, y - 0.03, z, 0.5 + r() * 0.5);
      else if (roll < 0.88) put('stemplant', Math.floor(r() * 3), x, y - 0.03, z, 0.6 + r() * 0.6);
      else put('carpet', Math.floor(r() * 2), x, y - 0.01, z, 0.15 + r() * 0.1);
    });
    scatter(3.5, (x, z) => {
      if (r() > 0.3) return;
      const y = ground(x, z);
      put('stones', Math.floor(r() * 3), x, y - 0.03, z, 0.15 + r() * 0.25);
    });
  }

  // build instanced chunks
  const built = new Map();
  const getVariants = (t) => { if (!built.has(t)) built.set(t, variants(t, t === 'anemone' ? 3 : t === 'kelp' || t === 'driftwood' || t === 'rock' || t === 'seagrass' || t === 'vallisneria' || t === 'swordplant' || t === 'stemplant' || t === 'stones' ? 3 : t === 'javafern' || t === 'carpet' ? 2 : t === 'starfish' ? 4 : V, seed + t.length * 13)); return built.get(t); };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const [key, list] of placements) {
    const [t, vs] = key.split(':');
    const vr = getVariants(t)[+vs];
    if (!vr) continue;
    const chunks = new Map();
    for (const it of list) {
      const ck = `${Math.floor(it.x / CHUNK)},${Math.floor(it.z / CHUNK)}`;
      if (!chunks.has(ck)) chunks.set(ck, []);
      chunks.get(ck).push(it);
    }
    for (const items of chunks.values()) {
      const im = new THREE.InstancedMesh(vr.geometry, vr.material, items.length);
      im.name = t;
      items.forEach((it, i) => {
        q.setFromAxisAngle(up, it.rot);
        m4.compose(p.set(it.x, it.y, it.z), q, sc.setScalar(it.s));
        im.setMatrixAt(i, m4);
      });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.receiveShadow = true;
      im.castShadow = false;
      out.group.add(im);
    }
    if (vr.built.coral && !out.corals.includes(vr.material)) out.corals.push(vr.material);
  }
  out.count = [...placements.values()].reduce((a, l) => a + l.length, 0);
  return out;
}

void lerp;
