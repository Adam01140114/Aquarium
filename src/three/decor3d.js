// 3D aquascape. Every decor type from ../decor.js gets a sculpted 3D model here, built from
// noise-displaced shapes, branching cylinders and leaf cards. All models share the caustics
// shader; living things (plants, kelp, anemones, fans) sway in the current.

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { DECOR, decorColor } from '../decor.js';
import { rng, mix, shade, makeCanvas, TAU, clamp, lerp } from '../util.js';
import { makeNoise } from './noise.js';
import { enhance } from './shaders.js';
import { leafTexture, canvasTexture } from './textures.js';

const CORALLINE = ['#c86aa2', '#a45cc4', '#dd86a8', '#8a52b8'];
const POLYPS = ['#4fe0a8', '#ff9a3c', '#53c8ff', '#b6ff5a', '#ff5f8a', '#ffd24a'];
let leafTex = null, bladeTex = null;

const col3 = (hex) => new THREE.Color(hex);

/** Non-indexed geometry with a uniform vertex colour, ready to merge. */
export function prep(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.color) {
    const c = col3(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  return g;
}

/** Stems, floats and other solid parts on a leaf-textured mesh sample the opaque centre of the leaf. */
export function solidUV(g) { const uv = g.attributes.uv; if (uv) for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.5); return g; }

export function merge(list) {
  const geos = list.map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k); return g; });
  return mergeGeometries(geos, false);
}

/** Smooth blob sculpted with noise, flattened where it meets the sand. */
export function blob(rx, ry, rz, noise, { rough = 0.22, freq = 1.6, ridge = 0, detail = 4, seed = 0 } = {}) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g);
  const p = g.attributes.position, disp = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let n = noise.fbm(x * freq + seed, y * freq, z * freq - seed, 5);
    if (ridge) n = n * (1 - ridge) + (0.5 - Math.abs(noise.noise(x * freq * 2.3, y * freq * 2.3 + seed, z * freq * 2.3))) * ridge * 0.9;
    const k = 1 + n * rough * 2;
    disp[i] = n;
    x *= k * rx; y *= k * ry; z *= k * rz;
    if (y < 0) y *= 0.12;
    p.setXYZ(i, x, Math.max(y, -ry * 0.04), z);
  }
  g.computeVertexNormals();
  g.userData.disp = disp;
  return g;
}

export function colorize(g, fn) {
  const p = g.attributes.position, nrm = g.attributes.normal, n = p.count;
  const arr = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    fn(c, p.getX(i), p.getY(i), p.getZ(i), nrm.getY(i), g.userData.disp ? g.userData.disp[i] : 0, i);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

export function stdMat(opts = {}, fx = {}) {
  return enhance(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, ...opts }), { caustics: true, ...fx });
}

// ── builders: each returns { object, kind?, top? } with the base at y = 0 ─────

