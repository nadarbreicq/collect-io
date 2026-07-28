// Rescan d'un item existant : interroger a nouveau les sources et comparer.
//
// Les catalogues externes se completent avec le temps. Une parution recente
// absente du depot legal au moment de la saisie y figure quelques mois plus
// tard, avec son resume, sa couverture et ses auteurs. Un item saisi a la main
// merite donc d'etre repropose a la comparaison, sans que rien ne soit ecrase
// sans accord.
//
// Principe : **une valeur saisie ne se remplace jamais toute seule**. Ce qui
// comble un vide est coche d'office, ce qui contredit une valeur existante ne
// l'est pas. L'utilisateur a pu corriger une coquille de la BnF ; lui rendre sa
// correction serait le pire service a lui rendre.

import { api } from "../api.js";
import {
  ROLES,
  element,
  fermerFenetre,
  icone,
  libelleRole,
  libelleTome,
  notifier,
  ouvrirFenetre,
  vider,
} from "../ui.js";

/**
 * Champs comparables, dans l'ordre d'affichage.
 *
 * `lire` extrait la valeur courante du formulaire, ce qui inclut les
 * modifications en cours de saisie : comparer a la fiche enregistree
 * proposerait de reappliquer ce que l'utilisateur vient de corriger.
 */
const CHAMPS = [
  { nom: "titre", libelle: "Titre" },
  { nom: "titre_original", libelle: "Titre original" },
  { nom: "annee_oeuvre", libelle: "Annee de l'oeuvre" },
  { nom: "annee_edition", libelle: "Annee de l'edition" },
  { nom: "editeur", libelle: "Editeur" },
  { nom: "serie_nom", libelle: "Serie" },
  { nom: "tome", libelle: null },
  { nom: "duree_min", libelle: "Duree (min)" },
  { nom: "nb_pages", libelle: "Pages" },
  { nom: "bande_annonce", libelle: "Bande-annonce" },
  { nom: "genres", libelle: "Genres" },
  { nom: "resume", libelle: "Resume" },
];

/** Normalise pour la comparaison : une difference d'espaces n'en est pas une. */
const normaliser = (valeur) => {
  if (valeur === null || valeur === undefined) return "";
  if (Array.isArray(valeur)) return valeur.join(", ").trim();
  return String(valeur).trim();
};

/** Coupe une valeur longue pour l'apercu, le detail restant en infobulle. */
const abreger = (texte, limite = 150) =>
  texte.length > limite ? `${texte.slice(0, limite)}...` : texte;

/**
 * Compare la fiche trouvee au formulaire courant.
 *
 * Trois issues par champ : identique (ignore), vide ici (un ajout), different
 * (un conflit). Seuls les deux derniers sont proposes.
 */
function comparer(form, fiche, type) {
  const differences = [];

  for (const champ of CHAMPS) {
    const noeud = form.querySelector(`[name="${champ.nom}"]`);
    if (!noeud) continue;

    const actuel = normaliser(noeud.value);
    const propose = normaliser(fiche[champ.nom]);

    if (!propose || actuel === propose) continue;

    differences.push({
      nom: champ.nom,
      libelle: champ.libelle ?? libelleTome(type),
      actuel,
      propose,
      // Un champ vide n'a rien a perdre : la proposition est cochee d'office.
      ajout: actuel === "",
    });
  }

  return differences;
}

/** Intervenants absents de la fiche, compares par nom et par role. */
function nouveauxIntervenants(actuels, proposes) {
  const connus = new Set(
    (actuels ?? []).map((personne) => `${personne.nom.toLowerCase()}|${personne.role}`),
  );
  return (proposes ?? []).filter(
    (personne) =>
      personne?.nom &&
      ROLES[personne.role] &&
      !connus.has(`${personne.nom.toLowerCase()}|${personne.role}`),
  );
}

