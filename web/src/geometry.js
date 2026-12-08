// Polyline helpers on [lon, lat] coordinates, distances in metres (local equirectangular).
const KY = 110540;
const kx = (lat) => Math.cos((lat * Math.PI) / 180) * 111320;

export function metres(a, b) {
  const k = kx((a[1] + b[1]) / 2);
  return Math.hypot((b[0] - a[0]) * k, (b[1] - a[1]) * KY);
}

export function prepareLine(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + metres(coords[i - 1], coords[i]));
  return { coords, cum, length: cum[cum.length - 1] ?? 0 };
}

// Projects pt on every segment; without hint keeps the nearest, with hint keeps, among
// projections within maxOffset, the one closest along the line to hintD (going back costs 3×).
function projectAll(line, pt, hintD, maxOffset = 50) {
  const { coords, cum } = line;
  const k = kx(pt[1]);
  let best = { d: 0, offset: Infinity };
  let bestHinted = null, bestCost = Infinity;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i], b = coords[i + 1];
    const ax = (a[0] - pt[0]) * k, ay = (a[1] - pt[1]) * KY;
    const dx = (b[0] - a[0]) * k, dy = (b[1] - a[1]) * KY;
    const len2 = dx * dx + dy * dy;
    let t = len2 ? -(ax * dx + ay * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const off = Math.hypot(ax + t * dx, ay + t * dy);
    const d = cum[i] + t * (cum[i + 1] - cum[i]);
    if (off < best.offset) best = { d, offset: off };
    if (hintD != null && off <= maxOffset) {
      const cost = d >= hintD ? d - hintD : (hintD - d) * 3;
      if (cost < bestCost) { bestCost = cost; bestHinted = { d, offset: off }; }
    }
  }
  return bestHinted ?? best;
}

export function projectNear(line, pt, hintD) {
  if (line.coords.length < 2) return { d: 0, offset: line.coords.length ? metres(line.coords[0], pt) : Infinity };
  return projectAll(line, pt, hintD);
}

export function bearingOf(a, b) {
  const k = kx((a[1] + b[1]) / 2);
  const deg = (Math.atan2((b[0] - a[0]) * k, (b[1] - a[1]) * KY) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function pointAt(line, d) {
  const { coords, cum, length } = line;
  if (coords.length < 2) return { pt: coords[0], bearing: 0 };
  d = Math.max(0, Math.min(length, d));
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const a = coords[lo], b = coords[hi];
  const seg = cum[hi] - cum[lo];
  const t = seg ? (d - cum[lo]) / seg : 0;
  return { pt: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], bearing: bearingOf(a, b) };
}
