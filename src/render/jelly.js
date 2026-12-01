// Jellyfish and comb jellies: a pulsing translucent bell, frilly oral arms and trailing tentacles.
// Units: bell width = 1. The bell's rim sits at y = 0, its top at y = -bellH, tentacles hang toward +y.

import { rgba, mix, shade, rng, hashStr, TAU, lerp, clamp } from '../util.js';

function spec(sp) {
  const j = sp.jelly || {};
  return {
    bell: j.bell || 'dome',
    bellH: j.bellH ?? ({ dome: 0.62, flat: 0.34, tall: 0.95, saucer: 0.26, comb: 1.5 }[j.bell || 'dome']),
    tentacles: j.tentacles === false ? null : { n: 20, len: 2.2, w: 1, ...(j.tentacles || {}) },
    arms: j.arms === false ? null : { n: 4, len: 1.2, frill: 0.5, ...(j.arms || {}) },
    gonads: j.gonads || 'none',
    stripes: j.stripes || null,
    spots: j.spots || null,
  };
}

export function jellyColors(sp, fog) {
  const c = sp.colors || {};
  const f = (x) => (x && fog && fog.amount > 0 ? mix(x, fog.color, fog.amount * 0.6) : x);
  const bell = c.bell || '#cfe7ff';
  const J = sp.jelly || {};
  return {
    bell: f(bell), rim: f(c.rim || shade(bell, -0.1)), inner: f(c.inner || shade(bell, 0.2)),
    glow: c.glow || null, tent: f(J.tentacles?.color || c.rim || bell), arms: f(J.arms?.color || c.inner || bell),
    stripes: f(J.stripes?.color || '#5b2a6e'), spots: f(J.spots?.color || '#ffffff'), gonad: f(c.gonad || '#c58bd6'),
  };
}

/** Pulse shape: quick contraction, slow relaxation. Returns contraction 0..1 for a phase in [0,1). */
export function pulseCurve(p) {
  return p < 0.28 ? Math.sin((p / 0.28) * Math.PI / 2) : Math.pow(Math.cos(((p - 0.28) / 0.72) * Math.PI / 2), 1.6);
}

function bellPath(ctx, w, h, c, bell) {
  const ww = w * (1 - 0.14 * c), hh = h * (1 + 0.1 * c);
  ctx.beginPath();
  if (bell === 'comb') {
    ctx.ellipse(0, -hh / 2, ww * 0.5, hh / 2, 0, 0, TAU);
    return { ww, hh };
  }
  const flare = bell === 'saucer' || bell === 'flat' ? 0.06 : 0.02;
  ctx.moveTo(-ww / 2 - flare, 0);
  ctx.bezierCurveTo(-ww / 2, -hh * 0.75, -ww * 0.28, -hh, 0, -hh);
  ctx.bezierCurveTo(ww * 0.28, -hh, ww / 2, -hh * 0.75, ww / 2 + flare, 0);
  // scalloped margin
  const N = 14;
  for (let i = 1; i <= N; i++) {
    const x = ww / 2 + flare - (i / N) * (ww + 2 * flare);
    const xm = x + (ww + 2 * flare) / N / 2;
    ctx.quadraticCurveTo(xm, hh * 0.05 + c * hh * 0.04, x, 0);
  }
  ctx.closePath();
  return { ww, hh };
}

/**
 * @param t time in seconds, @param pulse 0..1 phase, @param drag {x,y} recent motion (bell widths per second, local frame)
 */
