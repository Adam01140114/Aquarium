# Aquarium

A living 3D aquarium for a big screen, built with [Three.js](https://threejs.org). Put it
full screen on a TV and it runs on its own: 171 real species (37 of them sharks), sunlight rippling over the sand,
schools and bait balls, sharks cruising past, glowing jellies, and exhibit placards that
introduce the animals one at a time.

**Click any animal to become it.** You steer straight away:

| Control | What it does |
|---------|--------------|
| Click the view, then move the mouse | Steer with the mouse (Esc lets go of the mouse) |
| ← → or A D | Turn |
| ↑ ↓ | Dive / climb |
| W / S | Swim faster / slow to a hover |
| Shift | Sprint |
| Space / C | Rise / sink |
| V (or the 1st / 3rd person buttons) | See through its eyes, or follow from behind (scroll to zoom out) |
| P (or You steer / Autopilot) | Let it swim on its own |
| [ ] or Tab | Hop to another species |
| Esc | Back to the glass |

Big schools (hundreds of fish) are drawn as one instanced batch per species, so tanks like
*Predators of the Deep Blue* — a 600-anchovy bait ball circled by sharks — stay smooth.

## Using it

- Move the mouse or press any key to show the controls; they fade away again for a clean picture.
- **S** opens the settings: animals, aquascape, water and light, tank presets, display.
- **F** full screen · **I** show a placard now · **R** ride a random animal · drag to look around, scroll to zoom.
- **Tank → Copy link** puts the whole tank (and your custom colour variants) in a link, so you
  can set it up on a laptop and open the same tank on the TV.

## How it is built

No build step: plain ES modules, with Three.js vendored in `vendor/three/` so the TV doesn't
need a CDN. Serve the folder with any static server (or GitHub Pages) and open `index.html`.

| Path | What it does |
|------|--------------|
| `src/species/*.js` | Species packs — one plain object per animal (see [`SPECIES.md`](src/species/SPECIES.md)) |
| `src/render/*.js` | 2D painters for each body form. They paint each species' skin (and catalog portraits) |
| `src/three/creatures.js` | Wraps those skins onto 3D bodies: lofted fish, flapping rays, undulating eels, pulsing jellies |
| `src/three/sim3d.js` | Behaviour: schooling, bait balls, cruising, gliding, lurking, burrowing, perching, pulsing, player steering |
| `src/three/decor3d.js` | Sculpted rocks, corals, plants and kelp |
| `src/three/engine.js` | Scene, light, caustics, fog, bloom and the camera (gallery, ride, chase) |
| `src/three/shaders.js` | Caustics, swim-bend and sway shader add-ons for Three's standard material |
| `src/themes.js` | Lighting themes (reef daylight, actinic, blackwater, kelp, moonlight, jelly gallery…) |
| `src/config.js` | Tank presets, decor layouts, saving, share links |
| `src/ui/ui.js` | Settings panel, species catalog, colour-variant editor, placards, riding controls |

### Adding more

- **A new animal:** add an object to a species pack — it shows up in the catalog, gets a 3D body,
  and swims with its behaviour. Check it with `node tools/check-species.mjs` and eyeball it in
  `tools/gallery.html`.
- **A new body form** (octopus, turtle…): add a painter in `src/render/`, register it in
  `src/render/index.js`, and give it a 3D builder in `src/three/creatures.js`.
- **A new decor piece:** add it to `DECOR` in `src/decor.js` and a builder in `src/three/decor3d.js`.
- **A new look or tank:** add a theme to `src/themes.js` or a preset to `PRESETS` in `src/config.js`.
