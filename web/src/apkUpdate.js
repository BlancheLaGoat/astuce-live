import { el } from './dom.js';

const KEY = 'astuce.apk';

/** Latest Android shell. Bump `version` (= twa-manifest appVersionCode) when a new APK is released. */
export const LATEST_APK = {
  version: 1,
  url: 'https://github.com/BlancheLaGoat/astuce-live/releases/latest/download/astuce-live.apk',
};

/** APK versionCode from the start URL (?apk=N), remembered for later navigations; null outside the APK. */
export function readApkVersion(search = location.search, storage = localStorage) {
  const fromUrl = Number.parseInt(new URLSearchParams(search).get('apk'), 10);
  if (Number.isInteger(fromUrl) && fromUrl > 0) {
    storage.setItem(KEY, String(fromUrl));
    return fromUrl;
  }
  const stored = Number.parseInt(storage.getItem(KEY), 10);
  return Number.isInteger(stored) && stored > 0 ? stored : null;
}

export const apkUpdateNeeded = (installed, latest = LATEST_APK) => installed != null && installed < latest.version;

export function showApkUpdateBanner() {
  if (!apkUpdateNeeded(readApkVersion())) return;
  const banner = el('div', { class: 'apk-update' },
    el('span', {}, 'Nouvelle version de l’appli disponible'),
    el('a', { href: LATEST_APK.url, target: '_blank', rel: 'noopener' }, 'Télécharger'),
    el('button', { class: 'icon', 'aria-label': 'Fermer', onclick: () => banner.remove() }, '✕'));
  document.body.append(banner);
}
