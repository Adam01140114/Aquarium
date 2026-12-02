// Tank state: presets, defaults, persistence (localStorage) and shareable links.
// The whole aquarium is described by one JSON-serialisable object, so a tank can be saved,
// exported, or opened on another device (e.g. the TV) from a link.

import { THEMES } from './themes.js';
import { uid } from './util.js';

export const STATE_VERSION = 1;

/** Decor layouts per style: [type, count, {z range, scale range, x range}] — see decor.js for types. */
export const DECOR_STYLES = {
  reef: [
    ['liverock', 8, { z: [0.45, 0.95], s: [0.9, 1.45] }], ['liverock', 3, { z: [0.15, 0.4], s: [0.55, 0.85] }],
    ['branchcoral', 6, { z: [0.3, 0.9], onRock: 0.75 }], ['braincoral', 3, { z: [0.15, 0.8], onRock: 0.3 }], ['tablecoral', 2, { z: [0.5, 0.9], onRock: 0.8 }],
    ['softcoral', 3, { z: [0.25, 0.8], onRock: 0.6 }], ['seafan', 3, { z: [0.55, 0.95] }], ['anemone', 1, { z: [0.22, 0.4], x: [0.3, 0.7] }],
    ['tubesponge', 3, { z: [0.3, 0.85], onRock: 0.5 }], ['starfish', 1, { z: [0.0, 0.2] }],
  ],
  amazon: [
    ['driftwood', 3, { z: [0.35, 0.8], s: [0.9, 1.3] }], ['vallisneria', 5, { z: [0.7, 0.98] }], ['swordplant', 3, { z: [0.3, 0.75] }],
    ['javafern', 2, { z: [0.2, 0.6] }], ['stones', 3, { z: [0.1, 0.6] }], ['carpet', 4, { z: [0.05, 0.5] }], ['airstone', 1, { z: [0.8, 0.9] }],
  ],
  nano: [
    ['rock', 5, { z: [0.3, 0.85], s: [0.7, 1.25] }], ['carpet', 6, { z: [0.0, 0.7] }], ['stemplant', 4, { z: [0.7, 0.98] }],
    ['javafern', 2, { z: [0.3, 0.7] }], ['vallisneria', 2, { z: [0.85, 1] }], ['airstone', 1, { z: [0.85, 0.95] }],
  ],
  ocean: [
    ['liverock', 6, { z: [0.55, 1], s: [1.1, 1.7] }], ['rock', 3, { z: [0.2, 0.5], s: [0.7, 1.1] }], ['seafan', 3, { z: [0.6, 1] }],
    ['branchcoral', 2, { z: [0.5, 0.9], onRock: 0.6 }], ['tablecoral', 1, { z: [0.6, 0.9], onRock: 1 }],
  ],
  kelp: [
    ['kelp', 11, { z: [0.15, 1] }], ['rock', 6, { z: [0.2, 0.95], s: [0.8, 1.4] }], ['seafan', 1, { z: [0.6, 0.9] }],
    ['starfish', 2, { z: [0.0, 0.3] }], ['seagrass', 3, { z: [0.1, 0.6] }],
  ],
  gallery: [],
};

