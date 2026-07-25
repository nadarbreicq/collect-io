// Vue des series : regroupement des tomes et suivi des manques.

import { api } from "../api.js";
import {
  element,
  jaquetteDe,
  libelleTome,
  messageVide,
  notifier,
  ouvrirFenetre,
  fermerFenetre,
  vider,
} from "../ui.js";
import { ouvrirFiche } from "./fiche.js";

/** Resume les manques en intervalles : [4,25,26,27,28] devient "4, 25 a 28". */
function resumerManques(manquants) {
  if (manquants.length === 0) return "";

  const morceaux = [];
  let debut = manquants[0];
  let precedent = manquants[0];

  for (const tome of manquants.slice(1)) {
    if (tome === precedent + 1) {
      precedent = tome;
      continue;
    }
    morceaux.push(debut === precedent ? String(debut) : `${debut} a ${precedent}`);
    debut = tome;
    precedent = tome;
  }
  morceaux.push(debut === precedent ? String(debut) : `${debut} a ${precedent}`);

  return morceaux.join(", ");
}

function formulaireSerie(serie, rafraichir) {
  const nom = element("input", { type: "text", value: serie.nom });
  const total = element("input", {
    type: "number",
    min: "1",
    value: serie.nb_tomes_total ?? "",
    placeholder: "inconnu",
  });
  const terminee = element("input", { type: "checkbox", checked: Boolean(serie.terminee), style: "width:auto" });

  return element("div", {}, [
    element("h2", { style: "margin-top:0", texte: "Modifier la serie" }),
    element("div", { class: "champs" }, [
      element("div", { class: "champ-large" }, [element("label", { texte: "Nom" }), nom]),
      element("div", {}, [
        element("label", { texte: "Nombre total de tomes" }),
        total,
        element("p", {
          class: "compteur",
          style: "margin:.3rem 0 0",
          texte: "Renseigne, il permet de detecter les tomes manquants apres le dernier possede.",
        }),
      ]),
      element("div", {}, [
        element("label", { texte: "Etat" }),
        element("label", { style: "display:flex;gap:.5rem;align-items:center;font-size:.95rem" }, [
          terminee,
          "Serie terminee",
        ]),
      ]),
    ]),
    element("div", { class: "rangee", style: "margin-top:1.25rem" }, [
      element("button", {
        class: "principal",
        texte: "Enregistrer",
        onclick: async () => {
          await api.modifierSerie(serie.id, {
            nom: nom.value.trim(),
            nb_tomes_total: total.value === "" ? null : Number(total.value),
            terminee: terminee.checked,
          });
          notifier("Serie mise a jour.", "succes");
          fermerFenetre();
          rafraichir();
        },
      }),
      element("button", { texte: "Annuler", onclick: fermerFenetre }),
      element("button", {
        class: "danger pousse",
        texte: "Supprimer la serie",
        onclick: async () => {
          if (!confirm(`Supprimer la serie "${serie.nom}" ? Les items seront conserves.`)) return;
          await api.supprimerSerie(serie.id);
          notifier("Serie supprimee. Les items ont ete conserves.", "succes");
          fermerFenetre();
          rafraichir();
        },
      }),
    ]),
  ]);
}

export async function afficherListe(racine) {
  vider(racine).append(
    element("h1", { texte: "Series" }),
    element("p", {
      class: "sous-titre",
      texte: "Regroupement des tomes et suivi des manques.",
    }),
  );

  try {
    const { series } = await api.series();

    if (series.length === 0) {
      racine.append(
        messageVide(
          "Aucune serie",
          "Renseignez le champ Serie sur un item pour creer un regroupement.",
        ),
      );
      return;
    }

    racine.append(
      element(
        "div",
        { class: "liste" },
        series.map((serie) =>
          element("div", { class: "ligne" }, [
            element("div", { style: "flex:1" }, [
              element("a", {
                class: "ligne-titre",
                href: `#/serie/${serie.id}`,
                texte: serie.nom,
              }),
              element("div", { class: "ligne-meta" }, [
                `${serie.nb_items} tome${serie.nb_items > 1 ? "s" : ""}`,
                serie.nb_tomes_total ? ` sur ${serie.nb_tomes_total}` : "",
              ]),
            ]),
            serie.complete
              ? element("span", { class: "etiquette succes", texte: "Complete" })
              : serie.manquants.length > 0
                ? element("span", {
                    class: "etiquette alerte",
                    texte: `Manque : ${resumerManques(serie.manquants)}`,
                  })
                : element("span", { class: "etiquette", texte: "Total inconnu" }),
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
    const detail = await api.serie(id);
    const rafraichir = () => afficherDetail(racine, id);
    vider(racine);

    racine.append(
      element("div", { class: "rangee" }, [
        element("div", {}, [
          element("h1", { style: "margin:0", texte: detail.serie.nom }),
          element("p", {
            class: "sous-titre",
            style: "margin:.2rem 0 0",
            texte: `${detail.possedes.length} tome${detail.possedes.length > 1 ? "s" : ""} possede${detail.possedes.length > 1 ? "s" : ""}${
              detail.serie.nb_tomes_total ? ` sur ${detail.serie.nb_tomes_total}` : ", total inconnu"
            }`,
          }),
        ]),
        element("button", {
          class: "pousse",
          texte: "Modifier la serie",
          onclick: () => ouvrirFenetre(formulaireSerie(detail.serie, rafraichir)),
        }),
      ]),
    );

    if (detail.manquants.length > 0) {
      racine.append(
        element("div", { class: "carte", style: "margin:1.25rem 0" }, [
          element("strong", { texte: `${libelleTome(detail.serie.type)}s manquant(e)s` }),
          element("p", { style: "margin:.3rem 0 0", texte: resumerManques(detail.manquants) }),
          !detail.serie.nb_tomes_total
            ? element("p", {
                class: "compteur",
                style: "margin:.5rem 0 0",
                texte: "Seuls les trous entre les tomes possedes sont detectes. Renseignez le nombre total de tomes pour reperer aussi ceux qui manquent apres le dernier.",
              })
            : null,
        ]),
      );
    } else if (detail.complete) {
      racine.append(
        element("p", { class: "etiquette succes", style: "margin:1.25rem 0", texte: "Serie complete" }),
      );
    }

    racine.append(
      element(
        "div",
        { class: "grille" },
        detail.items.map((item) =>
          element(
            "button",
            { class: "vignette", onclick: () => ouvrirFiche(item.id, { surEnregistrement: rafraichir }) },
            [
              jaquetteDe(item),
              element("span", {
                class: "vignette-titre",
                texte: item.tome ? `${libelleTome(item.type)} ${item.tome}` : item.titre,
              }),
              element("span", { class: "vignette-meta", texte: item.annee_oeuvre ?? "" }),
            ],
          ),
        ),
      ),
    );
  } catch (erreur) {
    notifier(erreur.message, "erreur");
    vider(racine).append(messageVide("Serie introuvable", erreur.message));
  }
}
