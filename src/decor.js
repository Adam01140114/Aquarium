// Aquascape items. Each type draws itself in local pixels with the origin at the centre of its
// base on the sand (y up = negative). Static items are rendered once into a fogged sprite;
// `dynamic` items (plants, kelp, anemones) are drawn every frame so they can sway.
// To add a decor type, add an entry to DECOR.

import { rng, mix, shade, rgba, makeCanvas, TAU, lerp, clamp } from './util.js';
import { finishSprite } from './render/fish.js';

const green = ['#4f8f3a', '#5e9e3f', '#3f7d35', '#6aa84a'];

export const DECOR = {
  rock: { label: 'Stone', group: 'any', h: 0.17, w: 1.6, palette: ['#80858b', '#8f8a82', '#6f6a64', '#9a7d5a'], draw: drawRock },
  liverock: { label: 'Live rock', group: 'salt', h: 0.24, w: 1.5, palette: ['#a89478', '#9a8a74', '#b5a184', '#8f8470'], draw: drawLiveRock },
  driftwood: { label: 'Driftwood', group: 'fresh', h: 0.32, w: 1.3, palette: ['#5e4129', '#6e4e33', '#4a3322'], draw: drawWood },
  stones: { label: 'River pebbles', group: 'fresh', h: 0.06, w: 2.4, palette: ['#8b8a86', '#9b8f80', '#6f7276'], draw: drawStones },
  vallisneria: { label: 'Tall grass', group: 'fresh', h: 0.58, w: 0.4, palette: ['#5a9a3e', '#4d8a36', '#6fae4c'], dynamic: true, draw: drawGrass },
  swordplant: { label: 'Sword plant', group: 'fresh', h: 0.3, w: 0.9, palette: ['#4f9a3c', '#3f8a35', '#62a84a'], dynamic: true, draw: drawSword },
  javafern: { label: 'Java fern', group: 'fresh', h: 0.2, w: 0.65, palette: ['#3d6e2f', '#2f5f28', '#4a7a36'], dynamic: true, draw: drawFern },
  carpet: { label: 'Grass carpet', group: 'fresh', h: 0.035, w: 4.5, palette: ['#6cae3e', '#5c9e3a', '#7cbf4c'], draw: drawCarpet },
  stemplant: { label: 'Red stem plant', group: 'fresh', h: 0.42, w: 0.38, palette: ['#c8463a', '#d86a3a', '#b33a5a'], dynamic: true, draw: drawStems },
  kelp: { label: 'Giant kelp', group: 'salt', h: 0.95, w: 0.35, palette: ['#9a8530', '#a88f35', '#8a7428'], dynamic: true, draw: drawKelp },
  seagrass: { label: 'Seagrass', group: 'salt', h: 0.2, w: 0.6, palette: ['#5f9a46', '#6ea84a', '#4e8a3e'], dynamic: true, draw: drawGrass },
  branchcoral: { label: 'Staghorn coral', group: 'salt', h: 0.17, w: 1.15, palette: ['#e07aa2', '#8fd6cc', '#e8b850', '#a084e0', '#62b8ee'], fluoro: true, draw: drawBranchCoral },
  braincoral: { label: 'Brain coral', group: 'salt', h: 0.1, w: 1.7, palette: ['#a7bf72', '#cfae78', '#86c8a6', '#d6a3a0'], fluoro: true, draw: drawBrain },
  tablecoral: { label: 'Table coral', group: 'salt', h: 0.13, w: 2.2, palette: ['#c2ab72', '#93c2ab', '#cf96bd', '#b6c46e'], fluoro: true, draw: drawTable },
  softcoral: { label: 'Leather coral', group: 'salt', h: 0.13, w: 1.15, palette: ['#ddd3a6', '#bfd99c', '#e2c0a8'], fluoro: true, draw: drawToadstool },
  seafan: { label: 'Sea fan', group: 'salt', h: 0.3, w: 0.95, palette: ['#c8353a', '#8a3ab0', '#e0b437', '#e86a2c'], sway: true, draw: drawFan },
  anemone: { label: 'Bubble-tip anemone', group: 'salt', h: 0.1, w: 1.35, palette: ['#d9a46e', '#86d86a', '#e57a9a'], dynamic: true, fluoro: true, host: true, draw: drawAnemone },
  tubesponge: { label: 'Tube sponge', group: 'salt', h: 0.17, w: 0.75, palette: ['#8e4fd1', '#e57d2e', '#e8c43a', '#c23b6a'], draw: drawSponge },
  starfish: { label: 'Sea star', group: 'salt', h: 0.03, w: 2.8, palette: ['#e2622a', '#c42c3c', '#3a6fd8'], draw: drawStar },
  airstone: { label: 'Air stone (bubbles)', group: 'any', h: 0.022, w: 1.6, palette: ['#77736d'], bubbles: true, draw: drawAirstone },
};

export const decorList = () => Object.entries(DECOR).map(([id, d]) => ({ id, label: d.label, group: d.group }));

/** Size in px (at z = 0) for an item. */
export function decorSize(item, view) {
  const T = DECOR[item.type];
  let h = T.h * view.H * (item.scale ?? 1);
  if (item.type === 'kelp') h = (view.floor - view.surface) * (0.85 + (item.scale ?? 1) * 0.1);
  return { h, w: h * T.w };
}

export function decorColor(item) {
  const T = DECOR[item.type];
  return item.color || T.palette[(item.seed >>> 3) % T.palette.length];
}

