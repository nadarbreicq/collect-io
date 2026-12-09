// Fabrique une archive ZIP, sans dependance.
//
// Le navigateur sait compresser (`CompressionStream`) mais ne sait pas ecrire le
// conteneur ZIP, qui n'est pourtant qu'une suite d'en-tetes bien definis. Les
// quelques dizaines de lignes ci-dessous evitent d'ajouter une bibliotheque
// pour un besoin aussi circonscrit : une archive, un fichier dedans.
//
// Pourquoi un ZIP : c'est le format qu'attendent les hebergements statiques
// pour un depot manuel. Produire directement ce qu'ils demandent epargne a
// l'utilisateur de creer un dossier, d'y renommer un fichier et de le
// compresser lui-meme -- trois gestes ou l'on se trompe.
//
// Deflate y gagne en plus : une page de jaquettes est faite de base64, qui
// gonfle le JPEG d'un tiers. La compression recupere l'essentiel de ce tiers.

/**
 * Table CRC-32, calculee une fois.
 *
 * Le ZIP exige une somme de controle par entree. Sans elle, l'archive est
 * refusee par la plupart des outils, y compris ceux des hebergeurs.
 */
const TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let valeur = index;
    for (let bit = 0; bit < 8; bit += 1) {
      valeur = valeur & 1 ? 0xedb88320 ^ (valeur >>> 1) : valeur >>> 1;
    }
    table[index] = valeur >>> 0;
  }
  return table;
})();

function crc32(octets) {
  let somme = 0xffffffff;
  for (let index = 0; index < octets.length; index += 1) {
    somme = TABLE[(somme ^ octets[index]) & 0xff] ^ (somme >>> 8);
  }
  return (somme ^ 0xffffffff) >>> 0;
}

/** Date et heure au format MS-DOS, sur deux mots de 16 bits. */
function horodatageDos(date) {
  const heure =
    (date.getHours() << 11) | (date.getMinutes() << 5) | (Math.floor(date.getSeconds() / 2) & 0x1f);
  const jour =
    ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { heure, jour };
}

async function deflater(octets) {
  // `deflate-raw` produit le flux nu attendu par la methode 8 du ZIP, sans
  // l'enveloppe zlib que produirait `deflate`.
  if (typeof CompressionStream !== "function") return null;
  try {
    const flux = new Blob([octets]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(flux).arrayBuffer());
  } catch {
    // Compression indisponible : l'archive sera valide malgre tout, en stockage.
    return null;
  }
}

/**
 * Assemble une archive contenant un seul fichier.
 *
 * Un ZIP a une seule entree se resume a trois blocs : l'en-tete local suivi des
 * donnees, l'annuaire central, et l'enregistrement de fin qui dit ou trouver
 * cet annuaire.
 */
export async function archiver(nom, contenu, date = new Date()) {
  const encodeur = new TextEncoder();
  const nomOctets = encodeur.encode(nom);
  const brut = typeof contenu === "string" ? encodeur.encode(contenu) : contenu;

  const somme = crc32(brut);
  const comprime = await deflater(brut);
  const methode = comprime ? 8 : 0;
  const donnees = comprime ?? brut;

  const { heure, jour } = horodatageDos(date);

  const enTete = new Uint8Array(30 + nomOctets.length);
  const vueEnTete = new DataView(enTete.buffer);
  vueEnTete.setUint32(0, 0x04034b50, true); // signature
  vueEnTete.setUint16(4, 20, true); // version minimale
  vueEnTete.setUint16(6, 0, true); // indicateurs
  vueEnTete.setUint16(8, methode, true);
  vueEnTete.setUint16(10, heure, true);
  vueEnTete.setUint16(12, jour, true);
  vueEnTete.setUint32(14, somme, true);
  vueEnTete.setUint32(18, donnees.length, true);
  vueEnTete.setUint32(22, brut.length, true);
  vueEnTete.setUint16(26, nomOctets.length, true);
  vueEnTete.setUint16(28, 0, true); // champ supplementaire
  enTete.set(nomOctets, 30);

  const annuaire = new Uint8Array(46 + nomOctets.length);
  const vueAnnuaire = new DataView(annuaire.buffer);
  vueAnnuaire.setUint32(0, 0x02014b50, true);
  vueAnnuaire.setUint16(4, 20, true); // version d'ecriture
  vueAnnuaire.setUint16(6, 20, true); // version minimale
  vueAnnuaire.setUint16(8, 0, true);
  vueAnnuaire.setUint16(10, methode, true);
  vueAnnuaire.setUint16(12, heure, true);
  vueAnnuaire.setUint16(14, jour, true);
  vueAnnuaire.setUint32(16, somme, true);
  vueAnnuaire.setUint32(20, donnees.length, true);
  vueAnnuaire.setUint32(24, brut.length, true);
  vueAnnuaire.setUint16(28, nomOctets.length, true);
  vueAnnuaire.setUint16(30, 0, true);
  vueAnnuaire.setUint16(32, 0, true); // commentaire
  vueAnnuaire.setUint16(34, 0, true); // disque
  vueAnnuaire.setUint16(36, 0, true); // attributs internes
  vueAnnuaire.setUint32(38, 0, true); // attributs externes
  vueAnnuaire.setUint32(42, 0, true); // position de l'en-tete local
  annuaire.set(nomOctets, 46);

  const debutAnnuaire = enTete.length + donnees.length;

  const fin = new Uint8Array(22);
  const vueFin = new DataView(fin.buffer);
  vueFin.setUint32(0, 0x06054b50, true);
  vueFin.setUint16(4, 0, true); // numero de disque
  vueFin.setUint16(6, 0, true); // disque de l'annuaire
  vueFin.setUint16(8, 1, true); // entrees sur ce disque
  vueFin.setUint16(10, 1, true); // entrees au total
  vueFin.setUint32(12, annuaire.length, true);
  vueFin.setUint32(16, debutAnnuaire, true);
  vueFin.setUint16(20, 0, true); // commentaire

  return new Blob([enTete, donnees, annuaire, fin], { type: "application/zip" });
}