export const PRESETS = {
  reef: {
    name: 'Coral Reef', world: 'reef', theme: 'reef-day', widthM: 2.4, substrate: 'aragonite', decor: 'reef',
    fish: [['clown-anemonefish', 6], ['maroon-clownfish', 2], ['blue-tang', 8], ['yellow-tang', 12], ['powder-blue-tang', 4], ['achilles-tang', 3],
      ['royal-gramma', 5], ['flame-angelfish', 3], ['emperor-angelfish', 2], ['queen-angelfish', 2], ['regal-angelfish', 2], ['moorish-idol', 5],
      ['blue-green-chromis', 90], ['lyretail-anthias', 80], ['bluestripe-snapper', 40], ['sergeant-major', 24], ['banggai-cardinalfish', 14],
      ['copperband-butterflyfish', 3], ['raccoon-butterflyfish', 4], ['longnose-butterflyfish', 3], ['mandarinfish', 2], ['picasso-triggerfish', 2],
      ['clown-triggerfish', 2], ['yellow-boxfish', 2], ['red-lionfish', 2], ['harlequin-sweetlips', 2], ['stoplight-parrotfish', 4], ['humphead-wrasse', 1],
      ['bluestreak-cleaner-wrasse', 3], ['yellow-watchman-goby', 4], ['firefish', 6], ['yellow-seahorse', 4], ['bluespotted-ribbontail-ray', 2],
      ['snowflake-moray', 2], ['spotted-garden-eel', 14], ['blacktip-reef-shark', 2], ['whitetip-reef-shark', 1], ['spotted-eagle-ray', 1], ['pennant-bannerfish', 4], ['threadfin-butterflyfish', 2], ['ornate-butterflyfish', 2], ['lemonpeel-angelfish', 2], ['bicolor-angelfish', 1], ['french-angelfish', 2], ['blue-angelfish', 1], ['rock-beauty', 1], ['bluespine-unicornfish', 2], ['orangespine-unicornfish', 2], ['convict-tang', 12], ['purple-tang', 2], ['kole-tang', 3], ['sohal-tang', 1], ['titan-triggerfish', 1], ['undulate-triggerfish', 1], ['porkfish', 6], ['french-grunt', 16], ['bluestriped-grunt', 14], ['yellowtail-snapper', 8], ['hogfish', 1], ['spanish-hogfish', 2], ['bluehead-wrasse', 3], ['clown-coris', 1], ['bird-wrasse', 2], ['christmas-wrasse', 1], ['coral-hind', 2], ['panther-grouper', 1], ['nassau-grouper', 1], ['glassy-sweeper', 30], ['blue-chromis', 30], ['domino-damselfish', 5], ['humbug-damselfish', 8], ['flame-hawkfish', 2], ['longnose-hawkfish', 1], ['midas-blenny', 2], ['dogface-puffer', 1], ['map-puffer', 1], ['guineafowl-puffer', 1], ['valentini-sharpnose-puffer', 2], ['harlequin-filefish', 2], ['longfin-batfish', 3], ['bumphead-parrotfish', 3], ['queen-parrotfish', 2], ['yellowsaddle-goatfish', 3], ['blackbar-soldierfish', 4], ['spotted-drum', 1], ['trumpetfish', 2]],
  },
  amazon: {
    name: 'Amazon River', world: 'river', theme: 'blackwater', widthM: 1.6, substrate: 'sand', decor: 'amazon',
    fish: [['cardinal-tetra', 24], ['rummy-nose-tetra', 12], ['freshwater-angelfish', 3], ['heckel-discus', 4], ['panda-corydoras', 7],
      ['bristlenose-pleco', 1], ['cockatoo-dwarf-cichlid', 2], ['silver-arowana', 1], ['ocellate-river-stingray', 1], ['black-ghost-knifefish', 1], ['lemon-tetra', 14], ['bloodfin-tetra', 12], ['x-ray-tetra', 12], ['uaru', 3], ['severum', 2], ['pigeon-blood-discus', 3]],
  },
  planted: {
    name: 'Planted Nano', world: 'river', theme: 'planted', widthM: 0.7, substrate: 'gravel', decor: 'nano',
    fish: [['ember-tetra', 14], ['celestial-pearl-danio', 10], ['siamese-fighting-fish', 1], ['harlequin-rasbora', 10], ['kuhli-loach', 5], ['pea-puffer', 3], ['chili-rasbora', 16], ['glowlight-tetra', 14], ['golden-wonder-killifish', 2], ['dojo-loach', 3]],
  },
  sharks: {
    name: 'Shark Lagoon', world: 'reef', theme: 'open-ocean', widthM: 10, substrate: 'sand', decor: 'ocean',
    fish: [['great-white-shark', 1], ['scalloped-hammerhead', 3], ['great-hammerhead', 1], ['blacktip-reef-shark', 3], ['grey-reef-shark', 3],
      ['whitetip-reef-shark', 2], ['lemon-shark', 1], ['bull-shark', 1], ['tiger-shark', 1], ['zebra-shark', 1], ['sand-tiger-shark', 1], ['nurse-shark', 1],
      ['giant-manta-ray', 1], ['spotted-eagle-ray', 2], ['bigeye-trevally', 40], ['pacific-sardine', 320], ['atlantic-goliath-grouper', 1], ['great-barracuda', 3], ['atlantic-mackerel', 40], ['rainbow-runner', 12], ['cobia', 1], ['common-remora', 2]],
  },
  sharkocean: {
    name: 'Predators of the Deep Blue', world: 'ocean', theme: 'open-ocean', widthM: 22, substrate: 'none', decor: 'gallery',
    fish: [['northern-anchovy', 600], ['shortfin-mako-shark', 1], ['blue-shark', 3], ['oceanic-whitetip-shark', 1], ['silky-shark', 3],
      ['common-thresher-shark', 1], ['scalloped-hammerhead', 6], ['great-white-shark', 1], ['yellowfin-tuna', 14], ['atlantic-sailfish', 2], ['giant-manta-ray', 1], ['atlantic-mackerel', 50], ['atlantic-flying-fish', 14], ['blue-marlin', 1], ['swordfish', 1], ['rainbow-runner', 14]],
  },
  sharkreef: {
    name: 'Shark Reef', world: 'reef', theme: 'reef-day', widthM: 7, substrate: 'aragonite', decor: 'reef',
    fish: [['grey-reef-shark', 4], ['blacktip-reef-shark', 3], ['whitetip-reef-shark', 2], ['caribbean-reef-shark', 2], ['silvertip-shark', 1],
      ['spotted-wobbegong', 1], ['epaulette-shark', 2], ['whitespotted-bamboo-shark', 1], ['port-jackson-shark', 1], ['bonnethead', 3],
      ['blue-green-chromis', 120], ['lyretail-anthias', 80], ['bluestripe-snapper', 60], ['bigeye-trevally', 30], ['spotted-eagle-ray', 1], ['humphead-wrasse', 1], ['bumphead-parrotfish', 4], ['nassau-grouper', 1], ['convict-tang', 14], ['glassy-sweeper', 30], ['bluestriped-grunt', 16]],
  },
  ocean: {
    name: 'Open Ocean', world: 'ocean', theme: 'abyss', widthM: 30, substrate: 'none', decor: 'gallery',
    fish: [['whale-shark', 1], ['giant-manta-ray', 2], ['yellowfin-tuna', 10], ['ocean-sunfish', 1], ['pacific-sardine', 140], ['mahi-mahi', 3], ['atlantic-sailfish', 1], ['tiger-shark', 1], ['skipjack-tuna', 16], ['wahoo', 2], ['common-remora', 2], ['pacific-herring', 220], ['greater-amberjack', 4]],
  },
  riftlake: {
    name: 'African Rift Lake', world: 'river', theme: 'planted', widthM: 2.4, substrate: 'pebbles', decor: 'nano',
    fish: [['frontosa-cichlid', 5], ['peacock-cichlid', 6], ['electric-yellow-cichlid', 8], ['kribensis', 2], ['convict-cichlid', 2], ['firemouth-cichlid', 2],
      ['upside-down-catfish', 4], ['gold-nugget-pleco', 1], ['electric-blue-acara', 2], ['rosy-barb', 8], ['odessa-barb', 6], ['moonlight-gourami', 3]],
  },
  kelp: {
    name: 'Kelp Forest', world: 'kelp', theme: 'kelp', widthM: 6, substrate: 'sand', decor: 'kelp',
    fish: [['garibaldi', 2], ['california-sheephead', 2], ['blue-rockfish', 9], ['leopard-shark', 2], ['pacific-sardine', 70], ['leafy-seadragon', 1], ['weedy-seadragon', 2], ['purple-striped-jelly', 2]],
  },
  jellies: {
    name: 'Jelly Gallery', world: 'ocean', theme: 'jelly-gallery', widthM: 1.8, substrate: 'none', decor: 'gallery',
    fish: [['pacific-sea-nettle', 14], ['moon-jelly', 24], ['crystal-jelly', 10], ['flower-hat-jelly', 6], ['warty-comb-jelly', 12], ['purple-striped-jelly', 6], ['lions-mane-jelly', 2], ['black-sea-nettle', 3]],
  },
  moonjellies: {
    name: 'Moon Jellies', world: 'ocean', theme: 'moonlight', widthM: 1.2, substrate: 'none', decor: 'gallery',
    fish: [['moon-jelly', 70]],
  },
};

