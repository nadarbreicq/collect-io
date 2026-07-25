// Serveur CollectIO.
//
// Squelette : il ne sait ni ajouter, ni chercher, ni scanner. Il prouve que la
// chaine complete fonctionne, du demarrage de Node jusqu'a la lecture de la
// base, avant qu'on y ajoute la moindre fonctionnalite.

import express from "express";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { cheminBase, compter } from "./db.js";

const ICI = dirname(fileURLToPath(import.meta.url));
// `||` et non `??` : une variable presente mais vide dans le .env doit retomber
// sur la valeur par defaut, alors que Number("") vaudrait 0.
const PORT = Number(process.env.PORT || 3000);

const app = express();

// Lecture des corps de requete en JSON, pour les futures routes d'ajout.
app.use(express.json());

// Le frontend est servi tel quel depuis public/.
app.use(express.static(resolve(ICI, "../public")));

// Etat de sante. Repond "je suis vivant" et, en comptant les lignes, prouve du
// meme coup que la base est trouvee et lisible. Docker interrogera cette route
// pour redemarrer le conteneur tout seul en cas de panne : un processus encore
// lance ne signifie pas une application en etat de marche.
app.get("/health", (requete, reponse) => {
  try {
    reponse.json({
      status: "ok",
      node: process.version,
      base: cheminBase,
      lignes: compter(),
    });
  } catch (erreur) {
    reponse.status(503).json({ status: "erreur", message: erreur.message });
  }
});

app.listen(PORT, () => {
  console.log(`CollectIO ecoute sur http://localhost:${PORT}`);
  console.log(`Base de donnees : ${cheminBase}`);
});