/**
 * Runtime record for one item at the current size/theme: holds its sprite (static types) and
 * fogged colour (all types). Recreated whenever the view or theme changes.
 */
export function prepareDecor(item, view, liftPx = 0) {
  const T = DECOR[item.type];
  if (!T) return null;
  const s = view.s(item.z);
  const { h, w } = decorSize(item, view);
  const level = view.fogLevel(item.z);
  const fog = view.fog(level);
  const base = decorColor(item);
  const d = {
    item, T, s, h: h * s, w: w * s, lift: liftPx, level,
    col: fog ? mix(base, fog.color, fog.amount * 0.78) : base, raw: base, fog,
    seed: item.seed >>> 0, flip: item.flip ? -1 : 1,
  };
  if (!T.dynamic) {
    const pad = 12 * view.dpr;
    const cw = Math.max(d.w, d.h) * 1.9 + pad * 2, ch = d.h * 1.45 + pad * 2;
    const cv = makeCanvas(cw, ch);
    const ctx = cv.getContext('2d');
    d.ox = cw / 2; d.oy = ch - pad - d.h * 0.12;
    ctx.translate(d.ox, d.oy);
    ctx.scale(d.flip, 1);
    T.draw(ctx, d, 0, rng(d.seed));
    finishSprite(cv, ctx, fog ? { ...fog, amount: fog.amount * 0.78, blur: fog.blur * 0.6 } : null);
    d.sprite = cv;
  }
  return d;
}

export function drawDecor(ctx, d, view, t) {
  const it = d.item;
  const x = it.x * view.W + view.cam * view.s(it.z), y = view.floorAt(it.z) - d.lift * d.s;
  d.sx = x; d.sy = y;
  if (d.sprite) {
    if (d.T.sway) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(t * 0.5 + d.seed) * 0.025);
      ctx.drawImage(d.sprite, -d.ox, -d.oy);
      ctx.restore();
    } else ctx.drawImage(d.sprite, x - d.ox, y - d.oy);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(d.flip, 1);
  d.T.draw(ctx, d, t, rng(d.seed));
  ctx.restore();
}

export function drawDecorGlow(ctx, d, strength) {
  if (!d.T.fluoro || !d.sprite || strength < 0.02) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = strength * 0.35;
  ctx.drawImage(d.sprite, d.sx - d.ox, d.sy - d.oy);
  ctx.restore();
}

/** Screen-space box used for picking and dragging items. */
export function decorBox(d) {
  return { x: d.sx - d.w / 2, y: d.sy - d.h, w: d.w, h: d.h };
}

// ── shared helpers ────────────────────────────────────────────────────────

function shadow(ctx, w, h) {
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.6);
  g.addColorStop(0, 'rgba(0,0,0,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.scale(1, 0.18);
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, w * 0.6, 0, TAU); ctx.fill();
  ctx.restore();
  void h;
}

function blobPath(ctx, cx, cy, rx, ry, r, n = 16, rough = 0.18, flatBottom = true) {
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    const k = 1 + (r() - 0.5) * rough * 2;
    const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  if (flatBottom) ctx.lineTo(cx + rx, cy + ry * 0.12);
  ctx.lineTo(cx - rx, cy + ry * 0.12);
  ctx.closePath();
}

function stoneFill(ctx, col, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, shade(col, 0.28));
  g.addColorStop(0.5, col);
  g.addColorStop(1, shade(col, -0.4));
  return g;
}

// ── static types ──────────────────────────────────────────────────────────

/** Smooth, organic dome outline (top half) built from a few octaves of noise. */
function organicPath(ctx, cx, rx, ry, r, rough = 1, n = 48) {
  const ph = [r() * TAU, r() * TAU, r() * TAU, r() * TAU];
  const amp = [0.1 * rough, 0.06 * rough, 0.035 * rough, 0.02 * rough];
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = Math.PI + (i / n) * Math.PI;
    const k = 1 + amp[0] * Math.sin(a * 3 + ph[0]) + amp[1] * Math.sin(a * 7 + ph[1]) + amp[2] * Math.sin(a * 13 + ph[2]) + amp[3] * Math.sin(a * 23 + ph[3]);
    // flatten the very bottom corners so rocks sit on the sand
    const s = Math.sin(a);
    pts.push([cx + Math.cos(a) * rx * k, Math.min(0, s * ry * k)]);
  }
  ctx.beginPath();
  ctx.moveTo(pts[0][0], 0);
  ctx.lineTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  ctx.lineTo(pts[pts.length - 1][0], 0);
  ctx.closePath();
}

/** Light from above-left, occlusion toward the sand — makes a flat shape read as a solid. */
function solidShade(ctx, cx, rx, ry, col, strength = 1) {
  const base = ctx.createLinearGradient(0, -ry, 0, 0);
  base.addColorStop(0, shade(col, 0.22));
  base.addColorStop(0.55, col);
  base.addColorStop(1, shade(col, -0.45));
  ctx.fillStyle = base;
  ctx.fill();
  const hl = ctx.createRadialGradient(cx - rx * 0.3, -ry * 0.85, 0, cx - rx * 0.2, -ry * 0.6, Math.max(rx, ry) * 1.1);
  hl.addColorStop(0, `rgba(255,250,235,${0.28 * strength})`);
  hl.addColorStop(0.5, `rgba(255,250,235,${0.06 * strength})`);
  hl.addColorStop(1, 'rgba(255,250,235,0)');
  ctx.fillStyle = hl;
  ctx.fill();
  const rim = ctx.createRadialGradient(cx + rx * 0.2, -ry * 0.3, Math.max(rx, ry) * 0.55, cx, -ry * 0.4, Math.max(rx, ry) * 1.15);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, `rgba(0,0,0,${0.32 * strength})`);
  ctx.fillStyle = rim;
  ctx.fill();
}

