// Side-view fish & shark renderer.
//
// A fish is split in two:
//   • a cached sprite (body, dorsal/anal/pelvic fins, pattern, shading, eye) rendered once per
//     species × fog level, and
//   • live parts drawn every frame (tail beat with foreshortening, flapping pectoral fin).
// All geometry is in "body lengths" (snout to tail base = 1, x ∈ [-0.5, 0.5], head toward +x).

import { clamp, lerp, smoothstep, rng, hashStr, mix, shade, rgba, makeCanvas, TAU } from '../util.js';

const BODY_DEFAULTS = {
  depth: 0.35, peak: 0.55, nose: 0.5, peduncle: 0.22, taper: 0.6, back: 1, belly: 1, noseY: 0.15,
  hump: 0, snout: 0, eye: 0.05, eyeT: 0.86, eyeY: -0.25, mouth: 'terminal', scales: 0.5, gills: 0,
  alpha: 1, skeleton: false, barbels: 0, head: null,
};
const SHARK_BODY = {
  depth: 0.2, peak: 0.6, nose: 0.3, peduncle: 0.16, taper: 0.9, noseY: -0.08, eye: 0.022, eyeT: 0.885,
  eyeY: -0.2, mouth: 'shark', scales: 0, gills: 5,
};

const specCache = new WeakMap();

/** Species with every default filled in (cached per species object). */
export function fishSpec(sp) {
  let s = specCache.get(sp);
  if (s) return s;
  const shark = sp.form === 'shark';
  const body = { ...BODY_DEFAULTS, ...(shark ? SHARK_BODY : {}), ...(sp.body || {}) };
  const c = sp.colors || {};
  const side = c.side || '#9aa7b0';
  const colors = {
    back: c.back || shade(side, -0.25), side, belly: c.belly || shade(side, 0.45),
    fin: c.fin || side, finEdge: c.finEdge || null, eye: c.eye || (shark ? '#1b1f24' : '#c9a227'),
  };
  const tail = { type: shark ? 'heterocercal' : 'forked', size: shark ? 0.34 : 0.3, spread: 1, ...(sp.tail || {}) };
  const pectoral = sp.pectoral === false ? null : { len: shark ? 0.2 : 0.14, style: shark ? 'wing' : 'normal', ...(sp.pectoral || {}) };
  s = { body, colors, tail, pectoral, shark, sp };
  s.g = makeGeom(body);
  specCache.set(sp, s);
  return s;
}

// ── geometry ───────────────────────────────────────────────────────────────

function makeGeom(b) {
  const H = b.depth, pk = clamp(b.peak, 0.15, 0.9), p = clamp(b.peduncle, 0.02, 1);
  const eTail = 0.5 + b.taper, eNose = 0.28 + (1 - clamp(b.nose, 0, 1)) * 1.05;
  const half = (t) => {
    t = clamp(t, 0, 1);
    if (t <= pk) return p + (1 - p) * Math.pow(Math.sin((t / pk) * Math.PI / 2), eTail);
    return Math.pow(Math.max(0, Math.cos(((t - pk) / (1 - pk)) * Math.PI / 2)), eNose);
  };
  const off = (t) => b.noseY * H * 0.5 * smoothstep(pk, 1, clamp(t, 0, 1));
  const bump = (t) => b.hump * Math.exp(-(((t - 0.8) / 0.13) ** 2));
  const top = (t) => off(t) - (H / 2) * half(t) * b.back * (1 + bump(t));
  const bot = (t) => off(t) + (H / 2) * half(t) * b.belly;
  const x = (t) => t - 0.5;
  /** y at relative height yr (-1 top edge … 1 bottom edge) for position t. */
  const yAt = (t, yr) => { const a = top(t), c = bot(t); return (a + c) / 2 + yr * (c - a) / 2; };
  const ts = [];
  for (let i = 0; i <= 64; i++) ts.push(1 - Math.pow(1 - i / 64, 1.35));
  let minTop = 0, maxBot = 0;
  for (const t of ts) { minTop = Math.min(minTop, top(t)); maxBot = Math.max(maxBot, bot(t)); }
  return { H, half, top, bot, x, yAt, ts, minTop, maxBot, tip: off(1) };
}

function bodyPath(ctx, g) {
  ctx.beginPath();
  ctx.moveTo(g.x(0), g.top(0));
  for (const t of g.ts) ctx.lineTo(g.x(t), g.top(t));
  for (let i = g.ts.length - 1; i >= 0; i--) ctx.lineTo(g.x(g.ts[i]), g.bot(g.ts[i]));
  ctx.closePath();
}

// ── fins (sprite) ──────────────────────────────────────────────────────────

const FIN_EXT = { round: 0.05, pointed: 0.04, sail: 0.06, trailing: 0.2, spiny: 0.04, spines: 0.02, low: 0.01, tri: 0.05 };

function finHeight(shape, u, h) {
  switch (shape) {
    case 'pointed': return u < 0.3 ? h * Math.sin((u / 0.3) * Math.PI / 2) : h * (1 - 0.88 * Math.pow((u - 0.3) / 0.7, 0.85));
    case 'sail': return h * Math.pow(Math.min(1, u / 0.16), 0.55) * (u < 0.72 ? 1 : Math.sqrt(Math.max(0, 1 - ((u - 0.72) / 0.28) ** 2)));
    case 'trailing': return u < 0.12 ? h * 0.5 * (u / 0.12) : h * (0.5 + 0.5 * Math.pow((u - 0.12) / 0.88, 1.4));
    case 'low': return h * Math.min(1, u / 0.06) * (u > 0.9 ? Math.max(0, (1 - u) / 0.1) : 1);
    case 'tri': {
      if (u < 0.36) return h * Math.pow(Math.sin((u / 0.36) * Math.PI / 2), 0.75);
      const v = (u - 0.36) / 0.64;
      return h * (Math.pow(1 - v, 1.9) * 0.86 + 0.14 * v);
    }
    case 'spiny': {
      const base = finHeight('round', u, h);
      return u < 0.55 ? base * (1 - 0.22 * Math.abs(Math.sin(u * Math.PI * 9))) : base;
    }
    case 'spines': return h * 0.32 * Math.min(1, u / 0.08) * (u > 0.85 ? (1 - u) / 0.15 : 1);
    case 'round':
    default: {
      const a = Math.pow(Math.sin(Math.min(u / 0.24, 1) * Math.PI / 2), 0.8);
      const c = u < 0.58 ? 1 : Math.sqrt(Math.max(0, 1 - ((u - 0.58) / 0.42) ** 2));
      return h * a * Math.max(c, 0);
    }
  }
}

