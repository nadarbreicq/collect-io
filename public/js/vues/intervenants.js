// Editeur des intervenants d'un item.
//
// Les metadonnees en apportent souvent, mais pas toujours : un code inconnu, un
// artbook, un coffret local n'en ont aucun. Et meme quand elles en apportent,
// il manque parfois le nom qui compte, ou il faut en retirer un.
//
// Le champ de saisie propose les personnes deja enregistrees. Ce n'est pas un
// confort : c'est ce qui evite de creer "Roger Leloup" une seconde fois a cote
// du premier, avec pour consequence un clic sur son nom qui ne ramenerait que
// la moitie de ses albums.

import { api } from "../api.js";
import { ROLES, element, familleDe, libelleRole, notifier } from "../ui.js";

/** Roles proposes en premier selon le type, les autres restent accessibles. */
const ROLES_PAR_TYPE = {
  film: ["realisateur", "acteur", "scenariste", "compositeur"],
  serie: ["realisateur", "acteur", "scenariste", "compositeur"],
  documentaire: ["realisateur", "acteur", "compositeur"],
  spectacle: ["interprete", "auteur", "realisateur"],
  concert: ["interprete", "compositeur", "realisateur"],
  bd: ["scenariste", "dessinateur", "auteur"],
  manga: ["auteur", "scenariste", "dessinateur"],
  artbook: ["auteur", "dessinateur"],
  // Un jeu n'a ni acteurs ni dessinateurs au sens du catalogue : le studio se
  // note en auteur, le reste suit la fiche technique.
  jeu: ["auteur", "realisateur", "compositeur", "scenariste"],
};

export function editeurIntervenants(initiaux = [], { typeCourant = () => "film" } = {}) {
  let liste = [...initiaux];

  const zoneListe = element("div", { class: "liste", style: "gap:.35rem" });

  const champNom = element("input", {
    type: "text",
    placeholder: "Nom de la personne",
    list: "personnes-existantes",
    autocomplete: "off",
  });

  const champRole = element("select", { style: "width:auto" });
  const champPersonnage = element("input", {
    type: "text",
    placeholder: "Personnage (facultatif)",
  });

  /** Reordonne les roles selon le type, sans en retirer aucun. */
  const remplirRoles = () => {
    const prioritaires =
      ROLES_PAR_TYPE[typeCourant()] ??
      (familleDe(typeCourant()) === "papier"
        ? ["scenariste", "dessinateur", "auteur"]
        : ["realisateur", "acteur", "scenariste", "compositeur"]);
    const ordonnes = [
      ...prioritaires,
      ...Object.keys(ROLES).filter((role) => !prioritaires.includes(role)),
    ];
    const choisi = champRole.value;
    champRole.replaceChildren(
      ...ordonnes.map((role) =>
        element("option", { value: role, texte: libelleRole(role), selected: role === choisi }),
      ),
    );
    if (!choisi) champRole.value = ordonnes[0];
  };

  const rendreListe = () => {
    if (liste.length === 0) {
      zoneListe.replaceChildren(
        element("p", { class: "compteur", style: "margin:0", texte: "Aucun intervenant." }),
      );
      return;
    }

    zoneListe.replaceChildren(
      ...liste.map((personne, index) =>
        element("div", { class: "ligne", style: "padding:.4rem .7rem" }, [
          element("span", { class: "ligne-titre", texte: personne.nom }),
          element("span", { class: "etiquette", texte: libelleRole(personne.role) }),
          personne.personnage
            ? element("span", { class: "ligne-meta", texte: personne.personnage })
            : null,
          element("button", {
            type: "button",
            class: "discret pousse",
            texte: "Retirer",
            onclick: () => {
              liste.splice(index, 1);
              rendreListe();
            },
          }),
        ]),
      ),
    );
  };

  const ajouter = () => {
    const nom = champNom.value.trim();
    if (!nom) {
      notifier("Renseignez un nom.", "erreur");
      return;
    }

    const role = champRole.value;
    // Le couple nom + role est la cle en base : le meme nom peut figurer deux
    // fois avec deux roles, jamais deux fois avec le meme.
    if (liste.some((p) => p.nom.toLowerCase() === nom.toLowerCase() && p.role === role)) {
      notifier(`${nom} est deja credite comme ${libelleRole(role).toLowerCase()}.`, "");
      return;
    }

    liste.push({ nom, role, personnage: champPersonnage.value.trim() || null, ordre: null });
    champNom.value = "";
    champPersonnage.value = "";
    champNom.focus();
    rendreListe();
  };

  champNom.addEventListener("keydown", (evenement) => {
    if (evenement.key !== "Enter") return;
    evenement.preventDefault();
    ajouter();
  });

  remplirRoles();
  rendreListe();

  // Personnes deja en base, pour l'autocompletion. Chargees une fois, en
  // arriere-plan : leur absence ne doit pas retarder l'ouverture de la fiche.
  const listeNoms = element("datalist", { id: "personnes-existantes" });
  api
    .personnes({ limite: 500 })
    .then(({ personnes }) => {
      listeNoms.append(
        ...personnes.map((personne) =>
          element("option", {
            value: personne.nom,
            label: `${personne.nb_items} item${personne.nb_items > 1 ? "s" : ""}`,
          }),
        ),
      );
    })
    .catch(() => {});

  const noeud = element("div", { class: "champ-large" }, [
    element("label", { texte: "Intervenants" }),
    zoneListe,
    listeNoms,
    element("div", { class: "rangee", style: "gap:.4rem;margin-top:.5rem" }, [
      element("div", { style: "flex:2;min-width:9rem" }, [champNom]),
      champRole,
      element("div", { style: "flex:1;min-width:8rem" }, [champPersonnage]),
      element("button", { type: "button", texte: "Ajouter", onclick: ajouter }),
    ]),
  ]);

  return {
    noeud,
    valeurs: () => liste,
    definir: (nouveaux) => {
      liste = [...(nouveaux ?? [])];
      rendreListe();
    },
    surChangementType: remplirRoles,
  };
}
