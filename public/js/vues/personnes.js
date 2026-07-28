// Personnes creditees : realisateurs, acteurs, auteurs, dessinateurs.
//
// C'est ce que la table dediee permet : cliquer sur un nom et voir tout ce que
// l'on possede de cette personne, tous types confondus.

import { api } from "../api.js";
import {
  adresseJaquette,
  element,
  icone,
  initiales,
  libelleRole,
  libelleType,
  messageVide,
  notifier,
  vider,
  vignetteItem,
} from "../ui.js";
import { ouvrirFiche } from "./fiche.js";
import { filtrerSur } from "./bibliotheque.js";

// Personnes cochees en vue d'une fusion. Deux au maximum : au-dela, on ne
// saurait plus laquelle est conservee.
let selection = [];

/** Apercu empile des trois dernieres jaquettes creditees a une personne. */
function apercus(personne) {
  if (personne.apercus.length === 0) return null;
  return element(
    "div",
    { class: "mini-jaquettes" },
    personne.apercus.map((item) =>
      element("img", { src: adresseJaquette(item), alt: "", loading: "lazy" }),
    ),
  );
}

function carte(personne, rafraichir) {
  const coche = selection.some((choisie) => choisie.id === personne.id);

  return element("div", { class: "personne-carte", style: coche ? "outline:2px solid var(--app-accent)" : null }, [
    element("input", {
      type: "checkbox",
      checked: coche,
      title: "Selectionner pour fusionner",
      "aria-label": `Selectionner ${personne.nom}`,
      onchange: (evenement) => {
        // `slice(-2)` garde les deux dernieres : cocher une troisieme personne
        // remplace la plus ancienne plutot que d'etre ignoree sans explication.
        selection = evenement.target.checked
          ? [...selection, personne].slice(-2)
          : selection.filter((choisie) => choisie.id !== personne.id);
        rafraichir();
      },
    }),

    element("span", { class: "avatar grand", texte: initiales(personne.nom) }),

    element(
      "button",
      {
        type: "button",
        // `display:block` explicite : la regle de compatibilite donne un
        // inline-flex a tout bouton, ce qui poserait les roles a cote du nom.
        style: "display:block;border:none;background:none;padding:0;text-align:left;min-width:0;flex:1 1 auto",
        title: `Voir tout ce qui est credite a ${personne.nom}`,
        onclick: () => filtrerSur("personne_id", personne.id, personne.nom),
      },
      [
        element("div", { style: "font-size:13.5px;font-weight:500", texte: personne.nom }),
        element("div", {
          class: "compteur",
          texte: personne.roles.map(libelleRole).join(", "),
        }),
      ],
    ),

    apercus(personne),

    element("span", {
      class: "past",
      style: "flex:none",
      texte: String(personne.nb_items),
    }),
  ]);
}

function barreFusion(rafraichir) {
  if (selection.length === 0) return null;

  if (selection.length === 1) {
    return element("div", { class: "carte", style: "margin-bottom:16px" }, [
      element("p", { class: "compteur" }, [
        `« ${selection[0].nom} » selectionne. Cochez une seconde personne pour fusionner.`,
      ]),
    ]);
  }

  const fusionner = async (garder, supprimer) => {
    await api.fusionnerPersonnes(garder.id, supprimer.id);
    notifier(`« ${supprimer.nom} » a ete fondu dans « ${garder.nom} ».`, "succes");
    selection = [];
    rafraichir();
  };

  // La fusion repare le cas ou la meme personne existe sous deux orthographes,
  // ce qui arrive malgre la normalisation des noms a l'import.
  return element("div", { class: "carte", style: "margin-bottom:16px" }, [
    element("div", { class: "surtitre", texte: "Fusionner deux personnes" }),
    element("p", {
      style: "margin:6px 0 12px;font-size:13px",
      texte: "Tout ce qui est attribue a l'une sera transfere vers l'autre, puis le doublon sera supprime. Choisissez le nom a conserver.",
    }),
    element("div", { class: "rangee" }, [
      element(
        "button",
        {
          class: "bouton principal",
          type: "button",
          onclick: () => fusionner(selection[0], selection[1]),
        },
        [icone("check"), `Garder « ${selection[0].nom} »`],
      ),
      element(
        "button",
        {
          class: "bouton principal",
          type: "button",
          onclick: () => fusionner(selection[1], selection[0]),
        },
        [icone("check"), `Garder « ${selection[1].nom} »`],
      ),
      element(
        "button",
        {
          class: "bouton pousse",
          type: "button",
          onclick: () => {
            selection = [];
            rafraichir();
          },
        },
        ["Annuler"],
      ),
    ]),
  ]);
}

