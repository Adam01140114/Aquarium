// 3D animals. The 2D painters in ../render/ produce each species' skin (colours, patterns, fins);
// here those skins are wrapped onto real geometry:
//   fish & sharks – a lofted body + a midline fin sheet (dorsal, anal, pelvic, tail) that bends
//   rays          – a flexible disc whose wings flap
//   eels          – a tube with a travelling wave
//   seahorses     – a fluttering cut-out (they are flat-bodied)
//   jellies       – a translucent pulsing bell, oral arms and trailing tentacles
// Geometry and skins are cached per species; each animal owns light-weight materials.

import * as THREE from 'three';
import { buildFishSprite, drawFishTail, fishSpec, fishExtent } from '../render/fish.js';
import { drawRay, rayColors, rayExtent, setRayTilt } from '../render/ray.js';
import { drawEel, eelColors, eelExtent } from '../render/eel.js';
import { drawHorse, horseColors, horseExtent } from '../render/seahorse.js';
import { jellyColors } from '../render/jelly.js';
import { formOf } from '../render/index.js';
import { makeCanvas, rng, hashStr, clamp, smoothstep, TAU, shade } from '../util.js';
import { enhance } from './shaders.js';
import { canvasTexture } from './textures.js';

const SKIN_PX = 384; // texture pixels per body length
const cache = new WeakMap();
const assets = (sp, build) => { let a = cache.get(sp); if (!a) { a = build(sp); cache.set(sp, a); } return a; };

function skinCanvas(ext, k) {
  const W = Math.min(2048, Math.ceil((ext.x1 - ext.x0) * k)), H = Math.min(2048, Math.ceil((ext.y1 - ext.y0) * k));
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.setTransform(W / (ext.x1 - ext.x0), 0, 0, H / (ext.y1 - ext.y0), -ext.x0 * W / (ext.x1 - ext.x0), -ext.y0 * H / (ext.y1 - ext.y0));
  return { c, ctx };
}

/** UV for a point in body space (y up) against a skin painted in sprite space (y down). */
const uvOf = (ext, x, y) => [(x - ext.x0) / (ext.x1 - ext.x0), 1 - (-y - ext.y0) / (ext.y1 - ext.y0)];

function finSheet(ext, segX = 28, segY = 6) {
  const g = new THREE.PlaneGeometry(ext.x1 - ext.x0, ext.y1 - ext.y0, segX, segY);
  g.translate((ext.x0 + ext.x1) / 2, -(ext.y0 + ext.y1) / 2, 0);
  return g;
}

/** How wide the body is compared with its height (laterally flat fish are thin). */
function widthRatio(sp) {
  if (sp.body?.width) return sp.body.width;
  if (sp.form === 'shark') return 0.82;
  const fam = `${sp.family} ${sp.name}`.toLowerCase();
  if (/box|cow|puffer|porcupine|frog|grouper|catfish|pleco|corydoras|loach|bichir|mola|sunfish|goby|blenny/.test(fam)) return 0.85;
  const d = sp.body?.depth ?? 0.35;
  return clamp(0.86 - d * 1.05, 0.16, 0.6);
}

// ── fish & sharks ────────────────────────────────────────────────────────