export const BUILD = {
  rock(it, w, h, color, r, N) {
    const base = col3(color), dark = col3(shade(color, -0.45)), light = col3(shade(color, 0.3));
    const parts = [];
    const lumps = 1 + Math.floor(r() * 3);
    for (let i = 0; i < lumps; i++) {
      const s = lumps > 1 ? 0.55 + r() * 0.35 : 1;
      const g = blob(w / 2 * s, h * (lumps > 1 ? 0.6 + r() * 0.35 : 0.9), w / 2 * 0.8 * s, N, { rough: 0.16, freq: 1.2, ridge: 0.18, seed: r() * 50, detail: it.lod ? it.lod - 1 : 4 });
      g.translate((r() - 0.5) * w * 0.4 * (lumps > 1 ? 1 : 0), 0, (r() - 0.5) * w * 0.25);
      colorize(g, (c, x, y, z, ny, d) => {
        c.copy(base).lerp(d < 0 ? dark : light, Math.min(1, Math.abs(d) * 1.6));
        const strata = Math.sin(y / h * 22 + N.noise(x * 4, y * 4, z * 4) * 3);
        if (strata > 0.85) c.lerp(dark, 0.25);
        c.multiplyScalar(0.85 + 0.25 * Math.max(0, ny));
      });
      parts.push(prep(g));
    }
    return { object: new THREE.Mesh(merge(parts), stdMat({ roughness: 0.95 })), solid: true };
  },

  liverock(it, w, h, color, r, N) {
    const base = col3(color), dark = col3(shade(color, -0.5)), light = col3(shade(color, 0.35));
    const parts = [];
    const lumps = 4 + Math.floor(r() * 4);
    for (let i = 0; i < lumps; i++) {
      const s = 0.4 + r() * 0.45;
      const tall = i === 0 ? 1 : 0.45 + r() * 0.4;
      const g = blob(w / 2 * s, h * tall * 0.85, w / 2 * 0.75 * s, N, { rough: 0.2, freq: 1.9, ridge: 0.08, seed: r() * 50, detail: it.lod ? it.lod - 1 : 4 });
      g.translate((r() - 0.5) * w * 0.65, 0, (r() - 0.5) * w * 0.4);
      const cor = col3(CORALLINE[Math.floor(r() * CORALLINE.length)]);
      const pol = col3(POLYPS[Math.floor(r() * POLYPS.length)]);
      const seed = r() * 100;
      colorize(g, (c, x, y, z, ny, d) => {
        c.copy(base).lerp(d < 0 ? dark : light, Math.min(1, Math.abs(d) * 1.4));
        const n1 = N.fbm(x * 9 + seed, y * 9, z * 9, 3);
        if (n1 > 0.12 && ny > -0.2) c.lerp(cor, Math.min(0.75, (n1 - 0.12) * 4));
        const n2 = N.noise(x * 40 + seed, y * 40, z * 40);
        if (ny > 0.45 && n2 > 0.42 && N.noise(x * 4 - seed, y * 4, z * 4) > 0.15) c.copy(pol).multiplyScalar(0.9 + n2 * 0.3);
        if (n2 < -0.48) c.multiplyScalar(0.45); // pores
        c.multiplyScalar(0.82 + 0.28 * Math.max(0, ny));
      });
      parts.push(prep(g));
    }
    return { object: new THREE.Mesh(merge(parts), stdMat({ roughness: 0.92 })), solid: true };
  },

  stones(it, w, h, color, r, N) {
    const parts = [];
    const n = 4 + Math.floor(r() * 5);
    for (let i = 0; i < n; i++) {
      const s = 0.4 + r() * 0.6, c0 = col3(shade(color, (r() - 0.5) * 0.4));
      const g = blob(w * 0.1 * s + w * 0.04, h * s, w * 0.08 * s + w * 0.03, N, { rough: 0.05, freq: 1, detail: 3, seed: r() * 20 });
      g.translate((r() - 0.5) * w * 0.8, 0, (r() - 0.5) * w * 0.3);
      colorize(g, (c, x, y, z, ny) => c.copy(c0).multiplyScalar(0.75 + 0.35 * Math.max(0, ny)));
      parts.push(prep(g));
    }
    return { object: new THREE.Mesh(merge(parts), stdMat({ roughness: 0.55 })) };
  },

  airstone(it, w, h, color, r, N) {
    const g = blob(w / 2, h, w / 2, N, { rough: 0.05, detail: 3 });
    colorize(g, (c, x, y, z, ny) => c.set(color).multiplyScalar(0.7 + 0.3 * ny));
    return { object: new THREE.Mesh(prep(g), stdMat()), bubbles: true };
  },

  driftwood(it, w, h, color, r) {
    const parts = [];
    const bark = col3(color), barkD = col3(shade(color, -0.4));
    const branch = (start, dir, len, rad, depth) => {
      const pts = [start.clone()];
      const d = dir.clone();
      for (let i = 1; i <= 6; i++) {
        d.x += (r() - 0.5) * 0.35; d.y += (r() - 0.5) * 0.2; d.z += (r() - 0.5) * 0.35; d.normalize();
        pts.push(pts[i - 1].clone().addScaledVector(d, len / 6));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const radial = 9, seg = 24;
      const g = new THREE.TubeGeometry(curve, seg, rad, radial, false);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const ring = Math.floor(i / (radial + 1)), u = ring / seg;
        const c = curve.getPointAt(Math.min(1, u));
        const k = 1 - u * 0.75;
        p.setXYZ(i, c.x + (p.getX(i) - c.x) * k, c.y + (p.getY(i) - c.y) * k, c.z + (p.getZ(i) - c.z) * k);
      }
      g.computeVertexNormals();
      colorize(g, (cc, x, y, z, ny, dd, i) => cc.copy(bark).lerp(barkD, ((i * 7) % 5) / 8 + 0.2 * (1 - ny)));
      parts.push(prep(g));
      if (depth > 0) for (let k = 0; k < 1 + Math.floor(r() * 2); k++) {
        const at = pts[2 + Math.floor(r() * 3)];
        const nd = d.clone().add(new THREE.Vector3((r() - 0.5) * 1.6, 0.4 + r() * 0.5, (r() - 0.5) * 1.2)).normalize();
        branch(at, nd, len * (0.4 + r() * 0.3), rad * 0.55, depth - 1);
      }
    };
    branch(new THREE.Vector3(-w * 0.45, h * 0.06, 0), new THREE.Vector3(1, 0.9, (r() - 0.5) * 0.4).normalize(), h * 1.2, h * 0.07, 2);
    branch(new THREE.Vector3(w * 0.3, h * 0.05, (r() - 0.5) * w * 0.2), new THREE.Vector3(-0.8, 0.7, (r() - 0.5) * 0.5).normalize(), h * 0.8, h * 0.05, 1);
    branch(new THREE.Vector3(-w * 0.5, h * 0.04, w * 0.1), new THREE.Vector3(1, 0.05, -0.2).normalize(), w * 0.8, h * 0.06, 1);
    return { object: new THREE.Mesh(merge(parts), stdMat({ roughness: 0.85 })) };
  },

  branchcoral(it, w, h, color, r) {
    const parts = [];
    const base = col3(shade(color, -0.25)), tipC = col3(shade(color, 0.5)), mid = col3(color);
    const up = new THREE.Vector3(0, 1, 0);
    const grow = (p, dir, len, rad, depth) => {
      const q = p.clone().addScaledVector(dir, len);
      const g = new THREE.CylinderGeometry(rad * 0.78, rad, len, 7, 1);
      g.translate(0, len / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
      g.translate(p.x, p.y, p.z);
      colorize(g, (c, x, y) => c.copy(base).lerp(depth === 0 ? tipC : mid, clamp(y / h, 0, 1)));
      parts.push(prep(g));
      if (depth === 0) {
        const s = new THREE.SphereGeometry(rad * 0.85, 7, 5);
        s.translate(q.x, q.y, q.z);
        colorize(s, (c) => c.copy(tipC));
        parts.push(prep(s));
        return;
      }
      const n = r() < 0.35 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const nd = dir.clone().add(new THREE.Vector3((r() - 0.5) * 1.3, 0.35 + r() * 0.3, (r() - 0.5) * 1.3)).normalize();
        nd.lerp(up, 0.3).normalize();
        grow(q, nd, len * (0.7 + r() * 0.2), rad * 0.75, depth - 1);
      }
    };
    const trunks = 3 + Math.floor(r() * 3);
    for (let i = 0; i < trunks; i++) {
      const a = r() * TAU;
      grow(new THREE.Vector3(Math.cos(a) * w * 0.15, 0, Math.sin(a) * w * 0.15), new THREE.Vector3(Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5).normalize(), h * 0.3, h * 0.055, it.lod ? 4 : 3);
    }
    return { object: new THREE.Mesh(merge(parts), stdMat({ roughness: 0.7 })), coral: true };
  },

  braincoral(it, w, h, color, r, N) {
    const g = blob(w / 2, h, w / 2 * 0.9, N, { rough: 0.04, freq: 1, detail: it.lod ? it.lod + 1 : 5, seed: r() * 30 });
    const p = g.attributes.position;
    const valleyC = col3(shade(color, -0.5)), ridgeC = col3(shade(color, 0.3));
    const seed = r() * 100;
    const groove = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const v = Math.sin((N.fbm(x / w * 5 + seed, y / h * 3, z / w * 5, 3) * 9 + x / w * 6) * Math.PI);
      groove[i] = v;
      const k = 1 - Math.max(0, -v) * 0.035;
      p.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals();
    colorize(g, (c, x, y, z, ny, d, i) => c.copy(col3(color)).lerp(groove[i] < 0 ? valleyC : ridgeC, Math.abs(groove[i]) * 0.8));
    return { object: new THREE.Mesh(prep(g), stdMat({ roughness: 0.75 })), coral: true };
  },

  tablecoral(it, w, h, color, r, N) {
    const parts = [];
    const stem = new THREE.CylinderGeometry(w * 0.05, w * 0.08, h * 0.75, 10);
    stem.translate(0, h * 0.375, 0);
    parts.push(prep(stem, shade(color, -0.2)));
    const disc = new THREE.CylinderGeometry(w / 2, w / 2 * 0.92, h * 0.07, 48, 1);
    const p = disc.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x);
      const k = 1 + N.noise(Math.cos(a) * 2, Math.sin(a) * 2, 3) * 0.25;
      p.setX(i, x * k); p.setZ(i, z * k * 0.9);
    }
    disc.computeVertexNormals();
    disc.translate(0, h * 0.78, 0);
    colorize(disc, (c, x, y, z, ny) => c.set(color).lerp(col3(shade(color, 0.35)), Math.max(0, ny) * 0.5).multiplyScalar(0.9 + N.noise(x * 30 / w, 0, z * 30 / w) * 0.25));
    parts.push(prep(disc));
    return { object: new THREE.Mesh(merge(parts), stdMat({ roughness: 0.75 })), coral: true };
  },

  softcoral(it, w, h, color, r, N) {
    const parts = [];
    const stem = new THREE.CylinderGeometry(w * 0.16, w * 0.2, h * 0.65, 14);
    stem.translate(0, h * 0.32, 0);
    parts.push(prep(stem, shade(color, -0.12)));
    const cap = blob(w / 2, h * 0.32, w / 2 * 0.9, N, { rough: 0.12, freq: 2.4, detail: 4, seed: r() * 20 });
    cap.translate(0, h * 0.62, 0);
    colorize(cap, (c, x, y, z, ny) => c.set(color).lerp(col3(shade(color, 0.4)), Math.max(0, ny) * 0.6));
    parts.push(prep(cap));
    return { object: new THREE.Mesh(merge(parts), stdMat({ roughness: 0.95 }, { sway: { amp: w * 0.02, freq: 0.6, height: h } })), coral: true };
  },

  tubesponge(it, w, h, color, r) {
    const parts = [];
    const n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const th = h * (0.45 + r() * 0.55), rad = w * (0.15 + r() * 0.08);
      const g = new THREE.CylinderGeometry(rad, rad * 0.8, th, 14, 4, true);
      g.translate(0, th / 2, 0);
      g.rotateZ((r() - 0.5) * 0.3); g.rotateX((r() - 0.5) * 0.3);
      g.translate((r() - 0.5) * w * 0.6, 0, (r() - 0.5) * w * 0.4);
      colorize(g, (c, x, y) => c.set(color).multiplyScalar(0.7 + 0.4 * (y / th)));
      parts.push(prep(g));
    }
    return { object: new THREE.Mesh(merge(parts), stdMat({ roughness: 0.95, side: THREE.DoubleSide })), coral: true };
  },

  starfish(it, w, h, color, r) {
    const sh = new THREE.Shape();
    const R = w / 2;
    for (let i = 0; i <= 10; i++) { const a = (i / 10) * TAU + Math.PI / 2, rr = i % 2 ? R * 0.38 : R; i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: R * 0.12, bevelEnabled: true, bevelThickness: R * 0.1, bevelSize: R * 0.1, bevelSegments: 3 });
    g.rotateX(-Math.PI / 2);
    g.rotateY(r() * TAU);
    return { object: new THREE.Mesh(prep(g, color), stdMat({ roughness: 0.8 })) };
  },

  anemone(it, w, h, color, r) {
    const parts = [];
    const col = new THREE.CylinderGeometry(w * 0.26, w * 0.22, h * 0.32, 18);
    col.translate(0, h * 0.16, 0);
    parts.push(prep(col, shade(color, -0.3)));
    const tip = color === '#d9a46e' ? '#f07aa3' : color === '#86d86a' ? '#d9ff9a' : shade(color, 0.45);
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < (it.lod ? 50 : 90); i++) {
      const a = r() * TAU, rr = Math.sqrt(r()) * w * 0.38;
      const len = h * (0.45 + r() * 0.4);
      const dir = new THREE.Vector3(Math.cos(a) * (rr / w) * 1.6, 1, Math.sin(a) * (rr / w) * 1.6).normalize();
      const g = new THREE.CylinderGeometry(h * 0.028, h * 0.04, len, 6, 3);
      g.translate(0, len / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
      g.translate(Math.cos(a) * rr, h * 0.3, Math.sin(a) * rr);
      const tc = shade(color, (r() - 0.5) * 0.25);
      colorize(g, (c, x, y) => c.set(tc).lerp(col3(tip), clamp((y - h * 0.3) / len, 0, 1) * 0.6));
      parts.push(prep(g));
      const s = new THREE.SphereGeometry(h * 0.052, it.lod ? 6 : 8, it.lod ? 4 : 6);
      const e = dir.clone().multiplyScalar(len);
      s.translate(Math.cos(a) * rr + e.x, h * 0.3 + e.y, Math.sin(a) * rr + e.z);
      parts.push(prep(s, tip));
    }
    return { object: new THREE.Mesh(merge(parts), stdMat({ roughness: 0.55 }, { sway: { amp: h * 0.12, freq: 0.9, height: h } })), host: true, coral: true };
  },

  seafan(it, w, h, color, r) {
    // planar gorgonian — painted with the 2D fan and stood up in the current
    const px = 512, c = makeCanvas(px, px * (h / w > 1 ? 1.2 : 1)), x = c.getContext('2d');
    const k = Math.min(c.width / (w * 1.9), c.height / (h * 1.3));
    x.translate(c.width / 2, c.height - 8);
    DECOR.seafan.draw(x, { w: w * k, h: h * k, col: color, raw: color, item: it }, 0, r); // the 2D painter works in pixels
    const tex = canvasTexture(c);
    const g = new THREE.PlaneGeometry(c.width / k, c.height / k, 8, 12);
    g.translate(0, c.height / k / 2 - 8 / k, 0);
    const m = enhance(new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.8 }), { caustics: true, sway: { amp: h * 0.04, freq: 0.5, height: h } });
    const mesh = new THREE.Mesh(g, m);
    mesh.rotation.y = (r() - 0.5) * 0.8;
    return { object: mesh, perch: true };
  },

  vallisneria: (it, w, h, color, r) => grass(it, w, h, color, r, 22, 0.022, 0.2),
  seagrass: (it, w, h, color, r) => grass(it, w, h, color, r, 26, 0.03, 0.12),
  carpet: (it, w, h, color, r) => grass(it, w, h * 1.4, color, r, 160, 0.07, 0.02),

  swordplant(it, w, h, color, r) { return rosette(it, w, h, color, r, 11 + Math.floor(r() * 5), 0.22, 1.0, 0.08); },
  javafern(it, w, h, color, r) { return rosette(it, w, h, color, r, 9 + Math.floor(r() * 5), 0.12, 0.55, 0.06); },

  stemplant(it, w, h, color, r) {
    leafTex ||= leafTexture('leaf');
    const parts = [];
    const stems = 5 + Math.floor(r() * 4);
    for (let s = 0; s < stems; s++) {
      const sx = (r() - 0.5) * w, sz = (r() - 0.5) * w * 0.6, len = h * (0.6 + r() * 0.4);
      const stem = new THREE.CylinderGeometry(h * 0.006, h * 0.008, len, 5);
      stem.translate(sx, len / 2, sz);
      parts.push(prep(solidUV(stem), '#3d6b2e'));
      const nodes = 12;
      for (let n = 1; n <= nodes; n++) {
        const y = (n / nodes) * len, u = n / nodes;
        const c = mix('#4f8f3a', color, Math.pow(u, 1.3));
        for (let k = 0; k < 2; k++) {
          const lw = h * 0.07 * (1 - u * 0.35);
          const g = new THREE.PlaneGeometry(lw * 0.3, lw, 1, 2);
          g.translate(0, lw / 2, 0);
          g.rotateX(-0.9);
          g.rotateY(n * 1.3 + k * Math.PI);
          g.translate(sx, y, sz);
          parts.push(prep(g, c));
        }
      }
    }
    return leafMesh(merge(parts), h, 0.08);
  },

  kelp(it, w, h, color, r) {
    leafTex ||= leafTexture('leaf');
    const parts = [];
    const stipes = 2 + Math.floor(r() * 2);
    for (let s = 0; s < stipes; s++) {
      const sx = (r() - 0.5) * w * 0.4, sz = (r() - 0.5) * w * 0.4, len = h * (0.82 + r() * 0.18);
      const pts = [];
      for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector3(sx + Math.sin(i * 0.9 + s) * w * 0.05, (i / 8) * len, sz + Math.cos(i * 0.7 + s) * w * 0.05));
      const curve = new THREE.CatmullRomCurve3(pts);
      parts.push(prep(solidUV(new THREE.TubeGeometry(curve, 30, h * 0.004, 5)), shade(color, -0.3)));
      const blades = 22;
      for (let b = 2; b <= blades; b++) {
        const u = b / blades, p = curve.getPointAt(u);
        const bl = h * (0.08 + r() * 0.05) * (1 - u * 0.3);
        const g = new THREE.PlaneGeometry(bl * 0.24, bl, 1, 4);
        g.translate(0, bl / 2, 0);
        g.rotateX(-0.7 - r() * 0.4);
        g.rotateY(r() * TAU);
        g.translate(p.x, p.y, p.z);
        parts.push(prep(g, mix(color, '#c9b04a', r() * 0.4)));
        const fl = new THREE.SphereGeometry(h * 0.006, 6, 4);
        fl.translate(p.x, p.y, p.z);
        parts.push(prep(solidUV(fl), shade(color, 0.15)));
      }
    }
    return { ...leafMesh(merge(parts), h, 0.1, 0.35), perch: true };
  },
};

