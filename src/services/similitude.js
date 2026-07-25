// Mesure de ressemblance entre deux titres.
//
// Sert a decider si une fiche TMDB correspond vraiment au titre fourni par la
// BnF. Sans cette verification, la recherche prend le premier resultat de la
// bonne annee et se trompe silencieusement : le catalogue de la BnF contenant
// "Artic" (coquille pour "Arctic"), TMDB repondait par un documentaire
// canadien sans rapport, dont le titre ecrasait ensuite celui de la BnF.
//
// Deux mesures combinees, parce qu'aucune ne suffit seule :
//
//   - la distance de Levenshtein attrape les coquilles ("artic" / "arctic")
//     mais s'effondre des que le titre est reformule ;
//   - le recouvrement de mots attrape les variantes de formulation
//     ("Le Seigneur des anneaux" / "Seigneur des anneaux, Le") mais accepte
//     n'importe quoi sur les titres d'un seul mot.

/** Minuscules, sans accents, sans ponctuation, espaces normalises. */
export function normaliser(texte) {
  return String(texte ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")   // retire les diacritiques
    .replace(/['’`]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

/** Distance d'edition : nombre minimal d'ajouts, retraits ou substitutions. */
function levenshtein(a, b) {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  // Une seule ligne de travail suffit : la distance ne depend que de la
  // precedente. Cela evite d'allouer une matrice complete.
  let precedente = Array.from({ length: b.length + 1 }, (_, i) => i);

  for (let i = 1; i <= a.length; i += 1) {
    const courante = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cout = a[i - 1] === b[j - 1] ? 0 : 1;
      courante[j] = Math.min(
        courante[j - 1] + 1,          // ajout
        precedente[j] + 1,            // retrait
        precedente[j - 1] + cout,     // substitution
      );
    }
    precedente = courante;
  }
  return precedente[b.length];
}

/** Ressemblance caractere par caractere, entre 0 et 1. */
function ratioEdition(a, b) {
  const longueur = Math.max(a.length, b.length);
  return longueur === 0 ? 1 : 1 - levenshtein(a, b) / longueur;
}

/** Proportion de mots du titre le plus court presents dans l'autre. */
function recouvrementMots(a, b) {
  const motsA = new Set(a.split(" ").filter((mot) => mot.length > 2));
  const motsB = new Set(b.split(" ").filter((mot) => mot.length > 2));
  if (motsA.size === 0 || motsB.size === 0) return 0;

  const [petit, grand] = motsA.size <= motsB.size ? [motsA, motsB] : [motsB, motsA];
  let communs = 0;
  for (const mot of petit) if (grand.has(mot)) communs += 1;

  return communs / petit.size;
}

/**
 * Ressemblance entre deux titres, entre 0 et 1.
 *
 * On garde la meilleure des deux mesures : un titre peut etre soit mal
 * orthographie, soit reformule, rarement les deux a la fois.
 */
export function ressemblance(titreA, titreB) {
  const a = normaliser(titreA);
  const b = normaliser(titreB);
  if (!a || !b) return 0;
  if (a === b) return 1;

  // Un titre contenu dans l'autre est un bon signe, mais la note doit dependre
  // de la place qu'il y occupe. "Arctic" dans "Arctic Edition speciale" est un
  // vrai rapprochement ; "Artic" dans "Into the Artic: Awakening" n'est qu'une
  // coincidence de cinq lettres, et c'est precisement l'erreur qui faisait
  // retenir un documentaire canadien a la place du film cherche.
  if (a.includes(b) || b.includes(a)) {
    const proportion = Math.min(a.length, b.length) / Math.max(a.length, b.length);
    return 0.5 + 0.45 * proportion;
  }

  return Math.max(ratioEdition(a, b), recouvrementMots(a, b));
}

// Seuil d'application AUTOMATIQUE de l'enrichissement. Volontairement eleve.
//
// Les essais sur des cas reels montrent qu'un seuil moyen ne separe pas le bon
// du mauvais. Le catalogue de la BnF contenant "Artic" (coquille pour
// "Arctic") :
//
//   "Artic" / "Arctic"  = 0.83   le bon film
//   "Artic" / "Artico"  = 0.88   un film argentin de 2010, sans rapport
//
// Le mauvais rapprochement obtient une meilleure note que le bon, et aucun
// seuil ne peut les departager : la difference est d'une lettre dans les deux
// cas. Pire, TMDB ne renvoie meme pas "Arctic" pour cette recherche.
//
// La conclusion n'est pas de mieux calculer, mais de ne pas trancher seul :
// au-dessus du seuil la fiche est appliquee d'office, en dessous les
// propositions sont presentees et c'est l'utilisateur qui choisit. Mieux vaut
// un clic de plus qu'une fiche fausse dans le catalogue.
export const SEUIL = 0.9;