export function drawJelly(ctx, sp, cols, t, pulse, drag, detail, seed) {
  const S = spec(sp);
  const c = pulseCurve(pulse);
  const h = S.bellH;
  const r = rng(seed ?? hashStr(sp.id));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // tentacles (behind arms) — a ring around the rim, seen slightly from the side
  if (S.tentacles && S.tentacles.n > 0) {
    const T = S.tentacles;
    const ww = 1 - 0.14 * c;
    const segs = detail > 1 ? 16 : 10;
    for (let i = 0; i < T.n; i++) {
      const th = (i / T.n) * TAU + 0.3;
      const x0 = Math.cos(th) * ww * 0.48;
      const depth = Math.sin(th); // -1 back … 1 front
      const len = T.len * (0.75 + r() * 0.5);
      const a = (0.22 + 0.2 * (depth + 1) / 2) * (T.alpha ?? 1);
      ctx.strokeStyle = rgba(cols.tent, a);
      ctx.lineWidth = 0.006 * T.w * (0.7 + 0.3 * (depth + 1) / 2);
      ctx.beginPath();
      ctx.moveTo(x0, 0.01);
      let px = x0, py = 0.01;
      const ph = r() * TAU;
      for (let s = 1; s <= segs; s++) {
        const u = s / segs;
        const sway = Math.sin(t * 0.9 + ph + u * 5.2) * 0.07 * u + Math.sin(t * 0.37 + ph * 2 + u * 2) * 0.05 * u;
        const nx = x0 * (1 - u * 0.25) + sway - drag.x * u * u * len * 0.5;
        const ny = u * len * (1 - 0.18 * c * (1 - u)) - drag.y * u * u * len * 0.3;
        ctx.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2);
        px = nx; py = ny;
      }
      ctx.lineTo(px, py);
      ctx.stroke();
    }
  }

  // oral arms — frilly ribbons from the centre
  if (S.arms && S.arms.n > 0) {
    const A = S.arms;
    for (let i = 0; i < A.n; i++) {
      const off = (i / Math.max(1, A.n - 1) - 0.5) * 0.22;
      const len = A.len * (0.85 + r() * 0.3);
      const ph = r() * TAU;
      const N = detail > 1 ? 18 : 10;
      const left = [], right = [];
      for (let s = 0; s <= N; s++) {
        const u = s / N;
        const x = off + Math.sin(t * 0.6 + ph + u * 3.4) * 0.06 * u - drag.x * u * u * len * 0.4;
        const y = -h * 0.15 + u * len - drag.y * u * u * len * 0.2;
        const w = lerp(0.07, 0.015, u) * (1 + A.frill * 0.8 * Math.abs(Math.sin(u * 14 + t * 1.3 + ph)));
        left.push([x - w, y]);
        right.push([x + w, y]);
      }
      ctx.beginPath();
      left.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      for (let k = right.length - 1; k >= 0; k--) ctx.lineTo(right[k][0], right[k][1]);
      ctx.closePath();
      ctx.fillStyle = rgba(cols.arms, 0.3);
      ctx.fill();
      ctx.strokeStyle = rgba(shade(cols.arms, 0.25), 0.22);
      ctx.lineWidth = 0.006;
      ctx.stroke();
    }
  }

  // bell
  const { ww, hh } = bellPath(ctx, 1, h, c, S.bell);
  const gr = ctx.createRadialGradient(0, -hh * 0.75, 0.02, 0, -hh * 0.3, Math.max(ww, hh) * 0.75);
  gr.addColorStop(0, rgba(cols.inner, 0.5));
  gr.addColorStop(0.6, rgba(cols.bell, 0.34));
  gr.addColorStop(1, rgba(cols.rim, 0.58));
  ctx.fillStyle = gr;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (S.stripes) {
    ctx.strokeStyle = rgba(cols.stripes, 0.7);
    ctx.lineWidth = 0.024;
    const n = S.stripes.n ?? 16;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI;
      const x = -Math.cos(th) * ww * 0.5;
      ctx.moveTo(0, -hh);
      ctx.quadraticCurveTo(x * 0.85, -hh * 0.85, x, 0);
    }
    ctx.stroke();
  }
  if (S.spots) {
    ctx.fillStyle = rgba(cols.spots, 0.8);
    for (let i = 0; i < (S.spots.n ?? 30); i++) {
      const x = (r() - 0.5) * ww * 0.9, y = -r() * hh * 0.9;
      ctx.beginPath(); ctx.arc(x, y, 0.012 + r() * 0.014, 0, TAU); ctx.fill();
    }
  }
  if (S.gonads === 'moon') {
    ctx.strokeStyle = rgba(cols.gonad, 0.75);
    ctx.lineWidth = 0.03;
    for (let i = 0; i < 4; i++) {
      const th = (i / 4) * TAU + 0.6;
      const gx = Math.cos(th) * ww * 0.17, gy = -hh * 0.42 + Math.sin(th) * hh * 0.12;
      ctx.beginPath();
      ctx.ellipse(gx, gy, ww * 0.085, hh * 0.08, th, 0.3, TAU - 0.3);
      ctx.stroke();
    }
  } else if (S.gonads === 'cross') {
    ctx.strokeStyle = rgba(cols.gonad, 0.6);
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.moveTo(-ww * 0.2, -hh * 0.55); ctx.lineTo(ww * 0.2, -hh * 0.25);
    ctx.moveTo(ww * 0.2, -hh * 0.55); ctx.lineTo(-ww * 0.2, -hh * 0.25);
    ctx.stroke();
  }
  if (S.bell === 'comb') {
    // eight comb rows of beating cilia that scatter rainbow light
    const rows = 8;
    for (let i = 0; i < rows; i++) {
      const th = (i / rows) * Math.PI;
      const x = -Math.cos(th) * ww * 0.45;
      for (let s = 0; s < 14; s++) {
        const u = s / 13;
        const yy = -hh * (0.1 + u * 0.8);
        const xx = x * Math.sin(Math.PI * (0.1 + u * 0.8));
        const hue = (t * 140 + s * 26 + i * 40) % 360;
        ctx.fillStyle = `hsla(${hue},95%,65%,${0.65 + 0.3 * Math.sin(t * 6 + s)})`;
        ctx.fillRect(xx - 0.012, yy - 0.01, 0.024, 0.02);
      }
    }
  }
  // inner subumbrella shadow + top highlight
  const hl = ctx.createLinearGradient(0, -hh, 0, 0);
  hl.addColorStop(0, 'rgba(255,255,255,0.22)');
  hl.addColorStop(0.35, 'rgba(255,255,255,0.0)');
  hl.addColorStop(1, 'rgba(255,255,255,0.06)');
  ctx.fillStyle = hl;
  ctx.fillRect(-1, -2, 2, 2.2);
  ctx.restore();
  ctx.strokeStyle = rgba(cols.rim, 0.75);
  ctx.lineWidth = 0.012;
  ctx.stroke();
  // bright margin line
  ctx.strokeStyle = rgba(shade(cols.rim, 0.4), 0.35);
  ctx.lineWidth = 0.006;
  ctx.beginPath();
  ctx.moveTo(-ww / 2, -0.005);
  ctx.quadraticCurveTo(0, -hh * 0.12, ww / 2, -0.005);
  ctx.stroke();
  ctx.restore();
}

