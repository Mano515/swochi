# Dossier Google Play de Swochi

Tout ce qui se copie dans la Play Console, dans l'ordre où elle le demande. Vérifié le 31 décembre 2026.

## Ce que toi seul peux faire

1. **Créer le compte développeur** (personnel) : 25 $ une fois, pièce d'identité, téléphone Android à vérifier avec l'appli Play Console. Google affiche ton nom légal, ton pays et l'e-mail développeur : prends une adresse réservée à ça.
2. **Réunir 12 testeurs** avec un compte Google. Ils doivent rester inscrits 14 jours de suite au test fermé, avant de pouvoir demander la mise en production. Vises-en 15 : un départ avant la fin ne compte pas.
3. **Créer un compte Swochi pour les examinateurs de Google** (e-mail et mot de passe, pas Google), et le donner dans « Accès aux applications ».

## Fichier à envoyer

`android/app/build/outputs/bundle/release/app-release.aab`, version 1.4 (code 6), vise Android 16 comme Google l'exige depuis le 31 août 2026.

Garde la signature gérée par Google (choix par défaut). **Juste après le premier envoi**, copie l'empreinte SHA-1 de la « clé de signature d'application » (Play Console, Intégrité de l'application) dans Firebase, sinon la connexion Google échouera dans la version du Play Store. La version installée à la main sur ton S23 devra être désinstallée avant d'installer celle du Play Store ; ton compte garde tes listes.

## Fiche

- **Langue** : français (France)
- **Nom** (30 max) : Swochi : films et séries
- **Description courte** (80 max) : Reprends tes séries au bon épisode et choisis vite ton prochain film.
- **Catégorie** : Divertissement
- **Site** : https://swochi.vercel.app
- **Confidentialité** : https://swochi.vercel.app/confidentialite.html

**Description complète** (4 000 max)

> Swochi garde le fil de tes séries et de tes films, et t'aide à choisir quoi regarder.
>
> SUIS TES SÉRIES
> • Coche les épisodes vus, un par un ou par saison
> • Retrouve tout de suite le prochain épisode à regarder
> • Coche depuis l'écran d'accueil avec le widget
> • Note un épisode, une saison ou la série entière
> • Garde la date de chaque visionnage, revisionnages compris
>
> CHOISIS QUOI REGARDER
> • Fais glisser les titres : à voir, déjà vu ou pas pour toi
> • Filtre par genre, plateforme, année ou personne
> • Laisse Swochi tirer un titre au sort dans ta liste
> • Trouve les films que tes amis et toi voulez voir
>
> GARDE TOUT EN ORDRE
> • Tes listes À voir, En cours et Déjà vu, plus les tiennes
> • Un calendrier des prochains épisodes et des sorties
> • Un journal et un bilan de ton année à partager
>
> TES DONNÉES RESTENT À TOI
> • Utilisable sans compte
> • Fonctionne sans réseau pour ton suivi
> • Import de tes données, export à tout moment
> • Suppression du compte depuis l'application
> • Gratuit, sans publicité
>
> Swochi ne permet pas de regarder les films ou les séries.
>
> Ce produit utilise l'API TMDB mais n'est ni approuvé ni certifié par TMDB.

**Notes de version** (500 max)

> Première version sur Google Play : suivi des épisodes, widget, listes perso, calendrier, journal et bilan de l'année.

**Images**, dans ce dossier : `icone.png` (512 x 512), `banniere.png` (1024 x 500), captures `1` à `6` (1080 x 1920).

Les captures montrent de vraies affiches. C'est courant pour ce type d'appli, mais un ayant droit peut demander leur retrait.

## Contenu de l'application

| Question | Réponse |
|---|---|
| Publicités | Non |
| Accès | Une partie demande un compte (amis, synchronisation) : donner le compte des examinateurs |
| Public visé | 16-17 ans et 18 ans ou plus (des affiches et des titres s'adressent aux adultes) |
| Actualités, santé, finance, appli gouvernementale | Non |
| Identifiant publicitaire | Non utilisé |
| Statut professionnel (UE) | Non-professionnel, tant que Swochi reste gratuit et sans revenu |

**Classification du contenu** : catégorie « Toutes les autres applications ». Violence, sexualité, langage grossier, drogues, jeux d'argent : non pour ce que Swochi produit ; signaler que l'appli affiche des fiches et affiches de films tous publics et adultes si la question est posée. Interaction entre utilisateurs : oui, amis par pseudo et liste « À voir » visible par eux, sans messagerie. Position partagée : non. Achats : non.

## Sécurité des données

- Données collectées : **oui**. Chiffrées pendant le transfert : **oui**. Suppression possible : **oui**.
- Suppression du compte : https://swochi.vercel.app/supprimer-compte.html
- Suppression d'une partie des données sans supprimer le compte : **oui**, même adresse.
- Données partagées avec des tiers : **non**. Firebase agit comme prestataire, et la liste « À voir » n'est montrée qu'aux amis choisis.

| Donnée | Pourquoi | Obligatoire |
|---|---|---|
| Adresse e-mail | Gestion du compte | Non, Swochi marche sans compte |
| Nom (connexion Google seulement) | Gestion du compte | Non |
| Identifiants utilisateur (pseudo, identifiant du compte) | Gestion du compte, fonctionnement | Non |
| Autre contenu généré par l'utilisateur (listes, avis, épisodes vus, signalements) | Fonctionnement | Non |
| Historique des recherches dans l'appli (envoyé à TMDB, pas gardé par Swochi) | Fonctionnement | Oui |
| Diagnostics (version, modèle, erreurs, seulement dans un signalement) | Fonctionnement | Non |

## Ordre conseillé

1. Compte développeur validé, puis « Créer une application ».
2. Fiche, contenu et sécurité des données avec ce document.
3. Test interne : envoyer le fichier, ajouter l'empreinte SHA-1 dans Firebase, essayer la connexion Google.
4. Test fermé avec les 12 testeurs pendant 14 jours.
5. Demander l'accès à la production.

## Refaire le fichier

```
npm run build
npx cap sync android
cd android
./gradlew bundleRelease
```

Augmenter `versionCode` dans `android/app/build.gradle` à chaque envoi, et garder `versionName` égal à `src/version.js`.

Sources : [version d'Android](https://support.google.com/googleplay/android-developer/answer/11926878), [suppression de compte](https://support.google.com/googleplay/android-developer/answer/13327111), [images](https://support.google.com/googleplay/android-developer/answer/9866151), [compte développeur](https://support.google.com/googleplay/android-developer/answer/13628312), [12 testeurs](https://support.google.com/googleplay/android-developer/answer/14151465).
