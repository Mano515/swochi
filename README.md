# Swochi

<p align="center">
  <img src="public/logo_swochi_nom.svg" alt="Swochi" height="52" />
</p>

<p align="center">
  <strong>Swochi</strong> sert à suivre ses séries et ses films, à en découvrir, et à trouver quoi regarder avec ses amis.
</p>

<p align="center">
  🔗 <strong><a href="https://swochi.vercel.app">Essayer l'app</a></strong>
</p>

---

## Aperçu

Cochez les épisodes vus, reprenez au bon endroit, retrouvez les prochaines sorties. Pour la suite, swipez les affiches ou cherchez un titre, puis comparez vos listes avec celles de vos amis.

### Desktop

<p align="center">
  <img src="public/screenshots/swipe-desktop.png" alt="Swipe : desktop" width="49%" />
  <img src="public/screenshots/mes-films-desktop.png" alt="Mes films : desktop" width="49%" />
</p>

### Mobile

<p align="center">
  <img src="public/screenshots/swipe-mobile.png" alt="Swipe : mobile" width="23%" />
  <img src="public/screenshots/mes-films-mobile.png" alt="Mes films : mobile" width="23%" />
</p>

---

## Fonctionnalités

- **Suivi** : épisodes à cocher, reprise au bon épisode, calendrier des sorties, journal et statistiques. Sur Android, un widget coche depuis l'écran d'accueil et des rappels sont possibles (désactivés au départ).
- **Découvrir** : films et séries à swiper. À droite « À voir », à gauche « Ignoré », vers le haut « Déjà vu ». Filtres par genre, plateforme, année, durée, note, pays et prix.
- **Mes listes** : À voir, En cours, Déjà vu, Ignorés, plus des listes personnelles. Filtres par plateforme, réalisateur, genre, durée, tirage au sort.
- **Amis** : ajout par pseudo, titres À voir en commun. Seule la liste À voir est partagée.
- **Mes données** : import depuis TV Time, Trakt ou Letterboxd, export complet, suppression du compte.
- **Hors ligne** : les listes s'ouvrent et se modifient sans réseau ; l'envoi reprend tout seul.

---

## Algorithme de recommandation

Swochi adapte les films suggérés à votre profil :

- **Nouveau compte** : les films proposés sont des incontournables triés par popularité
- **Utilisateur actif (≥ 2 films aimés)** : les suggestions sont d'abord basées sur les recommandations TMDB de vos derniers films likés, puis complétées par le catalogue général
- **Filtre genre actif** : les films du genre choisi, triés par popularité

Les films déjà swipés ne réapparaissent jamais. La position dans le catalogue est mémorisée entre les sessions pour ne pas repasser par les mêmes pages.

---

## Stack technique

| Technologie | Usage |
|---|---|
| **React 18** | Interface utilisateur |
| **Firebase Auth** | Connexion email et Google |
| **Firestore** | Stockage des listes et profils |
| **Firebase App Check** | Protection contre les abus |
| **TMDB API** | Données films (affiches, synopsis, casting, recommandations…) |
| **Framer Motion** | Animations de swipe |
| **Vercel** | Hébergement |

---

## Sécurité

- Chaque utilisateur ne peut modifier que ses propres données (règles Firestore)
- Les pseudos sont réservés atomiquement : deux personnes ne peuvent pas choisir le même simultanément
- Les requêtes Firebase sont protégées par reCAPTCHA v3 (invisible)
- E-mail, listes et suivi sont privés ; un ami accepté ne lit que la liste « À voir »
- Les clés ne sont pas dans le dépôt, mais la clé TMDB et la configuration Firebase se trouvent dans le JavaScript livré au navigateur, comme pour toute application web sans serveur. Les données sont protégées par les règles Firestore, pas par ces clés

---

## Lancer le projet en local

### Prérequis
- Node.js 22
- Un projet Firebase (Auth + Firestore activés)
- Une clé API TMDB (https://www.themoviedb.org/settings/api)

### Installation

```bash
git clone https://github.com/Mano515/swochi.git
cd swochi
npm ci
```

### Variables d'environnement

Créez un fichier `.env` à la racine :

```env
REACT_APP_FIREBASE_API_KEY=...
REACT_APP_FIREBASE_AUTH_DOMAIN=...
REACT_APP_FIREBASE_PROJECT_ID=...
REACT_APP_FIREBASE_STORAGE_BUCKET=...
REACT_APP_FIREBASE_MESSAGING_SENDER_ID=...
REACT_APP_FIREBASE_APP_ID=...
REACT_APP_TMDB_KEY=...
REACT_APP_RECAPTCHA_KEY=...
```

### Lancement

```bash
npm start
```

L'app est disponible sur http://localhost:3000, **reliée au vrai projet Firebase**. Pour travailler sans risque, lancer `npm run emulateurs`, puis `npm start` avec `REACT_APP_EMULATEURS=1`.

### Contrôles

```bash
npm run verifier   # lint, règles Firestore, tests unitaires, build
npm run test:e2e   # parcours complets sur émulateurs (JDK 21)
```

Voir aussi [l'architecture](docs/ARCHITECTURE.md).

---

## Application Android

L'app Android est la même base React, empaquetée avec **Capacitor 8** dans une
coquille native. Une seule source de vérité : tout ce qui est corrigé sur le web
part aussi dans l'app.

### Adaptations natives

| Élément | Traitement |
|---|---|
| Barre de statut | Fond et icônes synchronisés sur le thème dark / light |
| Zones sûres | Encoche et barre de navigation gérées via `env(safe-area-inset-*)` |
| Bouton retour | Ferme le panneau ouvert → revient sur Découvrir → quitte l'app |
| Splash | Splash natif masqué à la première image peinte, sans flash blanc |
| Connexion Google | Sélecteur de compte natif (la popup web ne marche pas en WebView) |
| Clavier | Redimensionnement natif de la vue |

### Prérequis

- JDK 21
- Android SDK (platform 36, build-tools 36, platform-tools)
- `JAVA_HOME` et `ANDROID_HOME` définis

### Configuration Firebase

L'application Android doit être déclarée dans la console Firebase avec le
package `com.swochi.app` et l'empreinte SHA-1 du keystore utilisé. Le fichier
`google-services.json` téléchargé se place dans `android/app/`. Il n'est pas
versionné : la CI le restaure depuis le secret `GOOGLE_SERVICES_JSON`.

App Check (reCAPTCHA v3) n'est activé que sur le web : dans la WebView Android (`https://localhost`), il est volontairement désactivé côté code (`src/firebase.js`) pour ne pas avoir à autoriser `localhost`. La sécurité repose sur les règles Firestore.

### Compiler

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

L'APK est produit dans `android/app/build/outputs/apk/debug/app-debug.apk`.

### Installer sur un téléphone

Débogage USB activé, téléphone branché :

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

---

## Déploiement

L'app web est déployée automatiquement sur **Vercel** à chaque merge sur `main`.

L'APK Android est construit par GitHub Actions à chaque push sur `main`
(`.github/workflows/android.yml`) et récupérable dans les artefacts du run.

---

*Projet personnel : construit avec Claude Code*
