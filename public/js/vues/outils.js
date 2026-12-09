// Outils : statistiques, types d'objets, export et sauvegardes.

import { api } from "../api.js";
import { ouvrirPartage } from "./partage.js";
import {
  chargerTypes,
  dateLisible,
  element,
  icone,
  libelleSupport,
  libelleType,
  notifier,
  octetsLisibles,
  vider,
} from "../ui.js";

// Rampe derivee de l'accent, et non un arc-en-ciel. Les segments d'une meme
// barre ne designent pas des categories opposees : ils decoupent un tout. Des
// teintes voisines le disent, sept couleurs franches font croire a sept sens
// differents. L'ordre alterne clair et fonce pour que deux voisins se separent.
const COULEURS = [
  "#9184d9",
  "#b5abfc",
  "#796cbf",
  "#d2cefd",
  "#5d5294",
  "#9397ab",
  "#423a6a",
  "#cfd3e5",
  "#75798c",
  "#e7e5fe",
  "#595d6c",
];

const FAMILLES = { video: "Video", papier: "Papier", autre: "Autre" };
const UNITES = { tome: "Tome", saison: "Saison" };
const VERBES = { vu: "Vu", lu: "Lu", joue: "Joue" };

function titreSection(texte, ico) {
  return element("div", { class: "section-tete", style: "margin:26px 0 12px" }, [
    element("span", { class: "rail-trait", style: "height:17px" }),
    element("h2", { texte }),
    ico ? icone(ico, { taille: 15 }) : null,
  ]);
}

function chiffre(valeur, libelle) {
  return element("div", { class: "carte" }, [
    element("div", { class: "chiffre-valeur", texte: String(valeur) }),
    element("div", { class: "chiffre-libelle", texte: libelle }),
  ]);
}

function repartition(titre, entrees, libelle) {
  const total = entrees.reduce((somme, entree) => somme + entree.n, 0);
  if (total === 0) return null;

  const teinte = (index) => COULEURS[index % COULEURS.length];

  return element("div", { class: "carte", style: "margin-bottom:14px" }, [
    element("div", { class: "surtitre", texte: titre }),

    element(
      "div",
      { class: "barre-segments" },
      entrees.map((entree, index) =>
        element("span", {
          style: `width:${(entree.n / total) * 100}%;background:${teinte(index)}`,
          title: `${libelle(entree)} : ${entree.n}`,
        }),
      ),
    ),

    element(
      "div",
      { class: "legende" },
      entrees.map((entree, index) =>
        element("span", {}, [
          element("span", { class: "pastille-couleur", style: `background:${teinte(index)}` }),
          `${libelle(entree)} ${entree.n}`,
        ]),
      ),
    ),
  ]);
}

/**
 * Gestion des types d'objets.
 *
 * Les types integres sont livres avec l'application : leur libelle et leurs
 * reglages restent modifiables, mais leur cle et leur existence ne le sont pas,
 * parce que le reste du catalogue s'appuie dessus. Les types ajoutes ici se
 * suppriment, tant qu'aucun item ne les utilise.
 */
