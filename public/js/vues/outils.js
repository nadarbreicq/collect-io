// Outils : statistiques, export CSV, sauvegardes, etat des sources.

import { api } from "../api.js";

import {
  chargerTypes,
  dateLisible,
  element,
  libelleSupport,
  libelleType,
  notifier,
  octetsLisibles,
  vider,
} from "../ui.js";

const COULEURS = ["#4c6ef5", "#2f9e5f", "#c9721a", "#9b59b6", "#e0574a", "#3aa3b8", "#8d99a6"];

function chiffre(valeur, nom) {
  return element("div", { class: "chiffre" }, [
    element("div", { class: "chiffre-valeur", texte: String(valeur) }),
    element("div", { class: "chiffre-nom", texte: nom }),
  ]);
}

function repartition(titre, entrees, libelle) {
  const total = entrees.reduce((somme, entree) => somme + entree.n, 0);
  if (total === 0) return null;

  return element("div", { class: "carte", style: "margin-bottom:1rem" }, [
    element("strong", { texte: titre }),
    element(
      "div",
      { class: "barre-repartition" },
      entrees.map((entree, index) =>
        element("span", {
          style: `width:${(entree.n / total) * 100}%;background:${COULEURS[index % COULEURS.length]}`,
          title: `${libelle(entree)} : ${entree.n}`,
        }),
      ),
    ),
    element(
      "div",
      { class: "rangee" },
      entrees.map((entree, index) =>
        element("span", { class: "etiquette" }, [
          element("span", {
            style: `display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:.35rem;background:${COULEURS[index % COULEURS.length]}`,
          }),
          `${libelle(entree)} : ${entree.n}`,
        ]),
      ),
    ),
  ]);
}