function leafMesh(geo, h, amp, freq = 0.7) {
  const m = enhance(new THREE.MeshStandardMaterial({ vertexColors: true, map: leafTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.75 }), { caustics: true, sway: { amp: h * amp, freq, height: h } });
  const mesh = new THREE.Mesh(geo, m);
  return { object: mesh, perch: true, plant: true };
}

function grass(it, w, h, color, r, n, width, bend) {
  bladeTex ||= leafTexture('blade');
  const parts = [];
  for (let i = 0; i < n; i++) {
    const len = h * (0.5 + r() * 0.5);
    const g = new THREE.PlaneGeometry(Math.max(0.002, h * width), len, 1, 8);
    g.translate(0, len / 2, 0);
    const p = g.attributes.position, lean = (r() - 0.5) * bend * 2;
    for (let k = 0; k < p.count; k++) { const u = p.getY(k) / len; p.setZ(k, p.getZ(k) + lean * u * u * len); }
    g.rotateY(r() * TAU);
    g.translate((r() - 0.5) * w, 0, (r() - 0.5) * w * 0.6);
    parts.push(prep(g, mix(shade(color, (r() - 0.5) * 0.35), '#000000', r() * 0.12)));
  }
  const m = enhance(new THREE.MeshStandardMaterial({ vertexColors: true, map: bladeTex, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.7 }), { caustics: true, sway: { amp: h * 0.12, freq: 0.7, height: h } });
  return { object: new THREE.Mesh(merge(parts), m), perch: true, plant: true };
}

