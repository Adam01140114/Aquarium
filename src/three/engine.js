// The 3D scene: renderer, water, light, seabed, surface, particles, bloom and the camera.
// Camera modes:
//   gallery – a slow cinematic glide over the reef (drag to look around, scroll to change height)
//   ride    – inside a fish: its point of view
//   chase   – just behind and above a fish

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { THEMES } from '../themes.js';
import { mix, shade, clamp, lerp, rand, TAU } from '../util.js';
import { shared, enhance } from './shaders.js';
import { causticTexture, substrateTexture, shaftTexture, dotTexture } from './textures.js';
import { World3D } from './sim3d.js';
import { WORLDS, worldOf, makeGround, buildWorld as buildReef } from './worldgen.js';

const SAND = { sand: '#d9c59c', aragonite: '#ece6d8', gravel: '#8d8476', pebbles: '#9a8c7a', black: '#2c2d31' };

const SKY_VERT = `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAG = `
uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom; uniform vec3 uLight; uniform float uSun;
varying vec3 vDir;
void main() {
  float y = vDir.y;
  vec3 c = mix(uBottom, uMid, smoothstep(-0.6, -0.02, y));
  c = mix(c, uTop, smoothstep(0.05, 0.75, y));
  c += uLight * pow(max(y, 0.0), 6.0) * 0.35 * uSun;
  gl_FragColor = vec4(c, 1.0);
}`;
const SURF_VERT = `varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const SURF_FRAG = `
uniform sampler2D uTex; uniform vec3 uLight; uniform float uT; uniform float uScale; uniform float uStrength; uniform vec3 uCam; uniform float uFade;
varying vec3 vW;
void main() {
  vec2 uv = vW.xz * uScale;
  float a = texture2D(uTex, uv + vec2(uT * 0.018, uT * 0.011)).r;
  float b = texture2D(uTex, uv * 1.37 - vec2(uT * 0.013, -uT * 0.017)).r;
  float d = length(vW.xz - uCam.xz);
  float fade = exp(-d * uFade);
  float k = (0.18 + (a + b) * 0.55) * fade * uStrength;
  gl_FragColor = vec4(uLight * k, 1.0);
}`;
const SHAFT_VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SHAFT_FRAG = `uniform sampler2D uTex; uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
void main() { float a = texture2D(uTex, vec2(vUv.x, 1.0 - vUv.y)).a; gl_FragColor = vec4(uColor * a * uOpacity, 1.0); }`;

