// Choix d'une fiche parmi plusieurs propositions.
//
// Le rapprochement automatique entre un code-barres et une oeuvre ne peut pas
// etre sur a tous les coups. Le cas rencontre en developpement le montre bien :
// le catalogue de la BnF contenant "Artic" (coquille pour "Arctic"), TMDB
// propose "Artico", un film argentin de 2010 dont le titre est a une lettre
// pres, et ne renvoie meme pas le bon film.
//
// Aucun calcul ne peut trancher cela. Cet ecran existe donc pour que ce soit
// l'utilisateur qui designe la bonne fiche, en voyant les jaquettes.

import { api } from "../api.js";
import { element, fermerFenetre, notifier, ouvrirFenetre, vider } from "../ui.js";

/** Une proposition, presentee comme une vignette cliquable. */
function vignetteProposition(proposition, surChoix) {
  return element(
    "button",
    {
      class: "vignette",
      onclick: () => surChoix(proposition),
      title: proposition.resume ?? "",
    },
    [
      element("div", { class: "vignette-image" }, [
        proposition.jaquette_url
          ? element("img", { src: proposition.jaquette_url, alt: "", loading: "lazy" })
          : element("div", {
              class: "vignette-absente",
              texte: proposition.titre ?? "Sans jaquette",
            }),
        proposition.score !== undefined
          ? element("span", {
              class: "pastille",
              texte: `${Math.round(proposition.score * 100)} %`,
            })
          : null,
      ]),
      element("span", { class: "vignette-titre", texte: proposition.titre }),
      element("span", {
        class: "vignette-meta",
        texte: [proposition.annee, proposition.editeur].filter(Boolean).join(" - "),
      }),
      proposition.ean
        ? element("span", { class: "vignette-meta file-code", texte: proposition.ean })
        : null,
      // Les plateformes disent tout de suite si le jeu existe sur la machine
      // dont on tient le boitier : c est le seul moyen de distinguer deux
      // propositions au titre identique.
      proposition.plateformes?.length
        ? element("span", {
            class: "vignette-meta",
            style: "color:var(--app-accent-strong)",
            texte: proposition.plateformes.slice(0, 3).join(", ")
              + (proposition.plateformes.length > 3 ? "..." : ""),
          })
        : null,
    ],
  );
}

/**
 * Ouvre l'ecran de choix.
 *
 * `propositions` sont celles deja obtenues lors du scan. La recherche par titre
 * reste disponible en dessous : quand la coquille vient du catalogue source,
 * les propositions sont toutes mauvaises et seul un titre corrige a la main
 * ramene le bon resultat.
 */