function pits(ctx, w, h, col, r, n, yTop = 1) {
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * w * 0.95, y = -Math.pow(r(), 0.8) * h * yTop, rr = h * (0.006 + Math.pow(r(), 3) * 0.04);
    ctx.fillStyle = `rgba(12,8,6,${0.18 + r() * 0.3})`;
    ctx.beginPath(); ctx.ellipse(x, y, rr * (1 + r()), rr * (0.6 + r() * 0.5), r() * 3, 0, TAU); ctx.fill();
    if (rr > h * 0.015) {
      ctx.strokeStyle = rgba(shade(col, 0.45), 0.35);
      ctx.lineWidth = Math.max(0.7, rr * 0.25);
      ctx.beginPath(); ctx.ellipse(x, y + rr * 0.25, rr * 1.1, rr * 0.7, 0, 0.2, Math.PI - 0.2); ctx.stroke();
    }
  }
}

function drawRock(ctx, d, t, r) {
  const { w, h, col } = d;
  shadow(ctx, w, h);
  const lumps = 1 + Math.floor(r() * 3);
  const parts = [];
  for (let i = 0; i < lumps; i++) parts.push({ cx: (r() - 0.5) * w * 0.4 * (lumps > 1 ? 1 : 0), rx: w * (lumps > 1 ? 0.3 + r() * 0.15 : 0.5), ry: h * (0.65 + r() * 0.35), c: shade(col, (r() - 0.5) * 0.16) });
  parts.sort((a, b) => b.ry - a.ry);
  for (const p of parts) {
    organicPath(ctx, p.cx, p.rx, p.ry, r, 0.9);
    solidShade(ctx, p.cx, p.rx, p.ry, p.c);
    ctx.save();
    ctx.clip();
    // strata / fissures with a lit lower lip
    for (let i = 0; i < 4; i++) {
      const y = -p.ry * (0.2 + r() * 0.65), x0 = p.cx - p.rx, len = p.rx * 2;
      const tilt = (r() - 0.5) * 0.25, wob = r() * TAU;
      const line = (dy) => { ctx.beginPath(); for (let k = 0; k <= 16; k++) { const x = x0 + (k / 16) * len; const yy = y + dy + tilt * (x - p.cx) + Math.sin(k * 0.9 + wob) * h * 0.012; k ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); } ctx.stroke(); };
      ctx.lineWidth = Math.max(1, h * 0.012);
      ctx.strokeStyle = rgba(shade(p.c, -0.6), 0.45); line(0);
      ctx.lineWidth = Math.max(0.7, h * 0.006);
      ctx.strokeStyle = rgba(shade(p.c, 0.5), 0.3); line(h * 0.012);
    }
    pits(ctx, p.rx * 2, p.ry, p.c, r, 40);
    speckle(ctx, p.rx * 2, p.ry, p.c, r, 220);
    ctx.restore();
  }
}

function speckle(ctx, w, h, col, r, n) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = rgba(r() < 0.5 ? shade(col, -0.45) : shade(col, 0.4), 0.25 + r() * 0.3);
    const s = 0.6 + r() * Math.max(1, h * 0.008);
    ctx.fillRect((r() - 0.5) * w, -r() * h * 1.05, s, s);
  }
}

const CORALLINE = ['#c86aa2', '#a45cc4', '#dd86a8', '#8a52b8', '#e08aa0'];
const POLYPS = ['#4fe0a8', '#ff9a3c', '#53c8ff', '#b6ff5a', '#ff5f8a', '#ffd24a'];

