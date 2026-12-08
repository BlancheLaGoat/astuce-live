# Astuce Live

PWA perso : réseau Astuce (Rouen) en direct — carte 3D des bus/TEOR/métro animés le long
des tracés, prochains passages par arrêt, favoris, perturbations. Hébergée sur Cloudflare Workers.

## Commandes

| Commande | Rôle |
|---|---|
| `npm run gtfs` | Télécharge le GTFS et régénère `web/public/data/*.json` |
| `npm run build` | Build du front (Vite + PWA) dans `dist/` |
| `npm run dev:worker` | Worker + `dist/` en local sur http://localhost:8787 |
| `npm run dev` | Front Vite avec rechargement à chaud (proxy `/api` → 8787) |
| `npm run deploy` | Build + `wrangler deploy` |
| `npm run icons` | Régénère les icônes depuis `web/public/icon.svg` |
| `npm test` | Tests (vitest) |

Mise à jour des horaires/tracés (à faire chaque semaine ou après un changement de réseau) :

```sh
npm run gtfs && npm run deploy
```

Après un `npm run build`, relancer `npm run dev:worker` : wrangler ne voit pas toujours
le nouveau contenu de `dist/`.

## Sources (open data, sans clé)

- GTFS : https://gtfs.bus-tracker.fr/astuce-global.zip (secours : offre-tc Cityway `provider=ASTUCE`)
- Positions : https://gtfs.bus-tracker.fr/gtfs-rt/tcar/vehicle-positions.json
- Prochains passages : Cityway `horaire-tc-tr` `provider=TCAR` (GTFS-RT)
- Perturbations : https://hexatransit.fr/datasets/services_rt/astuce/service_alerts.pb (secours bus-tracker)

Couverture v1 : lignes exploitées par Transdev Rouen (TCAR).

Conception : `docs/superpowers/specs/2026-12-08-astuce-live-design.md`.
