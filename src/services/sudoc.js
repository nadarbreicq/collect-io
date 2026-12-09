// SUDOC : catalogue collectif des bibliotheques de l'enseignement superieur.
//
// Second depot francophone, apres celui de la BnF. Il agrege les fonds d'environ
// trois mille etablissements, dont les departements de langues et de cinema
// achetent beaucoup d'audiovisuel : coffrets de series, integrales, editions de
// distributeurs que le depot legal a laissees passer.
//
// Ce n'est pas une redondance de la BnF, c'est un complement. Mesure sur des
// codes reels que la BnF ignore :
//
//     3322069909672  Friends, coffret Warner        BnF 0   SUDOC 1
//     3309450028006  Asterix et Cleopatre, DVD      BnF 0   SUDOC 1
//     9782800106878  une BD                         BnF 0   SUDOC 1
//
// Il sert le meme UNIMARC que la BnF, aux memes zones, ce qui permet de
// reutiliser le lecteur tel quel. Deux differences seulement : l'espace de noms
// XML n'a pas de prefixe, et l'index de recherche par code-barres s'appelle
// `num` la ou la BnF expose `bib.ean`.
//
// Comme la BnF, il ne fournit aucune jaquette : il identifie, il n'illustre pas.

import { extraireBlocs } from "./xml.js";
import { lireNotice } from "./unimarc.js";
import { separerTome } from "./bnf.js";

const RACINE = "https://www.sudoc.abes.fr/cbs/sru/";

// Plus genereux que pour une API commerciale : c'est un service public, dont
// les temps de reponse varient avec la charge universitaire.
const DELAI_MS = 12000;

async function interroger(requete, maximum) {
  const url = new URL(RACINE);
  url.searchParams.set("operation", "searchRetrieve");
  url.searchParams.set("version", "1.1");
  url.searchParams.set("recordSchema", "unimarc");
  url.searchParams.set("query", requete);
  url.searchParams.set("maximumRecords", String(maximum));

  const reponse = await fetch(url, { signal: AbortSignal.timeout(DELAI_MS) });
  if (!reponse.ok) throw new Error(`SUDOC a repondu ${reponse.status}`);

  return extraireBlocs(await reponse.text(), "record");
}

/**
 * Resout un code-barres ou un ISBN.
 *
 * L'index `num` couvre les numeros commerciaux, code-barres compris. Les index
 * `bar`, `ean` et `isb` ont ete essayes et ne rendent rien sur des codes dont
 * la notice existe pourtant : c'est bien `num` qu'il faut interroger.
 */
export async function chercherParCode(code, estLivre = false) {
  const propre = String(code).replace(/[^0-9X]/gi, "");
  if (!propre) return null;

  const blocs = await interroger(`num=${propre}`, 1);
  if (blocs.length === 0) return null;

  const notice = lireNotice(blocs[0], { estLivre, source: "sudoc", separerTome });
  if (!notice.titre) return null;

  return { ...notice, annee: extraireAnnee(notice.annee) };
}

/** Recherche par titre, en repli quand aucun code ne resout. */
export async function chercherParTitre(titre, estLivre = false) {
  if (!titre || titre.trim().length < 2) return [];

  const blocs = await interroger(`mti=${titre.replace(/[="]/g, " ").trim()}`, 12);
  return blocs
    .map((bloc) => lireNotice(bloc, { estLivre, source: "sudoc", separerTome }))
    .filter((notice) => notice.titre)
    .map((notice) => ({ ...notice, annee: extraireAnnee(notice.annee) }));
}

/**
 * Extrait une annee d'une mention d'edition.
 *
 * Les catalogues ecrivent "cop. 2008", "[2006]", "2008-2009" ou "DL 2010" : la
 * valeur brute n'est jamais un nombre.
 */
function extraireAnnee(texte) {
  const trouve = String(texte ?? "").match(/(1[5-9]\d{2}|20\d{2})/);
  return trouve ? Number(trouve[1]) : null;
}
