// Realistic corals, sponges and clams for the open reef.
// Every model gets a procedural surface texture used both as colour detail and as a bump map:
//   corallites – tiny cups covering stony corals (staghorn, elkhorn, table, plate)
//   meander    – the winding valleys of a brain coral
//   polyps     – the fuzzy extended polyps of pillar and leather corals
//   pores      – sponge openings
// Shapes are built from tapered tubes, lathes and sculpted blobs. All models have their base at
// y = 0 and a nominal height of 1, and are scaled per placement by worldgen.js.

import * as THREE from 'three';
import { prep, merge, blob, colorize, solidUV, BUILD } from './decor3d.js';
import { enhance } from './shaders.js';
import { makeCanvas, mix, shade, TAU, clamp } from '../util.js';

// ── textures ───────────────────────────────────────────────────────────────

const texCache = new Map();

/** Draws into a tileable canvas: `fn(ctx, size, wrap)` where wrap(draw) repeats a draw across edges. */
function tile(size, base, fn) {
  const c = makeCanvas(size, size), x = c.getContext('2d');
  x.fillStyle = base;
  x.fillRect(0, 0, size, size);
  const wrap = (draw) => { for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { x.save(); x.translate(ox, oy); draw(x); x.restore(); } };
  fn(x, size, wrap);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let seedN = 1;
const rnd = () => { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; };

export function coralTexture(kind) {
  if (texCache.has(kind)) return texCache.get(kind);
  seedN = kind.length * 7919 + 17;
  let t;
  if (kind === 'corallites') {
    t = tile(256, '#d9d9d9', (x, s, wrap) => {
      for (let i = 0; i < 1100; i++) {
        const px = rnd() * s, py = rnd() * s, r = 2.2 + rnd() * 2.6;
        wrap((c) => {
          const g = c.createRadialGradient(px, py, 0, px, py, r * 1.5);
          g.addColorStop(0, '#5a5a5a'); g.addColorStop(0.45, '#8a8a8a'); g.addColorStop(0.7, '#ffffff'); g.addColorStop(1, 'rgba(217,217,217,0)');
          c.fillStyle = g; c.beginPath(); c.arc(px, py, r * 1.5, 0, TAU); c.fill();
        });
      }
    });
  } else if (kind === 'meander') {
    t = tile(512, '#ececec', (x, s, wrap) => {
      // streamlines of a tileable flow field make long winding parallel valleys
      const field = (u, v) => TAU * (0.5 * Math.sin(TAU * (2 * u + v)) + 0.5 * Math.cos(TAU * (3 * v - u)) + 0.25 * Math.sin(TAU * (u * 4 - v * 2)));
      const lines = [];
      // seed streamlines on a jittered grid so valleys are evenly spaced, like the real thing
      for (let gy = 0; gy < 22; gy++) for (let gx = 0; gx < 22; gx++) {
        let u = (gx + 0.5 + (rnd() - 0.5) * 0.6) / 22, v = (gy + 0.5 + (rnd() - 0.5) * 0.6) / 22;
        const pts = [[u * s, v * s]];
        for (let k = 0; k < 26; k++) { const a = field(u, v); u += Math.cos(a) * 0.005; v += Math.sin(a) * 0.005; pts.push([u * s, v * s]); }
        lines.push(pts);
      }
      x.lineCap = 'round'; x.lineJoin = 'round';
      const stroke = (style, w) => wrap((c) => {
        c.strokeStyle = style; c.lineWidth = w;
        for (const pts of lines) { c.beginPath(); pts.forEach(([a, b], k) => (k ? c.lineTo(a, b) : c.moveTo(a, b))); c.stroke(); }
      });
      stroke('#9a9a9a', 8);
      stroke('#7a7a7a', 3);
    });
  } else if (kind === 'polyps') {
    t = tile(256, '#a8a8a8', (x, s, wrap) => {
      for (let i = 0; i < 700; i++) {
        const px = rnd() * s, py = rnd() * s, r = 2 + rnd() * 2.5;
        wrap((c) => {
          c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1;
          c.beginPath();
          for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + rnd() * 0.3; c.moveTo(px, py); c.lineTo(px + Math.cos(a) * r * 1.8, py + Math.sin(a) * r * 1.8); }
          c.stroke();
          c.fillStyle = '#f4f4f4'; c.beginPath(); c.arc(px, py, r * 0.55, 0, TAU); c.fill();
        });
      }
    });
  } else if (kind === 'pores') {
    t = tile(256, '#cfcfcf', (x, s, wrap) => {
      for (let i = 0; i < 520; i++) {
        const px = rnd() * s, py = rnd() * s, r = 1.5 + rnd() * 3.5;
        wrap((c) => { c.fillStyle = `rgba(40,40,40,${0.35 + rnd() * 0.4})`; c.beginPath(); c.ellipse(px, py, r, r * (0.6 + rnd() * 0.5), rnd() * 3, 0, TAU); c.fill(); });
      }
    });
  } else if (kind === 'mantle') {
    t = tile(256, '#d8d8d8', (x, s, wrap) => {
      for (let i = 0; i < 400; i++) {
        const px = rnd() * s, py = rnd() * s, r = 2 + rnd() * 7;
        wrap((c) => { c.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.8)' : 'rgba(80,80,80,0.5)'; c.beginPath(); c.ellipse(px, py, r, r * 0.6, rnd() * 3, 0, TAU); c.fill(); });
      }
    });
  }
  texCache.set(kind, t);
  return t;
}

function coralMat(kind, { repeat = [4, 4], bump = 3, rough = 0.85, sway = null, side = THREE.FrontSide, extra = {} } = {}) {
  const tex = coralTexture(kind).clone();
  tex.repeat.set(repeat[0], repeat[1]);
  tex.needsUpdate = true;
  return enhance(new THREE.MeshStandardMaterial({ vertexColors: true, map: tex, bumpMap: tex, bumpScale: bump, roughness: rough, metalness: 0, side, ...extra }), { caustics: true, sway });
}

// ── geometry helpers ───────────────────────────────────────────────────────

const UP = new THREE.Vector3(0, 1, 0);

/** A tube along points whose radius tapers from r0 to r1. Keeps the tube's own UVs (u along, v around). */
function taperTube(points, r0, r1, radial = 7, seg = 8) {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const ring = Math.floor(i / (radial + 1)), u = ring / seg;
    const c = curve.getPointAt(Math.min(1, u));
    const r = r0 + (r1 - r0) * u;
    p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r);
  }
  g.computeVertexNormals();
  return g;
}

