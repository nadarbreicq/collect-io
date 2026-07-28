// TMDB : enrichissement des films, series, documentaires, spectacles, concerts.
//
// TMDB n'offre AUCUNE recherche par code-barres : il ne connait que des oeuvres.
// Il intervient donc apres la BnF, une fois le titre connu, pour apporter ce que
// le depot legal ne fournit pas : jaquette, resume, genres, casting ordonne.
//
// Une cle est necessaire. Sans elle, ce module se tait proprement et
// l'application continue de fonctionner avec les seules donnees de la BnF.

import { SEUIL, ressemblance } from "./similitude.js";

const RACINE = "https://api.themoviedb.org/3";
const IMAGES = "https://image.tmdb.org/t/p/w500";
const DELAI_MS = 12000;

export function estConfigure() {
  return Boolean(process.env.TMDB_API_KEY);
}

async function appeler(chemin, parametres = {}) {
  if (!estConfigure()) return null;

  const url = new URL(RACINE + chemin);
  url.searchParams.set("api_key", process.env.TMDB_API_KEY);
  url.searchParams.set("language", "fr-FR");
  for (const [cle, valeur] of Object.entries(parametres)) {
    if (valeur !== null && valeur !== undefined && valeur !== "") {
      url.searchParams.set(cle, String(valeur));
    }
  }

  const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });
  if (!reponse.ok) {
    throw new Error(`TMDB a repondu ${reponse.status}`);
  }
  return reponse.json();
}

function annee(date) {
  const trouve = String(date ?? "").match(/^(\d{4})/);
  return trouve ? Number(trouve[1]) : null;
}

/**
 * Cherche une oeuvre par titre. `categorie` vaut "film" ou "serie" : TMDB
 * separe les deux, et une serie ne se trouve pas dans l'index des films.
 */
export async function chercher(titre, { categorie = "film", anneeIndice = null } = {}) {
  if (!titre) return [];

  const chemin = categorie === "serie" ? "/search/tv" : "/search/movie";
  const parametres = { query: titre };
  if (anneeIndice) {
    parametres[categorie === "serie" ? "first_air_date_year" : "year"] = anneeIndice;
  }

  const donnees = await appeler(chemin, parametres);
  if (!donnees) return [];

  return (donnees.results ?? []).slice(0, 8).map((resultat) => ({
    tmdb_id: resultat.id,
    categorie,
    titre: resultat.title ?? resultat.name,
    titre_original: resultat.original_title ?? resultat.original_name,
    annee: annee(resultat.release_date ?? resultat.first_air_date),
    resume: resultat.overview || null,
    jaquette_url: resultat.poster_path ? IMAGES + resultat.poster_path : null,
    popularite: resultat.popularity ?? 0,
    source: "tmdb",
  }));
}

/** Fiche complete, avec le casting et les genres. */
/**
 * Choisit la meilleure bande-annonce parmi les videos d'une fiche TMDB.
 *
 * TMDB renvoie pele-mele des bandes-annonces, des extraits, des making-of et
 * des featurettes, dans plusieurs langues. On privilegie une bande-annonce
 * francaise, puis n'importe quelle bande-annonce, puis a defaut un teaser :
 * mieux vaut un teaser que rien, mais jamais un making-of a la place.
 *
 * Seul YouTube est retenu : c'est la seule plateforme dont une adresse se
 * construit de facon fiable a partir de la cle.
 */
function bandeAnnonce(videos) {
  const candidates = (videos ?? []).filter((video) => video.site === "YouTube" && video.key);
  if (candidates.length === 0) return null;

  const note = (video) => {
    const type = video.type === "Trailer" ? 0 : video.type === "Teaser" ? 1 : 2;
    const langue = video.iso_639_1 === "fr" ? 0 : 1;
    // Le drapeau "officiel" departage deux bandes-annonces de meme rang.
    return type * 10 + langue * 2 + (video.official ? 0 : 1);
  };

  const meilleure = candidates.sort((a, b) => note(a) - note(b))[0];
  // Au-dela du teaser, ce sont des extraits et des making-of : sans interet ici.
  if (meilleure.type !== "Trailer" && meilleure.type !== "Teaser") return null;

  return `https://www.youtube.com/watch?v=${meilleure.key}`;
}

