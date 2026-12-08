# Astuce Live — design

Date : 2026-12-08 · Statut : à valider

## Intention

PWA perso pour suivre en direct le réseau Astuce (Rouen) depuis le téléphone :
voir où sont les bus/TEOR/métro sur une carte 3D, savoir dans combien de minutes
passe le prochain à mes arrêts, être prévenu des perturbations. Usage personnel,
un seul utilisateur, pas de compte.

## Objectifs (v1)

1. Carte MapLibre GL centrée sur Rouen, bâtiments 3D, tous les véhicules en
   temps réel à la couleur de leur ligne, déplacement fluide entre deux mises à
   jour, collés au tracé (shapes).
2. Choisir un arrêt (recherche par nom ou clic sur la carte) → prochains passages
   en minutes, groupés par ligne + destination.
3. Toucher un véhicule → ligne, destination, affluence si dispo.
4. Arrêts favoris (localStorage) ; PWA installable sur l'écran d'accueil.
5. Bandeau des perturbations en cours.

## Non-objectifs

- Calcul d'itinéraire, notifications push, comptes, synchro multi-appareils.
- Horaires théoriques quand le temps réel est absent (v1 : on affiche « pas
  d'info temps réel »).
- Mode hors-ligne complet (le shell de l'appli se charge hors ligne, pas les
  données live).

## Anti-objectifs

- Afficher des minutes fausses ou périmées sans le signaler : si le flux a plus
  de ~2 min, on l'indique.
- Une carte qui saccade ou des véhicules qui « traversent » les immeubles.
- Envoyer 35 Mo de GTFS au téléphone.

## Contraintes / faits vérifiés le 2026-12-08

| Besoin | Source retenue | État |
|---|---|---|
| GTFS statique | `https://gtfs.bus-tracker.fr/astuce-global.zip` (7 Mo, shapes fins, noms courts « T2 », « Métro », couleurs) — secours : `https://api.mrn.cityway.fr/dataflow/offre-tc/download?provider=ASTUCE&dataFormat=gtfs&dataProfil=ASTUCE` | OK. **L'URL `provider=TCAR` de la spec renvoie 204 vide.** |
| Positions | `https://gtfs.bus-tracker.fr/gtfs-rt/tcar/vehicle-positions.json` (JSON GTFS-RT, ~157 véhicules, `occupancyStatus` sur ~40 %) | OK |
| Prochains passages | `https://api.mrn.cityway.fr/dataflow/horaire-tc-tr/download?provider=TCAR&dataFormat=gtfs-rt` (protobuf, ~370 TripUpdates, heures absolues par arrêt) | OK |
| Alertes | `https://hexatransit.fr/datasets/services_rt/astuce/service_alerts.pb` (protobuf, ~60 alertes) — secours : `https://gtfs.bus-tracker.fr/gtfs-rt/tcar/service-alerts` | OK. **Le flux officiel `info-transport` renvoie 204.** |

Les identifiants sont compatibles entre statique et temps réel (`TCAR:92`,
`TCAR:591`, `TCAR:TARTT2`).

- Hébergement : compte Cloudflare existant → Cloudflare Workers.
  Limites Workers : 128 Mo RAM, CPU limité → pas de parsing GTFS dans le Worker.
- HTTPS obligatoire pour l'installation PWA (fourni par `*.workers.dev`).
- `descriptionText` des alertes contient du HTML (balises, images) : à
  assainir avant affichage (texte brut côté front).

## Approches considérées

- **A. Tout sur Cloudflare (retenue).** Worker = proxy + cache 20 s + sert le
  front statique ; GTFS prétraité hors Worker en petits JSON. Toujours en ligne,
  gratuit, HTTPS. S'écarte de « Node/Express » de la spec initiale.
- B. Express sur le PC + Cloudflare Tunnel : stack d'origine, mais l'appli meurt
  quand le PC est éteint.
- C. Express sur un hébergeur externe : un service de plus, mise en veille sur
  les offres gratuites.

Choix : A (« fais comme bon te semble donc la A »).

## Conception

### Architecture

```
GitHub Action (hebdo) ou `npm run gtfs` en local
   └─ scripts/build-gtfs.mjs : télécharge le zip, produit public/data/*.json
          ↓ (déployés avec le front)
Cloudflare Worker (wrangler, static assets)
   ├─ /                → front Vite buildé (PWA)
   ├─ /data/*.json     → statique prétraité (cache long)
   └─ /api/vehicles    → positions normalisées       ┐
      /api/departures?stop=ID → prochains passages   ├ cache Cache API 20 s
      /api/alerts      → alertes actives assainies   ┘
```

### Prétraitement statique (`scripts/build-gtfs.mjs`, Node)

Produit, en JSON compact :
- `routes.json` : id → {nom court, nom long, couleur, couleur texte, type, ordre}.
- `stops.json` : arrêts *parents* (stations) avec coord + liste des quais enfants
  (les `stopId` temps réel sont des quais, ex. `TCAR:TARTT2`) ; les quais sans
  parent sont traités comme leur propre station.
- `shapes.json` : un tracé par `shape_id`, simplifié (Douglas-Peucker ~3 m),
  coordonnées arrondies à 5 décimales, + distances cumulées.
- `trips.json` : trip_id → [route_id, headsign, shape_id, direction]. (~23 000
  trajets ; si trop lourd > ~1,5 Mo gzip, découper par route.)
- `stop_times` n'est **pas** exporté (inutile : les TripUpdates portent les heures).

Lancé à la main (`npm run gtfs && npm run deploy`) ; GitHub Action
hebdomadaire si le projet est poussé sur GitHub.

### Worker (`worker/`)

- Récupère les flux amont, décode le protobuf avec `gtfs-realtime-bindings`,
  normalise en JSON minimal, met en cache 20 s (Cache API, clé = URL).
- `/api/vehicles` : [{id, tripId, routeId, lat, lon, bearing, ts, occupancy, stopId, status}].
- `/api/departures?stop=STATION_ID` : pour tous les quais de la station, les
  prochaines arrivées (≤ 60 min, max ~20), {routeId, headsign, time, tripId}.
  L'index TripUpdates décodé est gardé 20 s (mémoire de l'isolat + Cache API)
  pour ne pas re-décoder à chaque arrêt. Le Worker lit `trips.json` (headsign)
  et `stops.json` (quais d'une station) depuis ses assets statiques.
- `/api/alerts` : alertes dont la période active couvre maintenant, avec
  lignes concernées, titre, texte brut (HTML retiré), lien.
- En cas d'échec amont : renvoie le dernier cache connu + `stale: true`.
- Chaque réponse porte `fetchedAt` (horodatage du flux).

### Front (`web/`, Vite, JS vanilla + MapLibre GL)

- Fond de carte : style vectoriel OpenFreeMap (gratuit, sans clé, couche
  `building` avec hauteurs) → `fill-extrusion` ; centre Rouen
  [1.0993, 49.4431], zoom 14, pitch 50.
- Tracés des lignes en `line` (couleur GTFS), arrêts en `circle` aux zooms ≥ 15.
- **Véhicules** : source GeoJSON mise à jour par requestAnimationFrame.
  - Animation collée au tracé : à chaque réception, projeter la nouvelle
    position sur la shape du trajet → distance le long du tracé. Interpoler la
    distance entre l'ancienne et la nouvelle valeur sur ~20 s, puis convertir
    en point sur la shape. Si pas de shape, projection > 50 m ou recul :
    interpolation linéaire simple ou téléport.
  - Couleur = couleur de la ligne, libellé = nom court.
- **Panneau arrêt** (feuille du bas) : recherche, favoris en tête, liste
  « T2 → Tamarelle · 3 min », rafraîchie toutes les 20 s. Étoile pour
  favori (localStorage `astuce.favs`).
- **Popup véhicule** : ligne (pastille couleur), destination, affluence
  traduite (« Places assises dispo », « Debout », « Complet »…), âge de la
  position.
- **Bandeau perturbations** en haut : nombre + défilement ; touche → liste
  détaillée filtrable par ligne.
- **PWA** : `vite-plugin-pwa`, manifest (nom, icônes, couleur), service worker
  cache-first pour le shell et `/data/*`, network-only pour `/api/*`.
- Polling 20 s, suspendu quand l'onglet est caché.

### Tests

- Prétraitement : vitest sur parsing CSV, simplification, rattachement
  quais/stations, sur un mini-GTFS de fixture.
- Worker : normalisation (vehicles/departures/alerts) sur des flux enregistrés
  en fixture ; « amont en panne → stale ».
- Front : géométrie (projection sur polyligne, interpolation le long du tracé)
  et formatage des minutes ; vérification manuelle dans le navigateur.

## Mes choix (à corriger si besoin)

- JS vanilla, sans framework, pour un front léger.
- OpenFreeMap comme fond de carte (aucune clé).
- Adresse `astuce-live.<compte>.workers.dev` ; domaine perso branchable plus tard.
- Mise à jour du GTFS manuelle tant que le projet n'est pas sur GitHub.
- Couverture v1 : véhicules TCAR (seul flux de positions JSON) ; prochains
  passages TCAR (TAE/TNI ajoutables plus tard via leurs flux `horaire-tc-tr`).
- Déploiement : `wrangler deploy` depuis ton PC (connexion Cloudflare via
  `wrangler login` une fois).
