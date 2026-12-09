// Catalogue general de la BnF, API SRU.
//
// C'est le maillon indispensable de la chaine : un code-barres EAN identifie une
// EDITION COMMERCIALE, alors que TMDB ne connait que des OEUVRES et n'offre
// aucune recherche par code-barres. Le depot legal, lui, enregistre les
// videogrammes et les livres commercialises en France avec leur EAN.
//
// Gratuite, sans cle, sans inscription. Couverture excellente sur les editions
// francaises, nulle sur les imports : l'appelant doit toujours prevoir le cas
// ou aucune notice ne repond.

import { estIsbn, estValide, normaliser } from "./codes.js";
import { decoder, extraire, extraireBlocs, extraireTout } from "./xml.js";
import { lireNotice as lireUnimarc } from "./unimarc.js";

const RACINE = "http://catalogue.bnf.fr/api/SRU";
const DELAI_MS = 12000;

async function interroger(requete, nombre = 5) {
  const url = new URL(RACINE);
  url.searchParams.set("version", "1.2");
  url.searchParams.set("operation", "searchRetrieve");
  url.searchParams.set("query", requete);
  url.searchParams.set("recordSchema", "dublincore");
  url.searchParams.set("maximumRecords", String(nombre));

  const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });
  if (!reponse.ok) {
    throw new Error(`BnF a repondu ${reponse.status}`);
  }
  return reponse.text();
}

// La BnF ecrit les noms sous la forme "Penna, Joe (1987-....). Realisateur".
// TMDB ecrit "Joe Penna". Sans ce nettoyage, la meme personne existerait en
// double dans la base et un clic sur son nom ne ramenerait que la moitie de
// ses films.
export function nettoyerNom(brut) {
  let nom = String(brut ?? "")
    .replace(/\([^)]*\)/g, "")        // dates de naissance et de mort
    .replace(/\.\s*[^.]*$/, "")        // fonction finale : ". Realisateur"
    .trim()
    .replace(/[.,;]+$/, "")
    .trim();

  // "Penna, Joe" devient "Joe Penna"
  const inverse = nom.match(/^([^,]+),\s*(.+)$/);
  if (inverse) {
    nom = `${inverse[2].trim()} ${inverse[1].trim()}`;
  }
  return nom.replace(/\s+/g, " ").trim();
}

// La fonction exercee est indiquee en fin de chaine, apres le nom.
// Attention aux radicaux : "Scenariste" ne contient pas "scenario".
const FONCTIONS = [
  [/r[ée]alisat/i, "realisateur"],
  [/sc[ée]nar/i, "scenariste"],
  [/dessin/i, "dessinateur"],
  [/compos/i, "compositeur"],
  [/act(eur|rice)|interpr[ée]t/i, "acteur"],
  [/auteur|[ée]crivain/i, "auteur"],
];

export function deduireRole(brut, roleParDefaut) {
  for (const [motif, role] of FONCTIONS) {
    if (motif.test(brut)) return role;
  }
  return roleParDefaut;
}

/** Extrait l'annee d'une chaine libre ("2019", "DL 2019", "cop. 2018"). */
function extraireAnnee(texte) {
  const trouve = String(texte ?? "").match(/(1[89]\d{2}|20\d{2})/);
  return trouve ? Number(trouve[1]) : null;
}

// Mots qui, juste avant un nombre final, signalent une plage et non un tome :
// "Tomes 1 a 5", "Tomes 8 et 9" designent un coffret, dont le titre doit rester
// entier.
const LIAISONS = new Set(["a", "à", "et", "ou", "au", "-", "&", "/", ",", "+"]);

/**
 * Separe le numero de tome du titre.
 *
 * La BnF ecrit le tome a la fin du titre : "Ryle & Louis. 01". Le piege est
 * qu'un titre peut legitimement finir par un nombre sans que ce soit un tome :
 * "Aquablue : l'integrale. Tomes 1 a 5". Accepter un simple espace avant le
 * nombre coupait ces titres en "Aquablue : l'integrale. Tomes 1 a".
 *
 * Deux garde-fous : le nombre doit etre introduit par un point ou par un mot de
 * tomaison explicite, et le texte qui precede ne doit pas se terminer par un mot
 * de liaison.
 */
