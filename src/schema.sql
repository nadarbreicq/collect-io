-- Schema de la base CollectIO.
--
-- Principe directeur : un objet physique = une ligne dans `items`.
-- La justification de chaque choix est dans docs/FONCTIONNEMENT.md.
--
-- Ce fichier est rejoue a chaque demarrage. Toutes les instructions utilisent
-- IF NOT EXISTS : sur une base deja creee, elles ne font rien.

-- Types d'objets.
--
-- Ils etaient une contrainte CHECK figee dans la definition d'`items`. Le
-- probleme est que SQLite ne sait pas modifier une contrainte : ajouter un type
-- imposait de recreer la table entiere. Une table de reference rend l'ajout
-- gratuit, tout en gardant l'integrite grace a la cle etrangere.
--
-- Elle porte aussi ce qui etait disperse dans le code de l'interface : la
-- famille decide des champs pertinents, l'unite dit "tome" ou "saison", le
-- verbe dit "vu", "lu" ou "joue".
CREATE TABLE IF NOT EXISTS types (
  cle      TEXT PRIMARY KEY,
  libelle  TEXT NOT NULL,
  famille  TEXT NOT NULL DEFAULT 'video'  CHECK (famille IN ('video','papier','autre')),
  unite    TEXT NOT NULL DEFAULT 'tome'   CHECK (unite IN ('tome','saison')),
  verbe    TEXT NOT NULL DEFAULT 'vu'     CHECK (verbe IN ('vu','lu','joue')),
  rang     INTEGER NOT NULL DEFAULT 500,
  -- Les types integres ne sont pas supprimables : des items en dependent, et
  -- ils constituent le socle commun du catalogue.
  integre  INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO types (cle, libelle, famille, unite, verbe, rang, integre) VALUES
  ('film',         'Film',         'video',  'tome',   'vu',   10, 1),
  ('serie',        'Serie',        'video',  'saison', 'vu',   20, 1),
  ('documentaire', 'Documentaire', 'video',  'saison', 'vu',   30, 1),
  ('spectacle',    'Spectacle',    'video',  'tome',   'vu',   40, 1),
  ('concert',      'Concert',      'video',  'tome',   'vu',   50, 1),
  ('jeu',          'Jeu video',    'autre',  'tome',   'joue', 60, 1),
  ('bd',           'BD',           'papier', 'tome',   'lu',   70, 1),
  ('comics',       'Comics',       'papier', 'tome',   'lu',   80, 1),
  ('manga',        'Manga',        'papier', 'tome',   'lu',   90, 1),
  ('livre',        'Livre',        'papier', 'tome',   'lu',  100, 1),
  ('artbook',      'Artbook',      'papier', 'tome',   'lu',  110, 1);

-- Une ligne = un objet physique. Deux editions du meme film = deux lignes.
CREATE TABLE IF NOT EXISTS items (
  id              INTEGER PRIMARY KEY,

  -- Nature de l'oeuvre, rattachee a la table des types plutot qu'a une liste
  -- figee dans la contrainte.
  type            TEXT NOT NULL REFERENCES types(cle),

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

  -- Integrale : un seul objet physique couvrant plusieurs tomes. `tome` porte
  -- le premier, `tome_fin` le dernier. NULL pour un volume ordinaire, ce qui
  -- laisse le cas courant strictement inchange.
  tome_fin        INTEGER,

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
  bande_annonce   TEXT,      -- adresse d'une bande-annonce, video uniquement
  plateforme      TEXT,      -- console d'un jeu video : Switch, PS5, PC...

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
