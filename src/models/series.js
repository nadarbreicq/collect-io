// Acces aux series : regroupement des tomes et suivi des manques.

import { db } from "../db.js";

/**
 * Retourne l'identifiant d'une serie, en la creant si besoin.
 *
 * Le type n'est deliberement PAS enregistre a la creation. Il l'etait, et cela
 * produisait des series mal classees : le type venait de l'item au moment du
 * scan, souvent encore range par defaut, et corriger l'item ensuite ne
 * corrigeait pas la serie. Un coffret de serie televisee restait dans les films.
 *
 * Le type est donc deduit des items, sauf si l'utilisateur en impose un
 * explicitement depuis la fiche de la serie.
 */
export function trouverOuCreer(nom) {
  const propre = String(nom).trim();
  if (!propre) return null;

  const existant = db.prepare("SELECT id FROM series WHERE nom = ?").get(propre);
  if (existant) return existant.id;

  return Number(db.prepare("INSERT INTO series (nom) VALUES (?)").run(propre).lastInsertRowid);
}

/**
 * Calcule les tomes manquants d'une serie.
 *
 * Deux mecanismes complementaires, car aucun ne suffit seul :
 *
 * 1. Les trous. Si les tomes 1, 2, 3 et 5 sont presents, le 4 manque. Deduit
 *    sans rien avoir a saisir.
 * 2. La fin de serie. Si le total connu est 30 et que le dernier tome possede
 *    est le 24, les tomes 25 a 30 manquent. Les trous seuls ne le diraient pas,
 *    puisqu'il n'y a aucun trou apres le dernier tome possede.
 */
export function manques(serieId) {
  // Meme regle que dans lister() : le type impose gagne, sinon celui des items.
  const serie = db
    .prepare(
      `SELECT s.*, s.type AS type_impose,
              COALESCE(s.type, (
                SELECT type FROM items WHERE serie_id = s.id
                 GROUP BY type ORDER BY count(*) DESC LIMIT 1
              )) AS type
         FROM series s WHERE s.id = ?`,
    )
    .get(serieId);
  if (!serie) return null;

  // Une integrale couvre un intervalle : on lit les deux bornes et on deplie.
  // Sans cela, une integrale des tomes 1 a 5 ne comptait que pour le tome 1, et
  // les quatre suivants passaient pour manquants.
  const intervalles = db
    .prepare(
      `SELECT DISTINCT tome, tome_fin FROM items
        WHERE serie_id = ? AND tome IS NOT NULL ORDER BY tome`,
    )
    .all(serieId);

  const possedes = new Set();
  for (const { tome, tome_fin } of intervalles) {
    // Une borne de fin absente ou incoherente ramene au cas du tome unique.
    const fin = tome_fin && tome_fin > tome ? tome_fin : tome;
    for (let rang = tome; rang <= fin; rang += 1) possedes.add(rang);
  }

  const tomes = [...possedes].sort((a, b) => a - b);

  if (tomes.length === 0) {
    return { serie, possedes: [], manquants: [], complete: false };
  }

  const dernier = tomes[tomes.length - 1];
  const cible = serie.nb_tomes_total ?? dernier;

  const manquants = [];
  for (let tome = 1; tome <= cible; tome += 1) {
    if (!possedes.has(tome)) manquants.push(tome);
  }

  return {
    serie,
    possedes: tomes,
    manquants,
    complete: manquants.length === 0 && Boolean(serie.nb_tomes_total),
  };
}

export function lister() {
  const series = db
    .prepare(
      `SELECT s.*, s.type AS type_impose, count(i.id) AS nb_items,
              max(COALESCE(i.tome_fin, i.tome)) AS dernier_tome,

              -- Type de la serie : celui impose a la main s'il existe, sinon
              -- celui qui domine parmi ses items.
              --
              -- La colonne n'est plus renseignee automatiquement a la creation :
              -- elle l'etait, avec le type de l'item au moment du scan, et
              -- corriger l'item ensuite ne corrigeait pas la serie. Une valeur
              -- presente signifie donc desormais un choix delibere.
              COALESCE(s.type, (
                SELECT type FROM items WHERE serie_id = s.id
                 GROUP BY type ORDER BY count(*) DESC LIMIT 1
              )) AS type_effectif,

              -- Jaquette representative : le premier tome qui en a une, ce qui
              -- donne une couverture stable plutot qu'une au hasard.
              (SELECT id FROM items
                WHERE serie_id = s.id AND jaquette IS NOT NULL
                ORDER BY tome IS NULL, tome LIMIT 1) AS jaquette_item_id,

              (SELECT updated_at || '-' || length(jaquette) FROM items
                WHERE serie_id = s.id AND jaquette IS NOT NULL
                ORDER BY tome IS NULL, tome LIMIT 1) AS jaquette_version

         FROM series s
         LEFT JOIN items i ON i.serie_id = s.id
        GROUP BY s.id
        ORDER BY s.nom COLLATE NOCASE`,
    )
    .all();

  return series.map((serie) => {
    const detail = manques(serie.id);
    return {
      ...serie,
      type: serie.type_effectif ?? serie.type,
      manquants: detail?.manquants ?? [],
      complete: detail?.complete ?? false,
    };
  });
}

export function lire(id) {
  const detail = manques(id);
  if (!detail) return null;

  detail.items = db
    .prepare(
      `SELECT id, titre, tome, tome_fin, type, annee_oeuvre, vu, updated_at,
              (jaquette IS NOT NULL) AS a_jaquette,
              length(jaquette) AS jaquette_octets
         FROM items WHERE serie_id = ?
        ORDER BY tome IS NULL, tome, titre COLLATE NOCASE`,
    )
    .all(id)
    .map((ligne) => ({ ...ligne, vu: Boolean(ligne.vu), a_jaquette: Boolean(ligne.a_jaquette) }));

  return detail;
}

export function creer({ nom, type = null, nb_tomes_total = null, terminee = 0, notes = null }) {
  return Number(
    db
      .prepare(
        `INSERT INTO series (nom, type, nb_tomes_total, terminee, notes)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(String(nom).trim(), type, nb_tomes_total, terminee ? 1 : 0, notes).lastInsertRowid,
  );
}

export function modifier(id, champs) {
  const permis = ["nom", "type", "nb_tomes_total", "terminee", "notes"];
  const colonnes = permis.filter((champ) => champs[champ] !== undefined);
  if (colonnes.length === 0) return lire(id);

  db.prepare(
    `UPDATE series SET ${colonnes.map((champ) => `${champ} = @${champ}`).join(", ")} WHERE id = @id`,
  ).run({
    id,
    ...Object.fromEntries(
      colonnes.map((champ) => [
        champ,
        champ === "terminee" ? (champs[champ] ? 1 : 0) : (champs[champ] ?? null),
      ]),
    ),
  });
  return lire(id);
}

/**
 * Supprime une serie. Les items rattaches ne sont pas supprimes : ils perdent
 * simplement leur rattachement. Effacer trente tomes parce qu'on a supprime un
 * regroupement d'affichage serait une tres mauvaise surprise.
 */
export const supprimer = db.transaction((id) => {
  db.prepare("UPDATE items SET serie_id = NULL WHERE serie_id = ?").run(id);
  return db.prepare("DELETE FROM series WHERE id = ?").run(id).changes > 0;
});
