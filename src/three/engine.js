// The 3D scene: renderer, water, light, sand, surface, particles, bubbles, bloom and the camera.
// Camera modes:
//   gallery – standing at the front glass of the tank, with a slow drift (drag to look around)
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
import { causticTexture, substrateTexture, shaftTexture, dotTexture, bubbleTexture } from './textures.js';
import { World3D } from './sim3d.js';
import { buildDecor, disposeDecor } from './decor3d.js';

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
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 400);
    this.clock = 0;

    shared.uCausticTex.value = causticTexture();
    this.shaftTex = shaftTexture();

    // lights
    this.hemi = new THREE.HemisphereLight(0xbfe8ff, 0x3a3020, 1.1);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.fill = new THREE.DirectionalLight(0x88bbff, 0.35);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.fill);

    // sky (water column seen in every direction)
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
      uniforms: { uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() }, uLight: { value: new THREE.Color() }, uSun: { value: 1 } },
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
    }));
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);

    // sand
    this.floorMat = enhance(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), { caustics: true });
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 120, 120), this.floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    // surface from below
    this.surface = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uTex: shared.uCausticTex, uLight: { value: new THREE.Color() }, uT: { value: 0 }, uScale: { value: 1 }, uStrength: { value: 1 }, uCam: { value: new THREE.Vector3() }, uFade: { value: 0.1 } },
      vertexShader: SURF_VERT, fragmentShader: SURF_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    }));
    this.surface.rotation.x = Math.PI / 2;
    this.scene.add(this.surface);

    this.shafts = [];
    this.world = new World3D(this.scene);
    this.decor = null;
    this.particles = null;
    this.bubbles = { list: [], points: null };

    // post-processing
    this.composer = new EffectComposer(r);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.35, 0.6, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    // camera rig
    this.rig = { mode: 'gallery', target: null, az: 0, el: 0, userAz: 0, userEl: 0, zoom: 1, idle: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 40, blend: 1 };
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
    if (this.state) this.configure(this.state);
  }

  /** Tank dimensions follow the screen so the front glass fills the view exactly. */
  computeDims(state) {
    const W = Math.max(0.3, state.tank.widthM);
    const aspect = this.camera.aspect || 16 / 9;
    const vf = THREE.MathUtils.degToRad(40);
    const H = W / aspect;
    const D = W * 0.6;
    const camDist = (H / 2) / Math.tan(vf / 2);
    return { W, H, D, camDist };
  }

  // ── configuration ──────────────────────────────────────────────────────

  /** Full rebuild: look, light shafts, particles, decor and animals. */
  configure(state) {
    this.configureLook(state);
    this.buildShafts();
    this.buildParticles();
    this.rebuildDecor();
    this.world.sync(state);
  }

  /** Water colour, fog, light, sand and surface — cheap enough to run while a colour picker is dragged. */
  configureLook(state) {
    this.state = state;
    const T = THEMES[state.theme];
    const wtr = state.water || {};
    const P = this.palette = { top: wtr.top || T.waterTop, mid: wtr.mid || T.waterMid, bottom: wtr.bottom || T.waterBottom, light: wtr.light || T.light };
    const d = this.dims = this.computeDims(state);
    this.world.setDims(d);
    this.theme = T;

    // fog & sky
    const fogColor = new THREE.Color(P.mid); // matches the water colour at the horizon, so distance melts away
    const fa = clamp(T.fogAmount * 0.95 + 0.15, 0.2, 0.92);
    this.fogDensityBase = Math.sqrt(-Math.log(1 - fa)) / (d.camDist + d.D);
    this.scene.fog = new THREE.FogExp2(fogColor, this.fogDensityBase);
    const su = this.sky.material.uniforms;
    su.uTop.value.set(P.top); su.uMid.value.set(P.mid); su.uBottom.value.set(P.bottom); su.uLight.value.set(P.light);
    this.sky.scale.setScalar(d.camDist * 40);
    this.camera.far = d.camDist * 60;
    this.camera.updateProjectionMatrix();

    // lights
    const L = state.light;
    this.sun.color.set(P.light);
    this.hemi.color.set(mix(P.light, P.top, 0.5));
    this.hemi.groundColor.set(shade(mix(state.substrate.color || T.sand, P.bottom, 0.5), -0.4));
    this.sun.position.set(d.W * 0.15, d.H * 3, d.D * 0.6);
    this.sun.target.position.set(0, 0, 0);
    const sc = this.sun.shadow.camera;
    sc.left = -d.W * 0.8; sc.right = d.W * 0.8; sc.top = d.D * 1.2; sc.bottom = -d.D * 1.2; sc.near = 0.01; sc.far = d.H * 6;
    sc.updateProjectionMatrix();
    this.fill.position.set(-d.W, d.H * 0.5, d.D * 2);

    // sand
    const sub = state.substrate.type;
    this.floor.visible = sub !== 'none';
    if (this.floor.visible) {
      const span = Math.max(d.W, d.D) * 8;
      this.floor.scale.set(span, span, 1);
      this.floor.position.set(0, 0, -d.D * 0.5);
      const tex = substrateTexture(sub);
      tex.repeat.set(span / Math.max(0.25, d.W * 0.22), span / Math.max(0.25, d.W * 0.22));
      this.floorMat.map?.dispose();
      this.floorMat.map = tex;
      this.floorMat.color.set(state.substrate.color || (sub === 'sand' ? T.sand : SAND[sub]));
      this.floorMat.needsUpdate = true;
      // gentle dunes
      const pos = this.floor.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) * span, y = pos.getY(i) * span;
        pos.setZ(i, (Math.sin(x / d.W * 5.1) * Math.cos(y / d.W * 3.7) + Math.sin(x / d.W * 11 + y / d.W * 7) * 0.4) * d.H * 0.006 / span);
      }
      pos.needsUpdate = true;
      this.floor.geometry.computeVertexNormals();
    }

    // surface
    this.surface.scale.set(d.W * 10, d.D * 10, 1);
    this.surface.position.set(0, d.H, -d.D * 0.5);
    const sm = this.surface.material.uniforms;
    sm.uLight.value.set(P.light);
    sm.uScale.value = 1 / Math.max(0.3, d.W * 0.18);
    sm.uFade.value = 1.2 / d.W;

    // caustics on everything
    shared.uCaus.value.set(0, 0, 1 / Math.max(0.12, d.W * 0.11), d.H);
    shared.uCausColor.value.set(P.light);
    for (const s of this.shafts) s.mesh.material.uniforms.uColor.value.set(P.light);
    if (this.particles) this.particles.material.color.set(mix(P.light, '#ffffff', 0.4));
  }

  buildShafts() {
    for (const s of this.shafts) { this.scene.remove(s.mesh); s.mesh.material.dispose(); }
    this.shafts = [];
    const d = this.dims;
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, -0.5, 0);
    for (let i = 0; i < 11; i++) {
      const m = new THREE.ShaderMaterial({
        uniforms: { uTex: { value: this.shaftTex }, uColor: { value: new THREE.Color(this.palette.light) }, uOpacity: { value: 0.2 } },
        vertexShader: SHAFT_VERT, fragmentShader: SHAFT_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      });
      const mesh = new THREE.Mesh(geo, m);
      const s = { mesh, x: rand(-0.55, 0.55) * d.W, z: rand(-0.5, 0.45) * d.D, w: d.W * rand(0.05, 0.13), len: d.H * rand(1.0, 1.25), tilt: rand(-0.22, -0.08), ph: rand(0, TAU), sp: rand(0.04, 0.1) };
      mesh.renderOrder = 5;
      this.scene.add(mesh);
      this.shafts.push(s);
    }
  }

  buildParticles() {
    if (this.particles) { this.scene.remove(this.particles); this.particles.geometry.dispose(); this.particles.material.dispose(); }
    const d = this.dims;
    const n = Math.round(1400 * clamp(this.state.light.particles, 0, 1.6));
    const pos = new Float32Array(Math.max(1, n) * 3);
    this.pdata = [];
    for (let i = 0; i < n; i++) {
      const p = { x: rand(-0.7, 0.7) * d.W, y: rand(0, d.H), z: rand(-0.6, 0.6) * d.D + d.D * 0.1, vy: rand(0.004, 0.02) * d.H, ph: rand(0, TAU) };
      this.pdata.push(p);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.dotTex ||= dotTexture();
    this.particles = new THREE.Points(geo, new THREE.PointsMaterial({ size: d.W * 0.0035, map: this.dotTex, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(mix(this.palette.light, '#ffffff', 0.4)), sizeAttenuation: true }));
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);
    // bubbles
    if (this.bubbles.points) { this.scene.remove(this.bubbles.points); this.bubbles.points.geometry.dispose(); }
    const bgeo = new THREE.BufferGeometry();
    bgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(600 * 3), 3));
    bgeo.setDrawRange(0, 0);
    this.bubbleTex ||= bubbleTexture();
    this.bubbles = { list: [], points: new THREE.Points(bgeo, new THREE.PointsMaterial({ size: d.W * 0.007, map: this.bubbleTex, transparent: true, opacity: 0.8, depthWrite: false, sizeAttenuation: true })) };
    this.bubbles.points.frustumCulled = false;
    this.scene.add(this.bubbles.points);
  }

  rebuildDecor() {
    if (this.decor) { this.scene.remove(this.decor.group); disposeDecor(this.decor); }
    this.decor = buildDecor(this.state, this.dims, (z) => this.world.xLim(z));
    this.scene.add(this.decor.group);
    this.world.setDecorInfo(this.decor);
  }

  /** After dragging a piece, refresh what the animals know about rocks, hosts and perches. */
  refreshDecorInfo() {
    const d = this.decor;
    const info = { rocks: [], hosts: [], perches: [], bubbleSources: [] };
    for (const r of d.items) {
      const p = r.object.position;
      const it = r.item;
      const kind = it.type;
      if (kind === 'rock' || kind === 'liverock') info.rocks.push({ x: p.x, y: p.y + r.h * 0.4, z: p.z, r: Math.max(r.w * 0.42, r.h * 0.6), top: p.y + r.h });
      if (kind === 'anemone') info.hosts.push({ x: p.x, y: p.y + r.h * 0.85, z: p.z });
      if (['vallisneria', 'seagrass', 'seafan', 'kelp', 'stemplant', 'swordplant', 'javafern', 'carpet'].includes(kind)) info.perches.push({ x: p.x, y: p.y + r.h * 0.6, z: p.z });
      if (kind === 'airstone') info.bubbleSources.push({ x: p.x, y: p.y + r.h, z: p.z });
    }
    Object.assign(d, info);
    this.world.setDecorInfo(d);
  }

  // ── per frame ──────────────────────────────────────────────────────────

  update(dt, { brightness = 1, glow = 0 } = {}) {
    this.clock += dt;
    const t = this.clock, d = this.dims, L = this.state.light;
    shared.uTime.value = t;
    shared.uCaus.value.x = L.caustics * 0.75 * brightness;
    shared.uCaus.value.y = t;

    this.world.update(dt);
    this.world.syncObjects(glow);
    this.updateCamera(dt);

    // light
    this.sun.intensity = 2.3 * brightness;
    this.hemi.intensity = 1.05 * (0.4 + 0.6 * brightness);
    this.renderer.toneMappingExposure = 0.75 + 0.35 * brightness;
    this.sky.position.copy(this.camera.position);
    this.sky.material.uniforms.uSun.value = brightness * L.surface;
    const sm = this.surface.material.uniforms;
    sm.uT.value = t; sm.uStrength.value = L.surface * 0.9 * brightness; sm.uCam.value.copy(this.camera.position);

    // shafts face the camera
    const cam = this.camera.position;
    for (const s of this.shafts) {
      const breathe = 0.55 + 0.45 * Math.sin(t * s.sp * 6 + s.ph);
      s.mesh.material.uniforms.uOpacity.value = L.rays * 0.16 * breathe * brightness;
      const x = s.x + Math.sin(t * s.sp + s.ph) * d.W * 0.03;
      s.mesh.position.set(x, d.H * 1.01, s.z);
      s.mesh.scale.set(s.w, s.len, 1);
      s.mesh.rotation.set(0, Math.atan2(cam.x - x, cam.z - s.z), s.tilt);
    }

    // drifting particles
    if (this.particles) {
      const arr = this.particles.geometry.attributes.position.array;
      for (let i = 0; i < this.pdata.length; i++) {
        const p = this.pdata[i];
        p.y -= p.vy * dt;
        if (p.y < 0) { p.y = d.H; p.x = rand(-0.7, 0.7) * d.W; }
        arr[i * 3] = p.x + Math.sin(t * 0.3 + p.ph) * d.W * 0.01;
        arr[i * 3 + 1] = p.y;
        arr[i * 3 + 2] = p.z + Math.cos(t * 0.23 + p.ph) * d.W * 0.008;
      }
      this.particles.geometry.attributes.position.needsUpdate = true;
      this.particles.material.opacity = 0.35 * brightness + 0.1;
    }

    // bubbles from air stones
    const B = this.bubbles;
    for (const src of this.decor?.bubbleSources || []) {
      src.acc = (src.acc || 0) + dt * 14 * L.bubbles;
      while (src.acc > 1 && B.list.length < 600) {
        src.acc -= 1;
        B.list.push({ x: src.x + rand(-1, 1) * d.W * 0.003, y: src.y, z: src.z + rand(-1, 1) * d.W * 0.003, vy: 0, wob: rand(0, TAU), s: rand(0.5, 1.4) });
      }
    }
    const barr = B.points.geometry.attributes.position.array;
    let n = 0;
    for (let i = B.list.length - 1; i >= 0; i--) {
      const b = B.list[i];
      b.vy = Math.min(b.vy + d.H * 0.6 * dt, d.H * (0.12 + b.s * 0.08));
      b.y += b.vy * dt;
      b.wob += dt * 8;
      if (b.y > d.H) { B.list.splice(i, 1); continue; }
    }
    for (const b of B.list) { barr[n * 3] = b.x + Math.sin(b.wob) * d.W * 0.002; barr[n * 3 + 1] = b.y; barr[n * 3 + 2] = b.z; n++; }
    B.points.geometry.setDrawRange(0, n);
    B.points.geometry.attributes.position.needsUpdate = true;

    // corals fluoresce a little under blue light
    for (const m of this.decor?.corals || []) { m.emissive.setRGB(0.35, 0.55, 1); m.emissiveIntensity = glow * 0.06; }

    this.bloom.strength = 0.18 + glow * 0.75;
  }

  render() {
    if (this.state.display.quality === 'low') this.renderer.render(this.scene, this.camera);
    else this.composer.render();
  }

  // ── camera ─────────────────────────────────────────────────────────────

  galleryPose(out, look) {
    const d = this.dims, R = this.rig;
    const az = Math.sin(this.clock * 0.023) * 0.06 + Math.sin(this.clock * 0.009 + 1) * 0.04 + R.userAz;
    const el = Math.sin(this.clock * 0.017) * 0.015 + R.userEl;
    const dist = (d.camDist + d.D / 2) * R.zoom;
    look.set(0, d.H * 0.47, d.D * 0.0);
    out.set(Math.sin(az) * dist, d.H * 0.5 + Math.sin(el) * dist, Math.cos(az) * dist);
  }

  updateCamera(dt) {
    const R = this.rig, cam = this.camera, d = this.dims;
    const pos = new THREE.Vector3(), look = new THREE.Vector3();
    let fov = 40, near = d.camDist * 0.01;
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
        look.copy(pos).addScaledVector(fwd, d.W * 0.5);
        fov = 72;
        near = Math.max(0.0005, e.L * 0.04);
        e.obj.group.visible = false;
      } else {
        const zoom = R.chaseZoom || 1;
        pos.copy(base).addScaledVector(h, -e.L * 2.4 * zoom).addScaledVector(up, e.L * 0.75 * zoom);
        look.copy(base).addScaledVector(h, e.L * 1.2);
        fov = 58;
        near = Math.max(0.001, e.L * 0.05);
        e.obj.group.visible = true;
      }
      pos.y = Math.max(pos.y, d.H * 0.006);
    } else {
      if (R.mode !== 'gallery') this.exitRide();
      this.galleryPose(pos, look);
      R.userAz *= Math.exp(-dt * (R.idle > 12 ? 0.25 : 0));
      R.userEl *= Math.exp(-dt * (R.idle > 12 ? 0.25 : 0));
      R.idle += dt;
    }
    // smooth transitions: quick when following, slow and cinematic when switching
    R.blend = Math.min(1, R.blend + dt * 0.6);
    const k = 1 - Math.exp(-dt * (R.mode === 'gallery' ? 2.2 : 3 + R.blend * 9));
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
    // thinner fog when riding (we're close to everything)
    // denser haze when riding: the open water beyond the reef fades away like the real thing
    this.scene.fog.density += (this.fogDensityBase * (R.mode === 'gallery' ? 1 : 1.9) - this.scene.fog.density) * Math.min(1, dt * 2);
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
      const dist = ray.distanceToPoint(p);
      const along = p.clone().sub(ray.origin).dot(ray.direction);
      const tol = Math.max(e.L * 0.9, along * 0.025);
      if (along > 0 && dist < tol && along < bd) { bd = along; best = e; }
    }
    return best;
  }

  pickDecor(clientX, clientY) {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const hit = this.raycaster.intersectObjects(this.decor.group.children, false)[0];
    return hit ? this.decor.items.find((r) => r.object === hit.object) : null;
  }

  floorPoint(clientX, clientY, y = 0) {
    this.raycaster.setFromCamera(this.ndc(clientX, clientY), this.camera);
    const p = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null;
  }

  /** Converts a floor position back to the item's (x, z) fractions. */
  itemCoords(X, Z) {
    const z = clamp(0.5 - Z / (this.dims.D * 0.92), 0, 1);
    const Zc = (0.5 - z) * this.dims.D * 0.92;
    const L = this.world.xLim(Zc);
    return { x: clamp((X + L) / (2 * L), -0.05, 1.05), z, Z: Zc };
  }

  /** A good animal to feature: in view, not too far, reasonably large on screen. */
  feature(excludeId) {
    const cam = this.camera, v = new THREE.Vector3();
    const ok = [];
    for (const e of this.world.entities) {
      if (e.sp.id === excludeId || !e.obj.group.visible) continue;
      v.set(e.x, e.y, e.z);
      const dist = v.distanceTo(cam.position);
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

void lerp;