function fishAssets(sp) {
  const s = fishSpec(sp), g = s.g;
  const ext = fishExtent(sp);
  ext.x0 -= 0.03; ext.y0 -= 0.03; ext.y1 += 0.03; ext.x1 += 0.02;
  const { c, ctx } = skinCanvas(ext, SKIN_PX);
  const spr = buildFishSprite(sp, SKIN_PX);
  drawFishTail(ctx, sp, spr.live, 0, 0, 2, SKIN_PX);
  ctx.drawImage(spr.canvas, -spr.ox / spr.k, -spr.oy / spr.k, spr.canvas.width / spr.k, spr.canvas.height / spr.k);
  const tex = canvasTexture(c);

  // lofted body: ellipse cross-sections following the species profile
  const wr = widthRatio(sp);
  const ts = [];
  for (let i = 0; i <= 44; i++) ts.push(1 - Math.pow(1 - i / 44, 1.3));
  const M = 22;
  const pos = [], uv = [], idx = [];
  for (const t of ts) {
    const x = g.x(t), yTop = -g.top(t), yBot = -g.bot(t);
    const yc = (yTop + yBot) / 2, hy = Math.max(1e-4, (yTop - yBot) / 2);
    const hz = hy * wr * (0.55 + 0.45 * smoothstep(0, 0.35, t));
    for (let j = 0; j <= M; j++) {
      const a = (j / M) * TAU;
      const y = yc + hy * Math.sin(a), z = hz * Math.cos(a);
      pos.push(x, y, z);
      uv.push(...uvOf(ext, x, y));
    }
  }
  for (let i = 0; i < ts.length - 1; i++) for (let j = 0; j < M; j++) {
    const a = i * (M + 1) + j, b = a + M + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  // cap the tail end
  const ci = pos.length / 3;
  const y0c = -(g.top(0) + g.bot(0)) / 2;
  pos.push(-0.5, y0c, 0); uv.push(...uvOf(ext, -0.5, y0c));
  for (let j = 0; j < M; j++) idx.push(ci, j + 1, j);
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  body.setIndex(idx);
  body.computeVertexNormals();
  body.computeBoundingSphere();

  // pectoral fin shape
  let pect = null;
  const P = s.pectoral;
  if (P && P.len > 0) {
    const L = P.len * (P.style === 'fan' ? 1 : 1);
    const sh = new THREE.Shape();
    if (P.style === 'wing') {
      sh.moveTo(0.03, 0); sh.quadraticCurveTo(-L * 0.15, -L * 0.5, -L * 0.62, -L * 0.8); sh.quadraticCurveTo(-L * 0.4, -L * 0.35, -0.06, 0.005); sh.closePath();
    } else if (P.style === 'fan') {
      sh.moveTo(0, 0); sh.absarc(0, 0, L, Math.PI * 0.62, Math.PI * 1.12, false); sh.closePath();
    } else {
      sh.moveTo(0, -L * 0.08); sh.quadraticCurveTo(-L * 0.55, -L * 0.3, -L, -L * 0.06); sh.quadraticCurveTo(-L * 0.75, L * 0.22, 0, L * 0.1); sh.closePath();
    }
    pect = new THREE.ShapeGeometry(sh, 10);
    const t = P.style === 'wing' ? 0.68 : clamp(s.body.eyeT - 0.17, 0.5, 0.75);
    const yr = P.style === 'wing' ? 0.85 : 0.28;
    const y = -g.yAt(t, yr), hy = (g.bot(t) - g.top(t)) / 2;
    pect.userData = { x: g.x(t), y, z: hy * wr * 0.92, style: P.style, color: P.color || (s.shark ? s.colors.back : s.colors.fin) };
  }
  return { tex, body, fin: finSheet(ext), pect, ext, alpha: s.body.alpha, shark: s.shark };
}

function fishMaterials(a, sp, bend = 'fish') {
  const silver = /sardine|anchov|tuna|trevally|barracuda|salmon|arowana|tarpon|hatchet|herring|mackerel/i.test(sp.name + sp.family);
  const body = enhance(new THREE.MeshStandardMaterial({
    map: a.tex, roughness: silver ? 0.28 : a.shark ? 0.62 : 0.42, metalness: silver ? 0.25 : 0.04,
    transparent: a.alpha < 1, opacity: a.alpha < 1 ? 0.55 + a.alpha * 0.45 : 1, side: a.alpha < 1 ? THREE.DoubleSide : THREE.FrontSide,
  }), { bend });
  const fin = enhance(new THREE.MeshStandardMaterial({
    map: a.tex, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, depthWrite: false, roughness: 0.55,
  }), { bend });
  return { body, fin };
}

// ── rays ─────────────────────────────────────────────────────────────────

function rayAssets(sp) {
  const ex = rayExtent(sp);
  const span = sp.ray?.span ?? 1.4;
  const ext = { x0: ex.x0 - 0.02, x1: ex.x1 + 0.02, y0: -span / 2 - 0.06, y1: span / 2 + 0.06 };
  const paint = (cols, pattern) => {
    const { c, ctx } = skinCanvas(ext, SKIN_PX);
    setRayTilt(1);
    drawRay(ctx, pattern ? sp : { ...sp, pattern: [] }, cols, 0, 2, null);
    setRayTilt(0.6);
    return canvasTexture(c);
  };
  const cols = rayColors(sp, null);
  const top = paint(cols, true);
  const belly = paint({ ...cols, top: cols.belly, edge: null }, false);
  const g = new THREE.PlaneGeometry(ext.x1 - ext.x0, ext.y1 - ext.y0, 40, 30);
  g.translate((ext.x0 + ext.x1) / 2, -(ext.y0 + ext.y1) / 2, 0);
  g.rotateX(-Math.PI / 2); // lie flat, top facing up
  return { top, belly, geo: g, half: span / 2 };
}

// ── eels ─────────────────────────────────────────────────────────────────

function eelAssets(sp) {
  const e = sp.eel || {};
  const thick = e.thick ?? 0.06;
  const ex = eelExtent(sp);
  const ext = { x0: ex.x0 - 0.02, x1: ex.x1 + 0.02, y0: ex.y0 - 0.02, y1: ex.y1 + 0.02 };
  const { c, ctx } = skinCanvas(ext, SKIN_PX * 1.6);
  drawEel(ctx, { ...sp, eel: { ...e, wave: 0 } }, eelColors(sp, null), 0, 2, null, 1, 0.15);
  const tex = canvasTexture(c);
  const N = 60, M = 14, pos = [], uv = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const u = -0.5 + i / N;
    let th = thick;
    if (u > 0.44) th *= Math.sqrt(Math.max(0, 1 - ((u - 0.44) / 0.065) ** 2)) * 0.9 + 0.1;
    if (u < -0.1) th *= Math.pow(clamp((u + 0.5) / 0.4, 0.05, 1), 0.85);
    for (let j = 0; j <= M; j++) {
      const a = (j / M) * TAU;
      const y = Math.sin(a) * th / 2, z = Math.cos(a) * th / 2 * 0.85;
      pos.push(u, y, z);
      uv.push(...uvOf(ext, u, y));
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  body.setIndex(idx);
  body.computeVertexNormals();
  return { tex, body, fin: finSheet(ext, 60, 4) };
}

// ── seahorses ────────────────────────────────────────────────────────────

function horseAssets(sp) {
  const ex = horseExtent(sp);
  const ext = { x0: ex.x0 - 0.03, x1: ex.x1 + 0.03, y0: ex.y0 - 0.03, y1: ex.y1 + 0.03 };
  const { c, ctx } = skinCanvas(ext, SKIN_PX * 1.5);
  drawHorse(ctx, sp, horseColors(sp, null), 0, 2, null);
  return { tex: canvasTexture(c), geo: finSheet(ext, 10, 16) };
}

// ── jellies ──────────────────────────────────────────────────────────────

const JELLY_VERT = `
uniform float uPulse;
varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vY;
#include <common>
#include <fog_pars_vertex>
void main() {
  vec3 p = position;
  float rim = 1.0 - smoothstep(0.0, 0.35, uv.y);
  p.xz *= 1.0 - 0.14 * uPulse - 0.04 * uPulse * rim;
  p.y *= 1.0 + 0.1 * uPulse;
  vUv = uv; vY = uv.y;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mvPosition.xyz);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const JELLY_FRAG = `
uniform vec3 uBell; uniform vec3 uRim; uniform vec3 uInner; uniform vec3 uGlowC; uniform float uGlow; uniform float uTime;
uniform sampler2D uPat; uniform float uComb;
varying vec3 vN; varying vec3 vV; varying vec2 vUv; varying float vY;
#include <common>
#include <fog_pars_fragment>
vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
void main() {
  float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
  vec4 pat = texture2D(uPat, vUv);
  vec3 col = mix(mix(uInner, uBell, smoothstep(0.9, 0.2, vY)), uRim, fr);
  col = mix(col, pat.rgb, pat.a * 0.85);
  float a = 0.14 + 0.62 * fr + pat.a * 0.5 + (1.0 - smoothstep(0.0, 0.12, vY)) * 0.25;
  if (uComb > 0.5) {
    float row = abs(fract(vUv.x * 8.0) - 0.5);
    float comb = (1.0 - smoothstep(0.02, 0.06, row)) * step(0.08, vY) * step(vY, 0.92);
    float flick = 0.6 + 0.4 * sin(uTime * 9.0 - vY * 40.0);
    col += hue(fract(uTime * 0.35 + vY * 1.7 + vUv.x)) * comb * flick * 1.4;
    a += comb * 0.6;
  }
  col += uGlowC * uGlow * (0.25 + 0.9 * fr);
  gl_FragColor = vec4(col, clamp(a, 0.0, 0.95));
  #include <fog_fragment>
}`;

function jellyAssets(sp) {
  const J = sp.jelly || {};
  const bell = J.bell || 'dome';
  const bellH = J.bellH ?? ({ dome: 0.62, flat: 0.34, tall: 0.95, saucer: 0.26, comb: 1.5 }[bell]);
  const pts = [];
  const n = 24;
  if (bell === 'comb') {
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; pts.push(new THREE.Vector2(Math.max(0.001, Math.cos(a) * 0.32), (Math.sin(a) + 1) * bellH / 2)); }
  } else {
    const e = bell === 'tall' ? 0.7 : bell === 'flat' || bell === 'saucer' ? 0.45 : 0.6;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI / 2;
      const flare = (1 - i / n) ** 6 * 0.04;
      pts.push(new THREE.Vector2(Math.max(0.001, 0.5 * Math.pow(Math.cos(a), e) + flare), bellH * Math.sin(a) - flare * 0.5));
    }
  }
  const geo = new THREE.LatheGeometry(pts, 48);
  // pattern painted in lathe UV space: u around the bell, v from rim (0) to top (1)
  const cols = jellyColors(sp, null);
  const c = makeCanvas(512, 256), x = c.getContext('2d');
  const r = rng(hashStr(sp.id));
  x.translate(0, 256); x.scale(512, -256);
  if (J.stripes) {
    x.strokeStyle = cols.stripes; x.lineWidth = 0.012;
    for (let i = 0; i < (J.stripes.n ?? 16); i++) { const u = (i + 0.5) / (J.stripes.n ?? 16); x.beginPath(); x.moveTo(u, 0.02); x.lineTo(u, 0.97); x.stroke(); }
  }
  if (J.spots) {
    x.fillStyle = cols.spots;
    for (let i = 0; i < (J.spots.n ?? 30) * 2.5; i++) { x.beginPath(); x.ellipse(r(), 0.1 + r() * 0.85, 0.007, 0.014, 0, 0, TAU); x.fill(); }
  }
  if (J.gonads === 'moon') {
    x.strokeStyle = cols.gonad; x.lineWidth = 0.03;
    for (let i = 0; i < 4; i++) { x.beginPath(); x.ellipse((i + 0.5) / 4, 0.62, 0.06, 0.12, 0, 0.4, TAU - 0.4); x.stroke(); }
  } else if (J.gonads === 'cross') {
    x.fillStyle = cols.gonad;
    x.fillRect(0, 0.72, 1, 0.28);
  }
  const pat = canvasTexture(c);
  const tent = J.tentacles === false ? null : { n: 20, len: 2.2, w: 1, ...(J.tentacles || {}) };
  const arms = J.arms === false ? null : { n: 4, len: 1.2, frill: 0.5, ...(J.arms || {}) };
  return { geo, pat, cols, tent, arms, bellH, comb: bell === 'comb' };
}

// ── creature objects ─────────────────────────────────────────────────────

export class Creature {
  constructor(sp) {
    this.sp = sp;
    this.form = formOf(sp);
    this.group = new THREE.Group();
    this.materials = [];
    this.pickables = [];
    const g = this.group;
    const f = this.form;
    if (f === 'fish' || f === 'shark') {
      const a = assets(sp, fishAssets);
      const m = fishMaterials(a, sp);
      this.bend = [m.body.userData.bend, m.fin.userData.bend];
      const body = new THREE.Mesh(a.body, m.body);
      const fin = new THREE.Mesh(a.fin, m.fin);
      fin.renderOrder = 1;
      body.castShadow = true;
      g.add(body, fin);
      this.materials.push(m.body, m.fin);
      this.pickables.push(body);
      if (a.pect) {
        const pm = new THREE.MeshStandardMaterial({ color: new THREE.Color(a.pect.userData.color), transparent: true, opacity: a.pect.userData.style === 'wing' ? 1 : 0.55, side: THREE.DoubleSide, depthWrite: a.pect.userData.style === 'wing', roughness: 0.6 });
        this.materials.push(pm);
        this.pects = [1, -1].map((side) => {
          const pivot = new THREE.Group();
          pivot.position.set(a.pect.userData.x, a.pect.userData.y, a.pect.userData.z * side);
          const mesh = new THREE.Mesh(a.pect, pm);
          pivot.add(mesh);
          pivot.userData.side = side;
          g.add(pivot);
          return pivot;
        });
        this.pectStyle = a.pect.userData.style;
      }
    } else if (f === 'ray') {
      const a = assets(sp, rayAssets);
      const top = enhance(new THREE.MeshStandardMaterial({ map: a.top, transparent: true, alphaTest: 0.3, roughness: 0.65 }), { bend: 'ray' });
      const bot = enhance(new THREE.MeshStandardMaterial({ map: a.belly, transparent: true, alphaTest: 0.3, roughness: 0.7, side: THREE.BackSide }), { bend: 'ray' });
      this.bend = [top.userData.bend, bot.userData.bend];
      for (const b of this.bend) b.value.z = a.half;
      const m1 = new THREE.Mesh(a.geo, top), m2 = new THREE.Mesh(a.geo, bot);
      m1.castShadow = true;
      g.add(m1, m2);
      this.materials.push(top, bot);
      this.pickables.push(m1);
    } else if (f === 'eel') {
      const a = assets(sp, eelAssets);
      const body = enhance(new THREE.MeshStandardMaterial({ map: a.tex, roughness: 0.35 }), { bend: 'eel' });
      const fin = enhance(new THREE.MeshStandardMaterial({ map: a.tex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, depthWrite: false, roughness: 0.5 }), { bend: 'eel' });
      this.bend = [body.userData.bend, fin.userData.bend];
      const m1 = new THREE.Mesh(a.body, body), m2 = new THREE.Mesh(a.fin, fin);
      m1.castShadow = true;
      g.add(m1, m2);
      this.materials.push(body, fin);
      this.pickables.push(m1);
    } else if (f === 'seahorse') {
      const a = assets(sp, horseAssets);
      const m = enhance(new THREE.MeshStandardMaterial({ map: a.tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.5 }), { bend: 'horse' });
      this.bend = [m.userData.bend];
      const mesh = new THREE.Mesh(a.geo, m);
      mesh.castShadow = true;
      g.add(mesh);
      this.materials.push(m);
      this.pickables.push(mesh);
    } else if (f === 'jelly') {
      this.buildJelly(sp);
    }
    for (const p of this.pickables) p.userData.creature = this;
  }

  buildJelly(sp) {
    const a = assets(sp, jellyAssets);
    this.jelly = a;
    const C = (h) => new THREE.Color(h);
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uPulse: { value: 0 }, uBell: { value: C(a.cols.bell) }, uRim: { value: C(a.cols.rim) }, uInner: { value: C(a.cols.inner) },
        uGlowC: { value: C(a.cols.glow || a.cols.rim) }, uGlow: { value: 0 }, uTime: { value: 0 }, uPat: { value: a.pat }, uComb: { value: a.comb ? 1 : 0 },
      }]),
      vertexShader: JELLY_VERT, fragmentShader: JELLY_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
    });
    mat.uniforms.uPat.value = a.pat;
    const bell = new THREE.Mesh(a.geo, mat);
    bell.renderOrder = 3;
    this.group.add(bell);
    this.bellMat = mat;
    this.materials.push(mat);
    this.pickables.push(bell);
    const r = rng(hashStr(this.sp.id) + Math.floor(Math.random() * 1e6));
    if (a.tent && a.tent.n > 0) {
      const S = 14;
      this.tent = { S, list: [] };
      for (let i = 0; i < a.tent.n; i++) this.tent.list.push({ th: (i / a.tent.n) * TAU + r() * 0.2, len: a.tent.len * (0.75 + r() * 0.5), ph: r() * TAU });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(a.tent.n * S * 2 * 3), 3));
      const lm = new THREE.LineBasicMaterial({ color: C(a.cols.tent), transparent: true, opacity: 0.5, depthWrite: false, fog: true });
      this.tentLines = new THREE.LineSegments(geo, lm);
      this.tentLines.frustumCulled = false;
      this.tentLines.renderOrder = 2;
      this.group.add(this.tentLines);
      this.materials.push(lm);
    }
    if (a.arms && a.arms.n > 0) {
      const S = 16;
      this.arms = { S, list: [] };
      for (let i = 0; i < a.arms.n; i++) this.arms.list.push({ th: (i / a.arms.n) * TAU, len: a.arms.len * (0.85 + r() * 0.3), ph: r() * TAU });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(a.arms.n * (S + 1) * 2 * 3), 3));
      const index = [];
      for (let k = 0; k < a.arms.n; k++) for (let s = 0; s < S; s++) { const o = k * (S + 1) * 2 + s * 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      geo.setIndex(index);
      const am = new THREE.MeshBasicMaterial({ color: C(a.cols.arms), transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, fog: true });
      this.armMesh = new THREE.Mesh(geo, am);
      this.armMesh.frustumCulled = false;
      this.armMesh.renderOrder = 2;
      this.group.add(this.armMesh);
      this.materials.push(am);
    }
  }

  /** Copy simulation state onto the 3D objects. */
  sync(e, t, glow = 0) {
    const g = this.group;
    g.position.set(e.x, e.y, e.z);
    g.rotation.set(e.roll || 0, e.yaw || 0, e.pitch || 0, 'YZX');
    g.scale.setScalar(e.L);
    if (this.form === 'jelly') return this.syncJelly(e, t, glow);
    if (this.bend) for (const b of this.bend) { b.value.x = e.phase; b.value.y = e.amp; b.value.z = this.form === 'ray' ? b.value.z : 5.5; }
    if (this.pects) {
      for (const p of this.pects) {
        const s = p.userData.side;
        if (this.pectStyle === 'wing') p.rotation.set(s * 0.55, s * 0.25, 0);
        else if (this.pectStyle === 'fan') p.rotation.set(s * 0.3, s * (0.45 + 0.15 * Math.sin(e.phase * 0.5)), 0);
        else p.rotation.set(0, s * (0.55 + 0.35 * Math.sin(e.phase * 1.25 + (s > 0 ? 0 : 1))), -0.3);
      }
    }
  }

  syncJelly(e, t, glow) {
    const a = this.jelly;
    const c = e.pulseC ?? 0;
    this.bellMat.uniforms.uPulse.value = c;
    this.bellMat.uniforms.uTime.value = t;
    this.bellMat.uniforms.uGlow.value = glow;
    const shrink = 1 - 0.14 * c;
    const dx = e.dragX || 0, dz = e.dragZ || 0, dy = e.dragY || 0;
    if (this.tent) {
      const arr = this.tentLines.geometry.attributes.position.array;
      const S = this.tent.S;
      let k = 0;
      for (const tn of this.tent.list) {
        let px = Math.cos(tn.th) * 0.47 * shrink, pz = Math.sin(tn.th) * 0.47 * shrink, py = 0.01;
        for (let s = 1; s <= S; s++) {
          const u = s / S;
          const sway = Math.sin(t * 0.9 + tn.ph + u * 5.2) * 0.07 * u;
          const sway2 = Math.cos(t * 0.6 + tn.ph * 1.7 + u * 3.1) * 0.06 * u;
          const nx = Math.cos(tn.th) * 0.47 * shrink * (1 - u * 0.3) + sway - dx * u * u * tn.len * 0.5;
          const nz = Math.sin(tn.th) * 0.47 * shrink * (1 - u * 0.3) + sway2 - dz * u * u * tn.len * 0.5;
          const ny = -u * tn.len * (1 - 0.15 * c * (1 - u)) - dy * u * u * tn.len * 0.3;
          arr[k++] = px; arr[k++] = py; arr[k++] = pz;
          arr[k++] = nx; arr[k++] = ny; arr[k++] = nz;
          px = nx; py = ny; pz = nz;
        }
      }
      this.tentLines.geometry.attributes.position.needsUpdate = true;
    }
    if (this.arms) {
      const arr = this.armMesh.geometry.attributes.position.array;
      const S = this.arms.S, fr = a.arms.frill;
      let k = 0;
      for (const am of this.arms.list) {
        const ox = Math.cos(am.th) * 0.08, oz = Math.sin(am.th) * 0.08;
        for (let s = 0; s <= S; s++) {
          const u = s / S;
          const cx = ox * (1 + u) + Math.sin(t * 0.6 + am.ph + u * 3.4) * 0.07 * u - dx * u * u * am.len * 0.4;
          const cz = oz * (1 + u) + Math.cos(t * 0.5 + am.ph + u * 2.7) * 0.07 * u - dz * u * u * am.len * 0.4;
          const cy = a.bellH * 0.15 - u * am.len - dy * u * u * am.len * 0.2;
          const w = (0.08 - 0.06 * u) * (1 + fr * 0.8 * Math.abs(Math.sin(u * 14 + t * 1.3 + am.ph)));
          const nx = -Math.sin(am.th), nz = Math.cos(am.th);
          arr[k++] = cx - nx * w; arr[k++] = cy; arr[k++] = cz - nz * w;
          arr[k++] = cx + nx * w; arr[k++] = cy; arr[k++] = cz + nz * w;
        }
      }
      this.armMesh.geometry.attributes.position.needsUpdate = true;
    }
  }

  dispose() { for (const m of this.materials) m.dispose(); }
}

// ── big schools: one instanced batch per species ───────────────────────────

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YZX'), _p = new THREE.Vector3(), _s = new THREE.Vector3();

/**
 * Hundreds of fish of one species drawn in two draw calls (body + fins). Each instance carries
 * its own swim phase/amplitude in the `aBend` attribute, so the whole school still swims.
 */
export class SchoolBatch {
  constructor(sp, members) {
    this.sp = sp;
    this.members = members;
    const n = members.length;
    const a = assets(sp, fishAssets);
    const m = fishMaterials(a, sp, 'inst');
    this.materials = [m.body, m.fin];
    this.bend = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2);
    this.bend.setUsage(THREE.DynamicDrawUsage);
    const gb = a.body.clone(), gf = a.fin.clone();
    gb.setAttribute('aBend', this.bend);
    gf.setAttribute('aBend', this.bend);
    this.geos = [gb, gf];
    this.body = new THREE.InstancedMesh(gb, m.body, n);
    this.fin = new THREE.InstancedMesh(gf, m.fin, n);
    for (const im of [this.body, this.fin]) { im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; }
    this.body.castShadow = true;
    this.fin.renderOrder = 1;
    this.body.userData.batch = this;
    this.group = new THREE.Group();
    this.group.add(this.body, this.fin);
  }

  sync() {
    const arr = this.bend.array;
    for (let i = 0; i < this.members.length; i++) {
      const e = this.members[i];
      _p.set(e.x, e.y, e.z);
      _e.set(e.roll || 0, e.yaw || 0, e.pitch || 0, 'YZX');
      _q.setFromEuler(_e);
      _s.setScalar(e.obj.group.visible ? e.L : 0);
      _m.compose(_p, _q, _s);
      this.body.setMatrixAt(i, _m);
      this.fin.setMatrixAt(i, _m);
      arr[i * 2] = e.phase;
      arr[i * 2 + 1] = e.amp;
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.fin.instanceMatrix.needsUpdate = true;
    this.bend.needsUpdate = true;
  }

  dispose() { for (const m of this.materials) m.dispose(); for (const g of this.geos) g.dispose(); }
}

/** Stand-in render object for a fish that lives in a SchoolBatch. */
export const batchProxy = () => ({ proxy: true, group: { visible: true }, pickables: [], sync() {}, dispose() {} });

/** Approximate total length (in body lengths) — used for camera framing. */
export const creatureReach = (sp) => (formOf(sp) === 'jelly' ? 2 : 1.4);

void shade;
