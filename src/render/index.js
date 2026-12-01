// Renderer registry: maps a species `form` to its drawing code, caches sprites, draws thumbnails.
// To add a new kind of animal, write a renderer module and register it in FORMS.

import { buildFishSprite, drawFishTail, drawFishPectoral, fishExtent } from './fish.js';
import { drawRay, rayColors, rayExtent, rayLengthCm } from './ray.js';
import { drawEel, eelColors, eelExtent } from './eel.js';
import { drawHorse, horseColors, horseExtent } from './seahorse.js';
import { drawJelly, drawJellyGlow, jellyColors, jellyExtent } from './jelly.js';
import { hashStr } from '../util.js';

export const FORMS = {
  fish: { extent: fishExtent, lengthCm: (sp) => sp.sizeCm, sprite: true },
  shark: { extent: fishExtent, lengthCm: (sp) => sp.sizeCm, sprite: true },
  ray: { extent: rayExtent, lengthCm: rayLengthCm, colors: rayColors },
  eel: { extent: eelExtent, lengthCm: (sp) => sp.sizeCm, colors: eelColors },
  seahorse: { extent: horseExtent, lengthCm: (sp) => sp.sizeCm, colors: horseColors },
  jelly: { extent: jellyExtent, lengthCm: (sp) => sp.sizeCm, colors: jellyColors },
};

export const formOf = (sp) => (FORMS[sp.form] ? sp.form : 'fish');

/** Caches fish sprites per species × fog level × resolution bucket, and fogged colour sets for live forms. */
export class SpriteCache {
  constructor() { this.map = new Map(); this.cols = new Map(); this.budget = 0; }
  clear() { this.map.clear(); this.cols.clear(); }
  /** Allow building at most `n` new sprites this frame (keeps start-up smooth). */
  frame(n = 6) { this.budget = n; }
  fish(sp, k, level, fog) {
    const kq = Math.pow(2, Math.ceil(Math.log2(Math.max(8, k)) * 3) / 3);
    const key = `${sp.id}|${level}|${kq.toFixed(1)}`;
    let s = this.map.get(key);
    if (!s) {
      if (this.budget <= 0) {
        // fall back to any existing sprite of this species while we wait
        for (const [kk, v] of this.map) if (kk.startsWith(sp.id + '|' + level + '|')) return v;
        for (const [kk, v] of this.map) if (kk.startsWith(sp.id + '|')) return v;
      }
      this.budget--;
      s = buildFishSprite(sp, kq, fog);
      this.map.set(key, s);
    }
    return s;
  }
  colors(sp, form, level, fog) {
    const key = `${sp.id}|${level}`;
    let c = this.cols.get(key);
    if (!c) { c = FORMS[form].colors(sp, fog); this.cols.set(key, c); }
    return c;
  }
}

/**
 * Draws one animal. `e` carries screen-space state set by the simulation:
 * sx, sy (px), px (px per body length), flipX (-1..1, includes foreshortening), pitch (rad),
 * phase, amp, detail (0..2), fogLevel, and form-specific fields (pulse, drag, show, gape, glow).
 */
export function drawEntity(ctx, e, view) {
  const sp = e.sp, form = e.form;
  const fog = view.fog(e.fogLevel);
  ctx.save();
  ctx.translate(e.sx, e.sy);
  ctx.rotate(e.pitch);
  if (form === 'jelly') {
    ctx.scale(e.px, e.px);
    const cols = view.sprites.colors(sp, form, e.fogLevel, fog);
    ctx.globalAlpha = e.alpha ?? 1;
    drawJelly(ctx, sp, cols, e.t, e.pulse, e.drag, e.detail, e.seed);
  } else {
    const fx = e.flipX;
    ctx.scale(fx * e.px, e.px);
    if (FORMS[form].sprite) {
      const spr = view.sprites.fish(sp, e.px * 1.05, e.fogLevel, fog);
      drawFishTail(ctx, sp, spr.live, e.phase, e.amp, e.detail, e.px);
      ctx.drawImage(spr.canvas, -spr.ox / spr.k, -spr.oy / spr.k, spr.canvas.width / spr.k, spr.canvas.height / spr.k);
      drawFishPectoral(ctx, sp, spr.live, e.phase, e.detail);
    } else {
      const cols = view.sprites.colors(sp, form, e.fogLevel, fog);
      if (form === 'ray') drawRay(ctx, sp, cols, e.phase, e.detail, fog);
      else if (form === 'eel') drawEel(ctx, sp, cols, e.phase, e.detail, fog, e.show ?? 1, e.gape ?? 0);
      else if (form === 'seahorse') drawHorse(ctx, sp, cols, e.phase, e.detail, fog);
    }
  }
  ctx.restore();
}

/** Additive light from glowing animals (jellies). */
export function drawEntityGlow(ctx, e, view, strength) {
  if (e.form !== 'jelly') return;
  const cols = view.sprites.colors(e.sp, 'jelly', e.fogLevel, view.fog(e.fogLevel));
  ctx.save();
  ctx.translate(e.sx, e.sy);
  ctx.rotate(e.pitch);
  ctx.scale(e.px, e.px);
  drawJellyGlow(ctx, e.sp, cols, e.pulse, strength * (1 - e.fogLevel * 0.12));
  ctx.restore();
}

/** Static portrait of a species, fitted into a canvas (catalog cards, editor preview). */
export function drawThumb(canvas, sp, { t = 1.2, pad = 0.08, dpr = window.devicePixelRatio || 1, phase = 0.9 } = {}) {
  const form = formOf(sp);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const ex = FORMS[form].extent(sp);
  const w = ex.x1 - ex.x0, h = ex.y1 - ex.y0;
  const W = canvas.width * (1 - pad * 2), H = canvas.height * (1 - pad * 2);
  const px = Math.min(W / w, H / h);
  const cx = canvas.width / 2 - ((ex.x0 + ex.x1) / 2) * px;
  const cy = canvas.height / 2 - ((ex.y0 + ex.y1) / 2) * px;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(px, px);
  if (FORMS[form].sprite) {
    const spr = buildFishSprite(sp, px * 1.1);
    drawFishTail(ctx, sp, spr.live, phase, 0.25, 2, px);
    ctx.drawImage(spr.canvas, -spr.ox / spr.k, -spr.oy / spr.k, spr.canvas.width / spr.k, spr.canvas.height / spr.k);
    drawFishPectoral(ctx, sp, spr.live, phase, 2);
  } else {
    const cols = FORMS[form].colors(sp, null);
    if (form === 'ray') drawRay(ctx, sp, cols, phase, 2, null);
    else if (form === 'eel') drawEel(ctx, sp, cols, phase, 2, null, 1, 0);
    else if (form === 'seahorse') drawHorse(ctx, sp, cols, phase, 2, null);
    else if (form === 'jelly') {
      drawJellyGlow(ctx, sp, cols, 0.4, 0.5);
      drawJelly(ctx, sp, cols, t, 0.4, { x: 0, y: 0 }, 2, hashStr(sp.id));
    }
  }
  ctx.restore();
  void dpr;
}
