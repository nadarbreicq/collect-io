// Routes de l'API.
//
// L'application est concue API-first : l'interface web actuelle et la future
// consultation depuis le telephone parlent la meme API. Rien de ce qui suit ne
// suppose un navigateur particulier.
//
// Le frontend ne touche jamais la base ni les API externes : il ne connait que
// ces routes. C'est ce qui garde les cles d'API cote serveur.

import { Router } from "express";
import { createHash } from "node:crypto";

import * as items from "../models/items.js";
import * as personnes from "../models/personnes.js";
import * as series from "../models/series.js";
import * as typesModele from "../models/types.js";
import * as csv from "../services/csv.js";
import * as jaquettes from "../services/jaquettes.js";
import * as recherche from "../services/recherche.js";
import * as sauvegarde from "../services/sauvegarde.js";
import { cheminBase, compter } from "../db.js";

export const api = Router();

/** Enveloppe les routes asynchrones pour que toute erreur parte au middleware. */
const asynchrone = (traitement) => (requete, reponse, suite) =>
  Promise.resolve(traitement(requete, reponse, suite)).catch(suite);

/**
 * Determine la jaquette a enregistrer, selon ce que l'interface a fourni.
 *
 * L'import manuel a la priorite sur l'URL trouvee automatiquement : si
 * l'utilisateur a pris la peine de choisir une image, c'est qu'il a une raison,
 * typiquement une jaquette qui ne correspondait pas a son edition.
 */
async function resoudreJaquette({ jaquette_base64, jaquette_mime, jaquette_url }) {
  if (jaquette_base64) {
    return jaquettes.depuisBase64(jaquette_base64, jaquette_mime);
  }
  if (jaquette_url) {
    return jaquettes.telecharger(jaquette_url);
  }
  return null;
}

// --------------------------------------------------------------------------
// Etat
// --------------------------------------------------------------------------

api.get("/health", (requete, reponse) => {
  reponse.json({
    status: "ok",
    node: process.version,
    base: cheminBase,
    lignes: compter(),
    sources: recherche.etatSources(),
  });
});

api.get("/stats", (requete, reponse) => {
  reponse.json({ ...items.statistiques(), emplacements: items.emplacements() });
});

// --------------------------------------------------------------------------
// Items
// --------------------------------------------------------------------------

api.get("/items", (requete, reponse) => {
  reponse.json(items.lister(requete.query));
});

api.get("/items/:id", (requete, reponse) => {
  const item = items.lire(Number(requete.params.id));
  if (!item) return reponse.status(404).json({ erreur: "item introuvable" });
  reponse.json(item);
});

/**
 * Jaquette d'un item.
 *
 * Servie par sa propre route plutot qu'incluse dans le JSON : cela evite de
 * transporter des centaines de milliers d'octets d'images pour afficher une
 * liste, et laisse le navigateur les mettre en cache.
 *
 * La mise en cache demande cependant de la prudence : **SQLite reutilise les
 * identifiants** liberes par une suppression. Un nouvel item peut donc recevoir
 * l'identifiant d'un item efface, et une adresse mise en cache pour 24 heures
 * ferait alors afficher l'ancienne image a la place de la nouvelle.
 *
 * D'ou une empreinte du contenu et une revalidation systematique, plutot qu'une
 * duree de vie fixe. Le navigateur demande "a-t-elle change ?" et recoit un 304
 * de quelques octets si ce n'est pas le cas, ce qui conserve l'essentiel du
 * benefice du cache sans le risque.
 */
api.get("/items/:id/jaquette", (requete, reponse) => {
  const image = items.jaquette(Number(requete.params.id));
  if (!image) return reponse.status(404).end();

  const empreinte = `"${createHash("sha1").update(image.donnees).digest("base64url")}"`;

  reponse.setHeader("ETag", empreinte);
  reponse.setHeader("Cache-Control", "private, no-cache");

  if (requete.headers["if-none-match"] === empreinte) {
    return reponse.status(304).end();
  }

  reponse.setHeader("Content-Type", image.mime || "image/jpeg");
  reponse.end(image.donnees);
});