function drawLiveRock(ctx, d, t, r) {
  const { w, h, col } = d;
  shadow(ctx, w, h);
  const lumps = 4 + Math.floor(r() * 3);
  const parts = [];
  for (let i = 0; i < lumps; i++) {
    parts.push({ cx: (r() - 0.5) * w * 0.6, rx: w * (0.18 + r() * 0.17), ry: h * (0.45 + r() * 0.55), c: shade(col, (r() - 0.5) * 0.2) });
  }
  parts.sort((a, b) => b.ry - a.ry);
  for (const p of parts) {
    organicPath(ctx, p.cx, p.rx, p.ry, r, 1.5);
    solidShade(ctx, p.cx, p.rx, p.ry, p.c, 1.1);
    ctx.save();
    ctx.clip();
    // coralline algae: soft irregular crusts, mostly on lit upper faces
    for (let i = 0; i < 7; i++) {
      const c = CORALLINE[Math.floor(r() * CORALLINE.length)];
      const bx = p.cx + (r() - 0.5) * p.rx * 1.6, by = -p.ry * (0.35 + r() * 0.6), br = p.rx * (0.12 + r() * 0.2);
      for (let k = 0; k < 9; k++) {
        ctx.fillStyle = rgba(c, 0.13 + r() * 0.12);
        ctx.beginPath(); ctx.ellipse(bx + (r() - 0.5) * br * 1.6, by + (r() - 0.5) * br, br * (0.3 + r() * 0.5), br * (0.2 + r() * 0.35), r() * 3, 0, TAU); ctx.fill();
      }
    }
    pits(ctx, p.rx * 2, p.ry, p.c, r, 60);
    for (let i = 0; i < 150; i++) {
      ctx.fillStyle = rgba(r() < 0.5 ? shade(p.c, -0.4) : shade(p.c, 0.45), 0.22 + r() * 0.25);
      const s = 0.6 + r() * Math.max(1, h * 0.007);
      ctx.fillRect(p.cx + (r() - 0.5) * p.rx * 2, -r() * p.ry, s, s);
    }
    ctx.restore();
  }
  // polyp colonies (zoanthids) on the upper surfaces
  const colonies = 2 + Math.floor(r() * 3);
  for (let i = 0; i < colonies; i++) {
    const p = parts[Math.floor(r() * parts.length)];
    const c = POLYPS[Math.floor(r() * POLYPS.length)];
    const cx = p.cx + (r() - 0.5) * p.rx * 0.9, cy = -p.ry * (0.7 + r() * 0.2);
    const n = 6 + Math.floor(r() * 12), pr = Math.max(1.2, h * 0.018);
    for (let k = 0; k < n; k++) {
      const x = cx + (r() - 0.5) * pr * 9, y = cy + (r() - 0.5) * pr * 3.5;
      ctx.fillStyle = shade(c, -0.25);
      ctx.beginPath(); ctx.ellipse(x, y, pr * 1.15, pr * 0.75, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.ellipse(x, y - pr * 0.1, pr * 0.9, pr * 0.55, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba(shade(c, -0.55), 0.85);
      ctx.beginPath(); ctx.ellipse(x, y - pr * 0.1, pr * 0.32, pr * 0.2, 0, 0, TAU); ctx.fill();
    }
  }
}

function drawWood(ctx, d, t, r) {
  const { w, h, col } = d;
  shadow(ctx, w * 0.8, h);
  const branch = (x0, y0, ang, len, th, depth) => {
    const segs = 8;
    const pts = [];
    let x = x0, y = y0, a = ang;
    for (let i = 0; i <= segs; i++) {
      pts.push([x, y, th * (1 - (i / segs) * 0.7)]);
      a += (r() - 0.5) * 0.25;
      x += Math.cos(a) * len / segs; y += Math.sin(a) * len / segs;
    }
    ctx.beginPath();
    pts.forEach(([px, py, tt], i) => { const nx = -Math.sin(ang) * tt / 2, ny = Math.cos(ang) * tt / 2; i ? ctx.lineTo(px + nx, py + ny) : ctx.moveTo(px + nx, py + ny); });
    for (let i = pts.length - 1; i >= 0; i--) { const [px, py, tt] = pts[i]; ctx.lineTo(px + Math.sin(ang) * tt / 2, py - Math.cos(ang) * tt / 2); }
    ctx.closePath();
    const g = ctx.createLinearGradient(x0 - Math.sin(ang) * th, y0 + Math.cos(ang) * th, x0 + Math.sin(ang) * th, y0 - Math.cos(ang) * th);
    g.addColorStop(0, shade(col, -0.45)); g.addColorStop(0.55, col); g.addColorStop(1, shade(col, 0.25));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = rgba(shade(col, -0.6), 0.35);
    ctx.lineWidth = Math.max(1, th * 0.04);
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      const off = (r() - 0.5) * th * 0.6;
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px - Math.sin(ang) * off, py + Math.cos(ang) * off) : ctx.moveTo(px - Math.sin(ang) * off, py + Math.cos(ang) * off)));
      ctx.stroke();
    }
    if (depth > 0) {
      const n = 1 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        const p = pts[3 + Math.floor(r() * 4)];
        branch(p[0], p[1], ang + (r() < 0.5 ? -1 : 1) * (0.4 + r() * 0.6), len * (0.45 + r() * 0.25), p[2] * 0.65, depth - 1);
      }
    }
  };
  branch(-w * 0.45, -h * 0.05, -0.5 - r() * 0.35, h * 1.1, h * 0.17, 2);
  if (r() < 0.7) branch(w * 0.32, -h * 0.03, -2.35 + r() * 0.4, h * 0.75, h * 0.12, 2);
  branch(-w * 0.5, -h * 0.02, -0.12, w * 0.55, h * 0.13, 1);
}

function drawStones(ctx, d, t, r) {
  const { w, h, col } = d;
  shadow(ctx, w, h);
  const n = 4 + Math.floor(r() * 5);
  const st = [];
  for (let i = 0; i < n; i++) st.push({ x: (r() - 0.5) * w * 0.85, rx: w * (0.07 + r() * 0.1), ry: h * (0.45 + r() * 0.55), c: shade(col, (r() - 0.5) * 0.4) });
  st.sort((a, b) => b.ry - a.ry);
  for (const s of st) {
    const g = ctx.createRadialGradient(s.x - s.rx * 0.35, -s.ry * 0.75, s.rx * 0.1, s.x, -s.ry * 0.4, s.rx * 1.2);
    g.addColorStop(0, shade(s.c, 0.35)); g.addColorStop(1, shade(s.c, -0.4));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(s.x, -s.ry * 0.5, s.rx, s.ry * 0.6, 0, 0, TAU); ctx.fill();
  }
}

function drawCarpet(ctx, d, t, r) {
  const { w, h, col } = d;
  const n = Math.floor(w / Math.max(1.2, h * 0.08));
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = (r() - 0.5) * w * (0.4 + 0.6 * Math.sqrt(r()));
    const len = h * (0.4 + r() * 0.8) * (1 - Math.abs(x) / w * 1.2);
    if (len <= 0) continue;
    ctx.strokeStyle = mix(shade(col, (r() - 0.5) * 0.4), '#000000', 0.05);
    ctx.lineWidth = Math.max(1, h * 0.05);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.quadraticCurveTo(x + (r() - 0.5) * h * 0.4, -len * 0.6, x + (r() - 0.5) * h * 0.6, -len);
    ctx.stroke();
  }
}

