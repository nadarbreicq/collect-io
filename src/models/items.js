// Acces aux items : creation, lecture, recherche, modification, suppression.
//
// Toutes les fonctions sont synchrones : better-sqlite3 ne rend la main
// qu'une fois l'operation terminee. C'est volontaire et adapte ici, ou la base
// est un fichier local interroge par un seul utilisateur. Cela evite toute la
// mecanique asynchrone pour un gain de performance qui serait nul.

import { db } from "../db.js";
import { trouverOuCreer } from "./personnes.js";

const CHAMPS_MODIFIABLES = [
  "type", "titre", "titre_original", "annee_oeuvre", "annee_edition",
  "ean", "isbn", "serie_id", "tome", "tome_fin", "est_coffret", "contenu", "doublon",
  "editeur", "resume", "duree_min", "nb_pages", "genres", "bande_annonce", "plateforme",
  "vu", "vu_le", "emplacement", "prete_a", "notes", "source", "tmdb_id",
];

/** Les genres circulent en tableau cote application, en JSON cote base. */
function versBase(fiche) {
  const copie = { ...fiche };
  if (Array.isArray(copie.genres)) {
    copie.genres = copie.genres.length > 0 ? JSON.stringify(copie.genres) : null;
  }
  if (typeof copie.vu === "boolean") copie.vu = copie.vu ? 1 : 0;
  if (typeof copie.est_coffret === "boolean") copie.est_coffret = copie.est_coffret ? 1 : 0;
  return copie;
}

function depuisBase(ligne) {
  if (!ligne) return null;
  return {
    ...ligne,
    genres: ligne.genres ? JSON.parse(ligne.genres) : [],
    est_coffret: Boolean(ligne.est_coffret),
    vu: Boolean(ligne.vu),
    a_jaquette: Boolean(ligne.a_jaquette),
  };
}

// La jaquette est exclue de tous les SELECT de liste : renvoyer des centaines
// de milliers d'octets d'images pour afficher un tableau serait absurde. Elle
// se recupere par sa propre route, ce qui laisse aussi le navigateur la mettre
// en cache.
// `jaquette_octets` accompagne `updated_at` pour former une empreinte de
// l'image cote client. C'est necessaire parce que SQLite reutilise les
// identifiants liberes : sans marqueur dans l'adresse, le navigateur
// resservirait l'image mise en cache pour l'item precedent portant le meme
// identifiant.
const COLONNES = `
  id, type, titre, titre_original, annee_oeuvre, annee_edition, ean, isbn,
  serie_id, tome, tome_fin, est_coffret, contenu, doublon, editeur, resume, duree_min,
  nb_pages, genres, bande_annonce, plateforme, vu, vu_le, emplacement, prete_a, notes, source, tmdb_id,
  created_at, updated_at,
  (jaquette IS NOT NULL) AS a_jaquette,
  length(jaquette) AS jaquette_octets
`;

function chargerSupports(itemId) {
  return db
    .prepare("SELECT support, quantite FROM item_supports WHERE item_id = ? ORDER BY support")
    .all(itemId);
}

function chargerIntervenants(itemId) {
  return db
    .prepare(
      `SELECT p.id, p.nom, ip.role, ip.personnage, ip.ordre
         FROM item_personnes ip
         JOIN personnes p ON p.id = ip.personne_id
        WHERE ip.item_id = ?
        ORDER BY
          CASE ip.role
            WHEN 'realisateur' THEN 0 WHEN 'auteur' THEN 1
            WHEN 'scenariste' THEN 2 WHEN 'dessinateur' THEN 3
            WHEN 'compositeur' THEN 4 ELSE 5 END,
          ip.ordre IS NULL, ip.ordre, p.nom`,
    )
    .all(itemId);
}

function ecrireSupports(itemId, supports) {
  db.prepare("DELETE FROM item_supports WHERE item_id = ?").run(itemId);
  const inserer = db.prepare(
    "INSERT INTO item_supports (item_id, support, quantite) VALUES (?, ?, ?)",
  );
  for (const entree of supports ?? []) {
    if (!entree?.support) continue;
    inserer.run(itemId, entree.support, Number(entree.quantite) || 1);
  }
}

function ecrireIntervenants(itemId, intervenants) {
  db.prepare("DELETE FROM item_personnes WHERE item_id = ?").run(itemId);
  const inserer = db.prepare(
    `INSERT OR IGNORE INTO item_personnes (item_id, personne_id, role, personnage, ordre)
     VALUES (?, ?, ?, ?, ?)`,
  );
  for (const personne of intervenants ?? []) {
    if (!personne?.nom || !personne?.role) continue;
    const id = trouverOuCreer(personne.nom, personne.tmdb_id ?? null);
    inserer.run(itemId, id, personne.role, personne.personnage ?? null, personne.ordre ?? null);
  }
}

