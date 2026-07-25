// Extraction de valeurs dans un XML simple et plat.
//
// Les reponses de la BnF suivent le schema Dublin Core : une liste de balises
// sans imbrication, du type <dc:title>...</dc:title>. Un analyseur XML complet
// serait une dependance de plus pour un besoin que quelques expressions
// regulieres couvrent sans risque.
//
// A remplacer par une vraie bibliotheque le jour ou l'on devrait lire un XML
// reellement imbrique.

const ENTITES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#39;": "'",
};

/** Remplace les entites XML par les caracteres correspondants. */
export function decoder(texte) {
  return texte
    .replace(/&(amp|lt|gt|quot|apos|#39);/g, (entite) => ENTITES[entite] ?? entite)
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .trim();
}

/** Toutes les valeurs de la balise demandee, dans l'ordre du document. */
export function extraireTout(xml, balise) {
  const motif = new RegExp(`<${balise}(?:\\s[^>]*)?>([\\s\\S]*?)</${balise}>`, "g");
  return [...xml.matchAll(motif)].map((trouve) => decoder(trouve[1]));
}

/** La premiere valeur de la balise demandee, ou undefined. */
export function extraire(xml, balise) {
  return extraireTout(xml, balise)[0];
}

/** Decoupe le document en blocs correspondant a une balise repetee. */
export function extraireBlocs(xml, balise) {
  const motif = new RegExp(`<${balise}(?:\\s[^>]*)?>([\\s\\S]*?)</${balise}>`, "g");
  return [...xml.matchAll(motif)].map((trouve) => trouve[1]);
}