export async function afficherListe(racine, parametres = {}) {
  const rafraichir = () => afficherListe(racine, parametres);
  vider(racine);

  racine.append(
    element("div", { class: "tete" }, [
      element("div", {}, [
        element("h1", { texte: "Personnes" }),
        element("p", {
          class: "sous-titre",
          texte: "Toutes les personnes creditees sur au moins un objet. Cliquez un nom pour voir ce qu'elle a signe.",
        }),
      ]),
    ]),
  );

  const { personnes } = await api.personnes({ q: parametres.q ?? "" });

  if (personnes.length === 0) {
    racine.append(
      messageVide(
        "Aucune personne enregistree",
        "Les intervenants arrivent avec les metadonnees, au moment d'ajouter un objet.",
      ),
    );
    return;
  }

  const barre = barreFusion(rafraichir);
  if (barre) racine.append(barre);

  racine.append(
    element(
      "div",
      { class: "cartes-personnes" },
      personnes.map((personne) => carte(personne, rafraichir)),
    ),
  );
}

export async function afficherDetail(racine, id) {
  vider(racine).append(element("p", { class: "attente", texte: "Chargement..." }));

  try {
    const personne = await api.personne(id);
    const rafraichir = () => afficherDetail(racine, id);
    vider(racine);

    // Roles cumules, dedupliques : une personne creditee scenariste sur six
    // albums ne doit pas afficher six fois "Scenario".
    const roles = [...new Set(personne.items.map((item) => item.role))];

    racine.append(
      element("div", { class: "tete" }, [
        element("div", { class: "rangee", style: "flex-wrap:nowrap" }, [
          element("span", { class: "avatar grand", texte: initiales(personne.nom) }),
          element("div", {}, [
            element("h1", { texte: personne.nom }),
            element("p", {
              class: "sous-titre",
              texte:
                `${personne.items.length} objet${personne.items.length > 1 ? "s" : ""} - ` +
                roles.map(libelleRole).join(", "),
            }),
          ]),
        ]),
        element("div", { class: "rangee pousse" }, [
          element(
            "button",
            {
              class: "bouton",
              type: "button",
              onclick: () => filtrerSur("personne_id", personne.id, personne.nom),
            },
            [icone("books"), "Filtrer la bibliotheque"],
          ),
        ]),
      ]),
    );

    racine.append(
      element(
        "div",
        { class: "grille" },
        personne.items.map((item) => {
          const vignette = vignetteItem(item, {
            surClic: () => ouvrirFiche(item.id, { surEnregistrement: rafraichir }),
            reflet: false,
          });
          // La meta par defaut parle des supports ; ici, ce qui compte est le
          // role tenu sur cet objet precis.
          vignette.querySelector(".vignette-meta").textContent = [
            libelleRole(item.role),
            item.personnage,
            item.annee_oeuvre,
            libelleType(item.type),
          ]
            .filter(Boolean)
            .join(" - ");
          return vignette;
        }),
      ),
    );
  } catch (erreur) {
    notifier(erreur.message, "erreur");
    vider(racine).append(messageVide("Personne introuvable", erreur.message));
  }
}
