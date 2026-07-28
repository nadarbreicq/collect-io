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

/**
 * Icone du sprite Phosphor.
 *
 * Le sprite est injecte dans le document au demarrage, donc la reference est
 * toujours interne (`#ph-...`). Passer par `createElementNS` est obligatoire :
 * un `<svg>` cree avec `createElement` recoit l'espace de noms HTML et le
 * navigateur ne le dessine pas.
 */
export function icone(nom, { taille = null, classe = "ico" } = {}) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", classe);
  svg.setAttribute("aria-hidden", "true");
  if (taille) svg.style.fontSize = typeof taille === "number" ? `${taille}px` : taille;

  const use = document.createElementNS(NS, "use");
  use.setAttribute("href", `#ph-${nom}`);
  svg.append(use);
  return svg;
}

/** "Camille Vasseur" donne "CV" ; un nom d'un seul mot donne ses deux lettres. */
export function initiales(nom) {
  const mots = String(nom ?? "").trim().split(/\s+/).filter(Boolean);
  if (mots.length === 0) return "?";
  if (mots.length === 1) return mots[0].slice(0, 2).toUpperCase();
  return (mots[0][0] + mots[mots.length - 1][0]).toUpperCase();
}

// --- Bandeau de confirmation -----------------------------------------------

let bandeauCourant = null;

/**
 * Bandeau centre en bas de l'ecran.
 *
 * Reserve aux actions dont l'effet ne se voit pas a l'ecran : basculer un etat
 * deja visible sur la vignette n'a pas besoin d'etre annonce. Un seul bandeau a
 * la fois, sans quoi une suite d'actions rapides empile des messages qui se
 * masquent les uns les autres.
 */
