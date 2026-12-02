// Species registry. Packs are plain arrays; add a new pack by importing it below.
// Custom colour variants (made in the app) are layered on top of a base species.

import freshwater from './freshwater.js';
import reef from './reef.js';
import reef2 from './reef2.js';
import ocean from './ocean.js';
import sharks from './sharks.js';
import pelagic from './pelagic.js';
import freshwater2 from './freshwater2.js';
import oddities from './oddities.js';
import jellies from './jellies.js';
import { deepMerge } from '../util.js';

export const SHELVES = [
  { id: 'freshwater', label: 'Freshwater' },
  { id: 'reef', label: 'Coral Reef' },
  { id: 'ocean', label: 'Ocean & Sharks' },
  { id: 'jelly', label: 'Jellies' },
];

const builtIn = new Map();
const variants = new Map();
const resolved = new Map();

export function registerSpecies(list) {
  for (const s of list) builtIn.set(s.id, Object.freeze({ form: 'fish', zone: 'mid', social: 'solo', count: [1, 1], speed: 1, ...s }));
  resolved.clear();
}
registerSpecies([...freshwater, ...freshwater2, ...reef, ...reef2, ...ocean, ...sharks, ...pelagic, ...oddities, ...jellies]);

/**
 * A variant stores only what differs from its base species:
 * { id: 'v-xxxx', base: 'clown-anemonefish', name: 'Midnight Clownfish', colors: {...}, pattern: [...], tail: {...}, ... }
 */
export function setVariants(list) {
  variants.clear();
  for (const v of list || []) if (v && v.id && builtIn.has(v.base)) variants.set(v.id, v);
  resolved.clear();
}

export function getVariants() { return [...variants.values()]; }

export function getSpecies(id) {
  if (resolved.has(id)) return resolved.get(id);
  let s = builtIn.get(id);
  if (!s) {
    const v = variants.get(id);
    if (!v) return null;
    const base = builtIn.get(v.base);
    const { id: vid, base: bid, name, created, ...over } = v;
    s = { ...deepMerge(base, over), id: vid, base: bid, name: name || `${base.name} (custom)`, custom: true };
    // pattern is an array: take the override wholesale when present
    if (over.pattern) s.pattern = over.pattern;
  }
  resolved.set(id, s);
  return s;
}

export function allSpecies() {
  return [...builtIn.values(), ...[...variants.keys()].map(getSpecies)];
}

export const speciesCount = () => builtIn.size;
