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

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

import { cheminBase, db } from "../db.js";

const executer = promisify(execFile);
const RETENTION_JOURS = 30;

export function dossierSauvegardes() {
  return resolve(process.env.BACKUP_PATH || join(dirname(cheminBase), "backups"));
}

function horodatage() {
  // 2026-07-25T14-32-05 : triable alphabetiquement, et sans deux-points, qui
  // sont interdits dans les noms de fichiers sur certains systemes.
  return new Date().toISOString().slice(0, 19).replaceAll(":", "-");
}

/**
 * Envoie un fichier vers la destination rclone, si elle est configuree.
 *
 * Une sauvegarde locale reste sur le meme disque que la base : elle protege
 * d'une fausse manoeuvre, pas d'une panne de disque. La copie distante est ce
 * qui couvre ce second cas.
 *
 * L'echec de l'envoi ne fait pas echouer la sauvegarde : le fichier local
 * existe deja, et perdre l'acces au Drive ne doit pas priver de sauvegarde.
 */
async function envoyerVersDistant(chemin) {
  const distant = process.env.RCLONE_REMOTE;
  if (!distant) return { envoye: false, raison: "RCLONE_REMOTE non defini" };

  try {
    await executer("rclone", ["copy", chemin, distant, "--no-traverse"], {
      timeout: 5 * 60 * 1000,
    });
    return { envoye: true, destination: distant };
  } catch (erreur) {
    console.error(`Envoi rclone impossible : ${erreur.message}`);
    return { envoye: false, raison: erreur.message };
  }
}

/** Cree une sauvegarde datee. Ne remplace jamais un fichier existant. */
export async function sauvegarder() {
  const dossier = dossierSauvegardes();
  mkdirSync(dossier, { recursive: true });

  const nom = `catalogue-${horodatage()}.db`;
  const destination = join(dossier, nom);

  await db.backup(destination);

  const { size } = statSync(destination);
  const distant = await envoyerVersDistant(destination);

  return {
    nom,
    chemin: destination,
    octets: size,
    date: new Date().toISOString(),
    distant,
  };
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
