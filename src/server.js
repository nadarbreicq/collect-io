// Serveur CollectIO.
//
// Express assemble ici trois choses : l'API sous /api, le frontend servi depuis
// public/, et la sauvegarde automatique en tache de fond.

import express from "express";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { api } from "./routes/api.js";
import { cheminBase, compter } from "./db.js";
import * as planification from "./services/planification.js";
import { etatSources } from "./services/recherche.js";

const ICI = dirname(fileURLToPath(import.meta.url));

// `||` et non `??` : une variable presente mais vide dans le .env doit retomber
// sur la valeur par defaut, alors que Number("") vaudrait 0.
const PORT = Number(process.env.PORT || 3000);
const HOTE = process.env.HOST || "0.0.0.0";

const app = express();

// Les jaquettes transmises par l'interface peuvent depasser la limite par
// defaut d'Express, qui est de 100 ko.
app.use(express.json({ limit: "8mb" }));

app.use("/api", api);

// Etat de sante egalement a la racine : c'est l'adresse que Docker interrogera,
// et la convention veut qu'elle ne soit pas enfouie sous un prefixe.
app.get("/health", (requete, reponse) => {
  try {
    reponse.json({
      status: "ok",
      node: process.version,
      base: cheminBase,
      lignes: compter(),
      sources: etatSources(),
    });
  } catch (erreur) {
    reponse.status(503).json({ status: "erreur", message: erreur.message });
  }
});

app.use(express.static(resolve(ICI, "../public")));

// Toute autre adresse renvoie l'interface : la navigation entre les ecrans se
// fait cote navigateur, et recharger la page sur une adresse interne ne doit
// pas tomber sur une erreur 404.
app.get(/^(?!\/api).*/, (requete, reponse) => {
  reponse.sendFile(resolve(ICI, "../public/index.html"));
});

// Traitement des erreurs. Place en dernier, et reconnu par Express au fait
// qu'il accepte quatre arguments.
app.use((erreur, requete, reponse, suite) => {
  console.error(`${requete.method} ${requete.originalUrl} : ${erreur.message}`);
  reponse.status(erreur.status || 500).json({ erreur: erreur.message });
});

app.listen(PORT, HOTE, () => {
  console.log(`CollectIO ecoute sur http://localhost:${PORT}`);
  console.log(`Base de donnees : ${cheminBase}`);

  const sources = etatSources();
  console.log(
    `Sources : BnF active, TMDB ${sources.tmdb ? "active" : "sans cle"}, ` +
      `Google Books ${sources.google_books ? "avec cle" : "sans cle"}`,
  );

  planification.demarrer();
});