function drawBranchCoral(ctx, d, t, r) {
  const { w, h, col } = d;
  const tip = shade(col, 0.5);
  const segs = [];
  const grow = (x, y, a, len, th, depth) => {
    const bend = (r() - 0.5) * 0.35;
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    segs.push({ x, y, x2, y2, cx: x + Math.cos(a + bend) * len * 0.5, cy: y + Math.sin(a + bend) * len * 0.5, th, depth });
    if (depth === 0) return;
    const n = r() < 0.35 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      // staghorn branches keep reaching up toward the light
      let na = a + (i - (n - 1) / 2) * (0.42 + r() * 0.3) + (r() - 0.5) * 0.2;
      na = na * 0.75 + (-Math.PI / 2) * 0.25;
      grow(x2, y2, na, len * (0.7 + r() * 0.2), th * 0.78, depth - 1);
    }
  };
  const trunks = 3 + Math.floor(r() * 3);
  for (let i = 0; i < trunks; i++) grow((r() - 0.5) * w * 0.4, 0, -Math.PI / 2 + (r() - 0.5) * 1.1, h * 0.27, h * 0.085, 3);
  ctx.lineCap = 'round';
  // three passes: shadow side, body, lit side — reads as round branches
  const pass = (dx, dy, k, color) => {
    for (const s of segs) {
      ctx.strokeStyle = typeof color === 'function' ? color(s) : color;
      ctx.lineWidth = s.th * k;
      ctx.beginPath(); ctx.moveTo(s.x + dx * s.th, s.y + dy * s.th); ctx.quadraticCurveTo(s.cx + dx * s.th, s.cy + dy * s.th, s.x2 + dx * s.th, s.y2 + dy * s.th); ctx.stroke();
    }
  };
  pass(0.12, 0.08, 1.05, shade(col, -0.4));
  pass(0, 0, 0.9, (s) => (s.depth === 0 ? mix(col, tip, 0.5) : col));
  pass(-0.18, -0.12, 0.35, (s) => rgba(s.depth === 0 ? tip : shade(col, 0.35), 0.8));
  // bright growing tips and corallites
  for (const s of segs) {
    if (s.depth === 0) { ctx.fillStyle = tip; ctx.beginPath(); ctx.arc(s.x2, s.y2, s.th * 0.45, 0, TAU); ctx.fill(); }
    ctx.fillStyle = rgba(shade(col, -0.35), 0.55);
    for (let k = 0; k < 3; k++) { const u = r(); ctx.beginPath(); ctx.arc(s.x + (s.x2 - s.x) * u + (r() - 0.5) * s.th * 0.5, s.y + (s.y2 - s.y) * u, Math.max(0.6, s.th * 0.1), 0, TAU); ctx.fill(); }
  }
}

function drawBrain(ctx, d, t, r) {
  const { w, h, col } = d;
  shadow(ctx, w, h);
  organicPath(ctx, 0, w / 2, h, r, 0.35);
  solidShade(ctx, 0, w / 2, h, col, 1.1);
  ctx.save();
  ctx.clip();
  // meandering valleys follow a smooth flow field, like a real brain coral
  const fx = 2.2 + r() * 1.5, fy = 2 + r() * 1.5, ph = r() * TAU;
  const field = (x, y) => Math.sin(x / w * fx * TAU + Math.cos(y / h * fy * Math.PI + ph) * 1.4) * 1.3 + Math.cos(y / h * fy * TAU * 0.7 + x / w * 3 + ph);
  const step = Math.max(1, h * 0.03);
  const valley = shade(col, -0.5), ridge = shade(col, 0.4);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const N = Math.round(46 * Math.max(1, w / h / 1.6));
  const strokes = [];
  for (let i = 0; i < N; i++) {
    let x = (r() - 0.5) * w, y = -r() * h * 1.02;
    const pts = [[x, y]];
    for (let s = 0; s < 24; s++) { const a = field(x, y); x += Math.cos(a) * step; y += Math.sin(a) * step * 0.6; pts.push([x, y]); }
    strokes.push(pts);
  }
  const draw = (col2, lw, dy) => {
    ctx.strokeStyle = col2; ctx.lineWidth = lw;
    for (const pts of strokes) { ctx.beginPath(); pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y + dy) : ctx.moveTo(x, y + dy))); ctx.stroke(); }
  };
  draw(rgba(valley, 0.55), Math.max(1.2, h * 0.04), 0);
  draw(rgba(ridge, 0.28), Math.max(0.8, h * 0.014), -h * 0.022);
  ctx.restore();
}

