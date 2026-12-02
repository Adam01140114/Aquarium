// Shader add-ons layered onto Three's standard material:
//   caustics – rippling sunlight projected from the surface onto everything
//   bend     – swimming motion (fish body wave, eel wave, ray wing flaps)
//   sway     – plants, kelp and anemones moving in the current
// Each animal owns its material (cheap: textures and the compiled program are shared), because
// Three only re-uploads a standard material's uniforms when the material changes between draws.

import * as THREE from 'three';

export const shared = {
  uCausticTex: { value: null },
  uCaus: { value: new THREE.Vector4(0.6, 0, 0.5, 2) }, // intensity, time, scale (1/m), surface height
  uCausColor: { value: new THREE.Color(1, 1, 1) },
  uTime: { value: 0 },
};

const CAUSTIC_VERT_DECL = 'varying vec3 vCWPos;\nvarying vec3 vCWNormal;';
const CAUSTIC_VERT = `#ifdef USE_INSTANCING
  vCWPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  vCWNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
#else
  vCWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vCWNormal = normalize(mat3(modelMatrix) * objectNormal);
#endif`;
const CAUSTIC_FRAG = `
uniform sampler2D uCausticTex; uniform vec4 uCaus; uniform vec3 uCausColor;
varying vec3 vCWPos; varying vec3 vCWNormal;
float causticAt(vec3 p, vec3 n) {
  vec2 uv = p.xz * uCaus.z + p.y * 0.05;
  float t = uCaus.y;
  float a = texture2D(uCausticTex, uv + vec2(t * 0.021, t * 0.013)).r;
  float b = texture2D(uCausticTex, uv * 0.79 + vec2(-t * 0.016, t * 0.019) + 0.37).r;
  float c = min(a, b) * 1.7 + a * b * 0.6;
  float up = clamp(n.y * 0.8 + 0.2, 0.0, 1.0);
  float depth = clamp(1.0 - (uCaus.w - p.y) / (uCaus.w * 1.4), 0.2, 1.0);
  return c * up * depth;
}`;

const BEND = {
  // fish: wave travels head → tail, growing toward the tail fin (local x: head = +0.5)
  fish: `{ float bx = clamp(0.5 - transformed.x, 0.0, 1.9);
    transformed.z += sin(uBend.x - bx * uBend.z) * uBend.y * (0.012 + 0.19 * bx * bx); }`,
  // eels: long undulation along the whole body
  eel: `{ float bx = clamp(0.5 - transformed.x, 0.0, 1.0);
    transformed.z += sin(uBend.x - bx * 9.0) * uBend.y * 0.04 * (0.25 + bx * 1.5); }`,
  // rays: wings bend up and down; tail whips side to side (local z = across the span, uBend.z = half span)
  ray: `{ float az = abs(transformed.z) / uBend.z;
    transformed.y += sin(uBend.x) * uBend.y * pow(az, 1.8) * uBend.z * 0.42;
    transformed.x -= sin(uBend.x) * uBend.y * az * az * 0.05;
    float tb = clamp(-0.5 - transformed.x, 0.0, 4.0);
    transformed.z += sin(uBend.x * 0.7 - tb * 4.0) * 0.035 * tb; }`,
  // big schools drawn as one instanced batch: each fish's phase/amplitude comes from an attribute
  inst: `{ float bx = clamp(0.5 - transformed.x, 0.0, 1.9);
    transformed.z += sin(aBend.x - bx * 5.5) * aBend.y * (0.012 + 0.19 * bx * bx); }`,
  // seahorses / dragons: gentle flutter only
  horse: `{ transformed.z += sin(uBend.x * 0.6 + transformed.y * 3.0) * 0.01; }`,
};

const SWAY = `{ float hh = clamp(transformed.y / uSway.w, 0.0, 1.6);
#ifdef USE_INSTANCING
  vec4 wpo = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
#else
  vec4 wpo = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
#endif
  float ph = wpo.x * 1.7 + wpo.z * 1.3 + transformed.x * 3.0 + transformed.z * 2.0;
  float s = sin(uTime * uSway.z + ph) * 0.7 + sin(uTime * uSway.z * 0.43 + ph * 1.9) * 0.3;
  float k = uSway.y * hh * hh;
  transformed.x += s * k;
  transformed.z += cos(uTime * uSway.z * 0.8 + ph) * k * 0.6; }`;

/**
 * Adds effects to a MeshStandardMaterial.
 * @param opts.bend  'fish' | 'eel' | 'ray' | 'horse' | null — reads `material.userData.bend` (Vector4: phase, amp, k, extra)
 * @param opts.sway  {amp, freq, height} in local units, or null
 */
export function enhance(mat, { caustics = true, bend = null, sway = null } = {}) {
  if (bend && bend !== 'inst') mat.userData.bend = { value: new THREE.Vector4(0, 0, 5, 0) };
  if (sway) mat.userData.sway = { value: new THREE.Vector4(0, sway.amp, sway.freq ?? 0.8, sway.height ?? 1) };
  const key = `aq-c${caustics ? 1 : 0}-b${bend || 0}-s${sway ? 1 : 0}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh) => {
    let v = sh.vertexShader, f = sh.fragmentShader;
    const decl = [], begin = [], after = [];
    if (caustics) {
      Object.assign(sh.uniforms, { uCausticTex: shared.uCausticTex, uCaus: shared.uCaus, uCausColor: shared.uCausColor });
      decl.push(CAUSTIC_VERT_DECL); after.push(CAUSTIC_VERT);
      f = f.replace('#include <common>', '#include <common>\n' + CAUSTIC_FRAG);
      f = f.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * uCausColor * causticAt(vCWPos, vCWNormal) * uCaus.x;\n#include <opaque_fragment>');
    }
    if (bend === 'inst') { decl.push('attribute vec2 aBend;'); begin.push(BEND.inst); }
    else if (bend) { sh.uniforms.uBend = mat.userData.bend; decl.push('uniform vec4 uBend;'); begin.push(BEND[bend]); }
    if (sway) { sh.uniforms.uSway = mat.userData.sway; sh.uniforms.uTime = shared.uTime; decl.push('uniform vec4 uSway; uniform float uTime;'); begin.push(SWAY); }
    v = v.replace('#include <common>', '#include <common>\n' + decl.join('\n'));
    v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + begin.join('\n'));
    v = v.replace('#include <project_vertex>', '#include <project_vertex>\n' + after.join('\n'));
    sh.vertexShader = v;
    sh.fragmentShader = f;
  };
  return mat;
}
