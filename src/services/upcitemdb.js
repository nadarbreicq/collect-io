// UPCitemdb : dernier recours pour resoudre un code-barres.
//
// La BnF ne connait que ce qui est passe par le depot legal francais. Les
// imports, les editions anciennes et les jeux video lui echappent largement.
// Cette base generaliste de codes-barres comble une partie du trou : elle a
// reconnu des DVD des annees 2000 que la BnF ignore.
//
// Ce qu'elle rend n'est PAS une fiche : c'est un intitule d'annonce de place de
// marche, bruyant et souvent abime.
//
//     "Asterix & Cleopatra ( Ast rix et Cl opâtre ) [ NON-USA FORMAT, PAL,
//      Reg.0 Import - France ]"
//
// Elle sert donc a la meme chose que la BnF dans la chaine : donner un TITRE,
// que TMDB ou RAWG enrichissent ensuite. Ses images viennent de places de
// marche et ne sont pas reprises : elles montrent le produit, pas la jaquette,
// et changent sans preavis.
//
// **Palier d'essai : 100 requetes par jour, sans cle.** Un seul traitement par
// lot l'epuiserait. Elle n'est donc appelee qu'en dernier, quand toutes les
// autres sources ont echoue.

const RACINE = "https://api.upcitemdb.com/prod/trial/lookup";

const DELAI_MS = 8000;

/**
 * Nettoie un intitule d'annonce.
 *
 * Les vendeurs empilent le format, la region, la mention d'import et parfois
 * une seconde version du titre entre parentheses. Tout cela ferait echouer le
 * rapprochement avec TMDB, qui compare des titres d'oeuvres.
 */
export function nettoyerTitre(brut) {
  let titre = String(brut ?? "");

  // Segments entre crochets : toujours du conditionnement.
  titre = titre.replace(/\[[^\]]*\]/g, " ");

  // Mentions de format et de support, ou qu'elles soient.
  titre = titre.replace(
    /\b(NON-?USA FORMAT|PAL|NTSC|SECAM|Reg\.?\s*[0-9AB]|Region\s*[0-9AB]|Import|Widescreen|Full ?screen|Blu-?ray|DVD|VHS|UHD|4K|Edition Collector|Collector'?s Edition)\b/gi,
    " ",
  );

  // Parenthese contenant une variante du meme titre : on garde la premiere
  // forme, la seconde etant souvent celle dont les accents ont ete perdus.
  titre = titre.replace(/\([^)]*\)/g, " ");

  // Ce qui reste apres un tiret cadratin ou un point-virgule est du commentaire.
  titre = titre.split(/\s+[-–—]\s+France\b/i)[0];

  return titre.replace(/\s{2,}/g, " ").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").trim();
}

/**
 * Devine la nature de l'objet a partir de la taxonomie du produit.
 *
 * UPCitemdb classe selon l'arbre marchand de Google. C'est grossier, mais cela
 * suffit a orienter l'enrichissement vers TMDB plutot que vers Google Books.
 */
function nature(categorie) {
  const texte = String(categorie ?? "").toLowerCase();
  if (/book|livre/.test(texte)) return { estLivre: true, estVideo: false };
  if (/video game|jeu/.test(texte)) return { estLivre: false, estVideo: false, estJeu: true };
  if (/dvd|blu-?ray|movie|video/.test(texte)) return { estLivre: false, estVideo: true };
  return { estLivre: false, estVideo: false };
}

/**
 * Cherche un code-barres. Retourne une notice minimale, ou null.
 *
 * Le format imite celui de la BnF pour que l'appelant n'ait pas a distinguer la
 * provenance : c'est la meme place dans la chaine.
 */
export async function chercherParCode(code) {
  const propre = String(code).replace(/[^0-9X]/gi, "");
  if (!propre) return null;

  const url = new URL(RACINE);
  url.searchParams.set("upc", propre);

  let reponse;
  try {
    reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });
  } catch {
    return null;
  }

  // 429 : quota journalier epuise. Ce n'est pas une erreur de l'application, et
  // cela ne doit pas faire echouer un scan : les autres sources ont deja parle.
  if (!reponse.ok) return null;

  const donnees = await reponse.json().catch(() => null);
  const article = donnees?.items?.[0];
  if (!article?.title) return null;

  const titre = nettoyerTitre(article.title);
  if (!titre) return null;

  return {
    titre,
    annee: null,
    editeur: article.brand || null,
    intervenants: [],
    source: "upcitemdb",
    ...nature(article.category),
  };
}