api.post(
  "/items",
  asynchrone(async (requete, reponse) => {
    const fiche = { ...requete.body };

    if (!fiche.titre || !fiche.type) {
      return reponse.status(400).json({ erreur: "titre et type sont obligatoires" });
    }

    // Un nom de serie suffit : elle est creee si elle n'existe pas encore.
    if (fiche.serie_nom) {
      fiche.serie_id = series.trouverOuCreer(fiche.serie_nom);
      delete fiche.serie_nom;
    }

    fiche.jaquette = await resoudreJaquette(fiche);
    delete fiche.jaquette_url;
    delete fiche.jaquette_base64;

    const id = items.creer(fiche);
    reponse.status(201).json(items.lire(id));
  }),
);

api.patch(
  "/items/:id",
  asynchrone(async (requete, reponse) => {
    const id = Number(requete.params.id);
    if (!items.lire(id)) return reponse.status(404).json({ erreur: "item introuvable" });

    const champs = { ...requete.body };

    if (champs.serie_nom !== undefined) {
      champs.serie_id = champs.serie_nom ? series.trouverOuCreer(champs.serie_nom) : null;
      delete champs.serie_nom;
    }

    const jaquette = await resoudreJaquette(champs);
    delete champs.jaquette_url;
    delete champs.jaquette_base64;
    if (jaquette) champs.jaquette = jaquette;

    reponse.json(items.modifier(id, champs));
  }),
);

api.delete("/items/:id", (requete, reponse) => {
  if (!items.supprimer(Number(requete.params.id))) {
    return reponse.status(404).json({ erreur: "item introuvable" });
  }

  // La suppression en cascade retire les rattachements mais laisse les
  // personnes elles-memes. Sans ce nettoyage, la liste des personnes se
  // remplirait peu a peu de noms rattaches a plus rien.
  personnes.nettoyer();

  reponse.status(204).end();
});

/** Items partageant deja ce code-barres : sert a signaler un doublon. */
api.get("/doublons/:code", (requete, reponse) => {
  reponse.json({ items: items.memeCode(requete.params.code) });
});

// --------------------------------------------------------------------------
// Series
// --------------------------------------------------------------------------

api.get("/series", (requete, reponse) => reponse.json({ series: series.lister() }));

api.get("/series/:id", (requete, reponse) => {
  const serie = series.lire(Number(requete.params.id));
  if (!serie) return reponse.status(404).json({ erreur: "serie introuvable" });
  reponse.json(serie);
});

api.post("/series", (requete, reponse) => {
  if (!requete.body?.nom) return reponse.status(400).json({ erreur: "nom obligatoire" });
  reponse.status(201).json(series.lire(series.creer(requete.body)));
});

api.patch("/series/:id", (requete, reponse) => {
  const serie = series.modifier(Number(requete.params.id), requete.body ?? {});
  if (!serie) return reponse.status(404).json({ erreur: "serie introuvable" });
  reponse.json(serie);
});

api.delete("/series/:id", (requete, reponse) => {
  if (!series.supprimer(Number(requete.params.id))) {
    return reponse.status(404).json({ erreur: "serie introuvable" });
  }
  reponse.status(204).end();
});

// --------------------------------------------------------------------------
// Types
// --------------------------------------------------------------------------

api.get("/types", (requete, reponse) => {
  reponse.json({
    types: typesModele.lister().map((type) => ({
      ...type,
      nb_items: typesModele.utilisation(type.cle),
    })),
  });
});

api.post("/types", (requete, reponse) => {
  const cle = typesModele.creer(requete.body ?? {});
  if (!cle) return reponse.status(400).json({ erreur: "cle et libelle obligatoires" });
  reponse.status(201).json({ cle });
});

api.patch("/types/:cle", (requete, reponse) => {
  if (!typesModele.modifier(requete.params.cle, requete.body ?? {})) {
    return reponse.status(404).json({ erreur: "type introuvable ou rien a modifier" });
  }
  reponse.json({ modifie: true });
});

api.delete("/types/:cle", (requete, reponse) => {
  const resultat = typesModele.supprimer(requete.params.cle);
  if (!resultat.supprime) return reponse.status(409).json({ erreur: resultat.raison });
  reponse.status(204).end();
});

