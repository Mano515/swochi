# Architecture de Swochi

Une seule base React (`src/`), servie sur le web par Vercel et empaquetée pour Android par Capacitor (`android/`). À tenir à jour à chaque lot.

## Firestore

| Document | Contenu | Qui lit |
|---|---|---|
| `users/{uid}` | `email`, `username`, `listes` (les quatre listes, en entier), `amis` | soi |
| `users/{uid}/suivi/{type_id}` | épisodes vus, dates, avis, revisionnages, pause ou abandon, note privée (`memo`), `maj` | soi |
| `users/{uid}/listesPerso/{id}` | nom, titres, `maj`, `supprimee` | soi |
| `users/{uid}/titres/{0..15}` | titres par blocs, pour les grandes bibliothèques (`format: 2`) | soi |
| `users/{uid}/sauvegarde/listes` | listes d'avant le passage aux blocs | soi |
| `partage/{uid}` | copie de la liste À voir | soi et ses amis |
| `usernames/{pseudo}` | `uid` | tout compte, par pseudo exact |
| `friendRequests/{id}` | demande d'ami | les deux personnes |
| `signalements/{id}` | problème signalé | personne depuis l'application |

`listes` est un seul champ tant qu'il reste sous 600 000 caractères ; au-delà, les titres passent en blocs (`MIGRATION-TITRES.md`).

## Synchronisation

Même principe partout : un geste est noté sur l'appareil, puis envoyé dans une transaction qui **relit le compte** et n'y rejoue que ce geste.

- **Listes** (`listesSynchro.js`) : `differences` entre le dernier état connu du serveur et l'écran, `rejouer` sur l'état réel, puis écriture de `listes` et, si À voir a changé, de `partage`. Une écoute apporte les changements des autres appareils.
- **Suivi et listes perso** (`synchro.js`) : une entrée modifiée garde `origine`, la version dont elle est partie ; `reunir` fusionne les deux séries de gestes. `attente` et `origine` ne quittent jamais l'appareil.
- **Reprise** (`reprise.js`) : après un échec, au retour du réseau ou de l'application au premier plan, sinon après 5 s, 15 s, 1 min, puis 5 min.
- **Même point changé des deux côtés** : le geste envoyé en dernier l'emporte.
- La version 1.4 réécrit encore `listes` en entier : tant qu'elle est installée quelque part, elle peut écraser un ajout fait ailleurs.

## Stockage local

| Clé | Contenu | À la déconnexion |
|---|---|---|
| `swochi_compte_{uid}` | dernier état connu des listes | effacée |
| `swochi_listes_attente_{uid}` | gestes sur les listes pas encore envoyés | effacée (1) |
| `swochi_suivi_{uid}`, `swochi_listesPerso_{uid}` | copie et gestes en attente | effacées (1) |
| `swochi_meta_listes_*`, `swochi_calendrier_*` | caches TMDB tirés des listes | effacés |
| `swochi_guest_*`, `swochi_suivi_invite`, `swochi_listesPerso_invite` | mode invité, repris à la connexion | gardées |
| `swochi_page`, `swochi_page_tv` | position dans Découvrir, pour un compte et des filtres | gardées |
| `swochi_abonnements`, `swochi_tris`, `swochi_theme`, `swochi_filtres*`, `swochi_onboarded`, `swochi_rappels` | réglages de l'appareil | gardés |

(1) S'il reste des gestes à envoyer, l'application tente l'envoi puis demande. Une session fermée sans que la personne l'ait voulu garde ces gestes.

Sur le web, `public/sw.js` garde le site et les dernières affiches pour l'ouvrir sans réseau. L'application Android ne s'en sert pas.

## Widget Android

`widget.js` dépose une file d'épisodes par série (plugin `WidgetSuivi`), le widget rend les épisodes cochés avec le compte concerné ; ceux d'un autre compte sont abandonnés.

## Contrôles

| Commande | Rôle |
|---|---|
| `npm run verifier` | lint, règles Firestore, tests unitaires, build |
| `npm run test:e2e` | parcours complets sur émulateurs, TMDB simulé, tout autre appel refusé |
| `npm run emulateurs` | émulateurs seuls, pour `REACT_APP_EMULATEURS=1 npm start` |
