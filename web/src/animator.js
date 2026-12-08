import { projectNear, pointAt, metres, bearingOf } from './geometry.js';

const MAX_OFFSET = 50;   // m: farther than this from the shape → not snapped
const BACK_TOLERANCE = 20; // m: backward jitter tolerated without moving back
const TELEPORT = 1000;   // m

/** Keeps per-vehicle animation state; frame(now) returns a GeoJSON FeatureCollection. */
export class Animator {
  constructor({ durationMs = 20000 } = {}) {
    this.duration = durationMs;
    this.states = new Map();
  }

  update(items, nowMs) {
    const seen = new Set();
    for (const item of items) {
      seen.add(item.id);
      const target = [item.lon, item.lat];
      const s = this.states.get(item.id);
      const line = item.line ?? null;

      if (!s) {
        const p = line ? projectNear(line, target) : null;
        const snapped = p && p.offset <= MAX_OFFSET;
        this.states.set(item.id, {
          item, line, dTarget: snapped ? p.d : null, t0: nowMs,
          anim: snapped ? { type: 'line', from: p.d, to: p.d } : { type: 'pt', from: target, to: target },
          pt: snapped ? pointAt(line, p.d).pt : target, bearing: item.bearing ?? 0,
        });
        continue;
      }

      const current = this.#position(s, nowMs);
      s.item = item;
      s.t0 = nowMs;
      if (line && line === s.line && s.dTarget != null) {
        const curD = s.anim.type === 'line' ? current.d : s.dTarget;
        const p = projectNear(line, target, curD);
        if (p.offset <= MAX_OFFSET && p.d >= curD - BACK_TOLERANCE) {
          s.anim = { type: 'line', from: curD, to: Math.max(p.d, curD) };
          s.dTarget = s.anim.to;
          continue;
        }
      }
      // Fallback: straight interpolation or teleport.
      const p = line ? projectNear(line, target) : null;
      s.line = line;
      s.dTarget = p && p.offset <= MAX_OFFSET ? p.d : null;
      s.anim = metres(current.pt, target) < TELEPORT
        ? { type: 'pt', from: current.pt, to: target }
        : { type: 'pt', from: target, to: target };
    }
    for (const id of this.states.keys()) if (!seen.has(id)) this.states.delete(id);
  }

  #position(s, nowMs) {
    const t = Math.max(0, Math.min(1, (nowMs - s.t0) / this.duration));
    if (s.anim.type === 'line') {
      const d = s.anim.from + (s.anim.to - s.anim.from) * t;
      const { pt, bearing } = pointAt(s.line, d);
      return { pt, d, bearing };
    }
    const { from, to } = s.anim;
    const pt = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    const moving = from[0] !== to[0] || from[1] !== to[1];
    return { pt, bearing: moving ? bearingOf(from, to) : s.item.bearing ?? s.bearing };
  }

  frame(nowMs) {
    const features = [];
    for (const [id, s] of this.states) {
      const { pt, bearing } = this.#position(s, nowMs);
      s.pt = pt;
      s.bearing = bearing;
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: pt },
        properties: { id, color: s.item.color, label: s.item.label, bearing } });
    }
    return { type: 'FeatureCollection', features };
  }

  get(id) {
    const s = this.states.get(id);
    return s && { id, pt: s.pt, item: s.item };
  }
}
