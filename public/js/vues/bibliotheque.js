// Ecran principal : la bibliotheque, en etagere ou en grille.

import { api } from "../api.js";
import {
  TYPES,
  element,
  parTome,
  icone,
  libelleType,
  messageVide,
  vider,
  vignetteItem,
} from "../ui.js";
import { ouvrirFiche } from "./fiche.js";

/**
 * Filtres de la bibliotheque.
 *
 * Ils sont **mutuellement exclusifs** : poser un rayon efface la recherche, et
 * inversement. Deux filtres cumules produiraient des ecrans vides qu'on ne
 * saurait pas expliquer, et la puce d'annulation ne pourrait plus dire d'un mot
 * ce qui est en cours.
 */
const filtres = { q: "", type: "", filtre: "", serie_id: "", personne_id: "" };

// Etiquette affichee dans la puce d'annulation pour une serie ou une personne :
// l'identifiant seul ne dit rien a l'utilisateur.
let etiquetteFiltre = "";

let mode = "etagere";

const racineCourante = () => document.querySelector("#contenu");

export function definirRecherche(texte) {
  reinitialiser({ viderChamp: false });
  filtres.q = texte;
}

export const filtreActif = (nom, valeur) => filtres[nom] === valeur;

/**
 * Efface tous les filtres.
 *
 * `viderChamp` vaut faux quand c'est la recherche elle-meme qui appelle : sans
 * quoi la barre se vidait a chaque frappe, la temporisation de 250 ms effacant
 * le texte au moment meme de lancer la requete.
 */
function reinitialiser({ viderChamp = true } = {}) {
  filtres.q = "";
  filtres.type = "";
  filtres.filtre = "";
  filtres.serie_id = "";
  filtres.personne_id = "";
  etiquetteFiltre = "";

  if (!viderChamp) return;
  const champ = document.querySelector("#champ-recherche");
  if (champ) champ.value = "";
}

/**
 * Signale que les filtres ont change.
 *
 * Le rail vit dans la coque, construite par le routeur. Poser un filtre alors
 * qu'on est deja sur la bibliotheque ne change pas l'adresse, donc ne declenche
 * ni le routeur ni la reconstruction du rail : le rayon actif restait celui du
 * rendu precedent. Un evenement evite d'importer la coque ici, ce qui creerait
 * un cycle entre ce module et app.js.
 */
const signalerChangement = () =>
  document.dispatchEvent(new CustomEvent("collectio:filtres"));

/** Pose un filtre, ou l'annule s'il etait deja actif. */
export function basculerFiltre(nom, valeur, etiquette = "") {
  const etaitActif = filtres[nom] === valeur;
  reinitialiser();
  if (!etaitActif) {
    filtres[nom] = valeur;
    etiquetteFiltre = etiquette;
  }
  if (location.hash !== "#/bibliotheque") location.hash = "#/bibliotheque";
  else {
    afficher(racineCourante());
    signalerChangement();
  }
}

/** Filtre depuis un autre ecran : collection ouverte, personne creditee. */
export function filtrerSur(nom, valeur, etiquette) {
  reinitialiser();
  filtres[nom] = valeur;
  etiquetteFiltre = etiquette;

  // Deja sur la bibliotheque : l'adresse ne bouge pas, donc rien ne se
  // declenche tout seul.
  if (location.hash === "#/bibliotheque") {
    afficher(racineCourante());
    signalerChangement();
  } else {
    location.hash = "#/bibliotheque";
  }
}

/** Traduit l'etat des filtres en parametres de requete. */
function requete() {
  const envoi = { tri: "titre", limite: 500 };
  if (filtres.q) envoi.q = filtres.q;
  if (filtres.type) envoi.type = filtres.type;
  if (filtres.serie_id) envoi.serie_id = filtres.serie_id;
  if (filtres.personne_id) envoi.personne_id = filtres.personne_id;

  if (filtres.filtre === "nonvus") envoi.vu = "0";
  if (filtres.filtre === "pretes") envoi.prete = "1";
  if (filtres.filtre === "doublons") envoi.doublon = "1";
  return envoi;
}

/** Le libelle de la puce d'annulation, ou null si rien n'est filtre. */
function libelleFiltre() {
  if (filtres.q) return `Recherche : ${filtres.q}`;
  if (filtres.type) return `Rayon : ${libelleType(filtres.type)}`;
  if (filtres.serie_id) return `Collection : ${etiquetteFiltre}`;
  if (filtres.personne_id) return `Credite : ${etiquetteFiltre}`;
  if (filtres.filtre) {
    return {
      nonvus: "Pas encore vus",
      pretes: "Sortis de la maison",
      doublons: "Doubles exemplaires",
    }[filtres.filtre];
  }
  return null;
}

// --- Cartes de tete --------------------------------------------------------