function ligneDifference(difference, surBascule) {
  const coche = element("input", {
    type: "checkbox",
    checked: difference.ajout,
    "aria-label": `Reprendre ${difference.libelle}`,
    onchange: (evenement) => surBascule(difference, evenement.target.checked),
  });
  surBascule(difference, difference.ajout);

  return element("div", { class: `difference${difference.ajout ? "" : " conflit"}` }, [
    coche,
    element("div", { style: "min-width:0" }, [
      element("div", { class: "rangee", style: "gap:8px;margin-bottom:5px" }, [
        element("span", { class: "etiquette-champ", texte: difference.libelle }),
        difference.ajout
          ? element("span", { class: "past accent", texte: "Complete un vide" })
          : element("span", { class: "past warn" }, [icone("warning"), "Remplace une valeur"]),
      ]),

      difference.actuel
        ? element("div", { class: "valeur-avant", title: difference.actuel }, [
            element("span", { class: "etiquette-champ", texte: "Actuel" }),
            element("span", { texte: abreger(difference.actuel) }),
          ])
        : null,

      element("div", { class: "valeur-apres", title: difference.propose }, [
        element("span", { class: "etiquette-champ", texte: "Propose" }),
        element("span", { texte: abreger(difference.propose) }),
      ]),
    ]),
  ]);
}

/**
 * Ouvre l'ecran de rapprochement.
 *
 * `form` est le formulaire en cours d'edition : les valeurs retenues y sont
 * ecrites, et rien n'est enregistre. C'est l'utilisateur qui valide ensuite,
 * apres avoir vu le resultat dans le formulaire complet.
 */
