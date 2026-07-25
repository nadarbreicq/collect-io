---
description: Met a jour la documentation apres une evolution du projet
argument-hint: [ce qui a change, si ce n'est pas evident dans le diff]
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*), Read, Edit, Grep, Glob
---

Repercute dans la documentation ce qui a change dans le projet.

Ce qui a change (peut etre vide, dans ce cas le deduire du diff) : $ARGUMENTS

## Repartition des documents

Chaque fichier a un role. Ecrire l'information au bon endroit, pas partout :

| Fichier | Role | Y ecrire |
|---|---|---|
| `docs/CONTEXT.md` | Le POURQUOI | Les decisions et leurs raisons, les pistes ecartees et le motif |
| `docs/FONCTIONNEMENT.md` | Le COMMENT | Le parcours des donnees, les sources, le schema de la base, les routes |
| `docs/GLOSSAIRE.md` | Les concepts | Une notion technique nouvelle, expliquee posement |
| `docs/SECURITE.md` | Les limites | Un nouveau secret a proteger, une nouvelle regle |
| `README.md` | La vitrine | Ce qu'un lecteur exterieur doit comprendre en une minute |
| `private/PROFIL.md` | Le personnel | Tout ce qui ne doit pas etre publie. Non suivi par Git |

## Marche a suivre

1. Lire le diff et les fichiers concernes pour comprendre ce qui a reellement change.
2. Reperer ce que la documentation affirme et qui n'est plus vrai. **C'est le point le
   plus important** : une documentation fausse est pire qu'une documentation absente.
3. Mettre a jour les passages concernes. Preferer corriger un paragraphe existant a
   ajouter une section : les documents doivent rester lisibles d'un bout a l'autre, pas
   s'empiler en couches successives.
4. Quand une decision est revisee, dire ce qui a ete retenu ET pourquoi la solution
   precedente a ete abandonnee. C'est ce qui evite d'y revenir six mois plus tard.
5. Verifier la coherence entre documents : un schema de base modifie dans
   `FONCTIONNEMENT.md` doit se retrouver dans le resume de `CONTEXT.md` s'il y figure.

## Conventions de redaction

- En francais, sans accents dans les fichiers de `docs/`, pour rester homogene avec
  l'existant.
- Pas d'emoji.
- Expliquer le pourquoi avant le comment, avec des analogies vers les domaines listes
  dans `private/PROFIL.md`.
- Ne pas commiter : le commit est une operation separee, via `/commit`.
