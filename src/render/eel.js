// Eels, loaches and other long-bodied swimmers: a travelling wave along a flexible spine.
// Units: body length = 1, head at u = +0.5, tail at u = -0.5.

import { rng, hashStr, rgba, shade, mix, TAU, lerp, clamp } from '../util.js';

const N = 34;

function spec(sp) {
  const e = sp.eel || {};
  return { thick: e.thick ?? 0.06, fin: e.fin ?? 0.5, wave: e.wave ?? 1, snout: e.snout ?? 0 };
}

export function eelColors(sp, fog) {
  const c = sp.colors || {};
  const f = (x) => (x && fog && fog.amount > 0 ? mix(x, fog.color, fog.amount) : x);
  const back = c.back || '#4b5a3a';
  return { back: f(back), belly: f(c.belly || shade(back, 0.35)), fin: f(c.fin || back), eye: f(c.eye || '#d9c25a') };
}

const marksCache = new WeakMap();
function marks(sp) {
  let m = marksCache.get(sp);
  if (m) return m;
  m = { spots: [], bands: [] };
  for (const L of sp.pattern || []) {
    if (L.type === 'spots') {
      const r = rng(L.seed ?? hashStr(sp.id) + 3);
      for (let i = 0; i < (L.count ?? 40); i++) m.spots.push({ u: lerp(-0.47, 0.46, r()), v: r() * 2 - 1, r: (L.r ?? 0.008) * (0.6 + r() * 0.8), color: L.color });
    } else if (L.type === 'bands' || L.type === 'bars') {
      const n = L.count ?? 20;
      for (let i = 0; i < n; i++) m.bands.push({ u: lerp(-0.46, 0.42, (i + 0.5) / n), w: L.w ?? 0.012, color: L.color });
    }
  }
  marksCache.set(sp, m);
  return m;
}

/**
 * ctx at eel origin in body-length units, facing +x.
 * @param show fraction of the body visible from the head back (garden eels in their burrows)
 * @param gape mouth opening 0..1
 */
export function drawEel(ctx, sp, cols, phase, detail, fog, show = 1, gape = 0) {
  const S = spec(sp);
  const uMin = 0.5 - clamp(show, 0.05, 1);
  const spine = [];
  for (let i = 0; i <= N; i++) {
    const u = lerp(0.5, uMin, i / N); // head → tail
    const back = 0.5 - u; // 0 at head
    const amp = 0.035 * S.wave * (0.25 + back * 1.4);
    const y = Math.sin(phase - back * 9) * amp;
    let th = S.thick;
    if (u > 0.44) th *= Math.sqrt(Math.max(0, 1 - ((u - 0.44) / 0.065) ** 2)) * 0.9 + 0.1;
    if (u < -0.1) th *= Math.pow(clamp((u + 0.5) / 0.4, 0.05, 1), 0.85);
    spine.push({ u, y, th });
  }
  // fins (continuous dorsal + anal), behind the body
  if (S.fin > 0) {
    ctx.fillStyle = rgba(cols.fin, 0.8);
    for (const sgn of [-1, 1]) {
      ctx.beginPath();
      const start = sgn < 0 ? 0.3 : 0.05;
      let first = true;
      for (const p of spine) {
        if (p.u > start) continue;
        const fh = p.th * S.fin * (p.u < -0.42 ? 1.3 : 1);
        const y = p.y + sgn * (p.th / 2 + fh);
        first ? ctx.moveTo(p.u, y) : ctx.lineTo(p.u, y);
        first = false;
      }
      for (let i = spine.length - 1; i >= 0; i--) { const p = spine[i]; if (p.u > start) continue; ctx.lineTo(p.u, p.y + sgn * p.th * 0.3); }
      ctx.closePath();
      ctx.fill();
    }
  }
  // body
  ctx.beginPath();
  spine.forEach((p, i) => (i ? ctx.lineTo(p.u, p.y - p.th / 2) : ctx.moveTo(p.u, p.y - p.th / 2)));
  for (let i = spine.length - 1; i >= 0; i--) ctx.lineTo(spine[i].u, spine[i].y + spine[i].th / 2);
  ctx.closePath();
  const gr = ctx.createLinearGradient(0, -S.thick * 0.6, 0, S.thick * 0.6);
  gr.addColorStop(0, shade(cols.back, -0.12));
  gr.addColorStop(0.45, cols.back);
  gr.addColorStop(1, cols.belly);
  ctx.fillStyle = gr;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (detail > 0) {
    const m = marks(sp);
    const yOf = (u) => {
      const i = clamp(Math.round(((0.5 - u) / (0.5 - uMin)) * N), 0, N);
      return spine[i];
    };
    for (const b of m.bands) {
      if (b.u < uMin) continue;
      const p = yOf(b.u);
      ctx.fillStyle = fog ? mix(b.color, fog.color, fog.amount) : b.color;
      ctx.fillRect(b.u - b.w / 2, p.y - p.th, b.w, p.th * 2);
    }
    for (const s of m.spots) {
      if (s.u < uMin) continue;
      const p = yOf(s.u);
      ctx.fillStyle = fog ? mix(s.color, fog.color, fog.amount) : s.color;
      ctx.beginPath(); ctx.arc(s.u, p.y + s.v * p.th * 0.45, s.r, 0, TAU); ctx.fill();
    }
  }
  const sh = ctx.createLinearGradient(0, -S.thick * 0.6, 0, S.thick * 0.6);
  sh.addColorStop(0, 'rgba(0,0,0,0.25)');
  sh.addColorStop(0.3, 'rgba(255,255,255,0.12)');
  sh.addColorStop(0.55, 'rgba(255,255,255,0)');
  sh.addColorStop(1, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = sh;
  ctx.fillRect(-0.6, -0.4, 1.2, 0.8);
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = S.thick * 0.06;
  ctx.stroke();

  // head: mouth and eye
  const h = spine[0], th = S.thick;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = th * 0.07;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0.5, h.y + th * 0.08);
  ctx.lineTo(0.5 - th * 0.9, h.y + th * (0.12 + gape * 0.25));
  ctx.stroke();
  if (gape > 0.15) {
    ctx.fillStyle = 'rgba(60,20,20,0.6)';
    ctx.beginPath();
    ctx.moveTo(0.5, h.y + th * 0.02);
    ctx.lineTo(0.5 - th * 0.85, h.y + th * 0.12);
    ctx.lineTo(0.5, h.y + th * (0.1 + gape * 0.3));
    ctx.closePath();
    ctx.fill();
  }
  const ex = 0.5 - th * 0.55, ey = h.y - th * 0.18, er = th * 0.13;
  ctx.fillStyle = cols.eye;
  ctx.beginPath(); ctx.arc(ex, ey, er, 0, TAU); ctx.fill();
  ctx.fillStyle = '#05070a';
  ctx.beginPath(); ctx.arc(ex + er * 0.1, ey, er * 0.55, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath(); ctx.arc(ex + er * 0.35, ey - er * 0.3, er * 0.2, 0, TAU); ctx.fill();
  // nostril tubes (ribbon eels, morays)
  if (sp.eel?.nostrils) {
    ctx.strokeStyle = cols.fin;
    ctx.lineWidth = th * 0.08;
    ctx.beginPath(); ctx.moveTo(0.5 - th * 0.1, h.y - th * 0.15); ctx.lineTo(0.5 + th * 0.25, h.y - th * 0.45); ctx.stroke();
  }
}

export function eelExtent(sp) {
  const t = spec(sp).thick * (1 + spec(sp).fin) + 0.05;
  return { x0: -0.52, x1: 0.52, y0: -t, y1: t };
}