/**
 * Cree un item avec ses supports et ses intervenants.
 * Le tout dans une transaction : un item sans support ni casting a cause d'une
 * erreur a mi-parcours serait pire qu'un echec franc.
 */
export const creer = db.transaction((fiche) => {
  const donnees = versBase(fiche);
  const colonnes = CHAMPS_MODIFIABLES.filter((champ) => donnees[champ] !== undefined);

  const resultat = db
    .prepare(
      `INSERT INTO items (${colonnes.join(", ")})
       VALUES (${colonnes.map((champ) => `@${champ}`).join(", ")})`,
    )
    .run(Object.fromEntries(colonnes.map((champ) => [champ, donnees[champ] ?? null])));

  const id = Number(resultat.lastInsertRowid);
  ecrireSupports(id, fiche.supports);
  ecrireIntervenants(id, fiche.intervenants);

  if (fiche.jaquette) {
    db.prepare("UPDATE items SET jaquette = ?, jaquette_mime = ? WHERE id = ?").run(
      fiche.jaquette.donnees,
      fiche.jaquette.mime,
      id,
    );
  }
  return id;
});

export function lire(id) {
  const ligne = db.prepare(`SELECT ${COLONNES} FROM items WHERE id = ?`).get(id);
  if (!ligne) return null;

  const item = depuisBase(ligne);
  item.supports = chargerSupports(id);
  item.intervenants = chargerIntervenants(id);
  item.serie = item.serie_id
    ? db.prepare("SELECT id, nom, nb_tomes_total, terminee FROM series WHERE id = ?").get(item.serie_id)
    : null;
  return item;
}

export function jaquette(id) {
  const ligne = db.prepare("SELECT jaquette, jaquette_mime FROM items WHERE id = ?").get(id);
  return ligne?.jaquette ? { donnees: ligne.jaquette, mime: ligne.jaquette_mime } : null;
}

const TRIS = {
  titre: "i.titre COLLATE NOCASE ASC",
  recent: "i.created_at DESC",
  annee: "i.annee_oeuvre DESC NULLS LAST, i.titre COLLATE NOCASE",
  type: "i.type ASC, i.titre COLLATE NOCASE",
};

/**
 * Recherche filtree.
 *
 * A quelques centaines de lignes, un LIKE sur les colonnes texte repond
 * instantanement : inutile de mettre en place un index plein texte (FTS5).
 * La recherche porte aussi sur les noms des intervenants, ce qui permet de
 * taper "Mikkelsen" pour retrouver ses films.
 */
export function lister(filtres = {}) {
  const conditions = [];
  const parametres = {};

  if (filtres.q) {
    // La recherche porte sur tout ce qui peut identifier un objet de memoire :
    // son titre, mais aussi les gens qui y ont participe, la serie, l'editeur,
    // ou une phrase du resume dont on se souvient sans retrouver le titre.
    conditions.push(`(
      i.titre LIKE @q OR i.titre_original LIKE @q OR i.editeur LIKE @q
      OR i.emplacement LIKE @q OR i.notes LIKE @q
      OR i.resume LIKE @q OR i.contenu LIKE @q OR i.genres LIKE @q
      OR i.ean = @exact OR i.isbn = @exact
      OR EXISTS (
        SELECT 1 FROM item_personnes ip
          JOIN personnes p ON p.id = ip.personne_id
         WHERE ip.item_id = i.id AND p.nom LIKE @q
      )
      OR EXISTS (SELECT 1 FROM series s WHERE s.id = i.serie_id AND s.nom LIKE @q)
    )`);
    parametres.q = `%${filtres.q}%`;

    // Un code-barres se cherche a l'identique : c'est le geste naturel quand on
    // a le boitier en main et qu'on veut savoir si on le possede deja.
    parametres.exact = filtres.q.trim();
  }

  if (filtres.type) {
    conditions.push("i.type = @type");
    parametres.type = filtres.type;
  }
  if (filtres.support) {
    conditions.push(
      "EXISTS (SELECT 1 FROM item_supports s WHERE s.item_id = i.id AND s.support = @support)",
    );
    parametres.support = filtres.support;
  }
  if (filtres.serie_id) {
    conditions.push("i.serie_id = @serie_id");
    parametres.serie_id = Number(filtres.serie_id);
  }
  if (filtres.vu === "1" || filtres.vu === true) conditions.push("i.vu = 1");
  if (filtres.vu === "0" || filtres.vu === false) conditions.push("i.vu = 0");
  if (filtres.prete === "1") conditions.push("i.prete_a IS NOT NULL AND i.prete_a != ''");
  if (filtres.doublon === "1") conditions.push("i.doublon IS NOT NULL");
  if (filtres.emplacement) {
    conditions.push("i.emplacement = @emplacement");
    parametres.emplacement = filtres.emplacement;
  }

  // Filtre par intervenant. La recherche libre trouve deja un nom, mais elle le
  // cherche aussi dans les titres et les resumes : cliquer sur un acteur doit
  // ramener ce qu'il a tourne, pas les films dont le resume le cite.
  if (filtres.personne_id) {
    conditions.push(
      "EXISTS (SELECT 1 FROM item_personnes ip WHERE ip.item_id = i.id AND ip.personne_id = @personne_id)",
    );
    parametres.personne_id = Number(filtres.personne_id);
  }

  const ou = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const tri = TRIS[filtres.tri] ?? TRIS.titre;

  const total = db.prepare(`SELECT count(*) AS n FROM items i ${ou}`).get(parametres).n;

  const limite = Math.min(Number(filtres.limite) || 200, 500);
  const decalage = Math.max(Number(filtres.decalage) || 0, 0);

  // Les colonnes ne sont pas prefixees : la requete exterieure ne porte que sur
  // `items`, et les sous-requetes EXISTS ont leurs propres alias. SQLite resout
  // donc sans ambiguite.
  const lignes = db
    .prepare(
      `SELECT ${COLONNES} FROM items i ${ou}
        ORDER BY ${tri} LIMIT ${limite} OFFSET ${decalage}`,
    )
    .all(parametres);

  const items = lignes.map((ligne) => {
    const item = depuisBase(ligne);
    item.supports = chargerSupports(item.id);
    return item;
  });

  return { total, limite, decalage, items };
}