/** Soft light the jelly gives off; drawn in the additive emissive pass. */
export function drawJellyGlow(ctx, sp, cols, pulse, strength) {
  if (!cols.glow || strength <= 0.01) return;
  const S = spec(sp);
  const c = pulseCurve(pulse);
  const h = S.bellH;
  const R = Math.max(0.9, h) * 1.1;
  const g = ctx.createRadialGradient(0, -h * 0.45, 0, 0, -h * 0.3, R);
  g.addColorStop(0, rgba(cols.glow, (0.2 + 0.08 * c) * strength));
  g.addColorStop(0.45, rgba(cols.glow, 0.06 * strength));
  g.addColorStop(1, rgba(cols.glow, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, -h * 0.3, R, 0, TAU);
  ctx.fill();
  // rim sparkle
  ctx.strokeStyle = rgba(cols.glow, 0.35 * strength);
  ctx.lineWidth = 0.02;
  ctx.beginPath();
  ctx.moveTo(-0.48, 0);
  ctx.quadraticCurveTo(0, -h * 0.12, 0.48, 0);
  ctx.stroke();
}

export function jellyExtent(sp) {
  const S = spec(sp);
  const len = Math.max(S.tentacles ? S.tentacles.len : 0, S.arms ? S.arms.len : 0, 0.2);
  // framing for portraits: long tentacles may run off the bottom edge
  return { x0: -0.6, x1: 0.6, y0: -S.bellH - 0.05, y1: Math.min(len * 1.1, 1.5) };
}

export const jellyBellH = (sp) => spec(sp).bellH;
export const clampPulse = (p) => clamp(p - Math.floor(p), 0, 0.9999);
