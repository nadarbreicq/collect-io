// Amorcage, navigation et coque.
//
// La navigation se fait cote navigateur, a partir de la partie de l'adresse
// situee apres le # : passer d'un ecran a l'autre ne recharge pas la page et
// n'appelle pas le serveur. Le serveur, lui, renvoie toujours index.html, ce
// qui permet d'ouvrir directement une adresse interne ou de la recharger.

import { api } from "./api.js";
import {
  $,
  appliquerTheme,
  chargerTypes,
  element,
  icone,
  libelleType,
  notifier,
  themeRetenu,
  TYPES,
  vider,
} from "./ui.js";
import * as bibliotheque from "./vues/bibliotheque.js";
import * as personnes from "./vues/personnes.js";
import * as ajouter from "./vues/ajouter.js";
import * as collections from "./vues/collections.js";
import * as outils from "./vues/outils.js";

const contenu = $("#contenu");

const ROUTES = [
  [/^\/?$|^\/(bibliotheque|collection)$/, "bibliotheque", () => bibliotheque.afficher(contenu)],
  // `/scan` reste accepte : les liens et signets existants continuent de marcher.
  [/^\/(ajouter|scan)$/, "ajouter", () => ajouter.afficher(contenu)],
  [/^\/(collections|series)$/, "collections", () => collections.afficherListe(contenu)],
  [/^\/serie\/(\d+)$/, "collections", (id) => collections.afficherDetail(contenu, Number(id))],
  [/^\/personnes$/, "personnes", () => personnes.afficherListe(contenu)],
  [/^\/personne\/(\d+)$/, "personnes", (id) => personnes.afficherDetail(contenu, Number(id))],
  [/^\/outils$/, "outils", () => outils.afficher(contenu)],
];

// Les cinq destinations, partagees par le rail et la barre d'onglets mobile.
const NAVIGATION = [
  { vue: "bibliotheque", href: "#/bibliotheque", libelle: "Bibliotheque", ico: "books" },
  { vue: "ajouter", href: "#/ajouter", libelle: "Ajouter", ico: "barcode" },
  { vue: "collections", href: "#/collections", libelle: "Collections", ico: "stack" },
  { vue: "personnes", href: "#/personnes", libelle: "Personnes", ico: "users-three" },
  { vue: "outils", href: "#/outils", libelle: "Outils", ico: "sliders-horizontal" },
];

// Icone par type d'objet. Un type ajoute a la main par l'utilisateur n'y figure
// pas : il retombe sur celle de sa famille, jamais sur un trou.
const ICONE_TYPE = {
  film: "film-slate",
  serie: "television-simple",
  documentaire: "binoculars",
  spectacle: "mask-happy",
  concert: "music-notes",
  jeu: "game-controller",
  bd: "book-open",
  comics: "lightning",
  manga: "book-bookmark",
  livre: "book",
  artbook: "palette",
};

const ICONE_FAMILLE = { video: "film-slate", papier: "book", autre: "puzzle-piece" };

export const iconeDuType = (cle, famille) =>
  ICONE_TYPE[cle] ?? ICONE_FAMILLE[famille] ?? "puzzle-piece";

// Les trois coups d'oeil du rail. Ce sont des filtres transverses : ils
// repondent a une question qu'on se pose sur toute la collection, pas sur un
// type en particulier.
export const COUPS_DOEIL = [
  { cle: "nonvus", libelle: "Pas encore vus", ico: "eye-closed" },
  { cle: "pretes", libelle: "Sortis de la maison", ico: "hand-arrow-up" },
  { cle: "doublons", libelle: "Doubles exemplaires", ico: "copy" },
];

// --- Coque -----------------------------------------------------------------

/**
 * Construit le rail et la barre d'onglets.
 *
 * Appele apres chaque rendu : les comptes par rayon changent des qu'un objet
 * est ajoute ou supprime, et un rail fige mentirait sur l'etat de la base.
 */