export function ouvrirChoix({
  titreInitial = "",
  propositions = [],
  categorie = "film",
  imageSeule = false,
  chercherAussitot = false,
  surChoix,
}) {
  const zoneResultats = element("div", { class: "grille" });
  const champTitre = element("input", {
    type: "text",
    value: titreInitial,
    placeholder: "Titre a rechercher",
  });

  const appliquer = async (proposition) => {
    try {
      // Mode image seule : on ne reprend que la jaquette, sans toucher aux
      // champs deja saisis. C'est le cas quand la fiche est bonne mais que
      // l'image manque, frequent sur les BD et mangas francais.
      if (imageSeule) {
        if (!proposition.jaquette_url) {
          notifier("Cette proposition n'a pas d'image.", "erreur");
          return;
        }
        surChoix({ jaquette_url: proposition.jaquette_url });
        notifier("Couverture appliquee.", "succes");
        fermerFenetre();
        return;
      }

      // Une proposition TMDB ne porte que le titre, l'annee et la vignette.
      // Le detail complet (duree, genres, casting) demande un second appel.
      if (proposition.tmdb_id) {
        const detail = await api.tmdb(proposition.tmdb_id, categorie);
        surChoix(detail);
      } else {
        surChoix({
          fiche: {
            titre: proposition.titre,
            annee_oeuvre: proposition.annee ?? null,
            annee_edition: proposition.annee ?? null,
            editeur: proposition.editeur ?? null,
            resume: proposition.resume ?? null,
            nb_pages: proposition.nb_pages ?? null,
            tome: proposition.tome ?? null,
            genres: proposition.genres ?? [],
            // La console n'est pre-remplie que si le jeu n'existe que sur une
            // machine. Sur six plateformes, en choisir une au hasard serait
            // faux cinq fois : le champ reste vide, avec sa liste de
            // suggestions.
            plateforme:
              proposition.plateformes?.length === 1 ? proposition.plateformes[0] : null,
            // La BnF identifie l'EDITION : son code-barres vaut identification
            // du boitier, ce que le titre seul ne donne jamais.
            ean: proposition.ean ?? null,
            source: proposition.source ?? "manuel",
          },
          jaquette_url: proposition.jaquette_url ?? null,
          intervenants: proposition.intervenants ?? [],
        });
      }
      notifier(`Fiche "${proposition.titre}" appliquee.`, "succes");
      fermerFenetre();
    } catch (erreur) {
      notifier(erreur.message, "erreur");
    }
  };

  const afficher = (liste, message) => {
    vider(zoneResultats);

    // En mode image seule, une proposition sans image n'a rien a faire dans une
    // grille ou l'on choisit precisement en regardant les couvertures.
    const retenues = imageSeule ? liste.filter((p) => p.jaquette_url) : liste;

    if (retenues.length === 0) {
      zoneResultats.append(
        element("p", {
          class: "compteur",
          texte:
            message ??
            (imageSeule
              ? "Aucune proposition illustree. Essayez le nom de la serie plutot que le titre de l'album."
              : "Aucun resultat."),
        }),
      );
      return;
    }
    for (const proposition of retenues) {
      zoneResultats.append(vignetteProposition(proposition, appliquer));
    }
  };

  const chercher = async () => {
    const titre = champTitre.value.trim();
    if (titre.length < 2) return;

    vider(zoneResultats).append(element("p", { class: "attente", texte: "Recherche..." }));
    try {
      const { resultats } = await api.chercherTitre(titre, categorie);
      afficher(resultats, "Aucun resultat pour ce titre.");
    } catch (erreur) {
      notifier(erreur.message, "erreur");
    }
  };

  champTitre.addEventListener("keydown", (evenement) => {
    if (evenement.key === "Enter") {
      evenement.preventDefault();
      chercher();
    }
  });

  afficher(propositions, "Aucune proposition automatique. Cherchez par titre.");

  // Quand la requete est deja connue, attendre un clic sur "Rechercher" est un
  // geste de trop : la recherche part d'elle-meme.
  if (chercherAussitot && titreInitial.trim().length >= 2) {
    vider(zoneResultats).append(element("p", { class: "attente", texte: "Recherche..." }));
    setTimeout(chercher, 0);
  }

  ouvrirFenetre(
    // `formulaire` porte la marge interieure de la modale : sans elle, le
    // contenu touche les bords de la boite.
    element("div", { class: "formulaire" }, [
      element("h2", {
        style: "font-size:23px;font-weight:500;letter-spacing:-0.02em",
        texte: imageSeule ? "Chercher une couverture" : "Choisir la bonne fiche",
      }),
      element("p", {
        class: "sous-titre",
        style: "margin-bottom:16px",
        texte: imageSeule
          ? "Cliquez sur l'image qui correspond a votre exemplaire. Seule la couverture sera reprise, le reste de la fiche n'est pas touche."
          : "Cliquez sur la jaquette qui correspond a votre exemplaire. Le pourcentage indique la ressemblance avec le titre du catalogue.",
      }),

      element("div", { class: "rangee", style: "margin-bottom:16px;flex-wrap:nowrap" }, [
        element("div", { class: "champ", style: "flex:1 1 auto" }, [champTitre]),
        element("button", { class: "bouton principal", texte: "Rechercher", onclick: chercher }),
        element(
          "select",
          {
            style: "flex:none",
            onchange: (evenement) => {
              categorie = evenement.target.value;
              chercher();
            },
          },
          [
            element("option", { value: "film", texte: "Film", selected: categorie === "film" }),
            element("option", { value: "serie", texte: "Serie", selected: categorie === "serie" }),
            element("option", { value: "livre", texte: "Livre", selected: categorie === "livre" }),
            element("option", { value: "jeu", texte: "Jeu video", selected: categorie === "jeu" }),
          ],
        ),
      ]),

      zoneResultats,

      element("div", { class: "rangee", style: "margin-top:20px" }, [
        element("button", { class: "bouton", texte: "Annuler", onclick: fermerFenetre }),
      ]),
    ]),
    // Empilee : cet ecran s'ouvre souvent depuis un formulaire, qui doit etre
    // retrouve intact avec la saisie deja faite.
    { empiler: true },
  );
}
