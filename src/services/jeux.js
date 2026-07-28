// Jeux video : jaquettes, annee de sortie et plateformes.
//
// Aucune des sources deja branchees ne couvre le jeu video. Cherchant un jeu
// parmi les films, TMDB repondait par des adaptations au cinema ou, pire, par
// des captures venues de sites de telechargement. Ce module comble le trou.
//
// Deux sources, sur le meme principe que Google Books et Open Library :
//
//   RAWG      base dediee, plus de 800 000 jeux, jaquettes et plateformes.
//             Demande une cle gratuite. C'est la meilleure reponse quand elle
//             est configuree.
//
//   Wikipedia repli sans cle, mais d'une aide limitee : son API `pageimages`
//             **exclut deliberement les images non libres**, or une jaquette de
//             jeu l'est toujours. Elle ne remonte donc que des logos et des
//             illustrations libres. Verifie : ni Watch Dogs, ni Mario Kart 8, ni
//             Ocarina of Time n'exposent d'image par cette voie.
//
// Autrement dit : **sans cle RAWG, la recherche de jaquettes de jeux ne donnera
// pas grand-chose**, et la photographie du boitier reste le chemin fiable. La
// cle est gratuite et s'obtient sur https://rawg.io/apidocs.
//
// Steam a ete ecarte : son API publique ne connait que le catalogue PC, or un
// catalogue d'objets physiques est surtout fait de boitiers de console.

import { ressemblance } from "./similitude.js";

const RAWG = "https://api.rawg.io/api/games";
const WIKI = "https://fr.wikipedia.org/w/api.php";

const DELAI_MS = 6000;

const AGENT = "CollectIO (catalogue personnel; https://github.com/nadarbreicq/collect-io)";

export function estConfigure() {
  return Boolean(process.env.RAWG_API_KEY);
}

function annee(date) {
  const trouve = String(date ?? "").match(/^(\d{4})/);
  return trouve ? Number(trouve[1]) : null;
}

/**
 * Recherche chez RAWG.
 *
 * `background_image` est l'illustration principale du jeu. Ce n'est pas
 * toujours la jaquette du boitier, mais c'est l'image la plus reconnaissable
 * dont dispose la base, et elle suffit a choisir a l'oeil.
 */
async function chercherRawg(titre) {
  const url = new URL(RAWG);
  url.searchParams.set("key", process.env.RAWG_API_KEY);
  url.searchParams.set("search", titre);
  url.searchParams.set("page_size", "8");

  const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });
  if (!reponse.ok) return [];

  const donnees = await reponse.json();

  return (donnees.results ?? []).map((jeu) => ({
    titre: jeu.name ?? null,
    annee: annee(jeu.released),
    // Les plateformes servent a pre-remplir le champ Console : un boitier
    // physique n'en porte qu'une, mais la base les liste toutes, et c'est a
    // l'utilisateur de designer la sienne.
    plateformes: (jeu.platforms ?? []).map((entree) => entree.platform?.name).filter(Boolean),
    genres: (jeu.genres ?? []).map((genre) => genre.name),
    jaquette_url: jeu.background_image ?? null,
    intervenants: [],
    source: "rawg",
  }));
}

/**
 * Repli sans cle : les pages Wikipedia francaises.
 *
 * `generator=search` cherche, `prop=pageimages` ramene l'illustration de
 * chaque page trouvee en une seule requete. Le mot "jeu video" est ajoute a la
 * requete pour ecarter les homonymes : sans lui, "Tron" remonte le film.
 */
async function chercherWikipedia(titre) {
  const url = new URL(WIKI);
  url.searchParams.set("action", "query");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", `${titre} jeu video`);
  url.searchParams.set("gsrlimit", "8");
  url.searchParams.set("prop", "pageimages|extracts");
  // `thumbnail` en plus de `original` : beaucoup de pages n'exposent que la
  // vignette, et les ecarter faisait disparaitre le jeu cherche au profit de
  // ses suites. 500 px suffisent pour choisir dans une grille.
  url.searchParams.set("piprop", "original|thumbnail");
  url.searchParams.set("pithumbsize", "500");
  url.searchParams.set("exintro", "1");
  url.searchParams.set("explaintext", "1");
  url.searchParams.set("exsentences", "2");
  url.searchParams.set("format", "json");

  const reponse = await fetch(url, {
    signal: AbortSignal.timeout(DELAI_MS),
    // Wikimedia exige un agent descriptif et etrangle les requetes anonymes.
    headers: { "Api-User-Agent": AGENT, "User-Agent": AGENT },
  });
  if (!reponse.ok) return [];

  const donnees = await reponse.json();
  const pages = Object.values(donnees.query?.pages ?? {});

  return pages
    // Une page sans illustration n'aide pas a choisir dans une grille.
    .filter((page) => page.original?.source || page.thumbnail?.source)
    // La recherche de Wikipedia ratisse large : "Watch Dogs" lui fait remonter
    // "Assassin's Creed". Un titre trop eloigne est du bruit, pas un choix.
    .filter((page) => ressemblance(titre, page.title ?? "") >= 0.5)
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .map((page) => ({
      titre: page.title ?? null,
      annee: annee(page.extract?.match(/\b(19|20)\d{2}\b/)?.[0]),
      plateformes: [],
      genres: [],
      resume: page.extract || null,
      jaquette_url: page.original?.source ?? page.thumbnail.source,
      intervenants: [],
      source: "wikipedia",
    }));
}

/**
 * Recherche un jeu par titre.
 *
 * Wikipedia n'est un REPLI, pas un complement : ses images libres sont des
 * logos, des captures ou des illustrations sans rapport, et les melanger aux
 * jaquettes de RAWG salissait la grille de choix -- une recherche "Diablo III"
 * y remontait la capture d'une application de calcul. Tant que RAWG repond, il
 * repond seul.
 */
export async function chercherParTitre(titre) {
  if (!titre) return [];

  if (estConfigure()) {
    const jeux = await chercherRawg(titre).catch(() => []);
    if (jeux.length > 0) return jeux.slice(0, 12);
  }

  return (await chercherWikipedia(titre).catch(() => [])).slice(0, 12);
}
