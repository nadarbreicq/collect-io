# CLAUDE.md - conventions du projet

Instructions permanentes pour Claude Code sur ce depot. Lues automatiquement a chaque
session : ce qui est ici n'a pas a etre reexplique.

## Documents a lire avant d'intervenir

| Fichier | Contenu |
|---|---|
| `docs/CONTEXT.md` | POURQUOI : decisions prises, contraintes, historique du projet |
| `docs/FONCTIONNEMENT.md` | COMMENT : parcours des donnees, sources, schema de la base |
| `docs/GLOSSAIRE.md` | Concepts techniques deja expliques, et niveau d'explication attendu |
| `docs/SECURITE.md` | Ce qui ne doit jamais entrer dans le depot |
| `private/PROFIL.md` | Profil de l'auteur et infrastructure. Non suivi par Git |

## Commits

- **Ne jamais ajouter de ligne `Co-Authored-By`**, ni aucune mention d'un assistant, d'un
  outil ou d'un modele dans le message de commit ou dans le corps d'une pull request.
  L'auteur du depot est le seul signataire.
- Messages rediges en francais, a l'imperatif, une ligne de resume courte, puis un corps
  facultatif expliquant le pourquoi plutot que le quoi.
- Ne jamais commiter ni pousser sans demande explicite.
- Ne jamais commiter directement sur `main` sans y avoir ete invite.

## Redaction

- Pas d'emoji, nulle part : ni dans le code, ni dans les commentaires, ni dans les
  fichiers Markdown, ni dans les messages de commit.
- Les fichiers de `docs/` sont rediges sans accents. Conserver cette forme pour rester
  homogene avec l'existant.
- Expliquer le pourquoi avant le comment, avec des exemples concrets et des analogies
  vers ce que l'auteur maitrise deja. Son profil et les domaines a mobiliser pour ces
  analogies sont dans `private/PROFIL.md` : le lire en debut de session.

## Structure du depot

    .claude/    commandes personnalisees (slash commands)
    docs/       documentation du projet, publiable telle quelle
    src/        code du backend Node.js
    public/     frontend servi par Express
    private/    notes personnelles, exclu par .gitignore, jamais pousse

## Commandes disponibles

| Commande | Effet |
|---|---|
| `/commit` | Analyse les modifications, controle qu'aucun secret ne fuit, cree un ou plusieurs commits propres. Ne pousse pas |
| `/verif-secu` | Rapport complet sur ce que le depot expose. A lancer avant toute publication |
| `/maj-doc` | Repercute une evolution du projet dans les bons fichiers de documentation |

Leur definition est dans `.claude/commands/`. Elles sont suivies par Git, donc
disponibles depuis n'importe quelle machine apres un `git pull`.

## Regles absolues

- Le fichier SQLite ne se trouve JAMAIS dans le depot. Il vit dans un dossier separe en
  local, dans un volume Docker en production.
- Les cles d'API restent cote serveur. Le frontend ne recoit jamais de cle : il appelle
  l'API du backend, qui appelle TMDB, la BnF ou Google Books.
- Rien de ce que decrit `docs/SECURITE.md` ne doit entrer dans un commit.

## Stack

- Node.js 22 LTS (installe via nvm en local, image `node:22-slim` en Docker)
- Express, `better-sqlite3`
- SQLite, fichier unique, jaquettes stockees en BLOB
- Ouvrir la base avec `PRAGMA foreign_keys = ON` : SQLite desactive les cles etrangeres
  par defaut, sans quoi les contraintes du schema sont sans effet.