function drawTable(ctx, d, t, r) {
  const { w, h, col } = d;
  shadow(ctx, w * 0.6, h);
  ctx.fillStyle = stoneFill(ctx, shade(col, -0.2), -w * 0.06, -h * 0.6, w * 0.06, 0);
  ctx.beginPath();
  ctx.moveTo(-w * 0.07, 0); ctx.quadraticCurveTo(-w * 0.03, -h * 0.4, -w * 0.05, -h * 0.72);
  ctx.lineTo(w * 0.05, -h * 0.72); ctx.quadraticCurveTo(w * 0.03, -h * 0.4, w * 0.07, 0);
  ctx.fill();
  // plate (top surface seen at an angle)
  const py = -h * 0.75;
  ctx.beginPath();
  ctx.ellipse(0, py, w / 2, h * 0.2, 0, 0, TAU);
  const g = ctx.createLinearGradient(0, py - h * 0.2, 0, py + h * 0.2);
  g.addColorStop(0, shade(col, 0.3)); g.addColorStop(1, shade(col, -0.2));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = rgba(shade(col, -0.45), 0.6);
  ctx.lineWidth = Math.max(1, h * 0.04);
  ctx.beginPath(); ctx.ellipse(0, py + h * 0.02, w / 2, h * 0.2, 0, 0.05, Math.PI - 0.05); ctx.stroke();
  ctx.save();
  ctx.beginPath(); ctx.ellipse(0, py, w / 2, h * 0.2, 0, 0, TAU); ctx.clip();
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = rgba(shade(col, r() < 0.5 ? 0.4 : -0.3), 0.35);
    ctx.beginPath(); ctx.arc((r() - 0.5) * w, py + (r() - 0.5) * h * 0.4, Math.max(1, h * 0.025), 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function drawToadstool(ctx, d, t, r) {
  const { w, h, col } = d;
  shadow(ctx, w * 0.6, h);
  ctx.fillStyle = stoneFill(ctx, shade(col, -0.1), -w * 0.15, -h, w * 0.15, 0);
  ctx.beginPath();
  ctx.moveTo(-w * 0.16, 0); ctx.quadraticCurveTo(-w * 0.1, -h * 0.4, -w * 0.18, -h * 0.65);
  ctx.lineTo(w * 0.18, -h * 0.65); ctx.quadraticCurveTo(w * 0.1, -h * 0.4, w * 0.16, 0);
  ctx.fill();
  const cy = -h * 0.72;
  ctx.beginPath();
  ctx.ellipse(0, cy, w / 2, h * 0.3, 0, 0, TAU);
  ctx.fillStyle = shade(col, 0.1);
  ctx.fill();
  // fuzzy polyps
  ctx.strokeStyle = rgba(shade(col, 0.45), 0.8);
  ctx.lineWidth = Math.max(1, h * 0.012);
  for (let i = 0; i < 160; i++) {
    const a = r() * TAU, rr = Math.sqrt(r());
    const x = Math.cos(a) * rr * w * 0.48, y = cy + Math.sin(a) * rr * h * 0.28;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * h * 0.04, y - h * (0.02 + r() * 0.05)); ctx.stroke();
  }
}

function drawFan(ctx, d, t, r) {
  const { w, h, col } = d;
  ctx.lineCap = 'round';
  const grow = (x, y, a, len, th, depth) => {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    ctx.strokeStyle = depth > 3 ? shade(col, -0.2) : col;
    ctx.lineWidth = th;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
    if (depth === 0) return;
    grow(x2, y2, a - 0.32 - r() * 0.2, len * 0.8, th * 0.75, depth - 1);
    grow(x2, y2, a + 0.32 + r() * 0.2, len * 0.8, th * 0.75, depth - 1);
  };
  grow(0, 0, -Math.PI / 2, h * 0.2, Math.max(1.5, h * 0.03), 6);
  // fine mesh between branches
  ctx.strokeStyle = rgba(col, 0.4);
  ctx.lineWidth = Math.max(0.6, h * 0.004);
  ctx.beginPath();
  for (let i = 0; i < 80; i++) {
    const a = -Math.PI / 2 + (r() - 0.5) * 1.9, rr = h * (0.3 + r() * 0.65);
    const x = Math.cos(a) * rr * 0.6, y = -h * 0.12 + Math.sin(a) * rr * 0.9;
    ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * h * 0.1, y + (r() - 0.5) * h * 0.06);
  }
  ctx.stroke();
  void w;
}

