// Briques d'interface partagees par toutes les vues.

/**
 * Construit un element du DOM.
 *
 * Les textes passent par `textContent`, jamais par `innerHTML` : un titre
 * contenant `<` ou `&` doit s'afficher tel quel, et non etre interprete comme
 * du HTML. C'est aussi la protection la plus simple contre l'injection de code
 * par une donnee venue d'une API externe.
 */
// Attributs qui n'ont pas de propriete accessible en ecriture sur le noeud.
// `input.list` par exemple est en lecture seule : elle renvoie l'element
// datalist rattache, et lui affecter une chaine leve une TypeError en mode
// strict, ce qui est le cas dans un module.
const ATTRIBUTS_SEULS = new Set(["list", "form", "hidden", "aria-label", "role"]);

export function element(balise, proprietes = {}, enfants = []) {
  const noeud = document.createElement(balise);

  for (const [cle, valeur] of Object.entries(proprietes)) {
    if (valeur === null || valeur === undefined || valeur === false) continue;

    if (cle === "class") noeud.className = valeur;
    else if (cle === "texte") noeud.textContent = valeur;
    else if (cle === "html") noeud.innerHTML = valeur;
    else if (cle.startsWith("on")) noeud.addEventListener(cle.slice(2), valeur);
    else if (cle.startsWith("data-") || cle.startsWith("aria-") || ATTRIBUTS_SEULS.has(cle)) {
      noeud.setAttribute(cle, valeur);
    } else noeud[cle] = valeur;
  }

  for (const enfant of [enfants].flat(3)) {
    if (enfant === null || enfant === undefined || enfant === false) continue;
    noeud.append(enfant instanceof Node ? enfant : document.createTextNode(String(enfant)));
  }
  return noeud;
}

export const $ = (selecteur, racine = document) => racine.querySelector(selecteur);

export function vider(noeud) {
  noeud.replaceChildren();
  return noeud;
}

/** Message temporaire en bas de l'ecran. */
export function notifier(message, genre = "") {
  const boite = element("div", { class: `notification ${genre}`, texte: message });
  $("#notifications").append(boite);

  setTimeout(() => {
    boite.style.opacity = "0";
    boite.style.transition = "opacity .3s";
    setTimeout(() => boite.remove(), 300);
  }, 4000);
}

// --- Fenetre modale --------------------------------------------------------

let fermetureEnCours = null;

// Contenu mis de cote par une fenetre empilee, a remettre en place quand elle
// se referme. Les noeuds detaches conservent leurs ecouteurs et l'etat des
// champs : le formulaire retrouve exactement l'etat qu'il avait.
let contenuMisDeCote = null;

/**
 * Affiche un contenu dans la fenetre modale.
 *
 * `empiler` sert aux ecrans ouverts PAR-DESSUS un autre, comme la prise de
 * photo lancee depuis le formulaire d'un item. Sans cela, refermer l'ecran du
 * dessus emporterait le formulaire avec lui, et la saisie en cours serait
 * perdue.
 */
export function ouvrirFenetre(contenu, { empiler = false } = {}) {
  const boite = $("#fenetre-contenu");

  contenuMisDeCote = empiler && boite.childNodes.length > 0 ? [...boite.childNodes] : null;

  vider(boite).append(contenu);
  $("#fenetre").hidden = false;
  document.body.style.overflow = "hidden";
}

export function fermerFenetre() {
  const boite = $("#fenetre-contenu");

  // Une fenetre empilee se referme sur celle du dessous, elle ne ferme pas tout.
  if (contenuMisDeCote) {
    const aRemettre = contenuMisDeCote;
    contenuMisDeCote = null;
    vider(boite).append(...aRemettre);
    return;
  }

  $("#fenetre").hidden = true;
  document.body.style.overflow = "";

  // Le contenu est vide, pas seulement masque : sans cela les images de
  // l'ecran precedent restent chargees en memoire et dans le document, et un
  // selecteur portant sur la page ramasse des elements invisibles.
  vider(boite);

  if (fermetureEnCours) {
    const rappel = fermetureEnCours;
    fermetureEnCours = null;
    rappel();
  }
}

/** Enregistre une action a executer a la fermeture, typiquement un rafraichissement. */
export function aLaFermeture(rappel) {
  fermetureEnCours = rappel;
}

document.addEventListener("click", (evenement) => {
  if (evenement.target.closest("[data-fermer]")) fermerFenetre();
});
document.addEventListener("keydown", (evenement) => {
  if (evenement.key === "Escape" && !$("#fenetre").hidden) fermerFenetre();
});

// --- Libelles --------------------------------------------------------------

// Types d'objets, charges depuis la base au demarrage.
//
// Ils etaient quatre listes figees dans ce fichier : les libelles, ceux qui se
// lisent plutot qu'ils ne se regardent, ceux qui comptent en saisons, et ceux
// qui sont du papier. Toutes decrivent le meme objet, elles vivent maintenant
// dans la table `types`, ou en ajouter un ne demande plus de toucher au code.
let TYPES_CHARGES = [];