export const SUBSTRATES = {
  sand: { label: 'Sand' }, aragonite: { label: 'White aragonite' }, gravel: { label: 'Gravel' },
  pebbles: { label: 'River pebbles' }, black: { label: 'Black sand' }, none: { label: 'None (open water)' },
};

/** Builds a decor list from a style name. Deterministic for a given seed. */
export function generateDecor(style, seed = Math.random() * 1e9) {
  let s = seed >>> 0 || 1;
  const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const out = [];
  const rocks = [];
  for (const [type, count, o = {}] of DECOR_STYLES[style] || []) {
    for (let i = 0; i < count; i++) {
      const z = (o.z?.[0] ?? 0.2) + r() * ((o.z?.[1] ?? 0.9) - (o.z?.[0] ?? 0.2));
      const scale = (o.s?.[0] ?? 0.8) + r() * ((o.s?.[1] ?? 1.2) - (o.s?.[0] ?? 0.8));
      let x = (o.x?.[0] ?? 0.04) + r() * ((o.x?.[1] ?? 0.96) - (o.x?.[0] ?? 0.04));
      const item = { id: uid(), type, x, z, scale, seed: Math.floor(r() * 1e9), flip: r() < 0.5 };
      if (o.onRock && rocks.length && r() < o.onRock) {
        const rock = rocks[Math.floor(r() * rocks.length)];
        item.x = rock.x + (r() - 0.5) * 0.04 * rock.scale;
        item.z = Math.max(0, rock.z - 0.02);
        item.on = rock.id;
      }
      if (type === 'liverock' || type === 'rock') rocks.push(item);
      out.push(item);
    }
  }
  return out;
}

