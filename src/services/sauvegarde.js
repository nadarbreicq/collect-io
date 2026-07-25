// Sauvegarde de la base.
//
// La base est ce qu'il ne faut pas perdre : le code est deja sauvegarde par
// Git, la base ne l'est par rien.
//
// La copie utilise `db.backup()` de better-sqlite3, et non un simple `cp` :
// pendant qu'une copie brute est en cours, l'application peut ecrire, et le
// fichier obtenu serait incoherent. La fonction de sauvegarde de SQLite prend
// un instantane coherent, meme a chaud.
//
// La meme fonction sert aux deux declencheurs prevus : le bouton de
// l'interface et la planification automatique.

import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { cheminBase, db } from "../db.js";

const RETENTION_JOURS = 30;

export function dossierSauvegardes() {
  return resolve(process.env.BACKUP_PATH || join(dirname(cheminBase), "backups"));
}

function horodatage() {
  // 2026-07-25T14-32-05 : triable alphabetiquement, et sans deux-points, qui
  // sont interdits dans les noms de fichiers sur certains systemes.
  return new Date().toISOString().slice(0, 19).replaceAll(":", "-");
}

/** Cree une sauvegarde datee. Ne remplace jamais un fichier existant. */
export async function sauvegarder() {
  const dossier = dossierSauvegardes();
  mkdirSync(dossier, { recursive: true });

  const nom = `catalogue-${horodatage()}.db`;
  const destination = join(dossier, nom);

  await db.backup(destination);

  const { size } = statSync(destination);
  return { nom, chemin: destination, octets: size, date: new Date().toISOString() };
}

export function lister() {
  const dossier = dossierSauvegardes();
  if (!existsSync(dossier)) return [];

  return readdirSync(dossier)
    .filter((nom) => nom.endsWith(".db"))
    .map((nom) => {
      const chemin = join(dossier, nom);
      const info = statSync(chemin);
      return { nom, octets: info.size, date: info.mtime.toISOString() };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * Supprime les sauvegardes trop anciennes.
 *
 * La plus recente est toujours conservee, quel que soit son age : mieux vaut
 * une sauvegarde vieille de deux mois que pas de sauvegarde du tout, si
 * l'application n'a pas tourne entre-temps.
 */
export function nettoyer(jours = RETENTION_JOURS) {
  const sauvegardes = lister();
  if (sauvegardes.length <= 1) return [];

  const limite = Date.now() - jours * 24 * 60 * 60 * 1000;
  const supprimees = [];

  for (const sauvegarde of sauvegardes.slice(1)) {
    if (new Date(sauvegarde.date).getTime() < limite) {
      unlinkSync(join(dossierSauvegardes(), sauvegarde.nom));
      supprimees.push(sauvegarde.nom);
    }
  }
  return supprimees;
}
