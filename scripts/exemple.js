// Genere une base d'exemple peuplee, entierement fictive.
//
// Pourquoi un script plutot qu'un fichier .db livre dans le depot :
//
//   1. Le .gitignore refuse tout fichier *.db, et c'est une bonne regle : un
//      binaire dans Git ne se relit pas, ne se compare pas, et grossit a chaque
//      version. Un generateur, lui, se lit et se verifie.
//   2. Un fichier binaire pourrait contenir n'importe quoi sans qu'on le voie,
//      y compris des donnees reelles copiees par megarde. Ici, tout ce qui
//      finit dans la base est visible dans ce fichier.
//
// Les oeuvres sont inventees. Aucun titre, aucune personne et aucune jaquette
// ne correspond a quoi que ce soit d'existant : cela evite toute question de
// droits sur un depot public, et rend evident qu'il s'agit d'un jeu d'essai.
//
// Usage :
//
//     npm run exemple                       -> ../data/catalogue-exemple.db
//     npm run exemple -- /tmp/demo.db       -> chemin choisi
//     npm run exemple -- --force            -> ecrase une base d'exemple existante
//
// Puis, pour lancer l'application dessus sans toucher a la vraie base :
//
//     DB_PATH=../data/catalogue-exemple.db npm start

import Database from "better-sqlite3";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ICI = dirname(fileURLToPath(import.meta.url));
const RACINE = resolve(ICI, "..");

const arguments_ = process.argv.slice(2);
const force = arguments_.includes("--force");
const chemin = resolve(
  arguments_.find((valeur) => !valeur.startsWith("--")) ??
    resolve(RACINE, "../data/catalogue-exemple.db"),
);

// --------------------------------------------------------------------------
// Garde-fous
// --------------------------------------------------------------------------

// Le nom par defaut de la vraie base. Ecraser un catalogue reel par des donnees
// d'exemple serait irrattrapable : la verification vaut la ligne qu'elle coute.
if (/(^|\/)catalogue\.db$/.test(chemin)) {
  console.error(
    "Refus : ce chemin est celui de la base reelle.\n" +
      "Choisissez un autre fichier, par exemple catalogue-exemple.db.",
  );
  process.exit(1);
}

if (existsSync(chemin) && !force) {
  console.error(
    `Refus : ${chemin} existe deja.\n` +
      "Relancez avec --force pour l'ecraser, ou donnez un autre chemin.",
  );
  process.exit(1);
}

// --------------------------------------------------------------------------
// Jaquettes generees
// --------------------------------------------------------------------------

/** Echappe le texte insere dans le SVG : un titre peut contenir & ou une apostrophe. */
function echapper(texte) {
  return String(texte)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Teinte stable deduite du titre : deux lancements donnent les memes couleurs. */
function teinte(texte) {
  let somme = 0;
  for (const caractere of texte) somme = (somme * 31 + caractere.codePointAt(0)) % 360;
  return somme;
}

/** Coupe un titre en lignes courtes, sans casser les mots. */
function enLignes(titre, largeur = 15) {
  const lignes = [];
  let courante = "";

  for (const mot of titre.split(" ")) {
    if (courante && (courante + " " + mot).length > largeur) {
      lignes.push(courante);
      courante = mot;
    } else {
      courante = courante ? courante + " " + mot : mot;
    }
  }
  if (courante) lignes.push(courante);
  return lignes.slice(0, 5);
}

/**
 * Fabrique une jaquette en SVG.
 *
 * Le SVG est choisi pour trois raisons : il ne demande aucune dependance de
 * generation d'image, il pese quelques centaines d'octets la ou un JPEG en
 * peserait cinquante mille, et il reste net a toutes les tailles.
 */
function jaquette(titre, mention) {
  const base = teinte(titre);
  const lignes = enLignes(titre);
  const depart = 150 - (lignes.length - 1) * 16;

  const texte = lignes
    .map(
      (ligne, rang) =>
        `<text x="100" y="${depart + rang * 32}" text-anchor="middle" ` +
        `font-family="Georgia, serif" font-size="21" fill="#fff">${echapper(ligne)}</text>`,
    )
    .join("");

  const bas = mention
    ? `<text x="100" y="272" text-anchor="middle" font-family="Helvetica, sans-serif" ` +
      `font-size="15" fill="#fff" opacity=".75">${echapper(mention)}</text>`
    : "";

  return {
    donnees: Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300" width="200" height="300">` +
        `<defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0" stop-color="hsl(${base},45%,38%)"/>` +
        `<stop offset="1" stop-color="hsl(${(base + 40) % 360},50%,20%)"/>` +
        `</linearGradient></defs>` +
        `<rect width="200" height="300" fill="url(#f)"/>` +
        `<rect x="12" y="12" width="176" height="276" fill="none" stroke="#fff" ` +
        `stroke-opacity=".28"/>` +
        texte +
        bas +
        `</svg>`,
      "utf8",
    ),
    mime: "image/svg+xml",
  };
}

