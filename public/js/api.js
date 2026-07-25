// Appels a l'API du backend.
//
// Le navigateur ne parle jamais directement a la BnF, TMDB ou SQLite : il ne
// connait que ces routes. C'est ce qui garde les cles d'API cote serveur, ou
// elles sont invisibles. Une cle envoyee au navigateur est une cle publique,
// quel que soit le soin apporte a la dissimuler.

async function appeler(chemin, options = {}) {
  const reponse = await fetch(`/api${chemin}`, {
    headers: options.corps ? { "Content-Type": "application/json" } : {},
    method: options.methode ?? "GET",
    body: options.corps ? JSON.stringify(options.corps) : undefined,
  });

  if (reponse.status === 204) return null;

  const donnees = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    throw new Error(donnees.erreur || `Le serveur a repondu ${reponse.status}`);
  }
  return donnees;
}

const parametres = (filtres) => {
  const chaine = new URLSearchParams(
    Object.entries(filtres).filter(([, valeur]) => valeur !== "" && valeur != null),
  ).toString();
  return chaine ? `?${chaine}` : "";
};

export const api = {
  sante: () => appeler("/health"),
  stats: () => appeler("/stats"),

  items: (filtres = {}) => appeler(`/items${parametres(filtres)}`),
  item: (id) => appeler(`/items/${id}`),
  creerItem: (fiche) => appeler("/items", { methode: "POST", corps: fiche }),
  modifierItem: (id, champs) => appeler(`/items/${id}`, { methode: "PATCH", corps: champs }),
  supprimerItem: (id) => appeler(`/items/${id}`, { methode: "DELETE" }),
  doublons: (code) => appeler(`/doublons/${encodeURIComponent(code)}`),

  series: () => appeler("/series"),
  serie: (id) => appeler(`/series/${id}`),
  creerSerie: (serie) => appeler("/series", { methode: "POST", corps: serie }),
  modifierSerie: (id, champs) => appeler(`/series/${id}`, { methode: "PATCH", corps: champs }),
  supprimerSerie: (id) => appeler(`/series/${id}`, { methode: "DELETE" }),

  personnes: (filtres = {}) => appeler(`/personnes${parametres(filtres)}`),
  personne: (id) => appeler(`/personnes/${id}`),
  fusionnerPersonnes: (garder, supprimer) =>
    appeler("/personnes/fusion", { methode: "POST", corps: { garder, supprimer } }),

  scanner: (code) => appeler(`/scan/${encodeURIComponent(code)}`),
  scannerLot: (codes) => appeler("/scan/lot", { methode: "POST", corps: { codes } }),
  chercherTitre: (titre, categorie) =>
    appeler(`/recherche${parametres({ titre, categorie })}`),
  tmdb: (id, categorie) => appeler(`/metadonnees/tmdb/${id}${parametres({ categorie })}`),

  types: () => appeler("/types"),
  creerType: (type) => appeler("/types", { methode: "POST", corps: type }),
  modifierType: (cle, champs) => appeler(`/types/${cle}`, { methode: "PATCH", corps: champs }),
  supprimerType: (cle) => appeler(`/types/${cle}`, { methode: "DELETE" }),

  sauvegardes: () => appeler("/sauvegardes"),
  sauvegarder: () => appeler("/sauvegardes", { methode: "POST" }),
};
