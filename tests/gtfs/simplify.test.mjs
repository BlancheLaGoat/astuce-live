import { simplify } from '../../scripts/gtfs/simplify.mjs';

test('collinear points collapse to endpoints', () =>
  expect(simplify([[1, 49], [1.0005, 49], [1.001, 49]], 3)).toEqual([[1, 49], [1.001, 49]]));

test('keeps a 50 m detour', () => {
  const pts = [[1, 49], [1.0005, 49.00045], [1.001, 49]];
  expect(simplify(pts, 3)).toEqual(pts);
});

test('returns input when < 3 points', () =>
  expect(simplify([[1, 49], [2, 49]], 3)).toEqual([[1, 49], [2, 49]]));
