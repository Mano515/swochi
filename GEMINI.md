# Règles de travail sur Swochi

Swochi : application web (React) et Android (Capacitor) pour suivre ses séries et ses films. De vraies personnes, dont Manuel, y ont leurs données. Le backlog est dans `docs/BACKLOG.md`.

## Interdit, sans exception

- `git push`, fusion dans `main`, publication Vercel ou Play Store : pousser sur `main` met le site en ligne.
- Déployer les règles ou les index Firestore, ou lancer quoi que ce soit contre la vraie base Firebase. Tout essai avec un compte passe par les émulateurs, projet `demo-swochi`.
- Lire, afficher, copier ou versionner : `.env`, `scripts/serviceAccount.json`, `android/swochi.keystore.properties`, tout fichier `*.jks`, `android/app/google-services.json`. Les outils de build lisent `.env` tout seuls. Ne lancer aucun script qui utilise `serviceAccount.json` (`seed.js`, `signalements.cjs`).
- Installer ou désinstaller quoi que ce soit sur le téléphone de Manuel, envoyer une notification, un e-mail ou une demande d'ami réelle.
- Supprimer un fichier non suivi par git, réécrire l'historique (`reset --hard`, `push --force`, `clean`), contourner un test ou une règle de lint pour passer au vert.
- Ajouter une publicité, un traceur, un service tiers ou une dépendance lourde.

Si un ticket porte la mention **Manuel**, préparer tout ce qui peut l'être, écrire ce qui lui reste à faire, et continuer avec le ticket suivant.

## Méthode

1. Une branche par lot, `lot-0-filet`, `lot-1-donnees`, etc., chacune créée depuis la précédente. Un commit par ticket, message en français commençant par le numéro : `SW-101 : ...`.
2. Avant de corriger un point `[code]` ou `[à vérifier]`, le reproduire, si possible par un test qui échoue. S'il n'existe pas, l'écrire dans le backlog et passer au suivant.
3. Après chaque ticket : lint, tests et build. Après chaque écran touché : l'ouvrir en 375 x 812 et 1 440 x 900, thèmes sombre et clair, faire les vraies actions, regarder les captures.
4. Cocher le ticket dans `docs/BACKLOG.md` avec une ligne `Fait :`. Ne jamais écrire « vérifié » pour ce qui n'a pas été exécuté.
5. Un choix que le backlog ne tranche pas : prendre l'option la plus simple pour l'utilisateur, la noter dans « Décisions prises pendant les travaux », continuer.
6. Un défaut trouvé en chemin : nouveau ticket à la fin du lot, pas de correction au passage.
7. Après deux échecs sur le même ticket : décrire ce qui bloque, le laisser ouvert, passer au suivant.

## Données

- Aucun titre, épisode, avis ou date ne doit pouvoir disparaître. En cas de doute, garder les deux versions.
- La version 1.4 de l'APK reste installée chez Manuel : le web et les règles doivent rester compatibles avec elle.
- Une migration est répétable, ne supprime pas l'ancien format et a un retour en arrière écrit.

## Style

- Code et textes en français, tutoiement, phrases courtes, ton calme. Jamais de tiret cadratin ni demi-cadratin comme ponctuation.
- Aucun texte gris sur fond sombre : `--text` à `--text-4` seulement. `--text-5` n'est jamais du texte. Fond `#15181d`.
- Cibles de 48 px, textes de 13 px au minimum, police Manrope embarquée.
- Boutons de swipe sans socle, deux tailles seulement (48 et 60 px). Vibration uniquement quand un swipe est validé.
- Plateformes : abonnements français seulement. Rappels éteints par défaut.
- Un dessin propre à Swochi, soigné, sans allure de modèle tout fait.
- Commentaires rares : le pourquoi, pas le quoi.

## Commandes

- `npm start` : site local, port 3000. **Il parle à la vraie base** sauf avec `REACT_APP_EMULATEURS=1`. Sans émulateur, rester en mode invité.
- `npm test -- --watchAll=false` : tests unitaires. `npm run build` : version livrée.
- Règles : `firebase emulators:exec --only firestore --project demo-swochi "node tests-regles/regles.test.mjs"`, avec `JAVA_TOOL_OPTIONS=-Duser.language=en`. La commande `firebase` n'est pas installée globalement : `npx firebase-tools`.
- APK de debug : `npm run build`, `npx cap sync android`, puis `gradlew assembleDebug` dans `android/`.

Lire la partie « Pièges connus » du backlog avant de toucher au défilement, au widget, au hors ligne ou au build Android.
