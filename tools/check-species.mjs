// Sanity-checks every species pack: required fields, unique ids, known enum values, colour format.
// Run with `node tools/check-species.mjs` (or `npm run check`). Optional: pass pack file names to
// check only those, e.g. `node tools/check-species.mjs reef.js`.
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'species');
const only = process.argv.slice(2);
const packs = readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'index.js' && (!only.length || only.includes(f)));

const FORMS = ['fish', 'shark', 'ray', 'eel', 'seahorse', 'jelly'];
const GROUPS = ['freshwater', 'reef', 'ocean', 'jelly'];
const WATER = ['fresh', 'salt', 'brackish'];
const ZONES = ['top', 'mid', 'bottom', 'all'];
const SOCIAL = ['solo', 'pair', 'shoal', 'school', 'baitball'];
const BEHAVIORS = ['swim', 'cruise', 'bottom', 'hover', 'host', 'glide', 'lurk', 'burrow', 'perch', 'pulse'];
const TAILS = ['forked', 'lunate', 'truncate', 'rounded', 'lyre', 'veil', 'heterocercal', 'pointed', 'none'];
const FIN_SHAPES = ['round', 'pointed', 'sail', 'trailing', 'spiny', 'spines', 'low', 'tri'];
const PATTERNS = ['split', 'band', 'bars', 'stripe', 'spots', 'patch', 'eyespot', 'maze', 'lines', 'reticulate', 'rim', 'gradient', 'bands'];
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

let errors = 0;
let total = 0;
const ids = new Map();
const err = (id, msg) => { errors++; console.log(`  ✗ ${id}: ${msg}`); };

function walkColors(id, obj, where) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (typeof v === 'string' && v.startsWith('#') && !HEX.test(v)) err(id, `bad colour ${where}.${k} = ${v}`);
    else if (v && typeof v === 'object') walkColors(id, v, `${where}.${k}`);
  }
}

for (const file of packs) {
  const mod = await import(pathToFileURL(path.join(dir, file)).href);
  const list = mod.default;
  if (!Array.isArray(list)) { err(file, 'default export is not an array'); continue; }
  console.log(`${file}: ${list.length} species`);
  for (const s of list) {
    total++;
    const id = s.id || '(no id)';
    for (const f of ['id', 'name', 'sci', 'group', 'family', 'water', 'region', 'sizeCm', 'fact']) {
      if (s[f] === undefined || s[f] === '') err(id, `missing ${f}`);
    }
    if (ids.has(s.id)) err(id, `duplicate id (also in ${ids.get(s.id)})`);
    ids.set(s.id, file);
    if (!/^[a-z0-9-]+$/.test(s.id || '')) err(id, 'id must be kebab-case');
    const form = s.form || 'fish';
    if (!FORMS.includes(form)) err(id, `unknown form ${form}`);
    if (!GROUPS.includes(s.group)) err(id, `unknown group ${s.group}`);
    if (!WATER.includes(s.water)) err(id, `unknown water ${s.water}`);
    if (s.zone && !ZONES.includes(s.zone)) err(id, `unknown zone ${s.zone}`);
    if (s.social && !SOCIAL.includes(s.social)) err(id, `unknown social ${s.social}`);
    if (s.behavior && !BEHAVIORS.includes(s.behavior)) err(id, `unknown behavior ${s.behavior}`);
    if (s.count && !(Array.isArray(s.count) && s.count.length === 2 && s.count[0] <= s.count[1])) err(id, 'count must be [min, max]');
    if (typeof s.sizeCm !== 'number' || s.sizeCm <= 0) err(id, 'sizeCm must be a positive number');
    if (form === 'fish' || form === 'shark') {
      if (s.tail?.type && !TAILS.includes(s.tail.type)) err(id, `unknown tail ${s.tail.type}`);
      for (const fin of ['dorsal', 'dorsal2', 'anal']) {
        const f = s[fin];
        if (!f) continue;
        if (f.shape && !FIN_SHAPES.includes(f.shape)) err(id, `${fin}: unknown shape ${f.shape}`);
        if (!(f.from < f.to)) err(id, `${fin}: from must be < to`);
      }
      const d = s.body?.depth;
      if (d !== undefined && (d < 0.05 || d > 1.4)) err(id, `body.depth ${d} looks wrong`);
    }
    for (const p of s.pattern || []) if (!PATTERNS.includes(p.type)) err(id, `unknown pattern ${p.type}`);
    walkColors(id, s, 'species');
  }
}
console.log(`\n${total} species, ${errors} problem${errors === 1 ? '' : 's'}`);
process.exit(errors ? 1 : 0);
