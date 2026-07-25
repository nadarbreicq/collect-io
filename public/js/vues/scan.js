// Ecran de saisie par lecteur de codes-barres.
//
// Le lecteur USB se comporte comme un clavier : il "tape" le code puis valide
// par un Entree. Aucune API navigateur n'est mobilisee, aucune permission
// camera n'est demandee, et cela fonctionne aussi bien sous Firefox que sous
// Opera. C'est aussi nettement plus rapide qu'une webcam pour enchainer des
// dizaines de boitiers.
//
// Le champ garde le focus en permanence : bip, le code s'inscrit, Entree, la
// ligne rejoint la file, le champ se vide, on bipe le suivant.
//
// Les codes s'accumulent sans declencher le moindre appel reseau. Le
// traitement par lot vient ensuite, une seule fois, pour tout le monde.

import { api } from "../api.js";
import {
  SUPPORTS,
  TYPES,
  element,
  libelleType,
  messageVide,
  notifier,
  vider,
} from "../ui.js";
import { ouvrirNouveau } from "./fiche.js";

const file = [];
let resultats = [];
let traitementEnCours = false;

function zoneSaisie(rendre) {
  const champ = element("input", {
    type: "text",
    id: "champ-scan",
    placeholder: "Bipez un code-barres",
    autocomplete: "off",
    autofocus: true,
  });

  const zone = element("div", { class: "scan-zone actif" }, [
    element("p", { class: "scan-aide", texte: "Le champ ci-dessous garde le focus : bipez les boitiers les uns apres les autres." }),
    champ,
  ]);

  const ajouter = (code) => {
    const propre = String(code).trim();
    if (!propre) return;

    if (file.includes(propre)) {
      notifier(`Code deja dans la file : ${propre}`, "");
      return;
    }
    file.push(propre);
    rendre();
  };

  champ.addEventListener("keydown", (evenement) => {
    if (evenement.key !== "Enter") return;
    evenement.preventDefault();
    ajouter(champ.value);
    champ.value = "";
  });

  // Le lecteur ne "clique" jamais : si le focus se perd (clic ailleurs dans la
  // page), les codes suivants seraient tapes dans le vide. On le reprend des
  // que possible, sauf si l'utilisateur ecrit dans un autre champ.
  const reprendreFocus = () => {
    const actif = document.activeElement;
    const saisieAilleurs =
      actif && actif !== champ && ["INPUT", "TEXTAREA", "SELECT"].includes(actif.tagName);
    if (!saisieAilleurs && document.querySelector("#fenetre[hidden]")) champ.focus();
  };
  setTimeout(reprendreFocus, 50);
  zone.addEventListener("click", reprendreFocus);

  return { zone, reprendreFocus };
}

function listeFile(rendre) {
  if (file.length === 0) {
    return element("p", {
      class: "compteur",
      texte: "La file est vide. Les codes bipes s'accumulent ici sans interroger les serveurs.",
    });
  }

  return element("div", {}, [
    element("div", { class: "rangee", style: "margin-bottom:.6rem" }, [
      element("strong", { texte: `${file.length} code${file.length > 1 ? "s" : ""} en attente` }),
      element("button", {
        class: "principal pousse",
        texte: traitementEnCours ? "Traitement en cours..." : "Traiter le lot",
        disabled: traitementEnCours,
        onclick: async () => {
          traitementEnCours = true;
          rendre();
          try {
            const reponse = await api.scannerLot(file);
            resultats = reponse.resultats;
            file.length = 0;
            const trouves = resultats.filter((r) => r.trouve).length;
            notifier(
              `${trouves} fiche${trouves > 1 ? "s" : ""} trouvee${trouves > 1 ? "s" : ""} sur ${resultats.length}.`,
              "succes",
            );
          } catch (erreur) {
            notifier(erreur.message, "erreur");
          } finally {
            traitementEnCours = false;
            rendre();
          }
        },
      }),
      element("button", {
        texte: "Vider",
        disabled: traitementEnCours,
        onclick: () => {
          file.length = 0;
          rendre();
        },
      }),
    ]),
    element(
      "div",
      { class: "liste" },
      file.map((code, index) =>
        element("div", { class: "ligne" }, [
          element("span", { class: "file-code", texte: code }),
          element("button", {
            class: "discret pousse",
            texte: "Retirer",
            onclick: () => {
              file.splice(index, 1);
              rendre();
            },
          }),
        ]),
      ),
    ),
  ]);
}

