// Open-ocean pelagics, billfish, jacks and coastal flats fishes. Format: see SPECIES.md.
// t runs from the tail base (0) to the snout (1); pattern y: -1 top, 0 centre line, 1 belly.
export default [
  // ───────────────────────────── Mackerels, tunas & wahoo ─────────────────────────────
  {
    id: 'atlantic-mackerel', name: 'Atlantic Mackerel', sci: 'Scomber scombrus',
    group: 'ocean', family: 'Mackerel & tuna', water: 'salt', region: 'North Atlantic & Mediterranean',
    sizeCm: 30, zone: 'mid', social: 'school', count: [12, 24], speed: 1.5,
    body: { depth: 0.2, peak: 0.55, nose: 0.25, peduncle: 0.08, taper: 1, noseY: 0.05,
      eye: 0.045, eyeT: 0.87, eyeY: -0.15, scales: 0.1 },
    colors: { back: '#1f5f6a', side: '#c9d6da', belly: '#f4f6f6', fin: '#5a7078', finEdge: '#2e4248', eye: '#1c1c1c' },
    dorsal: { from: 0.56, to: 0.68, h: 0.07, shape: 'spiny', ext: 0.01 },
    dorsal2: { from: 0.28, to: 0.36, h: 0.06, shape: 'pointed', ext: 0.02 },
    anal: { from: 0.26, to: 0.34, h: 0.05, shape: 'pointed', ext: 0.02 },
    pelvic: { at: 0.62, len: 0.05 },
    pectoral: { len: 0.09 },
    tail: { type: 'forked', size: 0.28, spread: 1.3, color: '#2e4a52' },
    pattern: [
      { type: 'stripe', y: -0.2, w: 0.14, from: 0.05, to: 0.9, color: '#7fb6be', alpha: 0.35 },
      // the dark wavy "tiger" bars across the green-blue back
      { type: 'bars', count: 30, from: 0.04, to: 0.84, w: 0.008, color: '#0f1d24', y0: -1, y1: -0.15 },
      { type: 'lines', angle: 62, gap: 0.03, w: 0.005, color: '#0f1d24', from: 0.04, to: 0.84, y0: -1, y1: -0.3, alpha: 0.45 },
    ],
    fact: 'It has no swim bladder, so it must keep swimming to avoid sinking.',
  },
  {
    id: 'skipjack-tuna', name: 'Skipjack Tuna', sci: 'Katsuwonus pelamis',
    group: 'ocean', family: 'Mackerel & tuna', water: 'salt', region: 'Tropical & warm oceans worldwide',
    sizeCm: 80, zone: 'mid', social: 'school', count: [8, 16], speed: 1.6,
    body: { depth: 0.28, peak: 0.55, nose: 0.3, peduncle: 0.07, taper: 1.05, noseY: 0.1,
      eye: 0.035, eyeT: 0.87, eyeY: -0.2, scales: 0.05 },
    colors: { back: '#1d2350', side: '#9aa6b8', belly: '#eef0f3', fin: '#2a3256', finEdge: '#181e3a', eye: '#1c1c1c' },
    dorsal: { from: 0.55, to: 0.72, h: 0.08, shape: 'spiny', ext: 0.01 },
    dorsal2: { from: 0.38, to: 0.46, h: 0.08, shape: 'pointed', ext: 0.03 },
    anal: { from: 0.33, to: 0.41, h: 0.07, shape: 'pointed', ext: 0.03 },
    pelvic: { at: 0.64, len: 0.05 },
    pectoral: { len: 0.12 },
    tail: { type: 'lunate', size: 0.3, spread: 1.45, color: '#2a3454' },
    pattern: [
      { type: 'stripe', y: -0.35, w: 0.12, from: 0.05, to: 0.9, color: '#4a4a8a', alpha: 0.4 },
      // the dark lengthwise stripes on the silvery lower flanks
      { type: 'stripe', y: 0.22, w: 0.06, from: 0.04, to: 0.72, color: '#3a4258', alpha: 0.8 },
      { type: 'stripe', y: 0.42, w: 0.06, from: 0.05, to: 0.7, color: '#3a4258', alpha: 0.8 },
      { type: 'stripe', y: 0.62, w: 0.06, from: 0.08, to: 0.66, color: '#3a4258', alpha: 0.75 },
      { type: 'stripe', y: 0.8, w: 0.05, from: 0.12, to: 0.6, color: '#3a4258', alpha: 0.65 },
    ],
    fact: 'It is the most commonly caught tuna and the main species used for canned tuna.',
  },
  {
    id: 'wahoo', name: 'Wahoo', sci: 'Acanthocybium solandri',
    group: 'ocean', family: 'Mackerel & tuna', water: 'salt', region: 'Tropical & subtropical oceans worldwide',
    sizeCm: 170, zone: 'mid', social: 'solo', count: [1, 2], speed: 1.8,
    body: { depth: 0.14, peak: 0.5, nose: 0.06, peduncle: 0.12, taper: 0.85, noseY: 0.05,
      eye: 0.025, eyeT: 0.88, eyeY: -0.15, scales: 0.05 },
    colors: { back: '#1c3e6e', side: '#7d9ab8', belly: '#e8edf0', fin: '#1f3558', finEdge: '#122440', eye: '#1c1c1c' },
    dorsal: { from: 0.42, to: 0.78, h: 0.05, shape: 'spiny', ext: 0.01 },
    dorsal2: { from: 0.2, to: 0.3, h: 0.05, shape: 'pointed', ext: 0.02 },
    anal: { from: 0.2, to: 0.3, h: 0.05, shape: 'pointed', ext: 0.02 },
    pelvic: { at: 0.6, len: 0.04 },
    pectoral: { len: 0.07 },
    tail: { type: 'lunate', size: 0.3, spread: 1.4, color: '#1f3558' },
    pattern: [
      // electric cobalt-blue tiger bars
      { type: 'bars', count: 26, from: 0.05, to: 0.82, w: 0.012, color: '#2a54c0', alpha: 0.85, y0: -0.9, y1: 0.5 },
      { type: 'stripe', y: -0.5, w: 0.2, from: 0.05, to: 0.95, color: '#2a8ab0', alpha: 0.3 },
    ],
    fact: 'It is one of the fastest fish in the sea, capable of short bursts of tremendous speed.',
  },

  // ───────────────────────────── Billfish ─────────────────────────────
  {
    id: 'swordfish', name: 'Swordfish', sci: 'Xiphias gladius',
    group: 'ocean', family: 'Swordfish', water: 'salt', region: 'Tropical & temperate oceans worldwide',
    sizeCm: 300, zone: 'mid', social: 'solo', count: [1, 1], speed: 1.6,
    body: { depth: 0.2, peak: 0.6, nose: 0.15, peduncle: 0.08, taper: 1.05, noseY: -0.05, snout: 0.45,
      eye: 0.04, eyeT: 0.88, eyeY: -0.1, scales: 0 },
    colors: { back: '#2a2430', side: '#5d5966', belly: '#d9d6d2', fin: '#2e2834', finEdge: '#1a161e', eye: '#1c2a3a' },
    // tall, rigid sickle-shaped first dorsal close behind the head
    dorsal: { from: 0.66, to: 0.78, h: 0.2, shape: 'pointed', ext: 0.07 },
    dorsal2: { from: 0.05, to: 0.08, h: 0.03, shape: 'pointed', ext: 0.01 },
    anal: { from: 0.2, to: 0.3, h: 0.08, shape: 'pointed', ext: 0.04 },
    // adults have no pelvic fins
    pelvic: { at: 0.6, len: 0 },
    pectoral: { len: 0.18 },
    tail: { type: 'lunate', size: 0.36, spread: 1.55, color: '#2a2430' },
    pattern: [
      { type: 'gradient', colors: ['#3a3040', '#4a4458'], dir: 'h', alpha: 0.3 },
    ],
    fact: 'It uses its long, flat bill to slash at prey rather than to spear it.',
  },
  {
    id: 'blue-marlin', name: 'Blue Marlin', sci: 'Makaira nigricans',
    group: 'ocean', family: 'Billfish', water: 'salt', region: 'Tropical & warm oceans',
    sizeCm: 350, zone: 'top', social: 'solo', count: [1, 1], speed: 1.7,
    body: { depth: 0.2, peak: 0.6, nose: 0.1, peduncle: 0.08, taper: 1, noseY: -0.05, snout: 0.3,
      eye: 0.03, eyeT: 0.88, eyeY: -0.15, scales: 0.05 },
    colors: { back: '#122a5c', side: '#5f82b0', belly: '#eef1f4', fin: '#152d6a', finEdge: '#0c1c44', eye: '#1a1a1a' },
    // tall pointed front lobe that drops quickly to a low fin along the back
    dorsal: { from: 0.32, to: 0.82, h: 0.2, shape: 'pointed', ext: 0.03, color: '#1a3478' },
    dorsal2: { from: 0.05, to: 0.08, h: 0.03, shape: 'pointed', ext: 0.01 },
    anal: { from: 0.18, to: 0.3, h: 0.1, shape: 'pointed', ext: 0.03 },
    pelvic: { at: 0.72, len: 0.18, thread: true },
    pectoral: { len: 0.2 },
    tail: { type: 'lunate', size: 0.38, spread: 1.6, color: '#14285a' },
    pattern: [
      // pale cobalt vertical bars that light up when it hunts
      { type: 'bars', count: 15, from: 0.1, to: 0.8, w: 0.01, color: '#86bcee', alpha: 0.6, y0: -0.8, y1: 0.4 },
    ],
    fact: 'Female blue marlin grow far larger than the males.',
  },

  // ───────────────────────────── Cobia, remora & flying fish ─────────────────────────────
  {
    id: 'cobia', name: 'Cobia', sci: 'Rachycentron canadum',
    group: 'ocean', family: 'Cobia', water: 'salt', region: 'Tropical & warm seas worldwide',
    sizeCm: 150, zone: 'mid', social: 'solo', count: [1, 2], speed: 1.1,
    body: { depth: 0.17, peak: 0.55, nose: 0.55, peduncle: 0.14, taper: 0.85, back: 0.95, belly: 0.9, noseY: 0.1,
      eye: 0.03, eyeT: 0.88, eyeY: -0.2, scales: 0.1 },
    colors: { back: '#3a2f26', side: '#6e6052', belly: '#e8e2d6', fin: '#3a332c', finEdge: '#221c16', eye: '#2a2420' },
    // a row of short, separate spines instead of a first dorsal fin
    dorsal: { from: 0.6, to: 0.74, h: 0.05, shape: 'spines', ext: 0.01 },
    dorsal2: { from: 0.18, to: 0.56, h: 0.1, shape: 'pointed', ext: 0.03 },
    anal: { from: 0.16, to: 0.42, h: 0.07, shape: 'pointed', ext: 0.03 },
    pelvic: { at: 0.66, len: 0.07 },
    pectoral: { len: 0.16 },
    tail: { type: 'lunate', size: 0.3, spread: 1.3, color: '#332a22' },
    pattern: [
      // dark brown band from snout to tail, bordered by pale stripes
      { type: 'stripe', y: -0.4, w: 0.08, from: 0.04, to: 0.9, color: '#c8bfae', alpha: 0.55 },
      { type: 'stripe', y: -0.08, w: 0.2, from: 0.02, to: 0.97, color: '#1e1710' },
      { type: 'stripe', y: 0.28, w: 0.08, from: 0.04, to: 0.88, color: '#d8d0c0', alpha: 0.6 },
    ],
    fact: 'It often follows sharks, rays and sea turtles, picking up scraps from their meals.',
  },
  {
    id: 'common-remora', name: 'Common Remora', sci: 'Remora remora',
    group: 'ocean', family: 'Remoras', water: 'salt', region: 'Tropical & warm oceans worldwide',
    sizeCm: 40, zone: 'mid', social: 'solo', count: [1, 3], speed: 1,
    body: { depth: 0.16, peak: 0.6, nose: 0.55, peduncle: 0.22, taper: 0.6, back: 0.85, noseY: -0.1,
      eye: 0.03, eyeT: 0.88, eyeY: -0.3, mouth: 'up', scales: 0 },
    colors: { back: '#3c3430', side: '#4a413c', belly: '#55504a', fin: '#3a332f', finEdge: '#8a8078', eye: '#1c1c1c' },
    dorsal: { from: 0.08, to: 0.36, h: 0.07, shape: 'round', ext: 0.03 },
    anal: { from: 0.08, to: 0.34, h: 0.06, shape: 'round', ext: 0.03 },
    pelvic: { at: 0.72, len: 0.06 },
    pectoral: { len: 0.1 },
    tail: { type: 'truncate', size: 0.2, color: '#3a332f', edge: '#8a8078' },
    pattern: [
      // the oval sucking disc (a modified first dorsal fin) on top of the head
      { type: 'patch', t: 0.83, y: -0.92, rx: 0.13, ry: 0.035, color: '#6a605a' },
      { type: 'lines', angle: 90, gap: 0.014, w: 0.005, color: '#221c18', from: 0.72, to: 0.95, y0: -1.2, y1: -0.72 },
    ],
    fact: 'Its first dorsal fin has become a sucking disc that lets it hitch rides on sharks, whales and turtles.',
  },
  {
    id: 'atlantic-flying-fish', name: 'Atlantic Flying Fish', sci: 'Cheilopogon melanurus',
    group: 'ocean', family: 'Flying fish', water: 'salt', region: 'Tropical & warm Atlantic',
    sizeCm: 32, zone: 'top', social: 'school', count: [8, 16], speed: 1.4,
    body: { depth: 0.18, peak: 0.55, nose: 0.75, peduncle: 0.2, taper: 0.7, noseY: 0,
      eye: 0.06, eyeT: 0.88, eyeY: -0.15, scales: 0.4 },
    colors: { back: '#1d3a78', side: '#a6b8cc', belly: '#f2f4f6', fin: '#5a6e88', finEdge: '#2a3a58', eye: '#1c1c1c' },
    dorsal: { from: 0.18, to: 0.34, h: 0.07, shape: 'round', ext: 0.03 },
    anal: { from: 0.14, to: 0.28, h: 0.06, shape: 'round', ext: 0.03 },
    // large pelvic fins act as a second pair of wings
    pelvic: { at: 0.42, len: 0.25, color: '#7a8aa0' },
    // the huge wing-like pectoral fins
    pectoral: { len: 0.6, color: '#5a6e88', alpha: 0.7 },
    tail: { type: 'forked', size: 0.32, spread: 1.2, color: '#2a3448' },
    pattern: [
      { type: 'stripe', y: -0.4, w: 0.28, from: 0.02, to: 0.95, color: '#2a4a90', alpha: 0.5 },
    ],
    fact: 'It escapes predators by leaping from the water and gliding long distances on its wing-like fins.',
  },

  // ───────────────────────────── Herring ─────────────────────────────
  {
    id: 'pacific-herring', name: 'Pacific Herring', sci: 'Clupea pallasii',
    group: 'ocean', family: 'Herring', water: 'salt', region: 'North Pacific',
    sizeCm: 25, zone: 'mid', social: 'baitball', count: [150, 300], speed: 1.4,
    body: { depth: 0.22, peak: 0.55, nose: 0.4, peduncle: 0.18, taper: 0.75, noseY: 0,
      eye: 0.055, eyeT: 0.87, eyeY: -0.15, mouth: 'up', scales: 0.6 },
    colors: { back: '#2d5f74', side: '#c8d4da', belly: '#f3f6f7', fin: '#b6c4cc', finEdge: '#7890a0', eye: '#1c1c1c' },
    dorsal: { from: 0.42, to: 0.55, h: 0.08, shape: 'pointed', ext: 0.02, alpha: 0.6 },
    anal: { from: 0.08, to: 0.2, h: 0.03, shape: 'low', ext: 0.01, alpha: 0.6 },
    pelvic: { at: 0.45, len: 0.05 },
    pectoral: { len: 0.1 },
    tail: { type: 'forked', size: 0.28, spread: 1.1, color: '#8aa0ae', alpha: 0.75 },
    pattern: [
      { type: 'stripe', y: -0.5, w: 0.25, from: 0.02, to: 0.95, color: '#3f7a90', alpha: 0.45 },
      { type: 'stripe', y: -0.05, w: 0.1, from: 0.08, to: 0.85, color: '#e8eef2', alpha: 0.5 },
    ],
    fact: 'Herring spawn in huge numbers, coating coastal seaweed and eelgrass with sticky eggs.',
  },

  // ───────────────────────────── Jacks ─────────────────────────────
  {
    id: 'rainbow-runner', name: 'Rainbow Runner', sci: 'Elagatis bipinnulata',
    group: 'ocean', family: 'Jacks', water: 'salt', region: 'Tropical oceans worldwide',
    sizeCm: 90, zone: 'mid', social: 'school', count: [8, 14], speed: 1.5,
    body: { depth: 0.2, peak: 0.55, nose: 0.25, peduncle: 0.08, taper: 0.95, noseY: 0.05,
      eye: 0.035, eyeT: 0.88, eyeY: -0.15, scales: 0.1 },
    colors: { back: '#1f4a7a', side: '#8fb0c4', belly: '#f1f3f2', fin: '#b8b37a', finEdge: '#8a864a', eye: '#1c1c1c' },
    dorsal: { from: 0.56, to: 0.68, h: 0.05, shape: 'spiny', ext: 0.01 },
    dorsal2: { from: 0.12, to: 0.5, h: 0.07, shape: 'pointed', ext: 0.02 },
    anal: { from: 0.12, to: 0.36, h: 0.05, shape: 'pointed', ext: 0.02 },
    pelvic: { at: 0.62, len: 0.05 },
    pectoral: { len: 0.1 },
    tail: { type: 'forked', size: 0.34, spread: 1.4, color: '#c8b850' },
    pattern: [
      // two light-blue stripes with a broad olive-yellow stripe between them
      { type: 'stripe', y: -0.38, w: 0.08, from: 0.02, to: 0.95, color: '#5cc3f0', alpha: 0.9 },
      { type: 'stripe', y: -0.14, w: 0.15, from: 0.02, to: 0.92, color: '#c9c050', alpha: 0.85 },
      { type: 'stripe', y: 0.1, w: 0.08, from: 0.04, to: 0.9, color: '#5cc3f0', alpha: 0.9 },
    ],
    fact: 'Despite its slender, tuna-like shape it belongs to the jack family.',
  },
  {
    id: 'bluefin-trevally', name: 'Bluefin Trevally', sci: 'Caranx melampygus',
    group: 'ocean', family: 'Jacks', water: 'salt', region: 'Indo-Pacific & E. Pacific',
    sizeCm: 80, zone: 'mid', social: 'shoal', count: [2, 5], speed: 1.4,
    body: { depth: 0.33, peak: 0.6, nose: 0.45, peduncle: 0.09, taper: 0.95, noseY: 0.1,
      eye: 0.045, eyeT: 0.86, eyeY: -0.2, scales: 0.25 },
    colors: { back: '#3e5d6e', side: '#b8b7a0', belly: '#e6e6dc', fin: '#2f7fd8', finEdge: '#1d4f9a', eye: '#1a1a1a' },
    dorsal: { from: 0.56, to: 0.66, h: 0.06, shape: 'spiny', ext: 0.01 },
    dorsal2: { from: 0.18, to: 0.52, h: 0.12, shape: 'pointed', ext: 0.04 },
    anal: { from: 0.18, to: 0.46, h: 0.1, shape: 'pointed', ext: 0.03 },
    pelvic: { at: 0.62, len: 0.06 },
    pectoral: { len: 0.25, color: '#c8c890' },
    tail: { type: 'lunate', size: 0.3, spread: 1.35, color: '#2a78d8' },
    pattern: [
      { type: 'gradient', colors: ['#2f6e9a', '#d8d4c0'], dir: 'v', alpha: 0.3 },
      // scattered blue-black spots on the brassy flank
      { type: 'spots', count: 50, r: 0.007, rVar: 0.4, color: '#1d3fa0', from: 0.3, to: 0.95, y0: -0.8, y1: 0.5, alpha: 0.85, seed: 47 },
      // bony scutes along the rear lateral line
      { type: 'stripe', y: 0, w: 0.08, from: 0, to: 0.3, color: '#4a6a88', alpha: 0.7 },
    ],
    fact: 'It often follows hunting moray eels and goatfish to snatch prey they flush out.',
  },
  {
    id: 'greater-amberjack', name: 'Greater Amberjack', sci: 'Seriola dumerili',
    group: 'ocean', family: 'Jacks', water: 'salt', region: 'Warm seas worldwide',
    sizeCm: 150, zone: 'mid', social: 'shoal', count: [2, 5], speed: 1.3,
    body: { depth: 0.27, peak: 0.55, nose: 0.45, peduncle: 0.1, taper: 0.9, noseY: 0.1,
      eye: 0.035, eyeT: 0.88, eyeY: -0.2, scales: 0.15 },
    colors: { back: '#4a5a6c', side: '#b4b6b0', belly: '#ececea', fin: '#6a6a58', finEdge: '#3e3e32', eye: '#1c1c1c' },
    dorsal: { from: 0.62, to: 0.7, h: 0.05, shape: 'spiny', ext: 0.01 },
    dorsal2: { from: 0.15, to: 0.56, h: 0.1, shape: 'pointed', ext: 0.03 },
    anal: { from: 0.15, to: 0.38, h: 0.07, shape: 'pointed', ext: 0.03 },
    pelvic: { at: 0.6, len: 0.07 },
    pectoral: { len: 0.12 },
    tail: { type: 'forked', size: 0.3, spread: 1.25, color: '#6a6040' },
    pattern: [
      // the amber stripe along the side
      { type: 'stripe', y: -0.05, w: 0.12, from: 0.03, to: 0.88, color: '#d0a640', alpha: 0.75 },
      // dark diagonal "nuchal" band from the dorsal fin down through the eye
      { type: 'patch', t: 0.87, y: -0.45, rx: 0.09, ry: 0.018, rot: 35, color: '#3a3326', alpha: 0.8, soft: 0.3 },
    ],
    fact: 'It is named for the amber stripe along its side, and a dark band slants through its eye.',
  },
  {
    id: 'permit', name: 'Permit', sci: 'Trachinotus falcatus',
    group: 'ocean', family: 'Jacks', water: 'salt', region: 'Western Atlantic & Caribbean',
    sizeCm: 90, zone: 'mid', social: 'shoal', count: [2, 4], speed: 1.2,
    body: { depth: 0.55, peak: 0.55, nose: 0.95, peduncle: 0.08, taper: 0.95, noseY: 0.2,
      eye: 0.04, eyeT: 0.86, eyeY: -0.2, scales: 0.1 },
    colors: { back: '#4e5c66', side: '#c8ced2', belly: '#e8eaec', fin: '#3a3e44', finEdge: '#22262a', eye: '#1c1c1c' },
    dorsal: { from: 0.66, to: 0.72, h: 0.03, shape: 'spiny', ext: 0.01 },
    // tall, dark sickle-shaped lobes on the soft dorsal and anal fins
    dorsal2: { from: 0.15, to: 0.56, h: 0.22, shape: 'pointed', ext: 0.05, color: '#30353a' },
    anal: { from: 0.15, to: 0.46, h: 0.2, shape: 'pointed', ext: 0.05, color: '#30353a' },
    pelvic: { at: 0.6, len: 0.07 },
    pectoral: { len: 0.14 },
    tail: { type: 'forked', size: 0.36, spread: 1.45, color: '#3a3e44' },
    pattern: [
      { type: 'gradient', colors: ['#5a6a76', '#e0e4e6'], dir: 'v', alpha: 0.3 },
      { type: 'patch', t: 0.48, y: 0.75, rx: 0.07, ry: 0.06, color: '#c88a40', alpha: 0.5, soft: 0.6 },
    ],
    fact: 'Fly fishers rank it among the hardest fish to catch on shallow tropical flats.',
  },
  {
    id: 'lookdown', name: 'Lookdown', sci: 'Selene vomer',
    group: 'ocean', family: 'Jacks', water: 'salt', region: 'Western Atlantic (Canada to Uruguay)',
    sizeCm: 30, zone: 'mid', social: 'school', count: [6, 10], speed: 0.9,
    // extremely deep, thin body with a near-vertical forehead and a very low mouth
    body: { depth: 0.8, peak: 0.62, nose: 0.05, peduncle: 0.06, taper: 1.2, back: 1.15, belly: 0.85, noseY: 0.55,
      eye: 0.04, eyeT: 0.82, eyeY: 0, scales: 0 },
    colors: { back: '#9fb1bc', side: '#d8e0e4', belly: '#eef1f2', fin: '#c8d0d4', finEdge: '#e8eef0', eye: '#1c1c1c' },
    dorsal: { from: 0.6, to: 0.66, h: 0.04, shape: 'spiny', ext: 0.01 },
    // long filament-like front lobes of the soft dorsal and anal fins
    dorsal2: { from: 0.1, to: 0.56, h: 0.45, shape: 'pointed', ext: 0.1, alpha: 0.7 },
    anal: { from: 0.1, to: 0.48, h: 0.3, shape: 'pointed', ext: 0.08, alpha: 0.7 },
    pelvic: { at: 0.68, len: 0.04 },
    pectoral: { len: 0.2 },
    tail: { type: 'forked', size: 0.3, spread: 1.3, color: '#c0cad0' },
    pattern: [
      { type: 'gradient', colors: ['#c8d4ea', '#e8e0d0'], dir: 'h', alpha: 0.3 },
      { type: 'stripe', y: -0.3, w: 0.3, from: 0.05, to: 0.85, color: '#e6ecf4', alpha: 0.35, glow: true },
    ],
    fact: 'Its steep, flat forehead makes it look as if it is always looking down its nose.',
  },

  // ───────────────────────────── Tarpon & bonefish ─────────────────────────────
  {
    id: 'atlantic-tarpon', name: 'Atlantic Tarpon', sci: 'Megalops atlanticus',
    group: 'ocean', family: 'Tarpons', water: 'salt', region: 'Tropical & subtropical Atlantic',
    sizeCm: 200, zone: 'top', social: 'shoal', count: [2, 4], speed: 1.1,
    body: { depth: 0.27, peak: 0.55, nose: 0.35, peduncle: 0.15, taper: 0.8, noseY: -0.15,
      eye: 0.05, eyeT: 0.86, eyeY: -0.15, mouth: 'up', scales: 1 },
    colors: { back: '#3d5a66', side: '#d6dde0', belly: '#f4f6f6', fin: '#8c9ca4', finEdge: '#4a5a62', eye: '#1c1c1c' },
    // the last dorsal ray is drawn out into a long filament
    dorsal: { from: 0.45, to: 0.58, h: 0.13, shape: 'trailing', ext: 0.16 },
    anal: { from: 0.1, to: 0.25, h: 0.08, shape: 'pointed', ext: 0.04 },
    pelvic: { at: 0.5, len: 0.08 },
    pectoral: { len: 0.13 },
    tail: { type: 'forked', size: 0.36, spread: 1.35, color: '#5a6e78' },
    pattern: [
      { type: 'stripe', y: -0.5, w: 0.3, from: 0.02, to: 0.95, color: '#4f7a86', alpha: 0.35 },
      // the huge, mirror-like scales
      { type: 'reticulate', color: '#9aa8b0', cell: 0.06, w: 0.004, alpha: 0.5 },
    ],
    fact: 'It can gulp air at the surface, which lets it survive in oxygen-poor water.',
  },
  {
    id: 'bonefish', name: 'Bonefish', sci: 'Albula vulpes',
    group: 'ocean', family: 'Bonefishes', water: 'salt', region: 'Tropical W. Atlantic & Caribbean flats',
    sizeCm: 60, zone: 'bottom', social: 'shoal', count: [4, 8], speed: 1.3, behavior: 'bottom',
    body: { depth: 0.22, peak: 0.55, nose: 0.25, peduncle: 0.15, taper: 0.85, noseY: 0.15,
      eye: 0.045, eyeT: 0.86, eyeY: -0.1, mouth: 'down', scales: 0.5 },
    colors: { back: '#5e7076', side: '#d2dade', belly: '#f2f4f4', fin: '#a8b4b8', finEdge: '#4a5a60', eye: '#1c1c1c' },
    dorsal: { from: 0.42, to: 0.58, h: 0.11, shape: 'pointed', ext: 0.02 },
    anal: { from: 0.06, to: 0.14, h: 0.04, shape: 'pointed', ext: 0.02 },
    pelvic: { at: 0.44, len: 0.06 },
    pectoral: { len: 0.1 },
    tail: { type: 'forked', size: 0.32, spread: 1.25, color: '#9aa8ae', edge: '#4a5a60' },
    pattern: [
      // faint dark streaks between the scale rows on the upper flanks
      { type: 'stripe', y: -0.7, w: 0.06, from: 0.03, to: 0.85, color: '#5a6a70', alpha: 0.5 },
      { type: 'stripe', y: -0.45, w: 0.06, from: 0.03, to: 0.85, color: '#5a6a70', alpha: 0.45 },
      { type: 'stripe', y: -0.2, w: 0.06, from: 0.05, to: 0.8, color: '#5a6a70', alpha: 0.35 },
      // dark tip of the overhanging snout
      { type: 'patch', t: 0.99, y: 0.1, rx: 0.025, ry: 0.03, color: '#2a3236' },
    ],
    fact: 'It roots in sand flats for crabs and shrimp, often with its tail breaking the surface.',
  },
];