function rosette(it, w, h, color, r, n, leafW, leafL, droop) {
  leafTex ||= leafTexture('leaf');
  const parts = [];
  for (let i = 0; i < n; i++) {
    const len = h * leafL * (0.6 + r() * 0.4);
    const g = new THREE.PlaneGeometry(len * leafW * 1.8, len, 1, 6);
    g.translate(0, len / 2, 0);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const u = p.getY(k) / len; p.setZ(k, p.getZ(k) + droop * u * u * len * 4); }
    g.rotateX(-(0.15 + r() * 0.55));
    g.rotateY((i / n) * TAU + r() * 0.4);
    parts.push(prep(g, shade(color, (r() - 0.5) * 0.3)));
  }
  return leafMesh(merge(parts), h, 0.05);
}

// ── public ─────────────────────────────────────────────────────────────────

const noiseCache = new Map();
export const noiseFor = (seed) => { let n = noiseCache.get(seed % 64); if (!n) { n = makeNoise(seed % 64 + 1); noiseCache.set(seed % 64, n); } return n; };

/**
 * Builds the whole aquascape.
 * @returns {{group, items: [{item, object, x, y, z, h, w}], rocks, hosts, perches, bubbleSources, corals: Material[]}}
 */
export function buildDecor(state, dims, xLim) {
  const group = new THREE.Group();
  const out = { group, items: [], rocks: [], hosts: [], perches: [], bubbleSources: [], corals: [] };
  const byId = new Map(state.decor.map((it) => [it.id, it]));
  const sizeOf = (it) => {
    const T = DECOR[it.type];
    let h = T.h * dims.H * 1.15 * (it.scale ?? 1);
    if (it.type === 'kelp') h = dims.H * (0.85 + (it.scale ?? 1) * 0.1);
    return { h, w: h * T.w };
  };
  const place = (it) => {
    const Z = (0.5 - clamp(it.z, 0, 1)) * dims.D * 0.92;
    return { X: lerp(-xLim(Z), xLim(Z), clamp(it.x, -0.05, 1.05)), Z };
  };
  for (const it of state.decor) {
    const T = DECOR[it.type];
    if (!T || !BUILD[it.type]) continue;
    const { h, w } = sizeOf(it);
    const r = rng(it.seed >>> 0);
    const built = BUILD[it.type](it, w, h, decorColor(it), r, noiseFor(it.seed >>> 0));
    const obj = built.object;
    const { X, Z } = place(it);
    let lift = 0;
    if (it.on && byId.has(it.on)) lift = sizeOf(byId.get(it.on)).h * 0.72;
    obj.position.set(X, lift, Z);
    if (it.flip) obj.rotation.y += Math.PI;
    obj.rotation.y += ((it.seed >>> 5) % 628) / 100;
    obj.castShadow = !built.plant;
    obj.receiveShadow = true;
    obj.userData.item = it;
    group.add(obj);
    out.items.push({ item: it, object: obj, x: X, y: lift, z: Z, h, w });
    if (built.solid) out.rocks.push({ x: X, y: lift + h * 0.4, z: Z, r: Math.max(w * 0.42, h * 0.6), top: lift + h });
    if (built.host) out.hosts.push({ x: X, y: lift + h * 0.85, z: Z });
    if (built.perch) out.perches.push({ x: X, y: lift + h * 0.6, z: Z });
    if (built.bubbles) out.bubbleSources.push({ x: X, y: lift + h, z: Z });
    if (built.coral) out.corals.push(obj.material);
  }
  return out;
}

export function disposeDecor(d) {
  d.group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose?.(); o.material.dispose(); } });
}