async function blocTypes(rafraichir) {
  const { types } = await api.types();

  const selecteur = (valeurs, courant, surChoix) =>
    element(
      "select",
      { onchange: (evenement) => surChoix(evenement.target.value) },
      Object.entries(valeurs).map(([cle, texte]) =>
        element("option", { value: cle, texte, selected: courant === cle }),
      ),
    );

  const ligne = (type) =>
    element("div", { class: "ligne-type" }, [
      element("div", { style: "min-width:0" }, [
        element("div", { style: "font-size:13.5px;font-weight:500", texte: type.libelle }),
        element("code", { class: "mono", style: "font-size:11.5px;color:var(--app-faint)", texte: type.cle }),
      ]),
      selecteur(FAMILLES, type.famille, (v) =>
        api.modifierType(type.cle, { famille: v }).then(rafraichir),
      ),
      selecteur(UNITES, type.unite, (v) =>
        api.modifierType(type.cle, { unite: v }).then(rafraichir),
      ),
      selecteur(VERBES, type.verbe, (v) =>
        api.modifierType(type.cle, { verbe: v }).then(rafraichir),
      ),
      element("span", {
        class: "past",
        texte: `${type.nb_items} item${type.nb_items > 1 ? "s" : ""}`,
      }),
      type.integre
        ? element("span", { class: "past accent", texte: "Integre" })
        : element(
            "button",
            {
              class: "bouton petit danger",
              type: "button",
              onclick: async () => {
                try {
                  await api.supprimerType(type.cle);
                  notifier(`Type « ${type.libelle} » supprime.`, "succes");
                  rafraichir();
                } catch (erreur) {
                  notifier(erreur.message, "erreur");
                }
              },
            },
            [icone("minus"), "Supprimer"],
          ),
    ]);

  const champLibelle = element("input", { type: "text", placeholder: "Nom du nouveau type" });
  let famille = "video";
  let unite = "tome";
  let verbe = "vu";

  return element("div", { class: "carte" }, [
    element("p", {
      class: "compteur",
      style: "margin-bottom:10px",
      texte: "La famille decide des champs affiches dans une fiche, l'unite dit tome ou saison, le verbe dit vu, lu ou joue.",
    }),

    element("div", {}, types.map(ligne)),

    element("div", { style: "margin-top:16px" }, [
      element("div", { class: "etiquette-champ", texte: "Ajouter un type" }),
      element("div", { class: "rangee", style: "margin-top:7px;gap:8px" }, [
        element("div", { style: "flex:1 1 180px;min-width:0" }, [champLibelle]),
        selecteur(FAMILLES, famille, (v) => {
          famille = v;
        }),
        selecteur(UNITES, unite, (v) => {
          unite = v;
        }),
        selecteur(VERBES, verbe, (v) => {
          verbe = v;
        }),
        element(
          "button",
          {
            class: "bouton principal",
            type: "button",
            onclick: async () => {
              const libelle = champLibelle.value.trim();
              if (!libelle) {
                notifier("Renseignez un nom.", "erreur");
                return;
              }
              try {
                await api.creerType({ libelle, famille, unite, verbe });
                // Les libelles de toute l'interface viennent de cette table :
                // elle est rechargee avant de reafficher quoi que ce soit.
                await chargerTypes();
                notifier(`Type « ${libelle} » ajoute.`, "succes");
                rafraichir();
              } catch (erreur) {
                notifier(erreur.message, "erreur");
              }
            },
          },
          [icone("plus"), "Ajouter"],
        ),
      ]),
    ]),
  ]);
}

function ligneSource(nom, actif, description, libelleActif = "Active", libelleInactif = "Sans cle") {
  return element("div", { class: "ligne-sauvegarde", style: "margin-bottom:8px" }, [
    element("div", { style: "flex:1;min-width:0" }, [
      element("div", { style: "font-size:13.5px;font-weight:500", texte: nom }),
      element("div", { class: "compteur", texte: description }),
    ]),
    element("span", { class: actif ? "past ok" : "past warn" }, [
      icone(actif ? "check-circle" : "warning"),
      actif ? libelleActif : libelleInactif,
    ]),
  ]);
}