/** Returns base and outer polylines (front → rear) for a dorsal (up) or anal (down) fin. */
function finGeom(g, f, up) {
  const edge = up ? g.top : g.bot, sgn = up ? -1 : 1;
  const shape = f.shape || 'round', h = f.h ?? 0.12;
  const ext = f.ext ?? FIN_EXT[shape] ?? 0.04;
  const xf = g.x(f.to), xr = g.x(f.from), w = xf - xr;
  const n = 26, base = [], outer = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const tb = f.to - (f.to - f.from) * u;
    base.push([g.x(tb), edge(tb) - sgn * 0.012]);
    const xo = xf - u * (w + ext);
    const ty = clamp(xo + 0.5, 0, 1);
    outer.push([xo, edge(ty) + sgn * finHeight(shape, u, h)]);
  }
  return { base, outer, sgn, h, shape, xf, xr, ext };
}

function drawFin(ctx, g, f, up, colors, seed) {
  const fg = finGeom(g, f, up);
  const col = f.color || colors.fin;
  const alpha = f.alpha ?? 0.85;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(fg.base[0][0], fg.base[0][1]);
  for (const [x, y] of fg.outer) ctx.lineTo(x, y);
  for (let i = fg.base.length - 1; i >= 0; i--) ctx.lineTo(fg.base[i][0], fg.base[i][1]);
  ctx.closePath();
  const ym = fg.base[Math.floor(fg.base.length / 2)][1];
  const gr = ctx.createLinearGradient(0, ym, 0, ym + fg.sgn * Math.max(fg.h, 0.02));
  gr.addColorStop(0, rgba(col, alpha));
  gr.addColorStop(1, rgba(shade(col, 0.08), alpha * 0.62));
  ctx.fillStyle = gr;
  ctx.fill();
  ctx.clip();
  // fin rays
  if (fg.shape !== 'spines') {
    const n = clamp(Math.round((fg.xf - fg.xr) / 0.022), 5, 24);
    ctx.strokeStyle = rgba(shade(col, -0.45), 0.28 * alpha);
    ctx.lineWidth = 0.0045;
    ctx.beginPath();
    for (let i = 1; i < n; i++) {
      const k = Math.round((i / n) * (fg.base.length - 1));
      ctx.moveTo(fg.base[k][0], fg.base[k][1]);
      ctx.lineTo(fg.outer[k][0], fg.outer[k][1]);
    }
    ctx.stroke();
  }
  if (f.spots) {
    const r = rng(seed);
    ctx.fillStyle = f.spots;
    for (let i = 0; i < 18; i++) {
      const k = Math.floor(r() * fg.base.length), q = 0.25 + r() * 0.7;
      const x = lerp(fg.base[k][0], fg.outer[k][0], q), y = lerp(fg.base[k][1], fg.outer[k][1], q);
      ctx.beginPath(); ctx.arc(x, y, 0.006 + r() * 0.006, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
  const edge = f.edge || colors.finEdge;
  if (edge) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(fg.outer[0][0], fg.outer[0][1]);
    for (const [x, y] of fg.outer) ctx.lineTo(x, y);
    ctx.strokeStyle = rgba(edge, alpha);
    ctx.lineWidth = f.edgeW ?? 0.014;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }
  if (fg.shape === 'spines') {
    // lionfish: separate long spines, banded, with a membrane at the base
    const n = 13;
    for (let i = 0; i < n; i++) {
      const k = Math.round((i / (n - 1)) * (fg.base.length - 1));
      const [bx, by] = fg.base[k];
      const len = fg.h * (0.75 + 0.35 * Math.sin((i / n) * Math.PI)) * (i < 2 ? 0.8 : 1);
      const ang = -Math.PI / 2 - 0.32 - (i / n) * 0.25;
      const ex = bx + Math.cos(ang) * len, ey = by + fg.sgn * Math.abs(Math.sin(ang)) * len;
      const seg = 6;
      for (let s = 0; s < seg; s++) {
        ctx.beginPath();
        ctx.moveTo(lerp(bx, ex, s / seg), lerp(by, ey, s / seg));
        ctx.lineTo(lerp(bx, ex, (s + 1) / seg), lerp(by, ey, (s + 1) / seg));
        ctx.strokeStyle = s % 2 ? rgba(edge || '#f4efe6', 0.95) : rgba(col, 0.95);
        ctx.lineWidth = 0.009 * (1 - s / seg * 0.5);
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }
  }
}

function drawPelvic(ctx, g, p, colors) {
  const t = p.at ?? 0.62, len = p.len ?? 0.1, col = p.color || colors.fin;
  const x = g.x(t), y = g.bot(t) - 0.01;
  ctx.save();
  if (p.thread) {
    ctx.strokeStyle = rgba(col, 0.85);
    ctx.lineWidth = 0.007;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - len * 0.15, y + len * 0.55, x - len * 0.55, y + len * 0.85);
    ctx.stroke();
  } else {
    ctx.fillStyle = rgba(col, p.alpha ?? 0.8);
    ctx.beginPath();
    ctx.moveTo(x + 0.02, y);
    ctx.quadraticCurveTo(x - len * 0.05, y + len * 0.75, x - len * 0.55, y + len * 0.78);
    ctx.quadraticCurveTo(x - len * 0.3, y + len * 0.3, x - 0.03, y);
    ctx.closePath();
    ctx.fill();
    if (p.edge || colors.finEdge) {
      ctx.strokeStyle = rgba(p.edge || colors.finEdge, 0.8);
      ctx.lineWidth = 0.008;
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ── body pattern layers ────────────────────────────────────────────────────

function bandPath(ctx, g, t, w, curve = 0, y0 = -1, y1 = 1) {
  const full0 = y0 <= -1 ? -1.6 : y0, full1 = y1 >= 1 ? 1.6 : y1;
  const N = 12;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const yr = lerp(full0, full1, i / N);
    const bow = curve * (1 - Math.min(1, yr * yr));
    const xx = g.x(t) - w / 2 + bow, yy = g.yAt(t, yr);
    i ? ctx.lineTo(xx, yy) : ctx.moveTo(xx, yy);
  }
  for (let i = N; i >= 0; i--) {
    const yr = lerp(full0, full1, i / N);
    const bow = curve * (1 - Math.min(1, yr * yr));
    ctx.lineTo(g.x(t) + w / 2 + bow, g.yAt(t, yr));
  }
  ctx.closePath();
}

function regionPath(ctx, g, from, to, y0, y1) {
  ctx.beginPath();
  const N = 24;
  for (let i = 0; i <= N; i++) { const t = lerp(from, to, i / N); const y = g.yAt(t, y0); i ? ctx.lineTo(g.x(t), y) : ctx.moveTo(g.x(t), y); }
  for (let i = N; i >= 0; i--) { const t = lerp(from, to, i / N); ctx.lineTo(g.x(t), g.yAt(t, y1)); }
  ctx.closePath();
}

const BBOX = { x: -0.8, y: -0.9, w: 1.8, h: 1.8 };

function paintLayer(ctx, g, L, seedBase, kpx) {
  const a = L.alpha ?? 1;
  ctx.save();
  ctx.globalAlpha *= a;
  switch (L.type) {
    case 'split': {
      const at = g.x(L.at ?? 0.5), soft = Math.max(0.005, L.soft ?? 0.06), ang = Math.atan(L.slant || 0);
      const dx = Math.cos(ang) * soft / 2, dy = Math.sin(ang) * soft / 2;
      const gr = ctx.createLinearGradient(at - dx, -dy, at + dx, dy);
      const head = L.side === 'head';
      gr.addColorStop(0, rgba(L.color, head ? 0 : 1));
      gr.addColorStop(1, rgba(L.color, head ? 1 : 0));
      ctx.fillStyle = gr;
      ctx.fillRect(BBOX.x, BBOX.y, BBOX.w, BBOX.h);
      break;
    }
    case 'band': {
      const w = L.w ?? 0.06;
      if (L.edge) { ctx.fillStyle = L.edge; bandPath(ctx, g, L.at, w + 2 * (L.edgeW ?? 0.012), L.curve, L.y0, L.y1); ctx.fill(); }
      ctx.fillStyle = L.color;
      bandPath(ctx, g, L.at, w, L.curve, L.y0, L.y1);
      ctx.fill();
      break;
    }
    case 'bars': {
      const n = L.count ?? 4, from = L.from ?? 0.1, to = L.to ?? 0.85, w = L.w ?? 0.04;
      const y0 = L.y0 ?? -1, y1 = L.y1 ?? 1;
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? (from + to) / 2 : from + (to - from) * (i / (n - 1));
        if (y1 < 1 || y0 > -1) {
          const ya = g.yAt(t, y0), yb = g.yAt(t, y1);
          const gr = ctx.createLinearGradient(0, ya, 0, yb);
          gr.addColorStop(0, rgba(L.color, y0 > -1 ? 0 : 1));
          gr.addColorStop(y0 > -1 ? 0.25 : 0, rgba(L.color, 1));
          gr.addColorStop(y1 < 1 ? 0.7 : 1, rgba(L.color, 1));
          gr.addColorStop(1, rgba(L.color, y1 < 1 ? 0 : 1));
          ctx.fillStyle = gr;
        } else ctx.fillStyle = L.color;
        bandPath(ctx, g, t, w, L.curve || 0, y0, y1);
        ctx.fill();
      }
      break;
    }
    case 'stripe': {
      const from = L.from ?? 0.05, to = L.to ?? 0.9, y = L.y ?? 0, w = L.w ?? 0.15;
      const N = 30, upper = [], lower = [];
      for (let i = 0; i <= N; i++) {
        const t = lerp(from, to, i / N);
        const env = smoothstep(from, from + 0.05, t) * smoothstep(to, to - 0.05, t);
        const hgt = (g.bot(t) - g.top(t)) * w * 0.5 * Math.max(env, 0.25);
        const cy = g.yAt(t, y);
        upper.push([g.x(t), cy - hgt]);
        lower.push([g.x(t), cy + hgt]);
      }
      ctx.beginPath();
      upper.forEach(([x, yy], i) => (i ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy)));
      for (let i = lower.length - 1; i >= 0; i--) ctx.lineTo(lower[i][0], lower[i][1]);
      ctx.closePath();
      ctx.fillStyle = L.color;
      if (L.glow) { ctx.shadowColor = L.color; ctx.shadowBlur = Math.max(2, kpx * 0.035); }
      ctx.fill();
      if (L.glow) {
        ctx.shadowBlur = 0;
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha *= 0.35;
        ctx.fill();
      }
      break;
    }
    case 'spots': {
      const r = rng(L.seed ?? seedBase);
      const from = L.from ?? 0.02, to = L.to ?? 0.98, y0 = L.y0 ?? -1, y1 = L.y1 ?? 1;
      const rad = L.r ?? 0.015, rv = L.rVar ?? 0.3, n = L.count ?? 20;
      const pts = [];
      if (L.grid) {
        const area = (to - from) * g.H * ((y1 - y0) / 2);
        const gap = Math.sqrt(area / Math.max(n, 1)) * 1.05;
        let row = 0;
        for (let yr = y0 + 0.08; yr <= y1 - 0.02; yr += gap / (g.H * 0.5) * 0.9, row++) {
          for (let t = from + (row % 2 ? gap / 2 : 0); t <= to; t += gap) pts.push([t + (r() - 0.5) * gap * 0.25, yr + (r() - 0.5) * 0.06]);
        }
      } else {
        for (let i = 0; i < n; i++) pts.push([lerp(from, to, r()), lerp(y0, y1, r())]);
      }
      for (const [t, yr] of pts) {
        const rr = rad * (1 + rv * (r() * 2 - 1));
        const x = g.x(t), yy = g.yAt(t, yr);
        if (L.ring) { ctx.fillStyle = L.ring; ctx.beginPath(); ctx.arc(x, yy, rr * 1.45, 0, TAU); ctx.fill(); }
        ctx.fillStyle = L.color;
        ctx.beginPath(); ctx.arc(x, yy, rr, 0, TAU); ctx.fill();
      }
      break;
    }
    case 'patch': {
      const x = g.x(L.t ?? 0.5), y = g.yAt(L.t ?? 0.5, L.y ?? 0);
      ctx.translate(x, y);
      ctx.rotate(((L.rot || 0) * Math.PI) / 180);
      ctx.scale(L.rx ?? 0.1, L.ry ?? 0.06);
      const soft = clamp(L.soft ?? 0, 0, 1);
      if (soft > 0) {
        const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        gr.addColorStop(0, rgba(L.color, 1));
        gr.addColorStop(1 - soft, rgba(L.color, 1));
        gr.addColorStop(1, rgba(L.color, 0));
        ctx.fillStyle = gr;
      } else ctx.fillStyle = L.color;
      ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill();
      break;
    }
    case 'eyespot': {
      const x = g.x(L.t ?? 0.15), y = g.yAt(L.t ?? 0.15, L.y ?? -0.3), r = L.r ?? 0.04;
      ctx.fillStyle = L.ring || '#f2f0e8';
      ctx.beginPath(); ctx.arc(x, y, r * 1.38, 0, TAU); ctx.fill();
      ctx.fillStyle = L.color || '#111';
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      break;
    }
    case 'maze': {
      const r = rng(L.seed ?? seedBase), w = L.w ?? 0.012, n = Math.round(28 * (L.density ?? 1));
      ctx.strokeStyle = L.color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (let i = 0; i < n; i++) {
        let t = r(), yr = r() * 2 - 1, ang = r() * TAU;
        ctx.beginPath();
        ctx.moveTo(g.x(t), g.yAt(t, yr));
        for (let s = 0; s < 16; s++) {
          ang += (r() - 0.5) * 1.3;
          t += Math.cos(ang) * w * 1.6;
          yr += (Math.sin(ang) * w * 1.6) / Math.max(g.H * 0.5, 0.05);
          ctx.lineTo(g.x(t), g.yAt(clamp(t, 0, 1), yr));
        }
        ctx.stroke();
      }
      break;
    }
    case 'lines': {
      regionPath(ctx, g, L.from ?? 0, L.to ?? 1, L.y0 ?? -1.2, L.y1 ?? 1.2);
      ctx.clip();
      const gap = L.gap ?? 0.04, w = L.w ?? 0.012;
      ctx.rotate(((L.angle ?? 0) * Math.PI) / 180);
      ctx.strokeStyle = L.color; ctx.lineWidth = w;
      ctx.beginPath();
      for (let y = -1.2; y <= 1.2; y += gap) { ctx.moveTo(-1.2, y); ctx.lineTo(1.2, y); }
      ctx.stroke();
      break;
    }
    case 'reticulate': {
      const r = rng(L.seed ?? seedBase), cell = L.cell ?? 0.05, w = L.w ?? 0.008;
      const pts = [];
      const cols = Math.ceil(1.3 / cell), rows = Math.ceil((g.maxBot - g.minTop + 0.2) / cell);
      for (let j = 0; j <= rows; j++) {
        pts[j] = [];
        for (let i = 0; i <= cols; i++) pts[j][i] = [-0.65 + i * cell + (r() - 0.5) * cell * 0.6 + (j % 2) * cell * 0.5, g.minTop - 0.1 + j * cell + (r() - 0.5) * cell * 0.6];
      }
      ctx.strokeStyle = L.color; ctx.lineWidth = w; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        const p = pts[j][i];
        if (i < cols) { ctx.moveTo(p[0], p[1]); ctx.lineTo(pts[j][i + 1][0], pts[j][i + 1][1]); }
        if (j < rows) { ctx.moveTo(p[0], p[1]); ctx.lineTo(pts[j + 1][i][0], pts[j + 1][i][1]); }
      }
      ctx.stroke();
      break;
    }
    case 'rim': {
      const w = L.w ?? 0.02, side = L.side || 'both';
      ctx.strokeStyle = L.color; ctx.lineWidth = w * 2; ctx.lineJoin = 'round';
      if (side !== 'bottom') { ctx.beginPath(); g.ts.forEach((t, i) => (i ? ctx.lineTo(g.x(t), g.top(t)) : ctx.moveTo(g.x(t), g.top(t)))); ctx.stroke(); }
      if (side !== 'top') { ctx.beginPath(); g.ts.forEach((t, i) => (i ? ctx.lineTo(g.x(t), g.bot(t)) : ctx.moveTo(g.x(t), g.bot(t)))); ctx.stroke(); }
      break;
    }
    case 'gradient': {
      const [c1, c2] = L.colors || ['#000000', '#ffffff'];
      const gr = L.dir === 'v' ? ctx.createLinearGradient(0, g.minTop, 0, g.maxBot) : ctx.createLinearGradient(-0.5, 0, 0.5, 0);
      gr.addColorStop(0, c1); gr.addColorStop(1, c2);
      ctx.fillStyle = gr;
      ctx.fillRect(BBOX.x, BBOX.y, BBOX.w, BBOX.h);
      break;
    }
    case 'bands': { // evenly spaced vertical bands (alias used by some packs)
      const n = L.count ?? 5;
      for (let i = 0; i < n; i++) {
        const t = (L.from ?? 0.08) + ((L.to ?? 0.9) - (L.from ?? 0.08)) * (i / Math.max(1, n - 1));
        ctx.fillStyle = L.color; bandPath(ctx, g, t, L.w ?? 0.04, 0, -1, 1); ctx.fill();
      }
      break;
    }
    default: break;
  }
  ctx.restore();
}

// ── sprite ─────────────────────────────────────────────────────────────────

function spriteBounds(s) {
  const g = s.g, sp = s.sp;
  let up = 0.02, down = 0.02, back = 0.03;
  for (const f of [sp.dorsal, sp.dorsal2]) if (f) { up = Math.max(up, (f.h ?? 0.12) * (f.shape === 'spines' ? 1.15 : 1)); back = Math.max(back, f.ext ?? FIN_EXT[f.shape] ?? 0.05); }
  if (sp.anal) { down = Math.max(down, sp.anal.h ?? 0.1); back = Math.max(back, sp.anal.ext ?? FIN_EXT[sp.anal.shape] ?? 0.05); }
  if (sp.pelvic) down = Math.max(down, (sp.pelvic.len ?? 0.1) * (sp.pelvic.thread ? 0.9 : 0.8));
  const b = s.body;
  return {
    x0: -0.5 - back - 0.04,
    x1: 0.5 + b.snout + (b.head === 'hammer' ? 0.06 : 0) + 0.05,
    y0: g.minTop - up - 0.05 - (b.head === 'hammer' ? 0.03 : 0),
    y1: g.maxBot + down + 0.05 + (b.barbels ? 0.06 : 0),
  };
}

/**
 * Renders the static part of a fish.
 * @param k pixels per body length in the sprite
 * @param fog {color, amount 0..1, blur px}
 */
export function buildFishSprite(sp, k, fog = null) {
  const s = fishSpec(sp);
  const { g, body: b, colors } = s;
  const B = spriteBounds(s);
  const W = (B.x1 - B.x0) * k, Hh = (B.y1 - B.y0) * k;
  const cv = makeCanvas(W, Hh);
  const ctx = cv.getContext('2d');
  const ox = -B.x0 * k, oy = -B.y0 * k;
  ctx.setTransform(k, 0, 0, k, ox, oy);
  const seed = hashStr(sp.id || sp.name || 'fish');

  // fins behind the body
  if (sp.dorsal2) drawFin(ctx, g, sp.dorsal2, true, colors, seed + 1);
  if (sp.dorsal) drawFin(ctx, g, sp.dorsal, true, colors, seed + 2);
  if (sp.anal) drawFin(ctx, g, sp.anal, false, colors, seed + 3);
  if (sp.adipose) {
    ctx.fillStyle = rgba(colors.fin, 0.8);
    ctx.beginPath(); ctx.ellipse(g.x(0.13), g.top(0.13) - 0.005, 0.03, 0.022, -0.2, Math.PI, TAU); ctx.fill();
  }

  // body
  ctx.save();
  bodyPath(ctx, g);
  ctx.clip();
  ctx.globalAlpha = b.alpha;
  const gr = ctx.createLinearGradient(0, g.minTop, 0, g.maxBot);
  gr.addColorStop(0, colors.back);
  gr.addColorStop(0.4, colors.side);
  gr.addColorStop(0.62, colors.side);
  gr.addColorStop(1, colors.belly);
  ctx.fillStyle = gr;
  ctx.fillRect(BBOX.x, BBOX.y, BBOX.w, BBOX.h);

  if (b.skeleton) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#e8eef2';
    ctx.lineWidth = 0.008;
    ctx.beginPath();
    for (let t = 0.04; t <= 0.8; t += 0.01) { const y = g.yAt(t, -0.1); t === 0.04 ? ctx.moveTo(g.x(t), y) : ctx.lineTo(g.x(t), y); }
    ctx.stroke();
    ctx.lineWidth = 0.004;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    for (let t = 0.08; t <= 0.72; t += 0.026) {
      ctx.moveTo(g.x(t), g.yAt(t, -0.1)); ctx.lineTo(g.x(t) - 0.02, g.yAt(t, -0.85));
      ctx.moveTo(g.x(t), g.yAt(t, -0.1)); ctx.lineTo(g.x(t) - 0.03, g.yAt(t, 0.75));
    }
    ctx.stroke();
    ctx.globalAlpha = 0.9;
    const sg = ctx.createRadialGradient(g.x(0.76), g.yAt(0.76, 0.2), 0, g.x(0.76), g.yAt(0.76, 0.2), 0.09);
    sg.addColorStop(0, '#f6f8fa'); sg.addColorStop(1, 'rgba(200,210,220,0.0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.ellipse(g.x(0.76), g.yAt(0.76, 0.25), 0.09, g.H * 0.22, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  for (const L of sp.pattern || []) paintLayer(ctx, g, L, seed, k);

  // scale texture (only where it will be visible)
  const sc = 0.024;
  if (b.scales > 0 && sc * k >= 4) {
    ctx.save();
    ctx.globalAlpha = 0.1 * b.scales * b.alpha;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 0.003;
    ctx.beginPath();
    let row = 0;
    for (let y = g.minTop; y <= g.maxBot; y += sc * 0.55, row++) {
      for (let x = -0.5 + (row % 2) * sc * 0.5; x <= 0.36; x += sc) {
        ctx.moveTo(x - sc * 0.1, y - sc * 0.48);
        ctx.arc(x - sc * 0.1, y, sc * 0.48, -Math.PI / 2, Math.PI / 2, true);
      }
    }
    ctx.stroke();
    ctx.globalAlpha = 0.07 * b.scales * b.alpha;
    ctx.strokeStyle = '#fff';
    ctx.translate(0.004, -0.003);
    ctx.stroke();
    ctx.restore();
  }

  // shading for roundness
  ctx.globalAlpha = 1;
  const sh = ctx.createLinearGradient(0, g.minTop, 0, g.maxBot);
  const k1 = b.alpha;
  sh.addColorStop(0, `rgba(0,0,0,${0.26 * k1})`);
  sh.addColorStop(0.2, `rgba(255,255,255,${0.12 * k1})`);
  sh.addColorStop(0.42, 'rgba(255,255,255,0)');
  sh.addColorStop(0.78, `rgba(0,0,0,${0.05 * k1})`);
  sh.addColorStop(1, `rgba(0,0,0,${0.32 * k1})`);
  ctx.fillStyle = sh;
  ctx.fillRect(BBOX.x, BBOX.y, BBOX.w, BBOX.h);
  const sh2 = ctx.createLinearGradient(-0.5, 0, -0.15, 0);
  sh2.addColorStop(0, `rgba(0,0,0,${0.16 * k1})`);
  sh2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh2;
  ctx.fillRect(BBOX.x, BBOX.y, BBOX.w, BBOX.h);
  const hl = ctx.createRadialGradient(0.12, g.yAt(0.6, -0.45), 0, 0.12, g.yAt(0.6, -0.45), 0.32);
  hl.addColorStop(0, `rgba(255,255,255,${0.14 * k1})`);
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hl;
  ctx.fillRect(BBOX.x, BBOX.y, BBOX.w, BBOX.h);
  // silhouette edge
  bodyPath(ctx, g);
  ctx.strokeStyle = `rgba(0,0,0,${0.3 * k1})`;
  ctx.lineWidth = 0.014;
  ctx.stroke();
  ctx.restore();

  // head details
  ctx.save();
  if (b.gills > 0) {
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 0.005;
    for (let i = 0; i < b.gills; i++) {
      const t = 0.7 + i * 0.016;
      ctx.beginPath();
      ctx.moveTo(g.x(t), g.yAt(t, -0.3));
      ctx.quadraticCurveTo(g.x(t) - 0.008, g.yAt(t, 0.1), g.x(t) + 0.002, g.yAt(t, 0.5));
      ctx.stroke();
    }
  } else if (!s.shark) {
    ctx.strokeStyle = `rgba(0,0,0,${0.16 * b.alpha})`;
    ctx.lineWidth = 0.007;
    ctx.beginPath();
    const t0 = clamp(b.eyeT - 0.1, 0.55, 0.85);
    ctx.moveTo(g.x(t0 + 0.02), g.yAt(t0 + 0.02, -0.72));
    ctx.quadraticCurveTo(g.x(t0 - 0.035), g.yAt(t0, 0.05), g.x(t0 + 0.015), g.yAt(t0 + 0.015, 0.78));
    ctx.stroke();
    // lateral line
    ctx.strokeStyle = `rgba(255,255,255,${0.07 * b.alpha})`;
    ctx.lineWidth = 0.004;
    ctx.beginPath();
    for (let t = 0.08; t <= t0; t += 0.02) { const y = g.yAt(t, -0.38); t === 0.08 ? ctx.moveTo(g.x(t), y) : ctx.lineTo(g.x(t), y); }
    ctx.stroke();
  }

  // tube snout
  const tipX = 0.5, tipY = g.tip;
  if (b.snout > 0) {
    const th = Math.max(0.012, g.H * 0.055);
    ctx.fillStyle = colors.side;
    ctx.beginPath();
    ctx.moveTo(tipX - 0.08, tipY - th * 1.6);
    ctx.quadraticCurveTo(tipX, tipY - th, tipX + b.snout, tipY - th * 0.7);
    ctx.lineTo(tipX + b.snout, tipY + th * 0.7);
    ctx.quadraticCurveTo(tipX, tipY + th, tipX - 0.08, tipY + th * 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 0.006;
    ctx.stroke();
  }
  if (b.head === 'hammer') {
    ctx.fillStyle = colors.back;
    ctx.beginPath();
    ctx.ellipse(0.47, tipY - 0.012, 0.07, 0.016, -0.08, 0, TAU);
    ctx.fill();
  }

  // mouth
  ctx.strokeStyle = `rgba(0,0,0,${0.45 * b.alpha})`;
  ctx.lineWidth = 0.007;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const mx = tipX + b.snout;
  if (b.mouth === 'shark') {
    ctx.moveTo(g.x(0.95), g.yAt(0.95, 0.75));
    ctx.quadraticCurveTo(g.x(0.92), g.yAt(0.92, 0.95), g.x(0.88), g.yAt(0.88, 0.85));
  } else if (b.mouth === 'down') {
    ctx.moveTo(mx - 0.01, tipY + 0.008); ctx.lineTo(mx - 0.045, tipY + 0.02);
  } else if (b.mouth === 'up') {
    ctx.moveTo(mx, tipY - 0.004); ctx.lineTo(mx - 0.035, tipY + 0.01);
  } else {
    ctx.moveTo(mx, tipY + 0.002); ctx.lineTo(mx - 0.04, tipY + 0.008);
  }
  ctx.stroke();

  // barbels
  if (b.barbels) {
    ctx.strokeStyle = rgba(shade(colors.side, -0.1), 0.85);
    ctx.lineWidth = 0.006;
    for (let i = 0; i < b.barbels; i++) {
      const a = (i / Math.max(1, b.barbels - 1)) - 0.5;
      ctx.beginPath();
      ctx.moveTo(mx - 0.03, tipY + 0.01);
      ctx.quadraticCurveTo(mx - 0.02 + a * 0.03, tipY + 0.05, mx - 0.05 + a * 0.06, tipY + 0.075 + Math.abs(a) * 0.02);
      ctx.stroke();
    }
  }

  // eye
  const ex = b.head === 'hammer' ? 0.53 : g.x(b.eyeT), ey = b.head === 'hammer' ? tipY - 0.012 : g.yAt(b.eyeT, b.eyeY), er = b.eye;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.arc(ex, ey, er * 1.15, 0, TAU); ctx.fill();
  const ig = ctx.createRadialGradient(ex, ey, er * 0.2, ex, ey, er);
  ig.addColorStop(0, shade(colors.eye, 0.3));
  ig.addColorStop(1, shade(colors.eye, -0.35));
  ctx.fillStyle = ig;
  ctx.beginPath(); ctx.arc(ex, ey, er, 0, TAU); ctx.fill();
  ctx.fillStyle = '#05070a';
  ctx.beginPath(); ctx.arc(ex + er * 0.06, ey, er * 0.56, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(ex + er * 0.28, ey - er * 0.3, er * 0.2, 0, TAU); ctx.fill();
  ctx.restore();

  if (sp.pelvic && (sp.pelvic.len ?? 0.1) > 0) drawPelvic(ctx, g, sp.pelvic, colors);

  finishSprite(cv, ctx, fog);
  return { canvas: cv, ox, oy, k, live: liveColors(s, fog) };
}

/** Fog tint + depth-of-field blur applied to a finished sprite. Shared by all sprite renderers. */
export function finishSprite(cv, ctx, fog) {
  if (!fog || fog.amount <= 0) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = rgba(fog.color, fog.amount);
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.globalCompositeOperation = 'source-over';
  if (fog.blur > 0.3 && 'filter' in ctx) {
    const tmp = makeCanvas(cv.width, cv.height);
    tmp.getContext('2d').drawImage(cv, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.filter = `blur(${fog.blur.toFixed(2)}px)`;
    ctx.drawImage(tmp, 0, 0);
    ctx.filter = 'none';
  }
}

function liveColors(s, fog) {
  const f = (c) => (c && fog && fog.amount > 0 ? mix(c, fog.color, fog.amount) : c);
  const t = s.tail;
  return {
    tail: f(t.color || s.colors.fin),
    tailEdge: f(t.edge || null),
    tailSpots: f(t.spots || null),
    pect: f(s.pectoral?.color || (s.shark ? s.colors.back : s.colors.fin)),
    pectEdge: f(s.colors.finEdge),
    alpha: s.sp.fins?.alpha ?? t.alpha ?? 0.88,
  };
}

// ── live parts ─────────────────────────────────────────────────────────────

function tailPath(ctx, type, l, s, bh, wave) {
  ctx.beginPath();
  switch (type) {
    case 'lunate':
      ctx.moveTo(0, -bh);
      ctx.quadraticCurveTo(-l * 0.35, -bh - l * s * 0.18, -l, -l * s * 1.0);
      ctx.quadraticCurveTo(-l * 0.66, -l * s * 0.32, -l * 0.6, 0);
      ctx.quadraticCurveTo(-l * 0.66, l * s * 0.32, -l, l * s * 1.0);
      ctx.quadraticCurveTo(-l * 0.35, bh + l * s * 0.18, 0, bh);
      break;
    case 'truncate':
      ctx.moveTo(0, -bh);
      ctx.quadraticCurveTo(-l * 0.5, -bh - l * s * 0.22, -l, -l * s * 0.55);
      ctx.quadraticCurveTo(-l * 1.05, 0, -l, l * s * 0.55);
      ctx.quadraticCurveTo(-l * 0.5, bh + l * s * 0.22, 0, bh);
      break;
    case 'rounded':
      ctx.moveTo(0, -bh);
      ctx.bezierCurveTo(-l * 0.45, -bh - l * s * 0.5, -l * 1.05, -l * s * 0.5, -l * 1.05, 0);
      ctx.bezierCurveTo(-l * 1.05, l * s * 0.5, -l * 0.45, bh + l * s * 0.5, 0, bh);
      break;
    case 'lyre':
      ctx.moveTo(0, -bh);
      ctx.quadraticCurveTo(-l * 0.6, -bh - l * s * 0.35, -l * 1.55, -l * s * 0.95);
      ctx.quadraticCurveTo(-l * 0.85, -l * s * 0.36, -l * 0.5, 0);
      ctx.quadraticCurveTo(-l * 0.85, l * s * 0.36, -l * 1.55, l * s * 0.95);
      ctx.quadraticCurveTo(-l * 0.6, bh + l * s * 0.35, 0, bh);
      break;
    case 'veil': {
      const droop = l * 0.18;
      ctx.moveTo(0, -bh);
      ctx.bezierCurveTo(-l * 0.3, -bh - l * s * 0.45, -l * 0.7, -l * s * 0.62, -l * 0.92, -l * s * 0.5 + droop * 0.3);
      const N = 9;
      for (let i = 1; i <= N; i++) {
        const u = i / N;
        const y = lerp(-l * s * 0.5, l * s * 0.72, u) + droop * (0.3 + u * 0.7);
        const x = -l * (0.95 + 0.07 * Math.sin(wave * 0.8 + u * 5.5) + 0.06 * Math.sin(u * Math.PI));
        ctx.lineTo(x, y);
      }
      ctx.bezierCurveTo(-l * 0.6, l * s * 0.6 + droop, -l * 0.25, bh + l * s * 0.35, 0, bh);
      break;
    }
    case 'heterocercal':
      ctx.moveTo(0, -bh);
      ctx.quadraticCurveTo(-l * 0.45, -bh - l * 0.1 * s, -l, -l * s * 0.58);
      ctx.quadraticCurveTo(-l * 0.82, -l * s * 0.28, -l * 0.62, -l * 0.02);
      ctx.quadraticCurveTo(-l * 0.5, l * s * 0.12, -l * 0.42, l * s * 0.34);
      ctx.quadraticCurveTo(-l * 0.2, bh + l * 0.08 * s, 0, bh);
      break;
    case 'pointed':
      ctx.moveTo(0, -bh);
      ctx.quadraticCurveTo(-l * 0.6, -bh * 1.3, -l, 0);
      ctx.quadraticCurveTo(-l * 0.6, bh * 1.3, 0, bh);
      break;
    case 'forked':
    default:
      ctx.moveTo(0, -bh);
      ctx.quadraticCurveTo(-l * 0.5, -bh - l * s * 0.3, -l, -l * s * 0.78);
      ctx.quadraticCurveTo(-l * 0.74, -l * s * 0.22, -l * 0.56, 0);
      ctx.quadraticCurveTo(-l * 0.74, l * s * 0.22, -l, l * s * 0.78);
      ctx.quadraticCurveTo(-l * 0.5, bh + l * s * 0.3, 0, bh);
      break;
  }
  ctx.closePath();
}

/**
 * Draws tail (behind) — call before the sprite. ctx is in body-length units at the fish origin.
 * @param phase tail-beat phase (radians), @param amp beat amplitude 0..1, @param detail 0 low … 2 high
 */
export function drawFishTail(ctx, sp, live, phase, amp, detail, unitPx) {
  const s = fishSpec(sp), g = s.g, T = s.tail;
  if (T.type === 'none') return;
  const l = T.size, sprd = T.spread ?? 1;
  const bh = Math.max((g.bot(0) - g.top(0)) / 2, 0.012);
  const yc = (g.bot(0) + g.top(0)) / 2;
  const ang = amp * Math.sin(phase);
  const fs = 0.5 + 0.5 * Math.cos(ang * 1.15);
  ctx.save();
  ctx.translate(-0.5 + 0.012, yc);
  ctx.scale(fs, 1);
  ctx.transform(1, Math.sin(ang) * 0.06, 0, 1, 0, 0);
  tailPath(ctx, T.type, l, sprd, bh, phase);
  const a = live.alpha * (0.82 + 0.18 * Math.cos(ang));
  const gr = ctx.createLinearGradient(0, 0, -l * 1.1, 0);
  gr.addColorStop(0, rgba(live.tail, a));
  gr.addColorStop(live.tailEdge ? 0.68 : 1, rgba(live.tail, a * 0.8));
  if (live.tailEdge) gr.addColorStop(0.82, rgba(live.tailEdge, a));
  ctx.fillStyle = gr;
  ctx.fill();
  if (detail > 0) {
    ctx.save();
    ctx.clip();
    if (live.tailEdge) {
      ctx.strokeStyle = rgba(live.tailEdge, a);
      ctx.lineWidth = l * 0.07;
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(shade(live.tail, -0.45), 0.3 * a);
    ctx.lineWidth = Math.max(0.004, 0.8 / unitPx);
    ctx.beginPath();
    const n = 9;
    for (let i = 0; i < n; i++) {
      const v = (i / (n - 1)) * 2 - 1;
      ctx.moveTo(0, v * bh * 0.8);
      ctx.lineTo(-l * 1.6, v * l * sprd * 1.1 + v * bh);
    }
    ctx.stroke();
    if (live.tailSpots) {
      const r = rng(hashStr(sp.id || 'x') + 7);
      ctx.fillStyle = rgba(live.tailSpots, a);
      for (let i = 0; i < 26; i++) { ctx.beginPath(); ctx.arc(-l * (0.15 + r() * 0.85), (r() * 2 - 1) * l * sprd * 0.6, l * 0.025, 0, TAU); ctx.fill(); }
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Draws the pectoral fin (in front) — call after the sprite. */
export function drawFishPectoral(ctx, sp, live, phase, detail) {
  const s = fishSpec(sp), g = s.g, P = s.pectoral;
  if (!P || detail < 1 || !(P.len > 0)) return;
  const len = P.len;
  ctx.save();
  if (P.style === 'wing') {
    const t = 0.68, x = g.x(t), y = g.bot(t) - 0.02;
    const flex = Math.sin(phase * 0.35) * 0.02;
    ctx.fillStyle = rgba(live.pect, 0.96);
    ctx.beginPath();
    ctx.moveTo(x + 0.03, y);
    ctx.quadraticCurveTo(x - len * 0.15, y + len * 0.5, x - len * 0.62, y + len * (0.78 + flex));
    ctx.quadraticCurveTo(x - len * 0.4, y + len * 0.35, x - 0.06, y - 0.005);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 0.004;
    ctx.stroke();
  } else if (P.style === 'fan') {
    const t = 0.69, x = g.x(t), y = g.yAt(t, 0.2);
    const flap = Math.sin(phase * 0.5) * 0.12;
    const a0 = Math.PI * 0.62 + flap, a1 = Math.PI * 1.08 + flap;
    ctx.fillStyle = rgba(live.pect, 0.42);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, len, a0 - Math.PI / 2 + Math.PI / 2, a1, false);
    ctx.closePath();
    ctx.fill();
    ctx.lineCap = 'round';
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = lerp(a0, a1, i / (n - 1));
      const L2 = len * (1.05 + 0.15 * Math.sin(i * 1.7));
      for (let sgm = 0; sgm < 5; sgm++) {
        ctx.strokeStyle = sgm % 2 ? rgba(live.pectEdge || '#f3ece2', 0.9) : rgba(live.pect, 0.95);
        ctx.lineWidth = 0.006;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * L2 * (sgm / 5), y + Math.sin(a) * L2 * (sgm / 5));
        ctx.lineTo(x + Math.cos(a) * L2 * ((sgm + 1) / 5), y + Math.sin(a) * L2 * ((sgm + 1) / 5));
        ctx.stroke();
      }
    }
  } else {
    const t = clamp(s.body.eyeT - 0.17, 0.5, 0.75), x = g.x(t), y = g.yAt(t, 0.28);
    const ang = 0.42 + 0.32 * Math.sin(phase * 1.25);
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = rgba(live.pect, 0.5);
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.08);
    ctx.quadraticCurveTo(-len * 0.55, -len * 0.3, -len, -len * 0.06);
    ctx.quadraticCurveTo(-len * 0.75, len * 0.22, 0, len * 0.1);
    ctx.closePath();
    ctx.fill();
    if (detail > 1) {
      ctx.strokeStyle = rgba(shade(live.pect, -0.4), 0.25);
      ctx.lineWidth = 0.003;
      ctx.beginPath();
      for (let i = 0; i < 5; i++) { ctx.moveTo(0, -len * 0.04 + i * len * 0.03); ctx.lineTo(-len * 0.9, -len * 0.12 + i * len * 0.07); }
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Total drawn width (incl. tail) in body lengths — used to size thumbnails and hit boxes. */
export function fishExtent(sp) {
  const s = fishSpec(sp);
  const B = spriteBounds(s);
  const tl = s.tail.type === 'none' ? 0 : s.tail.size * (s.tail.type === 'lyre' ? 1.55 : 1.05);
  return { x0: Math.min(B.x0, -0.5 - tl), x1: B.x1, y0: Math.min(B.y0, -s.tail.size * (s.tail.spread ?? 1) * 0.8), y1: Math.max(B.y1, s.tail.size * (s.tail.spread ?? 1) * 0.9) };
}
