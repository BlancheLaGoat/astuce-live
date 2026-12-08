import { readFileSync } from 'node:fs';

test('assetlinks.json delegates the site to the Android app', () => {
  const links = JSON.parse(readFileSync(new URL('../../web/public/.well-known/assetlinks.json', import.meta.url), 'utf8'));
  expect(links).toHaveLength(1);
  expect(links[0].relation).toEqual(['delegate_permission/common.handle_all_urls']);
  expect(links[0].target.namespace).toBe('android_app');
  expect(links[0].target.package_name).toBe('io.github.blanchelagoat.astucelive');
  expect(links[0].target.sha256_cert_fingerprints).toHaveLength(1);
  expect(links[0].target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
});