function drawSponge(ctx, d, t, r) {
  const { w, h, col } = d;
  shadow(ctx, w, h);
  const n = 3 + Math.floor(r() * 3);
  const tubes = [];
  for (let i = 0; i < n; i++) tubes.push({ x: (r() - 0.5) * w * 0.7, hh: h * (0.5 + r() * 0.5), rw: w * (0.09 + r() * 0.06), lean: (r() - 0.5) * 0.25 });
  tubes.sort((a, b) => b.hh - a.hh);
  for (const tb of tubes) {
    const top = -tb.hh, xt = tb.x + tb.lean * tb.hh;
    const g = ctx.createLinearGradient(tb.x - tb.rw, 0, tb.x + tb.rw, 0);
    g.addColorStop(0, shade(col, -0.35)); g.addColorStop(0.45, shade(col, 0.15)); g.addColorStop(1, shade(col, -0.3));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(tb.x - tb.rw * 0.8, 0);
    ctx.quadraticCurveTo(tb.x - tb.rw * 1.1, top * 0.5, xt - tb.rw, top);
    ctx.lineTo(xt + tb.rw, top);
    ctx.quadraticCurveTo(tb.x + tb.rw * 1.1, top * 0.5, tb.x + tb.rw * 0.8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = shade(col, -0.6);
    ctx.beginPath(); ctx.ellipse(xt, top, tb.rw * 0.85, tb.rw * 0.32, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = shade(col, 0.25);
    ctx.lineWidth = Math.max(1, tb.rw * 0.18);
    ctx.beginPath(); ctx.ellipse(xt, top, tb.rw * 0.95, tb.rw * 0.38, 0, 0, TAU); ctx.stroke();
  }
}

function drawStar(ctx, d, t, r) {
  const { w, col } = d;
  const R = w / 2;
  ctx.save();
  ctx.translate(0, -R * 0.12);
  ctx.scale(1, 0.38);
  ctx.rotate(r() * TAU);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU, rr = i % 2 ? R * 0.3 : R;
    i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = R * 0.18;
  ctx.strokeStyle = col;
  ctx.stroke();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.fillStyle = rgba(shade(col, 0.45), 0.7);
  for (let i = 0; i < 40; i++) { const a = r() * TAU, rr = r() * R * 0.8; ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, R * 0.035, 0, TAU); ctx.fill(); }
  ctx.restore();
}

function drawAirstone(ctx, d, t, r) {
  const { w, h, col } = d;
  shadow(ctx, w, h);
  ctx.fillStyle = stoneFill(ctx, col, 0, -h, 0, 0);
  ctx.beginPath(); ctx.ellipse(0, -h * 0.45, w / 2, h * 0.55, 0, 0, TAU); ctx.fill();
  speckle(ctx, w * 0.8, h * 0.9, col, r, 30);
}

// ── living, swaying types ─────────────────────────────────────────────────

function sway(t, ph, u, amp) {
  return (Math.sin(t * 0.7 + ph + u * 1.6) * 0.7 + Math.sin(t * 0.31 + ph * 1.7) * 0.3) * amp * u * u;
}

function blade(ctx, x0, len, wid, bend, t, ph, amp, col, light) {
  const N = 9, L = [], R = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const x = x0 + bend * u * u * len + sway(t, ph, u, amp);
    const y = -u * len;
    const ww = wid * (1 - u * 0.55) * (u > 0.92 ? (1 - u) / 0.08 : 1);
    L.push([x - ww / 2, y]); R.push([x + ww / 2, y]);
  }
  ctx.beginPath();
  L.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  if (light) {
    ctx.strokeStyle = light;
    ctx.lineWidth = Math.max(0.6, wid * 0.12);
    ctx.beginPath();
    L.forEach(([x, y], i) => { const cx = (x + R[i][0]) / 2; i ? ctx.lineTo(cx, y) : ctx.moveTo(cx, y); });
    ctx.stroke();
  }
}

function drawGrass(ctx, d, t, r) {
  const { w, h, col } = d;
  const n = d.item.type === 'seagrass' ? 16 : 20;
  const amp = h * 0.1;
  for (let i = 0; i < n; i++) {
    const c = mix(shade(col, (r() - 0.5) * 0.35), '#000000', r() * 0.15);
    const x0 = (r() - 0.5) * w;
    blade(ctx, x0, h * (0.5 + r() * 0.5), Math.max(2, h * (d.item.type === 'seagrass' ? 0.03 : 0.022)), (r() - 0.5) * 0.4, t, r() * TAU, amp, rgba(c, 0.95), rgba(shade(c, 0.3), 0.35));
  }
}

function leaf(ctx, x0, y0, ang, len, wid, col, vein) {
  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(wid, -len * 0.45, 0, -len);
  ctx.quadraticCurveTo(-wid, -len * 0.45, 0, 0);
  ctx.fillStyle = col;
  ctx.fill();
  if (vein) {
    ctx.strokeStyle = vein;
    ctx.lineWidth = Math.max(0.6, wid * 0.08);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -len * 0.95); ctx.stroke();
  }
  ctx.restore();
}

function drawSword(ctx, d, t, r) {
  const { h, col } = d;
  const n = 9 + Math.floor(r() * 5);
  for (let i = 0; i < n; i++) {
    const a = ((i / (n - 1)) - 0.5) * 2.2 + (r() - 0.5) * 0.2;
    const len = h * (0.55 + r() * 0.45) * (1 - Math.abs(a) * 0.18);
    const s = Math.sin(t * 0.6 + i) * 0.04;
    const stem = len * 0.35;
    const sx = Math.sin(a + s) * stem, sy = -Math.cos(a + s) * stem;
    const c = shade(col, (r() - 0.5) * 0.3);
    ctx.strokeStyle = shade(c, -0.15);
    ctx.lineWidth = Math.max(1, h * 0.012);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(sx * 0.3, sy * 0.6, sx, sy); ctx.stroke();
    leaf(ctx, sx, sy, a + s * 1.5, len * 0.7, len * 0.17, c, rgba(shade(c, 0.35), 0.6));
  }
}

function drawFern(ctx, d, t, r) {
  const { h, col } = d;
  const n = 8 + Math.floor(r() * 5);
  for (let i = 0; i < n; i++) {
    const a = ((i / (n - 1)) - 0.5) * 1.6 + (r() - 0.5) * 0.3 + Math.sin(t * 0.5 + i * 0.7) * 0.05;
    const len = h * (0.55 + r() * 0.45);
    const c = shade(col, (r() - 0.5) * 0.25);
    leaf(ctx, (r() - 0.5) * h * 0.2, 0, a, len, len * 0.11, c, rgba(shade(c, 0.25), 0.5));
  }
}

