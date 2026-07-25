// Validation des codes-barres.
//
// Un lecteur USB peut mal lire une etiquette abimee, et une saisie au clavier
// peut deraper. Les codes EAN-13 et ISBN embarquent une cle de controle prevue
// exactement pour ca : le dernier chiffre est calcule a partir des precedents.
//
// Cette verification a aussi un effet inattendu mais necessaire ici : sans
// elle, un code degenere comme 0000000000000 est envoye tel quel a la BnF, dont
// l'index le traite comme un joker et renvoie des centaines de notices sans
// aucun rapport.

/** Retire tout ce qui n'est pas un chiffre ou le X final des ISBN-10. */
export function normaliser(code) {
  return String(code ?? "").replace(/[^0-9Xx]/g, "").toUpperCase();
}

/** Cle de controle EAN-13, utilisee aussi par les ISBN-13. */
function cleEan13(douzeChiffres) {
  let somme = 0;
  for (let i = 0; i < 12; i += 1) {
    somme += Number(douzeChiffres[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return (10 - (somme % 10)) % 10;
}

/** Cle de controle ISBN-10, ponderation decroissante modulo 11. */
function cleIsbn10(neufChiffres) {
  let somme = 0;
  for (let i = 0; i < 9; i += 1) {
    somme += Number(neufChiffres[i]) * (10 - i);
  }
  const reste = (11 - (somme % 11)) % 11;
  return reste === 10 ? "X" : String(reste);
}

/**
 * Verifie qu'un code est plausible : bonne longueur, cle de controle correcte,
 * et pas une suite du meme chiffre (0000000000000 satisfait la cle mais ne
 * correspond a aucun produit reel).
 */
export function estValide(code) {
  const propre = normaliser(code);

  if (/^(\d)\1+$/.test(propre)) return false;

  if (propre.length === 13 && /^\d{13}$/.test(propre)) {
    return cleEan13(propre) === Number(propre[12]);
  }
  if (propre.length === 10 && /^\d{9}[\dX]$/.test(propre)) {
    return cleIsbn10(propre) === propre[9];
  }
  // EAN-8, rare sur ce type de produit mais valide.
  if (propre.length === 8 && /^\d{8}$/.test(propre)) {
    let somme = 0;
    for (let i = 0; i < 7; i += 1) {
      somme += Number(propre[i]) * (i % 2 === 0 ? 3 : 1);
    }
    return (10 - (somme % 10)) % 10 === Number(propre[7]);
  }
  return false;
}

/** Un ISBN-13 commence par 978 ou 979 : c'est un livre, pas un videogramme. */
export function estIsbn(code) {
  const propre = normaliser(code);
  return propre.length === 10 || /^97[89]/.test(propre);
}