function carteProgression(stats, series) {
  const pourcent = stats.total > 0 ? Math.round((stats.vus / stats.total) * 100) : 0;
  const completes = series.filter((serie) => serie.complete).length;
  const manquants = series.reduce((somme, serie) => somme + serie.manquants.length, 0);

  const chiffre = (valeur, libelle, couleur) =>
    element("div", {}, [
      element("div", {
        class: "chiffre-valeur",
        style: couleur ? `color:${couleur}` : null,
        texte: String(valeur),
      }),
      element("div", { class: "chiffre-libelle", texte: libelle }),
    ]);

  return element("div", { class: "carte large" }, [
    element("div", { class: "rangee", style: "margin-bottom:12px" }, [
      element("span", { class: "surtitre", texte: "Progression" }),
      element("span", { class: "pousse tabulaire", style: "font-size:13px" }, [
        element("strong", { style: "font-size:17px", texte: String(stats.vus) }),
        ` vus ou lus sur ${stats.total}`,
      ]),
    ]),
    element("div", { class: "piste" }, [element("span", { style: `width:${pourcent}%` })]),
    element("div", { class: "chiffres", style: "margin-top:16px" }, [
      chiffre(stats.series, "collections"),
      chiffre(completes, "series completes", "var(--app-ok)"),
      chiffre(manquants, "tomes manquants", "var(--app-warn)"),
      chiffre(stats.personnes, "personnes"),
    ]),
  ]);
}

function carteSurveillance(stats, series, items) {
  const manquants = series.reduce((somme, serie) => somme + serie.manquants.length, 0);
  const incompletes = series.filter((serie) => serie.manquants.length > 0).length;
  const prete = items.find((item) => item.prete_a);

  const ligne = (ico, teinte, texte, action) =>
    element("button", { class: "ligne-surveillance", type: "button", onclick: action }, [
      element(
        "span",
        { class: "rond", style: `background:${teinte}-soft);color:${teinte})` },
        [icone(ico)],
      ),
      element("span", { texte }),
    ]);

  const lignes = [
    manquants > 0
      ? ligne(
          "puzzle-piece",
          "var(--app-warn",
          `${manquants} tome${manquants > 1 ? "s" : ""} manquant${manquants > 1 ? "s" : ""} dans ${incompletes} collection${incompletes > 1 ? "s" : ""}`,
          () => {
            location.hash = "#/collections";
          },
        )
      : null,
    stats.pretes > 0
      ? ligne(
          "hand-arrow-up",
          "var(--app-warn",
          prete
            ? `« ${prete.titre} » est chez ${prete.prete_a}`
            : `${stats.pretes} objets sont sortis de la maison`,
          () => basculerFiltre("filtre", "pretes"),
        )
      : null,
    stats.total - stats.vus > 0
      ? ligne(
          "eye-closed",
          "var(--app-accent",
          `${stats.total - stats.vus} objets attendent encore d'etre vus ou lus`,
          () => basculerFiltre("filtre", "nonvus"),
        )
      : null,
  ].filter(Boolean);

  return element("div", { class: "carte etroite" }, [
    element("div", { class: "surtitre", style: "margin-bottom:6px", texte: "A surveiller" }),
    ...(lignes.length > 0
      ? lignes
      : [element("p", { class: "compteur", texte: "Rien a signaler : tout est vu et complet." })]),
  ]);
}

// --- Affichage -------------------------------------------------------------

/**
 * Regroupe par type, dans l'ordre declare des types.
 *
 * L'ordre d'apparition dans la liste ne convient pas : les items arrivent tries
 * par titre, ce qui ferait passer Documentaire avant Film selon la collection.
 * La table des types porte un rang, c'est lui qui fait foi.
 */
function grouperParType(items) {
  const paquets = new Map();
  for (const item of items) {
    if (!paquets.has(item.type)) paquets.set(item.type, []);
    paquets.get(item.type).push(item);
  }

  const ordonnes = new Map();
  for (const cle of Object.keys(TYPES)) {
    if (paquets.has(cle)) ordonnes.set(cle, paquets.get(cle));
  }
  // Un type retire de la table alors que des items le portent encore ne doit
  // pas faire disparaitre ces items de l'ecran.
  for (const [cle, lot] of paquets) if (!ordonnes.has(cle)) ordonnes.set(cle, lot);

  return ordonnes;
}

function sectionEtagere(type, lot, rafraichir, montrerTome = false) {
  const vus = lot.filter((item) => item.vu).length;
  const pourcent = lot.length > 0 ? Math.round((vus / lot.length) * 100) : 0;

  return element("section", { class: "section-etagere" }, [
    element("div", { class: "section-tete" }, [
      element("span", { class: "rail-trait", style: "height:17px" }),
      element("h2", { texte: libelleType(type) }),
      element("span", {
        class: "nombre",
        texte: `${lot.length} objet${lot.length > 1 ? "s" : ""}`,
      }),
      element("span", { class: "section-progression" }, [
        element("span", { class: "mini-piste" }, [element("span", { style: `width:${pourcent}%` })]),
        `${vus} / ${lot.length}`,
      ]),
    ]),
    element("div", { class: "etagere" }, [
      element(
        "div",
        // Le rang ajoute une troisieme ligne sous la jaquette : la planche et la
        // hauteur de legende doivent descendre d'autant, sinon le titre est coupe.
        { class: montrerTome ? "etagere-rangee avec-rang" : "etagere-rangee" },
        lot.map((item) =>
          vignetteItem(item, {
            surClic: () => ouvrirFiche(item.id, { surEnregistrement: rafraichir }),
            montrerTome,
          }),
        ),
      ),
    ]),
  ]);
}

