// Google Books : enrichissement des BD, mangas et artbooks.
//
// Intervient apres la BnF, qui a deja identifie l'ouvrage : Google Books
// apporte la couverture, le resume et la pagination.
//
// La cle est facultative. Sans elle, le quota est compte par adresse IP et se
// sature vite lors d'un traitement par lot, ce qui provoque des reponses 429.
// Ce module traite ce cas comme une absence de resultat, sans faire echouer
// l'ensemble de la recherche.

const RACINE = "https://www.googleapis.com/books/v1/volumes";

// Court volontairement. Ce service etrangle beaucoup, et il est interroge en
// parallele d'Open Library : l'attente totale d'un scan est celle de la source
// la plus lente. Avec le nouvel essai en cas de 503, le pire cas reste sous les
// quinze secondes au lieu du double.
const DELAI_MS = 6000;

export function estConfigure() {
  return Boolean(process.env.GOOGLE_BOOKS_API_KEY);
}

/**
 * Codes signalant une indisponibilite passagere, traites comme une absence de
 * resultat plutot que comme une erreur.
 *
 * 429 : quota epuise, frequent sans cle puisqu'il est alors compte par adresse IP.
 *
 * 503 : etranglement. Observe massivement meme avec une cle valide et un rythme
 * d'une requete toutes les six secondes, et de facon intermittente : la meme
 * requete echoue puis reussit. Ce n'est ni un defaut de configuration ni un
 * quota, et cela ne doit pas faire echouer la recherche, la BnF ayant deja
 * fourni l'identification.
 */
const INDISPONIBLE = new Set([429, 503]);

async function appeler(requete, { essaisRestants = 2, francais = false } = {}) {
  const url = new URL(RACINE);
  url.searchParams.set("q", requete);
  url.searchParams.set("country", "FR");

  // Restreint au francais uniquement sur les recherches par titre. Surtout pas
  // sur un ISBN : celui-ci designe une edition precise, et la filtrer par
  // langue reviendrait a la perdre quand la fiche est mal renseignee.
  if (francais) url.searchParams.set("langRestrict", "fr");
  if (process.env.GOOGLE_BOOKS_API_KEY) {
    url.searchParams.set("key", process.env.GOOGLE_BOOKS_API_KEY);
  }

  const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });

  if (INDISPONIBLE.has(reponse.status)) {
    // L'etranglement est intermittent : une meme requete echoue puis reussit.
    // Un seul nouvel essai laissait encore la moitie des recherches par titre
    // sans resultat, ce qui donnait l'impression que la fiche "disparaissait".
    // Deux essais espaces, avec une pause qui double, suffisent en pratique.
    if (reponse.status === 503 && essaisRestants > 0) {
      await new Promise((suite) => setTimeout(suite, 700 * (3 - essaisRestants)));
      return appeler(requete, { essaisRestants: essaisRestants - 1, francais });
    }
    return null;
  }

  if (!reponse.ok) {
    throw new Error(`Google Books a repondu ${reponse.status}`);
  }
  return reponse.json();
}

function annee(date) {
  const trouve = String(date ?? "").match(/^(\d{4})/);
  return trouve ? Number(trouve[1]) : null;
}

function lireVolume(volume) {
  const info = volume.volumeInfo ?? {};

  // Google sert les vignettes en HTTP et avec un effet de coin corne.
  // On force HTTPS et on retire l'effet, qui rend mal dans une grille.
  const image = (info.imageLinks?.thumbnail ?? info.imageLinks?.smallThumbnail ?? null)
    ?.replace(/^http:/, "https:")
    ?.replace(/&edge=curl/, "");

  return {
    titre: info.title ?? null,
    sous_titre: info.subtitle ?? null,
    annee: annee(info.publishedDate),
    editeur: info.publisher ?? null,
    resume: info.description ?? null,
    nb_pages: info.pageCount ?? null,
    genres: info.categories ?? [],
    jaquette_url: image ?? null,
    intervenants: (info.authors ?? []).map((nom) => ({ nom, role: "auteur" })),
    source: "google_books",
  };
}

/** Recherche par ISBN. Retourne null si l'ouvrage est inconnu. */
export async function chercherParIsbn(isbn) {
  const donnees = await appeler(`isbn:${String(isbn).replace(/[^0-9X]/gi, "")}`);
  const volume = donnees?.items?.[0];
  return volume ? lireVolume(volume) : null;
}

/** Recherche de secours par titre. */
export async function chercherParTitre(titre) {
  if (!titre) return [];
  const donnees = await appeler(`intitle:${titre}`, { francais: true });
  return (donnees?.items ?? []).slice(0, 8).map(lireVolume);
}