export function notifier(message, genre = "") {
  bandeauCourant?.remove();

  const boite = element("div", { class: `bandeau ${genre}` }, [
    icone(genre === "erreur" ? "warning" : "info"),
    element("span", { texte: message }),
    element(
      "button",
      { type: "button", "aria-label": "Fermer", onclick: () => boite.remove() },
      [icone("x")],
    ),
  ]);

  bandeauCourant = boite;
  $("#notifications").append(boite);

  setTimeout(() => {
    if (!boite.isConnected) return;
    boite.style.transition = "opacity .3s";
    boite.style.opacity = "0";
    setTimeout(() => boite.remove(), 300);
  }, 3600);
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

const FOCUSABLES =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

document.addEventListener("keydown", (evenement) => {
  const fenetre = $("#fenetre");
  if (fenetre.hidden) return;

  if (evenement.key === "Escape") {
    fermerFenetre();
    return;
  }

  // Piege a focus : sans lui, la tabulation sort de la modale et parcourt la
  // page du dessous, que le voile rend pourtant inaccessible a la souris.
  if (evenement.key !== "Tab") return;

  const cibles = [...fenetre.querySelectorAll(FOCUSABLES)].filter(
    (noeud) => noeud.offsetParent !== null,
  );
  if (cibles.length === 0) return;

  const premier = cibles[0];
  const dernier = cibles[cibles.length - 1];

  if (evenement.shiftKey && document.activeElement === premier) {
    evenement.preventDefault();
    dernier.focus();
  } else if (!evenement.shiftKey && document.activeElement === dernier) {
    evenement.preventDefault();
    premier.focus();
  }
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

/**
 * Forme abregee, pour les vignettes : "S. 3", "T. 12", ou "T. 4-6".
 *
 * Une integrale couvre un intervalle : afficher son seul premier tome laisserait
 * croire qu'on ne possede que celui-la.
 */
export const abregeTome = (type, numero, fin = null) => {
  const lettre = typeOu(type, {}).unite === "saison" ? "S" : "T";
  return fin && fin > numero ? `${lettre}. ${numero}-${fin}` : `${lettre}. ${numero}`;
};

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

/**
 * Le boitier d'un item : la jaquette et les pastilles d'etat qui s'y posent.
 *
 * Les trois pastilles occupent des coins differents et peuvent coexister : un
 * tome prete et deja lu porte les trois.
 */
export function jaquetteDe(item, classe = "jaquette") {
  return element("div", { class: classe }, [
    item.a_jaquette
      ? element("img", { src: adresseJaquette(item), alt: "", loading: "lazy" })
      : element("div", { class: "jaquette-absente", texte: item.titre ?? "Sans jaquette" }),
    item.prete_a
      ? element("span", { class: "past-prete", title: `Prete a ${item.prete_a}` }, [
          icone("hand-arrow-up", { taille: 12 }),
          item.prete_a,
        ])
      : null,
    item.vu ? element("span", { class: "past-vu", title: libelleVu(item.type) }, [icone("check")]) : null,
    item.tome
      ? element("span", {
          class: "past-tome",
          texte: abregeTome(item.type, item.tome, item.tome_fin),
        })
      : null,
  ]);
}

/**
 * Vignette complete : boitier, reflet, titre et meta.
 *
 * Le reflet est une seconde copie de l'image retournee et estompee. Il n'est
 * dessine qu'en mode etagere : en grille, les vignettes sont trop rapprochees
 * pour qu'il se lise autrement que comme du bruit.
 */
export function vignetteItem(item, { surClic, reflet = true, montrerTome = false } = {}) {
  const source = item.a_jaquette ? adresseJaquette(item) : null;

  return element(
    "button",
    {
      class: "vignette",
      type: "button",
      title: [item.titre, item.annee_oeuvre, item.editeur].filter(Boolean).join(" - "),
      onclick: surClic,
    },
    [
      jaquetteDe(item),
      reflet && source
        ? element("div", { class: "reflet" }, [element("img", { src: source, alt: "" })])
        : reflet
          ? element("div", { class: "reflet" })
          : null,
      element("span", { class: "vignette-legende" }, [
        // Dans une collection, le rang prime sur le titre : on cherche le tome 7,
        // pas "Contre-attaque". Il passe donc au-dessus, en accent.
        montrerTome && item.tome
          ? element("span", {
              class: "vignette-rang",
              texte: item.tome_fin && item.tome_fin > item.tome
                ? `${libelleTome(item.type)}s ${item.tome} a ${item.tome_fin}`
                : `${libelleTome(item.type)} ${item.tome}`,
            })
          : null,
        element("span", { class: "vignette-titre", texte: item.titre }),
        element("span", {
          class: "vignette-meta",
          texte: [item.annee_oeuvre, resumerSupports(item.supports) || libelleType(item.type)]
            .filter(Boolean)
            .join(" - "),
        }),
      ]),
    ],
  );
}

/** Tri par rang, les objets sans numero rejetes a la fin, puis par titre. */
export function parTome(a, b) {
  if (a.tome && b.tome && a.tome !== b.tome) return a.tome - b.tome;
  if (a.tome && !b.tome) return -1;
  if (!a.tome && b.tome) return 1;
  return String(a.titre ?? "").localeCompare(String(b.titre ?? ""), "fr");
}

// --- Theme -----------------------------------------------------------------

const CLE_THEME = "collectio-theme";

/**
 * Applique un theme et le retient.
 *
 * "auto" ne fige rien : c'est la requete media de la feuille de styles qui
 * tranche, et l'interface suit alors le bureau en direct, sans rechargement.
 */
export function appliquerTheme(theme) {
  const choisi = ["auto", "clair", "sombre"].includes(theme) ? theme : "auto";
  document.documentElement.dataset.theme = choisi;
  try {
    localStorage.setItem(CLE_THEME, choisi);
  } catch {
    // Navigation privee ou stockage refuse : le theme vaut pour la session.
  }
  for (const bouton of document.querySelectorAll("[data-theme-choix]")) {
    bouton.setAttribute("aria-pressed", String(bouton.dataset.themeChoix === choisi));
  }
}

export function themeRetenu() {
  try {
    return localStorage.getItem(CLE_THEME) ?? "auto";
  } catch {
    return "auto";
  }
}

export function messageVide(titre, detail) {
  return element("div", { class: "vide" }, [
    element("strong", { texte: titre }),
    detail ? element("span", { texte: detail }) : null,
  ]);
}

/**
 * Categorie de recherche correspondant a un type d'objet.
 *
 * Les sources ne couvrent pas les memes domaines : TMDB pour la video, Google
 * Books et Open Library pour le papier, une base de jeux pour les jeux video.
 * Faute de cette distinction, un jeu etait cherche parmi les films et ramenait
 * des affiches d'adaptations ou des captures de sites de telechargement.
 */
export function categoriePourType(type) {
  if (type === "jeu") return "jeu";
  if (familleDe(type) === "papier") return "livre";
  if (type === "serie") return "serie";
  return "film";
}