/** Un resultat du traitement par lot, pret a etre valide ou corrige. */
function carteCandidat(resultat, rendre) {
  const retirer = () => {
    resultats = resultats.filter((autre) => autre !== resultat);
    rendre();
  };

  if (!resultat.trouve) {
    return element("div", { class: "candidat" }, [
      element("div", { class: "candidat-image" }),
      element("div", {}, [
        element("strong", { class: "file-code", texte: resultat.code }),
        element("p", {
          class: "ligne-meta",
          style: "margin:.25rem 0",
          texte: resultat.erreurs?.join(" - ") || "Aucune source ne connait ce code.",
        }),
        element("div", { class: "rangee" }, [
          element("button", {
            class: "discret",
            texte: "Chercher par titre",
            onclick: () => rechercheParTitre(resultat, rendre),
          }),
          element("button", {
            class: "discret",
            texte: "Saisir a la main",
            onclick: () =>
              ouvrirNouveau(
                { ean: resultat.code, supports: [{ support: "bluray", quantite: 1 }] },
                { surEnregistrement: retirer },
              ),
          }),
        ]),
      ]),
      element("button", { class: "discret", texte: "Ignorer", onclick: retirer }),
    ]);
  }

  const fiche = resultat.fiche;

  const selecteurType = element(
    "select",
    { style: "width:auto" },
    Object.entries(TYPES).map(([cle, texte]) =>
      element("option", { value: cle, texte, selected: fiche.type === cle }),
    ),
  );

  const selecteurSupport = element(
    "select",
    { style: "width:auto" },
    Object.entries(SUPPORTS).map(([cle, texte]) =>
      element("option", {
        value: cle,
        texte,
        selected: fiche.supports?.[0]?.support === cle,
      }),
    ),
  );

  const deja = resultat.deja_possede ?? [];

  return element("div", { class: "candidat" }, [
    element("div", { class: "candidat-image" }, [
      resultat.jaquette_url
        ? element("img", { src: resultat.jaquette_url, alt: "", loading: "lazy" })
        : null,
    ]),

    element("div", {}, [
      element("strong", { texte: fiche.titre ?? resultat.code }),
      element("p", {
        class: "ligne-meta",
        style: "margin:.15rem 0 .4rem",
        texte: [
          fiche.annee_oeuvre,
          fiche.editeur,
          fiche.tome ? `tome ${fiche.tome}` : null,
          `sources : ${resultat.sources.join(", ") || "aucune"}`,
        ]
          .filter(Boolean)
          .join(" - "),
      }),

      deja.length > 0
        ? element("p", { class: "etiquette alerte", style: "margin:0 0 .4rem" }, [
            `Deja en collection (${deja.length}). Confirmez s'il s'agit d'un vrai second exemplaire.`,
          ])
        : null,

      element("div", { class: "rangee" }, [selecteurType, selecteurSupport]),
    ]),

    element("div", { class: "rangee", style: "flex-direction:column;gap:.35rem" }, [
      element("button", {
        class: "principal",
        texte: "Ajouter",
        onclick: async (evenement) => {
          evenement.target.disabled = true;
          try {
            await api.creerItem({
              ...fiche,
              type: selecteurType.value,
              supports: [{ support: selecteurSupport.value, quantite: 1 }],
              intervenants: resultat.intervenants,
              jaquette_url: resultat.jaquette_url,
              doublon: deja.length > 0 ? "confirme" : null,
            });
            notifier(`"${fiche.titre}" ajoute a la collection.`, "succes");
            retirer();
          } catch (erreur) {
            notifier(erreur.message, "erreur");
            evenement.target.disabled = false;
          }
        },
      }),
      element("button", {
        class: "discret",
        texte: "Corriger",
        onclick: () =>
          ouvrirNouveau(
            {
              ...fiche,
              type: selecteurType.value,
              supports: [{ support: selecteurSupport.value, quantite: 1 }],
              intervenants: resultat.intervenants,
              jaquette_url: resultat.jaquette_url,
            },
            { surEnregistrement: retirer },
          ),
      }),
      element("button", { class: "discret", texte: "Ignorer", onclick: retirer }),
    ]),
  ]);
}

/** Repli quand le code-barres ne donne rien : recherche par titre. */
async function rechercheParTitre(resultat, rendre) {
  const titre = prompt("Titre a rechercher :", "");
  if (!titre) return;

  try {
    const { resultats: propositions } = await api.chercherTitre(titre, "film");
    if (propositions.length === 0) {
      notifier("Aucune proposition pour ce titre.", "");
      return;
    }
    resultat.trouve = true;
    resultat.sources = [propositions[0].source ?? "recherche"];
    resultat.jaquette_url = propositions[0].jaquette_url ?? null;
    resultat.fiche = {
      type: "film",
      titre: propositions[0].titre,
      annee_oeuvre: propositions[0].annee ?? null,
      editeur: propositions[0].editeur ?? null,
      resume: propositions[0].resume ?? null,
      tmdb_id: propositions[0].tmdb_id ?? null,
      ean: resultat.code,
      supports: [{ support: "bluray", quantite: 1 }],
    };
    resultat.intervenants = [];
    rendre();
  } catch (erreur) {
    notifier(erreur.message, "erreur");
  }
}

export async function afficher(racine) {
  const rendre = () => {
    vider(racine);

    racine.append(
      element("h1", { texte: "Scanner" }),
      element("p", {
        class: "sous-titre",
        texte: "Bipez les codes-barres a la chaine, puis lancez le traitement en une seule fois.",
      }),
    );

    const { zone } = zoneSaisie(rendre);
    racine.append(zone, listeFile(rendre));

    if (resultats.length > 0) {
      racine.append(
        element("h2", { texte: `A valider (${resultats.length})` }),
        element("p", {
          class: "compteur",
          style: "margin-top:-.5rem",
          texte: "Aucune source ne resout la totalite des codes-barres : cette etape de validation fait partie du fonctionnement normal.",
        }),
        element(
          "div",
          { class: "liste" },
          resultats.map((resultat) => carteCandidat(resultat, rendre)),
        ),
      );
    } else if (file.length === 0) {
      racine.append(
        messageVide(
          "Rien a valider pour l'instant",
          "Les fiches trouvees apparaitront ici apres le traitement du lot.",
        ),
      );
    }
  };

  rendre();
}
