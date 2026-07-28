// Collections : series et sagas, tome par tome, avec le suivi des manques.

import { api } from "../api.js";
import {
  TYPES,
  element,
  fermerFenetre,
  icone,
  libelleTome,
  libelleType,
  messageVide,
  notifier,
  ouvrirFenetre,
  parTome,
  vider,
  vignetteItem,
} from "../ui.js";
import { ouvrirFiche } from "./fiche.js";
import { filtrerSur } from "./bibliotheque.js";
import { preremplir } from "./ajouter.js";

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

/**
 * Anneau de completion.
 *
 * Un `conic-gradient` plutot qu'un SVG : la couronne tient en une declaration,
 * et le disque central qui la creuse est un pseudo-element de la feuille de
 * styles. Rien a calculer, rien a redessiner.
 */
function anneau(pourcent, complete) {
  const teinte = complete ? "var(--app-ok)" : "var(--app-accent)";
  return element(
    "div",
    {
      class: "anneau",
      style: `background:conic-gradient(${teinte} ${pourcent}%, var(--app-panel-2) 0)`,
      title: `${pourcent} % de la collection`,
    },
    [element("span", { style: `color:${teinte}`, texte: `${pourcent}%` })],
  );
}

const racine = () => document.querySelector("#contenu");

/**
 * Bascule vers Ajouter avec la collection et le rang deja poses.
 *
 * Sans cela, l'utilisateur qui clique une case vide doit ressaisir le nom de la
 * serie et le numero qu'il vient pourtant de designer du doigt.
 */
function ajouterTomeManquant(serie, numero) {
  preremplir({
    type: serie.type ?? "bd",
    serie_nom: serie.nom,
    tome: numero,
  });
  notifier(`${libelleTome(serie.type)} ${numero} de « ${serie.nom} » : la fiche est prete.`);
  location.hash = "#/ajouter";
}

/**
 * Une case par tome.
 *
 * Possede : fond teinte, bordure pleine, le clic ouvre la fiche. Manquant :
 * bordure en pointilles, le clic bascule vers Ajouter. C'est ce qui rend le
 * trou d'une collection lisible d'un coup d'oeil, la ou une phrase demandait
 * d'etre lue.
 */
function cases(detail) {
  // `possedes` est la liste des rangs couverts, deja deplie par le serveur : une
  // integrale des tomes 1 a 5 y figure comme 1, 2, 3, 4, 5. La reconstruire ici
  // depuis `item.tome` n'aurait allume que la premiere case de chaque intervalle.
  const couverts = new Set(detail.possedes);
  const total =
    detail.serie.nb_tomes_total ??
    Math.max(0, ...detail.possedes, ...detail.manquants);
  if (!total) return null;

  /** L'objet qui couvre un rang : le volume lui-meme, ou l'integrale qui l'inclut. */
  const parNumero = new Map();
  for (const item of detail.items) {
    if (!item.tome) continue;
    const fin = item.tome_fin && item.tome_fin > item.tome ? item.tome_fin : item.tome;
    for (let rang = item.tome; rang <= fin; rang += 1) {
      if (!parNumero.has(rang)) parNumero.set(rang, item);
    }
  }

  const rang = libelleTome(detail.serie.type).toLowerCase();

  return element(
    "div",
    { class: "tomes" },
    Array.from({ length: total }, (_, index) => {
      const numero = index + 1;
      const item = parNumero.get(numero);
      const possede = couverts.has(numero) || Boolean(item);

      return element("button", {
        class: `tome-case${possede ? "" : " manquant"}`,
        type: "button",
        texte: String(numero),
        title: item ? `${item.titre} - ouvrir la fiche` : `${rang} ${numero} manquant - l'ajouter`,
        onclick: () => {
          if (item) {
            ouvrirFiche(item.id, {
              surEnregistrement: () => afficherDetail(racine(), detail.serie.id),
            });
            return;
          }
          ajouterTomeManquant(detail.serie, numero);
        },
      });
    }),
  );
}