export function stateFromPreset(key) {
  const p = PRESETS[key] || PRESETS.reef;
  const t = THEMES[p.theme];
  return {
    v: STATE_VERSION,
    name: p.name,
    preset: key,
    theme: p.theme,
    water: { top: null, mid: null, bottom: null, light: null }, // custom overrides of the theme colours
    light: { brightness: 1, rays: t.rays, caustics: t.caustics, surface: t.surface, particles: t.particles, bubbles: 0.7, glow: t.glow },
    tank: { widthM: p.widthM, realism: 0.62, activity: 1, drift: true },
    world: { type: p.world || 'reef', seed: Math.floor(Math.random() * 1e6), density: 1, clarity: 1 },
    substrate: { type: p.substrate, color: null },
    fish: p.fish.map(([id, count]) => ({ id, count })),
    decor: generateDecor(p.decor),
    display: { placards: true, placardEvery: 45, rings: true, clock: false, dayNight: false, quality: 'auto' },
  };
}

/** Fills in anything missing from an older or hand-edited state. */
export function normalizeState(s) {
  const base = stateFromPreset(s?.preset in PRESETS ? s.preset : 'reef');
  if (!s || typeof s !== 'object') return base;
  return {
    ...base, ...s,
    water: { ...base.water, ...(s.water || {}) },
    light: { ...base.light, ...(s.light || {}) },
    tank: { ...base.tank, ...(s.tank || {}) },
    world: { ...base.world, ...(s.world || {}) },
    substrate: { ...base.substrate, ...(s.substrate || {}) },
    display: { ...base.display, ...(s.display || {}) },
    fish: Array.isArray(s.fish) ? s.fish.filter((f) => f && f.id) : base.fish,
    decor: Array.isArray(s.decor) ? s.decor.map((d) => ({ id: d.id || uid(), ...d })) : base.decor,
    theme: THEMES[s.theme] ? s.theme : base.theme,
    v: STATE_VERSION,
  };
}

// ── persistence ──────────────────────────────────────────────────────────

const KEY_CURRENT = 'aquarium.current';
const KEY_TANKS = 'aquarium.tanks';
const KEY_VARIANTS = 'aquarium.variants';

const read = (k, fallback) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const loadCurrent = () => read(KEY_CURRENT, null);
export const saveCurrent = (s) => write(KEY_CURRENT, s);
export const loadTanks = () => read(KEY_TANKS, []);
export const saveTanks = (list) => write(KEY_TANKS, list);
export const loadVariants = () => read(KEY_VARIANTS, []);
export const saveVariants = (list) => write(KEY_VARIANTS, list);

// ── share links ──────────────────────────────────────────────────────────

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = (str) => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encodeShare(state, variants) {
  const json = new TextEncoder().encode(JSON.stringify({ s: state, x: variants }));
  if ('CompressionStream' in window) {
    try { return 'z' + b64url(await pipe(json, new CompressionStream('deflate-raw'))); } catch { /* fall through */ }
  }
  return 'j' + b64url(json);
}

export async function decodeShare(code) {
  try {
    let bytes = unb64url(code.slice(1));
    if (code[0] === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    return { state: obj.s, variants: obj.x || [] };
  } catch {
    return null;
  }
}
