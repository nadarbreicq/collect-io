# CollectIO

Catalogue personnel de collection physique : films, series, documentaires, spectacles,
concerts, BD, mangas et artbooks. Saisie par lecteur de codes-barres, recuperation
automatique des metadonnees (titre, annee, jaquette, auteurs...), recherche, filtres et
export CSV. Auto-heberge via Docker.

## Statut

En cours de developpement. La conception est arretee, le code reste a ecrire.

## Objectifs

- Cataloguer tous les types de supports dans un seul outil
- Saisir vite : lecteur de codes-barres USB, scan en masse puis traitement par lot
- Recuperer automatiquement les metadonnees (titre, annee, jaquette, casting...)
- Rechercher et filtrer sa collection facilement
- Suivre les doublons, les prets et les tomes manquants d'une serie
- Exporter en CSV a tout moment
- Sauvegarder automatiquement la base de donnees (bouton manuel + planification)

## Principe directeur

**Un objet physique = une ligne dans la base.** Le meme film en DVD et en Blu-ray 4K
compte pour deux entrees ; un coffret integrale compte pour une seule.

## Stack technique

- Backend : Node.js 22 / Express
- Base de donnees : SQLite (fichier unique, hors du depot Git), via `better-sqlite3`
- Frontend : interface web simple, servie par Express
- Deploiement : Docker, gere via Portainer

## Sources de metadonnees

- **BnF**, catalogue general (API SRU) : resout un code-barres EAN ou un ISBN en titre.
  Gratuite, sans cle. C'est le maillon indispensable, car TMDB ne connait pas les
  codes-barres.
- **TMDB** : enrichissement des films et series (jaquette, casting, resume).
- **Google Books** : enrichissement des BD, mangas et artbooks.

## Structure

La base de donnees vit a cote du depot, jamais dedans :

    collect-io/
    |- collect-io-app/    ce depot Git
    |  |- docs/           documentation du projet
    |  |- src/            code du backend
    |  |- public/         frontend
    |  |- scripts/        utilitaires de developpement
    |  |- private/        notes personnelles, non suivi par Git
    |- data/
       |- catalogue.db    la base, hors d'atteinte de Git

## Documentation

| Fichier | Contenu |
|---|---|
| [docs/CONTEXT.md](docs/CONTEXT.md) | Les decisions prises et leurs raisons |
| [docs/FONCTIONNEMENT.md](docs/FONCTIONNEMENT.md) | Le fonctionnement detaille et le schema de la base |
| [docs/GLOSSAIRE.md](docs/GLOSSAIRE.md) | Les concepts techniques expliques |
| [docs/SECURITE.md](docs/SECURITE.md) | Ce qui ne doit jamais entrer dans le depot |

## Architecture

Le code et la base de donnees sont completement separes :

- Le code (ce depot) est suivi par Git
- La base de donnees vit dans un volume Docker, en dehors du depot, jamais commitee

## Installation

Node 22 ou superieur est requis.

    git clone git@github.com:nadarbreicq/collect-io.git collect-io-app
    cd collect-io-app
    npm install
    npm run dev

L'application ecoute sur http://localhost:3000. Le fichier `.env` est cree
automatiquement a partir de `.env.example` au premier demarrage, et la base de
donnees se cree toute seule dans `../data/catalogue.db`.

Les cles d'API (TMDB, Google Books) sont a renseigner dans `.env` avant de
pouvoir recuperer des metadonnees. La BnF n'en demande aucune.

### Commandes

| Commande | Effet |
|---|---|
| `npm start` | Demarre le serveur |
| `npm run dev` | Demarre le serveur et le relance a chaque modification |

### Verifier que tout fonctionne

    curl http://localhost:3000/health

La reponse indique la version de Node, le chemin de la base et le nombre de
lignes de chaque table. Une reponse correcte prouve d'un coup que le serveur
tourne et que la base est trouvee et lisible.

## Licence

Usage personnel.