/** Charge la table des types. A appeler une fois, avant le premier rendu. */
export async function chargerTypes() {
  const reponse = await fetch("/api/types");
  if (!reponse.ok) throw new Error("Types indisponibles");
  TYPES_CHARGES = (await reponse.json()).types;
  return TYPES_CHARGES;
}

export const typesConnus = () => TYPES_CHARGES;

const typeOu = (cle, defaut) => TYPES_CHARGES.find((type) => type.cle === cle) ?? defaut;

/** Libelles indexes par cle, dans l'ordre d'affichage. */
export const TYPES = new Proxy(
  {},
  {
    get: (_, cle) => typeOu(cle, null)?.libelle,
    has: (_, cle) => Boolean(typeOu(cle, null)),
    ownKeys: () => TYPES_CHARGES.map((type) => type.cle),
    getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
  },
);

export const estLu = (type) => typeOu(type, {}).verbe === "lu";

/** "Lu", "Vu" ou "Joue", selon le type. */
export const libelleVu = (type) =>
  ({ lu: "Lu", joue: "Joue", vu: "Vu" })[typeOu(type, {}).verbe ?? "vu"];

/** Libelle du bouton qui bascule l'etat, selon le type et l'etat courant. */
export function libelleBasculeVu(type, vu) {
  const participe = (typeOu(type, {}).verbe ?? "vu") === "lu" ? "lu"
    : (typeOu(type, {}).verbe ?? "vu") === "joue" ? "joue" : "vu";
  return vu ? `Marquer comme non ${participe}` : `Marquer comme ${participe}`;
}

/** "Saison" ou "Tome", selon le type. */
export const libelleTome = (type) => (typeOu(type, {}).unite === "saison" ? "Saison" : "Tome");

/** Forme abregee, pour les vignettes : "S. 3" ou "T. 12". */
export const abregeTome = (type, numero) =>
  `${typeOu(type, {}).unite === "saison" ? "S" : "T"}. ${numero}`;

/** "video", "papier" ou "autre" : decide des champs pertinents dans la fiche. */
export const familleDe = (type) => typeOu(type, {}).famille ?? "video";

export const SUPPORTS = {
  dvd: "DVD",
  bluray: "Blu-ray",
  bluray4k: "4K UHD",
  vhs: "VHS",
  cd: "CD",
  papier: "Papier",
};

export const ROLES = {
  realisateur: "Realisateur",
  acteur: "Acteur",
  scenariste: "Scenariste",
  dessinateur: "Dessinateur",
  auteur: "Auteur",
  compositeur: "Compositeur",
  interprete: "Interprete",
};

export const libelleType = (cle) => TYPES[cle] ?? cle;
export const libelleSupport = (cle) => SUPPORTS[cle] ?? cle;
export const libelleRole = (cle) => ROLES[cle] ?? cle;

/** "bluray x3, dvd" devient "Blu-ray x3, DVD" */
export function resumerSupports(supports = []) {
  return supports
    .map((entree) =>
      entree.quantite > 1
        ? `${libelleSupport(entree.support)} x${entree.quantite}`
        : libelleSupport(entree.support),
    )
    .join(", ");
}

export function octetsLisibles(octets) {
  if (octets < 1024) return `${octets} o`;
  if (octets < 1024 * 1024) return `${Math.round(octets / 1024)} ko`;
  return `${(octets / (1024 * 1024)).toFixed(1)} Mo`;
}

export function dateLisible(iso) {
  if (!iso) return "";
  const date = new Date(iso.includes("T") ? iso : iso.replace(" ", "T"));
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Adresse de la jaquette d'un item, accompagnee d'un marqueur de version.
 *
 * Le marqueur n'est pas une precaution decorative : **SQLite reutilise les
 * identifiants** liberes par une suppression. Sans lui, un nouvel item heritant
 * de l'identifiant d'un item efface se verrait attribuer l'image du precedent,
 * encore en cache dans le navigateur.
 */
export function adresseJaquette(item) {
  const version = [item.updated_at, item.jaquette_octets].filter(Boolean).join("-");
  return `/api/items/${item.id}/jaquette${version ? `?v=${encodeURIComponent(version)}` : ""}`;
}

/** Vignette d'un item, ou espace de remplacement quand la jaquette manque. */
export function jaquetteDe(item, classe = "vignette-image") {
  return element("div", { class: classe }, [
    item.a_jaquette
      ? element("img", { src: adresseJaquette(item), alt: "", loading: "lazy" })
      : element("div", { class: "vignette-absente", texte: item.titre ?? "Sans jaquette" }),
    item.prete_a
      ? element("span", { class: "pastille prete", texte: "Prete" })
      : item.vu
        ? element("span", { class: "pastille vu", texte: libelleVu(item.type) })
        : null,
  ]);
}

export function messageVide(titre, detail) {
  return element("div", { class: "vide" }, [
    element("strong", { texte: titre }),
    detail ? element("span", { texte: detail }) : null,
  ]);
}
