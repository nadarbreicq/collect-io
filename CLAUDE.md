# CLAUDE.md - conventions du projet

Instructions permanentes pour Claude Code sur ce depot. Lues automatiquement a chaque
session : ce qui est ici n'a pas a etre reexplique.

## Documents a lire avant d'intervenir

| Fichier | Contenu |
|---|---|
| `docs/FONCTIONNEMENT.md` | COMMENT : parcours des donnees, sources, schema de la base |
| `docs/SECURITE.md` | Ce qui ne doit jamais entrer dans le depot |
| `private/` | Contexte, glossaire et profil de l'auteur. Non suivi par Git |

Le dossier `private/` n'existe que sur la machine de l'auteur : le depot etant
publiable, tout ce qui releve de ses choix personnels, de son niveau d'explication
attendu ou de son infrastructure y a ete deplace. Lire son contenu en debut de
session s'il est present, ne rien supposer s'il est absent.

## Commits

Le projet suit **Conventional Commits 1.0.0** (https://www.conventionalcommits.org).
Messages **en anglais**, contrairement a la documentation qui reste en francais.

    <type>(<portee>): <description>

    <corps facultatif>

    <pied facultatif>

### Types

| Type | Quand l'employer |
|---|---|
| `feat` | Ajoute une fonctionnalite visible par l'utilisateur |
| `fix` | Corrige un bug |
| `docs` | Ne touche qu'a la documentation |
| `refactor` | Reecrit du code sans changer son comportement |
| `perf` | Ameliore les performances |
| `test` | Ajoute ou corrige des tests |
| `build` | Touche au systeme de construction ou aux dependances |
| `ci` | Touche a l'integration continue |
| `style` | Mise en forme seule, sans effet sur le sens du code |
| `chore` | Tache d'entretien qui n'entre dans aucune autre categorie |

### Portees propres a ce projet

| Portee | Perimetre |
|---|---|
| `db` | Schema, requetes, migrations, `better-sqlite3` |
| `api` | Routes Express, format des reponses |
| `scan` | Saisie par lecteur de codes-barres, file d'attente, traitement par lot |
| `metadata` | Appels a la BnF, TMDB, Google Books, et rapprochement des fiches |
| `ui` | Frontend servi par Express |
| `backup` | Sauvegarde de la base, rclone, planification |
| `docker` | Dockerfile, docker-compose, deploiement |
| `repo` | Structure du depot, `.gitignore`, conventions, commandes |
| `deps` | Dependances npm |

La portee est facultative : l'omettre quand la modification est transverse.

### Regles de redaction

- Description en anglais, a l'imperatif present (`add`, `fix`, `move`, jamais `added`
  ni `adds`), en minuscule, sans point final, 72 caracteres au maximum.
- Corps facultatif, separe par une ligne vide, expliquant le POURQUOI plutot que le
  quoi : le diff dit deja ce qui a change.
- Rupture de compatibilite : `!` apres la portee (`feat(api)!: ...`) et un pied
  `BREAKING CHANGE: <explication>`.
- **Ne jamais ajouter de ligne `Co-Authored-By`**, ni aucune mention d'un assistant,
  d'un outil ou d'un modele, ni dans le message ni dans le corps d'une pull request.
  L'auteur du depot est le seul signataire.
- Pas d'emoji.

### Exemples

    feat(scan): queue barcodes locally before batch lookup
    fix(db): enable foreign keys on every connection
    feat(metadata): resolve EAN through the BnF SRU catalogue
    docs(db): document the item_supports table
    refactor(api): extract search filters into a dedicated module
    chore(repo): ignore SQLite side files
    feat(api)!: return items as a paginated envelope

### Regles d'usage

- Ne jamais commiter ni pousser sans demande explicite.
- Ne jamais commiter directement sur `main` sans y avoir ete invite.

## Redaction

- Pas d'emoji, nulle part : ni dans le code, ni dans les commentaires, ni dans les
  fichiers Markdown, ni dans les messages de commit.
- Les fichiers de `docs/` sont rediges sans accents. Conserver cette forme pour rester
  homogene avec l'existant.
- Expliquer le pourquoi avant le comment, avec des exemples concrets et des analogies
  vers ce que l'auteur maitrise deja. Les domaines a mobiliser pour ces analogies sont
  decrits dans `private/`, quand ce dossier est present.

## Structure du depot

    .claude/    commandes personnalisees (slash commands)
    .githooks/  garde-fous Git, actives par core.hooksPath
    deploy/     unite systemd pour un demarrage automatique
    docs/       documentation technique, publiable telle quelle
    scripts/    outils hors application (preparation du .env, base d'exemple)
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

- **Ne jamais supprimer de donnees de la base reelle.** Les verifications passent par une
  base jetable, en lancant le serveur avec `DB_PATH` pointant vers un fichier temporaire :

      DB_PATH=/tmp/collectio-test.db node --env-file-if-exists=.env src/server.js

  Un nettoyage en masse du type "supprimer tous les items pour laisser la base propre"
  est interdit : il efface aussi ce que l'utilisateur a saisi entre-temps. C'est arrive,
  et la sauvegarde disponible datait d'un moment ou la base etait deja vide.
- Le fichier SQLite ne se trouve JAMAIS dans le depot. Il vit dans un dossier separe en
  local, dans un volume Docker en production.
- Les cles d'API restent cote serveur. Le frontend ne recoit jamais de cle : il appelle
  l'API du backend, qui appelle TMDB, la BnF ou Google Books.
- **Aucune ressource servie depuis un CDN.** Police, icones, feuilles de style et
  scripts viennent du depot. L'application doit fonctionner sans acces reseau, et
  ouvrir une page ne doit declencher aucune requete vers un tiers.
- Pas de framework ni d'etape de construction cote navigateur : les modules ES sont
  charges tels quels. Une dependance frontend se justifie par ecrit avant d'etre ajoutee.
- Rien de ce que decrit `docs/SECURITE.md` ne doit entrer dans un commit.

## Stack

- Node.js 22 LTS (installe via nvm en local, image `node:22-slim` en Docker)
- Express, `better-sqlite3`
- SQLite, fichier unique, jaquettes stockees en BLOB
- Ouvrir la base avec `PRAGMA foreign_keys = ON` : SQLite desactive les cles etrangeres
  par defaut, sans quoi les contraintes du schema sont sans effet.