export function separerTome(titreBrut) {
  const marque =
    titreBrut.match(/[.,]?\s*(?:tomes?|t\.|vol\.?|volumes?)\s*(\d{1,3})\s*$/i) ??
    titreBrut.match(/\.\s*(\d{1,3})\s*$/);

  if (!marque) return { titre: titreBrut, tome: null };

  const avant = titreBrut.slice(0, marque.index);
  const dernierMot = avant.trim().split(/\s+/).pop()?.toLowerCase();
  if (dernierMot && LIAISONS.has(dernierMot)) {
    return { titre: titreBrut, tome: null };
  }

  return {
    titre: avant.replace(/[.,;:\s]+$/, "").trim() || titreBrut,
    tome: Number(marque[1]),
  };
}

function lireNotice(bloc, estLivre) {
  // La BnF colle la mention de responsabilite au titre :
  // "Arctic / Joe Penna, real., scenario ; Mads Mikkelsen, act."
  const titreBrut = (extraire(bloc, "dc:title") ?? "").split(" / ")[0].trim();

  const { titre, tome } = separerTome(titreBrut);

  // dc:creator porte le responsable principal, dc:contributor les autres.
  // Quand la fonction n'est pas precisee, cette distinction est le meilleur
  // indice disponible : inutile d'affirmer "realisateur" pour un simple
  // contributeur.
  const principaux = extraireTout(bloc, "dc:creator").map((brut) => ({
    brut,
    defaut: estLivre ? "auteur" : "realisateur",
  }));
  const secondaires = extraireTout(bloc, "dc:contributor").map((brut) => ({
    brut,
    defaut: estLivre ? "auteur" : "acteur",
  }));

  const vus = new Set();
  const intervenants = [];
  for (const { brut, defaut } of [...principaux, ...secondaires]) {
    const nom = nettoyerNom(brut);
    const role = deduireRole(brut, defaut);
    const cle = `${nom}|${role}`;
    if (nom.length > 1 && !vus.has(cle)) {
      vus.add(cle);
      intervenants.push({ nom, role });
    }
  }

  const types = extraireTout(bloc, "dc:type").join(" ").toLowerCase();

  return {
    titre,
    tome,
    annee: extraireAnnee(extraire(bloc, "dc:date")),
    editeur:
      (extraire(bloc, "dc:publisher") ?? "").replace(/\s*\([^)]*\)\s*$/, "").trim() || null,
    intervenants,
    estVideo: /image anim|vid[ée]o|moving image/.test(types),
    source: "bnf",
  };
}

/**
 * Cherche une notice par code-barres.
 * Retourne null si le code est invalide ou inconnu de la BnF, ce qui est
 * frequent sur les imports et les editions anciennes.
 */
export async function chercherParCode(code) {
  const propre = normaliser(code);
  if (!estValide(propre)) return null;

  const livre = estIsbn(propre);
  const xml = await interroger(`${livre ? "bib.isbn" : "bib.ean"} all "${propre}"`, 1);

  const nombre = Number(extraire(xml, "srw:numberOfRecords") ?? 0);
  if (nombre === 0) return null;

  const blocs = extraireBlocs(xml, "srw:record");
  if (blocs.length === 0) return null;

  return { ...lireNotice(blocs[0], livre), code: propre, estLivre: livre };
}

/**
 * Recherche par titre, quand le code-barres ne donne rien.
 *
 * Interroge en UNIMARC et non en Dublin Core, pour une raison precise : le
 * Dublin Core n'expose pas le code-barres, alors que la zone 073 le porte.
 *
 * Or c'est justement lui qui compte ici. Une recherche sur "Gladiator" remonte
 * huit editions differentes ; seul l'EAN affiche a cote permet de reconnaitre
 * celle qu'on a en main. C'est ce qui transforme un repli approximatif en
 * identification certaine.
 */
export async function chercherParTitre(titre, estLivre = false) {
  if (!titre || titre.trim().length < 2) return [];

  const url = new URL(RACINE);
  url.searchParams.set("version", "1.2");
  url.searchParams.set("operation", "searchRetrieve");
  url.searchParams.set("query", `bib.title all "${titre.replace(/"/g, "")}"`);
  url.searchParams.set("recordSchema", "unimarcxchange");
  url.searchParams.set("maximumRecords", "12");

  const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });
  if (!reponse.ok) throw new Error(`BnF a repondu ${reponse.status}`);

  return extraireBlocs(await reponse.text(), "srw:record").map((bloc) => {
    const notice = lireUnimarc(bloc, { estLivre, source: "bnf", separerTome });
    // L'annee arrive brute du catalogue : "cop. 2008", "[2006]", "2008-2009".
    return { ...notice, annee: extraireAnnee(notice.annee) };
  });
}


