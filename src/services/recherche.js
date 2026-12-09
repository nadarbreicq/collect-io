// Orchestration de la recherche de metadonnees.
//
// C'est ici que se joue le pont entre un code-barres et une fiche exploitable :
//
//   EAN ou ISBN
//      |
//      +--> BnF          titre fiable, annee, auteurs, editeur
//      |
//      +--> TMDB         si video  : jaquette, casting, resume, genres
//      +--> Google Books si papier : couverture, resume, pagination
//      |
//      v
//   fiche candidate, a valider a la main
//
// Aucune source ne resout la totalite des codes-barres. La fonction renvoie
// toujours un resultat, meme vide, en indiquant ce qui a fonctionne et ce qui
// a echoue : c'est l'ecran de validation qui tranche, pas ce module.

import * as bnf from "./bnf.js";
import { separerTome } from "./bnf.js";
import * as googleBooks from "./googleBooks.js";
import * as openLibrary from "./openLibrary.js";
import * as sudoc from "./sudoc.js";
import * as jeux from "./jeux.js";
import * as upcitemdb from "./upcitemdb.js";
import * as tmdb from "./tmdb.js";
import { estIsbn, estValide, normaliser } from "./codes.js";
import { ressemblance } from "./similitude.js";

/** Fusionne les intervenants de plusieurs sources sans creer de doublons. */
function fusionnerIntervenants(...listes) {
  const vus = new Map();
  for (const liste of listes) {
    for (const personne of liste ?? []) {
      const nom = String(personne.nom ?? "").trim();
      if (nom.length < 2) continue;
      const cle = `${nom.toLowerCase()}|${personne.role}`;
      // La premiere source qui cite la personne fait foi, mais une source
      // ulterieure peut completer le personnage ou l'ordre au generique.
      if (vus.has(cle)) {
        const existant = vus.get(cle);
        existant.personnage ??= personne.personnage ?? null;
        existant.ordre ??= personne.ordre ?? null;
      } else {
        vus.set(cle, {
          nom,
          role: personne.role,
          personnage: personne.personnage ?? null,
          ordre: personne.ordre ?? null,
        });
      }
    }
  }
  return [...vus.values()];
}

/**
 * Retient la meilleure de deux fiches de livre, puis complete ses manques avec
 * l'autre.
 *
 * Le critere de choix est la presence d'une couverture. Ce n'est pas
 * arbitraire : c'est la donnee la plus rare de la chaine, et une fiche qui en
 * porte une s'avere presque toujours la mieux renseignee par ailleurs.
 */
function fusionnerLivres(...fiches) {
  const valables = fiches.filter((fiche) => fiche?.titre);
  if (valables.length === 0) return null;

  const base =
    valables.find((fiche) => fiche.jaquette_url) ?? valables[0];
  const autres = valables.filter((fiche) => fiche !== base);

  const fusion = { ...base };
  for (const fiche of autres) {
    for (const [champ, valeur] of Object.entries(fiche)) {
      const vide =
        fusion[champ] === null ||
        fusion[champ] === undefined ||
        (Array.isArray(fusion[champ]) && fusion[champ].length === 0);
      if (vide && valeur !== null && valeur !== undefined) fusion[champ] = valeur;
    }
  }
  return fusion;
}

function typeParDefaut({ estLivre, estVideo }) {
  if (estLivre) return "bd";
  if (estVideo) return "film";
  return "film";
}

/**
 * Resout un code-barres en fiche candidate.
 *
 * Le resultat contient toujours `code`, `trouve` et `sources`, meme en cas
 * d'echec complet : l'interface de validation a besoin de savoir POURQUOI
 * elle n'a rien, pour proposer la bonne action de repli.
 */
