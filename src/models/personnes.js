// Acces aux personnes : realisateurs, acteurs, scenaristes, dessinateurs...
//
// Une table dediee plutot qu'une liste en JSON, pour pouvoir cliquer sur un nom
// et obtenir tout ce que l'on possede de cette personne, tous types confondus.

import { db } from "../db.js";

/**
 * Retourne l'identifiant d'une personne, en la creant si besoin.
 *
 * Le rapprochement se fait sur le nom exact. Les sources ecrivent les noms
 * differemment ("Penna, Joe (1987-....)" a la BnF, "Joe Penna" chez TMDB) :
 * c'est le module bnf.js qui normalise avant d'arriver ici. Sans cela, la meme
 * personne existerait en double et un clic sur son nom ne ramenerait que la
 * moitie de ses films.
 */
export function trouverOuCreer(nom, tmdbId = null) {
  const propre = String(nom).trim();

  const existant = db.prepare("SELECT id, tmdb_id FROM personnes WHERE nom = ?").get(propre);
  if (existant) {
    // Une source ulterieure peut apporter l'identifiant TMDB qui manquait.
    if (tmdbId && !existant.tmdb_id) {
      db.prepare("UPDATE personnes SET tmdb_id = ? WHERE id = ?").run(tmdbId, existant.id);
    }
    return existant.id;
  }

  return Number(
    db.prepare("INSERT INTO personnes (nom, tmdb_id) VALUES (?, ?)").run(propre, tmdbId)
      .lastInsertRowid,
  );
}

/** Liste des personnes, avec le nombre d'items rattaches. */
export function lister({ q = "", limite = 200 } = {}) {
  const filtre = q ? "WHERE p.nom LIKE @q" : "";
  return db
    .prepare(
      `SELECT p.id, p.nom, p.tmdb_id, count(ip.item_id) AS nb_items
         FROM personnes p
         LEFT JOIN item_personnes ip ON ip.personne_id = p.id
         ${filtre}
        GROUP BY p.id
       HAVING nb_items > 0
        ORDER BY nb_items DESC, p.nom COLLATE NOCASE
        LIMIT ${Math.min(Number(limite) || 200, 500)}`,
    )
    .all(q ? { q: `%${q}%` } : {});
}

export function lire(id) {
  const personne = db.prepare("SELECT id, nom, tmdb_id FROM personnes WHERE id = ?").get(id);
  if (!personne) return null;

  personne.items = db
    .prepare(
      `SELECT i.id, i.titre, i.type, i.annee_oeuvre, i.updated_at, ip.role, ip.personnage,
              (i.jaquette IS NOT NULL) AS a_jaquette,
              length(i.jaquette) AS jaquette_octets
         FROM item_personnes ip
         JOIN items i ON i.id = ip.item_id
        WHERE ip.personne_id = ?
        ORDER BY i.annee_oeuvre DESC NULLS LAST, i.titre COLLATE NOCASE`,
    )
    .all(id)
    .map((ligne) => ({ ...ligne, a_jaquette: Boolean(ligne.a_jaquette) }));

  return personne;
}

/**
 * Fusionne deux personnes en une seule.
 *
 * Indispensable a l'usage : malgre la normalisation, deux orthographes d'un
 * meme nom finissent par cohabiter. La fusion deplace les rattachements puis
 * supprime le doublon.
 */
export const fusionner = db.transaction((idGarde, idSupprime) => {
  if (idGarde === idSupprime) return false;

  db.prepare(
    `UPDATE OR IGNORE item_personnes SET personne_id = ? WHERE personne_id = ?`,
  ).run(idGarde, idSupprime);

  // UPDATE OR IGNORE laisse en place les lignes qui auraient viole la cle
  // primaire, c'est a dire les cas ou la personne gardee tenait deja ce role
  // sur cet item. Il faut donc nettoyer ce qui reste.
  db.prepare("DELETE FROM item_personnes WHERE personne_id = ?").run(idSupprime);
  db.prepare("DELETE FROM personnes WHERE id = ?").run(idSupprime);
  return true;
});

/** Supprime les personnes qui ne sont plus rattachees a aucun item. */
export function nettoyer() {
  return db
    .prepare(
      `DELETE FROM personnes
        WHERE id NOT IN (SELECT DISTINCT personne_id FROM item_personnes)`,
    )
    .run().changes;
}
