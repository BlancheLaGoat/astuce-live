# Astuce Live — APK Android (design court)

Date : 2026-12-08 · Statut : à valider

## Intention
Avoir un fichier APK à installer (et à donner) sur Android, sans passer par le Play Store.

## Approches
- **A. Trusted Web Activity via Bubblewrap (retenue)** : APK ~1 Mo qui ouvre le site déployé
  en plein écran ; se met à jour avec chaque `npm run deploy`. Demande Chrome sur le téléphone.
- B. Capacitor (front embarqué) : ouvre la voie au natif, mais plus lourd et APK à refaire à
  chaque changement.
- C. PWABuilder.com : sans installation, mais clé de signature générée par un service externe.

Choix : A (« Oui »).

## Conception
- Outils (hors dépôt) : Android SDK command-line tools + JDK 17 dans
  `C:\Users\galax\.bubblewrap\` ; `npx @bubblewrap/cli updateConfig` pour les pointer.
  **La licence du SDK Android doit être acceptée par l'utilisatrice/utilisateur**
  (`sdkmanager --licenses`), pas par Claude.
- Projet Android dans `android/` (généré par `bubblewrap update` à partir d'un
  `android/twa-manifest.json` écrit à la main, sans l'assistant interactif) :
  - package `io.github.blanchelagoat.astucelive`, nom « Astuce Live », court « Astuce » ;
  - host `astuce-live.ixaglax.workers.dev`, start `/`, couleurs `#E63027` / `#ffffff` ;
  - icône `pwa-512x512.png`, maskable `maskable-icon-512x512.png` ;
  - versionCode 1, versionName 1.0.0.
- Clé de signature : `keytool` (JDK) → `C:\Users\galax\.astuce-live-keys\astuce-live.keystore`
  + mot de passe aléatoire dans `password.txt` à côté. **Jamais dans le dépôt** (dépôt public) ;
  à conserver : sans elle, impossible de publier une mise à jour installable par-dessus.
- Digital Asset Links : `web/public/.well-known/assetlinks.json` avec l'empreinte SHA-256 de la
  clé → la barre d'adresse disparaît. Redéploiement du Worker.
- Sortie : `android/app-release-signed.apk` (ignoré par git). Option : le joindre à une
  GitHub Release pour le partager.
- `.gitignore` : `android/*.apk`, `android/*.aab`, `android/build/`, `android/app/build/`,
  `android/.gradle/`, `*.keystore`, `*.idsig`.

## Vérification
- `curl https://…/.well-known/assetlinks.json` renvoie le JSON avec la bonne empreinte.
- `apksigner verify` (build-tools) OK sur l'APK.
- Si un téléphone Android est branché en USB avec débogage : `adb install` puis lancement ;
  sinon, installation manuelle par toi.

## Hors périmètre
Play Store, notifications, widget, mode hors-ligne.

## Ajout (demande du 2026-12-08) : mise à jour de l'APK
- Le contenu se met à jour seul (TWA = site déployé). Seule la coquille (nom, icône, package) demande un nouvel APK.
- L'APK démarre sur `/?apk=<versionCode>` ; le front mémorise ce numéro (`localStorage['astuce.apk']`).
- `web/src/apkUpdate.js` porte `LATEST_APK = { version, url }` (url =
  `https://github.com/BlancheLaGoat/astuce-live/releases/latest/download/astuce-live.apk`).
  Si la version installée est plus ancienne → bandeau « Nouvelle version de l'appli disponible » avec lien.
- Hors APK (navigateur, PWA) : jamais de bandeau.