export async function resoudreCode(code) {
  const propre = normaliser(code);
  const rapport = { code: propre, trouve: false, sources: [], erreurs: [] };

  if (!estValide(propre)) {
    rapport.erreurs.push("code invalide : la cle de controle ne correspond pas");
    return rapport;
  }

  // Remonte au frontend meme quand rien n'est trouve : le prefixe 978 ou 979
  // suffit a savoir qu'il s'agit d'un livre, ce qui evite de proposer une
  // saisie manuelle pre-remplie en Blu-ray.
  const livre = estIsbn(propre);
  rapport.estLivre = livre;

  let notice = null;
  try {
    notice = await bnf.chercherParCode(propre);
    if (notice) rapport.sources.push("bnf");
  } catch (erreur) {
    rapport.erreurs.push(`BnF indisponible : ${erreur.message}`);
  }

  // Second depot francophone. Le depot legal est lacunaire volume par volume :
  // deux coffrets d'une meme collection, sortis chez le meme editeur, l'un est
  // catalogue et l'autre non. Les bibliotheques universitaires achetent
  // beaucoup d'audiovisuel et comblent une bonne part de ces trous.
  if (!notice) {
    try {
      notice = await sudoc.chercherParCode(propre, livre);
      if (notice) rapport.sources.push("sudoc");
    } catch (erreur) {
      rapport.erreurs.push(`SUDOC indisponible : ${erreur.message}`);
    }
  }

  // Sans identification prealable, il n'y a rien a enrichir : ni TMDB ni
  // Google Books ne savent partir d'un code-barres. Pour un livre, deux autres
  // sources acceptent cependant un ISBN et peuvent servir d'identification a
  // elles seules.
  if (!notice) {
    if (livre) {
      // Les deux sources sont interrogees ensemble, et non l'une apres l'autre
      // jusqu'a la premiere qui repond.
      //
      // Prendre la premiere reponse donnait un resultat variable selon qui
      // repondait ce jour-la, et souvent le plus pauvre : sur Yoko Tsuno,
      // Google Books renvoie "La lumiere d'Ixo", qui est le sous-titre, et
      // aucune couverture, la ou Open Library donne "Yoko Tsuno, tome 10" avec
      // son image.
      const [volumeGoogle, volumeOpen] = await Promise.all([
        googleBooks.chercherParIsbn(propre).catch(() => null),
        openLibrary.chercherParIsbn(propre).catch(() => null),
      ]);

      const fusion = fusionnerLivres(volumeGoogle, volumeOpen);
      if (fusion) {
        if (volumeGoogle?.titre) rapport.sources.push("google_books");
        if (volumeOpen?.titre) rapport.sources.push("open_library");
        return { ...rapport, trouve: true, ...composer(null, fusion, livre, propre) };
      }
    }
    // Dernier recours : une base generaliste de codes-barres. Elle reconnait
    // des editions que le depot legal francais ignore -- imports, DVD anciens --
    // mais son palier gratuit est limite a une centaine de requetes par jour.
    // Elle n'est donc appelee qu'ici, quand tout le reste a echoue, et jamais
    // en amont d'un traitement par lot qui l'epuiserait d'un coup.
    const secours = await upcitemdb.chercherParCode(propre).catch(() => null);
    if (secours) {
      rapport.sources.push("upcitemdb");
      // Le titre obtenu vaut identification, pas fiche : on repart dans la
      // chaine normale d'enrichissement comme si la BnF avait repondu.
      notice = secours;
    } else {
      rapport.erreurs.push("aucune source ne connait ce code");
      return rapport;
    }
  }

  let enrichissement = null;
  try {
    if (livre) {
      enrichissement = await googleBooks.chercherParIsbn(propre);
      if (enrichissement) rapport.sources.push("google_books");
    } else if (tmdb.estConfigure()) {
      const resultat = await tmdb.enrichir(notice.titre, {
        categorie: "film",
        anneeIndice: notice.annee,
      });

      // Les propositions sont remontees meme quand aucune n'est retenue :
      // l'ecran de validation peut ainsi offrir un choix plutot qu'un echec.
      rapport.propositions = resultat.propositions;
      rapport.confiance = resultat.score;

      if (resultat.fiche) {
        enrichissement = resultat.fiche;
        rapport.sources.push("tmdb");
      } else if (resultat.propositions.length > 0) {
        rapport.aChoisir = true;
        rapport.erreurs.push(
          `aucune fiche TMDB ne correspond avec certitude a "${notice.titre}" ` +
            `(meilleure ressemblance ${resultat.score}) : choisissez la bonne fiche.`,
        );
      }
    } else {
      rapport.erreurs.push("TMDB non configure : renseigner TMDB_API_KEY dans .env");
    }
  } catch (erreur) {
    rapport.erreurs.push(`enrichissement impossible : ${erreur.message}`);
  }

  const compose = composer(notice, enrichissement, livre, propre);

  // Dernier recours pour les couvertures de livres : Open Library, gratuite et
  // sans cle. Utile surtout quand Google Books a rendu la main sur un quota
  // epuise, ce qui arrive des les premiers lots sans cle d'API.
  if (livre && !compose.jaquette_url) {
    const image = await openLibrary.couverture(propre);
    if (image) {
      compose.jaquette_url = image;
      rapport.sources.push("open_library");
    }
  }

  return { ...rapport, trouve: true, ...compose };
}

