// Lecture d'une notice UNIMARC.
//
// UNIMARC est le format de catalogage des bibliotheques francophones. La BnF et
// le SUDOC le servent tous deux, aux memes zones et avec les memes codes de
// fonction ; seul le prefixe d'espace de noms differe -- `mxc:datafield` chez la
// BnF, `datafield` tout court au SUDOC. Les expressions ci-dessous le rendent
// donc facultatif, ce qui permet a deux fournisseurs de partager un seul
// lecteur.
//
// Ce module ne connait aucun fournisseur : il lit un format. C'est ce qui rend
// l'ajout d'un troisieme catalogue UNIMARC presque gratuit.

import { decoder } from "./xml.js";

/** Zone et sous-champ, par exemple 200$a pour le titre. */
export function sousChamp(bloc, zone, code) {
  const champ = bloc.match(
    new RegExp(`<(?:\\w+:)?datafield tag="${zone}"[^>]*>([\\s\\S]*?)</(?:\\w+:)?datafield>`),
  );
  if (!champ) return null;
  const valeur = champ[1].match(
    new RegExp(`<(?:\\w+:)?subfield code="${code}">([\\s\\S]*?)</(?:\\w+:)?subfield>`),
  );
  return valeur ? decoder(valeur[1]) : null;
}

/** Toutes les occurrences d'une zone repetable, avec leurs sous-champs. */
export function zonesRepetees(bloc, zones) {
  const motif = new RegExp(
    `<(?:\\w+:)?datafield tag="(${zones.join("|")})"[^>]*>([\\s\\S]*?)</(?:\\w+:)?datafield>`,
    "g",
  );
  return [...bloc.matchAll(motif)].map((trouve) => trouve[2]);
}

/** La zone existe-t-elle dans la notice ? */
export const zonePresente = (bloc, zone) =>
  new RegExp(`<(?:\\w+:)?datafield tag="${zone}"`).test(bloc);

const valeurSousChamp = (champ, code) =>
  champ.match(new RegExp(`<(?:\\w+:)?subfield code="${code}">([\\s\\S]*?)</(?:\\w+:)?subfield>`));

const toutesValeurs = (champ, code) => [
  ...champ.matchAll(new RegExp(`<(?:\\w+:)?subfield code="${code}">([\\s\\S]*?)</(?:\\w+:)?subfield>`, "g")),
];

// Codes de fonction UNIMARC, releves sur des notices reelles plutot que devines :
// sur "Le fabuleux destin d'Amelie Poulain", Audrey Tautou porte 005, Yann
// Tiersen 230, Jean-Pierre Jeunet 300 et 690, Guillaume Laurant 690.
export const CODES_FONCTION = {
  "005": "acteur",
  "230": "compositeur",
  "300": "realisateur",
  "690": "scenariste",
  "070": "auteur",
  "440": "dessinateur",
  "590": "scenariste",
  "010": "auteur",
};

/** Les personnes creditees, dedupliquees par couple nom + role. */
export function lireIntervenants(bloc, estLivre) {
  const intervenants = [];
  const vus = new Set();

  for (const champ of zonesRepetees(bloc, ["700", "701", "702", "710", "711", "712"])) {
    const nom = valeurSousChamp(champ, "a");
    const prenom = valeurSousChamp(champ, "b");
    if (!nom) continue;

    const complet = [prenom && decoder(prenom[1]), decoder(nom[1])].filter(Boolean).join(" ").trim();
    if (complet.length <= 1) continue;

    // Une personne peut porter plusieurs codes de fonction, et c'est une
    // information, pas une redondance : Jean-Pierre Jeunet est credite 300 et
    // 690 sur Amelie Poulain, parce qu'il en est bien le realisateur ET le
    // co-scenariste. Chaque code connu donne donc une ligne.
    const roles = toutesValeurs(champ, "4")
      .map((trouve) => CODES_FONCTION[trouve[1].trim()])
      .filter(Boolean);

    for (const role of roles.length > 0 ? roles : [estLivre ? "auteur" : "acteur"]) {
      const cle = `${complet}|${role}`;
      if (!vus.has(cle)) {
        vus.add(cle);
        intervenants.push({ nom: complet, role });
      }
    }
  }

  return intervenants;
}

/**
 * Notice complete, dans la forme attendue par la chaine de resolution.
 *
 * `separerTome` est passe en argument plutot qu'importe : il vit dans le module
 * de la BnF avec les cas qui l'ont fait naitre, et l'importer ici creerait un
 * cycle entre les deux modules.
 */
export function lireNotice(bloc, { estLivre, source, separerTome }) {
  const titreBrut = sousChamp(bloc, "200", "a") ?? "";
  const { titre, tome } = separerTome(titreBrut);

  return {
    titre,
    tome,
    annee: sousChamp(bloc, "210", "d") ?? sousChamp(bloc, "214", "d"),
    editeur: sousChamp(bloc, "210", "c") ?? sousChamp(bloc, "214", "c"),
    // Le code-barres, absent du Dublin Core, qui distingue les editions.
    ean: sousChamp(bloc, "073", "a"),
    intervenants: lireIntervenants(bloc, estLivre),
    // La zone 115 n'existe que sur les videogrammes. Sans ce marqueur, une
    // recherche de film remontait "Le fabuleux ALBUM d'Amelie Poulain", qui
    // est un livre : ces catalogues indexent tous leurs documents ensemble.
    estVideo: zonePresente(bloc, "115"),
    source,
  };
}