export class Engine {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 200);
    this.clock = 0;

    shared.uCausticTex.value = causticTexture();
    this.shaftTex = shaftTexture();

    // lights: sunlight from above, sky/sand bounce, a cool fill
    this.hemi = new THREE.HemisphereLight(0xbfe8ff, 0x3a3020, 1.1);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.fill = new THREE.DirectionalLight(0x88bbff, 0.35);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.fill);

    // the water itself, seen in every direction
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
      uniforms: { uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() }, uLight: { value: new THREE.Color() }, uSun: { value: 1 } },
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
    }));
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);

    // seabed
    this.floorMat = enhance(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), { caustics: true });
    this.floor = new THREE.Mesh(new THREE.BufferGeometry(), this.floorMat);
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    // the surface, from below
    this.surface = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uTex: shared.uCausticTex, uLight: { value: new THREE.Color() }, uT: { value: 0 }, uScale: { value: 1 }, uStrength: { value: 1 }, uCam: { value: new THREE.Vector3() }, uFade: { value: 0.1 } },
      vertexShader: SURF_VERT, fragmentShader: SURF_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    }));
    this.surface.rotation.x = Math.PI / 2;
    this.scene.add(this.surface);

    this.shafts = [];
    this.world = new World3D(this.scene);
    this.reef = null;
    this.worldKey = '';
    this.particles = null;

    // post-processing
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.6, 0.85);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    // camera rig
    this.rig = {
      mode: 'gallery', target: null, userAz: 0, userEl: 0, zoom: 1, idle: 0, blend: 1, fov: 55,
      pos: new THREE.Vector3(), look: new THREE.Vector3(),
      cruise: { x: 0, z: 22, y: 6, heading: Math.PI / 2, turn: 0 },
    };
    this.raycaster = new THREE.Raycaster();
    this.size = { w: 1, h: 1 };
  }

  // ── sizing ─────────────────────────────────────────────────────────────

  resize(w, h, pixelRatio) {
    this.size = { w, h };
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ── configuration ──────────────────────────────────────────────────────

  /** Full rebuild: look, world (terrain + reef), light shafts, particles and animals. */
  configure(state) {
    this.configureLook(state);
    this.buildWorld();
    this.buildShafts();
    this.buildParticles();
    this.world.sync(state);
  }

  /** Water colour, fog, light and sand colour — cheap enough to run while a colour picker is dragged. */
  configureLook(state) {
    this.state = state;
    const T = THEMES[state.theme];
    const wtr = state.water || {};
    const P = this.palette = { top: wtr.top || T.waterTop, mid: wtr.mid || T.waterMid, bottom: wtr.bottom || T.waterBottom, light: wtr.light || T.light };
    const type = this.type = worldOf(state);
    const Wd = WORLDS[type];
    const vis = Wd.vis * lerp(1.2, 0.72, clamp(T.fogAmount, 0, 1)) * (state.world?.clarity ?? 1);
    const d = this.dims = { W: Wd.size, H: Wd.H, R: Wd.R, vis };
    this.theme = T;

    // fog & water colour: things fade into the open water at the edge of visibility
    this.scene.fog = new THREE.FogExp2(new THREE.Color(P.mid), Math.sqrt(-Math.log(1 - 0.93)) / vis);
    const su = this.sky.material.uniforms;
    su.uTop.value.set(P.top); su.uMid.value.set(P.mid); su.uBottom.value.set(P.bottom); su.uLight.value.set(P.light);
    this.sky.scale.setScalar(vis * 1.25);
    this.camera.far = vis * 1.35; // anything further is lost in the blue anyway, so skip drawing it
    this.camera.updateProjectionMatrix();

    this.sun.color.set(P.light);
    this.hemi.color.set(mix(P.light, P.top, 0.5));
    const sandHex = state.substrate.color || (state.substrate.type === 'sand' || !SAND[state.substrate.type] ? T.sand : SAND[state.substrate.type]);
    this.hemi.groundColor.set(shade(mix(sandHex, P.bottom, 0.5), -0.4));
    this.floorMat.color.set(sandHex);

    const sm = this.surface.material.uniforms;
    sm.uLight.value.set(P.light);
    sm.uScale.value = 1 / 3.2;
    sm.uFade.value = 3.6 / vis;
    this.surface.scale.set(vis * 6, vis * 6, 1);
    this.surface.position.y = d.H;

    shared.uCaus.value.set(0, 0, 1 / 2.4, d.H);
    shared.uCausColor.value.set(P.light);
    for (const s of this.shafts) s.mesh.material.uniforms.uColor.value.set(P.light);
    if (this.particles) this.particles.material.color.set(mix(P.light, '#ffffff', 0.4));
    if (this.world) this.world.setWorld(d, this.ground || (() => 0));
  }

  /** Terrain and the whole reef — rebuilt only when the world type, seed, density or seabed changes. */
  buildWorld() {
    const st = this.state, type = this.type;
    const seed = st.world?.seed ?? 1;
    const key = `${type}|${seed}|${st.world?.density ?? 1}|${st.substrate.type}`;
    if (key === this.worldKey) { this.world.setWorld(this.dims, this.ground); return; }
    this.worldKey = key;
    const { ground, mask } = makeGround(type, seed);
    this.ground = ground;
    this.mask = mask;
    // start the glide over a lush part of the reef
    const C = this.rig.cruise;
    let best = -1;
    for (let i = 0; i < 60; i++) {
      const x = rand(-30, 30), z = rand(-5, 35), m = mask(x, z) + mask(x, z - 12);
      if (m > best) { best = m; C.x = x; C.z = z; }
    }
    C.heading = Math.PI / 2; C.y = type === 'ocean' ? this.dims.H * 0.58 : ground(C.x, C.z) + 5;
    this.rig.initialised = false;
    Object.assign(this.world.focus, { x: C.x, y: C.y, z: C.z, fx: 0, fz: -1 }); // animals gather where the glide begins
    this.world.setWorld(this.dims, ground);

    // terrain mesh
    const Wd = WORLDS[type];
    this.floor.visible = Wd.floor && st.substrate.type !== 'none';
    if (this.floor.visible) {
      const span = (Wd.R + Wd.vis) * 2, seg = 220;
      const g = new THREE.PlaneGeometry(span, span, seg, seg);
      g.rotateX(-Math.PI / 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
      g.computeVertexNormals();
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 3, p.getZ(i) / 3); // texture every 3 m
      this.floor.geometry.dispose();
      this.floor.geometry = g;
      this.floorMat.map?.dispose();
      this.floorMat.map = substrateTexture(st.substrate.type === 'none' ? 'sand' : st.substrate.type);
      this.floorMat.needsUpdate = true;
    }

    // reef
    if (this.reef) { this.scene.remove(this.reef.group); for (const m of this.reef.group.children) m.dispose?.(); }
    this.reef = buildReef(type, seed, ground, mask, st.world?.density ?? 1);
    this.scene.add(this.reef.group);
    this.world.setDecorInfo(this.reef);
  }

  buildShafts() {
    for (const s of this.shafts) { this.scene.remove(s.mesh); s.mesh.material.dispose(); }
    this.shafts = [];
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, -0.5, 0);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.ShaderMaterial({
        uniforms: { uTex: { value: this.shaftTex }, uColor: { value: new THREE.Color(this.palette.light) }, uOpacity: { value: 0.2 } },
        vertexShader: SHAFT_VERT, fragmentShader: SHAFT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      });
      const mesh = new THREE.Mesh(geo, m);
      mesh.renderOrder = 5;
      this.scene.add(mesh);
      this.shafts.push({ mesh, x: 0, z: 0, placed: false, w: rand(1.5, 4.5), tilt: rand(-0.22, -0.08), ph: rand(0, TAU), sp: rand(0.04, 0.1) });
    }
  }

  buildParticles() {
    if (this.particles) { this.scene.remove(this.particles); this.particles.geometry.dispose(); this.particles.material.dispose(); }
    const n = Math.round(1800 * clamp(this.state.light.particles, 0, 1.6));
    this.pdata = [];
    const B = this.pbox = 26;
    for (let i = 0; i < n; i++) this.pdata.push({ x: rand(-B, B), y: rand(-B, B), z: rand(-B, B), vy: rand(0.02, 0.08), ph: rand(0, TAU) });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, n) * 3), 3));
    this.dotTex ||= dotTexture();
    this.particles = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.045, map: this.dotTex, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(mix(this.palette.light, '#ffffff', 0.4)), sizeAttenuation: true }));
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
  }

  // ── per frame ──────────────────────────────────────────────────────────

  update(dt, { brightness = 1, glow = 0 } = {}) {
    this.clock += dt;
    const t = this.clock, d = this.dims, L = this.state.light;
    shared.uTime.value = t;
    shared.uCaus.value.x = L.caustics * 0.75 * brightness;
    shared.uCaus.value.y = t;

    // the world is populated around whatever you are looking at
    const f = this.world.focus, tg = this.rig.target;
    if (this.rig.mode !== 'gallery' && tg) { f.x = tg.x; f.y = tg.y; f.z = tg.z; f.fx = Math.cos(tg.yaw); f.fz = -Math.sin(tg.yaw); }
    else { const c = this.rig.cruise; f.x = c.x; f.y = c.y; f.z = c.z; f.fx = Math.cos(c.heading); f.fz = -Math.sin(c.heading); }

    this.world.update(dt);
    this.world.syncObjects(glow);
    this.updateCamera(dt);
    const cam = this.camera.position;

    // sunlight follows you, so shadows stay crisp nearby
    this.sun.intensity = 2.3 * brightness;
    this.hemi.intensity = 1.05 * (0.4 + 0.6 * brightness);
    this.renderer.toneMappingExposure = 0.75 + 0.35 * brightness;
    const sx = Math.round(cam.x), sz = Math.round(cam.z);
    this.sun.position.set(sx + 6, d.H + 30, sz + 10);
    this.sun.target.position.set(sx, 0, sz);
    const sc = this.sun.shadow.camera;
    sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = d.H + 90;
    sc.updateProjectionMatrix();
    this.fill.position.set(cam.x - 20, d.H, cam.z + 30);

    this.sky.position.copy(cam);
    this.sky.material.uniforms.uSun.value = brightness * L.surface;
    this.surface.position.x = cam.x; this.surface.position.z = cam.z;
    const sm = this.surface.material.uniforms;
    sm.uT.value = t; sm.uStrength.value = L.surface * 0.9 * brightness; sm.uCam.value.copy(cam);

    // light shafts stay anchored in the world and are re-planted ahead of you as you move
    const fwdX = f.fx, fwdZ = f.fz;
    for (const s of this.shafts) {
      const dx = s.x - cam.x, dz = s.z - cam.z;
      if (!s.placed || dx * dx + dz * dz > 34 * 34) {
        const a = Math.atan2(fwdZ, fwdX) + rand(-1.2, 1.2), dist = s.placed ? rand(18, 30) : rand(4, 30);
        s.x = cam.x + Math.cos(a) * dist; s.z = cam.z + Math.sin(a) * dist; s.placed = true;
      }
      const breathe = 0.55 + 0.45 * Math.sin(t * s.sp * 6 + s.ph);
      s.mesh.material.uniforms.uOpacity.value = L.rays * 0.13 * breathe * brightness;
      const x = s.x + Math.sin(t * s.sp + s.ph) * 1.2;
      const floor = Math.max(this.ground ? this.ground(x, s.z) : 0, d.H - 45);
      s.mesh.position.set(x, d.H + 0.1, s.z);
      s.mesh.scale.set(s.w, d.H - floor + 0.5, 1);
      s.mesh.rotation.set(0, Math.atan2(cam.x - x, cam.z - s.z), s.tilt);
    }

    // drifting particles wrap around the camera
    if (this.particles) {
      const arr = this.particles.geometry.attributes.position.array, B = this.pbox;
      for (let i = 0; i < this.pdata.length; i++) {
        const p = this.pdata[i];
        p.y -= p.vy * dt;
        let x = p.x - cam.x, y = p.y - cam.y, z = p.z - cam.z;
        if (x > B) p.x -= 2 * B; else if (x < -B) p.x += 2 * B;
        if (y > B) p.y -= 2 * B; else if (y < -B) p.y += 2 * B;
        if (z > B) p.z -= 2 * B; else if (z < -B) p.z += 2 * B;
        arr[i * 3] = p.x + Math.sin(t * 0.3 + p.ph) * 0.2;
        arr[i * 3 + 1] = Math.min(p.y, d.H - 0.1);
        arr[i * 3 + 2] = p.z + Math.cos(t * 0.23 + p.ph) * 0.2;
      }
      this.particles.geometry.attributes.position.needsUpdate = true;
      this.particles.material.opacity = 0.35 * brightness + 0.1;
    }

    // corals fluoresce a little under blue light
    for (const m of this.reef?.corals || []) { m.emissive.setRGB(0.35, 0.55, 1); m.emissiveIntensity = glow * 0.06; }
    this.bloom.strength = 0.16 + glow * 0.75;
  }

  render() {
    if (this.state.display.quality === 'low') this.renderer.render(this.scene, this.camera);
    else this.composer.render();
  }

  // ── camera ─────────────────────────────────────────────────────────────

  /** Default view: a slow, cinematic glide over the reef, like a dive. */
  cruisePose(dt, pos, look) {
    const C = this.rig.cruise, R = this.rig, d = this.dims, type = this.type;
    const glide = this.state.tank.drift !== false;
    const speed = (type === 'river' ? 0.4 : type === 'ocean' ? 1.2 : 0.85) * (glide ? 1 : 0);
    // meander, and turn back toward the middle before reaching the edge of the world
    C.turn += ((Math.sin(this.clock * 0.045) * 0.09 + Math.sin(this.clock * 0.017 + 2) * 0.06) - C.turn) * Math.min(1, dt);
    let turn = C.turn;
    // drift toward the densest coral, peeking left and right ahead
    if (this.mask && type !== 'ocean') {
      const look = (da) => { const a = C.heading + da; return this.mask(C.x + Math.cos(a) * 12, C.z - Math.sin(a) * 12); };
      turn += (look(0.6) - look(-0.6)) * 0.35;
    }
    const edge = Math.max(Math.abs(C.x), Math.abs(C.z)) / (d.R * 0.75);
    if (edge > 1) {
      const toCenter = Math.atan2(C.z, -C.x); // heading pointing back to the origin
      let diff = toCenter - C.heading; while (diff > Math.PI) diff -= TAU; while (diff < -Math.PI) diff += TAU;
      turn += clamp(diff, -1, 1) * 0.25;
    }
    C.heading += turn * dt * (glide ? 1 : 0);
    const fx = Math.cos(C.heading), fz = -Math.sin(C.heading);
    C.x += fx * speed * dt; C.z += fz * speed * dt;
    const g = this.ground || (() => 0);
    const alt = (type === 'river' ? 2.4 : type === 'kelp' ? 7 : 5) * R.zoom;
    let targetY = Math.max(g(C.x, C.z), g(C.x + fx * 5, C.z + fz * 5), g(C.x + fx * 10, C.z + fz * 10) - 1) + alt;
    if (type === 'ocean') targetY = d.H * 0.58;
    targetY = Math.min(targetY, d.H - 1.2);
    C.y += (targetY - C.y) * Math.min(1, dt * 0.6);
    const yaw = C.heading + R.userAz;
    const pitch = (type === 'ocean' ? 0 : -0.2) + R.userEl + Math.sin(this.clock * 0.05) * 0.03;
    pos.set(C.x, C.y, C.z);
    look.set(C.x + Math.cos(yaw) * Math.cos(pitch) * 10, C.y + Math.sin(pitch) * 10, C.z - Math.sin(yaw) * Math.cos(pitch) * 10);
  }

  updateCamera(dt) {
    const R = this.rig, cam = this.camera;
    const pos = new THREE.Vector3(), look = new THREE.Vector3();
    let fov = 55, near = 0.05;
    const e = R.target;
    if (R.mode !== 'gallery' && e && this.world.entities.includes(e)) {
      const h = new THREE.Vector3(Math.cos(e.yaw) * Math.cos(e.pitch), Math.sin(e.pitch), -Math.sin(e.yaw) * Math.cos(e.pitch));
      if (e.form === 'jelly') h.set(0.0001, 1, 0);
      const up = new THREE.Vector3(0, 1, 0);
      const base = new THREE.Vector3(e.x, e.y, e.z);
      if (R.mode === 'ride') {
        const fwd = e.form === 'jelly' ? new THREE.Vector3(0, 0, -1) : h;
        pos.copy(base).addScaledVector(fwd, e.form === 'jelly' ? 0 : e.L * 0.42).addScaledVector(up, e.L * (e.form === 'jelly' ? 0.5 : 0.06));
        pos.y += Math.sin(e.phase) * e.L * 0.006;
        look.copy(pos).addScaledVector(fwd, 10);
        fov = 72;
        near = Math.max(0.005, e.L * 0.04);
        e.obj.group.visible = false;
      } else {
        const zoom = R.chaseZoom || 1;
        pos.copy(base).addScaledVector(h, -e.L * 2.4 * zoom).addScaledVector(up, e.L * 0.75 * zoom);
        look.copy(base).addScaledVector(h, e.L * 1.2);
        fov = 60;
        near = Math.max(0.01, e.L * 0.05);
        e.obj.group.visible = true;
      }
      const floor = this.ground ? this.ground(pos.x, pos.z) : -1e9;
      pos.y = clamp(pos.y, floor + 0.15, this.dims.H - 0.1);
      // keep the glide camera near the rider, so leaving the ride is a gentle hand-over
      Object.assign(R.cruise, { x: e.x, z: e.z, y: e.y, heading: e.yaw });
    } else {
      if (R.mode !== 'gallery') this.exitRide();
      this.cruisePose(dt, pos, look);
      R.idle += dt;
      const relax = R.idle > 10 ? Math.exp(-dt * 0.3) : 1;
      R.userAz *= relax; R.userEl *= relax;
    }
    R.blend = Math.min(1, R.blend + dt * 0.6);
    const k = 1 - Math.exp(-dt * (R.mode === 'gallery' ? 3 : 3 + R.blend * 9));
    if (!R.initialised) { R.pos.copy(pos); R.look.copy(look); R.initialised = true; }
    R.pos.lerp(pos, k);
    R.look.lerp(look, k);
    R.fov += (fov - R.fov) * Math.min(1, dt * 2.5);
    cam.position.copy(R.pos);
    cam.lookAt(R.look);
    if (R.mode === 'ride' && e) cam.rotateZ(-(e.roll || 0) * 0.35);
    cam.fov = R.fov;
    cam.near = near;
    cam.updateProjectionMatrix();
  }

  ride(entity, mode = 'ride') {
    if (this.rig.target && this.rig.target !== entity) this.rig.target.obj.group.visible = true;
    this.rig.target = entity;
    this.rig.mode = mode;
    this.rig.blend = 0;
    this.world.control.entity = entity;
    this.world.control.active = true; // you drive; autopilot is one key (P) away
    this.world.control.for = null;
  }

  exitRide() {
    if (this.rig.target) this.rig.target.obj.group.visible = true;
    this.rig.target = null;
    this.rig.mode = 'gallery';
    this.rig.blend = 0;
    this.world.control.entity = null;
    this.world.control.active = false;
  }

  // ── picking ────────────────────────────────────────────────────────────

  ndc(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  }

  pickAnimal(clientX, clientY) {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    this.raycaster.far = this.dims.vis * 1.2;
    const list = [];
    for (const e of this.world.entities) if (e.obj && !e.obj.proxy && e.obj.group.visible) list.push(...e.obj.pickables);
    for (const b of this.world.batches.values()) { b.body.boundingSphere = null; list.push(b.body); } // schools move: refresh bounds
    const hit = this.raycaster.intersectObjects(list, false)[0];
    if (hit) {
      const b = hit.object.userData.batch;
      const e = b ? b.members[hit.instanceId] : hit.object.userData.entity;
      if (e && e.obj.group.visible) return e;
    }
    // forgiving: nearest animal to the ray within a few body lengths
    let best = null, bd = Infinity;
    const ray = this.raycaster.ray, p = new THREE.Vector3();
    for (const e of this.world.entities) {
      if (!e.obj.group.visible) continue;
      p.set(e.x, e.y, e.z);
      const along = p.clone().sub(ray.origin).dot(ray.direction);
      if (along <= 0 || along > this.dims.vis) continue;
      const dist = ray.distanceToPoint(p);
      const tol = Math.max(e.L * 0.9, along * 0.025);
      if (dist < tol && along < bd) { bd = along; best = e; }
    }
    return best;
  }

  /** A good animal to feature: in view, not too far, reasonably large on screen. */
  feature(excludeId) {
    const cam = this.camera, v = new THREE.Vector3();
    const ok = [];
    for (const e of this.world.entities) {
      if (e.sp.id === excludeId || !e.obj.group.visible) continue;
      v.set(e.x, e.y, e.z);
      const dist = v.distanceTo(cam.position);
      if (dist > this.dims.vis * 0.5) continue;
      v.project(cam);
      if (Math.abs(v.x) > 0.75 || Math.abs(v.y) > 0.7 || v.z > 1) continue;
      const size = e.L / dist / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      if (size < 0.05) continue;
      ok.push(e);
    }
    if (!ok.length) return null;
    const bySp = new Map();
    for (const e of ok) if (!bySp.has(e.sp.id)) bySp.set(e.sp.id, e);
    const arr = [...bySp.values()];
    return arr[Math.floor(Math.random() * arr.length)];
  }
}
