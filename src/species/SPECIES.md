# Species format

Every animal in the aquarium is one plain object in a species pack
(`freshwater.js`, `reef.js`, `ocean.js`, `oddities.js`, `jellies.js`, …). A pack is an ES module
whose default export is an array of species. To add an animal, append an object to a pack; to add
a pack, import it in `index.js`. Nothing else needs to change.

Everything is drawn procedurally from these numbers, so no image files are needed. All values are
optional except the identity fields: anything left out falls back to the defaults listed here.

## Identity (all forms)

| field    | meaning |
|----------|---------|
| `id`     | unique kebab-case id, e.g. `'clown-anemonefish'` (never change it once published: saved tanks refer to it) |
| `name`   | common name |
| `sci`    | scientific name (binomial) |
| `group`  | catalog shelf: `'freshwater'`, `'reef'`, `'ocean'`, `'jelly'` |
| `family` | common family name, e.g. `'Damselfish'` |
| `water`  | `'fresh'`, `'salt'` or `'brackish'` |
| `region` | short native range, e.g. `'Indo-Pacific reefs'` |
| `sizeCm` | typical adult total length in cm (rays: disc width; jellies: bell diameter) |
| `form`   | renderer: `'fish'` (default), `'shark'`, `'ray'`, `'eel'`, `'seahorse'`, `'jelly'` |
| `zone`   | preferred depth band: `'top'`, `'mid'` (default), `'bottom'`, `'all'` |
| `social` | `'solo'`, `'pair'`, `'shoal'` (loose group), `'school'` (tight, aligned), `'baitball'` (huge swirling school) |
| `count`  | `[min, max]` default number added at once, e.g. `[8, 14]` for a school, `[1, 1]` for a loner |
| `speed`  | relative cruising speed, 0.2 (sluggish) … 1 (typical) … 2 (very fast) |
| `behavior` | optional override: `'swim'`, `'cruise'` (sharks, never stops), `'bottom'` (forages on the floor, rests), `'hover'` (hangs near decor), `'host'` (stays near an anemone, clownfish), `'glide'` (rays), `'lurk'` (morays), `'burrow'` (garden eels), `'perch'` (seahorses), `'pulse'` (jellies) |
| `fact`   | one short, true, well-known sentence shown on the exhibit placard (no made-up numbers) |

## Form `fish` (and `shark`)

The side-view body is built from a profile. Units are **body lengths** (snout to the base of the
tail = 1). `t` runs along the body from the tail base (`0`) to the snout (`1`). `y` on a pattern is
relative to the local body height: `-1` = top edge, `0` = centre line, `1` = bottom edge.

### `body`

| field     | default | meaning |
|-----------|---------|---------|
| `depth`   | 0.35 | maximum body height ÷ length (neon tetra 0.27, clownfish 0.42, angelfish 0.75, discus 0.95, shark 0.2) |
| `peak`    | 0.55 | where the body is tallest along `t` |
| `nose`    | 0.5  | head shape: 0 = sharp point, 1 = blunt / round |
| `peduncle`| 0.22 | height of the tail stalk relative to `depth` (tuna 0.08, goldfish 0.35) |
| `taper`   | 0.6  | how quickly the rear half fills out: 0 = full almost to the tail, 1.5 = long slim rear |
| `back`    | 1    | scale of the upper half of the profile (1.3 = high back) |
| `belly`   | 1    | scale of the lower half (0.6 = flat belly for bottom dwellers) |
| `noseY`   | 0.15 | snout height: positive = below the centre line, negative = above |
| `hump`    | 0    | forehead hump (0 … 1), e.g. humphead wrasse 0.6 |
| `snout`   | 0    | extra tube snout length beyond the head (longnose butterflyfish 0.18) |
| `eye`     | 0.05 | eye radius (in body lengths) |
| `eyeT`    | 0.86 | eye position along `t` |
| `eyeY`    | -0.25 | eye height (relative y) |
| `mouth`   | `'terminal'` | `'terminal'`, `'up'`, `'down'` |
| `scales`  | 0.5  | strength of the scale texture, 0 = smooth (sharks, catfish) |
| `gills`   | 0    | number of gill slits to draw (sharks: 5) |
| `alpha`   | 1    | body opacity (glass catfish 0.35) |
| `skeleton`| false| draw the spine and ribs through a transparent body |
| `barbels` | 0    | number of whiskers at the mouth (catfish, loaches) |

