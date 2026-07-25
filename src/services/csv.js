// Export CSV de la collection.
//
// L'export doit rester lisible par un tableur sans reglage particulier, y
// compris Excel en configuration francaise. D'ou deux precautions :
//
//   - le separateur est le point-virgule, attendu par Excel en francais ;
//   - le fichier commence par un BOM UTF-8, sans lequel Excel affiche les
//     accents en caracteres illisibles.

import { db } from "../db.js";

const COLONNES = [
  "id", "type", "titre", "titre_original", "annee_oeuvre", "annee_edition",
  "supports", "serie", "tome", "est_coffret", "contenu", "ean", "isbn",
  "editeur", "duree_min", "nb_pages", "genres", "realisateurs", "auteurs",
  "acteurs", "vu", "vu_le", "emplacement", "prete_a", "doublon", "notes",
  "resume", "source", "created_at",
];

/** Echappe une valeur selon la convention CSV : guillemets doubles. */
function echapper(valeur) {
  if (valeur === null || valeur === undefined) return "";
  const texte = String(valeur);
  return /[";\n\r]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
}

function rolesGroupes(itemId, roles) {
  return db
    .prepare(
      `SELECT p.nom FROM item_personnes ip
         JOIN personnes p ON p.id = ip.personne_id
        WHERE ip.item_id = ? AND ip.role IN (${roles.map(() => "?").join(",")})
        ORDER BY ip.ordre IS NULL, ip.ordre, p.nom`,
    )
    .all(itemId, ...roles)
    .map((ligne) => ligne.nom)
    .join(", ");
}

export function exporter() {
  const items = db
    .prepare(
      `SELECT i.*, s.nom AS serie
         FROM items i LEFT JOIN series s ON s.id = i.serie_id
        ORDER BY i.titre COLLATE NOCASE`,
    )
    .all();

  const lignes = [COLONNES.join(";")];

  for (const item of items) {
    const supports = db
      .prepare("SELECT support, quantite FROM item_supports WHERE item_id = ? ORDER BY support")
      .all(item.id)
      .map((entree) => (entree.quantite > 1 ? `${entree.support} x${entree.quantite}` : entree.support))
      .join(", ");

    const valeurs = {
      ...item,
      supports,
      genres: item.genres ? JSON.parse(item.genres).join(", ") : "",
      est_coffret: item.est_coffret ? "oui" : "non",
      vu: item.vu ? "oui" : "non",
      realisateurs: rolesGroupes(item.id, ["realisateur"]),
      auteurs: rolesGroupes(item.id, ["auteur", "scenariste", "dessinateur"]),
      acteurs: rolesGroupes(item.id, ["acteur", "interprete"]),
    };

    lignes.push(COLONNES.map((colonne) => echapper(valeurs[colonne])).join(";"));
  }

  return `﻿${lignes.join("\r\n")}\r\n`;
}
