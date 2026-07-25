// Open Library : troisieme source pour les livres, en dernier recours.
//
// Intervient quand la BnF ne connait pas l'ISBN, ou quand Google Books a rendu
// la main sur un quota epuise, ce qui arrive des les premiers lots sans cle
// d'API.
//
// Sa couverture sur les BD et mangas francais est faible : les ouvrages
// verifies pendant le developpement n'y figuraient pas, la ou un roman courant
// etait complet. Le service etant gratuit, sans cle et sans inscription, ce
// qu'il apporte est toujours pris, mais il ne remplace ni la BnF ni Google
// Books.

const DONNEES = "https://openlibrary.org/api/books";
const COUVERTURES = "https://covers.openlibrary.org/b/isbn";
const DELAI_MS = 10000;

function nettoyerIsbn(isbn) {
  return String(isbn ?? "").replace(/[^0-9X]/gi, "").toUpperCase();
}

function annee(texte) {
  const trouve = String(texte ?? "").match(/(1[89]\d{2}|20\d{2})/);
  return trouve ? Number(trouve[1]) : null;
}

/** Fiche d'un ISBN, ou null si Open Library ne le connait pas. */
export async function chercherParIsbn(isbn) {
  const propre = nettoyerIsbn(isbn);
  if (propre.length < 10) return null;

  const url = new URL(DONNEES);
  url.searchParams.set("bibkeys", `ISBN:${propre}`);
  url.searchParams.set("format", "json");
  url.searchParams.set("jscmd", "data");

  try {
    const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });
    if (!reponse.ok) return null;

    const donnees = await reponse.json();
    const volume = donnees[`ISBN:${propre}`];
    if (!volume) return null;

    return {
      titre: volume.title ?? null,
      annee: annee(volume.publish_date),
      editeur: volume.publishers?.[0]?.name ?? null,
      nb_pages: volume.number_of_pages ?? null,
      resume: volume.excerpts?.[0]?.text ?? null,
      genres: (volume.subjects ?? []).slice(0, 5).map((sujet) => sujet.name),
      jaquette_url: volume.cover?.large ?? volume.cover?.medium ?? null,
      intervenants: (volume.authors ?? []).map((auteur) => ({
        nom: auteur.name,
        role: "auteur",
      })),
      source: "open_library",
    };
  } catch {
    return null;
  }
}

/**
 * URL de la couverture d'un ISBN, ou null.
 *
 * Le parametre `default=false` est indispensable : sans lui, Open Library
 * renvoie une image grise generique avec un code 200, et l'on stockerait des
 * centaines de rectangles vides dans la base en croyant avoir des jaquettes.
 */
export async function couverture(isbn) {
  const propre = nettoyerIsbn(isbn);
  if (propre.length < 10) return null;

  const url = `${COUVERTURES}/${propre}-L.jpg?default=false`;

  try {
    // Une requete HEAD suffit pour savoir si l'image existe : inutile de
    // telecharger les octets ici, jaquettes.js le fera si la fiche est gardee.
    const reponse = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(DELAI_MS),
    });

    if (!reponse.ok) return null;
    if (!(reponse.headers.get("content-type") ?? "").startsWith("image/")) return null;

    return url;
  } catch {
    return null;
  }
}
