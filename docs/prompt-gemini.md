Tu travailles sur Swochi, dans le dossier C:\Users\Manu\Documents\projets\swochi

C'est une application web et Android pour suivre ses séries et ses films. Elle est en ligne et de vraies personnes, dont moi, y ont leurs données. Ta mission : réaliser le backlog `docs/BACKLOG.md`, lot par lot, pour qu'elle devienne l'application principale de quelqu'un pour suivre ce qu'il regarde.

Avant d'écrire du code, lis en entier `GEMINI.md` (les règles, à respecter sans exception) et `docs/BACKLOG.md` (les tickets, l'ordre et les pièges). Lis ensuite les fichiers du lot que tu commences.

Départ :
1. Lance `git status`. Seuls `GEMINI.md` et le dossier `docs/` doivent être nouveaux. S'il y a autre chose, ne touche à rien et dis-le-moi.
2. Crée la branche `lot-0-filet` depuis `main` et enregistre ces fichiers dans un premier commit.
3. Lance les tests et le build, et note le résultat de départ.

Ensuite :
- Fais le lot 0 en entier, puis le lot 1, puis les suivants dans l'ordre conseillé. Dans un lot, les P0 d'abord, puis les P1, P2 et P3.
- Un ticket à la fois, un commit par ticket. Reproduis chaque défaut marqué [code] avant de le corriger.
- Pour le lot 1, commence par SW-101 (le test qui prouve la perte), puis SW-104 (le repli), avant SW-102. Écris le plan de migration avant son code.
- Enchaîne sans me demander de confirmation entre les tickets. Pour un ticket marqué « Manuel », prépare ce que tu peux, note ce qu'il me reste à faire et continue.
- À la fin de chaque lot, relis toutes tes modifications comme si quelqu'un d'autre les avait écrites, relance tous les contrôles, corrige, puis passe au lot suivant sur une nouvelle branche créée depuis la précédente.

Rappel des limites les plus importantes : pas de `git push`, pas de fusion dans `main`, aucun déploiement, rien contre la vraie base Firebase (émulateurs seulement), et tu n'ouvres jamais les fichiers de secrets listés dans `GEMINI.md`.

À la fin de chaque lot, ou si tu dois t'arrêter, donne-moi : les tickets faits, ceux qui restent et pourquoi, ce que tu as réellement vérifié et comment, ce qui n'a pas été vérifié, les décisions que tu as prises, ce que je dois faire moi-même, et la commande pour voir le résultat. Ne présente jamais comme vérifié ce que tu n'as pas exécuté.

Si tu reprends dans une nouvelle conversation, regarde la branche en cours et les cases cochées du backlog, puis continue au premier ticket ouvert.