export async function ouvrirRescan(item, { form, surJaquette, surIntervenants }) {
  const code =
    form.querySelector('[name="ean"]')?.value.trim() ||
    form.querySelector('[name="isbn"]')?.value.trim();

  if (!code) {
    notifier("Aucun code-barres sur cette fiche : utilisez la recherche par titre.", "erreur");
    return;
  }

  const boite = element("div", { class: "formulaire" }, [
    element("h2", { style: "font-size:23px;font-weight:500", texte: "Rescanner la fiche" }),
    element("p", { class: "sous-titre", style: "margin-bottom:16px" }, [
      `Interrogation des sources pour le code ${code}...`,
    ]),
    element("p", { class: "attente", texte: "Recherche en cours" }),
  ]);
  ouvrirFenetre(boite, { empiler: true });

  let resultat;
  try {
    resultat = await api.scanner(code);
  } catch (erreur) {
    vider(boite).append(
      element("h2", { style: "font-size:23px;font-weight:500", texte: "Rescanner la fiche" }),
      element("p", { class: "compteur", style: "margin-top:12px", texte: erreur.message }),
      element("div", { class: "rangee", style: "margin-top:18px" }, [
        element("button", { class: "bouton", texte: "Fermer", onclick: fermerFenetre }),
      ]),
    );
    return;
  }

  const type = form.querySelector('[name="type"]').value;
  const differences = resultat.trouve ? comparer(form, resultat.fiche, type) : [];
  const gens = resultat.trouve
    ? nouveauxIntervenants(surIntervenants.actuels(), resultat.intervenants)
    : [];

  // Une jaquette n'est proposee que si la fiche n'en a pas : en remplacer une
  // reviendrait a perdre celle de l'edition reellement possedee, souvent
  // photographiee a la main faute de source fiable.
  const jaquetteProposee = resultat.trouve && !item.a_jaquette ? resultat.jaquette_url : null;

  const retenus = new Map();
  const surBascule = (difference, actif) => {
    if (actif) retenus.set(difference.nom, difference.propose);
    else retenus.delete(difference.nom);
  };

  let prendreJaquette = Boolean(jaquetteProposee);
  let prendreGens = gens.length > 0;

  const rien = differences.length === 0 && gens.length === 0 && !jaquetteProposee;

  const contenu = [
    element("h2", { style: "font-size:23px;font-weight:500", texte: "Rescanner la fiche" }),
    element("p", {
      class: "sous-titre",
      style: "margin-bottom:16px",
      texte: resultat.trouve
        ? `Sources interrogees : ${resultat.sources.join(", ") || "aucune"}. Cochez ce que vous voulez reprendre ; rien n'est enregistre avant validation.`
        : `Aucune source ne connait le code ${code}. ${resultat.erreurs?.join(" - ") ?? ""}`,
    }),

    rien && resultat.trouve
      ? element("div", { class: "vide" }, [
          icone("check-circle", { taille: 26 }),
          element("strong", { texte: "Rien de nouveau" }),
          element("p", { texte: "Les sources ne proposent aucune information absente de la fiche." }),
        ])
      : null,

    differences.length > 0
      ? element("div", { class: "differences" }, differences.map((d) => ligneDifference(d, surBascule)))
      : null,

    jaquetteProposee
      ? element("div", { class: "difference", style: "margin-top:12px" }, [
          element("input", {
            type: "checkbox",
            checked: true,
            "aria-label": "Reprendre la jaquette",
            onchange: (evenement) => {
              prendreJaquette = evenement.target.checked;
            },
          }),
          element("div", {}, [
            element("div", { class: "rangee", style: "gap:8px;margin-bottom:7px" }, [
              element("span", { class: "etiquette-champ", texte: "Jaquette" }),
              element("span", { class: "past accent", texte: "Complete un vide" }),
            ]),
            element("img", {
              src: jaquetteProposee,
              alt: "",
              style: "width:90px;border-radius:3px 7px 7px 3px;display:block",
            }),
          ]),
        ])
      : null,

    gens.length > 0
      ? element("div", { class: "difference", style: "margin-top:12px" }, [
          element("input", {
            type: "checkbox",
            checked: true,
            "aria-label": "Ajouter les intervenants",
            onchange: (evenement) => {
              prendreGens = evenement.target.checked;
            },
          }),
          element("div", { style: "min-width:0" }, [
            element("div", { class: "rangee", style: "gap:8px;margin-bottom:7px" }, [
              element("span", {
                class: "etiquette-champ",
                texte: `${gens.length} intervenant${gens.length > 1 ? "s" : ""} absent${gens.length > 1 ? "s" : ""}`,
              }),
              element("span", { class: "past accent", texte: "Complete un vide" }),
            ]),
            element("p", {
              class: "compteur",
              texte: gens
                .slice(0, 8)
                .map((personne) => `${personne.nom} (${libelleRole(personne.role)})`)
                .join(", ") + (gens.length > 8 ? ", ..." : ""),
            }),
          ]),
        ])
      : null,

    element("div", { class: "rangee", style: "margin-top:20px" }, [
      !rien
        ? element(
            "button",
            {
              class: "bouton valider",
              type: "button",
              onclick: () => {
                for (const [nom, valeur] of retenus) {
                  const noeud = form.querySelector(`[name="${nom}"]`);
                  if (noeud) noeud.value = valeur;
                }
                if (prendreJaquette && jaquetteProposee) surJaquette(jaquetteProposee);
                if (prendreGens && gens.length > 0) surIntervenants.ajouter(gens);

                const total =
                  retenus.size + (prendreJaquette && jaquetteProposee ? 1 : 0) + (prendreGens ? 1 : 0);
                notifier(
                  total > 0
                    ? `${total} element${total > 1 ? "s" : ""} repris. Enregistrez pour conserver.`
                    : "Rien n'a ete repris.",
                  total > 0 ? "succes" : "",
                );
                fermerFenetre();
              },
            },
            [icone("check"), "Reprendre la selection"],
          )
        : null,
      element("button", { class: "bouton", type: "button", texte: "Fermer", onclick: fermerFenetre }),
    ]),
  ];

  vider(boite).append(...contenu.filter(Boolean));
}
