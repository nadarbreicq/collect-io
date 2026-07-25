// Types d'objets : la table de reference qui remplace l'ancienne liste figee.
//
// Les types integres sont livres avec l'application et ne se suppriment pas.
// Rien n'empeche d'en ajouter d'autres, et c'est tout l'interet d'une table
// plutot que d'une contrainte : cela ne demande plus de toucher au schema.

import { db } from "../db.js";

export function lister() {
  return db
    .prepare("SELECT * FROM types ORDER BY rang, libelle COLLATE NOCASE")
    .all()
    .map((type) => ({ ...type, integre: Boolean(type.integre) }));
}

export function creer({ cle, libelle, famille = "video", unite = "tome", verbe = "vu", rang = 500 }) {
  // La cle sert d'identifiant en base et dans les adresses : on la normalise
  // plutot que d'accepter des accents et des espaces qui compliqueraient tout
  // ensuite.
  const propre = String(cle ?? libelle ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  if (!propre || !libelle) return null;

  db.prepare(
    `INSERT INTO types (cle, libelle, famille, unite, verbe, rang, integre)
     VALUES (?, ?, ?, ?, ?, ?, 0)`,
  ).run(propre, String(libelle).trim(), famille, unite, verbe, rang);

  return propre;
}

export function modifier(cle, champs) {
  // La cle n'est jamais modifiable : les items y font reference.
  const permis = ["libelle", "famille", "unite", "verbe", "rang"];
  const colonnes = permis.filter((champ) => champs[champ] !== undefined);
  if (colonnes.length === 0) return false;

  return (
    db
      .prepare(
        `UPDATE types SET ${colonnes.map((champ) => `${champ} = @${champ}`).join(", ")}
          WHERE cle = @cle`,
      )
      .run({ cle, ...Object.fromEntries(colonnes.map((champ) => [champ, champs[champ]])) })
      .changes > 0
  );
}

/** Nombre d'items rattaches a un type, pour savoir s'il est supprimable. */
export function utilisation(cle) {
  return db.prepare("SELECT count(*) AS n FROM items WHERE type = ?").get(cle).n;
}

export function supprimer(cle) {
  const type = db.prepare("SELECT integre FROM types WHERE cle = ?").get(cle);
  if (!type) return { supprime: false, raison: "type inconnu" };
  if (type.integre) return { supprime: false, raison: "type integre, non supprimable" };

  const n = utilisation(cle);
  if (n > 0) {
    return { supprime: false, raison: `${n} item(s) utilisent encore ce type` };
  }

  db.prepare("DELETE FROM types WHERE cle = ?").run(cle);
  return { supprime: true };
}