/** Spherical texture coordinates for blob-like shapes. */
function sphereUV(g) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, y, z) || 1;
    uv[i * 2] = Math.atan2(z, x) / TAU + 0.5;
    uv[i * 2 + 1] = Math.acos(clamp(y / r, -1, 1)) / Math.PI;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Planar (top-down) texture coordinates. */
function planarUV(g, scale = 1) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * scale; uv[i * 2 + 1] = p.getZ(i) * scale; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

const C = (h) => new THREE.Color(h);
const vary = (N, x, y, z, k = 1) => 1 + N.noise(x * 6 * k, y * 6 * k, z * 6 * k) * 0.18;

// ── models ─────────────────────────────────────────────────────────────────

export const CORALS = {
  /** Staghorn (Acropora cervicornis): long antler-like branches with pale growing tips. */
  branchcoral(it, w, h, color, r, N) {
    const parts = [];
    const base = C(shade(color, -0.2)), body = C(color), tip = C(mix(color, '#fff7ea', 0.7));
    const grow = (p, dir, len, rad, depth) => {
      const bend = new THREE.Vector3((r() - 0.5) * 0.5, 0.2, (r() - 0.5) * 0.5);
      const mid = p.clone().addScaledVector(dir, len * 0.5).addScaledVector(bend, len * 0.15);
      const q = p.clone().addScaledVector(dir, len).addScaledVector(bend, len * 0.1);
      const g = taperTube([p, mid, q], rad, rad * 0.72, 5, 4);
      colorize(g, (c, x, y, z) => c.copy(base).lerp(body, clamp(y / (h * 0.5), 0, 1)).lerp(tip, depth === 0 ? clamp((y - q.y + len * 0.35) / (len * 0.35), 0, 1) : 0).multiplyScalar(vary(N, x, y, z)));
      parts.push(prep(g));
      if (depth === 0) return;
      const n = r() < 0.4 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const a = r() * TAU;
        const nd = dir.clone().multiplyScalar(0.55).add(new THREE.Vector3(Math.cos(a) * 0.6, 0.45, Math.sin(a) * 0.6)).normalize();
        grow(q, nd, len * (0.8 + r() * 0.2), rad * 0.74, depth - 1);
      }
    };
    const trunks = 6 + Math.floor(r() * 4);
    for (let i = 0; i < trunks; i++) {
      const a = r() * TAU, rr = r() * w * 0.25;
      grow(new THREE.Vector3(Math.cos(a) * rr, 0, Math.sin(a) * rr), new THREE.Vector3(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize(), h * (0.3 + r() * 0.14), h * 0.05, 2);
    }
    return { object: new THREE.Mesh(merge(parts), coralMat('corallites', { repeat: [6, 2], bump: 4, rough: 0.75 })), coral: true };
  },

  /** Elkhorn (Acropora palmata): broad, flattened antlers spreading out and up from a short trunk. */
  elkhorn(it, w, h, color, r, N) {
    const parts = [];
    const base = C(shade(color, -0.3)), body = C(color), tip = C(mix(color, '#fff1d0', 0.45));
    const grow = (p, dir, len, rad, depth) => {
      const q = p.clone().addScaledVector(dir, len);
      const g = new THREE.CylinderGeometry(rad * 0.75, rad, len, 12, 4);
      g.scale(1, 1, 0.28); // flattened like a palm
      // round the far end into a blade
      const pp = g.attributes.position;
      for (let i = 0; i < pp.count; i++) if (pp.getY(i) > len * 0.49) pp.setY(i, pp.getY(i) + rad * 0.3 * (1 - (pp.getX(i) / (rad * 0.75)) ** 2));
      g.translate(0, len / 2, 0);
      const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir));
      g.translate(p.x, p.y, p.z);
      g.computeVertexNormals();
      colorize(g, (c, x, y, z) => c.copy(base).lerp(body, clamp(y / (h * 0.35), 0, 1)).lerp(tip, depth === 0 ? clamp((y - p.y) / len, 0, 1) * 0.8 : 0).multiplyScalar(vary(N, x, y, z)));
      parts.push(prep(g));
      if (depth === 0) return;
      const n = depth === 2 ? 3 + Math.floor(r() * 2) : 2 + (r() < 0.4 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const a = Math.atan2(dir.z, dir.x) + (i - (n - 1) / 2) * (0.7 + r() * 0.3) + (depth === 2 ? r() * TAU : 0);
        const nd = new THREE.Vector3(Math.cos(a), 0.3 + r() * 0.45, Math.sin(a)).normalize();
        grow(q, nd, len * (1.05 + r() * 0.3), rad * 0.72, depth - 1);
      }
      void side;
    };
    grow(new THREE.Vector3(0, 0, 0), UP.clone(), h * 0.22, w * 0.055, 2);
    return { object: new THREE.Mesh(merge(parts), coralMat('corallites', { repeat: [3, 3], bump: 3, rough: 0.8 })), coral: true };
  },

  /** Table coral (Acropora hyacinthus): a flat plate of fused branchlets on a short stalk. */
  tablecoral(it, w, h, color, r, N) {
    const parts = [];
    const stalk = new THREE.CylinderGeometry(w * 0.05, w * 0.09, h * 0.7, 12, 2);
    stalk.translate(0, h * 0.35, 0);
    colorize(stalk, (c) => c.set(shade(color, -0.35)));
    parts.push(prep(stalk));
    const tiers = r() < 0.35 ? 2 : 1;
    for (let k = 0; k < tiers; k++) {
      const R = (w / 2) * (k ? 0.7 : 1), y0 = h * (0.72 - k * 0.28);
      const disc = new THREE.CylinderGeometry(R, R * 0.9, h * 0.035, 72, 3);
      const p = disc.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), d = Math.hypot(x, z) / R;
        const edge = 1 + N.noise(Math.cos(a) * 2 + k, Math.sin(a) * 2, 3) * 0.28;
        p.setX(i, x * edge); p.setZ(i, z * edge * 0.92);
        p.setY(i, p.getY(i) + Math.pow(d, 2) * h * 0.04); // rim curls up slightly
      }
      disc.computeVertexNormals();
      disc.translate(0, y0, 0);
      planarUV(disc, 3 / w);
      colorize(disc, (c, x, y, z, ny) => c.set(color).lerp(C(shade(color, ny > 0 ? 0.18 : -0.45)), 0.6).multiplyScalar(vary(N, x, y, z)));
      parts.push(prep(disc));
    }
    return { object: new THREE.Mesh(merge(parts), coralMat('corallites', { repeat: [2, 2], bump: 2.5, rough: 0.8 })), coral: true };
  },

  /** Brain coral: a dome covered in deep, winding valleys. */
  braincoral(it, w, h, color, r, N) {
    const g = blob(w / 2, h, w / 2 * 0.92, N, { rough: 0.05, freq: 1, detail: it.lod ? it.lod + 1 : 5, seed: r() * 30 });
    sphereUV(g);
    colorize(g, (c, x, y, z, ny) => c.set(color).multiplyScalar(vary(N, x, y, z, 0.6) * (0.85 + 0.15 * Math.max(0, ny))));
    return { object: new THREE.Mesh(prep(g), coralMat('meander', { repeat: [6, 3], bump: 5, rough: 0.7 })), coral: true };
  },

  /** Pillar coral (Dendrogyra cylindrus): upright columns furred with polyps. */
  pillarcoral(it, w, h, color, r, N) {
    const parts = [];
    const n = 4 + Math.floor(r() * 6);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, rr = Math.sqrt(r()) * w * 0.32, ch = h * (0.45 + r() * 0.55), rad = w * (0.06 + r() * 0.04);
      const col = new THREE.CylinderGeometry(rad, rad * 1.15, ch, 16, 6, true);
      col.translate(Math.cos(a) * rr, ch / 2, Math.sin(a) * rr);
      const top = new THREE.SphereGeometry(rad, 16, 6, 0, TAU, 0, Math.PI / 2);
      top.translate(Math.cos(a) * rr, ch, Math.sin(a) * rr);
      for (const g of [col, top]) { colorize(g, (c, x, y, z) => c.set(color).multiplyScalar(vary(N, x, y, z) * (0.8 + 0.25 * y / h))); parts.push(prep(g)); }
    }
    return { object: new THREE.Mesh(merge(parts), coralMat('polyps', { repeat: [3, 5], bump: 2.5, rough: 0.95, sway: { amp: 0.004, freq: 0.9, height: 1 } })), coral: true };
  },

  /** Plate / cup coral (Turbinaria): thin whorled plates opening upward with wavy rims. */
  platecoral(it, w, h, color, r, N) {
    const parts = [];
    const n = 1 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const u = i / 10; pts.push(new THREE.Vector2(w * 0.04 + (w / 2) * (0.25 + 0.75 * u ** 1.6) * (1 - k * 0.22), h * u * (1 - k * 0.2))); }
      const g = new THREE.LatheGeometry(pts, 32);
      const p = g.attributes.position;
      const ph = r() * TAU, lobes = 5 + Math.floor(r() * 4);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
        const k2 = 1 + Math.sin(a * lobes + ph) * 0.1 * (y / h);
        p.setXYZ(i, x * k2, y + Math.sin(a * lobes + ph) * h * 0.06 * (y / h), z * k2);
      }
      g.computeVertexNormals();
      g.rotateY(r() * TAU);
      g.translate((r() - 0.5) * w * 0.25, k * h * 0.12, (r() - 0.5) * w * 0.25);
      colorize(g, (c, x, y, z) => c.set(color).lerp(C(mix(color, '#ffffff', 0.3)), clamp(y / h, 0, 1) * 0.5).multiplyScalar(vary(N, x, y, z)));
      parts.push(prep(g));
    }
    return { object: new THREE.Mesh(merge(parts), coralMat('corallites', { repeat: [10, 3], bump: 2.5, rough: 0.8, side: THREE.DoubleSide })), coral: true };
  },

  /** Bubble coral (Plerogyra): a mound of grape-like, softly glowing vesicles. */
  bubblecoral(it, w, h, color, r) {
    const parts = [];
    const n = 30 + Math.floor(r() * 18);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, t = Math.sqrt(r()), rr = t * w * 0.45;
      const y = h * 0.75 * Math.sqrt(Math.max(0, 1 - t * t)) + h * 0.1;
      const s = new THREE.SphereGeometry(w * (0.07 + r() * 0.06), 7, 5);
      s.translate(Math.cos(a) * rr, y, Math.sin(a) * rr);
      parts.push(prep(solidUV(s), mix(color, '#ffffff', r() * 0.3)));
    }
    return { object: new THREE.Mesh(merge(parts), enhance(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0, emissive: new THREE.Color(color).multiplyScalar(0.12) }), { caustics: true })), coral: true };
  },

  /** Leather coral (Sarcophyton): a stalk topped with a lobed, polyp-furred cap. */
  softcoral(it, w, h, color, r, N) {
    const parts = [];
    const stem = new THREE.CylinderGeometry(w * 0.15, w * 0.2, h * 0.62, 18, 3);
    stem.translate(0, h * 0.31, 0);
    colorize(stem, (c, x, y, z) => c.set(shade(color, -0.12)).multiplyScalar(vary(N, x, y, z)));
    parts.push(prep(stem));
    const cap = new THREE.SphereGeometry(1, 48, 16, 0, TAU, 0, Math.PI / 2);
    const p = cap.attributes.position, lobes = 5 + Math.floor(r() * 4), ph = r() * TAU;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), rim = 1 - y;
      const k = 1 + Math.sin(a * lobes + ph) * 0.14 * rim;
      p.setXYZ(i, x * k * w / 2, y * h * 0.22 - Math.cos(a * lobes + ph) * h * 0.05 * rim + h * 0.6, z * k * w / 2);
    }
    cap.computeVertexNormals();
    colorize(cap, (c, x, y, z) => c.set(color).multiplyScalar(vary(N, x, y, z)));
    parts.push(prep(cap));
    return { object: new THREE.Mesh(merge(parts), coralMat('polyps', { repeat: [4, 4], bump: 2, rough: 0.95, sway: { amp: w * 0.015, freq: 0.6, height: h } })), coral: true };
  },

  /** Tube sponges: rough-walled tubes with dark openings. */
  tubesponge(it, w, h, color, r, N) {
    const parts = [];
    const n = 3 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const th = h * (0.45 + r() * 0.55), rad = w * (0.1 + r() * 0.06);
      const lean = new THREE.Vector3((r() - 0.5) * 0.4, 1, (r() - 0.5) * 0.4).normalize();
      const pos = new THREE.Vector3((r() - 0.5) * w * 0.5, 0, (r() - 0.5) * w * 0.4);
      const g = new THREE.CylinderGeometry(rad, rad * 0.8, th, 18, 6, true);
      g.translate(0, th / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, lean));
      g.translate(pos.x, 0, pos.z);
      colorize(g, (c, x, y, z) => c.set(color).multiplyScalar(vary(N, x, y, z) * (0.7 + 0.4 * (y / th))));
      parts.push(prep(g));
      const top = pos.clone().addScaledVector(lean, th * 0.97);
      const hole = new THREE.CircleGeometry(rad * 0.92, 18);
      hole.rotateX(-Math.PI / 2);
      hole.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, lean));
      hole.translate(top.x, top.y, top.z);
      parts.push(prep(solidUV(hole), shade(color, -0.75)));
    }
    return { object: new THREE.Mesh(merge(parts), coralMat('pores', { repeat: [4, 3], bump: 3, rough: 0.95, side: THREE.DoubleSide })), coral: true };
  },

  /** Giant barrel sponge (Xestospongia muta): a ribbed barrel open at the top. */
  barrelsponge(it, w, h, color, r, N) {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push(new THREE.Vector2((w / 2) * (0.62 + 0.38 * u - 0.12 * Math.sin(u * Math.PI)), h * u)); }
    const lip = (w / 2) * 0.88;
    pts.push(new THREE.Vector2(lip, h * 1.0), new THREE.Vector2(lip * 0.9, h * 0.96), new THREE.Vector2(lip * 0.88, h * 0.7));
    const g = new THREE.LatheGeometry(pts, 64);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
      const k = 1 + Math.max(0, Math.sin(a * 22)) * 0.05 + N.noise(x * 3, y * 3, z * 3) * 0.04;
      p.setXYZ(i, x * k, y, z * k);
    }
    g.computeVertexNormals();
    colorize(g, (c, x, y, z) => c.set(color).multiplyScalar(vary(N, x, y, z) * (0.75 + 0.3 * y / h)));
    const inner = new THREE.CircleGeometry(lip * 0.86, 32);
    inner.rotateX(-Math.PI / 2);
    inner.translate(0, h * 0.7, 0);
    return { object: new THREE.Mesh(merge([prep(g), prep(solidUV(inner), shade(color, -0.8))]), coralMat('pores', { repeat: [16, 3], bump: 3, rough: 1, side: THREE.DoubleSide })), coral: true };
  },

  /** Sea whips (gorgonians): thin, flexible rods that sway in the current. */
  seawhip(it, w, h, color, r) {
    const parts = [];
    const n = 7 + Math.floor(r() * 8);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, len = h * (0.55 + r() * 0.45);
      const lean = new THREE.Vector3(Math.cos(a) * 0.25, 1, Math.sin(a) * 0.25).normalize();
      const p0 = new THREE.Vector3((r() - 0.5) * w * 0.3, 0, (r() - 0.5) * w * 0.3);
      const pts = [p0];
      for (let k = 1; k <= 4; k++) pts.push(p0.clone().addScaledVector(lean, len * k / 4).add(new THREE.Vector3((r() - 0.5) * 0.06, 0, (r() - 0.5) * 0.06)));
      const g = taperTube(pts, h * 0.012, h * 0.004, 5, 10);
      parts.push(prep(solidUV(g), shade(color, (r() - 0.5) * 0.3)));
    }
    return { object: new THREE.Mesh(merge(parts), coralMat('polyps', { repeat: [1, 1], bump: 1, rough: 0.9, sway: { amp: h * 0.1, freq: 0.7, height: h } })), perch: true, coral: true };
  },

  /** Giant clam (Tridacna): a fluted shell with a vivid, speckled mantle. */
  giantclam(it, w, h, color, r, N) {
    const shell = new THREE.SphereGeometry(1, 48, 16, 0, TAU, Math.PI * 0.42, Math.PI * 0.58);
    const p = shell.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
      const flute = 1 + Math.max(0, Math.sin(a * 5)) * 0.12;
      p.setXYZ(i, x * w / 2 * flute, (y + 0.25) * h * 0.9, z * w / 2 * 0.62 * flute);
    }
    shell.computeVertexNormals();
    colorize(shell, (c, x, y, z) => c.set('#e6dfca').multiplyScalar(vary(N, x, y, z)));
    const mantle = new THREE.SphereGeometry(1, 40, 8, 0, TAU, 0, Math.PI * 0.3);
    const m = mantle.attributes.position;
    for (let i = 0; i < m.count; i++) {
      const x = m.getX(i), y = m.getY(i), z = m.getZ(i), a = Math.atan2(z, x);
      m.setXYZ(i, x * w * 0.47 * (1 + Math.sin(a * 9) * 0.04), h * 0.05 + y * h * 0.12, z * w * 0.27);
    }
    mantle.computeVertexNormals();
    mantle.translate(0, h * 0.18, 0);
    const mat = coralMat('mantle', { repeat: [3, 2], bump: 1, rough: 0.35, extra: { emissive: new THREE.Color(color).multiplyScalar(0.15) } });
    return { object: new THREE.Mesh(merge([prep(sphereUV(shell)), prep(sphereUV(mantle), color)]), mat), coral: true };
  },

  /** Zoanthids: carpets of small, brightly two-toned polyps. */
  zoanthids(it, w, h, color, r) {
    const parts = [];
    const center = r() < 0.5 ? '#ff7a2a' : '#ffe04a';
    const n = 16 + Math.floor(r() * 14);
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, rr = Math.sqrt(r()) * w * 0.45, s = 0.7 + r() * 0.6;
      const col = new THREE.CylinderGeometry(w * 0.06 * s, w * 0.055 * s, h * 0.35 * s, 6, 1);
      col.translate(Math.cos(a) * rr, h * 0.17 * s, Math.sin(a) * rr);
      parts.push(prep(solidUV(col), shade(color, -0.45)));
      const disc = new THREE.CircleGeometry(w * 0.07 * s, 8);
      disc.rotateX(-Math.PI / 2);
      disc.translate(Math.cos(a) * rr, h * 0.35 * s + 0.002, Math.sin(a) * rr);
      colorize(disc, (c, x, y, z) => { const d = Math.hypot(x - Math.cos(a) * rr, z - Math.sin(a) * rr) / (w * 0.06 * s); c.set(d < 0.4 ? center : color); });
      parts.push(prep(solidUV(disc)));
    }
    return { object: new THREE.Mesh(merge(parts), enhance(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: new THREE.Color(color).multiplyScalar(0.1) }), { caustics: true })), coral: true };
  },
};