// --------------------------------------------------------------------------
// Donnees fictives
// --------------------------------------------------------------------------

const SERIES = [
  // Trou au milieu ET manques apres le dernier tome possede : les deux cas de
  // detection sont representes.
  { nom: "Les Carnets d'Ambre", type: "bd", nb_tomes_total: 7, terminee: 0 },
  // Serie complete : la vignette doit porter la pastille "Complete".
  { nom: "Brumes de Kerandel", type: "bd", nb_tomes_total: 2, terminee: 1 },
  { nom: "Sabre et Papier", type: "manga", nb_tomes_total: 12, terminee: 0 },
  { nom: "Nocturne City", type: "comics", nb_tomes_total: null, terminee: 0 },
  // Type laisse a null : la serie prend celui de ses items, ici des saisons.
  { nom: "Les Veilleurs de Brume", type: null, nb_tomes_total: 5, terminee: 0 },
];

const ITEMS = [
  // --- Films -------------------------------------------------------------
  {
    type: "film",
    titre: "Le Dernier Phare",
    annee_oeuvre: 2019,
    annee_edition: 2020,
    editeur: "Ourse Polaire",
    duree_min: 118,
    genres: ["Drame", "Huis clos"],
    resume:
      "Un gardien de phare recoit la visite d'une inconnue le soir ou la tempete coupe la seule route de l'ile.",
    supports: [["bluray", 1]],
    vu: 1,
    vu_le: "2025-11-02",
    emplacement: "Salon, etagere haute",
    gens: [
      ["Camille Vasseur", "realisateur"],
      ["Tobias Merle", "acteur", "Le gardien"],
      ["Ines Sabatier", "acteur", "L'inconnue"],
    ],
  },
  {
    type: "film",
    titre: "Sables Mouvants",
    annee_oeuvre: 2015,
    editeur: "Ourse Polaire",
    duree_min: 96,
    genres: ["Thriller"],
    resume: "Une geologue comprend trop tard pourquoi le village a ete construit si loin de la riviere.",
    supports: [["dvd", 1]],
    emplacement: "Salon, etagere haute",
    gens: [
      ["Camille Vasseur", "realisateur"],
      ["Noor Bellanger", "acteur", "Elsa"],
    ],
  },
  {
    type: "film",
    titre: "L'Heure Bleue",
    annee_oeuvre: 2021,
    annee_edition: 2022,
    editeur: "Studio Cadran",
    duree_min: 134,
    genres: ["Science-fiction"],
    resume: "Sur une planete en rotation lente, une equipe scientifique poursuit le crepuscule pendant onze ans.",
    supports: [["bluray4k", 1]],
    vu: 1,
    emplacement: "Salon, etagere haute",
    gens: [
      ["Yann Ferrandiz", "realisateur"],
      ["Ines Sabatier", "acteur", "Commandante Roche"],
      ["Helios Trente", "compositeur"],
    ],
  },
  {
    type: "film",
    titre: "Nord Magnetique",
    annee_oeuvre: 1994,
    annee_edition: 1996,
    editeur: "Videoclub Central",
    duree_min: 101,
    genres: ["Aventure"],
    // Une VHS, pour que le filtre par support ait un cas peu commun a montrer.
    supports: [["vhs", 1]],
    emplacement: "Cave, carton 3",
    notes: "Boitier abime, la cassette fonctionne encore.",
    gens: [["Marthe Levesque", "realisateur"]],
  },
  {
    type: "film",
    titre: "Le Bruit des Fougeres",
    annee_oeuvre: 2023,
    editeur: "Studio Cadran",
    duree_min: 89,
    genres: ["Documentaire", "Nature"],
    supports: [["bluray", 1]],
    prete_a: "Sacha",
    gens: [["Marthe Levesque", "realisateur"]],
  },
  // Deux exemplaires du meme film, volontairement : c'est un vrai doublon,
  // deux editions differentes que l'on garde toutes les deux.
  {
    type: "film",
    titre: "Correspondances",
    annee_oeuvre: 1998,
    annee_edition: 2001,
    ean: "3000000000017",
    editeur: "Ourse Polaire",
    duree_min: 112,
    doublon: "confirme",
    supports: [["dvd", 1]],
    vu: 1,
    emplacement: "Salon, etagere haute",
    gens: [["Yann Ferrandiz", "realisateur"]],
  },
  {
    type: "film",
    titre: "Correspondances",
    annee_oeuvre: 1998,
    annee_edition: 2016,
    ean: "3000000000024",
    editeur: "Ourse Polaire",
    duree_min: 112,
    doublon: "confirme",
    supports: [["bluray", 1]],
    notes: "Edition restauree, avec le commentaire du realisateur.",
    emplacement: "Salon, etagere haute",
    gens: [["Yann Ferrandiz", "realisateur"]],
  },
  {
    type: "film",
    titre: "La Fabrique des Marees",
    annee_oeuvre: 2012,
    editeur: "Studio Cadran",
    duree_min: 127,
    est_coffret: 1,
    contenu: "Le film, un making-of de 52 min, un livret de 40 pages",
    // Coffret mixte : la somme des quantites donne le nombre d'elements.
    supports: [
      ["dvd", 2],
      ["bluray", 1],
    ],
    emplacement: "Salon, etagere haute",
    gens: [["Camille Vasseur", "realisateur"]],
  },

  // --- Serie televisee ----------------------------------------------------
  {
    type: "serie",
    serie: "Les Veilleurs de Brume",
    titre: "Les Veilleurs de Brume",
    tome: 1,
    annee_oeuvre: 2017,
    editeur: "Studio Cadran",
    genres: ["Policier"],
    resume: "Dans une vallee ou le brouillard ne se leve jamais avant midi, une brigade apprend a se fier a l'oreille.",
    supports: [["dvd", 4]],
    vu: 1,
    emplacement: "Salon, etagere basse",
    gens: [["Noor Bellanger", "acteur", "Capitaine Vidal"]],
  },
  {
    type: "serie",
    serie: "Les Veilleurs de Brume",
    titre: "Les Veilleurs de Brume",
    tome: 2,
    annee_oeuvre: 2018,
    editeur: "Studio Cadran",
    supports: [["dvd", 4]],
    vu: 1,
    emplacement: "Salon, etagere basse",
    gens: [["Noor Bellanger", "acteur", "Capitaine Vidal"]],
  },
  {
    type: "serie",
    serie: "Les Veilleurs de Brume",
    titre: "Les Veilleurs de Brume",
    tome: 3,
    annee_oeuvre: 2020,
    editeur: "Studio Cadran",
    supports: [["bluray", 3]],
    emplacement: "Salon, etagere basse",
    gens: [["Noor Bellanger", "acteur", "Capitaine Vidal"]],
  },

  // --- Documentaire, concert, spectacle, jeu ------------------------------
  {
    type: "documentaire",
    titre: "Chroniques du Littoral",
    annee_oeuvre: 2016,
    editeur: "Cartographie Lente",
    duree_min: 208,
    genres: ["Nature"],
    supports: [["dvd", 2]],
    emplacement: "Bureau",
  },
  {
    type: "concert",
    titre: "Fanfare Orageuse au Grand Theatre",
    annee_oeuvre: 2014,
    editeur: "Disques du Beffroi",
    duree_min: 143,
    supports: [
      ["dvd", 1],
      ["cd", 2],
    ],
    vu: 1,
    emplacement: "Bureau",
    gens: [["Fanfare Orageuse", "interprete"]],
  },
  {
    type: "spectacle",
    titre: "Un Soir Sans Rideau",
    annee_oeuvre: 2009,
    editeur: "Disques du Beffroi",
    duree_min: 97,
    supports: [["dvd", 1]],
    emplacement: "Bureau",
    gens: [["Tobias Merle", "interprete"]],
  },
  {
    type: "jeu",
    titre: "Vallee des Lucioles",
    annee_oeuvre: 2022,
    editeur: "Atelier Grenat",
    genres: ["Aventure", "Contemplatif"],
    resume: "Un ete entier pour cartographier une vallee, sans autre contrainte que la tombee de la nuit.",
    supports: [["dvd", 1]],
    vu: 1,
    emplacement: "Bureau",
  },

  // --- BD : Les Carnets d'Ambre, tomes 1, 2, 3 et 5 sur 7 -----------------
  ...[
    [1, "La Falaise Creuse", 2014],
    [2, "Le Marche aux Cendres", 2015],
    [3, "Sous la Glace", 2017],
    [5, "Le Nom des Vents", 2021],
  ].map(([tome, titre, annee]) => ({
    type: "bd",
    serie: "Les Carnets d'Ambre",
    titre,
    tome,
    annee_oeuvre: annee,
    editeur: "Editions du Cormoran",
    nb_pages: 54,
    supports: [["papier", 1]],
    vu: tome <= 3 ? 1 : 0,
    emplacement: "Bibliotheque, rayon 2",
    gens: [
      ["Solene Arquier", "scenariste"],
      ["Bastien Rouve", "dessinateur"],
    ],
  })),

  // --- BD complete --------------------------------------------------------
  ...[
    [1, "Le Port Enseveli", 2019],
    [2, "La Derniere Maree", 2021],
  ].map(([tome, titre, annee]) => ({
    type: "bd",
    serie: "Brumes de Kerandel",
    titre,
    tome,
    annee_oeuvre: annee,
    editeur: "Editions du Cormoran",
    nb_pages: 62,
    supports: [["papier", 1]],
    vu: 1,
    emplacement: "Bibliotheque, rayon 2",
    gens: [["Solene Arquier", "auteur"]],
  })),

  // --- Manga : tomes 1, 2, 4, 5, 7, 8 sur 12 ------------------------------
  ...[1, 2, 4, 5, 7, 8].map((tome) => ({
    type: "manga",
    serie: "Sabre et Papier",
    titre: `Sabre et Papier`,
    tome,
    annee_oeuvre: 2016 + Math.floor(tome / 3),
    editeur: "Encre Nomade",
    nb_pages: 192,
    supports: [["papier", 1]],
    vu: tome <= 5 ? 1 : 0,
    emplacement: "Bibliotheque, rayon 3",
    gens: [["Rei Tanabe", "auteur"]],
  })),

  // --- Comics -------------------------------------------------------------
  ...[
    [1, "Sirenes de Beton", 2018],
    [2, "Le Douzieme Etage", 2020],
  ].map(([tome, titre, annee]) => ({
    type: "comics",
    serie: "Nocturne City",
    titre,
    tome,
    annee_oeuvre: annee,
    editeur: "Presses Meridiennes",
    nb_pages: 128,
    supports: [["papier", 1]],
    emplacement: "Bibliotheque, rayon 3",
    gens: [
      ["Deborah Klein", "scenariste"],
      ["Bastien Rouve", "dessinateur"],
    ],
  })),

  // --- Papier divers ------------------------------------------------------
  {
    type: "artbook",
    titre: "L'Art de Vallee des Lucioles",
    annee_oeuvre: 2023,
    editeur: "Atelier Grenat",
    nb_pages: 240,
    supports: [["papier", 1]],
    emplacement: "Bibliotheque, rayon 1",
  },
  {
    type: "livre",
    titre: "Le Grand Herbier Imaginaire",
    annee_oeuvre: 2011,
    editeur: "Presses Meridiennes",
    nb_pages: 384,
    resume: "Cent trente plantes qui n'existent pas, decrites avec le serieux d'une flore de terrain.",
    supports: [["papier", 1]],
    vu: 1,
    emplacement: "Bibliotheque, rayon 1",
    gens: [["Deborah Klein", "auteur"]],
  },
  {
    type: "livre",
    titre: "Manuel du Veilleur",
    annee_oeuvre: 2019,
    editeur: "Editions du Cormoran",
    nb_pages: 210,
    // Un livre accompagne d'un DVD : le cas mixte papier + video existe bien.
    supports: [
      ["papier", 1],
      ["dvd", 1],
    ],
    emplacement: "Bibliotheque, rayon 1",
  },
];

