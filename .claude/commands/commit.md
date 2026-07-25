---
description: Analyse les modifications et cree un ou plusieurs commits propres
argument-hint: [consigne optionnelle, ex "un seul commit" ou "ne touche qu'aux docs"]
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git add:*), Bash(git commit:*), Bash(git log:*), Bash(git check-ignore:*), Read, Grep
---

Cree le ou les commits correspondant a l'etat actuel du depot.

Consigne particuliere de l'utilisateur (peut etre vide) : $ARGUMENTS

## Marche a suivre

1. Etablir l'etat reel : `git status --short`, `git diff`, `git diff --staged`, et
   `git log --oneline -10` pour retrouver le style des messages precedents.

2. **Controle de securite, avant toute chose.** Verifier qu'aucun fichier sur le point
   d'etre commite ne contient de secret ni de donnee personnelle : cle d'API, jeton,
   mot de passe, adresse IP, adresse email, chemin absolu contenant le nom
   d'utilisateur, contenu de `.env` ou de `rclone.conf`. Verifier aussi qu'aucun
   fichier de base de donnees ni le dossier `private/` ne se retrouve indexe.
   Au moindre doute, s'arreter et demander plutot que commiter.
   La reference est `docs/SECURITE.md`.

3. Regrouper les modifications en commits **coherents** : un commit repond a une seule
   intention. Ne pas melanger une correction de bug avec une reorganisation de fichiers.
   S'il n'y a qu'une seule intention, faire un seul commit. Indexer explicitement les
   fichiers de chaque commit, ne jamais utiliser `git add -A` ni `git add .`.

4. Rediger les messages au format **Conventional Commits**, en anglais :

       <type>(<portee>): <description>

   - Types : `feat`, `fix`, `docs`, `refactor`, `perf`, `test`, `build`, `ci`,
     `style`, `chore`. Choisir selon la nature du changement, pas selon les fichiers
     touches : modifier `db.js` pour corriger un bug donne `fix(db)`, pas `feat(db)`.
   - Portees du projet : `db`, `api`, `scan`, `metadata`, `ui`, `backup`, `docker`,
     `repo`, `deps`. L'omettre si le changement est transverse.
   - Description a l'imperatif present, en minuscule, sans point final, 72 caracteres
     au maximum (`add search filters`, pas `Added search filters.`).
   - Corps facultatif, separe par une ligne vide, expliquant le POURQUOI plutot que le
     quoi : le diff dit deja ce qui a change.
   - Rupture de compatibilite : `!` apres la portee et un pied `BREAKING CHANGE:`.
   - **aucune ligne `Co-Authored-By`, aucune mention d'un assistant, d'un outil ou
     d'un modele, nulle part dans le message**
   - pas d'emoji

   La reference complete, avec les tableaux de types et de portees, est dans
   `CLAUDE.md`. En cas de doute sur une portee, s'y reporter plutot qu'en inventer une.

5. Commiter. **Ne pas pousser** : le push est une demande separee.

6. Rendre compte en une ligne par commit cree, puis afficher `git status --short` final.

## Cas d'arret

- Si le depot est propre, le dire et ne rien faire.
- Si un secret potentiel est detecte, ne rien commiter et le signaler.
- Si la branche courante est `main` et que la modification est importante, proposer une
  branche plutot que de commiter directement, sans l'imposer.