/**
 * Cases de tomes deduites du resume de serie.
 *
 * La liste ne transporte pas le detail des tomes, mais `manquants` et
 * `nb_tomes_total` suffisent : tout ce qui n'est pas manquant est possede.
 * Cela evite une requete par collection pour dessiner l'ecran.
 *
 * Quand le total est inconnu, il vaut `nb_items + manquants` : sans total
 * declare, les trous ne sont cherches que sous le plus haut tome possede, donc
 * tout numero jusqu'a lui est soit possede soit manquant. Prendre le plus grand
 * manquant comme total etait faux -- une serie dont on ne possede que le tome 17
 * affichait seize cases vides et jamais celle qu'on a.
 */
/**
 * Nombre de cases a dessiner pour une serie.
 *
 * Le total declare fait foi. A defaut, c'est `dernier_tome`, le plus haut rang
 * reellement possede, que le serveur calcule deja. Deduire le total du nombre
 * d'objets etait faux des qu'un tome existe en double : dix objets dont deux
 * exemplaires du tome 3 s'arretent au tome 9, pas au 10.
 */
const nbCases = (serie) =>
  serie.nb_tomes_total ?? serie.dernier_tome ?? serie.nb_items + serie.manquants.length;

function casesResumees(serie, surTome) {
  const cases = nbCases(serie);
  if (!cases || cases > 80) return null;

  const manquants = new Set(serie.manquants);
  const rang = libelleTome(serie.type);

  return element(
    "div",
    { class: "tomes" },
    Array.from({ length: cases }, (_, index) => {
      const numero = index + 1;
      const absent = manquants.has(numero);
      return element("button", {
        class: `tome-case${absent ? " manquant" : ""}`,
        type: "button",
        texte: String(numero),
        title: absent
          ? `${rang} ${numero} manquant - l'ajouter`
          : `${rang} ${numero} - ouvrir la fiche`,
        onclick: (evenement) => {
          evenement.stopPropagation();
          surTome(numero, absent);
        },
      });
    }),
  );
}

function carteCollection(serie) {
  const rang = libelleTome(serie.type).toLowerCase();
  const total = serie.nb_tomes_total;
  // Sans total connu, aucun pourcentage n'a de sens : afficher 100 % laisserait
  // croire que la collection est complete alors qu'on ignore sa taille.
  const pourcent = total ? Math.min(100, Math.round((serie.nb_items / total) * 100)) : null;

  const image = serie.jaquette_item_id
    ? element("img", {
        src: `/api/items/${serie.jaquette_item_id}/jaquette?v=${encodeURIComponent(serie.jaquette_version ?? "")}`,
        alt: "",
        loading: "lazy",
      })
    : element("div", { class: "jaquette-absente", texte: serie.nom });

  // L'image et le titre menent au detail de la collection. Deux boutons
  // "Ouvrir" et "Detail" y menaient auparavant par deux chemins voisins, sans
  // que rien ne dise lequel faisait quoi ; la page de detail porte de toute
  // facon son propre "Voir en bibliotheque".
  const versDetail = `#/serie/${serie.id}`;

  return element("article", { class: "collection-carte" }, [
    element("a", { class: "collection-jaquette", href: versDetail, title: `Ouvrir ${serie.nom}` }, [
      image,
    ]),

    element("div", { style: "min-width:0;display:flex;flex-direction:column;gap:10px" }, [
      element("div", { class: "rangee", style: "align-items:flex-start;flex-wrap:nowrap" }, [
        element("div", { style: "min-width:0" }, [
          element("h2", {}, [
            element("a", { class: "titre-collection", href: versDetail, texte: serie.nom }),
          ]),
          element("p", {
            class: "compteur",
            texte: `${libelleType(serie.type ?? "-")} - ${serie.nb_items} ${rang}${serie.nb_items > 1 ? "s" : ""}${total ? ` sur ${total}` : ""}`,
          }),
        ]),
        element("div", { class: "pousse" }, [
          pourcent === null
            ? element("span", { class: "past", texte: `${serie.nb_items}` })
            : anneau(pourcent, Boolean(serie.complete)),
        ]),
      ]),

      // Le detail des tomes n'est charge qu'au clic : le ramener pour chaque
      // collection ferait autant de requetes que de cartes a l'affichage.
      casesResumees(serie, async (numero, absent) => {
        if (absent) {
          ajouterTomeManquant(serie, numero);
          return;
        }
        try {
          const detail = await api.serie(serie.id);
          const item = detail.items.find((possede) => possede.tome === numero);
          if (item) ouvrirFiche(item.id, { surEnregistrement: () => afficherListe(racine()) });
          else notifier(`${libelleTome(serie.type)} ${numero} introuvable.`, "erreur");
        } catch (erreur) {
          notifier(erreur.message, "erreur");
        }
      }),

      // Un objet sans numero de tome compte dans le total mais n'allume aucune
      // case : sans cette phrase, la carte semblerait se contredire.
      serie.nb_items > nbCases(serie) - serie.manquants.length
        ? element("p", {
            class: "compteur",
            texte: `${serie.nb_items - (nbCases(serie) - serie.manquants.length)} objet(s) sans numero de ${libelleTome(serie.type).toLowerCase()}, non represente(s) ci-dessus.`,
          })
        : null,

      element("div", { class: "rangee", style: "gap:8px" }, [
        serie.complete
          ? element("span", { class: "past ok" }, [icone("seal-check"), "Serie complete"])
          : serie.manquants.length > 0
            ? element("span", { class: "past warn" }, [
                icone("puzzle-piece"),
                `Manque ${resumerManques(serie.manquants)}`,
              ])
            : element("span", { class: "past", texte: "Total inconnu" }),
      ]),
    ]),
  ]);
}