### `colors`

`back` (dorsal colour), `side` (flank), `belly`, `fin` (default for all fins), `finEdge` (thin
fin margin), `eye` (iris). Hex strings only (`'#ff8800'`).

### Fins

Fin heights `h` and lengths are in body lengths. `from`/`to` are `t` positions (`from` < `to`).
Every fin may also take `color`, `edge` (margin colour), `alpha` (opacity, default 0.85).

| fin | fields |
|-----|--------|
| `dorsal`  | `{ from, to, h, shape, ext }` — `ext` = how far the rear tip trails past `from` |
| `dorsal2` | second dorsal, same fields (sharks, gobies, tuna) |
| `anal`    | `{ from, to, h, shape, ext }` hangs below the body |
| `pelvic`  | `{ at, len, thread }` — `thread: true` for long feelers (gouramis, angelfish) |
| `pectoral`| `{ len, style }` — style `'normal'`, `'fan'` (lionfish, huge feathery), `'wing'` (sharks, large and stiff) |
| `adipose` | `true` for a small fleshy fin before the tail (tetras, catfish, salmon) |

Dorsal/anal `shape`: `'round'`, `'pointed'`, `'sail'` (very tall), `'trailing'` (swept back into a
long tip), `'spiny'` (notched spiny front), `'spines'` (separate long venomous spines, lionfish),
`'low'` (long and low, e.g. along an eel-like body), `'tri'` (shark).

### `tail`

`{ type, size, spread, color, edge, spots }`

- `type`: `'forked'`, `'lunate'` (crescent: tuna, tangs), `'truncate'` (square), `'rounded'`,
  `'lyre'` (forked with long filaments), `'veil'` (long flowing: betta, fancy goldfish, guppy),
  `'heterocercal'` (shark, long upper lobe), `'pointed'`, `'none'`
- `size`: length relative to the body (default 0.3)
- `spread`: height of the fin, 1 = normal
- `edge`: colour of the outer margin (yellow-tipped tails etc.)
- `spots`: colour of small spots on the tail (guppies)

### `pattern` — a list of layers painted on the body, in order

| type | fields | example |
|------|--------|---------|
| `split` | `at, color, soft=0.06, side='tail'\|'head', slant=0` | royal gramma: purple front, yellow rear |
| `band` | `at, w, color, edge, edgeW, curve, y0=-1, y1=1` | clownfish white bands with black edges; `curve` bows the band toward the head |
| `bars` | `count, from, to, w, color, alpha=1, y0=-1, y1=1` | tiger barb, convict cichlid |
| `stripe` | `y, w (fraction of body height), from, to, color, alpha=1, glow=false` | neon tetra blue line (`glow: true`) |
| `spots` | `count, r, rVar=0.3, color, from=0, to=1, y0=-1, y1=1, alpha=1, seed, grid=false, ring` | boxfish, panda corydoras |
| `patch` | `t, y, rx, ry, rot (degrees), color, alpha=1, soft=0` | blotches, shoulder marks, the blue tang's black palette |
| `eyespot` | `t, y, r, color, ring` | false eye near the tail |
| `maze` | `color, w, density=1, seed, alpha=1` | mandarinfish swirls |
| `lines` | `angle (deg), gap, w, color, from, to, y0, y1, alpha` | Picasso triggerfish diagonal lines |
| `reticulate` | `color, cell, w, alpha` | net / honeycomb pattern |
| `rim` | `color, w, side='top'\|'bottom'\|'both'` | coloured outline along back or belly |
| `gradient` | `colors: [a, b], dir='h'\|'v', alpha` | `h` runs tail → head |

