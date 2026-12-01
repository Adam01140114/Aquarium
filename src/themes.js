// Lighting & water themes. Add a theme by adding an entry; every field is used by environment.js.
//
// water*   – the water column gradient from surface to floor
// fog      – colour distant animals and decor fade into; fogAmount = fade at the very back (0..1)
// light    – colour of sun shafts, caustics and surface glow
// rays, caustics, surface, particles – default strengths (0..1), user-adjustable
// ambient  – overall brightness (1 = full daylight)
// glow     – how strongly glowing animals (jellies) and fluorescent corals light up (0..1)
// tint     – optional colour grade laid over the whole scene
// vignette – darkening toward the screen edges (0..1)

export const THEMES = {
  'reef-day': {
    label: 'Reef daylight', waterTop: '#3fc6e2', waterMid: '#1588b8', waterBottom: '#073b63',
    fog: '#1a80ae', fogAmount: 0.46, light: '#fff7de', rays: 0.7, caustics: 0.75, surface: 0.8,
    particles: 0.45, ambient: 1, glow: 0.1, vignette: 0.5, sand: '#e6d7b3',
  },
  'reef-actinic': {
    label: 'Actinic blue', waterTop: '#3a5be0', waterMid: '#1b2b92', waterBottom: '#070b3a',
    fog: '#1f2d8c', fogAmount: 0.6, light: '#b9c6ff', rays: 0.35, caustics: 0.45, surface: 0.55,
    particles: 0.5, ambient: 0.78, glow: 0.55, vignette: 0.6, sand: '#c9cdf0', tint: { color: '#5b3cff', alpha: 0.07 },
  },
  planted: {
    label: 'Planted freshwater', waterTop: '#93d6c2', waterMid: '#3f9a86', waterBottom: '#123f37',
    fog: '#4b9a88', fogAmount: 0.5, light: '#fffbe8', rays: 0.55, caustics: 0.65, surface: 0.7,
    particles: 0.4, ambient: 1, glow: 0.1, vignette: 0.5, sand: '#cbb48a',
  },
  blackwater: {
    label: 'Amazon blackwater', waterTop: '#b08f4c', waterMid: '#6b4f22', waterBottom: '#211608',
    fog: '#6e5426', fogAmount: 0.62, light: '#ffe2a6', rays: 0.65, caustics: 0.45, surface: 0.6,
    particles: 0.8, ambient: 0.92, glow: 0.15, vignette: 0.7, sand: '#8a6a3e',
  },
  'open-ocean': {
    label: 'Open ocean', waterTop: '#2b93d4', waterMid: '#0f5692', waterBottom: '#03162e',
    fog: '#0f4f86', fogAmount: 0.7, light: '#e8f6ff', rays: 0.85, caustics: 0.4, surface: 0.75,
    particles: 0.7, ambient: 1, glow: 0.15, vignette: 0.6, sand: '#c8b993',
  },
  kelp: {
    label: 'Kelp forest', waterTop: '#62ada2', waterMid: '#2a6e70', waterBottom: '#0b2a30',
    fog: '#2c6b6b', fogAmount: 0.62, light: '#fff1c8', rays: 0.9, caustics: 0.5, surface: 0.7,
    particles: 0.9, ambient: 0.97, glow: 0.12, vignette: 0.6, sand: '#a9a08a',
  },
  moonlight: {
    label: 'Moonlight', waterTop: '#10295a', waterMid: '#081636', waterBottom: '#02060f',
    fog: '#0a1838', fogAmount: 0.55, light: '#a6bcff', rays: 0.18, caustics: 0.12, surface: 0.35,
    particles: 0.35, ambient: 0.6, glow: 0.75, vignette: 0.8, sand: '#3c4660',
  },
  'jelly-gallery': {
    label: 'Jelly gallery', waterTop: '#1a0d36', waterMid: '#0d071d', waterBottom: '#020106',
    fog: '#140b2b', fogAmount: 0.5, light: '#d8aaff', rays: 0.06, caustics: 0, surface: 0.15,
    particles: 0.3, ambient: 0.62, glow: 1, vignette: 0.85, sand: '#2a2238',
  },
  abyss: {
    label: 'Deep blue', waterTop: '#0d4b84', waterMid: '#062a52', waterBottom: '#010812',
    fog: '#06284c', fogAmount: 0.72, light: '#cfe6ff', rays: 0.45, caustics: 0.15, surface: 0.4,
    particles: 0.8, ambient: 0.8, glow: 0.45, vignette: 0.75, sand: '#5a6270',
  },
};

export const themeList = () => Object.entries(THEMES).map(([id, t]) => ({ id, label: t.label }));
