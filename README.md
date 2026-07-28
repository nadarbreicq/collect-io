# CollectIO

Catalogue personnel de collection physique : films, series, documentaires, spectacles,
concerts, BD, mangas et artbooks. Saisie par lecteur de codes-barres, recuperation
automatique des metadonnees (titre, annee, jaquette, auteurs...), recherche, filtres et
export CSV. Auto-heberge via Docker.

## Statut

Fonctionnel et utilise au quotidien, en reseau local. Le deploiement Docker sur un
serveur reste a faire.

## Objectifs

- Cataloguer tous les types de supports dans un seul outil
- Saisir vite : lecteur de codes-barres USB, scan en masse puis traitement par lot
- Recuperer automatiquement les metadonnees (titre, annee, jaquette, casting...)
- Rechercher et filtrer sa collection facilement
- Suivre les doublons, les prets et les tomes manquants d'une serie, integrales comprises
- Rescanner une fiche ancienne pour reprendre ce que les catalogues ont publie depuis
- Exporter en CSV a tout moment
- Sauvegarder automatiquement la base de donnees (bouton manuel + planification)

## Principe directeur

**Un objet physique = une ligne dans la base.** Le meme film en DVD et en Blu-ray 4K
compte pour deux entrees ; un coffret integrale compte pour une seule.

## Stack technique

- Backend : Node.js 22 / Express
- Base de donnees : SQLite (fichier unique, hors du depot Git), via `better-sqlite3`
- Frontend : modules ES charges directement par le navigateur, sans framework ni etape
  de construction. Police et icones servies depuis le depot, aucune requete vers un CDN
- Deux dependances en tout, toutes deux cote serveur
- Mise en service : service systemd utilisateur en local, image Docker pour un serveur

## Sources de metadonnees

- **BnF**, catalogue general (API SRU) : resout un code-barres EAN ou un ISBN en titre.
  Gratuite, sans cle. C'est le maillon indispensable, car TMDB ne connait pas les
  codes-barres.
- **TMDB** : enrichissement des films et series (jaquette, casting, resume).
- **Google Books** : enrichissement des BD, mangas et artbooks.
- **Open Library** : dernier recours pour les livres, gratuite et sans cle. Prend le
  relais quand Google Books repond 429, ce qui arrive des les premiers lots sans cle.
  Sa recherche par titre alimente l'ecran de choix, ou elle retrouve les editions
  francaises de BD et de mangas avec leur couverture.
- **RAWG** : jeux video (jaquette, annee, plateformes). Cle gratuite recommandee si la
  collection en contient : sans elle, la recherche se rabat sur Wikipedia, dont l'API
  exclut les images non libres et donc les jaquettes de jeux.
- **UPCitemdb** : dernier recours quand aucune source ne connait un code-barres. Sans
  cle, mais limitee a une centaine de requetes par jour, donc appelee en tout dernier.
  Elle reconnait des imports et des DVD anciens que le depot legal francais ignore.

Les jaquettes de BD, comics et mangas sont le point faible de la chaine automatique :
la BnF n'en fournit aucune, et aucune API gratuite ne les couvre correctement.

Pour ces cas, l'application permet de **photographier la jaquette** directement, avec un
repere de cadrage puis un recadrage ajustable. C'est la seule methode qui donne la
jaquette de l'edition reellement possedee. A defaut : ecran de choix parmi des
propositions illustrees, collage depuis le presse-papier, glisser-deposer, fichier ou
adresse. Les details et les pistes ecartees sont dans
[docs/FONCTIONNEMENT.md](docs/FONCTIONNEMENT.md).

La camera exige une adresse securisee : `http://localhost:3000` convient, une adresse
http en reseau local non.

## Structure

La base de donnees vit a cote du depot, jamais dedans :

    collect-io/
    |- collect-io-app/    ce depot Git
    |  |- docs/           documentation du projet
    |  |- src/            code du backend
    |  |- public/         frontend, police et icones embarquees
    |  |- deploy/         unite systemd pour un demarrage automatique
    |  |- scripts/        utilitaires de developpement
    |  |- private/        notes personnelles, non suivi par Git
    |- data/
       |- catalogue.db    la base, hors d'atteinte de Git

## Documentation

| Fichier | Contenu |
|---|---|
| [docs/FONCTIONNEMENT.md](docs/FONCTIONNEMENT.md) | Le fonctionnement detaille, le schema de la base, l'API et les ecrans |
| [docs/SECURITE.md](docs/SECURITE.md) | Ce qui ne doit jamais entrer dans le depot |
| [CLAUDE.md](CLAUDE.md) | Les conventions du projet : commits, redaction, regles absolues |

## Architecture

Le code et la base de donnees sont completement separes :

- Le code (ce depot) est suivi par Git
- La base de donnees vit dans un volume Docker, en dehors du depot, jamais commitee

