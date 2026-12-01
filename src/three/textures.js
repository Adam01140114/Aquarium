// Procedural textures: caustics, sand, light shafts, particles, bubbles, leaves.
// Everything is generated at start-up, so the project ships without image files.

import * as THREE from 'three';
import { rng, makeCanvas } from '../util.js';

function canvasTexture(canvas, { repeat = false, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Tileable caustic network: bright lines where Voronoi cells meet (F2 - F1). */
export function causticTexture(size = 256, cells = 7, seed = 11) {
  const r = rng(seed);
  const pts = [];
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) pts.push([r(), r()]); // offset inside its cell
  const c = makeCanvas(size, size), x = c.getContext('2d');
  const img = x.createImageData(size, size);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = px / size, v = py / size;
      let f1 = 9, f2 = 9;
      const ci = Math.floor(u * cells), cj = Math.floor(v * cells);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = (ci + di + cells) % cells, jj = (cj + dj + cells) % cells;
        const [ox, oy] = pts[jj * cells + ii]; // wraps, so the texture tiles seamlessly
        const qx = (ci + di + ox) / cells, qy = (cj + dj + oy) / cells;
        const d = Math.hypot(u - qx, v - qy);
        if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
      }
      const e = (f2 - f1) * cells;
      let val = Math.pow(Math.max(0, 1 - e / 0.32), 3.2);
      val += Math.pow(Math.max(0, 1 - e / 0.9), 2) * 0.12;
      const k = (py * size + px) * 4;
      const b = Math.min(255, val * 255);
      img.data[k] = img.data[k + 1] = img.data[k + 2] = b;
      img.data[k + 3] = 255;
    }
  }
  x.putImageData(img, 0, 0);
  const t = canvasTexture(c, { repeat: true, srgb: false });
  return t;
}

/** Greyscale tileable sand / gravel texture; tinted by the material colour. */
export function substrateTexture(type, size = 512, seed = 5) {
  const r = rng(seed);
  const c = makeCanvas(size, size), x = c.getContext('2d');
  x.fillStyle = '#d8d8d8';
  x.fillRect(0, 0, size, size);
  const img = x.getImageData(0, 0, size, size);
  const TAU = Math.PI * 2;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const u = px / size, v = py / size;
      // integer frequencies keep the pattern tileable
      const ripple = Math.sin(TAU * (u * 5 + 0.35 * Math.sin(TAU * v * 2) + v)) * 0.5 + 0.5;
      const blot = Math.sin(TAU * (u * 2 + v)) * Math.sin(TAU * (v * 3 - u)) * 0.5 + 0.5;
      let g = 210 + (r() - 0.5) * 70;
      if (type === 'sand' || type === 'aragonite' || type === 'black') g += ripple * 18 - 9 + blot * 14;
      const k = (py * size + px) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = Math.max(0, Math.min(255, g));
    }
  }
  x.putImageData(img, 0, 0);
  if (type === 'gravel' || type === 'pebbles') {
    const n = type === 'gravel' ? 1400 : 260;
    for (let i = 0; i < n; i++) {
      const rad = (type === 'gravel' ? 3 + r() * 6 : 10 + r() * 22);
      const cx = r() * size, cy = r() * size, tone = 120 + r() * 120;
      for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
        const gx = cx + ox, gy = cy + oy;
        if (gx < -rad || gx > size + rad || gy < -rad || gy > size + rad) continue;
        const g = x.createRadialGradient(gx - rad * 0.3, gy - rad * 0.35, rad * 0.1, gx, gy, rad);
        g.addColorStop(0, `rgb(${tone + 50},${tone + 50},${tone + 50})`);
        g.addColorStop(1, `rgb(${tone - 60},${tone - 60},${tone - 60})`);
        x.fillStyle = g;
        x.beginPath(); x.ellipse(gx, gy, rad, rad * 0.8, 0, 0, TAU); x.fill();
      }
    }
  }
  return canvasTexture(c, { repeat: true });
}

/** Soft vertical light shaft: gaussian across, fading downward. */
export function shaftTexture() {
  const w = 64, h = 256, c = makeCanvas(w, h), x = c.getContext('2d');
  const img = x.createImageData(w, h);
  for (let j = 0; j < h; j++) {
    const v = j / h, fall = Math.pow(1 - v, 1.4) * Math.min(1, v * 10);
    for (let i = 0; i < w; i++) {
      const u = (i / (w - 1)) * 2 - 1;
      const k = (j * w + i) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
      img.data[k + 3] = Math.exp(-u * u * 3.5) * fall * 255;
    }
  }
  x.putImageData(img, 0, 0);
  return canvasTexture(c, { srgb: false });
}

export function dotTexture(size = 64, hard = 0.25) {
  const c = makeCanvas(size, size), x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(hard, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  return canvasTexture(c, { srgb: false });
}

export function bubbleTexture(size = 64) {
  const c = makeCanvas(size, size), x = c.getContext('2d');
  const R = size / 2 - 2;
  x.strokeStyle = 'rgba(255,255,255,0.9)';
  x.lineWidth = size * 0.06;
  x.beginPath(); x.arc(size / 2, size / 2, R, 0, Math.PI * 2); x.stroke();
  x.fillStyle = 'rgba(255,255,255,0.12)';
  x.fill();
  x.fillStyle = 'rgba(255,255,255,0.95)';
  x.beginPath(); x.arc(size * 0.36, size * 0.34, size * 0.11, 0, Math.PI * 2); x.fill();
  return canvasTexture(c, { srgb: false });
}

/** White leaf silhouette with a midrib; alpha-tested and tinted per plant. */
export function leafTexture(kind = 'leaf') {
  const w = 64, h = 256, c = makeCanvas(w, h), x = c.getContext('2d');
  x.translate(w / 2, h);
  x.beginPath();
  if (kind === 'blade') {
    x.moveTo(-w * 0.42, 0);
    x.lineTo(-w * 0.3, -h * 0.97);
    x.quadraticCurveTo(0, -h * 1.02, w * 0.3, -h * 0.97);
    x.lineTo(w * 0.42, 0);
  } else {
    x.moveTo(0, 0);
    x.bezierCurveTo(w * 0.62, -h * 0.25, w * 0.5, -h * 0.75, 0, -h);
    x.bezierCurveTo(-w * 0.5, -h * 0.75, -w * 0.62, -h * 0.25, 0, 0);
  }
  const g = x.createLinearGradient(-w / 2, 0, w / 2, 0);
  g.addColorStop(0, '#b8b8b8'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#b8b8b8');
  x.fillStyle = g;
  x.fill();
  x.strokeStyle = 'rgba(255,255,255,0.9)';
  x.lineWidth = 3;
  x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -h * 0.96); x.stroke();
  x.strokeStyle = 'rgba(0,0,0,0.12)';
  x.lineWidth = 1.2;
  for (let i = 1; i < 9; i++) { const y = -h * i / 10; x.beginPath(); x.moveTo(0, y); x.lineTo(w * 0.3, y - h * 0.05); x.moveTo(0, y); x.lineTo(-w * 0.3, y - h * 0.05); x.stroke(); }
  return canvasTexture(c);
}

export { canvasTexture };
