import { readApkVersion, apkUpdateNeeded } from '../../web/src/apkUpdate.js';

const mem = (init = {}) => { const d = { ...init }; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = String(v); }, d }; };

test('readApkVersion stores the version given by the APK start URL', () => {
  const s = mem();
  expect(readApkVersion('?apk=2', s)).toBe(2);
  expect(s.d['astuce.apk']).toBe('2');
});

test('readApkVersion falls back to the stored version on later navigations', () =>
  expect(readApkVersion('', mem({ 'astuce.apk': '1' }))).toBe(1));

test('readApkVersion: not launched from the APK → null', () => {
  expect(readApkVersion('', mem())).toBeNull();
  expect(readApkVersion('?apk=abc', mem())).toBeNull();
});

test('apkUpdateNeeded only for an older installed APK', () => {
  expect(apkUpdateNeeded(1, { version: 2 })).toBe(true);
  expect(apkUpdateNeeded(2, { version: 2 })).toBe(false);
  expect(apkUpdateNeeded(null, { version: 2 })).toBe(false);
});