function drawStems(ctx, d, t, r) {
  const { w, h, col } = d;
  const n = 5 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const x0 = (r() - 0.5) * w;
    const len = h * (0.6 + r() * 0.4);
    const ph = r() * TAU;
    const N = 14;
    let px = x0, py = 0;
    for (let s = 1; s <= N; s++) {
      const u = s / N;
      const x = x0 + sway(t, ph, u, h * 0.05), y = -u * len;
      const c = mix('#4f8f3a', col, Math.pow(u, 1.4));
      ctx.strokeStyle = shade(c, -0.2);
      ctx.lineWidth = Math.max(1, h * 0.008);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
      const lw = h * 0.085 * (1 - u * 0.35);
      const sw = Math.sin(t * 0.6 + s + ph) * 0.06;
      leaf(ctx, x, y, -1.05 + sw, lw, lw * 0.3, rgba(c, 0.95));
      leaf(ctx, x, y, 1.05 + sw, lw, lw * 0.3, rgba(shade(c, -0.12), 0.95));
      if (s % 2) leaf(ctx, x, y, -0.35 + sw, lw * 0.8, lw * 0.26, rgba(shade(c, 0.1), 0.9));
      px = x; py = y;
    }
  }
}

function drawKelp(ctx, d, t, r) {
  const { h, col } = d;
  const stipes = 2 + Math.floor(r() * 2);
  ctx.lineCap = 'round';
  for (let k = 0; k < stipes; k++) {
    const x0 = (r() - 0.5) * d.w * 0.5;
    const ph = r() * TAU;
    const len = h * (0.82 + r() * 0.18);
    const N = 22;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      pts.push([x0 + sway(t * 0.8, ph, u, h * 0.06) + u * u * h * 0.04 * (k - 1), -u * len]);
    }
    ctx.strokeStyle = shade(col, -0.25);
    ctx.lineWidth = Math.max(1.5, h * 0.004);
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    for (let i = 2; i <= N; i++) {
      const [x, y] = pts[i];
      const side = i % 2 ? 1 : -1;
      const u = i / N;
      const bl = h * (0.07 + r() * 0.05) * (1 - u * 0.3);
      const a = side * (0.9 + Math.sin(t * 0.9 + i + ph) * 0.25) - 0.2;
      // float bulb
      ctx.fillStyle = shade(col, 0.15);
      ctx.beginPath(); ctx.ellipse(x + side * h * 0.006, y, h * 0.006, h * 0.004, 0, 0, TAU); ctx.fill();
      leaf(ctx, x + side * h * 0.01, y, a, bl, bl * 0.2, rgba(mix(col, '#c9b04a', r() * 0.4), 0.82), rgba(shade(col, -0.2), 0.4));
    }
  }
}

function drawAnemone(ctx, d, t, r) {
  const { w, h, col } = d;
  shadow(ctx, w, h);
  // short column, mostly hidden by tentacles
  const g = ctx.createLinearGradient(-w * 0.3, 0, w * 0.3, 0);
  g.addColorStop(0, shade(col, -0.45)); g.addColorStop(0.5, shade(col, -0.1)); g.addColorStop(1, shade(col, -0.4));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-w * 0.22, 0); ctx.quadraticCurveTo(-w * 0.18, -h * 0.2, -w * 0.3, -h * 0.32);
  ctx.lineTo(w * 0.3, -h * 0.32); ctx.quadraticCurveTo(w * 0.18, -h * 0.2, w * 0.22, 0);
  ctx.fill();
  const tipCol = d.raw === '#d9a46e' ? '#f07aa3' : d.raw === '#86d86a' ? '#d9ff9a' : shade(col, 0.45);
  const n = 70;
  const tents = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI, depth = Math.sin(a); // 0 = sides, 1 = front/back
    tents.push({ a, front: r() < 0.5, bx: Math.cos(a) * w * 0.42 * (0.35 + r() * 0.65), len: h * (0.5 + r() * 0.45), ph: r() * TAU, shadeK: (r() - 0.5) * 0.3, depth });
  }
  tents.sort((p, q) => (p.front === q.front ? 0 : p.front ? 1 : -1));
  ctx.lineCap = 'round';
  for (const tn of tents) {
    const by = -h * 0.32 + (tn.front ? 1 : -1) * Math.sin(tn.a) * h * 0.06;
    const s = (Math.sin(t * 0.8 + tn.ph) * 0.7 + Math.sin(t * 0.37 + tn.ph * 2) * 0.3) * h * 0.1;
    const ex = tn.bx * 1.25 + (tn.bx / w) * tn.len * 0.9 + s, ey = by - tn.len * (0.85 + 0.15 * Math.cos(tn.a * 2));
    const c = shade(col, tn.shadeK - (tn.front ? 0 : 0.18));
    const cx = tn.bx + s * 0.3, cy = by - tn.len * 0.55;
    ctx.strokeStyle = rgba(shade(c, -0.25), 0.9);
    ctx.lineWidth = Math.max(1.6, h * 0.07);
    ctx.beginPath(); ctx.moveTo(tn.bx, by); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke();
    ctx.strokeStyle = rgba(shade(c, 0.2), 0.6);
    ctx.lineWidth = Math.max(0.8, h * 0.028);
    ctx.beginPath(); ctx.moveTo(tn.bx - h * 0.012, by); ctx.quadraticCurveTo(cx - h * 0.012, cy, ex - h * 0.01, ey); ctx.stroke();
    // swollen bubble tip with a highlight
    const tr = h * 0.05;
    ctx.fillStyle = mix(c, tipCol, 0.75);
    ctx.beginPath(); ctx.ellipse(ex, ey, tr, tr * 1.25, Math.atan2(ey - cy, ex - cx) + Math.PI / 2, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(ex - tr * 0.35, ey - tr * 0.4, tr * 0.32, 0, TAU); ctx.fill();
  }
}

void lerp; void clamp;
