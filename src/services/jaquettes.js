// Telechargement des jaquettes.
//
// Les images sont stockees dans la base, en BLOB, et non dans un dossier a
// cote. Deux raisons : la base reste un fichier unique, donc la sauvegarde
// reste une seule operation, et l'application ne depend pas de la survie des
// URLs de TMDB ou de Google Books.
//
// A quelques centaines d'items, une jaquette pesant quelques dizaines de kilo
// octets, la base reste largement sous la centaine de mega octets.

const DELAI_MS = 15000;
const TAILLE_MAX = 3 * 1024 * 1024;

const TYPES_ACCEPTES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/**
 * Lit une image fournie par l'interface, encodee en base64.
 *
 * Sert a l'import manuel : quand aucune source n'a de jaquette, ou quand celle
 * trouvee ne correspond pas a l'edition possedee. Le navigateur ne peut pas
 * envoyer un chemin de fichier, il transmet donc le contenu lui-meme.
 *
 * Accepte aussi bien une chaine brute qu'une adresse de donnees complete du
 * type `data:image/jpeg;base64,...` que produit un lecteur de fichier.
 */
export function depuisBase64(donneesBase64, mimeAnnonce = null) {
  if (!donneesBase64) return null;

  const texte = String(donneesBase64);
  const entete = texte.match(/^data:([^;,]+);base64,/);

  const mime = (entete?.[1] ?? mimeAnnonce ?? "").toLowerCase();
  if (!TYPES_ACCEPTES.has(mime)) return null;

  const utile = entete ? texte.slice(entete[0].length) : texte;

  let donnees;
  try {
    donnees = Buffer.from(utile, "base64");
  } catch {
    return null;
  }

  if (donnees.length === 0 || donnees.length > TAILLE_MAX) return null;
  return { donnees, mime };
}

/**
 * Telecharge une image et retourne son contenu binaire.
 * Retourne null plutot que de lever : une jaquette manquante ne doit jamais
 * empecher l'enregistrement d'un item.
 */
export async function telecharger(url) {
  if (!url) return null;

  try {
    const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });
    if (!reponse.ok) return null;

    const type = (reponse.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!TYPES_ACCEPTES.has(type)) return null;

    const donnees = Buffer.from(await reponse.arrayBuffer());
    if (donnees.length === 0 || donnees.length > TAILLE_MAX) return null;

    return { donnees, mime: type };
  } catch {
    return null;
  }
}
