// Seeded 3D gradient (Perlin) noise and fractal sum, used to sculpt rocks and corals.

import { rng } from '../util.js';

const G = [[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]];

export function makeNoise(seed = 1) {
  const r = rng(seed);
  const p = new Uint8Array(512);
  const base = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a, b, t) => a + (b - a) * t;
  const dot = (g, x, y, z) => g[0] * x + g[1] * y + g[2] * z;
  function noise(x, y, z) {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = fade(x), v = fade(y), w = fade(z);
    const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
    const g = (i) => G[p[i] % 12];
    return lerp(
      lerp(lerp(dot(g(AA), x, y, z), dot(g(BA), x - 1, y, z), u), lerp(dot(g(AB), x, y - 1, z), dot(g(BB), x - 1, y - 1, z), u), v),
      lerp(lerp(dot(g(AA + 1), x, y, z - 1), dot(g(BA + 1), x - 1, y, z - 1), u), lerp(dot(g(AB + 1), x, y - 1, z - 1), dot(g(BB + 1), x - 1, y - 1, z - 1), u), v),
      w);
  }
  function fbm(x, y, z, oct = 4) {
    let a = 0.5, f = 1, s = 0;
    for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f, z * f); a *= 0.5; f *= 2.03; }
    return s;
  }
  return { noise, fbm };
}