export async function afficher(racine) {
  vider(racine).append(
    element("h1", { texte: "Outils" }),
    element("p", { class: "sous-titre", texte: "Statistiques, export et sauvegardes." }),
  );

  const rafraichir = () => afficher(racine);

  try {
    const [stats, sante, sauvegardes] = await Promise.all([
      api.stats(),
      api.sante(),
      api.sauvegardes(),
    ]);

    racine.append(
      element("div", { class: "chiffres" }, [
        chiffre(stats.total, "objets"),
        chiffre(stats.vus, "vus ou lus"),
        chiffre(stats.series, "series"),
        chiffre(stats.personnes, "personnes"),
        chiffre(stats.avec_jaquette, "avec jaquette"),
        chiffre(stats.pretes, "pretes"),
      ]),

      element("h2", { texte: "Repartition" }),
      repartition("Par type", stats.par_type, (entree) => libelleType(entree.type)),
      repartition("Par support", stats.par_support, (entree) => libelleSupport(entree.support)),

      element("h2", { texte: "Types d'objets" }),
      await blocTypes(rafraichir),

      element("h2", { texte: "Export" }),
      element("div", { class: "carte" }, [
        element("p", { style: "margin-top:0" }, [
          "Le fichier utilise le point-virgule comme separateur et commence par un marqueur UTF-8, pour s'ouvrir correctement dans un tableur en configuration francaise.",
        ]),
        element("a", { class: "etiquette accent", href: "/api/export.csv", texte: "Telecharger le CSV" }),
      ]),

      element("h2", { texte: "Sauvegardes" }),
      element("div", { class: "carte" }, [
        element("p", { style: "margin-top:0" }, [
          "La copie est prise avec la fonction de sauvegarde de SQLite, et non par une simple copie de fichier : elle reste coherente meme si l'application ecrit au meme moment.",
        ]),
        element("p", { class: "compteur", texte: `Dossier : ${sauvegardes.dossier}` }),
        element("div", { class: "rangee" }, [
          element("button", {
            class: "principal",
            texte: "Sauvegarder maintenant",
            onclick: async (evenement) => {
              evenement.target.disabled = true;
              try {
                const resultat = await api.sauvegarder();
                notifier(
                  `Sauvegarde creee : ${resultat.sauvegarde.nom} (${octetsLisibles(resultat.sauvegarde.octets)})`,
                  "succes",
                );
                rafraichir();
              } catch (erreur) {
                notifier(erreur.message, "erreur");
                evenement.target.disabled = false;
              }
            },
          }),
        ]),
        sauvegardes.sauvegardes.length > 0
          ? element(
              "div",
              { class: "liste", style: "margin-top:1rem" },
              sauvegardes.sauvegardes.slice(0, 8).map((sauvegarde) =>
                element("div", { class: "ligne" }, [
                  element("span", { class: "file-code", texte: sauvegarde.nom }),
                  element("span", { class: "ligne-meta pousse", texte: octetsLisibles(sauvegarde.octets) }),
                  element("span", { class: "ligne-meta", texte: dateLisible(sauvegarde.date) }),
                ]),
              ),
            )
          : element("p", { class: "compteur", texte: "Aucune sauvegarde pour l'instant." }),
      ]),

      element("h2", { texte: "Sources de metadonnees" }),
      element("div", { class: "liste" }, [
        element("div", { class: "ligne" }, [
          element("div", { style: "flex:1" }, [
            element("div", { class: "ligne-titre", texte: "BnF, catalogue general" }),
            element("div", {
              class: "ligne-meta",
              texte: "Resout un code-barres en titre. Aucune cle necessaire.",
            }),
          ]),
          element("span", { class: "etiquette succes", texte: "Active" }),
        ]),
        element("div", { class: "ligne" }, [
          element("div", { style: "flex:1" }, [
            element("div", { class: "ligne-titre", texte: "TMDB" }),
            element("div", {
              class: "ligne-meta",
              texte: sante.sources.tmdb
                ? "Jaquettes, casting et resumes des films et series."
                : "Cle absente : renseignez TMDB_API_KEY dans le fichier .env.",
            }),
          ]),
          element("span", {
            class: sante.sources.tmdb ? "etiquette succes" : "etiquette alerte",
            texte: sante.sources.tmdb ? "Active" : "Sans cle",
          }),
        ]),
        element("div", { class: "ligne" }, [
          element("div", { style: "flex:1" }, [
            element("div", { class: "ligne-titre", texte: "Google Books" }),
            element("div", {
              class: "ligne-meta",
              texte: sante.sources.google_books
                ? "Couvertures et resumes des BD, mangas et artbooks."
                : "Sans cle : le quota est compte par adresse IP et sature vite en traitement par lot.",
            }),
          ]),
          element("span", {
            class: sante.sources.google_books ? "etiquette succes" : "etiquette alerte",
            texte: sante.sources.google_books ? "Avec cle" : "Sans cle",
          }),
        ]),
      ]),

      element("h2", { texte: "Systeme" }),
      element("div", { class: "carte" }, [
        element("p", { class: "compteur", style: "margin:0", texte: `Node ${sante.node}` }),
        element("p", { class: "compteur", style: "margin:0", texte: `Base : ${sante.base}` }),
      ]),
    );
  } catch (erreur) {
    notifier(erreur.message, "erreur");
  }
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

  const FAMILLES = { video: "Video", papier: "Papier", autre: "Autre" };
  const UNITES = { tome: "Tome", saison: "Saison" };
  const VERBES = { vu: "Vu", lu: "Lu", joue: "Joue" };

  const selecteur = (valeurs, courant, surChoix) =>
    element(
      "select",
      { style: "width:auto", onchange: (evenement) => surChoix(evenement.target.value) },
      Object.entries(valeurs).map(([cle, texte]) =>
        element("option", { value: cle, texte, selected: courant === cle }),
      ),
    );

  const ligne = (type) =>
    element("div", { class: "ligne" }, [
      element("div", { style: "flex:1;min-width:8rem" }, [
        element("div", { class: "ligne-titre", texte: type.libelle }),
        element("div", { class: "ligne-meta file-code", texte: type.cle }),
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
        class: "etiquette",
        texte: `${type.nb_items} item${type.nb_items > 1 ? "s" : ""}`,
      }),
      type.integre
        ? element("span", { class: "etiquette", texte: "Integre" })
        : element("button", {
            class: "danger",
            texte: "Supprimer",
            onclick: async () => {
              try {
                await api.supprimerType(type.cle);
                notifier(`Type "${type.libelle}" supprime.`, "succes");
                rafraichir();
              } catch (erreur) {
                notifier(erreur.message, "erreur");
              }
            },
          }),
    ]);

  const champLibelle = element("input", { type: "text", placeholder: "Nom du nouveau type" });
  let famille = "video";
  let unite = "tome";
  let verbe = "vu";

  return element("div", {}, [
    element("p", {
      class: "compteur",
      style: "margin-top:0",
      texte: "La famille decide des champs affiches dans une fiche, l'unite dit tome ou saison, le verbe dit vu, lu ou joue.",
    }),
    element("div", { class: "liste" }, types.map(ligne)),

    element("div", { class: "carte", style: "margin-top:1rem" }, [
      element("label", { texte: "Ajouter un type" }),
      element("div", { class: "rangee", style: "gap:.4rem" }, [
        element("div", { style: "flex:1;min-width:9rem" }, [champLibelle]),
        selecteur(FAMILLES, famille, (v) => {
          famille = v;
        }),
        selecteur(UNITES, unite, (v) => {
          unite = v;
        }),
        selecteur(VERBES, verbe, (v) => {
          verbe = v;
        }),
        element("button", {
          class: "principal",
          texte: "Ajouter",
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
              notifier(`Type "${libelle}" ajoute.`, "succes");
              rafraichir();
            } catch (erreur) {
              notifier(erreur.message, "erreur");
            }
          },
        }),
      ]),
    ]),
  ]);
}