/** Assemble la fiche finale a partir des sources disponibles. */
function composer(notice, enrichissement, livre, code) {
  // La BnF fait foi sur le titre quand elle a repondu : c'est elle qui a
  // identifie l'edition physique par son code-barres. L'enrichissement n'est
  // qu'un complement, et n'est retenu ici que parce qu'il a deja passe le
  // controle de ressemblance. Le titre de l'enrichissement reste disponible
  // dans `titre_original` quand il differe.
  let titre = (notice?.titre || enrichissement?.titre || "").trim() || null;
  let tome = notice?.tome ?? null;
  let serieNom = null;

  // Les sources de livres ecrivent souvent la serie et le tome dans le titre,
  // avec le titre de l'album en sous-titre : "Yoko Tsuno, tome 10" et "La
  // lumiere d'Ixo". C'est precisement la decoupe dont la base a besoin, et elle
  // renseigne la serie au passage, donc le suivi des tomes manquants.
  if (!notice && livre && titre) {
    const decoupe = separerTome(titre);
    if (decoupe.tome !== null) {
      tome = decoupe.tome;
      if (enrichissement?.sous_titre) {
        serieNom = decoupe.titre;
        titre = enrichissement.sous_titre.trim();
      } else {
        titre = decoupe.titre;
      }
    }
  }

  return {
    fiche: {
      type: typeParDefaut({ estLivre: livre, estVideo: notice?.estVideo }),
      titre,
      titre_original: enrichissement?.titre_original ?? null,
      // L'annee de la BnF est celle de l'edition possedee, celle de TMDB celle
      // de l'oeuvre. Les deux comptent, et elles different souvent.
      annee_oeuvre: enrichissement?.annee ?? notice?.annee ?? null,
      annee_edition: notice?.annee ?? null,
      ean: livre ? null : code,
      isbn: livre ? code : null,
      tome,
      serie_nom: serieNom,
      editeur: notice?.editeur ?? enrichissement?.editeur ?? null,
      resume: enrichissement?.resume ?? null,
      duree_min: enrichissement?.duree_min ?? null,
      bande_annonce: enrichissement?.bande_annonce ?? null,
      nb_pages: enrichissement?.nb_pages ?? null,
      genres: enrichissement?.genres ?? [],
      tmdb_id: enrichissement?.tmdb_id ?? null,
      source: enrichissement?.source ?? notice?.source ?? "manuel",
      supports: [{ support: livre ? "papier" : "bluray", quantite: 1 }],
    },
    jaquette_url: enrichissement?.jaquette_url ?? null,
    intervenants: fusionnerIntervenants(notice?.intervenants, enrichissement?.intervenants),
  };
}

/**
 * Classe des propositions par ressemblance avec ce qui a ete cherche.
 *
 * Les sources renvoient dans leur ordre a elles, qui n'a rien a voir avec la
 * question posee : chercher "Akira" chez Google Books remonte "Le cinema
 * d'Akira Kurosawa" au milieu des bons resultats. Trier remet l'evident en
 * tete, ce qui compte d'autant plus dans une grille ou l'on choisit d'un coup
 * d'oeil.
 *
 * Rien n'est retire : une proposition mal notee reste accessible plus bas,
 * parce qu'un titre francais peut differer beaucoup de celui du catalogue.
 */
function classer(propositions, recherche) {
  return propositions
    .map((proposition) => {
      const surTitre = Math.max(
        ressemblance(recherche, proposition.titre),
        ressemblance(recherche, proposition.titre_original),
      );

      // A ressemblance egale, l'edition francaise passe devant : c'est celle
      // qu'on a en main, avec son titre et sa couverture traduits. La BnF ne
      // catalogue que le depot legal francais, elle est donc francaise par
      // construction.
      const francais = proposition.francais || proposition.source === "bnf";

      return { proposition, score: Math.min(surTitre + (francais ? 0.05 : 0), 1) };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ proposition, score }) => ({ ...proposition, score: Number(score.toFixed(2)) }));
}