## Installation

Node 22 ou superieur est requis.

    git clone https://github.com/nadarbreicq/collect-io.git collect-io-app
    cd collect-io-app
    npm install
    npm run dev

L'application ecoute sur http://localhost:3000. Le fichier `.env` est cree
automatiquement a partir de `.env.example` au premier demarrage, et la base de
donnees se cree toute seule dans `../data/catalogue.db`.

Les cles d'API (TMDB, Google Books) sont a renseigner dans `.env` avant de
pouvoir recuperer des metadonnees. La BnF n'en demande aucune.

Activez ensuite le garde-fou anti-fuite, une fois par machine :

    git config core.hooksPath .githooks

Il installe un hook `pre-commit` qui refuse tout commit contenant `.env`, une
base SQLite, `rclone.conf` ou le dossier `private/`. Le `.gitignore` seul ne
suffit pas : il n'agit que sur les fichiers non encore suivis et se contourne
d'un `git add -f`.

### Decouvrir l'application sans rien saisir

Une base d'exemple entierement fictive permet de voir a quoi ressemble une
collection remplie, sans toucher a la vraie base :

    npm run exemple
    DB_PATH=../data/catalogue-exemple.db npm start

Elle contient une trentaine d'objets couvrant les onze types, des collections
completes et d'autres avec des tomes manquants, un vrai doublon, un objet prete,
un coffret mixte et une VHS. Les jaquettes sont generees, les titres et les
personnes sont inventes : rien ne correspond a une oeuvre existante.

### Commandes

| Commande | Effet |
|---|---|
| `npm start` | Demarre le serveur |
| `npm run dev` | Demarre le serveur et le relance a chaque modification |
| `npm run exemple` | Genere une base d'exemple peuplee, dans `../data/catalogue-exemple.db` |

### Verifier que tout fonctionne

    curl http://localhost:3000/health

La reponse indique la version de Node, le chemin de la base, le nombre de lignes
de chaque table et l'etat des sources de metadonnees. Une reponse correcte prouve
d'un coup que le serveur tourne et que la base est trouvee et lisible.

## Ecrans

| Ecran | Role |
|---|---|
| Bibliotheque | Les objets, en etagere ou en grille, avec la progression et ce qui est a surveiller |
| Ajouter | Trois modes : fiche complete, a la suite, par lot |
| Collections | Series et sagas, une case par tome, suivi des manques |
| Personnes | Qui figure dans la collection, fusion des doublons de noms |
| Outils | Statistiques, types d'objets, export CSV, sauvegardes, etat des sources |

Un rail a gauche donne acces aux rayons et a trois coups d'oeil transverses : ce qui
n'est pas encore vu, ce qui est sorti de la maison, les doubles exemplaires. Sous
900 px, il cede la place a une barre d'onglets basse.

La recherche porte sur les titres, mais aussi sur les noms des intervenants, les
editeurs, les emplacements et les notes.

Le theme suit le systeme d'exploitation, avec une bascule manuelle claire / sombre.

## Deploiement Docker

Sur le serveur, a cote du depot clone, prevoir un dossier `data/`, un fichier
`.env` avec les cles, et `rclone.conf` si les sauvegardes doivent partir vers
Google Drive.

    docker compose up -d --build

La base et les sauvegardes vivent dans le volume `./data`, jamais dans l'image :
detruire et reconstruire le conteneur n'efface rien. Les details des choix de
construction sont dans [docs/FONCTIONNEMENT.md](docs/FONCTIONNEMENT.md).

## Sauvegarde

La copie utilise la fonction de sauvegarde de SQLite, et non une copie de
fichier : elle reste coherente meme si l'application ecrit au meme moment. Les
fichiers sont dates, conserves 30 jours, et envoyes vers Google Drive par rclone
si `RCLONE_REMOTE` est renseigne.

Deux declencheurs, une seule fonction : le bouton de l'ecran Outils et la
planification automatique.

## Licence

MIT, voir [LICENSE](LICENSE). Le code est reutilisable librement, y compris
commercialement, a condition de conserver la mention de copyright.

Deux ressources tierces sont redistribuees avec l'application :

- **Inter**, sous SIL Open Font License 1.1 (Copyright 2020 The Inter Project
  Authors). Le texte de la licence accompagne la fonte, dans
  [public/polices/LICENCE.txt](public/polices/LICENCE.txt), comme l'OFL l'exige.
- **Phosphor Icons**, sous licence MIT. L'attribution figure en tete du sprite
  [public/icones.svg](public/icones.svg).

Cela ne couvre que le code. Les metadonnees et les jaquettes recuperees a l'execution
appartiennent a leurs sources respectives (BnF, TMDB, Google Books, Open Library) et
restent soumises a leurs conditions d'utilisation.
