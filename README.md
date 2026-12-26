# Swochi

<p align="center">
  <img src="public/logo_swochi_nom.svg" alt="Swochi" height="52" />
</p>

<p align="center">
  <strong>Swochi</strong> est une application de swipe de films — pensée pour ne plus jamais passer 20 minutes à chercher quoi regarder avec ses amis.
</p>

<p align="center">
  Swipez des films, construisez vos listes, trouvez ce que vous avez en commun.
</p>

<p align="center">
  🔗 <strong><a href="https://swochi.vercel.app">Essayer l'app</a></strong>
</p>

---

## Aperçu

Swochi fonctionne comme un Tinder pour les films. Vous swipez les affiches une par une, vous les ajoutez à vos listes, et vous comparez ensuite avec vos amis pour trouver un film à regarder ensemble.

### Desktop

<p align="center">
  <img src="public/screenshots/swipe-desktop.png" alt="Swipe — desktop" width="49%" />
  <img src="public/screenshots/mes-films-desktop.png" alt="Mes films — desktop" width="49%" />
</p>

### Mobile

<p align="center">
  <img src="public/screenshots/swipe-mobile.png" alt="Swipe — mobile" width="23%" />
  <img src="public/screenshots/mes-films-mobile.png" alt="Mes films — mobile" width="23%" />
</p>

---

## Fonctionnalités

### 🎴 Swipe de films
- Faites glisser l'affiche vers la **droite** pour mettre un film dans "À voir"
- Vers la **gauche** pour le passer (Ignoré)
- Vers le **haut** si vous l'avez déjà vu
- Utilisez les boutons ✕ / 👁 / ♥ si vous préférez cliquer
- Bouton ↩ pour annuler le dernier swipe

### 🔍 Détails du film
- Appuyez sur la partie basse de l'affiche pour voir le synopsis, le genre, la durée, la note, le réalisateur et les acteurs principaux

### 🎭 Filtres par genre
- Filtrez les films par genre (Action, Comédie, Horreur…) via la barre de catégories ou la sidebar desktop
- Les genres non sélectionnés restent accessibles en scrollant

### 🔎 Recherche
- Recherchez n'importe quel film par titre et ajoutez-le directement à une de vos listes
- Accessible depuis la barre de recherche (mobile) ou le bouton dans la sidebar (desktop)

### 📂 Mes Films
- Retrouvez tous vos films classés en trois listes : **À voir**, **Déjà vu**, **Ignorés**
- Affiches en grille — tapez sur une affiche pour voir les détails et changer le film de liste
- Recherchez un film par titre dans vos listes

### 🤝 Match
- Entrez le pseudo d'un ami pour voir les films que vous avez tous les deux mis en "À voir"
- Tirez un film au sort parmi vos matchs avec le bouton 🎲
- Partagez votre pseudo à vos amis via le bouton **Partager**

### 👤 Profil
- Consultez vos statistiques : nombre de films swipés, à voir, déjà vus, ignorés

### 🌙 Thème
- Bascule entre mode sombre et mode clair depuis le menu mobile ou la sidebar desktop

---

## Algorithme de recommandation

Swochi adapte les films suggérés à votre profil :

- **Nouveau compte** — les films proposés sont des incontournables triés par popularité
- **Utilisateur actif (≥ 2 films aimés)** — les suggestions sont d'abord basées sur les recommandations TMDB de vos derniers films likés, puis complétées par le catalogue général
- **Filtre genre actif** — les films du genre choisi, triés par popularité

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
- Les pseudos sont réservés atomiquement — deux personnes ne peuvent pas choisir le même simultanément
- Les requêtes Firebase sont protégées par reCAPTCHA v3 (invisible)
- Les clés d'API ne sont jamais exposées dans le code source

---

## Lancer le projet en local

### Prérequis
- Node.js 20+
- Un projet Firebase (Auth + Firestore activés)
- Une clé API TMDB (https://www.themoviedb.org/settings/api)

### Installation

```bash
git clone https://github.com/Mano515/swochi.git
cd swochi
npm install --legacy-peer-deps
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

L'app est disponible sur http://localhost:3000

---

## Application Android

L'app Android est la même base React, empaquetée avec **Capacitor 7** dans une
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
- Android SDK (platform 35, build-tools 35, platform-tools)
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

*Projet personnel — construit avec Claude Code*
