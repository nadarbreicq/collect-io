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

## Structure du depot

    docs/       documentation du projet
    src/        code du backend
    public/     frontend
    private/    notes personnelles, non suivi par Git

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

A completer une fois le squelette fonctionnel. Configuration attendue : copier
`.env.example` en `.env` et renseigner les cles d'API.

## Licence

Usage personnel.
