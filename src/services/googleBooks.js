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
const DELAI_MS = 12000;

export function estConfigure() {
  return Boolean(process.env.GOOGLE_BOOKS_API_KEY);
}

async function appeler(requete) {
  const url = new URL(RACINE);
  url.searchParams.set("q", requete);
  url.searchParams.set("country", "FR");
  if (process.env.GOOGLE_BOOKS_API_KEY) {
    url.searchParams.set("key", process.env.GOOGLE_BOOKS_API_KEY);
  }

  const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });

  // 429 : quota epuise. Frequent sans cle, et sans consequence grave ici
  // puisque la BnF a deja fourni l'essentiel.
  if (reponse.status === 429) return null;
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
  const donnees = await appeler(`intitle:${titre}`);
  return (donnees?.items ?? []).slice(0, 8).map(lireVolume);
}