export async function detailler(tmdbId, categorie = "film") {
  const chemin = categorie === "serie" ? `/tv/${tmdbId}` : `/movie/${tmdbId}`;
  const donnees = await appeler(chemin, {
    append_to_response: "credits,videos",
    include_video_language: "fr,en,null",
  });
  if (!donnees) return null;

  const equipe = donnees.credits?.crew ?? [];
  const distribution = donnees.credits?.cast ?? [];

  const intervenants = [];

  for (const membre of equipe) {
    const role =
      membre.job === "Director"
        ? "realisateur"
        : /Screenplay|Writer|Story/.test(membre.job)
          ? "scenariste"
          : /Original Music|Composer/.test(membre.job)
            ? "compositeur"
            : null;
    if (role) intervenants.push({ nom: membre.name, role });
  }

  // L'ordre du casting TMDB reflete l'ordre au generique : on le conserve,
  // c'est ce qui distingue le premier role d'une silhouette.
  distribution.slice(0, 15).forEach((acteur, rang) => {
    intervenants.push({
      nom: acteur.name,
      role: "acteur",
      personnage: acteur.character || null,
      ordre: rang,
    });
  });

  return {
    tmdb_id: donnees.id,
    bande_annonce: bandeAnnonce(donnees.videos?.results),
    titre: donnees.title ?? donnees.name,
    titre_original: donnees.original_title ?? donnees.original_name,
    annee: annee(donnees.release_date ?? donnees.first_air_date),
    resume: donnees.overview || null,
    duree_min: donnees.runtime ?? donnees.episode_run_time?.[0] ?? null,
    genres: (donnees.genres ?? []).map((genre) => genre.name),
    jaquette_url: donnees.poster_path ? IMAGES + donnees.poster_path : null,
    intervenants,
    source: "tmdb",
  };
}

/**
 * Enchaine recherche et detail : rapproche un titre connu de la meilleure
 * fiche TMDB.
 *
 * Le rapprochement est note. Prendre le premier resultat de la bonne annee
 * sans verifier le titre menait a des erreurs silencieuses : la BnF ecrivant
 * "Artic" (coquille pour "Arctic"), TMDB repondait par un documentaire
 * canadien de 2019, dont le titre ecrasait ensuite celui de la BnF.
 *
 * Retourne toujours la liste des candidats, meme quand aucun n'est retenu :
 * c'est l'ecran de validation qui tranche, et il a besoin des propositions
 * pour offrir un choix plutot qu'un echec.
 */
export async function enrichir(titre, { categorie = "film", anneeIndice = null } = {}) {
  // L'annee n'est deliberement PAS transmise a la recherche.
  //
  // Celle dont on dispose vient de la BnF : c'est l'annee de l'EDITION
  // physique, alors que TMDB indexe l'annee de l'OEUVRE. Les deux different
  // souvent, et de plusieurs annees. Utiliser la premiere comme filtre exclut
  // le bon film du resultat : un Blu-ray edite en 2019 peut porter un film de
  // 2018, et le filtre "year=2019" ne le trouve jamais.
  //
  // L'annee sert donc uniquement a departager les candidats, plus bas.
  const candidats = await chercher(titre, { categorie });
  if (candidats.length === 0) return { fiche: null, score: 0, propositions: [] };

  const notes = candidats.map((candidat) => {
    const surTitre = Math.max(
      ressemblance(titre, candidat.titre),
      ressemblance(titre, candidat.titre_original),
    );

    // Une edition parait la meme annee que l'oeuvre ou apres, jamais avant.
    // Un ecart de deux ans reste courant, au-dela le rapprochement est douteux.
    const ecart = anneeIndice && candidat.annee ? anneeIndice - candidat.annee : null;
    const bonusAnnee = ecart !== null && ecart >= 0 && ecart <= 2 ? 0.1 : 0;

    return { candidat, score: Math.min(surTitre + bonusAnnee, 1) };
  });

  notes.sort((a, b) => b.score - a.score);
  const meilleur = notes[0];

  const propositions = notes.map(({ candidat, score }) => ({
    ...candidat,
    score: Number(score.toFixed(2)),
  }));

  // Sous le seuil, on refuse d'enrichir : mieux vaut une fiche pauvre mais
  // juste qu'une fiche riche mais fausse.
  if (meilleur.score < SEUIL) {
    return { fiche: null, score: meilleur.score, propositions };
  }

  const fiche = await detailler(meilleur.candidat.tmdb_id, categorie);
  return { fiche, score: Number(meilleur.score.toFixed(2)), propositions };
}
