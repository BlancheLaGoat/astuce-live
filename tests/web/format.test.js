import { minutesUntil, occupancyLabel, ageLabel, isStale, dataTimeMs } from '../../web/src/format.js';

test('minutesUntil: under 60 s → proche', () => expect(minutesUntil(1000, 970_000)).toBe('proche'));
test('minutesUntil: floors minutes', () => expect(minutesUntil(1300, 1_000_000)).toBe('5 min'));
test('minutesUntil: just passed → proche', () => expect(minutesUntil(990, 1_000_000)).toBe('proche'));
test('occupancyLabel known code', () => expect(occupancyLabel('FULL')).toBe('Complet'));
test('occupancyLabel unknown → null', () => { expect(occupancyLabel('X')).toBeNull(); expect(occupancyLabel(null)).toBeNull(); });
test('ageLabel seconds', () => expect(ageLabel(100, 112_000)).toBe('il y a 12 s'));
test('ageLabel minutes', () => expect(ageLabel(100, 100_000 + 185_000)).toBe('il y a 3 min'));
test('isStale after 120 s', () => { expect(isStale(0, 120_001)).toBe(true); expect(isStale(0, 120_000)).toBe(false); });
test('dataTimeMs uses the older of fetch time and feed timestamp', () => {
  expect(dataTimeMs({ fetchedAt: 1_000_000, feedTs: 500 })).toBe(500_000);
  expect(dataTimeMs({ fetchedAt: 1_000_000, feedTs: 2000 })).toBe(1_000_000);
  expect(dataTimeMs({ fetchedAt: 1_000_000 })).toBe(1_000_000);
});
