import { prepareLine, projectNear, pointAt } from '../../web/src/geometry.js';

const straight = prepareLine([[1, 49], [1.01, 49]]);

test('prepareLine: 0.01° lon at 49°N ≈ 730 m (±5)', () => {
  expect(Math.abs(straight.length - 730)).toBeLessThan(5);
  expect(straight.cum).toHaveLength(2);
});

test('pointAt clamps and interpolates midpoint', () => {
  expect(pointAt(straight, -50).pt).toEqual([1, 49]);
  expect(pointAt(straight, 1e6).pt).toEqual([1.01, 49]);
  const mid = pointAt(straight, straight.length / 2);
  expect(mid.pt[0]).toBeCloseTo(1.005, 6);
  expect(mid.bearing).toBeCloseTo(90, 0);
});

test('projectNear on straight line gives d and offset', () => {
  const p = projectNear(straight, [1.005, 49.0001]);
  expect(p.d).toBeCloseTo(straight.length / 2, 0);
  expect(p.offset).toBeCloseTo(11.05, 0);
});

test('projectNear on U-shape uses hint to stay on outbound leg', () => {
  const u = prepareLine([[1, 49], [1.01, 49], [1.01, 49.0001], [1, 49.0001]]);
  const pt = [1.002, 49.00006]; // 6.6 m from outbound, 4.4 m from return leg
  expect(projectNear(u, pt).d).toBeGreaterThan(1000);      // global nearest = return leg
  expect(projectNear(u, pt, 100).d).toBeCloseTo(146, -1);  // hint keeps outbound
});