export async function afficher(racine) {
  const rafraichir = () => afficher(racine);
  vider(racine);

  racine.append(
    element("div", { class: "tete" }, [
      element("div", {}, [
        element("h1", { texte: "Outils" }),
        element("p", {
          class: "sous-titre",
          texte: "Statistiques, types d'objets, export et sauvegardes.",
        }),
      ]),
    ]),
  );

  const [stats, sante, sauvegardes] = await Promise.all([
    api.stats(),
    api.sante(),
    api.sauvegardes(),
  ]);

  racine.append(
    element("div", { class: "chiffres" }, [
      chiffre(stats.total, "objets"),
      chiffre(stats.vus, "vus ou lus"),
      chiffre(stats.series, "collections"),
      chiffre(stats.personnes, "personnes"),
      chiffre(stats.avec_jaquette, "avec jaquette"),
      chiffre(stats.pretes, "pretes"),
    ]),

    titreSection("Repartition"),
    repartition("Par type", stats.par_type, (entree) => libelleType(entree.type)),
    repartition("Par support", stats.par_support, (entree) => libelleSupport(entree.support)),

    titreSection("Types d'objets"),
    await blocTypes(rafraichir),

    titreSection("Partage"),
    element("div", { class: "carte" }, [
      element("p", { style: "font-size:13px" }, [
        "Une page unique, autonome, a envoyer ou a deposer sur un hebergement statique. Elle contient les jaquettes reduites, la recherche et les filtres, et ne donne aucun acces a la base. Emplacement, prets, suivi de lecture et notes personnelles en sont exclus.",
      ]),
      element(
        "button",
        { class: "bouton principal", style: "margin-top:12px", type: "button", onclick: ouvrirPartage },
        [icone("users-three"), "Preparer une page de partage"],
      ),
    ]),

    titreSection("Export"),
    element("div", { class: "carte" }, [
      element("p", { style: "font-size:13px" }, [
        "Le fichier utilise le point-virgule comme separateur et commence par un marqueur UTF-8, pour s'ouvrir correctement dans un tableur en configuration francaise.",
      ]),
      element("a", { class: "bouton principal", style: "margin-top:12px", href: "/api/export.csv" }, [
        icone("download-simple"),
        "Telecharger le CSV",
      ]),
    ]),

    titreSection("Sauvegardes"),
    element("div", { class: "carte" }, [
      element("p", { style: "font-size:13px" }, [
        "La copie est prise avec la fonction de sauvegarde de SQLite, et non par une simple copie de fichier : elle reste coherente meme si l'application ecrit au meme moment.",
      ]),
      element("p", { class: "compteur", style: "margin-top:6px" }, [
        element("span", { class: "mono", texte: sauvegardes.dossier }),
      ]),
      element("div", { class: "rangee", style: "margin-top:12px" }, [
        element(
          "button",
          {
            class: "bouton principal",
            type: "button",
            onclick: async (evenement) => {
              const bouton = evenement.currentTarget;
              bouton.disabled = true;
              try {
                const resultat = await api.sauvegarder();
                notifier(
                  `Sauvegarde creee : ${resultat.sauvegarde.nom} (${octetsLisibles(resultat.sauvegarde.octets)})`,
                  "succes",
                );
                rafraichir();
              } catch (erreur) {
                notifier(erreur.message, "erreur");
                bouton.disabled = false;
              }
            },
          },
          [icone("floppy-disk"), "Sauvegarder maintenant"],
        ),
      ]),

      sauvegardes.sauvegardes.length > 0
        ? element(
            "div",
            { style: "margin-top:14px;display:flex;flex-direction:column;gap:7px" },
            sauvegardes.sauvegardes.slice(0, 8).map((sauvegarde) =>
              element("div", { class: "ligne-sauvegarde" }, [
                icone("database"),
                element("span", { class: "mono", style: "flex:1;min-width:0", texte: sauvegarde.nom }),
                element("span", { class: "compteur", texte: octetsLisibles(sauvegarde.octets) }),
                element("span", { class: "compteur", texte: dateLisible(sauvegarde.date) }),
              ]),
            ),
          )
        : element("p", { class: "compteur", style: "margin-top:12px", texte: "Aucune sauvegarde pour l'instant." }),
    ]),

    titreSection("Sources de metadonnees"),
    element("div", { class: "carte" }, [
      ligneSource("BnF, catalogue general", true, "Resout un code-barres en titre. Aucune cle necessaire."),
      ligneSource(
        "SUDOC",
        sante.sources.sudoc,
        "Second depot francophone : les bibliotheques universitaires. Comble les trous du depot legal.",
      ),
      ligneSource(
        "TMDB",
        sante.sources.tmdb,
        sante.sources.tmdb
          ? "Jaquettes, casting et resumes des films et series."
          : "Cle absente : renseignez TMDB_API_KEY dans le fichier .env.",
      ),
      ligneSource(
        "Google Books",
        sante.sources.google_books,
        sante.sources.google_books
          ? "Couvertures et resumes des BD, mangas et artbooks."
          : "Sans cle, le quota est compte par adresse IP et sature vite en traitement par lot.",
        "Avec cle",
      ),
      ligneSource("Open Library", true, "Recours pour les couvertures que Google Books ignore."),
      ligneSource(
        "RAWG",
        sante.sources.rawg,
        sante.sources.rawg
          ? "Jaquettes, annee et plateformes des jeux video."
          : "Sans cle : les jaquettes de jeux se rabattent sur Wikipedia, dont l API exclut les images non libres. Cle gratuite sur rawg.io/apidocs.",
        "Avec cle",
      ),
    ]),

    titreSection("Systeme"),
    element("div", { class: "carte" }, [
      element("div", { class: "fiche-infos" }, [
        element("div", {}, [
          element("div", { class: "etiquette-champ", texte: "Node" }),
          element("div", { class: "valeur", texte: sante.node }),
        ]),
        element("div", {}, [
          element("div", { class: "etiquette-champ", texte: "Objets en base" }),
          element("div", { class: "valeur", texte: String(sante.lignes?.items ?? stats.total) }),
        ]),
      ]),
      element("div", { style: "margin-top:14px" }, [
        element("div", { class: "etiquette-champ", texte: "Fichier de base" }),
        element("div", { class: "mono", style: "font-size:11.5px;word-break:break-all", texte: sante.base }),
      ]),
    ]),
  );
}
