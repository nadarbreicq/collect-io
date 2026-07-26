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

// Une partie des donnees d'Open Library est abimee a la source : les lettres
// accentuees y apparaissent en "ï¿½", trace d'un caractere deja perdu puis
// re-encode deux fois. "GLENAT (EDITIONS)" y devient "GLï¿½NAT (ï¿½DITIONS)".
//
// La lettre d'origine est irrecuperable. En revanche Open Library renvoie
// plusieurs graphies d'un meme editeur, dont souvent une propre : autant
// prendre celle-la.
const ABIME = /ï¿½|�/;

function meilleureGraphie(valeurs = []) {
  const propres = valeurs.filter((valeur) => valeur && !ABIME.test(valeur));
  if (propres.length > 0) return propres[0];

  // Toutes abimees : on retire la sequence plutot que d'afficher des symboles
  // parasites, en acceptant qu'il manque une lettre.
  const secours = valeurs.find(Boolean);
  return secours ? secours.replace(new RegExp(ABIME.source, "g"), "").replace(/\s+/g, " ").trim() : null;
}

/**
 * Interroge le service, avec un unique nouvel essai.
 *
 * Open Library flanche ponctuellement. C'est sans gravite pour la plupart des
 * ouvrages, mais elle est souvent la SEULE source a connaitre une BD francaise :
 * un echec passager s'y traduit alors par un code declare inconnu alors que la
 * fiche existe.
 */
async function interroger(url, reessai = true) {
  try {
    const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });
    if (reponse.ok) return reponse.json();
    if (!reessai) return null;
  } catch (erreur) {
    if (!reessai) return null;
  }

  await new Promise((suite) => setTimeout(suite, 800));
  return interroger(url, false);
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
    const donnees = await interroger(url);
    if (!donnees) return null;

    const volume = donnees[`ISBN:${propre}`];
    if (!volume) return null;

    return {
      titre: volume.title ?? null,
      sous_titre: volume.subtitle ?? null,
      annee: annee(volume.publish_date),
      editeur: meilleureGraphie((volume.publishers ?? []).map((editeur) => editeur.name)),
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
 * Recherche par titre.
 *
 * Nettement plus fructueuse que la recherche par ISBN sur les BD et mangas
 * francais : la recherche par ISBN exige l'edition exacte, alors que celle-ci
 * retrouve l'oeuvre, souvent avec une couverture (verifie sur Asterix,
 * Blacksad, Gunnm).
 *
 * En contrepartie, la couverture trouvee peut appartenir a une autre edition
 * que celle possedee, et les premiers resultats comportent du bruit. Ces
 * propositions sont donc destinees a l'ecran de choix, ou l'utilisateur voit
 * les images et tranche, et jamais a une application automatique.
 */
export async function chercherParTitre(titre) {
  if (!titre || titre.trim().length < 2) return [];

  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("q", titre);
  url.searchParams.set("limit", "10");
  url.searchParams.set(
    "fields",
    "title,first_publish_year,cover_i,author_name,publisher,number_of_pages_median,language",
  );

  try {
    const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });
    if (!reponse.ok) return [];

    const donnees = await reponse.json();

    return (donnees.docs ?? [])
      // Sans couverture, la proposition n'apporte rien a un ecran ou l'on
      // choisit precisement en regardant les images.
      .filter((document) => document.cover_i)
      .map((document) => ({
        titre: document.title,
        annee: document.first_publish_year ?? null,
        editeur: meilleureGraphie(document.publisher),
        nb_pages: document.number_of_pages_median ?? null,
        jaquette_url: `${COUVERTURES.replace("/b/isbn", "/b/id")}/${document.cover_i}-L.jpg`,
        // Sert a privilegier les editions francaises au classement : c'est
        // celle qu'on a en main, avec sa couverture et son titre traduits.
        francais: (document.language ?? []).includes("fre"),
        intervenants: (document.author_name ?? []).slice(0, 3).map((nom) => ({
          nom,
          role: "auteur",
        })),
        source: "open_library",
      }));
  } catch {
    return [];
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
