// Rays seen from above at a shallow angle; wings bend with each flap.
// Units: disc length = 1 (tail base at u = -0.5, nose at u = 0.5); v runs -1 … 1 across the span.

import { rng, hashStr, rgba, shade, mix, makeCanvas, TAU, lerp } from '../util.js';

let TILT = 0.6;
/** Viewing angle used when painting (1 = straight from above; the 3D renderer paints skins this way). */
export function setRayTilt(v) { TILT = v; } // how flattened the disc looks (0 = edge-on, 1 = straight from above)

const OUTLINES = {
  diamond: [[0.5, 0], [0.32, 0.38], [0.04, 1], [-0.26, 0.55], [-0.5, 0.08]],
  round: [[0.5, 0], [0.43, 0.5], [0.25, 0.87], [0, 1], [-0.25, 0.87], [-0.43, 0.5], [-0.5, 0.07]],
  manta: [[0.45, 0.22], [0.36, 0.38], [0.16, 0.66], [-0.06, 1], [-0.14, 0.86], [-0.3, 0.34], [-0.5, 0.08]],
  eagle: [[0.64, 0], [0.5, 0.07], [0.42, 0.13], [0.26, 0.48], [-0.04, 1], [-0.2, 0.62], [-0.5, 0.07]],
  cownose: [[0.47, 0], [0.5, 0.07], [0.43, 0.2], [0.2, 0.56], [-0.04, 1], [-0.22, 0.58], [-0.5, 0.07]],
};

function spec(sp) {
  const r = sp.ray || {};
  return { shape: OUTLINES[r.shape] ? r.shape : 'diamond', span: r.span ?? 1.4, tail: r.tail ?? 1.1 };
}

/** Smooth closed outline (both wings) as [u, v] points. */
const outlineCache = new WeakMap();
function outline(sp) {
  let o = outlineCache.get(sp);
  if (o) return o;
  const pts = OUTLINES[spec(sp).shape];
  const half = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < 8; s++) {
      const t = s / 8, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      half.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  half.push(pts[pts.length - 1]);
  o = [...half, ...half.slice().reverse().map(([u, v]) => [u, -v])];
  outlineCache.set(sp, o);
  return o;
}

/** Map disc coords to drawing coords (length units) with wing flap. */
function mapper(sp, flap) {
  const S = spec(sp);
  const hs = S.span / 2;
  return (u, v) => {
    const av = Math.abs(v);
    const bend = flap * Math.pow(av, 1.8) * hs * 0.24;
    const lag = flap * Math.pow(av, 2) * 0.04;
    return [u - lag, v * hs * TILT - bend];
  };
}

const spotCache = new WeakMap();
function spotsFor(sp) {
  let s = spotCache.get(sp);
  if (s) return s;
  s = [];
  const o = outline(sp);
  const cv = makeCanvas(4, 4).getContext('2d');
  const path = new Path2D();
  o.forEach(([u, v], i) => (i ? path.lineTo(u * 100, v * 100) : path.moveTo(u * 100, v * 100)));
  path.closePath();
  for (const L of sp.pattern || []) {
    if (L.type !== 'spots') continue;
    const r = rng(L.seed ?? hashStr(sp.id) + s.length);
    let tries = 0, made = 0;
    while (made < (L.count ?? 30) && tries++ < 4000) {
      const u = r() - 0.5, v = r() * 2 - 1;
      if (!cv.isPointInPath(path, u * 100 * 1.08, v * 100 * 1.08)) continue;
      s.push({ u, v, r: (L.r ?? 0.02) * (0.7 + r() * 0.6), color: L.color, ring: L.ring });
      made++;
    }
  }
  spotCache.set(sp, s);
  return s;
}

export function rayColors(sp, fog) {
  const c = sp.colors || {};
  const f = (x) => (x && fog && fog.amount > 0 ? mix(x, fog.color, fog.amount) : x);
  return { top: f(c.top || '#6b6256'), belly: f(c.belly || '#eae6de'), edge: f(c.edge || null), eye: f(c.eye || '#222222') };
}

