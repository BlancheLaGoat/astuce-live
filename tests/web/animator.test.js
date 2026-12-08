import { prepareLine } from '../../web/src/geometry.js';
import { Animator } from '../../web/src/animator.js';

const line = prepareLine([[1, 49], [1.01, 49]]); // ≈ 730 m
const v = (lon, lat = 49, extra = {}) => ({ id: 'a', lat, lon, line, color: '#f00', label: 'T2', ...extra });
const lonOf = (an, now) => { an.frame(now); return an.get('a').pt[0]; };

test('Animator: halfway in time = halfway in distance along line', () => {
  const an = new Animator({ durationMs: 20000 });
  an.update([v(1)], 0);
  an.update([v(1.002)], 1000);
  expect(lonOf(an, 1000)).toBeCloseTo(1, 5);
  expect(lonOf(an, 11000)).toBeCloseTo(1.001, 5);
  expect(lonOf(an, 30000)).toBeCloseTo(1.002, 5);
});

test('Animator: small backward jitter does not move vehicle back', () => {
  const an = new Animator({ durationMs: 20000 });
  an.update([v(1.002)], 0);
  an.update([v(1.0019)], 1000); // ≈ 7 m back
  expect(lonOf(an, 30000)).toBeCloseTo(1.002, 5);
});

test('Animator: jump > 1000 m teleports', () => {
  const an = new Animator();
  an.update([v(1, 49, { line: null })], 0);
  an.update([v(1.03, 49, { line: null })], 1000); // ≈ 2.2 km
  expect(lonOf(an, 1000)).toBeCloseTo(1.03, 6);
});

test('Animator: line=null interpolates linearly', () => {
  const an = new Animator({ durationMs: 20000 });
  an.update([v(1, 49, { line: null })], 0);
  an.update([v(1.004, 49, { line: null })], 0);
  expect(lonOf(an, 10000)).toBeCloseTo(1.002, 6);
});

test('Animator: vehicles missing from update are removed', () => {
  const an = new Animator();
  an.update([v(1), { ...v(1.001), id: 'b' }], 0);
  an.update([v(1)], 1000);
  expect(an.get('b')).toBeUndefined();
  expect(an.frame(1000).features.map((f) => f.properties.id)).toEqual(['a']);
});

test('Animator: frame features carry color, label, bearing', () => {
  const an = new Animator();
  an.update([v(1)], 0);
  expect(an.frame(0).features[0]).toMatchObject({ type: 'Feature', geometry: { type: 'Point' }, properties: { id: 'a', color: '#f00', label: 'T2' } });
});
