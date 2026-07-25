# CollectIO

Catalogue personnel de films, BD et mangas. Scan de codes-barres, recuperation automatique des metadonnees (titre, annee, jaquette, auteurs...), recherche, filtres et export CSV. Auto-heberge via Docker.

## Statut

En cours de developpement. Rien n'est encore fonctionnel.

## Objectifs

- Cataloguer films, series, BD et mangas dans un seul outil
- Scanner les codes-barres depuis un PC (webcam) ou un telephone
- Recuperer automatiquement les metadonnees (titre, annee, jaquette, casting...)
- Rechercher et filtrer sa collection facilement
- Exporter en CSV a tout moment
- Sauvegarder automatiquement la base de donnees (bouton manuel + planification)

## Stack technique

- Backend : Node.js / Express
- Base de donnees : SQLite (fichier unique, hors du depot Git)
- Frontend : a definir (interface web simple)
- Deploiement : Docker, gere via Portainer

## Architecture

Le code et la base de donnees sont completement separes :
- Le code (ce depot) est suivi par Git
- La base de donnees vit dans un volume Docker, en dehors du depot, jamais commitee

## Installation

A completer une fois le squelette fonctionnel.

## Licence

Usage personnel.