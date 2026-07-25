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
import { ouvrirChoix } from "./choix.js";
import { formulaireItem, ouvrirNouveau } from "./fiche.js";

const file = [];
let resultats = [];
let traitementEnCours = false;

// Deux facons de travailler, selon ce qu'on a devant soi.
//
// "lot" : on bipe une pile entiere sans rien attendre, puis on traite tout d'un
// coup et on valide en bloc. C'est le mode du gros stock.
//
// "suite" : on bipe, la fiche arrive, on valide, on bipe le suivant. Plus lent
// par article, mais on garde la main sur chacun, ce qui convient aux nouveaux
// achats et aux cas douteux.
let mode = "fiche";

// Ce qui vient d'etre ajoute en mode suite, pour voir defiler son travail.
let derniers = [];
let rechercheEnCours = false;

function zoneSaisie({ aide, surCode, desactive = false }) {
  const champ = element("input", {
    type: "text",
    id: "champ-scan",
    placeholder: desactive ? "Recherche en cours..." : "Bipez un code-barres",
    autocomplete: "off",
    autofocus: true,
    disabled: desactive,
  });

  const zone = element("div", { class: `scan-zone${desactive ? "" : " actif"}` }, [
    element("p", { class: "scan-aide", texte: aide }),
    champ,
  ]);

  champ.addEventListener("keydown", (evenement) => {
    if (evenement.key !== "Enter") return;
    evenement.preventDefault();
    const propre = champ.value.trim();
    champ.value = "";
    if (propre) surCode(propre);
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

            // L'etat d'affichage est fixe des l'arrivee des resultats, et non
            // au moment de construire chaque carte : la barre de selection est
            // rendue avant les cartes, et comptait donc des cases encore
            // indefinies.
            resultats = reponse.resultats.map((resultat) => ({
              ...resultat,
              selectionne: Boolean(resultat.trouve) && !resultat.aChoisir,
              typeChoisi: resultat.fiche?.type ?? "film",
              supportChoisi: resultat.fiche?.supports?.[0]?.support ?? "bluray",
            }));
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

/** Fabrique la fiche a envoyer a l'API pour un resultat donne. */
function fichePourAjout(resultat) {
  return {
    ...resultat.fiche,
    type: resultat.typeChoisi ?? resultat.fiche.type,
    supports: [{ support: resultat.supportChoisi ?? resultat.fiche.supports?.[0]?.support ?? "bluray", quantite: 1 }],
    intervenants: resultat.intervenants,
    jaquette_url: resultat.jaquette_url,
    doublon: (resultat.deja_possede ?? []).length > 0 ? "confirme" : null,
  };
}

/** Un resultat du traitement par lot, pret a etre valide ou corrige. */
function carteCandidat(resultat, rendre, { apresAjout = null } = {}) {
  const retirer = () => {
    resultats = resultats.filter((autre) => autre !== resultat);
    rendre();
  };

  if (!resultat.trouve) {
    // Un code inconnu reste informatif : son prefixe dit deja s'il s'agit d'un
    // livre ou d'un videogramme. Autant pre-remplir la saisie manuelle en
    // consequence plutot que de proposer systematiquement un Blu-ray.
    const livre = Boolean(resultat.estLivre);
    const prefill = {
      type: livre ? "bd" : "film",
      [livre ? "isbn" : "ean"]: resultat.code,
      supports: [{ support: livre ? "papier" : "bluray", quantite: 1 }],
    };

    return element("div", { class: "candidat" }, [
      element("div", { class: "candidat-image" }),
      element("div", {}, [
        element("strong", { class: "file-code", texte: resultat.code }),
        element("p", {
          class: "ligne-meta",
          style: "margin:.25rem 0",
          texte: resultat.erreurs?.join(" - ") || "Aucune source ne connait ce code.",
        }),

        // Cas de loin le plus frequent, et il n'a rien d'anormal : le depot
        // legal de la BnF accuse plusieurs mois de retard, et les autres bases
        // suivent les parutions francaises recentes encore moins vite.
        livre
          ? element("p", {
              class: "compteur",
              style: "margin:0 0 .4rem",
              texte: "Parution recente ? Les catalogues mettent souvent plusieurs mois a la referencer. La saisie a la main avec une photo de la couverture est alors le plus rapide.",
            })
          : null,
        element("div", { class: "rangee" }, [
          element("button", {
            texte: "Chercher par titre",
            onclick: () =>
              ouvrirChoix({
                titreInitial: "",
                propositions: [],
                categorie: livre ? "livre" : "film",
                surChoix: (choisi) => {
                  resultat.trouve = true;
                  resultat.aChoisir = false;
                  resultat.confiance = 1;
                  resultat.sources = [choisi.fiche.source];
                  resultat.erreurs = [];
                  // `prefill` en dernier : le code-barres, le type et le support
                  // deduits du code priment sur ce que dit la fiche choisie.
                  resultat.fiche = { ...choisi.fiche, ...prefill };
                  resultat.jaquette_url = choisi.jaquette_url ?? null;
                  resultat.intervenants = choisi.intervenants ?? [];
                  resultat.typeChoisi = prefill.type;
                  resultat.supportChoisi = prefill.supports[0].support;
                  resultat.selectionne = true;
                  rendre();
                },
              }),
          }),
          element("button", {
            class: "discret",
            texte: "Saisir a la main",
            onclick: () => ouvrirNouveau({ ...prefill }, { surEnregistrement: retirer }),
          }),
        ]),
      ]),
      element("button", { class: "discret", texte: "Ignorer", onclick: retirer }),
    ]);
  }

  const fiche = resultat.fiche;
  resultat.typeChoisi ??= fiche.type;
  resultat.supportChoisi ??= fiche.supports?.[0]?.support ?? "bluray";

  const selecteurType = element(
    "select",
    {
      style: "width:auto",
      onchange: (evenement) => {
        resultat.typeChoisi = evenement.target.value;
      },
    },
    Object.entries(TYPES).map(([cle, texte]) =>
      element("option", { value: cle, texte, selected: resultat.typeChoisi === cle }),
    ),
  );

  const selecteurSupport = element(
    "select",
    {
      style: "width:auto",
      onchange: (evenement) => {
        resultat.supportChoisi = evenement.target.value;
      },
    },
    Object.entries(SUPPORTS).map(([cle, texte]) =>
      element("option", { value: cle, texte, selected: resultat.supportChoisi === cle }),
    ),
  );

  const deja = resultat.deja_possede ?? [];

  // Un doute sur l'identification se signale visuellement : la case n'est pas
  // cochee d'office, pour qu'un ajout en masse ne fasse pas entrer une fiche
  // douteuse sans qu'on l'ait regardee.
  const douteux = Boolean(resultat.aChoisir);
  resultat.selectionne ??= !douteux;

  return element("div", { class: `candidat${douteux ? " rejete" : ""}` }, [
    element("div", { style: "display:flex;flex-direction:column;gap:.5rem" }, [
      element("input", {
        type: "checkbox",
        checked: resultat.selectionne,
        style: "width:auto",
        title: "Inclure dans l'ajout groupe",
        onchange: (evenement) => {
          resultat.selectionne = evenement.target.checked;
          rendre();
        },
      }),
      element("div", { class: "candidat-image" }, [
        resultat.jaquette_url
          ? element("img", { src: resultat.jaquette_url, alt: "", loading: "lazy" })
          : element("div", { class: "vignette-absente", texte: "Sans jaquette" }),
      ]),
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

      douteux
        ? element("p", { class: "etiquette alerte", style: "margin:0 0 .4rem" }, [
            `Identification incertaine (ressemblance ${Math.round((resultat.confiance ?? 0) * 100)} %). Verifiez la fiche avant d'ajouter.`,
          ])
        : null,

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
            const cree = await api.creerItem(fichePourAjout(resultat));
            notifier(`"${cree.titre}" ajoute a la collection.`, "succes");
            apresAjout?.(cree);
            retirer();
          } catch (erreur) {
            notifier(erreur.message, "erreur");
            evenement.target.disabled = false;
          }
        },
      }),
      element("button", {
        class: douteux ? "" : "discret",
        texte: "Choisir la fiche",
        onclick: () =>
          ouvrirChoix({
            titreInitial: fiche.titre ?? "",
            propositions: resultat.propositions ?? [],
            categorie: ["bd", "manga", "artbook"].includes(resultat.typeChoisi)
              ? "livre"
              : "film",
            surChoix: (choisi) => {
              // Le titre choisi remplace celui du catalogue, mais le code-barres,
              // le tome et l'editeur de la BnF sont conserves : ils decrivent
              // l'exemplaire possede, pas l'oeuvre.
              resultat.fiche = {
                ...resultat.fiche,
                ...choisi.fiche,
                ean: resultat.fiche.ean,
                isbn: resultat.fiche.isbn,
                tome: resultat.fiche.tome,
                annee_edition: resultat.fiche.annee_edition,
                editeur: resultat.fiche.editeur ?? choisi.fiche.editeur,
              };
              resultat.jaquette_url = choisi.jaquette_url ?? resultat.jaquette_url;
              resultat.intervenants = choisi.intervenants?.length
                ? choisi.intervenants
                : resultat.intervenants;
              resultat.aChoisir = false;
              resultat.confiance = 1;
              resultat.sources = [...new Set([...resultat.sources, choisi.fiche.source])];
              resultat.selectionne = true;
              rendre();
            },
          }),
      }),
      element("button", {
        class: "discret",
        texte: "Corriger",
        onclick: () =>
          ouvrirNouveau(
            {
              ...resultat.fiche,
              type: resultat.typeChoisi,
              supports: [{ support: resultat.supportChoisi, quantite: 1 }],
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

/** Barre d'actions groupees au-dessus de la liste a valider. */
function barreSelection(rendre) {
  const valides = resultats.filter((resultat) => resultat.trouve);
  const choisis = valides.filter((resultat) => resultat.selectionne);
  const douteux = valides.filter((resultat) => resultat.aChoisir).length;

  const ajouterEnMasse = async (evenement) => {
    evenement.target.disabled = true;

    let ajoutes = 0;
    const echecs = [];

    // En serie, pas en parallele : chaque ajout ecrit dans trois tables, et
    // rien ne justifie de saturer la base pour gagner quelques millisecondes.
    for (const resultat of choisis) {
      try {
        await api.creerItem(fichePourAjout(resultat));
        resultats = resultats.filter((autre) => autre !== resultat);
        ajoutes += 1;
      } catch (erreur) {
        echecs.push(`${resultat.fiche.titre} : ${erreur.message}`);
      }
    }

    notifier(
      `${ajoutes} item${ajoutes > 1 ? "s" : ""} ajoute${ajoutes > 1 ? "s" : ""}` +
        (echecs.length > 0 ? `, ${echecs.length} en echec` : "."),
      echecs.length > 0 ? "erreur" : "succes",
    );
    for (const echec of echecs) notifier(echec, "erreur");

    rendre();
  };

  return element("div", { class: "carte", style: "margin-bottom:1rem" }, [
    element("div", { class: "rangee" }, [
      element("strong", {
        texte: `${choisis.length} selectionne${choisis.length > 1 ? "s" : ""} sur ${valides.length}`,
      }),
      douteux > 0
        ? element("span", {
            class: "etiquette alerte",
            texte: `${douteux} identification${douteux > 1 ? "s" : ""} incertaine${douteux > 1 ? "s" : ""}, non cochee${douteux > 1 ? "s" : ""}`,
          })
        : null,

      element("button", {
        class: "pousse",
        texte: "Tout selectionner",
        onclick: () => {
          for (const resultat of valides) resultat.selectionne = true;
          rendre();
        },
      }),
      element("button", {
        texte: "Ne rien selectionner",
        onclick: () => {
          for (const resultat of valides) resultat.selectionne = false;
          rendre();
        },
      }),
      element("button", {
        class: "principal",
        texte: `Ajouter la selection (${choisis.length})`,
        disabled: choisis.length === 0,
        onclick: ajouterEnMasse,
      }),
    ]),
    douteux > 0
      ? element("p", {
          class: "compteur",
          style: "margin:.6rem 0 0",
          texte: "Les fiches incertaines ne sont pas cochees d'office : un ajout groupe ne doit pas faire entrer dans le catalogue une identification que personne n'a regardee.",
        })
      : null,
  ]);
}


function onglets(rendre) {
  const onglet = (cle, libelle, description) =>
    element("button", {
      class: mode === cle ? "principal" : "",
      texte: libelle,
      title: description,
      onclick: () => {
        mode = cle;
        rendre();
      },
    });

  return element("div", { class: "rangee", style: "margin-bottom:1.25rem" }, [
    onglet("fiche", "Fiche complete", "Saisir un article, avec tous ses champs"),
    onglet("suite", "A la suite", "Biper, verifier, valider, biper le suivant"),
    onglet("lot", "Par lot", "Biper toute une pile, puis tout traiter et valider en bloc"),
  ]);
}

/**
 * Mode "fiche complete" : le formulaire d'item, affiche dans la page.
 *
 * C'est exactement le formulaire de la fenetre modale, pas une copie. Il recoit
 * seulement de quoi se terminer et se relancer dans la page au lieu de fermer
 * une fenetre. Dupliquer ce formulaire aurait garanti qu'une correction faite
 * d'un cote manque de l'autre.
 */
function rendreFiche(racine, rendre) {
  racine.append(
    element("p", {
      class: "sous-titre",
      texte: "Tous les champs, avec le remplissage automatique par code-barres ou par titre.",
    }),
  );

  const zone = element("div", {});
  const construire = () =>
    formulaireItem(
      { type: "film", supports: [] },
      {
        surEnregistrement: () => {},
        // Enregistrer ou annuler repart d'un formulaire vierge : on est sur un
        // ecran d'ajout, il n'y a rien a fermer.
        surFin: () => zone.replaceChildren(construire()),
        surRelance: (noeud) => zone.replaceChildren(noeud),
      },
    );

  zone.append(construire());
  racine.append(zone);
}

/** Mode "par lot" : la file s'accumule, le traitement vient ensuite. */
function rendreLot(racine, rendre) {
  racine.append(
    element("p", {
      class: "sous-titre",
      texte: "Bipez toute une pile sans attendre, puis lancez le traitement en une seule fois.",
    }),
    zoneSaisie({
      aide: "Le champ garde le focus : bipez les boitiers les uns apres les autres.",
      surCode: (code) => {
        if (file.includes(code)) {
          notifier(`Code deja dans la file : ${code}`, "");
          return;
        }
        file.push(code);
        rendre();
      },
    }).zone,
    listeFile(rendre),
  );

  if (resultats.length > 0) {
    racine.append(
      element("h2", { texte: `A valider (${resultats.length})` }),
      element("p", {
        class: "compteur",
        style: "margin-top:-.5rem",
        texte: "Aucune source ne resout la totalite des codes-barres : cette etape de validation fait partie du fonctionnement normal.",
      }),
      barreSelection(rendre),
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
}

/** Mode "a la suite" : un article a la fois, du bip a la validation. */
function rendreSuite(racine, rendre) {
  const chercher = async (code) => {
    rechercheEnCours = true;
    rendre();
    try {
      const resultat = await api.scanner(code);
      resultat.selectionne = true;
      resultat.typeChoisi = resultat.fiche?.type ?? "film";
      resultat.supportChoisi = resultat.fiche?.supports?.[0]?.support ?? "bluray";
      resultats = [resultat];
    } catch (erreur) {
      notifier(erreur.message, "erreur");
      resultats = [];
    } finally {
      rechercheEnCours = false;
      rendre();
    }
  };

  racine.append(
    element("p", {
      class: "sous-titre",
      texte: "Bipez un article, verifiez la fiche, validez, puis bipez le suivant.",
    }),
    zoneSaisie({
      aide: rechercheEnCours
        ? "Interrogation de la BnF, de TMDB et de Google Books..."
        : "Bipez un article. La fiche apparait juste en dessous.",
      surCode: chercher,
      desactive: rechercheEnCours,
    }).zone,
  );

  if (resultats.length > 0) {
    racine.append(
      element(
        "div",
        { class: "liste" },
        resultats.map((resultat) =>
          carteCandidat(resultat, rendre, {
            apresAjout: (item) => {
              derniers = [item, ...derniers].slice(0, 12);
            },
          }),
        ),
      ),
    );
  } else if (!rechercheEnCours) {
    racine.append(
      messageVide(
        "En attente d'un code-barres",
        "La fiche s'affichera ici des le premier bip.",
      ),
    );
  }

  if (derniers.length > 0) {
    racine.append(
      element("h2", { texte: `Ajoutes dans cette session (${derniers.length})` }),
      element(
        "div",
        { class: "liste" },
        derniers.map((item) =>
          element("div", { class: "ligne" }, [
            element("a", {
              class: "ligne-titre",
              href: "#/collection",
              texte: item.titre,
            }),
            element("span", {
              class: "ligne-meta pousse",
              texte: [
                libelleType(item.type),
                item.tome ? `T. ${item.tome}` : null,
                item.annee_oeuvre,
              ]
                .filter(Boolean)
                .join(" - "),
            }),
          ]),
        ),
      ),
      element("button", {
        class: "discret",
        style: "margin-top:.5rem",
        texte: "Effacer cette liste",
        onclick: () => {
          derniers = [];
          rendre();
        },
      }),
    );
  }
}

export async function afficher(racine) {
  const rendre = () => {
    vider(racine);
    racine.append(element("h1", { texte: "Ajouter" }), onglets(rendre));

    if (mode === "fiche") rendreFiche(racine, rendre);
    else if (mode === "suite") rendreSuite(racine, rendre);
    else rendreLot(racine, rendre);
  };

  rendre();
}
