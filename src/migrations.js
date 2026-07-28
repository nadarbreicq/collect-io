// Migrations du schema.
//
// Le fichier schema.sql cree ce qui manque, mais il ne sait pas MODIFIER
// l'existant : toutes ses instructions sont en IF NOT EXISTS. Une base deja
// remplie garde donc ses anciennes contraintes, et c'est ici qu'on les fait
// evoluer.
//
// Chaque migration est ecrite pour pouvoir etre rejouee sans dommage : elle
// verifie d'abord si elle a lieu d'etre.

/**
 * Remplace la contrainte CHECK figee sur `items.type` par une cle etrangere
 * vers la table `types`.
 *
 * SQLite ne sait pas alterer une contrainte. La seule voie est de recreer la
 * table et d'y recopier les donnees, ce que cette fonction fait sous
 * transaction : ou tout passe, ou rien ne bouge.
 *
 * Sans cela, ajouter un type resterait impossible sur une base existante :
 * l'ancien CHECK refuserait la valeur, alors meme que la table des types la
 * connait.
 */
export function typesEnTable(db) {
  const definition = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'items'")
    .get()?.sql;

  // Deja migree, ou base neuve creee directement avec la cle etrangere.
  if (!definition || !definition.includes("CHECK (type IN")) return false;

  const colonnes = db
    .prepare("SELECT name FROM pragma_table_info('items')")
    .all()
    .map((colonne) => colonne.name);

  const liste = colonnes.join(", ");

  // Les cles etrangeres sont suspendues le temps de l'operation : sans cela,
  // supprimer l'ancienne table declencherait les suppressions en cascade de
  // item_supports et item_personnes, qui pointent vers elle.
  db.pragma("foreign_keys = OFF");

  db.transaction(() => {
    db.exec(`
      CREATE TABLE items_migres (
        id              INTEGER PRIMARY KEY,
        type            TEXT NOT NULL REFERENCES types(cle),
        titre           TEXT NOT NULL,
        titre_original  TEXT,
        annee_oeuvre    INTEGER,
        annee_edition   INTEGER,
        ean             TEXT,
        isbn            TEXT,
        serie_id        INTEGER REFERENCES series(id),
        tome            INTEGER,
        est_coffret     INTEGER NOT NULL DEFAULT 0,
        contenu         TEXT,
        doublon         TEXT CHECK (doublon IN ('confirme','erreur')),
        editeur         TEXT,
        resume          TEXT,
        duree_min       INTEGER,
        nb_pages        INTEGER,
        genres          TEXT,
        jaquette        BLOB,
        jaquette_mime   TEXT,
        vu              INTEGER NOT NULL DEFAULT 0,
        vu_le           TEXT,
        emplacement     TEXT,
        prete_a         TEXT,
        notes           TEXT,
        source          TEXT,
        tmdb_id         INTEGER,
        created_at      TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    db.exec(`INSERT INTO items_migres (${liste}) SELECT ${liste} FROM items;`);
    db.exec("DROP TABLE items;");
    db.exec("ALTER TABLE items_migres RENAME TO items;");

    // Les index disparaissent avec la table : ils sont recrees a l'identique.
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_items_ean    ON items(ean);
      CREATE INDEX IF NOT EXISTS idx_items_titre  ON items(titre);
      CREATE INDEX IF NOT EXISTS idx_items_serie  ON items(serie_id);
    `);
  })();

  db.pragma("foreign_keys = ON");

  // Verification explicite : une incoherence introduite par la recopie doit
  // etre signalee tout de suite, pas decouverte trois semaines plus tard.
  const anomalies = db.pragma("foreign_key_check");
  if (anomalies.length > 0) {
    throw new Error(
      `Migration des types : ${anomalies.length} reference(s) incoherente(s) apres recopie.`,
    );
  }

  return true;
}

/**
 * Ajoute `items.tome_fin`, pour les integrales.
 *
 * Un objet physique couvrant plusieurs tomes ne rentrait pas dans le modele :
 * `tome` est un entier unique. Une integrale des tomes 1 a 5 s'ecrit desormais
 * `tome = 1, tome_fin = 5`, et le suivi des manques compte tout l'intervalle
 * comme possede. Trois integrales couvrent ainsi 1-5, 6-7 et 8-9 dans une meme
 * collection, sans dupliquer une ligne par tome.
 *
 * Migration purement additive : SQLite sait ajouter une colonne sans recreer la
 * table, et une colonne nouvelle vaut NULL partout, ce qui laisse les objets
 * existants se comporter exactement comme avant.
 */
export function colonneTomeFin(db) {
  const colonnes = db
    .prepare("SELECT name FROM pragma_table_info('items')")
    .all()
    .map((colonne) => colonne.name);

  if (colonnes.includes("tome_fin")) return false;

  db.exec("ALTER TABLE items ADD COLUMN tome_fin INTEGER");
  return true;
}

/**
 * Ajoute `items.bande_annonce`, l'adresse d'une bande-annonce.
 *
 * TMDB la fournit pour les films et les series ; les sources de livres n'ont
 * pas d'equivalent, donc le champ ne concerne que la famille video. Comme pour
 * `tome_fin`, l'ajout est purement additif.
 */
export function colonneBandeAnnonce(db) {
  const colonnes = db
    .prepare("SELECT name FROM pragma_table_info('items')")
    .all()
    .map((colonne) => colonne.name);

  if (colonnes.includes("bande_annonce")) return false;

  db.exec("ALTER TABLE items ADD COLUMN bande_annonce TEXT");
  return true;
}

/**
 * Ajoute `items.plateforme`, la console d'un jeu video.
 *
 * Le meme jeu existe sur plusieurs machines, et le boitier possede n'en
 * concerne qu'une : sans cette colonne, deux exemplaires physiques distincts
 * etaient impossibles a distinguer autrement que par une note libre.
 *
 * Ce n'est pas un support au sens de `item_supports` : celui-ci decrit le
 * medium (DVD, papier), la plateforme decrit la machine qui le lit.
 */
export function colonnePlateforme(db) {
  const colonnes = db
    .prepare("SELECT name FROM pragma_table_info('items')")
    .all()
    .map((colonne) => colonne.name);

  if (colonnes.includes("plateforme")) return false;

  db.exec("ALTER TABLE items ADD COLUMN plateforme TEXT");
  return true;
}

export function appliquer(db) {
  const faites = [];
  if (typesEnTable(db)) faites.push("types en table de reference");
  if (colonneTomeFin(db)) faites.push("colonne tome_fin pour les integrales");
  if (colonneBandeAnnonce(db)) faites.push("colonne bande_annonce");
  if (colonnePlateforme(db)) faites.push("colonne plateforme");
  return faites;
}