`r`, `w`, `rx`, `ry`, `gap`, `cell` are in body lengths.

### Form `shark`

Same fields as `fish`. Defaults change to: `scales: 0`, `gills: 5`, small dark eye,
`pectoral.style: 'wing'`, `tail.type: 'heterocercal'`, behaviour `'cruise'`. Set `body.head:
'hammer'` for hammerheads.

## Form `ray` (seen from above at an angle, wings flap)

```js
ray: { shape: 'diamond' | 'round' | 'manta' | 'eagle' | 'cownose', span: 1.4, tail: 1.2 },
colors: { top, belly, edge, eye },
pattern: [ { type: 'spots', count, r, color, ring, seed }, { type: 'patch', u, v, rx, ry, color } ]
```
`span` = wing span ÷ disc length, `tail` = tail length ÷ disc length. Pattern positions use
`u` (0 = tail end of the disc, 1 = nose) and `v` (-1 … 1 across the wings).

## Form `eel`

```js
eel: { thick: 0.06, fin: 0.5, wave: 1 },
colors: { back, belly, fin, eye },
pattern: [ { type: 'spots', count, r, color, seed }, { type: 'bands', count, w, color } ]
```

## Form `seahorse`

```js
horse: { type: 'seahorse' | 'leafy' | 'weedy' },
colors: { body, belly, fin, leaf, eye },
pattern: [ { type: 'spots', count, r, color, seed }, { type: 'bands', count, color } ]
```

## Form `jelly`

```js
jelly: {
  bell: 'dome' | 'flat' | 'tall' | 'saucer' | 'comb',
  bellH: 0.6,                                   // bell height ÷ width
  tentacles: { n: 24, len: 3, w: 1, color },    // len in bell widths
  arms: { n: 4, len: 1.5, color, frill: 0.6 },  // oral arms
  gonads: 'moon' | 'none' | 'cross',
  stripes: { n: 16, color },                     // radial stripes on the bell
  spots: { n: 30, color },
},
colors: { bell, rim, inner, glow }               // glow = light it gives off in dark tanks
```

## Example

```js
{
  id: 'clown-anemonefish', name: 'Clown Anemonefish', sci: 'Amphiprion ocellaris',
  group: 'reef', family: 'Damselfish', water: 'salt', region: 'Eastern Indian Ocean & W. Pacific',
  sizeCm: 11, zone: 'mid', social: 'pair', count: [2, 2], speed: 0.7, behavior: 'host',
  body: { depth: 0.42, peak: 0.55, nose: 0.75, peduncle: 0.3, eye: 0.06 },
  colors: { back: '#e0560f', side: '#f2741c', belly: '#f79a4a', fin: '#f2741c', finEdge: '#111111', eye: '#e8781a' },
  dorsal: { from: 0.18, to: 0.72, h: 0.16, shape: 'spiny', ext: 0.06 },
  anal: { from: 0.18, to: 0.42, h: 0.14, shape: 'round', ext: 0.05 },
  pelvic: { at: 0.6, len: 0.12 }, pectoral: { len: 0.15 },
  tail: { type: 'rounded', size: 0.26, edge: '#111111' },
  pattern: [
    { type: 'band', at: 0.83, w: 0.07, color: '#ffffff', edge: '#111111', edgeW: 0.012, curve: 0.03 },
    { type: 'band', at: 0.52, w: 0.09, color: '#ffffff', edge: '#111111', edgeW: 0.012, curve: 0.05 },
    { type: 'band', at: 0.08, w: 0.05, color: '#ffffff', edge: '#111111', edgeW: 0.012 },
  ],
  fact: 'Every clownfish is born male; the dominant fish in a group becomes female.',
}
```