export async function afficherListe(racineVue) {
  vider(racineVue).append(
    element("div", { class: "tete" }, [
      element("div", {}, [
        element("h1", { texte: "Collections" }),
        element("p", {
          class: "sous-titre",
          texte: "Vos series et sagas, tome par tome. Les cases vides sont ce qu'il vous manque.",
        }),
      ]),
    ]),
  );

  const { series } = await api.series();

  if (series.length === 0) {
    racineVue.append(
      messageVide(
        "Aucune collection",
        "Renseignez le champ Serie sur un item pour creer un regroupement.",
      ),
    );
    return;
  }

  // Groupees par type, dans l'ordre declare des types : une saga video et une
  // serie de mangas ne se comparent pas.
  const paquets = new Map();
  for (const serie of series) {
    const cle = serie.type ?? "autre";
    if (!paquets.has(cle)) paquets.set(cle, []);
    paquets.get(cle).push(serie);
  }

  const ordre = [
    ...Object.keys(TYPES).filter((cle) => paquets.has(cle)),
    ...(paquets.has("autre") ? ["autre"] : []),
  ];

  for (const cle of ordre) {
    const lot = paquets.get(cle);
    racineVue.append(
      element("div", { class: "section-tete", style: "margin-top:22px" }, [
        element("span", { class: "rail-trait", style: "height:17px" }),
        element("h2", { texte: cle === "autre" ? "Sans type" : libelleType(cle) }),
        element("span", { class: "nombre", texte: String(lot.length) }),
      ]),
      element("div", { class: "cartes-collections" }, lot.map(carteCollection)),
    );
  }
}

