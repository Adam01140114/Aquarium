// Seahorses and seadragons. The body is a thick curve along a hand-tuned spine with bony rings;
// the dorsal fin flutters and seadragons carry leaf-like appendages that sway in the current.
// Units: overall length = 1, facing +x, y down.

import { rng, hashStr, rgba, shade, mix, TAU, lerp } from '../util.js';

const SPINES = {
  // [x, y, thickness]
  seahorse: [
    [-0.02, -0.39, 0.085], [0.0, -0.3, 0.07], [0.035, -0.18, 0.115], [0.05, -0.05, 0.145], [0.03, 0.07, 0.13],
    [-0.02, 0.17, 0.095], [-0.06, 0.25, 0.07], [-0.07, 0.33, 0.05], [-0.04, 0.4, 0.04], [0.01, 0.42, 0.032],
    [0.04, 0.38, 0.026], [0.03, 0.34, 0.02], [0.0, 0.35, 0.015],
  ],
  leafy: [
    [0.27, -0.06, 0.05], [0.18, -0.03, 0.07], [0.08, 0.0, 0.085], [-0.04, 0.02, 0.08], [-0.14, 0.05, 0.06],
    [-0.24, 0.1, 0.045], [-0.33, 0.16, 0.032], [-0.41, 0.21, 0.02], [-0.47, 0.24, 0.012],
  ],
  weedy: [
    [0.27, -0.05, 0.04], [0.18, -0.02, 0.055], [0.08, 0.0, 0.065], [-0.04, 0.03, 0.06], [-0.14, 0.06, 0.048],
    [-0.24, 0.1, 0.036], [-0.33, 0.13, 0.026], [-0.41, 0.15, 0.018], [-0.48, 0.15, 0.01],
  ],
};

function kind(sp) { const t = sp.horse?.type; return SPINES[t] ? t : 'seahorse'; }

export function horseColors(sp, fog) {
  const c = sp.colors || {};
  const f = (x) => (x && fog && fog.amount > 0 ? mix(x, fog.color, fog.amount) : x);
  const body = c.body || '#d9a441';
  return { body: f(body), belly: f(c.belly || shade(body, 0.25)), fin: f(c.fin || shade(body, 0.3)), leaf: f(c.leaf || shade(body, -0.05)), eye: f(c.eye || '#3a2a12') };
}

function smoothSpine(raw, phase) {
  const out = [];
  for (let i = 0; i < raw.length - 1; i++) {
    const p0 = raw[Math.max(0, i - 1)], p1 = raw[i], p2 = raw[i + 1], p3 = raw[Math.min(raw.length - 1, i + 2)];
    for (let s = 0; s < 5; s++) {
      const t = s / 5, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1]), cr(p0[2], p1[2], p2[2], p3[2])]);
    }
  }
  out.push(raw[raw.length - 1]);
  // gentle sway of the tail end
  const n = out.length;
  return out.map(([x, y, th], i) => { const k = Math.max(0, (i / n - 0.5) * 2); return [x + Math.sin(phase * 0.6) * 0.012 * k, y, th]; });
}