/** Rocks keep their sculpted shapes but gain a porous, pitted surface. */
function texturedRock(kind) {
  return (it, w, h, color, r, N) => {
    const built = BUILD[kind](it, w, h, color, r, N);
    sphereUV(built.object.geometry);
    built.object.material = coralMat('pores', { repeat: [16, 8], bump: 2, rough: 0.95 });
    return built;
  };
}
CORALS.liverock = texturedRock('liverock');
CORALS.rock = texturedRock('rock');

/** Width ÷ height of each model (heights are 1). */
export const CORAL_SIZES = {
  branchcoral: 1.2, elkhorn: 1.6, tablecoral: 2.4, braincoral: 1.6, pillarcoral: 0.8, platecoral: 1.3, bubblecoral: 1.3,
  softcoral: 1.1, tubesponge: 0.8, barrelsponge: 0.9, seawhip: 0.5, giantclam: 1.8, zoanthids: 2.2,
};

/** Natural reef colours, with the vivid accents real reefs have (sponges, clams, zoanthids, fans). */
export const CORAL_PALETTES = {
  branchcoral: ['#c7a171', '#b88f62', '#d8bc8c', '#8fb1d8', '#a88cc8', '#c9a0a8'],
  elkhorn: ['#c99a52', '#b9874c', '#d8ac62', '#c49a6a'],
  tablecoral: ['#a6b47c', '#c7aa88', '#88aeb4', '#b493b8', '#c8b874'],
  braincoral: ['#a09254', '#bca462', '#86b07c', '#c98f6e', '#a8bc60', '#d2b878'],
  pillarcoral: ['#d0bd92', '#b49c74', '#c8b48a'],
  platecoral: ['#d4b24c', '#98c07c', '#b57e9e', '#c9a85a'],
  bubblecoral: ['#e8f0dc', '#d6ead0', '#eee6d2'],
  softcoral: ['#dccf9e', '#bccb98', '#e2c2ae', '#c9dca8'],
  tubesponge: ['#9b5fe0', '#e5782a', '#e8c43a', '#c23b6a', '#5c8fd8'],
  barrelsponge: ['#8a4a3a', '#9c5a44', '#7c4036', '#a8684e'],
  seawhip: ['#e2452f', '#f0a030', '#8e45b5', '#e8d23a', '#d8562a'],
  giantclam: ['#2f6fd8', '#22b6a0', '#7a4fd0', '#a8c83a', '#3a9ae0'],
  zoanthids: ['#3fe0a0', '#ff6a8a', '#4ab0ff', '#b8ff4a', '#ff9a3a', '#c070ff'],
};
