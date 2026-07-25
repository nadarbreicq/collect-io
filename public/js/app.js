// Amorcage et navigation.
//
// La navigation se fait cote navigateur, a partir de la partie de l'adresse
// situee apres le # : passer d'un ecran a l'autre ne recharge pas la page et
// n'appelle pas le serveur. Le serveur, lui, renvoie toujours index.html, ce
// qui permet d'ouvrir directement une adresse interne ou de la recharger.

import { $, chargerTypes, element, notifier, vider } from "./ui.js";
import * as collection from "./vues/collection.js";
import * as personnes from "./vues/personnes.js";
import * as scan from "./vues/scan.js";
import * as series from "./vues/series.js";
import * as outils from "./vues/outils.js";

const contenu = $("#contenu");

const ROUTES = [
  [/^\/?$|^\/collection$/, "collection", () => collection.afficher(contenu)],
  // `/scan` reste accepte : les liens et signets existants continuent de marcher.
  [/^\/(ajouter|scan)$/, "scan", () => scan.afficher(contenu)],
  [/^\/series$/, "series", () => series.afficherListe(contenu)],
  [/^\/serie\/(\d+)$/, "series", (id) => series.afficherDetail(contenu, Number(id))],
  [/^\/personnes$/, "personnes", () => personnes.afficherListe(contenu)],
  [/^\/personne\/(\d+)$/, "personnes", (id) => personnes.afficherDetail(contenu, Number(id))],
  [/^\/outils$/, "outils", () => outils.afficher(contenu)],
];

function marquerNavigation(vue) {
  for (const lien of document.querySelectorAll(".navigation a")) {
    lien.classList.toggle("actif", lien.dataset.vue === vue);
  }
}

async function router() {
  const chemin = location.hash.replace(/^#/, "") || "/collection";

  for (const [motif, vue, afficher] of ROUTES) {
    const trouve = chemin.match(motif);
    if (!trouve) continue;

    marquerNavigation(vue);
    try {
      await afficher(...trouve.slice(1));
    } catch (erreur) {
      notifier(erreur.message, "erreur");
      vider(contenu).append(
        element("div", { class: "vide" }, [
          element("strong", { texte: "Une erreur est survenue" }),
          element("span", { texte: erreur.message }),
        ]),
      );
    }
    return;
  }

  marquerNavigation("");
  vider(contenu).append(
    element("div", { class: "vide" }, [
      element("strong", { texte: "Page introuvable" }),
      element("a", { href: "#/collection", texte: "Retour a la collection" }),
    ]),
  );
}

// --- Recherche -------------------------------------------------------------

const champRecherche = $("#champ-recherche");

// La recherche se declenche a la frappe, mais pas a chaque touche : sans cette
// temporisation, taper "Mikkelsen" lancerait neuf requetes au lieu d'une.
let minuterie = null;

champRecherche.addEventListener("input", () => {
  clearTimeout(minuterie);
  minuterie = setTimeout(() => {
    collection.definirRecherche(champRecherche.value.trim());
    if (location.hash !== "#/collection") location.hash = "#/collection";
    else router();
  }, 250);
});

$("#formulaire-recherche").addEventListener("submit", (evenement) => {
  evenement.preventDefault();
  clearTimeout(minuterie);
  collection.definirRecherche(champRecherche.value.trim());
  if (location.hash !== "#/collection") location.hash = "#/collection";
  else router();
});

// Barre oblique pour aller a la recherche, comme dans la plupart des outils.
document.addEventListener("keydown", (evenement) => {
  const dansUnChamp = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  if (evenement.key === "/" && !dansUnChamp) {
    evenement.preventDefault();
    champRecherche.focus();
  }
});

window.addEventListener("hashchange", router);

// Les types sont charges avant le premier rendu : toutes les vues en dependent
// pour leurs libelles, et un rendu anticipe afficherait des cles brutes.
chargerTypes()
  .catch((erreur) => notifier(`Types indisponibles : ${erreur.message}`, "erreur"))
  .finally(router);
