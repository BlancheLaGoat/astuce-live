# Astuce Live Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PWA perso de suivi en direct du réseau Astuce (Rouen) : carte 3D des véhicules animés le long des tracés, prochains passages par arrêt, favoris, perturbations — hébergée sur Cloudflare Workers.

**Architecture:** Un script Node prétraite le GTFS statique en petits JSON (`web/public/data/`). Un Cloudflare Worker sert le front Vite buildé (static assets) et expose `/api/vehicles`, `/api/departures`, `/api/alerts`, qui relaient les flux GTFS-RT amont, les normalisent et les cachent 20 s. Le front (JS vanilla + MapLibre GL) interroge l'API toutes les 20 s et anime les véhicules.

**Tech Stack:** Node 26, Vite, MapLibre GL, vite-plugin-pwa, Cloudflare Workers (wrangler), gtfs-realtime-bindings, fflate (unzip), csv-parse, vitest.

**Spec:** `docs/superpowers/specs/2026-12-08-astuce-live-design.md`

## Global Constraints

- GTFS statique : `https://gtfs.bus-tracker.fr/astuce-global.zip` ; secours `https://api.mrn.cityway.fr/dataflow/offre-tc/download?provider=ASTUCE&dataFormat=gtfs&dataProfil=ASTUCE`.
- Positions : `https://gtfs.bus-tracker.fr/gtfs-rt/tcar/vehicle-positions.json` (JSON).
- Prochains passages : `https://api.mrn.cityway.fr/dataflow/horaire-tc-tr/download?provider=TCAR&dataFormat=gtfs-rt` (protobuf).
- Alertes : `https://hexatransit.fr/datasets/services_rt/astuce/service_alerts.pb` ; secours `https://gtfs.bus-tracker.fr/gtfs-rt/tcar/service-alerts` (protobuf).
- Couverture v1 : uniquement les identifiants préfixés `TCAR:` (routes, stops, trips).
- Cache côté Worker : 20 s. Polling front : 20 s, suspendu si `document.hidden`.
- Prochains passages : fenêtre maintenant − 30 s → maintenant + 60 min, 20 max.
- Données « périmées » : `fetchedAt` plus vieux que 120 s → l'UI l'affiche.
- Carte : centre `[1.0993, 49.4431]`, zoom 14, pitch 50, style `https://tiles.openfreemap.org/styles/liberty`.
- Favoris : clé localStorage `astuce.favs` (tableau d'IDs de stations).
- Jamais de HTML amont injecté dans le DOM : texte via `textContent` uniquement.
- Langue de l'UI : français.

## Review Focus

1. **Tracé en boucle / aller-retour proche sur la même shape** : la projection doit rester près de la position précédente, pas sauter sur l'autre branche → test `projectNear` en U (Task 4).
2. **Véhicule sans trip ou trip inconnu du GTFS** (haut-le-pied, GTFS pas à jour) : affiché en gris, pas d'erreur → tests `normalizeVehicles` (Task 2) et animator sans ligne (Task 4).
3. **Amont en panne ou 204 vide** : dernier bon résultat avec `stale: true`, sinon 502 JSON → tests (Task 3).
4. **Terminus** : un trajet qui *arrive* à l'arrêt choisi (dernier arrêt, pas de départ) n'est pas un passage → test `departuresForStation` (Task 2).
5. **Alerte au HTML riche** (`<img>`, `&nbsp;`, `<li>`) : texte lisible sans balises ni entités → test `stripHtml` (Task 2).

---

## File Structure

```
package.json, .gitignore, vitest.config.js, vite.config.js, wrangler.jsonc, README.md
scripts/build-gtfs.mjs          CLI : télécharge + écrit web/public/data/*.json
scripts/gtfs/transform.mjs      fonctions pures GTFS → JSON
scripts/gtfs/simplify.mjs       Douglas-Peucker en mètres
worker/index.js                 routage HTTP, assets
worker/cache.js                 cache mémoire 20 s + stale
worker/feeds.js                 fetch + décodage protobuf
worker/normalize.js             vehicles / tripUpdates / departures / alerts / stripHtml
web/index.html, web/src/main.js
web/src/api.js                  fetch /api/* et /data/*
web/src/geometry.js             polylignes : longueur, projection, point à distance
web/src/animator.js             état d'animation des véhicules
web/src/map.js                  carte, couches, 3D, popup
web/src/stopPanel.js            recherche + prochains passages
web/src/favorites.js            favoris
web/src/alerts.js               bandeau perturbations
web/src/format.js               minutes, affluence, âge
web/src/style.css
web/public/icon.svg ; web/public/data/ (généré, ignoré par git)
tests/**                        vitest
```

---

### Task 1: Projet + prétraitement GTFS

**Files:**
- Create: `package.json`, `.gitignore`, `vitest.config.js`, `scripts/gtfs/transform.mjs`, `scripts/gtfs/simplify.mjs`, `scripts/build-gtfs.mjs`
- Test: `tests/gtfs/transform.test.mjs`, `tests/gtfs/simplify.test.mjs`

**Interfaces:**
- Produces (fichiers dans `web/public/data/`) :
  - `routes.json` : `{ [routeId]: { short, long, color: "#RRGGBB", text: "#RRGGBB", type: number, sort: number } }`
  - `stops.json` : `Array<{ id, name, lat, lon, quays: string[] }>` (stations ; quai sans parent = sa propre station avec `quays:[id]` ; station sans quai écartée)
  - `shapes.json` : `{ [shapeId]: Array<[lon, lat]> }` (simplifié 3 m, 5 décimales)
  - `trips.json` : `{ [tripId]: [routeId, headsign, shapeId] }`
  - `meta.json` : `{ generatedAt: ISOString, source: url }`
- Produces (fonctions) : `parseCsv(text) -> object[]`, `buildRoutes(rows)`, `buildStops(rows)`, `buildShapes(rows, toleranceM = 3)`, `buildTrips(rows)` dans `transform.mjs` ; `simplify(coords: [lon,lat][], toleranceM) -> [lon,lat][]` dans `simplify.mjs`.

- [ ] **Step 1: Init** — `git init`, `.gitignore` (`node_modules/`, `dist/`, `.wrangler/`, `web/public/data/`, `dev-dist/`), `package.json` (`"type":"module"`, scripts : `gtfs`=`node scripts/build-gtfs.mjs`, `dev`=`vite`, `dev:worker`=`wrangler dev`, `build`=`vite build`, `deploy`=`npm run build && wrangler deploy`, `test`=`vitest run`), devDeps `vitest fflate csv-parse`. Commit `chore: init` (avec `docs/`).

- [ ] **Step 2: Write failing tests**

```js
// tests/gtfs/transform.test.mjs
test('parseCsv strips BOM and quotes', () =>
  expect(parseCsv('﻿a,b\n"x, y",2\n')).toEqual([{ a: 'x, y', b: '2' }]))
test('buildRoutes keeps TCAR only, prefixes colors', () => {
  const r = buildRoutes([
    { route_id: 'TCAR:92', route_short_name: 'T2', route_long_name: 'L', route_type: '3', route_color: '008F5B', route_text_color: 'FFFFFF', route_sort_order: '40' },
    { route_id: 'TAE:100', route_short_name: '100', route_type: '3' }])
  expect(r).toEqual({ 'TCAR:92': { short: 'T2', long: 'L', color: '#008F5B', text: '#FFFFFF', type: 3, sort: 40 } })
})
test('buildRoutes defaults: color #666666, text #FFFFFF, sort 9999', ...)
test('buildStops groups quays under parent station', () => {
  const s = buildStops([
    { stop_id: 'TCAR:ST:TARTS', stop_name: 'Théâtre des Arts', stop_lat: '49.44', stop_lon: '1.089', location_type: '1', parent_station: '' },
    { stop_id: 'TCAR:TARTT1', stop_name: 'Théâtre des Arts', stop_lat: '49.4403', stop_lon: '1.0891', location_type: '0', parent_station: 'TCAR:ST:TARTS' },
    { stop_id: 'TCAR:TARTT2', stop_name: 'Théâtre des Arts', stop_lat: '49.4404', stop_lon: '1.0891', location_type: '0', parent_station: 'TCAR:ST:TARTS' },
    { stop_id: 'TCAR:SOLO1', stop_name: 'Solo', stop_lat: '49.1', stop_lon: '1.1', location_type: '0', parent_station: '' }])
  expect(s).toEqual([
    { id: 'TCAR:ST:TARTS', name: 'Théâtre des Arts', lat: 49.44, lon: 1.089, quays: ['TCAR:TARTT1', 'TCAR:TARTT2'] },
    { id: 'TCAR:SOLO1', name: 'Solo', lat: 49.1, lon: 1.1, quays: ['TCAR:SOLO1'] }])
})
test('buildStops drops stations with no quay and non-TCAR stops', ...)
test('buildShapes orders by shape_pt_sequence numerically and rounds to 5 decimals', ...) // séquences '10','2','1'
test('buildTrips keeps TCAR trips', () =>
  expect(buildTrips([{ trip_id: 'TCAR:591', route_id: 'TCAR:92', trip_headsign: 'Mairie - V. Schoelcher', shape_id: 'TCAR:92_R1' }]))
    .toEqual({ 'TCAR:591': ['TCAR:92', 'Mairie - V. Schoelcher', 'TCAR:92_R1'] }))

// tests/gtfs/simplify.test.mjs
test('collinear points collapse to endpoints', () =>
  expect(simplify([[1, 49], [1.0005, 49], [1.001, 49]], 3)).toEqual([[1, 49], [1.001, 49]]))
test('keeps a 50 m detour', ...)      // point milieu décalé de 0.00045° en latitude (≈ 50 m) → conservé
test('returns input when < 3 points', ...)
```

- [ ] **Step 3: Run** `npx vitest run tests/gtfs` → FAIL (modules manquants).
- [ ] **Step 4: Implement** `transform.mjs` (csv-parse/sync, `columns: true, bom: true`) et `simplify.mjs` (Douglas-Peucker itératif ; mètres via équirectangulaire locale : `x = lon·cos(lat0)·111320`, `y = lat·110540`).
- [ ] **Step 5: Run** `npx vitest run tests/gtfs` → PASS.
- [ ] **Step 6: Implement `scripts/build-gtfs.mjs`** : fetch URL principale (secours si statut ≠ 200 ou corps < 1 Mo), `unzipSync` de fflate avec `filter` limité à `routes.txt, stops.txt, shapes.txt, trips.txt` (ne jamais décompresser `stop_times.txt`), écrit les 5 JSON sans indentation, affiche les comptes et tailles.
- [ ] **Step 7: Verify** `npm run gtfs` → ~20-40 routes, quelques centaines de stations, `trips.json` ~23 000 entrées, `shapes.json` < 2 Mo ; une station de `stops.json` contient `TCAR:TARTT2`.
- [ ] **Step 8: Commit** `feat: GTFS preprocessing`.

---

### Task 2: Normalisation des flux (fonctions pures du Worker)

**Files:**
- Create: `worker/normalize.js`
- Test: `tests/worker/normalize.test.js`

**Interfaces:**
- Consumes : formes de `trips.json` (Task 1).
- Produces :
  - `normalizeVehicles(json) -> Vehicle[]`, `Vehicle = { id, tripId|null, routeId|null, lat, lon, bearing|null, ts: number (s), occupancy: string|null, stopId|null, status: string|null }` ; `id` = `vehicle.vehicle.id` sinon `entity.id` ; entité sans position → ignorée.
  - `indexTripUpdates(feed: FeedMessage) -> TU[]`, `TU = { tripId, routeId, stops: Array<{ stopId, time: number (s), last: boolean, hasDeparture: boolean }> }` ; `time = arrival.time ?? departure.time` ; stopTimeUpdates `SKIPPED` et trips `CANCELED` exclus ; `last` = dernier élément de la liste d'origine.
  - `departuresForStation(tus, quays: string[], trips, nowS, { windowS = 3600, max = 20 } = {}) -> Array<{ tripId, routeId, headsign, time, stopId }>` trié par `time`, fenêtre `[nowS-30, nowS+windowS]`, exclut `last && !hasDeparture`, `headsign = trips[tripId]?.[1] ?? ''`.
  - `normalizeAlerts(feed, nowS) -> Array<{ id, routes: string[], stops: string[], cause, effect, title, text, url|null }>` : actives si `activePeriod` vide ou une période couvre `nowS` (bornes absentes = ouvertes) ; traduction `fr`, sinon la première ; `text = stripHtml(description)`.
  - `stripHtml(html) -> string`.

- [ ] **Step 1: Write failing tests** (feeds construits avec `transit_realtime.FeedMessage.fromObject(...)`, pas de binaires enregistrés)

```js
test('normalizeVehicles maps fields', () => {
  const v = normalizeVehicles({ entity: [{ id: 'VM:TCAR:6411', vehicle: {
    trip: { tripId: 'TCAR:591', routeId: 'TCAR:92' }, position: { latitude: 49.44, longitude: 1.089, bearing: 306 },
    timestamp: '1796751696', stopId: 'TCAR:TARTT2', currentStatus: 'INCOMING_AT', vehicle: { id: 'TCAR:6411' }, occupancyStatus: 'FEW_SEATS_AVAILABLE' } }] })
  expect(v).toEqual([{ id: 'TCAR:6411', tripId: 'TCAR:591', routeId: 'TCAR:92', lat: 49.44, lon: 1.089, bearing: 306,
    ts: 1796751696, occupancy: 'FEW_SEATS_AVAILABLE', stopId: 'TCAR:TARTT2', status: 'INCOMING_AT' }])
})
test('normalizeVehicles: no trip → null tripId/routeId; no position → dropped', ...)
test('departuresForStation filters window and quays, sorts, adds headsign', ...) // nowS=1000 ; times 900 (exclu), 980, 2000 (inclus), 5000 (exclu)
test('departuresForStation excludes terminus arrival (last && !hasDeparture)', ...)
test('departuresForStation caps at max', ...)
test('indexTripUpdates drops SKIPPED stops and CANCELED trips', ...)
test('normalizeAlerts keeps only active, picks fr translation', ...)
test('stripHtml', () =>
  expect(stripHtml('<p><b>Du lundi</b>&nbsp;16</p><ul><li>Travaux &amp; déviation</li></ul><img src="x">'))
    .toBe('Du lundi 16\n• Travaux & déviation'))
```

- [ ] **Step 2: Run** `npx vitest run tests/worker/normalize.test.js` → FAIL.
- [ ] **Step 3: Implement** (`npm i gtfs-realtime-bindings`). `stripHtml` : `<li>` → `\n• `, `<br>`, `</p>`, `</li>`, `</div>` → `\n`, autres balises supprimées, décoder `&nbsp; &amp; &lt; &gt; &quot; &#39;`, `&#NNN;`, `&#xHH;` ; compacter espaces, supprimer lignes vides, `trim`. Longs protobuf → `Number(...)`.
- [ ] **Step 4: Run** → PASS. **Step 5: Commit** `feat(worker): feed normalization`.

---

### Task 3: Worker HTTP + cache 20 s + stale

**Files:**
- Create: `worker/cache.js`, `worker/feeds.js`, `worker/index.js`, `wrangler.jsonc`
- Test: `tests/worker/cache.test.js`, `tests/worker/index.test.js`

**Interfaces:**
- Consumes : Task 2 ; `stops.json` / `trips.json` via `env.ASSETS`.
- Produces (HTTP JSON, en-tête `Cache-Control: public, max-age=20`) :
  - `GET /api/vehicles` → `{ fetchedAt: number (ms), stale: boolean, vehicles: Vehicle[] }`
  - `GET /api/departures?stop=STATION_ID` → `{ fetchedAt, stale, stop, departures }` ; 400 si `stop` absent, 404 si station inconnue.
  - `GET /api/alerts` → `{ fetchedAt, stale, alerts }`
  - Amont en échec sans valeur précédente → 502 `{ error: 'upstream' }`.
- Produces (module) : `cached(key, ttlMs, loader, now = Date.now) -> Promise<{ value, fetchedAt, stale }>` dans `cache.js` (Map par isolat ; un seul loader en vol par clé ; sur erreur : dernière valeur + `stale: true`, sinon rethrow). Les TripUpdates sont cachés une fois sous forme `TU[]` (clé `tu`) et filtrés par station à chaque requête.
- `feeds.js` : `fetchVehiclesJson()`, `fetchTripUpdates()`, `fetchAlertsFeed()` ; statut ≠ 200 ou corps vide → essaie l'URL de secours si elle existe, sinon throw.

- [ ] **Step 1: Failing tests**

```js
test('cached calls loader once within ttl', ...)        // appels à t=0 et t=19000 → 1 appel
test('cached reloads after ttl', ...)                    // t=21000 → 2 appels
test('cached returns stale on loader error', ...)        // 1er OK, 2e throw après ttl → { value: ancien, stale: true }
test('cached rethrows when no previous value', ...)
test('concurrent calls share one in-flight loader', ...)
// index.test.js : worker.default.fetch(request, env) ; env.ASSETS.fetch et globalThis.fetch mockés
test('GET /api/departures without stop → 400', ...)
test('GET /api/departures?stop=unknown → 404', ...)
test('GET /api/vehicles upstream 500 and no cache → 502 json', ...)
test('non-/api path is delegated to env.ASSETS', ...)
```

- [ ] **Step 2: Run** `npx vitest run tests/worker` → FAIL.
- [ ] **Step 3: Implement.** `stops.json` / `trips.json` chargés une fois par isolat via `env.ASSETS.fetch(new URL('/data/stops.json', request.url))`. `wrangler.jsonc` : `name: "astuce-live"`, `main: "worker/index.js"`, `compatibility_date: "2026-12-01"`, `compatibility_flags: ["nodejs_compat"]`, `assets: { directory: "./dist", binding: "ASSETS", run_worker_first: ["/api/*"], not_found_handling: "single-page-application" }`. `npm i -D wrangler`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Verify live** : `npm run gtfs`, `mkdir dist && cp -r web/public/data dist/` (front pas encore buildé), `npx wrangler dev` ; `curl localhost:8787/api/vehicles` → > 50 véhicules ; `curl "localhost:8787/api/departures?stop=TCAR:ST:TARTS"` → non vide en journée ; `curl localhost:8787/api/alerts` → aucun `<` dans `text`.
- [ ] **Step 6: Commit** `feat(worker): api with 20s cache`.

---

### Task 4: Géométrie + animation (front, pur)

**Files:**
- Create: `web/src/geometry.js`, `web/src/animator.js`
- Test: `tests/web/geometry.test.js`, `tests/web/animator.test.js`

**Interfaces:**
- Produces :
  - `prepareLine(coords) -> Line = { coords, cum: number[] (m), length }`
  - `projectNear(line, pt, hintD?) -> { d, offset (m) }` : avec `hintD`, cherche d'abord les segments où `cum ∈ [hintD-200, hintD+3000]` ; garde ce résultat si `offset ≤ 50`, sinon recherche globale.
  - `pointAt(line, d) -> { pt: [lon,lat], bearing }` (d borné à `[0, length]`)
  - `class Animator { constructor({ durationMs = 20000 } = {}); update(items, nowMs); frame(nowMs) -> FeatureCollection; get(id) -> { id, pt, item } | undefined }` où `items = Array<{ id, lat, lon, line: Line|null, color, label }>` ; les features sont des `Point` avec `properties { id, color, label, bearing }`.
  - Règles `update` : nouveau véhicule → placé directement. Ligne connue, `offset ≤ 50` et `d ≥ dAffiché − 20` → anime `d` de la valeur affichée vers `max(d, dAffiché)` sur `durationMs`. Sinon, déplacement < 1000 m → interpolation linéaire lat/lon ; sinon téléport. Véhicules absents de la mise à jour → retirés.

- [ ] **Step 1: Failing tests**

```js
test('prepareLine: 0.01° lon at 49°N ≈ 730 m (±5)', ...)
test('pointAt clamps and interpolates midpoint', ...)
test('projectNear on straight line gives d and offset', ...)
test('projectNear on U-shape uses hint to stay on outbound leg', () => {
  // aller [1,49]→[1.01,49], retour [1.01,49.0001]→[1,49.0001] (branches à ~11 m)
  // pt sur l'aller à lon 1.002 ; hintD = 100 → d ≈ 146 (aller), pas ≈ 1314 (retour)
})
test('Animator: halfway in time = halfway in distance along line', ...)
test('Animator: small backward jitter does not move vehicle back', ...)
test('Animator: jump > 1000 m teleports', ...)
test('Animator: line=null interpolates linearly', ...)
test('Animator: vehicles missing from update are removed', ...)
```

- [ ] **Step 2: Run** `npx vitest run tests/web` → FAIL.
- [ ] **Step 3: Implement** (même projection équirectangulaire que Task 1 ; recherche de segment linéaire).
- [ ] **Step 4: Run** → PASS. **Step 5: Commit** `feat(web): geometry and animator`.

---

### Task 5: Carte + véhicules + popup

**Files:**
- Create: `vite.config.js`, `web/index.html`, `web/src/main.js`, `web/src/api.js`, `web/src/map.js`, `web/src/format.js`, `web/src/style.css`
- Test: `tests/web/format.test.js`

**Interfaces:**
- Consumes : API (Task 3), JSON (Task 1), `Animator` / `prepareLine` / `projectNear` (Task 4).
- Produces :
  - `api.js` : `getStatic() -> Promise<{ routes, stops, shapes, trips }>`, `getVehicles()`, `getDepartures(stationId)`, `getAlerts()` (JSON de l'API ; throw si statut ≠ 200).
  - `map.js` : `createMap(container, { routes, shapes, trips, stops }, { onStopClick(stationId), onVehicleClick(id, lngLat) }) -> Promise<{ map, setVehicles(fc), flyTo([lon,lat]), showPopup(lngLat, node) }>`
  - `format.js` : `minutesUntil(timeS, nowMs) -> string` (< 60 s → `"proche"`, sinon `"N min"` arrondi à l'inférieur) ; `occupancyLabel(code) -> string|null` ; `ageLabel(tsS, nowMs) -> string` (`"il y a 12 s"`, `"il y a 3 min"`) ; `isStale(fetchedAtMs, nowMs) -> boolean` (> 120 000 ms).
  - Affluence : `EMPTY` « Vide », `MANY_SEATS_AVAILABLE` « Nombreuses places assises », `FEW_SEATS_AVAILABLE` « Peu de places assises », `STANDING_ROOM_ONLY` « Places debout uniquement », `CRUSHED_STANDING_ROOM_ONLY` « Très chargé », `FULL` « Complet », `NOT_ACCEPTING_PASSENGERS` « Ne prend pas de voyageurs », autre → `null`.

- [ ] **Step 1: Failing tests** : `minutesUntil(1000, 970_000)` → `"proche"` ; `minutesUntil(1300, 1_000_000)` → `"5 min"` ; `occupancyLabel('FULL')` → `'Complet'` ; `occupancyLabel('X')` → `null` ; `ageLabel(100, 112_000)` → `"il y a 12 s"` ; `isStale(0, 120_001)` → `true`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** `format.js`. **Step 4: Run** → PASS.
- [ ] **Step 5: Implement la carte.** `npm i maplibre-gl && npm i -D vite`. `vite.config.js` : `root: 'web'`, `build.outDir: '../dist'`, `emptyOutDir: true`, `server.proxy: { '/api': 'http://localhost:8787' }`. `map.js` : style liberty ; si aucune couche `fill-extrusion` dans le style, ajouter `buildings-3d` (source `openmaptiles`, source-layer `building`, hauteur `render_height`, base `render_min_height`, minzoom 14). Source `route-lines` : une feature par shape utilisée par au moins un trip, couleur de sa route, `line-width` 3, opacité 0.5, sous les véhicules. Source `stops` : `circle` minzoom 15. Source `vehicles` : `circle` (rayon 7, `circle-color: ['get','color']`, contour blanc 2) + `symbol` (`text-field: ['get','label']`, taille 10, minzoom 13). Véhicule sans route connue : `#888888`, label `?`. `main.js` : charge le statique, `Line` par shape mémoïsée, polling 20 s (pause si `document.hidden`, rafraîchissement immédiat au retour), boucle `requestAnimationFrame` → `animator.frame` → `setVehicles`. Popup : pastille couleur + nom court, « → headsign », affluence si non nulle, `ageLabel(ts)`. Tout texte via `textContent`. Pastille d'état en coin : « Positions d'il y a N min » si `isStale(fetchedAt)` ou si `/api/vehicles` échoue (les véhicules restent affichés, figés).
- [ ] **Step 6: Verify** : terminal 1 `npm run gtfs && npm run build && npx wrangler dev` ; terminal 2 `npm run dev` ; navigateur : carte 3D sur Rouen, véhicules colorés qui glissent le long des lignes sans sauter, popup au toucher.
- [ ] **Step 7: Commit** `feat(web): live map`.

---

### Task 6: Panneau arrêt + favoris

**Files:**
- Create: `web/src/stopPanel.js`, `web/src/favorites.js`
- Modify: `web/src/main.js`, `web/index.html`, `web/src/style.css`
- Test: `tests/web/favorites.test.js`, `tests/web/stopPanel.test.js`

**Interfaces:**
- Consumes : `getDepartures`, `minutesUntil`, `isStale`, `routes`, `stops`, `flyTo`.
- Produces :
  - `favorites.js` : `loadFavs(storage = localStorage) -> string[]`, `toggleFav(id, storage = localStorage) -> string[]`, `isFav(id, storage = localStorage) -> boolean` ; contenu invalide → `[]`.
  - `stopPanel.js` : `searchStops(stops, query, limit = 10) -> Stop[]` (insensible casse et accents ; début de mot classé avant simple inclusion) ; `groupDepartures(deps, routes) -> Array<{ routeId, short, color, text, headsign, times: number[] }>` (clé route + headsign, ordre du premier passage, 3 horaires max) ; `createStopPanel(root, { stops, routes, getDepartures, onSelect }) -> { open(stationId), close() }`.
  - UI : feuille du bas ; champ de recherche ; favoris en tête quand la recherche est vide ; vue arrêt : nom + étoile, lignes « [T2] → Tamarelle · 3 min, 11 min » ; rafraîchie toutes les 20 s tant qu'ouverte ; liste vide → « Pas d'info temps réel pour cet arrêt » ; `isStale` → « données d'il y a N min ». Ouvrir un arrêt appelle `onSelect([lon,lat])` (centre la carte). Clic sur un arrêt de la carte → `open`.

- [ ] **Step 1: Failing tests** : `toggleFav` ajoute puis retire (storage = objet mémoire `{ getItem, setItem }`) ; `loadFavs` sur `'oops'` → `[]` ; `searchStops(stops, 'theatre')` trouve « Théâtre des Arts » ; `searchStops([« Rue des Artistes », « Théâtre des Arts »], 'arts')` → « Théâtre des Arts » en premier ; `groupDepartures` : 4 passages T2 → Tamarelle + 1 passage F1 → 2 groupes, T2 avec 3 horaires, ordre conservé.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Verify** dans le navigateur : rechercher « théâtre », ouvrir, minutes cohérentes avec myastuce.fr, étoile → recharger → favori en tête.
- [ ] **Step 6: Commit** `feat(web): stop departures and favorites`.

---

### Task 7: Bandeau perturbations

**Files:**
- Create: `web/src/alerts.js`
- Modify: `web/src/main.js`, `web/index.html`, `web/src/style.css`
- Test: `tests/web/alerts.test.js`

**Interfaces:**
- Consumes : `getAlerts`, `routes`.
- Produces : `summarizeAlerts(alerts, routes) -> Array<{ id, title, text, url, lines: Array<{ short, color, text }> }>` (lignes triées par `sort`, lignes inconnues ignorées ; alertes triées par plus petit `sort`, alertes sans ligne à la fin) ; `createAlertsBanner(root, { getAlerts, routes }) -> { refresh() }`.
- UI : bandeau en haut « ⚠ N perturbations · [T2] [15] … » ; masqué si 0 ; touche → liste plein écran : pastilles, titre, texte (`white-space: pre-line`), lien « Détails » (`target="_blank"`, `rel="noopener"`) ; rafraîchi toutes les 60 s.

- [ ] **Step 1: Failing tests** pour `summarizeAlerts` (tri des lignes et des alertes, lignes inconnues ignorées, alerte sans ligne en dernier).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Verify** dans le navigateur : bandeau présent, aucun HTML brut visible.
- [ ] **Step 6: Commit** `feat(web): disruptions banner`.

---

### Task 8: PWA + déploiement

**Files:**
- Create: `web/public/icon.svg`, `pwa-assets.config.js`, `README.md`
- Modify: `vite.config.js`, `web/index.html`, `package.json`

- [ ] **Step 1: PWA.** `npm i -D vite-plugin-pwa @vite-pwa/assets-generator`. Icône SVG (bus blanc sur `#E63027`). `pwa-assets.config.js` : preset `minimal2023Preset`, image `web/public/icon.svg` ; script `icons` = `pwa-assets-generator`. `VitePWA({ registerType: 'autoUpdate', manifest: { name: 'Astuce Live', short_name: 'Astuce', lang: 'fr', theme_color: '#E63027', background_color: '#ffffff', display: 'standalone', start_url: '/', icons: [icônes générées] }, workbox: { navigateFallbackDenylist: [/^\/api\//], runtimeCaching: [ { urlPattern: /\/data\/.*\.json$/, handler: 'StaleWhileRevalidate' }, { urlPattern: /\/api\//, handler: 'NetworkOnly' }, { urlPattern: /tiles\.openfreemap\.org/, handler: 'StaleWhileRevalidate', options: { cacheName: 'tiles', expiration: { maxEntries: 500 } } } ] } })`. `index.html` : viewport `viewport-fit=cover`, `apple-mobile-web-app-capable`, `apple-touch-icon`.
- [ ] **Step 2: Verify** `npm run icons && npm run build && npx wrangler dev` → DevTools > Application : manifest valide, service worker actif, appli installable.
- [ ] **Step 3: Deploy.** Une fois : `! npx wrangler login` (par l'utilisatrice/utilisateur). Puis `npm run gtfs && npm run deploy` → `https://astuce-live.<compte>.workers.dev` ; `curl <url>/api/vehicles` → JSON.
- [ ] **Step 4: README** : commandes (`gtfs`, `dev`, `dev:worker`, `deploy`, `icons`), rafraîchir le GTFS chaque semaine (`npm run gtfs && npm run deploy`), sources de données.
- [ ] **Step 5: Run** `npm test` → tout PASS. **Commit** `feat: PWA and deploy`.