/** ctx is at the ray origin, in disc-length units, facing +x. */
export function drawRay(ctx, sp, cols, phase, detail, fog) {
  const S = spec(sp);
  const flap = Math.sin(phase) * (S.shape === 'manta' || S.shape === 'eagle' || S.shape === 'cownose' ? 0.85 : 0.4);
  const M = mapper(sp, flap);
  const o = outline(sp);

  // tail
  ctx.save();
  const tl = S.tail;
  ctx.strokeStyle = rgba(shade(cols.top, -0.15), 0.95);
  ctx.lineCap = 'round';
  const N = 12;
  for (let i = 0; i < N; i++) {
    const a = i / N, b = (i + 1) / N;
    const ya = Math.sin(phase * 0.7 - a * 4) * 0.04 * a, yb = Math.sin(phase * 0.7 - b * 4) * 0.04 * b;
    ctx.lineWidth = lerp(0.05, 0.008, a);
    ctx.beginPath();
    ctx.moveTo(-0.48 - a * tl, ya);
    ctx.lineTo(-0.48 - b * tl, yb);
    ctx.stroke();
  }
  ctx.restore();

  // cephalic fins (manta)
  if (S.shape === 'manta') {
    ctx.fillStyle = shade(cols.top, -0.1);
    for (const sgn of [-1, 1]) {
      const [x0, y0] = M(0.43, 0.2 * sgn);
      ctx.beginPath();
      ctx.ellipse(x0 + 0.08, y0, 0.11, 0.03, sgn * 0.1, 0, TAU);
      ctx.fill();
    }
  }

  // underside peeking along the near edge when the wing lifts
  const pts = o.map(([u, v]) => M(u, v));
  if (flap < 0) {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y + 0.012) : ctx.moveTo(x, y + 0.012)));
    ctx.closePath();
    ctx.fillStyle = cols.belly;
    ctx.fill();
  }

  // disc
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  const hs = S.span / 2 * TILT;
  const gr = ctx.createRadialGradient(0.05, -hs * 0.1, 0.02, 0.0, 0, Math.max(0.55, hs * 1.2));
  gr.addColorStop(0, shade(cols.top, 0.16));
  gr.addColorStop(0.65, cols.top);
  gr.addColorStop(1, shade(cols.top, -0.28));
  ctx.fillStyle = gr;
  ctx.fill();
  ctx.save();
  ctx.clip();

  // light falls on the wing as it bends
  const lg = ctx.createLinearGradient(0, -hs, 0, hs);
  lg.addColorStop(0, `rgba(255,255,255,${0.08 + Math.max(0, -flap) * 0.08})`);
  lg.addColorStop(0.5, 'rgba(255,255,255,0)');
  lg.addColorStop(1, `rgba(0,0,0,${0.18 + Math.max(0, flap) * 0.1})`);
  ctx.fillStyle = lg;
  ctx.fillRect(-1, -2, 2, 4);

  for (const L of sp.pattern || []) {
    if (L.type === 'patch') {
      const [x, y] = M(L.u ?? 0, L.v ?? 0);
      ctx.fillStyle = rgba(fog ? mix(L.color, fog.color, fog.amount) : L.color, L.alpha ?? 1);
      ctx.beginPath(); ctx.ellipse(x, y, L.rx ?? 0.08, (L.ry ?? 0.08) * TILT, 0, 0, TAU); ctx.fill();
      if (L.mirror !== false && (L.v ?? 0) !== 0) {
        const [x2, y2] = M(L.u ?? 0, -(L.v ?? 0));
        ctx.beginPath(); ctx.ellipse(x2, y2, L.rx ?? 0.08, (L.ry ?? 0.08) * TILT, 0, 0, TAU); ctx.fill();
      }
    } else if (L.type === 'eyespot') {
      const [x, y] = M(L.u ?? 0, L.v ?? 0);
      ctx.fillStyle = L.ring || '#e69a3a';
      ctx.beginPath(); ctx.ellipse(x, y, (L.r ?? 0.04) * 1.4, (L.r ?? 0.04) * 1.4 * TILT, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = L.color || '#111';
      ctx.beginPath(); ctx.ellipse(x, y, L.r ?? 0.04, (L.r ?? 0.04) * TILT, 0, 0, TAU); ctx.fill();
    }
  }
  if (detail > 0) {
    for (const s of spotsFor(sp)) {
      const [x, y] = M(s.u, s.v);
      const col = fog ? mix(s.color, fog.color, fog.amount) : s.color;
      if (s.ring) { ctx.fillStyle = s.ring; ctx.beginPath(); ctx.ellipse(x, y, s.r * 1.5, s.r * 1.5 * TILT, 0, 0, TAU); ctx.fill(); }
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(x, y, s.r, s.r * TILT, 0, 0, TAU); ctx.fill();
    }
  }
  // spine ridge
  const rg = ctx.createLinearGradient(0, -0.05, 0, 0.05);
  rg.addColorStop(0, 'rgba(255,255,255,0.0)');
  rg.addColorStop(0.5, 'rgba(255,255,255,0.10)');
  rg.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.ellipse(-0.02, 0, 0.42, 0.05, 0, 0, TAU); ctx.fill();
  ctx.restore();

  ctx.strokeStyle = cols.edge ? rgba(cols.edge, 0.8) : 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.008;
  ctx.stroke();

  // eyes and spiracles
  for (const sgn of [-1, 1]) {
    const [x, y] = M(S.shape === 'manta' ? 0.4 : 0.3, 0.12 * sgn * (S.shape === 'manta' ? 1.6 : 1));
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(x, y, 0.026, 0.02, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = cols.eye;
    ctx.beginPath(); ctx.ellipse(x + 0.003, y, 0.016, 0.012, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath(); ctx.arc(x + 0.008, y - 0.004, 0.004, 0, TAU); ctx.fill();
  }
}

export function rayExtent(sp) {
  const S = spec(sp);
  return { x0: -0.5 - S.tail, x1: S.shape === 'eagle' ? 0.66 : 0.58, y0: -S.span / 2 * TILT - S.span * 0.3, y1: S.span / 2 * TILT + 0.05 };
}

/** Real disc length in cm (sizeCm is the disc width for rays). */
export const rayLengthCm = (sp) => sp.sizeCm / spec(sp).span;
