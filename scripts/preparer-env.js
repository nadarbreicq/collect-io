// Cree le fichier .env a partir de .env.example s'il n'existe pas encore.
//
// Lance automatiquement par npm avant `npm start` et `npm run dev`
// (scripts `prestart` et `predev` de package.json).
//
// Deux raisons a ce script :
//
// 1. Confort : apres un clone, l'application demarre sans etape manuelle.
//    Le .env cree contient les memes valeurs vides que le modele, donc les
//    valeurs par defaut du code s'appliquent.
//
// 2. Necessite technique : l'option --watch de Node ajoute le fichier
//    d'environnement a sa liste de surveillance AVANT de verifier qu'il
//    existe, et s'arrete sur une erreur ENOENT s'il est absent. Cela se
//    produit meme avec --env-file-if-exists, qui tolere pourtant l'absence
//    du fichier. Garantir sa presence evite la contradiction.

import { copyFileSync, existsSync } from "node:fs";

const MODELE = ".env.example";
const CIBLE = ".env";

if (existsSync(CIBLE)) {
  process.exit(0);
}

if (!existsSync(MODELE)) {
  console.error(`${MODELE} est introuvable : impossible de creer ${CIBLE}.`);
  process.exit(1);
}

copyFileSync(MODELE, CIBLE);
console.log(`${CIBLE} cree a partir de ${MODELE}. Les cles d'API restent a renseigner.`);