// --------------------------------------------------------------------------
// Ecriture
// --------------------------------------------------------------------------

// SQLite ecrit aussi -wal et -shm a cote du fichier : les retirer evite qu'une
// base ecrasee herite du journal de la precedente.
if (force) for (const suffixe of ["", "-wal", "-shm"]) rmSync(chemin + suffixe, { force: true });

mkdirSync(dirname(chemin), { recursive: true });

const db = new Database(chemin);
db.pragma("foreign_keys = ON");
db.exec(readFileSync(resolve(RACINE, "src/schema.sql"), "utf8"));

const insererSerie = db.prepare(
  "INSERT INTO series (nom, type, nb_tomes_total, terminee) VALUES (?, ?, ?, ?)",
);

const insererItem = db.prepare(`
  INSERT INTO items (
    type, titre, annee_oeuvre, annee_edition, ean, serie_id, tome,
    est_coffret, contenu, doublon, editeur, resume, duree_min, nb_pages,
    genres, jaquette, jaquette_mime, vu, vu_le, emplacement, prete_a, notes, source
  ) VALUES (
    @type, @titre, @annee_oeuvre, @annee_edition, @ean, @serie_id, @tome,
    @est_coffret, @contenu, @doublon, @editeur, @resume, @duree_min, @nb_pages,
    @genres, @jaquette, @jaquette_mime, @vu, @vu_le, @emplacement, @prete_a, @notes, 'exemple'
  )
`);

