// Vue principale : la collection, avec recherche et filtres.

import { api } from "../api.js";
import {
  SUPPORTS,
  TYPES,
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
          item.tome ? `T. ${item.tome}` : null,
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
      class: "principal pousse",
      texte: "+ Ajouter",
      onclick: () => ouvrirNouveau({}, { surEnregistrement: rafraichir }),
    }),
  ]);
}

export async function afficher(racine, parametres = {}) {
  filtres.q = parametres.q ?? filtres.q;

  const rafraichir = () => afficher(racine, {});
  vider(racine);

  const entete = element("div", {}, [
    element("h1", { texte: "Collection" }),
    element("p", { class: "sous-titre", id: "resume-collection", texte: "Chargement..." }),
  ]);
  racine.append(entete);

  try {
    const [donnees, stats] = await Promise.all([api.items(filtres), api.stats()]);

    racine.append(barreFiltres(rafraichir, stats.emplacements ?? []));

    const resume = filtres.q
      ? `${donnees.total} resultat${donnees.total > 1 ? "s" : ""} pour "${filtres.q}"`
      : `${stats.total} objet${stats.total > 1 ? "s" : ""} dans la collection, ` +
        `${stats.vus} deja vu${stats.vus > 1 ? "s" : ""}`;
    entete.querySelector("#resume-collection").textContent = resume;

    if (donnees.items.length === 0) {
      racine.append(
        messageVide(
          filtres.q ? "Aucun resultat" : "La collection est vide",
          filtres.q
            ? "Essayez un autre terme, ou retirez les filtres."
            : "Scannez un code-barres ou ajoutez un item a la main pour commencer.",
        ),
      );
      return;
    }

    racine.append(
      element(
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