export const modifier = db.transaction((id, champs) => {
  const donnees = versBase(champs);
  const colonnes = CHAMPS_MODIFIABLES.filter((champ) => donnees[champ] !== undefined);

  if (colonnes.length > 0) {
    db.prepare(
      `UPDATE items SET ${colonnes.map((champ) => `${champ} = @${champ}`).join(", ")},
              updated_at = datetime('now')
        WHERE id = @id`,
    ).run({
      id,
      ...Object.fromEntries(colonnes.map((champ) => [champ, donnees[champ] ?? null])),
    });
  }

  if (champs.supports) ecrireSupports(id, champs.supports);
  if (champs.intervenants) ecrireIntervenants(id, champs.intervenants);

  // `updated_at` est repousse a chaque changement d'image, meme si aucun autre
  // champ n'a bouge : c'est lui qui invalide l'adresse mise en cache par le
  // navigateur.
  if (champs.jaquette) {
    db.prepare(
      `UPDATE items SET jaquette = ?, jaquette_mime = ?, updated_at = datetime('now')
        WHERE id = ?`,
    ).run(champs.jaquette.donnees, champs.jaquette.mime, id);
  } else if (champs.jaquette_retiree) {
    // Retirer une jaquette est une action explicite, a distinguer du cas ou
    // l'image n'a simplement pas ete touchee par la modification.
    db.prepare(
      `UPDATE items SET jaquette = NULL, jaquette_mime = NULL, updated_at = datetime('now')
        WHERE id = ?`,
    ).run(id);
  }
  return lire(id);
});

export function supprimer(id) {
  return db.prepare("DELETE FROM items WHERE id = ?").run(id).changes > 0;
}

/** Items partageant le meme code-barres : sert a signaler les doublons. */
export function memeCode(code, sauf = null) {
  if (!code) return [];
  return db
    .prepare(
      `SELECT id, titre, annee_oeuvre, doublon FROM items
        WHERE (ean = @code OR isbn = @code) AND (@sauf IS NULL OR id != @sauf)`,
    )
    .all({ code, sauf });
}

export function emplacements() {
  return db
    .prepare(
      `SELECT emplacement, count(*) AS n FROM items
        WHERE emplacement IS NOT NULL AND emplacement != ''
        GROUP BY emplacement ORDER BY emplacement`,
    )
    .all();
}

export function statistiques() {
  const un = (sql) => db.prepare(sql).get().n;

  return {
    total: un("SELECT count(*) AS n FROM items"),
    vus: un("SELECT count(*) AS n FROM items WHERE vu = 1"),
    pretes: un("SELECT count(*) AS n FROM items WHERE prete_a IS NOT NULL AND prete_a != ''"),
    doublons: un("SELECT count(*) AS n FROM items WHERE doublon = 'confirme'"),
    series: un("SELECT count(*) AS n FROM series"),
    personnes: un("SELECT count(*) AS n FROM personnes"),
    avec_jaquette: un("SELECT count(*) AS n FROM items WHERE jaquette IS NOT NULL"),
    par_type: db
      .prepare("SELECT type, count(*) AS n FROM items GROUP BY type ORDER BY n DESC")
      .all(),
    par_support: db
      .prepare(
        `SELECT support, sum(quantite) AS n FROM item_supports
          GROUP BY support ORDER BY n DESC`,
      )
      .all(),
  };
}
