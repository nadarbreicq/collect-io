// Vue principale : la collection, avec recherche et filtres.

import { api } from "../api.js";
import {
  SUPPORTS,
  TYPES,
  abregeTome,
  element,
  jaquetteDe,
  libelleType,
  messageVide,
  notifier,
  resumerSupports,
  vider,
} from "../ui.js";
import { ouvrirFiche, ouvrirNouveau } from "./fiche.js";

const filtres = { q: "", type: "", support: "", vu: "", emplacement: "", tri: "titre" };

// Affichage groupe par type par defaut : passe la centaine d'objets, une grille
// continue melangeant films, BD et mangas se parcourt mal. Les sections repliees
// sont memorisees d'une visite a l'autre, on travaille souvent sur un seul type.
let grouper = true;
const replies = new Set();

function vignette(item, rafraichir) {
  return element(
    "button",
    {
      class: "vignette",
      // Les titres s'affichent en entier sur plusieurs lignes, mais l'infobulle
      // rend service sur les intitulaires tres longs des coffrets et integrales.
      title: [item.titre, item.annee_oeuvre, item.editeur].filter(Boolean).join(" - "),
      onclick: () => ouvrirFiche(item.id, { surEnregistrement: rafraichir }),
    },
    [
      jaquetteDe(item),
      element("span", { class: "vignette-titre", texte: item.titre }),
      element("span", {
        class: "vignette-meta",
        texte: [
          item.annee_oeuvre,
          item.tome ? abregeTome(item.type, item.tome) : null,
          resumerSupports(item.supports) || libelleType(item.type),
        ]
          .filter(Boolean)
          .join(" - "),
      }),
    ],
  );
}

function barreFiltres(rafraichir, emplacements) {
  const choix = (nom, vide, options) =>
    element(
      "select",
      {
        value: filtres[nom],
        onchange: (evenement) => {
          filtres[nom] = evenement.target.value;
          rafraichir();
        },
      },
      [
        element("option", { value: "", texte: vide }),
        ...options.map(([valeur, texte]) =>
          element("option", { value: valeur, texte, selected: filtres[nom] === valeur }),
        ),
      ],
    );

  return element("div", { class: "filtres" }, [
    choix("type", "Tous les types", Object.entries(TYPES)),
    choix("support", "Tous les supports", Object.entries(SUPPORTS)),
    // Le filtre porte sur tous les types a la fois : son libelle couvre donc
    // les deux verbes, la ou une fiche isolee sait dire "vu" ou "lu".
    choix("vu", "Vus ou lus : tous", [
      ["1", "Deja vus ou lus"],
      ["0", "Pas encore vus ni lus"],
    ]),
    emplacements.length > 0
      ? choix(
          "emplacement",
          "Tous les emplacements",
          emplacements.map((entree) => [entree.emplacement, `${entree.emplacement} (${entree.n})`]),
        )
      : null,
    choix("tri", "Trier par titre", [
      ["recent", "Ajouts recents"],
      ["annee", "Annee"],
      ["type", "Type"],
    ]),
    element("button", {
      class: grouper ? "principal" : "",
      style: "margin-left:auto",
      texte: grouper ? "Vue continue" : "Grouper par type",
      onclick: () => {
        grouper = !grouper;
        rafraichir();
      },
    }),
    element("button", {
      class: "principal",
      texte: "+ Ajouter",
      onclick: () => ouvrirNouveau({}, { surEnregistrement: rafraichir }),
    }),
  ]);
}

/**
 * Grille groupee par type, chaque section repliable.
 *
 * Les sections utilisent details/summary : le repli est natif, accessible au
 * clavier, et ne demande pas une ligne de JavaScript pour fonctionner.
 */
function grilleGroupee(items, rafraichir) {
  const parType = new Map();
  for (const item of items) {
    if (!parType.has(item.type)) parType.set(item.type, []);
    parType.get(item.type).push(item);
  }

  // Ordre stable, celui des types declares, plutot que l'ordre d'apparition.
  const ordonnes = Object.keys(TYPES).filter((type) => parType.has(type));

  return element(
    "div",
    { class: "sections" },
    ordonnes.map((type) => {
      const lot = parType.get(type);

      const section = element("details", { class: "section", open: !replies.has(type) }, [
        element("summary", {}, [
          element("span", { class: "section-titre", texte: libelleType(type) }),
          element("span", { class: "etiquette", texte: String(lot.length) }),
        ]),
        element(
          "div",
          { class: "grille", style: "margin-top:1rem" },
          lot.map((item) => vignette(item, rafraichir)),
        ),
      ]);

      section.addEventListener("toggle", () => {
        if (section.open) replies.delete(type);
        else replies.add(type);
      });

      return section;
    }),
  );
}

export async function afficher(racine, parametres = {}) {
  filtres.q = parametres.q ?? filtres.q;

  const rafraichir = () => afficher(racine, {});
  vider(racine);

  const entete = element("div", {}, [
    element("h1", { texte: "Bibliotheque" }),
    element("p", { class: "sous-titre", id: "resume-collection", texte: "Chargement..." }),
  ]);
  racine.append(entete);

  try {
    const [donnees, stats] = await Promise.all([api.items(filtres), api.stats()]);

    racine.append(barreFiltres(rafraichir, stats.emplacements ?? []));

    const resume = filtres.q
      ? `${donnees.total} resultat${donnees.total > 1 ? "s" : ""} pour "${filtres.q}"`
      : `${stats.total} objet${stats.total > 1 ? "s" : ""} dans la bibliotheque, ` +
        `${stats.vus} deja vu${stats.vus > 1 ? "s" : ""}`;
    entete.querySelector("#resume-collection").textContent = resume;

    if (donnees.items.length === 0) {
      racine.append(
        messageVide(
          filtres.q ? "Aucun resultat" : "La bibliotheque est vide",
          filtres.q
            ? "Essayez un autre terme, ou retirez les filtres."
            : "Scannez un code-barres ou ajoutez un item a la main pour commencer.",
        ),
      );
      return;
    }

    racine.append(
      grouper
        ? grilleGroupee(donnees.items, rafraichir)
        : element(
            "div",
            { class: "grille" },
            donnees.items.map((item) => vignette(item, rafraichir)),
          ),
    );

    if (donnees.total > donnees.items.length) {
      racine.append(
        element("p", {
          class: "compteur",
          style: "text-align:center;margin-top:1.5rem",
          texte: `${donnees.items.length} objets affiches sur ${donnees.total}. Affinez la recherche pour voir les autres.`,
        }),
      );
    }
  } catch (erreur) {
    notifier(erreur.message, "erreur");
    racine.append(messageVide("Impossible de charger la collection", erreur.message));
  }
}

export function definirRecherche(texte) {
  filtres.q = texte;
}