export async function peuplerCoque(vueActive) {
  const onglets = $("#onglets");
  vider(onglets).append(
    ...NAVIGATION.map((entree) =>
      element(
        "a",
        { href: entree.href, "aria-current": String(entree.vue === vueActive) },
        [icone(entree.ico), element("span", { texte: entree.libelle })],
      ),
    ),
  );

  const rail = $("#rail");
  let stats = null;
  try {
    stats = await api.stats();
  } catch {
    // Le rail sait se passer des comptes ; l'ecran principal signalera l'erreur.
  }

  const compte = (cle) =>
    stats?.par_type?.find((entree) => entree.type === cle)?.n ?? null;

  const lien = (entree) =>
    element(
      "a",
      {
        class: "rail-lien",
        href: entree.href,
        "aria-current": String(entree.vue === vueActive),
      },
      [
        icone(entree.ico),
        element("span", { texte: entree.libelle }),
        entree.compte !== null && entree.compte !== undefined
          ? element("span", { class: "compte", texte: String(entree.compte) })
          : null,
      ],
    );

  const comptesNavigation = {
    bibliotheque: stats?.total ?? null,
    collections: stats?.series ?? null,
    personnes: stats?.personnes ?? null,
  };

  const rayons = Object.keys(TYPES)
    .map((cle) => ({ cle, n: compte(cle) }))
    .filter((rayon) => rayon.n > 0);

  vider(rail).append(
    element(
      "nav",
      { class: "rail-groupe" },
      NAVIGATION.map((entree) => lien({ ...entree, compte: comptesNavigation[entree.vue] })),
    ),

    rayons.length > 0 ? element("div", { class: "rail-filet" }) : null,
    rayons.length > 0
      ? element("div", { class: "rail-groupe" }, [
          element("div", { class: "rail-titre", texte: "Rayons" }),
          ...rayons.map((rayon) =>
            element(
              "button",
              {
                class: "rail-lien",
                type: "button",
                "aria-current": String(bibliotheque.filtreActif("type", rayon.cle)),
                onclick: () => bibliotheque.basculerFiltre("type", rayon.cle),
              },
              [
                element("span", { class: "rail-trait" }),
                element("span", { texte: libelleType(rayon.cle) }),
                element("span", { class: "compte", texte: String(rayon.n) }),
              ],
            ),
          ),
        ])
      : null,

    element("div", { class: "rail-filet" }),
    element("div", { class: "rail-groupe" }, [
      element("div", { class: "rail-titre", texte: "Coups d'oeil" }),
      ...COUPS_DOEIL.map((oeil) =>
        element(
          "button",
          {
            class: "rail-lien",
            type: "button",
            "aria-current": String(bibliotheque.filtreActif("filtre", oeil.cle)),
            onclick: () => bibliotheque.basculerFiltre("filtre", oeil.cle),
          },
          [icone(oeil.ico), element("span", { texte: oeil.libelle })],
        ),
      ),
    ]),
  );
}

// --- Routage ---------------------------------------------------------------

async function router() {
  const chemin = location.hash.replace(/^#/, "") || "/bibliotheque";

  for (const [motif, vue, afficher] of ROUTES) {
    const trouve = chemin.match(motif);
    if (!trouve) continue;

    // Les groupes de capture des alternatives (`bibliotheque|collection`) ne
    // sont pas des arguments : seules les routes a parametre numerique en
    // attendent un.
    const parametres = trouve.slice(1).filter((valeur) => /^\d+$/.test(valeur ?? ""));

    try {
      await afficher(...parametres);
    } catch (erreur) {
      notifier(erreur.message, "erreur");
      vider(contenu).append(
        element("div", { class: "vide" }, [
          element("strong", { texte: "Une erreur est survenue" }),
          element("p", { texte: erreur.message }),
        ]),
      );
    }
    await peuplerCoque(vue);
    return;
  }

  vider(contenu).append(
    element("div", { class: "vide" }, [
      element("strong", { texte: "Page introuvable" }),
      element("a", { href: "#/bibliotheque", texte: "Retour a la bibliotheque" }),
    ]),
  );
  await peuplerCoque("");
}

export { router };

// --- Recherche -------------------------------------------------------------

const champRecherche = $("#champ-recherche");

// La recherche se declenche a la frappe, mais pas a chaque touche : sans cette
// temporisation, taper "Mikkelsen" lancerait neuf requetes au lieu d'une.
let minuterie = null;

function lancerRecherche() {
  bibliotheque.definirRecherche(champRecherche.value.trim());
  if (location.hash !== "#/bibliotheque") location.hash = "#/bibliotheque";
  else router();
}

champRecherche.addEventListener("input", () => {
  clearTimeout(minuterie);
  minuterie = setTimeout(lancerRecherche, 250);
});

$("#formulaire-recherche").addEventListener("submit", (evenement) => {
  evenement.preventDefault();
  clearTimeout(minuterie);
  lancerRecherche();
});

// Barre oblique pour aller a la recherche, comme dans la plupart des outils.
document.addEventListener("keydown", (evenement) => {
  const dansUnChamp = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  if (evenement.key === "/" && !dansUnChamp) {
    evenement.preventDefault();
    champRecherche.focus();
  }
});

// La bibliotheque previent quand ses filtres changent sans que l'adresse bouge :
// le rail doit alors redessiner le rayon et le coup d'oeil actifs.
document.addEventListener("collectio:filtres", () => {
  peuplerCoque("bibliotheque");
});

// --- Theme -----------------------------------------------------------------

$("#themes").addEventListener("click", (evenement) => {
  const bouton = evenement.target.closest("[data-theme-choix]");
  if (bouton) appliquerTheme(bouton.dataset.themeChoix);
});

// --- Demarrage -------------------------------------------------------------

/**
 * Injecte le sprite d'icones dans le document.
 *
 * Les references SVG externes (`<use href="/icones.svg#id">`) ne sont pas
 * traitees de la meme facon par tous les navigateurs. Charger le sprite une
 * fois et le poser dans la page rend les references purement internes, donc
 * fiables partout, pour une seule requete mise en cache.
 */
async function chargerIcones() {
  const reponse = await fetch("/icones.svg");
  if (!reponse.ok) throw new Error(`Icones indisponibles (${reponse.status})`);
  $("#sprite").innerHTML = await reponse.text();
}

appliquerTheme(themeRetenu());

window.addEventListener("hashchange", router);

// Les types et les icones sont charges avant le premier rendu : toutes les vues
// en dependent, et un rendu anticipe afficherait des cles brutes et des trous.
await Promise.allSettled([
  chargerIcones().catch((erreur) => notifier(erreur.message, "erreur")),
  chargerTypes().catch((erreur) => notifier(`Types indisponibles : ${erreur.message}`, "erreur")),
]);

router();
