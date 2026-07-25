---
description: Verifie qu'aucun secret ni donnee personnelle ne peut fuiter par le depot
allowed-tools: Bash(git status:*), Bash(git log:*), Bash(git grep:*), Bash(git ls-files:*), Bash(git check-ignore:*), Read, Grep
---

Controle complet de ce que le depot expose. A lancer avant de pousser quelque chose
d'important, et obligatoirement avant de passer le depot en public.

Ne rien modifier : ce controle produit un rapport, les corrections sont proposees a la
fin et appliquees seulement si l'utilisateur le demande.

## Points a verifier

1. **Fichiers actuellement suivis** : `git ls-files`. Aucun `.db`, `.sqlite`, `.env`,
   `rclone.conf`, ni quoi que ce soit sous `private/` ne doit apparaitre.

2. **Efficacite du `.gitignore`** : verifier avec `git check-ignore -v` que les chemins
   sensibles sont bien exclus (`private/`, `.env`, `*.db`, `backups/`, `rclone.conf`),
   et que `.env.example` ne l'est PAS. Attention : `git check-ignore` renvoie un code de
   sortie 0 lorsqu'une regle correspond, y compris une regle de negation. Se fier a
   `git status`, pas au code de retour, pour savoir si un fichier est reellement exclu.

3. **Contenu des fichiers suivis** :

       git grep -nE "api[_-]?key|token|secret|password|BEGIN .*PRIVATE KEY"
       git grep -nE "([0-9]{1,3}\.){3}[0-9]{1,3}"
       git grep -nE "/home/[a-z]+|@[a-z0-9.-]+\.(com|fr|net)"

   Les occurrences dans `.env.example` avec une valeur vide sont normales.

4. **Historique**, car un secret retire reste consultable dans les commits passes :

       git log -p | grep -niE "api[_-]?key|token|password|BEGIN .*PRIVATE KEY"

5. **Adresse email des commits** : `git log --format='%ae' | sort -u`. Signaler si une
   adresse personnelle apparait, et rappeler l'alternative `@users.noreply.github.com`
   decrite dans `docs/SECURITE.md`.

## Rapport attendu

Une liste de constats classes du plus grave au plus benin. Pour chacun : ce qui a ete
trouve, ou, et pourquoi c'est un probleme. Terminer par un verdict explicite du type
"le depot peut passer en public" ou "a corriger avant publication", suivi des
corrections proposees.

Si un secret reel a ete pousse, rappeler l'ordre des operations : **revoquer d'abord**,
nettoyer l'historique ensuite.