function offsets(sp_) {
  const L = [], R = [];
  for (let i = 0; i < sp_.length; i++) {
    const a = sp_[Math.max(0, i - 1)], b = sp_[Math.min(sp_.length - 1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const d = Math.hypot(nx, ny) || 1; nx /= d; ny /= d;
    const [x, y, th] = sp_[i];
    L.push([x + nx * th / 2, y + ny * th / 2]);
    R.push([x - nx * th / 2, y - ny * th / 2]);
  }
  return { L, R };
}

export function drawHorse(ctx, sp, cols, phase, detail, fog) {
  const k = kind(sp);
  const spine = smoothSpine(SPINES[k], phase);
  const { L, R } = offsets(spine);
  const isHorse = k === 'seahorse';

  // leafy appendages (behind)
  if (!isHorse) {
    const r = rng(hashStr(sp.id) + 11);
    const leafy = k === 'leafy';
    const n = leafy ? 15 : 9;
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(lerp(4, spine.length - 3, i / n));
      const [x, y, th] = spine[idx];
      const up = i % 2 ? -1 : 1;
      const len = (leafy ? 0.13 : 0.06) * (0.7 + r() * 0.6) * (1 - i / n * 0.4);
      const ang = up * (Math.PI / 2 + (r() - 0.5) * 0.9) + Math.sin(phase * 0.5 + i) * 0.15;
      const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
      ctx.fillStyle = rgba(cols.leaf, leafy ? 0.9 : 0.85);
      ctx.beginPath();
      ctx.moveTo(x, y + up * th * 0.3);
      ctx.quadraticCurveTo(lerp(x, ex, 0.5) + len * 0.35, lerp(y, ey, 0.5), ex, ey);
      ctx.quadraticCurveTo(lerp(x, ex, 0.5) - len * 0.35, lerp(y, ey, 0.5), x - 0.01, y + up * th * 0.3);
      ctx.fill();
      if (leafy) {
        ctx.strokeStyle = rgba(shade(cols.leaf, -0.25), 0.4);
        ctx.lineWidth = 0.003;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
      }
    }
  }

  // dorsal fin (flutters fast)
  {
    const idx = isHorse ? Math.floor(spine.length * 0.42) : Math.floor(spine.length * 0.45);
    const p = L[idx], q = L[Math.min(L.length - 1, idx + (isHorse ? 8 : 6))];
    const flick = Math.sin(phase * 4) * 0.012;
    ctx.fillStyle = rgba(cols.fin, 0.55);
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    const mx = (p[0] + q[0]) / 2 + (isHorse ? -0.07 : 0) + flick, my = (p[1] + q[1]) / 2 + (isHorse ? 0 : -0.06);
    ctx.quadraticCurveTo(mx, my, q[0], q[1]);
    ctx.closePath();
    ctx.fill();
  }

  // body
  ctx.beginPath();
  L.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.closePath();
  const gr = ctx.createLinearGradient(-0.1, 0, 0.12, 0);
  gr.addColorStop(0, shade(cols.body, -0.2));
  gr.addColorStop(0.55, cols.body);
  gr.addColorStop(1, cols.belly);
  ctx.fillStyle = gr;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (detail > 0) {
    // bony rings
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 0.004;
    ctx.beginPath();
    for (let i = 2; i < L.length; i += 2) { ctx.moveTo(L[i][0], L[i][1]); ctx.lineTo(R[i][0], R[i][1]); }
    ctx.stroke();
    for (const P of sp.pattern || []) {
      const col = fog ? mix(P.color, fog.color, fog.amount) : P.color;
      if (P.type === 'spots') {
        const r = rng(P.seed ?? hashStr(sp.id));
        ctx.fillStyle = col;
        for (let i = 0; i < (P.count ?? 30); i++) {
          const j = Math.floor(r() * spine.length);
          const t = r();
          ctx.beginPath(); ctx.arc(lerp(L[j][0], R[j][0], t), lerp(L[j][1], R[j][1], t), (P.r ?? 0.008) * (0.6 + r() * 0.8), 0, TAU); ctx.fill();
        }
      } else if (P.type === 'bands' || P.type === 'bars') {
        ctx.strokeStyle = col;
        ctx.lineWidth = P.w ?? 0.014;
        ctx.beginPath();
        const n = P.count ?? 6;
        for (let i = 0; i < n; i++) { const j = Math.floor(lerp(4, spine.length - 4, i / n)); ctx.moveTo(L[j][0], L[j][1]); ctx.lineTo(R[j][0], R[j][1]); }
        ctx.stroke();
      }
    }
  }
  const sh = ctx.createLinearGradient(-0.15, -0.2, 0.15, 0.2);
  sh.addColorStop(0, 'rgba(0,0,0,0.18)');
  sh.addColorStop(0.5, 'rgba(255,255,255,0.08)');
  sh.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = sh;
  ctx.fillRect(-0.6, -0.6, 1.2, 1.2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.004;
  ctx.stroke();

  // head + snout
  const [hx, hy, hth] = spine[0];
  if (isHorse) {
    ctx.fillStyle = cols.body;
    ctx.beginPath(); ctx.ellipse(hx + 0.01, hy + 0.01, 0.065, 0.055, 0.3, 0, TAU); ctx.fill();
    // coronet
    ctx.beginPath(); ctx.moveTo(hx - 0.04, hy - 0.02); ctx.lineTo(hx - 0.02, hy - 0.08); ctx.lineTo(hx + 0.02, hy - 0.04); ctx.fill();
    // snout
    ctx.strokeStyle = cols.body;
    ctx.lineCap = 'round';
    ctx.lineWidth = 0.034;
    ctx.beginPath(); ctx.moveTo(hx + 0.04, hy + 0.02); ctx.lineTo(hx + 0.2, hy + 0.07); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 0.005;
    ctx.beginPath(); ctx.moveTo(hx + 0.2, hy + 0.055); ctx.lineTo(hx + 0.2, hy + 0.085); ctx.stroke();
    // pectoral
    ctx.fillStyle = rgba(cols.fin, 0.5);
    ctx.beginPath(); ctx.ellipse(hx - 0.03, hy + 0.08, 0.025, 0.012 + Math.abs(Math.sin(phase * 4)) * 0.008, 0.5, 0, TAU); ctx.fill();
  } else {
    ctx.strokeStyle = cols.body;
    ctx.lineCap = 'round';
    ctx.lineWidth = hth * 0.55;
    ctx.beginPath(); ctx.moveTo(hx - 0.02, hy); ctx.lineTo(hx + 0.17, hy - 0.035); ctx.stroke();
  }
  const ex = isHorse ? hx + 0.025 : hx + 0.01, ey = isHorse ? hy + 0.005 : hy - 0.008;
  ctx.fillStyle = cols.eye;
  ctx.beginPath(); ctx.arc(ex, ey, 0.014, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.arc(ex + 0.004, ey - 0.004, 0.0045, 0, TAU); ctx.fill();
}

export function horseExtent(sp) {
  return kind(sp) === 'seahorse' ? { x0: -0.18, x1: 0.26, y0: -0.5, y1: 0.48 } : { x0: -0.55, x1: 0.48, y0: -0.25, y1: 0.4 };
}
