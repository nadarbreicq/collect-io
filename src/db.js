// Ouverture de la base SQLite et creation du schema.
//
// Ce module est importe une seule fois : il ouvre la base, applique les
// reglages, rejoue le schema, et exporte la connexion prete a l'emploi.

import Database from "better-sqlite3";

import { appliquer } from "./migrations.js";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ICI = dirname(fileURLToPath(import.meta.url));

// Emplacement par defaut de la base : le dossier `data/` voisin du depot.
//
//   collect-io/
//   |- collect-io-app/   <- ce depot Git
//   |- data/
//      |- catalogue.db
//
// La base est ainsi hors du depot, donc hors d'atteinte de Git : supprimer et
// recloner le depot, ou lancer un `git clean`, ne la touche pas. Elle reste
// pourtant a cote de l'application, dans un dossier au nom explicite.
//
// En Docker, DB_PATH vaudra /data/catalogue.db, un volume monte.
const DOSSIER_DONNEES = resolve(ICI, "../../data");

// `||` et non `??` : une variable presente mais vide dans le .env doit valoir
// "non renseignee", et non un chemin vide qui pointerait sur le dossier courant.
const CHEMIN_BASE = resolve(
  process.env.DB_PATH || resolve(DOSSIER_DONNEES, "catalogue.db"),
);

// Creer le dossier si besoin : SQLite cree le fichier tout seul, mais pas
// l'arborescence qui le contient.
mkdirSync(dirname(CHEMIN_BASE), { recursive: true });

export const db = new Database(CHEMIN_BASE);

// SQLite desactive les cles etrangeres par defaut, pour des raisons de
// compatibilite historique. Sans cette ligne, les REFERENCES et les
// ON DELETE CASCADE du schema seraient purement decoratifs.
db.pragma("foreign_keys = ON");

// Journalisation WAL : les lectures ne bloquent plus les ecritures. Utile des
// qu'un traitement par lot ecrit pendant qu'on consulte la collection.
// Cree deux fichiers voisins, catalogue.db-wal et catalogue.db-shm, tous deux
// exclus par le .gitignore.
db.pragma("journal_mode = WAL");

// Le schema est rejoue a chaque demarrage. Toutes ses instructions sont en
// IF NOT EXISTS : sur une base existante, l'operation ne change rien.
db.exec(readFileSync(resolve(ICI, "schema.sql"), "utf8"));

// Le schema cree ce qui manque, les migrations font evoluer ce qui existe deja.
const migrations = appliquer(db);
for (const nom of migrations) console.log(`Migration appliquee : ${nom}`);

export const cheminBase = CHEMIN_BASE;

// Compte les lignes des tables principales. Sert au diagnostic de /health :
// une reponse correcte prouve d'un coup que la base est trouvee et lisible.
export function compter() {
  const compte = (table) =>
    db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;

  return {
    items: compte("items"),
    series: compte("series"),
    personnes: compte("personnes"),
  };
}