/**
 * Fiche complete d'une oeuvre TMDB designee a la main.
 *
 * Le rapprochement automatique ne pouvant etre sur a tous les coups, il faut
 * un chemin pour dire "c'est celle-la" et recuperer alors le detail complet.
 */
export async function detaillerTmdb(tmdbId, categorie = "film") {
  if (!tmdb.estConfigure()) return null;

  const detail = await tmdb.detailler(tmdbId, categorie);
  if (!detail) return null;

  return {
    fiche: {
      titre: detail.titre,
      titre_original: detail.titre_original,
      annee_oeuvre: detail.annee,
      resume: detail.resume,
      duree_min: detail.duree_min,
      bande_annonce: detail.bande_annonce ?? null,
      genres: detail.genres,
      tmdb_id: detail.tmdb_id,
      source: "tmdb",
    },
    jaquette_url: detail.jaquette_url,
    intervenants: fusionnerIntervenants(detail.intervenants),
  };
}

/**
 * Recherche par titre, utilisee quand le code-barres ne donne rien.
 * Interroge TMDB pour les videos et Google Books pour le papier.
 */
export async function chercherParTitre(titre, { categorie = "film" } = {}) {
  // Un jeu video n'a rien a faire chez TMDB : la recherche y ramenait des
  // adaptations au cinema, ou des captures venues de sites de telechargement.
  if (categorie === "jeu") {
    const propositions = await jeux.chercherParTitre(titre);
    return classer(propositions, titre);
  }

  if (categorie === "livre") {
    // Les deux sources sont interrogees et leurs resultats cumules : sur les BD
    // et mangas francais, Google Books rend souvent la main sur un quota
    // epuise, et Open Library retrouve l'oeuvre la ou la recherche par ISBN
    // echouait. Plus il y a de vignettes a l'ecran, plus le choix est facile.
    const [volumes, ouvrages] = await Promise.all([
      googleBooks.chercherParTitre(titre).catch(() => []),
      openLibrary.chercherParTitre(titre).catch(() => []),
    ]);

    const propositions = [
      ...volumes.map((volume) => ({
        titre: volume.titre,
        annee: volume.annee,
        resume: volume.resume,
        jaquette_url: volume.jaquette_url,
        editeur: volume.editeur,
        source: "google_books",
      })),
      ...ouvrages,
    ];

    // Une meme edition peut remonter des deux cotes.
    const vues = new Set();
    const uniques = propositions.filter((proposition) => {
      const cle = `${(proposition.titre ?? "").toLowerCase()}|${proposition.annee ?? ""}`;
      if (vues.has(cle)) return false;
      vues.add(cle);
      return true;
    });

    return classer(uniques, titre);
  }

  // TMDB et la BnF sont interrogees ensemble, et non l'une en repli de l'autre.
  //
  // Elles ne repondent pas a la meme question. TMDB decrit l'OEUVRE : jaquette,
  // casting, resume. La BnF decrit l'EDITION physique, avec son code-barres, son
  // editeur et son annee de parution. Or c'est un objet physique qu'on
  // catalogue : voir "Gladiator, TF1 video 2002, EAN 3384442014847" a cote de la
  // jaquette TMDB permet de reconnaitre le boitier qu'on a en main, ce que le
  // titre seul ne permet jamais quand une oeuvre connait huit editions.
  const [films, notices] = await Promise.all([
    tmdb.estConfigure() ? tmdb.chercher(titre, { categorie }).catch(() => []) : [],
    bnf.chercherParTitre(titre).catch(() => []),
  ]);

  const propositions = [
    ...films,
    // On ne garde que les videogrammes : la recherche porte sur un film ou une
    // serie, pas sur le livre tire du meme titre.
    ...notices
      .filter((notice) => notice.estVideo)
      .map((notice) => ({
        titre: notice.titre,
        annee: notice.annee,
        editeur: notice.editeur,
        // Le code-barres est ce qui distingue deux editions du meme film.
        ean: notice.ean,
        tome: notice.tome,
        intervenants: notice.intervenants,
        source: "bnf",
      })),
  ];

  return classer(propositions, titre);
}

export const etatSources = () => ({
  bnf: true,
  sudoc: true,
  tmdb: tmdb.estConfigure(),
  google_books: googleBooks.estConfigure(),
  rawg: jeux.estConfigure(),
});
