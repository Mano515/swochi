# Grandes bibliothèques : passage aux blocs (SW-102, SW-103)

Un document Firestore s'arrête à 1 Mio, soit environ 5 000 titres.

| | Format 1 | Format 2 |
|---|---|---|
| Où | `users/{uid}.listes` | `users/{uid}/titres/0` à `15` |
| Pour qui | comptes sous environ 3 000 titres | au-delà |
| Repère | pas de champ `format` | `format: 2` |

- Le passage est automatique, une seule fois, dans la transaction qui fait dépasser 600 000 caractères. Les petits comptes ne changent pas.
- L'ancien contenu est copié dans `users/{uid}/sauvegarde/listes` avant d'être retiré.
- Les versions 1.4 et 1.5 ouvertes sur un compte passé aux blocs affichent des listes vides, mais ne perdent rien : ce qu'elles ajoutent est repris par une version récente.
- Tant que les règles Firestore ne connaissent pas ces blocs, l'application reste au format 1.

**Ordre de mise en service** : déployer `firestore.rules`, puis la nouvelle version.

**Revenir en arrière sur un compte** : remettre `sauvegarde/listes` dans `users/{uid}.listes` et retirer `format`. Les gestes faits depuis le passage seraient perdus : à ne faire qu'en dernier recours.

Vérifié par `e2e/gros-compte.spec.mjs` (6 000 titres sur émulateur) et `src/blocsListes.test.js`.