const insererSupport = db.prepare(
  "INSERT INTO item_supports (item_id, support, quantite) VALUES (?, ?, ?)",
);
const trouverPersonne = db.prepare("SELECT id FROM personnes WHERE nom = ?");
const insererPersonne = db.prepare("INSERT INTO personnes (nom) VALUES (?)");
const lierPersonne = db.prepare(
  "INSERT OR IGNORE INTO item_personnes (item_id, personne_id, role, personnage, ordre) VALUES (?, ?, ?, ?, ?)",
);

// Tout en une transaction : une base d'exemple a moitie ecrite serait pire
// qu'une absence de base, car elle passerait pour complete.
const peupler = db.transaction(() => {
  const identifiants = new Map();
  for (const serie of SERIES) {
    const resultat = insererSerie.run(serie.nom, serie.type, serie.nb_tomes_total, serie.terminee);
    identifiants.set(serie.nom, resultat.lastInsertRowid);
  }

  for (const item of ITEMS) {
    // La mention portee sur la jaquette : le numero de tome quand il existe,
    // l'annee sinon. C'est ce qui distingue deux volumes d'une meme serie.
    const mention = item.tome ? `Volume ${item.tome}` : (item.annee_oeuvre ?? null);
    const image = jaquette(item.tome ? `${item.serie ?? item.titre}` : item.titre, mention);

    const resultat = insererItem.run({
      type: item.type,
      titre: item.titre,
      annee_oeuvre: item.annee_oeuvre ?? null,
      annee_edition: item.annee_edition ?? null,
      ean: item.ean ?? null,
      serie_id: item.serie ? identifiants.get(item.serie) : null,
      tome: item.tome ?? null,
      est_coffret: item.est_coffret ?? 0,
      contenu: item.contenu ?? null,
      doublon: item.doublon ?? null,
      editeur: item.editeur ?? null,
      resume: item.resume ?? null,
      duree_min: item.duree_min ?? null,
      nb_pages: item.nb_pages ?? null,
      genres: item.genres ? JSON.stringify(item.genres) : null,
      jaquette: image.donnees,
      jaquette_mime: image.mime,
      vu: item.vu ?? 0,
      vu_le: item.vu_le ?? null,
      emplacement: item.emplacement ?? null,
      prete_a: item.prete_a ?? null,
      notes: item.notes ?? null,
    });

    const id = resultat.lastInsertRowid;

    for (const [support, quantite] of item.supports ?? []) {
      insererSupport.run(id, support, quantite);
    }

    let ordre = 0;
    for (const [nom, role, personnage] of item.gens ?? []) {
      const existante = trouverPersonne.get(nom);
      const personneId = existante ? existante.id : insererPersonne.run(nom).lastInsertRowid;
      lierPersonne.run(id, personneId, role, personnage ?? null, ordre++);
    }
  }
});

peupler();

const compte = (table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;

console.log(`Base d'exemple creee : ${chemin}`);
console.log(
  `  ${compte("items")} objets, ${compte("series")} collections, ` +
    `${compte("personnes")} personnes, ${compte("item_supports")} supports`,
);
console.log("");
console.log("Pour lancer l'application dessus, sans toucher a la base reelle :");
console.log(`  DB_PATH=${chemin} npm start`);

db.close();