export async function afficher(racine) {
  const rafraichir = () => afficher(racine);
  vider(racine);

  const tete = element("div", { class: "tete" }, [
    element("div", {}, [
      element("h1", { texte: "Bibliotheque" }),
      element("p", { class: "sous-titre", id: "resume", texte: "Chargement..." }),
    ]),
    element("div", { class: "segments" }, [
      element(
        "button",
        {
          type: "button",
          "aria-pressed": String(mode === "etagere"),
          onclick: () => {
            mode = "etagere";
            rafraichir();
          },
        },
        [icone("books"), "Etagere"],
      ),
      element(
        "button",
        {
          type: "button",
          "aria-pressed": String(mode === "grille"),
          onclick: () => {
            mode = "grille";
            rafraichir();
          },
        },
        [icone("squares-four"), "Grille"],
      ),
    ]),
  ]);

  const etiquette = libelleFiltre();
  if (etiquette) {
    tete.firstChild.append(
      element(
        "button",
        {
          class: "puce-filtre",
          type: "button",
          title: "Annuler le filtre",
          onclick: () => {
            reinitialiser();
            rafraichir();
          },
        },
        [icone("x", { taille: 12 }), etiquette],
      ),
    );
  }

  racine.append(tete);

  const surUneCollection = Boolean(filtres.serie_id);

  const [donnees, stats, listeSeries] = await Promise.all([
    api.items(requete()),
    api.stats(),
    api.series().catch(() => ({ series: [] })),
  ]);

  // Dans une collection, l'ordre naturel est celui des tomes, pas l'alphabet :
  // le tri par titre eparpillait le 1, le 2 et le 10 aux quatre coins de la
  // rangee. L'API ne propose pas ce tri, et il ne vaut que pour cette vue.
  if (surUneCollection) donnees.items.sort(parTome);

  racine.querySelector("#resume").textContent = etiquette
    ? `${donnees.total} resultat${donnees.total > 1 ? "s" : ""}`
    : `${stats.total} objets, ${stats.series} collections, ${stats.personnes} personnes creditees`;

  // Rayons defilants : la contrepartie mobile du rail, masquee au-dela de 900 px
  // par la feuille de styles.
  const rayons = (stats.par_type ?? []).filter((entree) => entree.n > 0);
  if (rayons.length > 0) {
    racine.append(
      element(
        "div",
        { class: "rayons-defilants" },
        rayons.map((rayon) =>
          element(
            "button",
            {
              type: "button",
              "aria-pressed": String(filtres.type === rayon.type),
              onclick: () => basculerFiltre("type", rayon.type),
            },
            [`${libelleType(rayon.type)} ${rayon.n}`],
          ),
        ),
      ),
    );
  }

  // Les cartes de tete decrivent la collection entiere : les afficher sous un
  // filtre laisserait croire qu'elles portent sur le sous-ensemble affiche.
  if (!etiquette) {
    racine.append(
      element("div", { class: "cartes" }, [
        carteProgression(stats, listeSeries.series),
        carteSurveillance(stats, listeSeries.series, donnees.items),
      ]),
    );
  }

  if (donnees.items.length === 0) {
    racine.append(
      messageVide(
        etiquette ? "Aucun resultat" : "La bibliotheque est vide",
        etiquette
          ? "Annulez le filtre, ou essayez un autre terme."
          : "Scannez un code-barres pour commencer.",
      ),
    );
    return;
  }

  if (mode === "grille") {
    racine.append(
      element(
        "div",
        { class: "grille" },
        donnees.items.map((item) =>
          vignetteItem(item, {
            surClic: () => ouvrirFiche(item.id, { surEnregistrement: rafraichir }),
            reflet: false,
            montrerTome: surUneCollection,
          }),
        ),
      ),
    );
  } else {
    const paquets = grouperParType(donnees.items);
    racine.append(
      element(
        "div",
        {},
        [...paquets.keys()].map((type) =>
          sectionEtagere(type, paquets.get(type), rafraichir, surUneCollection),
        ),
      ),
    );
  }

  if (donnees.total > donnees.items.length) {
    racine.append(
      element("p", {
        class: "compteur",
        style: "text-align:center;margin-top:20px",
        texte: `${donnees.items.length} objets affiches sur ${donnees.total}.`,
      }),
    );
  }
}