function formulaireSerie(serie, rafraichir) {
  const nom = element("input", { type: "text", value: serie.nom });
  const total = element("input", {
    type: "number",
    min: "1",
    value: serie.nb_tomes_total ?? "",
    placeholder: "inconnu",
  });
  const terminee = element("input", { type: "checkbox", checked: Boolean(serie.terminee) });

  // `serie.type` est le type EFFECTIF, deduit des items. Pour savoir si
  // l'utilisateur avait choisi, c'est `type_impose` qui fait foi.
  const type = element("select", {}, [
    element("option", {
      value: "",
      texte: "Automatique, d'apres les items",
      selected: !serie.type_impose,
    }),
    ...Object.entries(TYPES).map(([cle, texte]) =>
      element("option", { value: cle, texte, selected: serie.type_impose === cle }),
    ),
  ]);

  return element("div", { class: "formulaire" }, [
    element("h2", { style: "font-size:23px;font-weight:500", texte: "Modifier la collection" }),
    element("div", { class: "champs", style: "margin-top:18px" }, [
      element("div", { class: "champ champ-large" }, [element("label", { texte: "Nom" }), nom]),
      element("div", { class: "champ" }, [element("label", { texte: "Type" }), type]),
      element("div", { class: "champ" }, [
        element("label", { texte: `Nombre total de ${libelleTome(serie.type).toLowerCase()}s` }),
        total,
      ]),
      element("div", { class: "champ" }, [
        element("label", { texte: "Etat" }),
        // `case-a-cocher` remet le libelle en phrase : sans elle il heritait des
        // capitales et de la graisse des etiquettes de champ, et se lisait comme
        // un titre de section.
        element("label", { class: "case-a-cocher", style: "margin-top:2px" }, [
          terminee,
          "Collection terminee",
        ]),
      ]),
    ]),
    element("div", { class: "rangee", style: "margin-top:20px" }, [
      element("button", {
        class: "principal",
        texte: "Enregistrer",
        onclick: async () => {
          await api.modifierSerie(serie.id, {
            nom: nom.value.trim(),
            type: type.value || null,
            nb_tomes_total: total.value === "" ? null : Number(total.value),
            terminee: terminee.checked,
          });
          notifier("Collection mise a jour.", "succes");
          fermerFenetre();
          rafraichir();
        },
      }),
      element("button", { texte: "Annuler", onclick: fermerFenetre }),
      element("button", {
        class: "danger pousse",
        texte: "Supprimer",
        onclick: async () => {
          if (!confirm(`Supprimer la collection "${serie.nom}" ? Les items seront conserves.`)) return;
          await api.supprimerSerie(serie.id);
          notifier("Collection supprimee. Les items ont ete conserves.", "succes");
          fermerFenetre();
          location.hash = "#/collections";
        },
      }),
    ]),
  ]);
}

export async function afficherDetail(racineVue, id) {
  vider(racineVue).append(element("p", { class: "attente", texte: "Chargement..." }));

  const detail = await api.serie(id);
  const rafraichir = () => afficherDetail(racineVue, id);
  vider(racineVue);

  const total = detail.serie.nb_tomes_total;
  const pourcent = total ? Math.min(100, Math.round((detail.possedes.length / total) * 100)) : 100;

  racineVue.append(
    element("div", { class: "tete" }, [
      element("div", {}, [
        element("h1", { texte: detail.serie.nom }),
        element("p", {
          class: "sous-titre",
          texte:
            `${detail.possedes.length} ${libelleTome(detail.serie.type).toLowerCase()}${detail.possedes.length > 1 ? "s" : ""} possede${detail.possedes.length > 1 ? "s" : ""}` +
            (total ? ` sur ${total}` : ", total inconnu"),
        }),
      ]),
      element("div", { class: "rangee pousse" }, [
        anneau(pourcent, Boolean(detail.complete)),
        element(
          "button",
          {
            class: "bouton",
            type: "button",
            onclick: () => filtrerSur("serie_id", detail.serie.id, detail.serie.nom),
          },
          [icone("books"), "Voir en bibliotheque"],
        ),
        element(
          "button",
          {
            class: "bouton",
            type: "button",
            onclick: () => ouvrirFenetre(formulaireSerie(detail.serie, rafraichir)),
          },
          [icone("pencil-simple"), "Modifier"],
        ),
      ]),
    ]),
  );

  const grilleCases = cases(detail);
  if (grilleCases) {
    racineVue.append(
      element("div", { class: "carte", style: "margin-bottom:22px" }, [
        element("div", { class: "surtitre", style: "margin-bottom:10px", texte: "Tomes" }),
        grilleCases,
        detail.manquants.length > 0
          ? element("p", { class: "compteur", style: "margin-top:10px" }, [
              `Manque ${resumerManques(detail.manquants)}. `,
              !total
                ? "Renseignez le nombre total pour reperer aussi ceux qui manquent apres le dernier."
                : "",
            ])
          : element("p", {
              class: "compteur",
              style: "margin-top:10px",
              texte: "Collection complete.",
            }),
      ]),
    );
  }

  racineVue.append(
    element(
      "div",
      { class: "grille" },
      [...detail.items].sort(parTome).map((item) =>
        vignetteItem(item, {
          surClic: () => ouvrirFiche(item.id, { surEnregistrement: rafraichir }),
          reflet: false,
          montrerTome: true,
        }),
      ),
    ),
  );
}