// --------------------------------------------------------------------------
// Personnes
// --------------------------------------------------------------------------

api.get("/personnes", (requete, reponse) => {
  reponse.json({ personnes: personnes.lister(requete.query) });
});

api.get("/personnes/:id", (requete, reponse) => {
  const personne = personnes.lire(Number(requete.params.id));
  if (!personne) return reponse.status(404).json({ erreur: "personne introuvable" });
  reponse.json(personne);
});

api.post("/personnes/fusion", (requete, reponse) => {
  const { garder, supprimer } = requete.body ?? {};
  if (!garder || !supprimer) {
    return reponse.status(400).json({ erreur: "garder et supprimer sont obligatoires" });
  }
  const fait = personnes.fusionner(Number(garder), Number(supprimer));
  reponse.json({ fusionne: fait, personne: personnes.lire(Number(garder)) });
});

// --------------------------------------------------------------------------
// Scan et metadonnees
// --------------------------------------------------------------------------

/** Resout un seul code-barres. */
api.get(
  "/scan/:code",
  asynchrone(async (requete, reponse) => {
    const resultat = await recherche.resoudreCode(requete.params.code);
    resultat.deja_possede = items.memeCode(resultat.code);
    reponse.json(resultat);
  }),
);

/**
 * Traitement par lot.
 *
 * Les codes sont traites en serie, pas en parallele : les API interrogees sont
 * gratuites et il serait malvenu de leur envoyer trente requetes simultanees.
 * Une courte pause separe chaque appel.
 */
api.post(
  "/scan/lot",
  asynchrone(async (requete, reponse) => {
    const codes = [...new Set((requete.body?.codes ?? []).map(String))].slice(0, 100);
    const resultats = [];

    for (const code of codes) {
      try {
        const resultat = await recherche.resoudreCode(code);
        resultat.deja_possede = items.memeCode(resultat.code);
        resultats.push(resultat);
      } catch (erreur) {
        resultats.push({ code, trouve: false, erreurs: [erreur.message], sources: [] });
      }
      await new Promise((suite) => setTimeout(suite, 250));
    }

    reponse.json({ resultats });
  }),
);

/** Recherche par titre, quand le code-barres ne donne rien. */
api.get(
  "/recherche",
  asynchrone(async (requete, reponse) => {
    const { titre, categorie } = requete.query;
    if (!titre) return reponse.status(400).json({ erreur: "titre obligatoire" });
    reponse.json({ resultats: await recherche.chercherParTitre(titre, { categorie }) });
  }),
);

/**
 * Fiche complete d'une proposition TMDB choisie a la main.
 *
 * Utilisee quand le rapprochement automatique n'a pas ete assez sur : les
 * propositions ne portent que le titre, l'annee et la vignette. Une fois le bon
 * titre designe, il faut aller chercher le reste.
 */
api.get(
  "/metadonnees/tmdb/:id",
  asynchrone(async (requete, reponse) => {
    const fiche = await recherche.detaillerTmdb(
      Number(requete.params.id),
      requete.query.categorie === "serie" ? "serie" : "film",
    );
    if (!fiche) {
      return reponse.status(404).json({ erreur: "fiche TMDB introuvable ou cle absente" });
    }
    reponse.json(fiche);
  }),
);

// --------------------------------------------------------------------------
// Export et sauvegarde
// --------------------------------------------------------------------------

api.get("/export.csv", (requete, reponse) => {
  const date = new Date().toISOString().slice(0, 10);
  reponse.setHeader("Content-Type", "text/csv; charset=utf-8");
  reponse.setHeader("Content-Disposition", `attachment; filename="collectio-${date}.csv"`);
  reponse.send(csv.exporter());
});

api.get("/sauvegardes", (requete, reponse) => {
  reponse.json({ dossier: sauvegarde.dossierSauvegardes(), sauvegardes: sauvegarde.lister() });
});

api.post(
  "/sauvegardes",
  asynchrone(async (requete, reponse) => {
    const faite = await sauvegarde.sauvegarder();
    const supprimees = sauvegarde.nettoyer();
    reponse.status(201).json({ sauvegarde: faite, nettoyees: supprimees });
  }),
);
