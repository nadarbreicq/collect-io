-- Schema de la base CollectIO.
--
-- Principe directeur : un objet physique = une ligne dans `items`.
-- La justification de chaque choix est dans docs/FONCTIONNEMENT.md.
--
-- Ce fichier est rejoue a chaque demarrage. Toutes les instructions utilisent
-- IF NOT EXISTS : sur une base deja creee, elles ne font rien.

-- Une ligne = un objet physique. Deux editions du meme film = deux lignes.
CREATE TABLE IF NOT EXISTS items (
  id              INTEGER PRIMARY KEY,

  -- Nature de l'oeuvre
  type            TEXT NOT NULL CHECK (type IN (
                    'film','serie','documentaire','spectacle','concert',
                    'bd','manga','artbook')),

  -- Identification
  titre           TEXT NOT NULL,
  titre_original  TEXT,
  annee_oeuvre    INTEGER,   -- annee du film, de l'album
  annee_edition   INTEGER,   -- annee du boitier possede
  ean             TEXT,      -- code-barres scanne
  isbn            TEXT,

  -- Regroupement en serie (BD, manga, sagas)
  serie_id        INTEGER REFERENCES series(id),
  tome            INTEGER,

  -- Coffrets et objets composites
  est_coffret     INTEGER NOT NULL DEFAULT 0,
  contenu         TEXT,      -- liste libre de ce que contient le coffret

  -- Doublons : NULL tant que la question ne s'est pas posee
  doublon         TEXT CHECK (doublon IN ('confirme','erreur')),

  -- Fiche descriptive
  editeur         TEXT,
  resume          TEXT,
  duree_min       INTEGER,   -- video
  nb_pages        INTEGER,   -- papier
  genres          TEXT,      -- JSON : ["Drame","Survie"]

  -- Jaquette stockee dans la base, pour n'avoir qu'un seul fichier a sauvegarder
  jaquette        BLOB,
  jaquette_mime   TEXT,

  -- Suivi personnel
  vu              INTEGER NOT NULL DEFAULT 0,   -- vu ou lu
  vu_le           TEXT,      -- date, NULL si vu sans savoir quand
  emplacement     TEXT,
  prete_a         TEXT,      -- NULL si l'objet est a la maison
  notes           TEXT,

  -- Tracabilite de la fiche
  source          TEXT,      -- 'bnf' | 'tmdb' | 'google_books' | 'manuel'
  tmdb_id         INTEGER,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Un objet peut porter plusieurs supports : coffret mixte DVD + Blu-ray,
-- livre avec un DVD encarte, integrale de 30 volumes papier.
-- Le nombre d'elements d'un coffret est la somme des quantites.
CREATE TABLE IF NOT EXISTS item_supports (
  item_id   INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  support   TEXT NOT NULL CHECK (support IN (
              'dvd','bluray','bluray4k','vhs','cd','papier')),
  quantite  INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (item_id, support)
);

-- Regroupement des tomes et suivi des manques.
-- nb_tomes_total permet de savoir qu'il manque les tomes 25 a 30 quand on
-- s'est arrete au 24 : les trous seuls ne le diraient pas.
CREATE TABLE IF NOT EXISTS series (
  id              INTEGER PRIMARY KEY,
  nom             TEXT NOT NULL,
  type            TEXT,
  nb_tomes_total  INTEGER,
  terminee        INTEGER NOT NULL DEFAULT 0,
  notes           TEXT
);

-- Un seul mecanisme pour tous les intervenants, quel que soit le type d'objet :
-- realisateur d'un film, dessinateur d'une BD, interprete d'un concert.
CREATE TABLE IF NOT EXISTS personnes (
  id       INTEGER PRIMARY KEY,
  nom      TEXT NOT NULL UNIQUE,
  tmdb_id  INTEGER
);

CREATE TABLE IF NOT EXISTS item_personnes (
  item_id      INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  personne_id  INTEGER NOT NULL REFERENCES personnes(id),
  role         TEXT NOT NULL CHECK (role IN (
                 'realisateur','acteur','scenariste','dessinateur',
                 'auteur','compositeur','interprete')),
  personnage   TEXT,      -- le role joue, pour les acteurs
  ordre        INTEGER,   -- ordre d'apparition au generique
  PRIMARY KEY (item_id, personne_id, role)
);

CREATE INDEX IF NOT EXISTS idx_items_ean    ON items(ean);
CREATE INDEX IF NOT EXISTS idx_items_titre  ON items(titre);
CREATE INDEX IF NOT EXISTS idx_items_serie  ON items(serie_id);
CREATE INDEX IF NOT EXISTS idx_ip_personne  ON item_personnes(personne_id);
