// Vue des personnes : realisateurs, acteurs, auteurs, dessinateurs.
//
// C'est ce que la table dediee permet : cliquer sur un nom et voir tout ce que
// l'on possede de cette personne, tous types confondus.

import { api } from "../api.js";
import {
  element,
  jaquetteDe,
  libelleRole,
  libelleType,
  messageVide,
  notifier,
  vider,
} from "../ui.js";
import { ouvrirFiche } from "./fiche.js";

let selection = [];

export async function afficherListe(racine, parametres = {}) {
  vider(racine).append(
    element("h1", { texte: "Personnes" }),
    element("p", {
      class: "sous-titre",
      texte: "Toutes les personnes creditees sur au moins un item.",
    }),
  );

  const rafraichir = () => afficherListe(racine, parametres);

  try {
    const { personnes } = await api.personnes({ q: parametres.q ?? "" });

    if (personnes.length === 0) {
      racine.append(
        messageVide(
          "Aucune personne enregistree",
          "Les intervenants arrivent avec les metadonnees, au moment d'ajouter un item.",
        ),
      );
      return;
    }

    // La fusion repare le cas ou la meme personne existe sous deux orthographes,
    // ce qui arrive malgre la normalisation des noms a l'import.
    const barreFusion =
      selection.length === 2
        ? element("div", { class: "carte", style: "margin-bottom:1rem" }, [
            element("strong", { texte: "Fusionner deux personnes" }),
            element("p", {
              style: "margin:.3rem 0 .6rem",
              texte: `Tout ce qui est attribue a "${selection[1].nom}" sera transfere vers "${selection[0].nom}", puis le doublon sera supprime.`,
            }),
            element("div", { class: "rangee" }, [
              element("button", {
                class: "principal",
                texte: `Garder "${selection[0].nom}"`,
                onclick: async () => {
                  await api.fusionnerPersonnes(selection[0].id, selection[1].id);
                  notifier("Personnes fusionnees.", "succes");
                  selection = [];
                  rafraichir();
                },
              }),
              element("button", {
                texte: `Garder "${selection[1].nom}"`,
                onclick: async () => {
                  await api.fusionnerPersonnes(selection[1].id, selection[0].id);
                  notifier("Personnes fusionnees.", "succes");
                  selection = [];
                  rafraichir();
                },
              }),
              element("button", {
                class: "discret",
                texte: "Annuler",
                onclick: () => {
                  selection = [];
                  rafraichir();
                },
              }),
            ]),
          ])
        : selection.length === 1
          ? element("p", {
              class: "compteur",
              texte: `"${selection[0].nom}" selectionne. Cochez une seconde personne pour fusionner.`,
            })
          : null;

    if (barreFusion) racine.append(barreFusion);

    racine.append(
      element(
        "div",
        { class: "liste" },
        personnes.map((personne) =>
          element("div", { class: "ligne" }, [
            element("input", {
              type: "checkbox",
              style: "width:auto",
              checked: selection.some((choisie) => choisie.id === personne.id),
              onchange: (evenement) => {
                selection = evenement.target.checked
                  ? [...selection, personne].slice(-2)
                  : selection.filter((choisie) => choisie.id !== personne.id);
                rafraichir();
              },
            }),
            element("a", {
              class: "ligne-titre",
              href: `#/personne/${personne.id}`,
              texte: personne.nom,
            }),
            element("span", {
              class: "etiquette pousse",
              texte: `${personne.nb_items} item${personne.nb_items > 1 ? "s" : ""}`,
            }),
          ]),
        ),
      ),
    );
  } catch (erreur) {
    notifier(erreur.message, "erreur");
  }
}

export async function afficherDetail(racine, id) {
  vider(racine).append(element("p", { class: "attente", texte: "Chargement..." }));

  try {
    const personne = await api.personne(id);
    const rafraichir = () => afficherDetail(racine, id);
    vider(racine);

    racine.append(
      element("h1", { texte: personne.nom }),
      element("p", {
        class: "sous-titre",
        texte: `${personne.items.length} objet${personne.items.length > 1 ? "s" : ""} dans la collection`,
      }),
      element(
        "div",
        { class: "grille" },
        personne.items.map((item) =>
          element(
            "button",
            { class: "vignette", onclick: () => ouvrirFiche(item.id, { surEnregistrement: rafraichir }) },
            [
              jaquetteDe(item),
              element("span", { class: "vignette-titre", texte: item.titre }),
              element("span", {
                class: "vignette-meta",
                texte: [
                  libelleRole(item.role),
                  item.personnage,
                  item.annee_oeuvre,
                  libelleType(item.type),
                ]
                  .filter(Boolean)
                  .join(" - "),
              }),
            ],
          ),
        ),
      ),
    );
  } catch (erreur) {
    notifier(erreur.message, "erreur");
    vider(racine).append(messageVide("Personne introuvable", erreur.message));
  }
}
