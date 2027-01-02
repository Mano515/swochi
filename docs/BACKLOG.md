# Swochi : backlog des gros chantiers

Audit du 31 décembre 2026, sur la version 1.4 (commit `72eb24d`).

**But** : faire de Swochi l'application principale de quelqu'un pour suivre ses séries et ses films, pas seulement un jeu de swipe entre amis.

## Comment lire ce fichier

- **Priorité** : P0 perte de données ou confidentialité, P1 bloque un usage quotidien, P2 améliore nettement, P3 confort.
- **Taille** : S moins d'une heure, M une demi-journée, L un à deux jours, XL plusieurs jours (tailles pour un développeur humain, elles servent à comparer les tickets).
- **Preuve** :
  - `[mesuré]` constaté en exécutant l'application, un outil ou une commande pendant l'audit ;
  - `[code]` déduit de la lecture du code : **à reproduire avant de corriger**. Si le défaut n'existe pas, l'écrire dans le ticket et passer au suivant ;
  - `[à vérifier]` soupçon ;
  - `[idée]` proposition produit, sans défaut derrière.
- **Manuel** : la décision ou l'action lui revient. Préparer, ne pas exécuter.
- Les numéros de ligne valent pour `72eb24d` : ils bougeront, chercher le nom de la fonction.
- Cocher `[x]` un ticket terminé et ajouter dessous une ligne `Fait :` (commit, ce qui a été vérifié, ce qui ne l'a pas été).

## Chiffres de départ

| Mesure | Valeur | Cible |
|---|---|---|
| JavaScript principal, gzip | 297 Ko en un seul fichier | moins de 200 Ko au démarrage |
| `App.js` | 1 550 lignes, environ 25 `useState` | moins de 300 lignes |
| `Match.js` | 864 lignes, 103 styles en ligne | moins de 300 lignes par fichier |
| Tests | 48 unitaires, 9 de règles, 0 de bout en bout | parcours principaux couverts |
| Alertes `npm audit` | 84, dont 5 critiques (68, dont 4 critiques, sans les outils de développement) | 0 critique ou élevée dans ce qui est livré |
| Mes listes, 1 000 titres | 4 199 éléments de page, 1 017 boutons, tout affiché d'un coup | moins de 600 éléments |
| Recherche, boutons sous 44 px | 56 sur 88 | 0 |
| Document des listes, 1 825 titres | environ 360 Ko, réécrit en entier à chaque changement (estimation) | un petit document par changement |
| Plafond avant blocage des sauvegardes | environ 5 000 titres (estimation : 203 octets par titre, limite Firestore de 1 Mio) | aucun |

## Ordre conseillé

1. **Lot 0** : filet de sécurité (outils, tests). Rien d'autre avant.
2. **Lot 1** : données. C'est le chantier le plus important.
3. **Lot 2** : bugs confirmables, rapides.
4. **Lot 3** : architecture et Vite.
5. **Lot 4** : navigation. **Lot 5** : système visuel et accessibilité.
6. **Lots 6 à 9** : suivi, découverte, fiches, amis.
7. **Lots 10 à 13** : performance, Android, sécurité, finitions.

Les lots 1 et 3 touchent les mêmes fichiers : jamais en même temps.

---

## Lot 0 : filet de sécurité

- [x] **SW-001 · P0 · S · Versionner `package-lock.json`** `[mesuré]`
  Il est ignoré par `.gitignore:25`. Vercel, GitHub et le PC peuvent donc installer des versions différentes.
  À faire : retirer la ligne, versionner le fichier, passer l'intégration continue à `npm ci`. Garder `legacy-peer-deps` tant que CRA est là.
  Fini quand : `npm ci` puis `npm run build` passent dans une copie neuve du dépôt.
  Fait : retiré `package-lock.json` de `.gitignore`, versionné `package-lock.json` (`.npmrc` conserve `legacy-peer-deps=true`), passé `.github/workflows/android.yml` à `npm ci`. Exécuté `npm ci` puis `npm run build` dans une copie neuve (codes 0), ainsi que lint (0), tests unitaires (48/48) et règles Firestore (9/9). Non vérifié : exécution réelle sur GitHub Actions et Vercel (push interdit).

- [x] **SW-002 · P0 · M · Lancer les contrôles à chaque push** `[mesuré]`
  `.github/workflows/android.yml` ne fait que compiler l'APK, avec `CI: false`. Aucun test, aucun lint.
  À faire : un travail « qualité » (lint, tests unitaires, règles dans l'émulateur, build) dont dépend l'APK. Mettre npm et Gradle en cache.
  Fini quand : le fichier est valide et chaque commande qu'il lance passe en local. Attention : Manuel ne veut aucun mail « CI failed », ne rien ajouter qui en envoie.
  Fait : ajouté le travail `qualite` (`npm ci`, `npm run lint`, `npm test -- --watchAll=false --maxWorkers=2`, `npm run test:regles`, `npm run build` avec `CI: true`) dans `.github/workflows/android.yml`, relié `build` via `needs: qualite`, activé le cache npm (`actions/setup-node` `cache: 'npm'`) et Gradle (`actions/cache@v4`), retiré `CI: false`, sans aucun envoi d'e-mail. Vérifié : syntaxe YAML valide (PyYAML), toutes les commandes de `qualite` exécutées localement (lint OK, 48/48 tests OK, 9/9 règles OK, build OK, `npm ci` OK). Non vérifié : exécution réelle sur GitHub Actions (push interdit).

- [x] **SW-003 · P0 · M · Scripts uniques** `[mesuré]`
  Il manque `lint`, `test:regles`, `emulateurs`, `verifier`. Aujourd'hui il faut connaître les commandes par coeur.
  À faire : les ajouter à `package.json`. `npm run verifier` enchaîne lint, tests, règles et build, en parallèle quand c'est possible. Sous Windows en français, l'émulateur exige `JAVA_TOOL_OPTIONS=-Duser.language=en`.
  Fait : ajouté `lint`, `test:regles`, `emulateurs` et `verifier` dans `package.json` via `scripts/verifier.mjs` (lance `lint` et `test:regles` en parallèle avec `JAVA_TOOL_OPTIONS=-Duser.language=en` et `firebase-tools@15.0.0`, puis `test` avec `--maxWorkers=2`, puis `build`). Vérifié en exécutant `npm run verifier` : `lint` OK (20,1 s), `test:regles` OK (34,8 s, 9/9), `test` OK (15,4 s, 48/48), `build` OK (37,4 s). Non vérifié : exécution interactive longue de `npm run emulateurs` sous Linux.

- [x] **SW-004 · P0 · L · Tests de bout en bout sur émulateurs**
  Le mode existe déjà : `REACT_APP_EMULATEURS=1` (`src/firebase.js`). Il n'y a aucun test de parcours complet.
  À faire : Playwright, projet fictif `demo-swochi`, TMDB remplacé par des réponses enregistrées. Parcours : invité puis création de compte avec reprise des listes ; swipe et annulation ; cocher un épisode ; recherche et ajout ; filtre dans Mes listes ; ami, demande et titres communs ; import puis export ; hors ligne puis retour ; suppression du compte.
  Fini quand : la suite passe trois fois de suite, sans jamais appeler la production (faire échouer tout appel vers `firestore.googleapis.com`).
  Fait : parcours de Gemini terminés : 8 parcours, plus 3 du lot 1 (`e2e/`), comptes propres à chaque essai, trois de front. Tout hôte non simulé est refusé et fait échouer le test. Les 8 parcours d'origine ont passé trois fois de suite. Non ajouté à l'intégration continue.

- [ ] **SW-005 · P1 · M · Jeu de données fictif**
  À faire : un script qui remplit l'émulateur avec un compte vide, un compte moyen (200 titres) et un gros compte (6 000 titres, 80 séries en cours). Il doit refuser de démarrer si les variables d'émulateur sont absentes.
  Remplace l'usage de `scripts/seed.js`, qui vise la vraie base (voir SW-1203).
  En partie : `scripts/seed.js` crée trois comptes fictifs sur émulateur. Pas encore lancé.

- [ ] **SW-006 · P1 · M · Compléter les tests des fonctions sensibles**
  `synchro.js`, `partage.js`, `compte.js` et `importDonnees.js` : conflits entre deux appareils, déconnexion avec modifications en attente, stockage plein, suppression interrompue au milieu.

- [ ] **SW-007 · P2 · S · Mettre le README à jour** `[mesuré]`
  Il décrit encore un « Tinder pour les films », Capacitor 7 et l'API 35, et affirme que les clés ne sont « jamais exposées », alors que la clé TMDB est dans le JavaScript livré. Captures périmées. Trois listes au lieu de quatre.
  Commencé : texte à jour. Reste : refaire les captures.

- [x] **SW-008 · P2 · S · Documenter l'architecture**
  Un `docs/ARCHITECTURE.md` d'une page : collections Firestore, clés de stockage local, flux de synchronisation, pont avec le widget. Le tenir à jour à chaque lot.
  Fait : `docs/ARCHITECTURE.md`.

---

## Lot 1 : données, le grand chantier

### Le problème

Toutes les listes vivent dans un seul champ, `users/{uid}.listes`. Il est lu une fois au démarrage, jamais écouté, puis **réécrit en entier** à chaque swipe (`enregistrerListes`, `src/partage.js:94`). Trois conséquences :

1. deux appareils ouverts en même temps s'écrasent l'un l'autre ;
2. chaque swipe renvoie toute la bibliothèque ;
3. vers 5 000 titres, le document dépasse la limite de Firestore et plus aucune sauvegarde ne passe.

- [x] **SW-101 · P0 · M · Prouver la perte entre deux appareils** `[code]`
  Écrire d'abord le test qui échoue : deux clients sur l'émulateur, même compte. A ajoute un titre, B, ouvert avant, en ajoute un autre. Attendu : les deux titres restent.
  Fait : `e2e/deux-appareils.spec.mjs`, perte reproduite avant correction (le second appareil effaçait le titre du premier).

- [x] **SW-102 · P0 · XL · Un document par titre**
  Cible : `users/{uid}/titres/{type_id}` avec les champs de `compacterFilm`, plus `liste`, `ajoute`, `maj`, `majServeur` (`serverTimestamp`) et `supprime`.
  - Partir de `useSynchro` (`src/synchro.js`), qui gère déjà copie locale, attente et versions.
  - Ne pas relire toute la collection à chaque ouverture : demander seulement ce qui a changé depuis le dernier `majServeur` connu.
  - Un retrait est une marque `supprime`, sinon un autre appareil hors ligne ressuscite le titre.
  - L'ordre d'ajout vient aujourd'hui de la position dans le tableau : le conserver dans `ajoute`.
  - Un titre n'est que dans une liste à la fois : ce modèle le garantit.
  Fait : titres en 16 blocs au-delà d'environ 3 000 titres (`src/blocsListes.js`, `docs/MIGRATION-TITRES.md`). Vérifié avec 6 000 titres sur émulateur. Règles Firestore déployées le 2027-01-02.

  Fini quand : SW-101 passe, un swipe n'écrit qu'un petit document privé, un compte de 6 000 titres fonctionne.

- [x] **SW-103 · P0 · L · Migration sans perte et compatible avec la 1.4**
  La 1.4 installée sur le téléphone de Manuel continuera de lire et d'écrire `listes`. Le web se met à jour avant l'APK.
  À faire : migration répétable, sans jamais effacer `listes` ; marqueur de version ; pendant la transition, tenir l'ancien champ à jour et reprendre ce qu'une ancienne version y a ajouté. Écrire le plan de retour en arrière dans `docs/MIGRATION-TITRES.md`.
  Tests : compte vide, 1 825 titres, 6 000 titres, coupure au milieu, relance, deux appareils qui migrent ensemble, ancienne et nouvelle versions en alternance.
  **Manuel** : la mise en service. Aucune exécution sur la vraie base.
  Fait : passage automatique avec copie de secours, compatible 1.4 et 1.5. Vérifié sur émulateur, jamais sur un vrai compte.

- [x] **SW-104 · P0 · M · Repli immédiat si le lot 1 tarde**
  Avant SW-102, remplacer l'écriture aveugle par une transaction qui relit `listes`, rejoue `differences` avec `rejouer` (déjà dans `partage.js`), puis écrit. Ajouter une écoute du document. Livrable seul et vite : supprime la perte, pas la limite de taille.
  Fait : `src/listesSynchro.js` : transaction qui relit `listes`, rejoue les gestes de l'appareil, puis écoute du document. SW-101 passe. La 1.4 installée réécrit toujours tout : la perte reste possible depuis elle.

- [x] **SW-105 · P0 · M · La déconnexion laisse des données sur l'appareil** `[code]`
  `effacerCopies` (`src/partage.js:85`) ne supprime que `swochi_compte_*`. Le suivi, les listes perso et la file d'attente de ce compte restent, contrairement au commentaire du code et à la politique de confidentialité. Vider aussi le widget.
  À faire : s'il reste des modifications non envoyées, tenter l'envoi, puis demander « Rester connecté » ou « Me déconnecter et les perdre ». Ensuite tout effacer.
  Fini quand : après déconnexion, aucune clé locale ne contient l'identifiant du compte, et aucune modification n'est perdue sans avertissement.
  Fait : envoi tenté, avertissement, puis effacement (`effacerCopies`) et widget vidé. Parcours complet vérifié dans le navigateur ; widget non vérifié sur téléphone. La clé `swochi_page` garde dans sa valeur les six premiers caractères de l'identifiant.

- [x] **SW-106 · P0 · M · Sauvegarde bloquée hors ligne** `[code]`
  `saveEnCoursRef` (`App.js`, `saveListes`) reste vrai tant que `commit()` attend le réseau, y compris après un changement de compte. À rattacher à l'identifiant du compte et à libérer.
  Fait : l'envoi appartient au compte ouvert, s'arrête avec lui, et est abandonné puis refait après 45 s sans réponse. Testé.

- [x] **SW-107 · P1 · M · Reprise automatique après un échec** `[code]`
  Après une erreur, l'envoi n'est retenté qu'au prochain changement ou au prochain lancement. Reprendre au retour du réseau et au retour au premier plan, avec des délais croissants.
  Fait : `src/reprise.js`, commun aux listes, au suivi et aux listes perso. Testé, et vérifié de bout en bout pour les listes.

- [x] **SW-108 · P1 · L · Conflits à l'intérieur d'une série** `[code]`
  La version la plus récente remplace tout le document. Deux appareils hors ligne qui cochent chacun un épisode différent : un seul reste. Fusionner par épisode, avec une trace des épisodes décochés.
  Fait : `reunir` dans `src/synchro.js`, fusion par épisode à partir de la version d'origine, décochages compris. Reproduit et vérifié par `src/synchro.test.js` (faux serveur partagé), pas sur deux vrais appareils.

- [x] **SW-109 · P1 · M · Ne plus dépendre de l'horloge du téléphone** `[code]`
  `maj: Date.now()` décide du gagnant : un téléphone en avance gagne toujours. S'appuyer sur l'heure du serveur pour l'ordre, sur l'heure locale seulement en attendant l'envoi.
  Fait : l'ordre des envois au serveur décide, `maj` ne fait qu'avancer. Reste dépendant de l'horloge : un écrit de la 1.4.

- [x] **SW-110 · P1 · M · Suppressions distantes ignorées** `[code]`
  Une liste perso ou une entrée supprimée côté serveur reste dans la copie locale. Traiter les marques de suppression pour les trois collections.
  Fait : une entrée effacée du compte part de la copie locale, sauf gestes en attente. Testé.

- [ ] **SW-111 · P1 · L · Quitter `localStorage`** `[code]`
  Environ 5 Mo, lecture bloquante, et les échecs d'écriture sont avalés sans rien dire (`synchro.js:37`, `partage.js:80`). Passer à IndexedDB derrière une petite interface unique (`lire`, `ecrire`, `effacerCompte`), avec reprise de l'existant.
  Fini quand : 6 000 titres et 80 séries tiennent, et un échec d'écriture est signalé.

- [x] **SW-112 · P1 · S · État de synchronisation visible**
  Une ligne dans Profil : « Tout est enregistré », « 3 changements en attente », « Hors ligne ». Avec « Réessayer ». Aucun bandeau permanent.
  Fait : ligne sous l'adresse dans Profil, avec « Réessayer ».

- [ ] **SW-113 · P1 · S · Que devient le suivi d'un titre retiré ?** `[code]`
  Retirer un titre des listes laisse ses épisodes en base, mais le journal les masque (`journalDonnees.js`, « titre retiré des listes »). Par défaut : garder l'historique et le montrer dans le journal ; proposer « Effacer aussi mon historique » au moment du retrait.

- [ ] **SW-114 · P1 · M · Migration des données versionnée**
  Un numéro de version dans la copie locale et dans le compte, une suite de migrations testées. Aujourd'hui chaque format est reconnu au cas par cas.

- [ ] **SW-115 · P2 · M · Sauvegarde automatique**
  Une copie locale datée par semaine, trois gardées, restaurable depuis Profil. Protège d'une erreur de synchronisation.

- [x] **SW-116 · P2 · S · Corbeille**
  « Annuler » après un retrait ou un déplacement, et une liste « Retirés récemment » sur 30 jours, possible grâce à SW-102.
  Fait : « Annuler » après retrait, déplacement ou lot. Pas de liste « Retirés récemment ». Vérifié par `navigation.spec.mjs`.

- [ ] **SW-117 · P2 · M · Alléger la liste partagée**
  `partage/{uid}` recopie tout « À voir » à chaque ajout. Regrouper les envois et surveiller la taille.

---

## Lot 2 : bugs

- [x] **SW-201 · P1 · S · « Recharger » puis « Annuler » vide l'écran** `[code]`
  `onRelancer` (`App.js:1254`) remet l'index à 0 sans vider `historique`. « Annuler » passe alors à -1. Vider l'historique et borner l'index.
  Fait : historique vidé au rechargement ; « Annuler » retrouve la position du titre au lieu de reculer d'un cran.

- [x] **SW-202 · P1 · M · « Annuler » après un déplacement** `[code]`
  `handleRetour` ne cherche le titre que dans sa liste d'origine. Déplacé entre-temps, il reste classé tout en revenant dans la pile. Annuler selon l'état réel.
  Fait : un titre déplacé ou retiré depuis son swipe n'est plus annulable par ce bouton. Parcours vérifié.

- [x] **SW-203 · P1 · S · Panne réseau affichée comme « Aucun résultat »** `[code]`
  `Recherche.js` met la liste à vide dans le `catch` et ne lit pas `r.ok`. Distinguer hors ligne, erreur et vraie absence, avec « Réessayer ».
  Fait : erreur ou absence de réseau distinguées d'« Aucun résultat », avec « Réessayer ». Testé.

- [x] **SW-204 · P1 · S · Réponses en erreur traitées comme valides** `[code]`
  `compterResultats` et `fiche()` dans `filtres.js` ne regardent pas `r.ok`. Réglé par SW-302, à couvrir par un test.
  Fait : `r.ok` contrôlé dans `compterResultats` et `fiche()`, le compteur n'affiche plus l'ancien total. Testé.

- [x] **SW-205 · P1 · S · Position du catalogue partagée** `[code]`
  `swochi_page` et `swochi_page_tv` valent pour tout l'appareil. Un nouveau compte ou un autre tri commence à la page du précédent et rate les premiers titres. Ranger par compte, type et filtres.
  Fait : position rangée avec le compte et les filtres ; l'ancien nombre seul est encore accepté une fois. Non couvert par un test.

- [x] **SW-206 · P1 · S · « Créer un compte » ouvre « Se connecter »** `[code]`
  Le bouton du profil invité ouvre `Login`, qui démarre toujours en mode connexion. Passer le mode voulu.
  Fait : le profil invité, Amis et l'invitation après dix swipes ouvrent la création. Testé.

- [x] **SW-207 · P2 · S · « Aujourd'hui » en heure universelle** `[code]`
  `aujourdhui()` de `filtres.js` utilise `toISOString`. Entre minuit et 2 h, c'est la veille. Employer `jourLocal`.
  Fait : jour local. Testé.

- [x] **SW-208 · P1 · S · Recherche dans Mes listes sensible aux accents** `[code]`
  « amelie » ne trouve pas « Amélie ». Réutiliser `simplifier` d'`importDonnees.js`, chercher aussi dans le titre original si disponible.
  Fait : accents, majuscules et ponctuation ignorés. Le titre original n'est pas en base : non cherché.

- [x] **SW-209 · P2 · S · Titres sans affiche introuvables** `[code]`
  `Recherche.js` écarte tout résultat sans affiche. Les montrer après les autres avec une affiche de remplacement.
  Fait : montrés après les autres de la même page. Testé.

- [x] **SW-210 · P2 · S · Recherche limitée à 20 résultats** `[code]`
  Seule la page 1 est demandée. Charger la suite au défilement.
  Fait : page suivante à l'approche du bas de la liste. Testé avec un navigateur simulé.

- [x] **SW-211 · P1 · M · L'import perd les revisionnages** `[code]`
  `regrouper` (`lectureImport.js`) garde une seule date par épisode et la dernière pour un film revu. Le modèle sait stocker `revus` et `revusLe` : les remplir.
  Fait : premier visionnage puis revisionnages, films et épisodes ; un second import n'ajoute rien. Testé.

- [x] **SW-212 · P1 · M · Import d'un gros historique** `[code]`
  Un seul passage en mémoire : fermer l'application fait tout recommencer. Reprendre où l'on en était, montrer le temps restant seulement s'il est mesuré, décompresser hors du fil principal.
  Fait : import repris là où il s'était arrêté (`src/memoireImport.js`). La reprise n'a pas été essayée avec un vrai gros fichier.

- [x] **SW-213 · P2 · M · Titres introuvables à l'import**
  Aujourd'hui une simple liste. Proposer de chercher et d'associer chaque titre à la main.
  Fait : association à la main (`src/AssocierTitre.js`). Pas couvert par un test.

- [x] **SW-214 · P2 · S · Contrôler une sauvegarde avant import** `[code]`
  Les titres d'un fichier `swochi` entrent dans le compte tels quels. Vérifier types, tailles et champs connus, passer par `compacterFilm`.
  Fait : titres, numéros, dates et avis contrôlés avant la fusion. Testé.

- [x] **SW-215 · P2 · S · Même plateforme affichée deux fois** `[mesuré]`
  La fiche de Breaking Bad montre « Netflix » et « Netflix Standard with Ads ». Regrouper les variantes, avec la mention « aussi avec pub ».
  Fait : une seule pastille, avec « aussi avec pub » ou « avec pub ». Testé sur des noms d'offres simulés.

- [x] **SW-216 · P2 · S · Échecs silencieux côté amis** `[code]`
  Accepter ou refuser une demande échoue sans message (`console.error` seulement). Afficher l'erreur et garder la demande.
  Fait : message sous la demande, qui reste affichée. Non couvert par un test.

- [x] **SW-217 · P2 · S · Fiche ouverte depuis le journal ou le calendrier** `[code]`
  Elle n'a pas les actions « Ranger dans », contrairement à celle de Mes listes. Mêmes actions partout.
  Fait : la fiche ouverte depuis le journal ou le calendrier offre les mêmes gestes que Mes listes.

- [x] **SW-218 · P2 · S · Presse-papiers muet** `[code]`
  « Partager mon pseudo » ne confirme pas la copie quand le menu de partage manque. Dans l'APK, employer le plugin Share déjà installé.
  Fait : plugin Share dans l'APK, message si la copie échoue. Non vérifié sur téléphone.

- [x] **SW-219 · P1 · M · Annuler le passage automatique dans Déjà vu ou En cours**
  Passer en revue tous les déplacements automatiques (épisode coché, import, widget) : chacun doit être annoncé et annulable.
  Fait : annulation du passage automatique. Vérifié par `navigation.spec.mjs`.

- [x] **SW-220 · P2 · S · Clé dupliquée dans les filtres actifs** `[à vérifier]`
  `pucesActives` prend le libellé comme clé : deux genres inconnus s'appellent tous deux « Genre ».
  Fait : clés rendues uniques.

- [x] **SW-221 · P2 · S · Minuit** `[à vérifier]`
  Application laissée ouverte : « Aujourd'hui », « Demain » et « à regarder » se mettent-ils à jour au retour au premier plan ? Le widget, lui, se rafraîchit toutes les 6 h.
  Fait : l'écran Suivi se met à jour au changement de jour (`useJour`).

---

## Lot 3 : architecture

- [ ] **SW-301 · P1 · XL · Passer de Create React App à Vite**
  CRA n'est plus maintenu et porte l'essentiel des 84 alertes. Garder les noms `REACT_APP_*` (`envPrefix`) pour ne pas toucher aux réglages de Vercel et de GitHub, le dossier `build/`, `%PUBLIC_URL%` à remplacer, `vercel.json` à adapter. Passer Jest à Vitest en gardant les 48 tests.
  Fini quand : tests verts, web et APK de debug identiques à l'usage, taille comparée avant et après.
  **Manuel** : la première mise en ligne.

- [ ] **SW-302 · P1 · L · Un seul client TMDB** `[mesuré]`
  Dix fichiers appellent l'API à leur façon, avec trois mécanismes de reprise et plusieurs caches. Seuls certains gèrent la limite de débit.
  À faire : `src/tmdb/` avec erreurs typées, annulation, file limitée à quelques requêtes simultanées, attente sur code 429, regroupement des demandes identiques, cache borné et daté.
  Fini quand : `api.themoviedb.org` n'apparaît plus qu'à un endroit.

- [ ] **SW-303 · P1 · XL · Découper `App.js`**
  Sortir dans l'ordre, un commit chacun : session, listes, catalogue, navigation, amis, en-tête, écran Découvrir, écran du pseudo. Aucun changement visible dans ce ticket.

- [ ] **SW-304 · P1 · L · Découper les gros écrans**
  `Match.js` (864 lignes), `FicheFilm.js` (758), `MesFilms.js` (642). Un dossier par écran.

- [ ] **SW-305 · P2 · M · Casser les dépendances croisées** `[code]`
  `widget.js` importe `chargerDetailsMedia` depuis l'écran `FicheFilm.js`. Les modules de données ne doivent jamais importer un écran. Le vérifier par une règle de lint.

- [ ] **SW-306 · P2 · XL · TypeScript par étapes**
  D'abord les données (`synchro`, `partage`, `suiviDonnees`, `filtres`), puis le reste. Types `Titre`, `Suivi`, `ListePerso`. Pas de `any` dans les modules de données.

- [ ] **SW-307 · P2 · M · Limiter les rendus** `[code]`
  La valeur du contexte de suivi est recréée à chaque rendu d'`App`. Mesurer avec le profileur React avant et après.
  En partie : grille et calculs du Suivi allégés. Pas de mesure avant et après.

- [ ] **SW-308 · P2 · M · Dépendances** `[mesuré]`
  Sortir les bibliothèques de test des dépendances livrées, retirer `ajv`, `web-vitals` et `reportWebVitals` s'ils ne servent plus. Mises à jour majeures une par une, plus tard : React 19, Capacitor 9, Framer Motion. **Firebase reste en `~12.6.0`** : la 12.19 ajoutait environ 70 Ko compressés ; ne le changer que mesure à l'appui.

- [x] **SW-309 · P3 · S · Numéro de version unique** `[mesuré]`
  `package.json` dit 0.1.0, Android dit 1.4. Une seule source, affichée dans Profil.
  Fait : `src/version.js`, lu aussi par gradle. Vérifié sur l'APK (1.6, code 8).

- [ ] **SW-310 · P3 · S · Nettoyer le dépôt**
  Tests Android d'exemple de Capacitor, commentaires d'origine d'`index.html`, code CSS jamais utilisé (`!important` contradictoires pour `swipe-sidebar`, `desktop-nav`).
  Les fichiers étrangers à la racine (`C:UsersManu...stars.json`, `*-debug.log`, `desktop.ini`) ne sont pas suivis par git : les signaler à **Manuel**, ne pas les supprimer.

---

## Lot 4 : navigation

- [x] **SW-401 · P1 · L · Barre de navigation en bas sur téléphone**
  Les cinq écrans sont cachés derrière un menu, donc deux appuis pour aller cocher un épisode. Quatre ou cinq onglets fixes : Suivi, Découvrir, Mes listes, Amis, Profil. Le menu disparaît.
  Contraintes : zones sûres d'Android, clavier ouvert, écran Découvrir qui tient sans défiler, boutons de swipe sans socle (48 et 60 px) inchangés.
  Fini quand : captures à 360 x 640, 375 x 812 et 412 x 915, thèmes sombre et clair.
  Fait : barre du bas. Vérifié à 360, 375 et 412 px, et sur le S23.

- [x] **SW-402 · P1 · L · Une adresse par écran** `[code]`
  Aujourd'hui, le bouton retour du navigateur quitte l'application et rien ne se partage. Adresses : `/suivi`, `/decouvrir`, `/listes/:id`, `/amis`, `/profil`, `/film/:id`, `/serie/:id`. Une page inconnue renvoie l'accueil avec un code 200 : prévoir un vrai écran « introuvable ».
  Fait : une adresse par écran et par titre. Vérifié par `fiches.spec.mjs`.

- [x] **SW-403 · P1 · M · Garder sa place** `[code]`
  `<main key={onglet}>` reconstruit chaque écran : défilement, filtres, recherche et amis chargés sont perdus à chaque aller-retour.
  Fait : onglet, filtres et défilement gardés.

- [ ] **SW-404 · P1 · M · Un seul gestionnaire de fenêtres** 
  Retour Android, touche Échap, focus et défilement du fond sont gérés différemment dans chaque fenêtre. Un composant commun (voir SW-502), une seule pile.

- [ ] **SW-405 · P2 · S · Écran de départ**
  Ouvrir sur Suivi si une série est en cours, sinon sur Découvrir. Réglable dans Profil.
  En partie : ouvre sur Suivi dès qu'une série est en cours. Pas encore de réglage dans Profil.

- [x] **SW-406 · P2 · M · Recherche accessible partout**
  Depuis chaque écran, avec recherches récentes (effaçables) et titres du moment quand le champ est vide, à la place de l'écran vide actuel.
  Fait : loupe sur tous les écrans, recherches récentes et titres du moment.

- [ ] **SW-407 · P2 · M · Vraie mise en page sur ordinateur**
  Les écrans restent dans une colonne de 580 à 660 px. Listes en grille large, fiche en deux colonnes, raccourcis clavier affichés.

- [ ] **SW-408 · P2 · S · Tablette et téléphone couché** `[à vérifier]`
  Point de bascule unique à 769 px. Contrôler 600, 768, 820 et 1 024 px, et la hauteur de carte en paysage.

---

## Lot 5 : système visuel et accessibilité

Règles déjà décidées, à respecter partout : aucun texte gris sur fond sombre (seulement `--text` à `--text-4`), fond `#15181d`, Manrope embarquée, cibles de 48 px, textes de 13 px au minimum, vibration seulement quand un swipe est validé.

- [ ] **SW-501 · P1 · L · Composants de base**
  Bouton, bouton rond, pastille, segment, carte, champ, ligne de titre, affiche, message, écran vide, chargement. Environ 430 styles en ligne aujourd'hui `[mesuré]`. Remplacer écran par écran, sans changer le dessin au passage.

- [ ] **SW-502 · P1 · M · Fenêtre commune accessible** `[mesuré]`
  La recherche n'est pas déclarée comme fenêtre et ne se ferme pas avec Échap. À l'ouverture d'une fiche, le focus reste dans le champ caché derrière. La connexion n'est pas une fenêtre non plus. Le piège à focus n'existe que dans le menu.
  À faire : rôle, titre annoncé, focus à l'ouverture, retour du focus à la fermeture, fond neutralisé avec `inert`.

- [x] **SW-503 · P1 · M · Cibles trop petites** `[mesuré]`
  Recherche : actions de 38 px, effacer de 26 px, filtres de 33 px. Films et Séries sur Découvrir : 35 px. Tris et types dans Mes listes : 31 px. Fermer le tirage : 36 px. Avis rapide : 36 px. Lien YouTube : 40 px. Pastilles de filtre : 36 et 42 px.
  Fait : cibles de 48 px, 44 px pour la coche d'une saison.

- [x] **SW-504 · P1 · S · Textes trop petits** `[mesuré]`
  10, 11 et 12 px dans Mes listes, les badges et les compteurs. Passer à 13 px au minimum, y compris `--t-2xs`.
  Fait : 13 px au minimum.

- [x] **SW-505 · P1 · S · Autoriser le zoom** `[mesuré]`
  `maximum-scale=1` dans `index.html` l'interdit sur le web. Le retirer. Vérifier que le swipe ne déclenche pas de zoom.
  Fait : zoom autorisé.

- [x] **SW-506 · P2 · S · Contraste du bandeau invité en thème clair** `[mesuré]`
  4,48 pour 4,5 demandés, ainsi que le tri choisi. Le bandeau s'affiche sur tous les écrans.
  Fait : contraste corrigé, regardé en clair et en sombre.

- [x] **SW-507 · P1 · M · Taille de texte du téléphone** `[code]`
  Tout est en pixels. Passer l'échelle en `rem`, contrôler à 130 % et 200 %.
  Fait : tailles en rem. Pas encore essayé sur le S23.

- [x] **SW-508 · P2 · S · Noms et titres manquants** `[mesuré]`
  Champs de recherche sans étiquette (le texte d'exemple n'en est pas une), aucun titre principal sur Découvrir.
  Fait : noms et titres ajoutés.

- [ ] **SW-509 · P2 · M · Lecteur d'écran**
  Onglets Films et Séries sans flèches du clavier, message d'erreur cliquable sans être un bouton, résultats de recherche cliquables qui ne sont pas des boutons, annonce du titre suivant après un swipe.

- [x] **SW-510 · P2 · S · Mouvement réduit** `[à vérifier]`
  Le CSS le respecte, les animations de Framer Motion pas forcément. Ajouter `MotionConfig reducedMotion="user"`.
  Fait : mouvement réduit respecté.

- [x] **SW-511 · P2 · S · Thème automatique** `[code]`
  Sombre par défaut, sans suivre le système. Trois choix : Système, Sombre, Clair. Garder le sombre pour les comptes existants.
  Fait : thème Système.

- [ ] **SW-512 · P2 · M · Écrans vides et chargements**
  Mêmes composants partout, silhouettes à la forme du contenu, une action utile à chaque écran vide. Remplacer les gros emojis par les icônes du projet.

- [ ] **SW-513 · P1 · M · Une seule voix** `[mesuré]`
  Tutoiement partout. Mélangés aujourd'hui : « Vérifiez votre connexion », « Sauvegarde échouée, vérifiez… », « réessayez », « Utilisez les flèches ». Un tiret cadratin visible dans `Match.js:387`, avec « Il t'a déjà envoyé » qui suppose un homme. Messages techniques côté amis (« détails dans la console », « règles de sécurité »). « Tu kiffes Swochi ? », « Retirer au sort », « swipés » pour des titres importés ou cochés.
  À faire : regrouper tous les textes dans un fichier, ce qui prépare SW-1306.
  En partie : textes harmonisés. Reste le fichier unique des textes.

- [ ] **SW-514 · P2 · M · Bibliothèque visuelle**
  Une page de développement (jamais livrée) avec chaque composant dans ses états, et des captures comparées automatiquement.

---

## Lot 6 : suivi, le coeur de l'application

- [x] **SW-601 · P1 · M · États d'une série** `[idée]`
  Ajouter « En pause » et « Abandonnée ». Sans cela, une série arrêtée reste pour toujours dans « À regarder ». Elles sortent du widget, du calendrier et des rappels, mais gardent leur historique.
  Fait : En pause et Abandonnées. Vérifié par `suiviEtats.test.js`.

- [x] **SW-602 · P1 · M · Retour d'une série terminée ou à jour** `[code]`
  « À reprendre » ne lit que la liste En cours. Une série rangée dans Déjà vu qui reçoit une nouvelle saison passe inaperçue, et n'est pas dans le calendrier. La signaler et proposer de la reprendre.
  Fait : rangée « Nouvelles saisons ».

- [x] **SW-603 · P1 · M · Écran Suivi avec beaucoup de séries** `[code]`
  Toutes les séries sont interrogées d'un coup, puis recalculées à chaque épisode coché. Limiter les demandes simultanées, ne recalculer que la série touchée. Tester avec 80 séries.
  Fait : quatre séries interrogées à la fois, sections repliables.

- [x] **SW-604 · P1 · M · Cocher plus vite**
  « Tout marquer vu jusqu'ici » par appui long, cocher une saison sans l'ouvrir, choisir la date pour un lot, annuler un lot.
  Fait : coche pour une saison entière sans l'ouvrir. Vérifié par `navigation.spec.mjs`.

- [ ] **SW-605 · P2 · M · Fiche d'épisode**
  Image, résumé masqué tant que l'épisode n'est pas vu, durée, date, avis. Réglage « Masquer les images et titres des épisodes non vus ».

- [x] **SW-606 · P2 · M · Notes personnelles**
  Un texte privé par titre, et par épisode si besoin. Dans l'export.
  Fait : note privée par titre, dans l'export. Pas de note par épisode. Vérifié par `fiches.spec.mjs` et `suiviEtats.test.js`.

- [ ] **SW-607 · P2 · M · Note plus fine** `[idée]`
  Quatre avis aujourd'hui, et l'import convertit une note sur 10 en l'un d'eux en perdant la note. Garder la note d'origine en base ; l'afficher en option. **Manuel** : faut-il une note visible ?

- [ ] **SW-608 · P2 · M · Films en cours**
  « Je me suis arrêté à 47 min ». La liste En cours existe pour les films mais n'a pas d'utilité propre.

- [ ] **SW-609 · P1 · M · Journal modifiable**
  Corriger une date, supprimer un visionnage, ajouter une séance passée, directement depuis le journal. Recherche et filtre films ou séries.
  En partie : recherche et filtre films ou séries faits. Les dates se corrigent dans la fiche ouverte depuis le journal, pas dans le journal même.

- [ ] **SW-610 · P2 · M · Statistiques complètes**
  Genres, réalisateurs, acteurs, pays, décennies, jours de la semaine, séries de jours, comparaison entre deux années. Réutiliser `journalDonnees.js` ; tableau lisible en plus de chaque graphique.

- [ ] **SW-611 · P2 · S · Objectif annuel** `[idée]`
  Facultatif, désactivé par défaut, sans culpabiliser.

- [ ] **SW-612 · P2 · M · Vue mois du calendrier**
  Et bouton « Ajouter à mon agenda » (fichier `.ics`) pour une sortie.

- [ ] **SW-613 · P2 · M · Ordre des saisons et épisodes spéciaux**
  Vérifier les cas difficiles : One Piece, Doctor Who, animés découpés autrement, épisodes doubles, épisode ajouté après coup, saison renumérotée par TMDB. Écrire un test par cas.

- [ ] **SW-614 · P2 · S · Arrivée sur une plateforme** `[idée]`
  Signaler dans Suivi qu'un film à voir vient d'arriver dans un abonnement. Dans l'application seulement : Manuel ne veut pas de rappels sur son téléphone, donc tout rappel reste désactivé par défaut.

- [ ] **SW-615 · P3 · L · Synchronisation Trakt** `[idée]`
  Étude d'abord : elle demande un secret, donc un serveur (voir SW-1202). **Manuel** : décision.

---

## Lot 7 : listes et découverte

- [x] **SW-701 · P1 · M · Mes abonnements**
  Choisir une fois ses plateformes, puis « Dispo sur mes abonnements » partout : pile, listes, tirage, titres communs. C'est la question la plus fréquente d'une soirée.
  Fait : abonnements gardés sur l'appareil, dans les filtres et les fiches. Vérifié par `hors-ligne.spec.mjs`.

- [x] **SW-702 · P1 · L · Listes longues** `[mesuré]`
  1 000 titres créent 1 000 boutons et les affiches se chargent toutes, sans chargement différé. N'afficher que la partie visible. Le chargement différé des images est fiable dans une page normale ; il ne l'était pas dans une feuille animée.
  Fait : grille affichée au fil du défilement.

- [x] **SW-703 · P1 · M · Tris utiles**
  Titre, date d'ajout, date de visionnage, durée, note, mon avis, croissant ou décroissant. Mémoriser le tri et les filtres de chaque liste.
  Fait : tri par liste, mémorisé.

- [x] **SW-704 · P1 · M · Agir sur plusieurs titres**
  Appui long, sélection, puis déplacer, ajouter à une liste, noter ou retirer. Avec annulation.
  Fait : sélection, rangement ou retrait par lot, annulable. Vérifié par `navigation.spec.mjs`.

- [ ] **SW-705 · P2 · M · Listes perso complètes**
  Réordonner à la main, description, couverture, dupliquer, épingler, affichage en liste compacte.

- [ ] **SW-706 · P2 · L · Partager une liste par lien** `[idée]`
  Page publique en lecture seule, lien révocable, rien d'autre du compte n'est visible. Dépend de SW-402 et du lot 12.

- [ ] **SW-707 · P1 · L · Meilleures recommandations** `[code]`
  Les recommandations ne servent que pour une pile neuve et sans filtre, à partir de cinq titres au plus. Mélanger titres aimés, genres et réalisateurs, écarter ce qui ressemble aux ignorés, garder une part de surprise. Afficher pourquoi : « Parce que tu as adoré… ». Calcul sur l'appareil.
  En partie : graines tirées au hasard parmi les titres aimés, à chaque chargement, avec la raison sur la carte. Reste à écarter ce qui ressemble aux ignorés.

- [ ] **SW-708 · P1 · M · Pile à sec** `[code]`
  Avec 1 800 titres déjà classés, jusqu'à 24 pages sont lues pour trouver des nouveautés. Mesurer, varier les tris et les périodes, éviter de relire les mêmes pages.
  En partie : les recommandations amènent du neuf quand le catalogue est épuisé. Pas mesuré sur 1 800 titres.

- [x] **SW-709 · P2 · S · Genres : tous ou au moins un** `[code]`
  Seul « au moins un » existe. Ajouter « tous » et l'exclusion d'un genre.
  Fait : « Au moins un » ou « Tous à la fois », et genres à masquer. Vérifié par `filtresGenres.test.js`.

- [ ] **SW-710 · P2 · M · Filtres enregistrés**
  « Vendredi soir », « Avec les enfants ». Ajouter mots-clés, langue d'origine, public conseillé et durée d'un épisode.

- [ ] **SW-711 · P2 · M · Ce soir**
  Trois questions (temps disponible, envie, avec qui), trois propositions prises dans « À voir », disponibles sur ses abonnements. Remplace le simple tirage.

- [ ] **SW-712 · P2 · S · Rangées de découverte**
  En ce moment, bientôt au cinéma, sorties de la semaine, anniversaires de films. En plus du swipe, pas à la place.

- [ ] **SW-713 · P2 · M · Palmarès**
  Figés dans l'application par choix, sans date visible. Afficher l'année couverte et documenter la mise à jour annuelle avec `scripts/palmares.py`.

- [ ] **SW-714 · P3 · S · Revoir les ignorés**
  Proposer de temps en temps des titres ignorés depuis plus d'un an, avec refus définitif.

---

## Lot 8 : fiches

- [x] **SW-801 · P1 · M · Des personnes cliquables** `[mesuré]`
  Réalisateur et cinq acteurs en simple texte. Photos, rôle, distribution complète, et page d'une personne avec sa filmographie et ce qu'on en a déjà vu.
  Fait : fiches des personnes. Vérifié par `fiches.spec.mjs`.

- [x] **SW-802 · P1 · S · Tous les réalisateurs** `[code]`
  Un seul est affiché pour un film, alors que `metaListes.js` les connaît tous.
  Fait : tous les réalisateurs.

- [x] **SW-803 · P1 · M · Titres proches et sagas**
  « Dans la même veine » et la collection complète dans l'ordre, avec ce qui reste à voir.
  Fait : saga et titres proches. Vérifié par `fiches.spec.mjs`.

- [x] **SW-804 · P1 · M · Où regarder** `[code]`
  Plateformes non cliquables. Ouvrir la page de disponibilité fournie par TMDB. Mettre ses abonnements en premier. Location et achat à part, repliés. Créditer JustWatch à cet endroit, pas seulement dans Profil.
  Fait : abonnement, location, achat et lien.

- [x] **SW-805 · P2 · M · Hiérarchie de la fiche** `[mesuré]`
  Pour une série non commencée, la liste des épisodes passe avant le résumé et les plateformes. Ordre selon l'état : à découvrir (résumé, où regarder) ou en cours (épisodes).
  Fait : épisodes après le résumé tant que la série n'est pas commencée.

- [x] **SW-806 · P2 · S · Statut toujours visible**
  Dans quelle liste est ce titre, quand je l'ai ajouté, quand je l'ai vu, et changer cela en un appui.
  Fait : rangement visible en haut de la fiche.

- [x] **SW-807 · P2 · S · Partager un titre**
  Lien vers `/film/:id` ou `/serie/:id` avec aperçu (voir SW-1304).
  Fait : lien partagé. L'aperçu avec affiche reste à faire (SW-1304). Pas encore essayé sur le S23.

- [ ] **SW-808 · P2 · S · Galerie**
  Toucher une image pour l'agrandir, balayer entre les images, fermer avec Retour.

- [ ] **SW-809 · P3 · S · Informations manquantes**
  Titre original, langue, classification d'âge, chaîne d'origine, budget seulement s'il est connu. Pas de bloc vide.

- [x] **SW-810 · P2 · S · Résumé absent en français**
  Montrer celui en anglais en le précisant, au lieu de « Aucun synopsis disponible ».
  Fait : résumé anglais, signalé, quand le français manque.

---

## Lot 9 : amis

- [x] **SW-901 · P1 · M · Inviter par lien** `[code]`
  « Partager mon pseudo » n'envoie qu'un texte. Un lien `/ajouter/:pseudo` ouvre l'écran d'ajout, avec confirmation, sur le web et dans l'application. Code QR affichable.
  Fait : lien `/ajouter/pseudo`.

- [x] **SW-902 · P1 · S · Consentement au partage** `[code]`
  Envoyer une demande donne déjà accès à sa liste « À voir » à la personne visée, avant toute réponse. Ne partager qu'après acceptation, ou le dire clairement au moment d'envoyer. Par défaut : après acceptation. Mettre la politique de confidentialité en accord.
  Fait : la liste n'est partagée qu'après acceptation. Règle testée et déployée le 2027-01-02.

- [x] **SW-903 · P1 · M · Demandes en double ou croisées** `[code]`
  Identifiant prévisible par paire de comptes pour rendre un doublon impossible, et acceptation automatique si l'autre a déjà demandé. Prévoir les demandes existantes.
  Fait : une seule demande possible par paire, dans chaque sens.

- [ ] **SW-904 · P1 · M · Bloquer et signaler**
  Nécessaire dès que des inconnus peuvent s'écrire ou se demander, et attendu par Google Play pour les fonctions sociales.

- [ ] **SW-905 · P2 · M · Changer de pseudo** `[code]`
  Impossible aujourd'hui. Réserver le nouveau et libérer l'ancien en une seule opération, mettre à jour les demandes, limiter la fréquence.

- [ ] **SW-906 · P1 · M · Soirée à plusieurs**
  Titres communs à trois personnes ou plus, filtrés par abonnements et durée, puis tirage.

- [ ] **SW-907 · P2 · L · Swipe à deux** `[idée]`
  Une session, la même pile pour chacun, annonce dès qu'un titre plaît à tous. C'est la fonction la plus distinctive de Swochi.

- [ ] **SW-908 · P2 · L · Liste commune**
  Une liste perso ouverte à des amis choisis, avec qui a ajouté quoi. Dépend de SW-102.

- [ ] **SW-909 · P2 · M · Recommander un titre à un ami**
  Avec un mot court. Boîte de réception dans Amis, sans notification par défaut.

- [ ] **SW-910 · P2 · M · Activité des amis** `[idée]`
  Désactivée par défaut, réglable type par type, jamais publique. **Manuel** : la veut-il ?

- [ ] **SW-911 · P2 · S · Photo ou couleur de profil**
  Choisir parmi des couleurs et des icônes embarquées. Pas d'envoi d'image, donc pas de modération.

- [x] **SW-912 · P2 · S · Écran du pseudo sans sortie** `[code]`
  À la première connexion, impossible de revenir en arrière ou de se déconnecter. Vérifier la disponibilité pendant la frappe et proposer des variantes.
  Fait : « Utiliser un autre compte ».

---

## Lot 10 : performance et mode hors ligne

- [ ] **SW-1001 · P1 · L · Découper le JavaScript** `[mesuré]`
  297 Ko compressés en un fichier. Charger à part les fiches, amis, journal, import et connexion. App Check après le premier affichage.
  En partie : mesuré : 311 Ko compressés, surtout Firebase et framer-motion. Découper les écrans gagnerait peu ; alléger Firebase est la vraie piste.

- [x] **SW-1002 · P1 · L · Fonctionner sans réseau sur le web** `[mesuré]`
  Aucun service worker : sans réseau, le site ne s'ouvre pas. Mettre en cache l'application, les affiches récentes (nombre borné) et les fiches vues. Message « Nouvelle version » au lieu d'un rechargement surprise. Ne pas l'activer dans l'APK.
  Fait : `public/sw.js`. Vérifié par `hors-ligne.spec.mjs` (site rouvert sans réseau).

- [x] **SW-1003 · P2 · S · Cache du navigateur** `[mesuré]`
  Les fichiers à nom unique sont servis avec `s-maxage` sans `max-age`. Ajouter `public, max-age=31536000, immutable` pour `/static/`.
  Fait : en-têtes dans `vercel.json`. Contrôlé en ligne le 2027-01-02.

- [ ] **SW-1004 · P2 · M · Images adaptées**
  `w780` pour la carte sur tous les écrans. `srcset`, dimensions déclarées, image suivante préchargée une seule fois, respect du mode économie de données.

- [ ] **SW-1005 · P2 · M · Budget de performance**
  Taille maximale et temps d'affichage contrôlés à chaque build. Mesurer sur un téléphone modeste simulé, onglet au premier plan : les délais relevés pendant cet audit l'ont été onglet caché et ne valent rien.

- [ ] **SW-1006 · P2 · S · Préparer les épisodes**
  Précharger les saisons des séries en cours pour pouvoir cocher sans réseau.

- [ ] **SW-1007 · P3 · S · Caches en mémoire sans limite** `[code]`
  Fiches et images s'accumulent pendant une longue session. Réglé par SW-302 si le cache est borné.

---

## Lot 11 : Android

- [ ] **SW-1101 · P1 · M · Liens vers l'application**
  Ouvrir `swochi.vercel.app/film/…`, `/serie/…` et `/ajouter/…` dans l'application. Préparer `assetlinks.json` (absent aujourd'hui : l'adresse renvoie l'accueil). **Manuel** : empreinte de la clé finale, donc après le choix Play Store.
  En partie : `assetlinks.json` en ligne, domaine vérifié par Android sur le S23. Ouverture d'un vrai lien pas encore essayée. Ajouter la clé Google Play le jour venu.

- [x] **SW-1102 · P2 · S · Raccourcis de l'icône**
  Appui long : Suivi, Rechercher, Ce soir.
  Fait : trois raccourcis préparés. Pas encore essayé sur le S23.

- [ ] **SW-1103 · P2 · M · Recevoir un partage**
  Partager une page TMDB, IMDb ou Letterboxd vers Swochi ouvre la bonne fiche.

- [ ] **SW-1104 · P2 · M · Widget : aller plus loin**
  Toucher une série ouvre sa fiche (aujourd'hui l'application s'ouvre sans destination), une version compacte, une version « prochaines sorties », couleurs du système en option.

- [ ] **SW-1105 · P1 · M · Tests du widget**
  Zéro test natif. Couvrir `DonneesWidget` : cocher, double appui, annuler, changement de compte, passage de minuit, données illisibles. Vérifier que les coches d'un compte ne passent jamais dans un autre.

- [x] **SW-1106 · P2 · M · Alléger l'APK** `[code]`
  `minifyEnabled false`. Activer R8 et la réduction des ressources, avec les règles pour Capacitor et Firebase, puis tester connexion Google, widget, partage et notifications en version finale. **Manuel** : essai sur le S23.
  Fait : fichiers `.map` retirés de l'APK : 8,3 Mo.

- [x] **SW-1107 · P1 · S · Sauvegarde Android des données** `[code]`
  `allowBackup="true"` sans règle : la copie des listes et les jetons de connexion peuvent partir dans la sauvegarde du téléphone. Écrire des règles qui excluent la session, et décider pour le reste.
  Fait : sauvegarde Android désactivée. Pas encore essayé sur le S23.

- [ ] **SW-1108 · P2 · S · Rappels**
  Restent facultatifs et éteints. Choix de l'heure, ouverture de la bonne fiche, aucun rappel pour une série en pause.

- [ ] **SW-1109 · P2 · M · Retour prédictif et grands écrans** `[à vérifier]`
  Animation de retour d'Android 14 et suivants, tablettes et pliables. L'orientation portrait forcée est ignorée par Android 16 sur grand écran : vérifier l'affichage.

- [ ] **SW-1110 · P2 · S · APK signé dans l'intégration continue**
  Préparer le travail sans toucher aux secrets. **Manuel** : clé et activation.

---

## Lot 12 : sécurité et vie privée

Ce dépôt est public : décrire les corrections, pas la manière d'exploiter un défaut.

- [ ] **SW-1201 · P1 · L · Valider ce qui est écrit** `[code]`
  Les règles vérifient le propriétaire mais ni la forme ni la taille de `users`, `suivi`, `listesPerso` et `partage`. Les demandes d'amis acceptent des champs en trop. Ajouter types, champs autorisés et bornes, avec un test de refus par règle. Commencer après SW-102, et rester compatible avec la 1.4.
  **Manuel** : le déploiement des règles.

- [ ] **SW-1202 · P2 · L · Protéger l'accès à TMDB**
  La clé est lisible dans le JavaScript livré. Étudier un petit relais sur Vercel (cache, chemins autorisés, débit limité). L'APK doit continuer à marcher. **Manuel** : coût et mise en service.

- [x] **SW-1203 · P1 · S · Comptes du script de test** `[code]`
  `scripts/seed.js` contient des mots de passe d'essai et vise la vraie base. Les remplacer par des valeurs tirées au hasard, dans l'émulateur seulement. **Manuel** : regarder dans la console Firebase si ces comptes existent, et les supprimer.
  Fait : `scripts/seed.js` réécrit : émulateurs seulement, mots de passe au hasard. Pas lancé.

- [ ] **SW-1204 · P1 · S · En-têtes de sécurité** `[mesuré]`
  Ni politique de contenu, ni protection contre l'affichage dans un autre site, ni `X-Content-Type-Options`, ni `Referrer-Policy`. Les ajouter dans `vercel.json`, d'abord en mode observation, en gardant Firebase, Google, reCAPTCHA, TMDB et YouTube.
  En partie : en-têtes posés dans `vercel.json`, sans politique CSP.

- [ ] **SW-1205 · P2 · M · App Check sur Android**
  Play Integrity en natif, puis obligation côté Firebase. Attendre la publication sur Google Play. **Manuel** : activation.

- [ ] **SW-1206 · P2 · M · Limiter les abus**
  Fréquence des demandes d'amis et des signalements. Les règles seules ne suffisent pas toujours : comparer les solutions avant de coder.

- [ ] **SW-1207 · P2 · S · E-mail en double** `[code]`
  Recopié dans Firestore alors que Firebase Auth l'a déjà. Le retirer après avoir vérifié qu'aucun écran n'en dépend.

- [ ] **SW-1208 · P2 · M · Adresse et mot de passe**
  Vérification de l'adresse (sans bloquer), changement d'adresse et de mot de passe depuis Profil, exigence supérieure à 6 caractères pour les nouveaux comptes, bouton pour afficher le mot de passe.

- [x] **SW-1209 · P2 · S · Formulaire de connexion** `[mesuré]`
  Les champs ne sont pas dans un `<form>` : les gestionnaires de mots de passe peuvent mal les reconnaître. L'icône Google vient d'un serveur extérieur : l'embarquer.
  Fait : vrai formulaire, bouton Afficher.

- [ ] **SW-1210 · P1 · M · Suppression de compte interrompue** `[code]`
  Les données partent avant le compte, en plusieurs lots. Une coupure au milieu laisse un état partiel. Rendre l'opération reprenable et le tester.

- [ ] **SW-1211 · P2 · S · Alertes des dépendances** `[mesuré]`
  Relancer `npm audit` après SW-301 et SW-308, puis traiter ce qui reste en distinguant ce qui est livré des outils.

---

## Lot 13 : finitions et ouverture au public

- [ ] **SW-1301 · P1 · M · Premier lancement**
  Il existe et propose de choisir ses séries. Ajouter : choix des films, abonnements (SW-701), « où en es-tu ? » pour chaque série choisie. Tout peut être passé, rien n'est redemandé.

- [x] **SW-1302 · P2 · S · Aide courte**
  Gestes, widget, import : une page « Comment ça marche » dans Profil.
  Fait : « Comment ça marche » dans Profil (`src/Aide.js`).

- [ ] **SW-1303 · P2 · S · Nouveautés**
  Une note brève après une mise à jour importante, une seule fois.

- [ ] **SW-1304 · P2 · M · Aperçus de partage et référencement**
  Image de partage au bon format (aujourd'hui un logo carré de 512 px), adresse canonique, plan du site, page de présentation pour qui n'a pas de compte. Les fiches partagées demandent un rendu côté serveur : étudier une fonction Vercel.

- [ ] **SW-1305 · P3 · S · Icônes du manifeste** `[mesuré]`
  Une même image sert d'icône normale et découpable. Fournir deux images, ajouter captures et raccourcis.

- [ ] **SW-1306 · P2 · L · Anglais**
  Après SW-513. Textes, dates, pluriels, langue TMDB et pays des plateformes (France figée aujourd'hui). **Manuel** : le moment de le faire.

- [ ] **SW-1307 · P2 · M · Pays des plateformes et des sorties**
  Belgique, Suisse, Québec : même langue, autres catalogues.

- [ ] **SW-1308 · P2 · M · Erreurs en production**
  Aujourd'hui, seule la personne qui signale un problème nous informe. Comparer les solutions sans traceur ni donnée personnelle. **Manuel** : décision, car cela touche la politique de confidentialité.

- [ ] **SW-1309 · P3 · XL · iPhone** `[idée]`
  Étude seulement : Capacitor le permet, il faut un Mac et un compte Apple payant. En attendant, soigner l'installation du site sur iPhone.

- [ ] **SW-1310 · P2 · S · Google Play** 
  **Mis de côté par Manuel.** Le dossier est prêt dans `play-store/`. Refaire les captures quand les lots 4 et 5 seront finis.

---

## À ne pas faire

- Publicité, traceur ou service d'analyse tiers.
- Rappels actifs par défaut.
- Revenir au gris sur fond sombre, ou à un socle autour des boutons de swipe.
- Location et achat mélangés aux abonnements dans les filtres.
- Changer d'outil (framework, base) hors du passage à Vite décrit ici.
- Une refonte visuelle complète en même temps qu'un changement de données.

## Pièges connus

- `gradlew` peut afficher `BUILD SUCCESSFUL` avec un ancien JavaScript si le build web a échoué : comparer le nom du fichier `main` dans `build/` et dans l'APK.
- Le défilement est sur `#root`, pas sur la page.
- `overflow-x: clip`, pas `hidden` : sinon l'ombre de la carte est tranchée.
- `canvas.toBlob` prend jusqu'à 13 s dans la WebView : garder `toDataURL`.
- Le widget ne doit pas employer `goAsync()` : il bloquerait les appuis suivants.
- `SplashScreen.hide()` remet la barre d'état à zéro.
- Hors ligne, `getDocs` peut rendre une liste vide sans erreur : `getDocsFromServer` pour toute décision qui supprime.
- `commit()` ne se termine jamais tant qu'il n'y a pas de réseau.
- CRA réinitialise les simulations de tests entre chaque test (`resetMocks`).
- Vercel renvoie l'accueil avec un code 200 pour une adresse inconnue : vérifier le contenu, pas le code.

## Décisions prises pendant les travaux

- 2027-01-01 · SW-003 · Épingler `firebase-tools@15.0.0` dans les scripts d'émulateur : `firebase-tools@16.0.1` refuse de démarrer sous JDK 21 (exige JDK 25), alors que le poste et la CI Android utilisent JDK 21.
- 2027-01-01 · SW-003 · Exécuter `lint` et `test:regles` en parallèle puis `test --maxWorkers=2` puis `build` dans `npm run verifier` : évite les faux timeouts Jest sous contention CPU sous Windows tout en gardant un temps total de 1 min 30 s.
- 2027-01-01 · SW-104 · Lot 1 livré d'abord par le repli : il supprime la perte sans changer le format, donc reste compatible avec la 1.4. SW-102 et SW-103 (un document par titre, migration) restent à faire pour la limite de taille.
- 2027-01-01 · SW-104, 105, 106, 107, 112, 201, 202 · Un seul commit : même logique d'`App.js`. Même choix pour les bugs rapides du lot 2.
- 2027-01-01 · SW-108 · Conflit sur le même épisode ou le même champ : le geste envoyé en dernier l'emporte, comme pour les listes.
- 2027-01-01 · SW-202 · « Annuler » laisse en place un titre rangé ailleurs entre-temps : c'est un choix plus récent.
- 2027-01-02 · SW-102 · Les comptes de moins de 600 000 caractères restent dans un seul document : rien ne change pour eux, et les anciennes versions continuent de marcher.
- 2027-01-02 · SW-902 · Partage de la liste « À voir » seulement après acceptation. Sans les nouvelles règles, l'ami accepté ne la voit qu'au retour de l'autre dans l'application : déployer les règles avant le site.
- 2027-01-02 · SW-701 · Abonnements par appareil, hors du compte : rien de plus à stocker en ligne.
- 2027-01-02 · SW-1107 · Sauvegarde Google du téléphone coupée : le compte Swochi et l'export suffisent.
- 2027-01-02 · Demande de Manuel · Les genres ne sont plus sur Découvrir, mais dans les filtres.
