// Fiche d'un item : consultation et edition, dans la fenetre modale.

import { api } from "../api.js";
import { ouvrirChoix } from "./choix.js";
import { editeurIntervenants } from "./intervenants.js";
import { editeurJaquette } from "./jaquette.js";
import {
  SUPPORTS,
  TYPES,
  ROLES,
  element,
  estLu,
  familleDe,
  fermerFenetre,
  jaquetteDe,
  libelleBasculeVu,
  libelleRole,
  libelleTome,
  libelleType,
  libelleVu,
  notifier,
  ouvrirFenetre,
  resumerSupports,
} from "../ui.js";

function champ(nom, libelle, valeur, options = {}) {
  const commun = { name: nom, value: valeur ?? "" };

  const saisie =
    options.type === "zone"
      ? element("textarea", { ...commun, texte: valeur ?? "" })
      : options.choix
        ? element(
            "select",
            { name: nom },
            [
              options.vide !== false ? element("option", { value: "", texte: "-" }) : null,
              ...Object.entries(options.choix).map(([cle, texte]) =>
                element("option", { value: cle, texte, selected: String(valeur) === cle }),
              ),
            ],
          )
        : element("input", {
            ...commun,
            type: options.type ?? "text",
            // Un tome, une annee, une duree ou un nombre de pages negatif n'a
            // aucun sens. La borne est posee sur le champ lui-meme, ce qui
            // bloque aussi les fleches et la molette.
            ...(options.type === "number"
              ? { min: String(options.min ?? 0), step: "1" }
              : {}),
            ...(options.liste ? { list: options.liste } : {}),
          });

  return element(
    "div",
    {
      class: options.large ? "champ-large" : "",
      // Marque les champs qui ne valent que pour une famille de supports. Le
      // formulaire en masque les autres selon le type choisi.
      ...(options.pertinence ? { "data-pertinence": options.pertinence } : {}),
    },
    [element("label", { texte: libelle }), saisie],
  );
}

/** Un support et sa quantite, ligne modifiable. */
function ligneSupport(entree = { support: "bluray", quantite: 1 }) {
  const ligne = element("div", { class: "rangee", style: "gap:.4rem" }, [
    element(
      "select",
      { class: "support-nom", style: "width:auto" },
      Object.entries(SUPPORTS).map(([cle, texte]) =>
        element("option", { value: cle, texte, selected: entree.support === cle }),
      ),
    ),
    element("input", {
      class: "support-quantite",
      type: "number",
      min: "1",
      value: entree.quantite ?? 1,
      style: "width:5rem",
    }),
    element("button", {
      type: "button",
      class: "discret",
      texte: "Retirer",
      onclick: () => ligne.remove(),
    }),
  ]);
  return ligne;
}

/**
 * Bloc de saisie par code-barres, en tete d'un nouvel item.
 *
 * Reprend le meme principe que l'ecran Scanner, mais pour un ajout a l'unite :
 * on bipe, la fiche se remplit, on ajuste, on enregistre. Le champ garde le
 * focus des l'ouverture, le lecteur USB se comportant comme un clavier.
 */
function blocScan(surResultat, surRechercheTitre) {
  const champCode = element("input", {
    type: "text",
    placeholder: "Bipez un code-barres, ou saisissez-le",
    autocomplete: "off",
    style: "font-size:1.05rem;letter-spacing:.04em",
  });

  const etat = element("p", { class: "compteur", style: "margin:.4rem 0 0" });

  // Zone d'alerte separee de la ligne d'etat : un doublon doit sauter aux yeux,
  // pas se fondre dans une phrase grise que l'on survole sans la lire.
  const alerte = element("div", { style: "margin-top:.5rem" });

  const bouton = element("button", { type: "button", texte: "Rechercher" });

  let enCours = false;

  const chercher = async () => {
    const code = champCode.value.trim();
    if (!code || enCours) return;

    // La consultation des trois sources prend quelques secondes. Sans blocage,
    // un second bip lancerait une recherche concurrente dont le resultat
    // ecraserait le premier dans le desordre.
    enCours = true;
    champCode.disabled = true;
    bouton.disabled = true;
    etat.textContent = "Recherche dans la BnF, TMDB et Google Books...";
    alerte.replaceChildren();

    try {
      const resultat = await api.scanner(code);
      surResultat(resultat, { etat, alerte });
    } catch (erreur) {
      etat.textContent = erreur.message;
    } finally {
      enCours = false;
      champCode.disabled = false;
      bouton.disabled = false;
    }
  };

  bouton.addEventListener("click", chercher);

  champCode.addEventListener("keydown", (evenement) => {
    if (evenement.key !== "Enter") return;
    // Sans cela, l'Entree du lecteur validerait le formulaire entier avant
    // meme que la fiche soit remplie.
    evenement.preventDefault();
    chercher();
  });

  // Le focus est pose apres l'insertion dans le document, sinon il n'a aucun
  // effet sur un noeud encore detache.
  setTimeout(() => champCode.focus(), 60);

  return element("div", { class: "carte champ-large", style: "margin-bottom:.25rem" }, [
    element("label", { texte: "Remplissage automatique" }),
    element("div", { class: "rangee", style: "gap:.5rem" }, [
      element("div", { style: "flex:1" }, [champCode]),
      bouton,
      // Le code-barres reste l'entree privilegiee, mais il echoue sur les
      // editions absentes du depot legal : la recherche par titre doit etre a
      // portee de main, pas seulement depuis l'ecran de scan.
      element("button", {
        type: "button",
        texte: "Chercher par titre",
        onclick: surRechercheTitre,
      }),
    ]),
    etat,
    alerte,
  ]);
}

/**
 * Formulaire d'un item.
 *
 * `surFin` et `surRelance` disent comment le formulaire se termine et comment
 * il se relance a vide. Par defaut il ferme la fenetre modale, mais l'onglet
 * Ajouter l'affiche directement dans la page.
 *
 * C'est volontairement le SEUL formulaire d'item de l'application : le
 * dupliquer pour l'afficher ailleurs garantirait qu'une correction faite d'un
 * cote manque de l'autre.
 */
function formulaire(
  item,
  { surEnregistrement, surFin = fermerFenetre, surRelance = (noeud) => ouvrirFenetre(noeud) },
) {
  const estNouveau = !item.id;

  const zoneSupports = element(
    "div",
    { class: "liste", style: "gap:.4rem" },
    (item.supports?.length ? item.supports : [{ support: "bluray", quantite: 1 }]).map(
      ligneSupport,
    ),
  );

  // Le contexte est lu au moment du clic, pas fige a la construction : le titre
  // et le type peuvent avoir ete corriges entre-temps, et c'est justement ce
  // titre corrige qui ramenera la bonne couverture.
  const jaquette = editeurJaquette(item, {
    contexte: () => {
      const valeur = (nom) => form.querySelector(`[name="${nom}"]`)?.value.trim() ?? "";
      const type = valeur("type");
      const serie = valeur("serie_nom");
      const rang = valeur("tome");

      // Les catalogues indexent la SERIE, pas le titre de l'album : chercher
      // "La lumiere d'Ixo" ne donne rien la ou "Yoko Tsuno tome 10" tombe
      // exactement juste. Le titre seul ne sert que faute de serie.
      const recherche = serie ? [serie, rang && `tome ${rang}`].filter(Boolean).join(" ") : valeur("titre");

      return {
        titre: recherche,
        categorie:
          familleDe(type) === "papier" ? "livre" : type === "serie" ? "serie" : "film",
      };
    },
  });

  const form = element("form", { class: "champs" }, [
    jaquette.noeud,
    champ("titre", "Titre", item.titre, { large: true }),
    champ("type", "Type", item.type ?? "film", { choix: TYPES, vide: false }),
    champ("annee_oeuvre", "Annee de l'oeuvre", item.annee_oeuvre, {
      type: "number",
      min: 1800,
    }),
    champ("annee_edition", "Annee de l'edition", item.annee_edition, {
      type: "number",
      min: 1800,
    }),
    champ("titre_original", "Titre original", item.titre_original),
    champ("editeur", "Editeur", item.editeur),
    champ("ean", "Code-barres EAN", item.ean, { pertinence: "video" }),
    champ("isbn", "ISBN", item.isbn, { pertinence: "papier" }),
    // `serie?.nom` pour un item deja en base, `serie_nom` pour une fiche qui
    // arrive du scan et dont la serie n'existe pas encore. La liste rattachee
    // propose les series existantes tout en laissant saisir un nom nouveau.
    champ("serie_nom", "Serie", item.serie?.nom ?? item.serie_nom, {
      liste: "series-existantes",
    }),
    champ("tome", libelleTome(item.type), item.tome, { type: "number", min: 1 }),
    champ("duree_min", "Duree (min)", item.duree_min, {
      type: "number",
      min: 1,
      pertinence: "video",
    }),
    champ("nb_pages", "Pages", item.nb_pages, {
      type: "number",
      min: 1,
      pertinence: "papier",
    }),
    champ("emplacement", "Emplacement", item.emplacement),
    champ("prete_a", "Prete a", item.prete_a),
    champ("vu_le", "Vu ou lu le", item.vu_le?.slice(0, 10), { type: "date" }),
    champ("doublon", "Doublon", item.doublon, {
      choix: { confirme: "Vrai doublon", erreur: "Erreur de saisie" },
    }),

    element("div", { class: "champ-large" }, [
      element("label", { texte: "Supports" }),
      zoneSupports,
      element("button", {
        type: "button",
        class: "discret",
        texte: "+ Ajouter un support",
        onclick: () => zoneSupports.append(ligneSupport()),
      }),
    ]),

    element("div", { class: "champ-large" }, [
      element("label", {}, []),
      element("label", { style: "display:flex;gap:.5rem;align-items:center;font-size:.95rem" }, [
        element("input", {
          type: "checkbox",
          name: "vu",
          checked: Boolean(item.vu),
          style: "width:auto",
        }),
        "Deja vu ou lu",
      ]),
    ]),

    champ("genres", "Genres (separes par des virgules)", (item.genres ?? []).join(", "), {
      large: true,
    }),
    champ("contenu", "Contenu du coffret", item.contenu, { large: true }),
    champ("resume", "Resume", item.resume, { type: "zone", large: true }),
    champ("notes", "Notes", item.notes, { type: "zone", large: true }),
  ]);

  const lire = () => {
    const donnees = Object.fromEntries(new FormData(form).entries());
    const nombre = (valeur) => (valeur === "" ? null : Number(valeur));

    return {
      titre: donnees.titre?.trim(),
      type: donnees.type,
      titre_original: donnees.titre_original || null,
      annee_oeuvre: nombre(donnees.annee_oeuvre),
      annee_edition: nombre(donnees.annee_edition),
      editeur: donnees.editeur || null,
      ean: donnees.ean || null,
      isbn: donnees.isbn || null,
      serie_nom: donnees.serie_nom?.trim() || null,
      tome: nombre(donnees.tome),
      duree_min: nombre(donnees.duree_min),
      nb_pages: nombre(donnees.nb_pages),
      emplacement: donnees.emplacement || null,
      prete_a: donnees.prete_a || null,
      vu: form.querySelector('[name="vu"]').checked ? 1 : 0,
      vu_le: donnees.vu_le || null,
      doublon: donnees.doublon || null,
      contenu: donnees.contenu || null,
      resume: donnees.resume || null,
      notes: donnees.notes || null,
      genres: donnees.genres
        ? donnees.genres.split(",").map((genre) => genre.trim()).filter(Boolean)
        : [],
      supports: [...zoneSupports.children].map((ligne) => ({
        support: ligne.querySelector(".support-nom").value,
        quantite: Number(ligne.querySelector(".support-quantite").value) || 1,
      })),
      ...jaquette.valeurs(),
    };
  };

  // Liste des series deja enregistrees, proposee en autocompletion sans
  // empecher d'en saisir une nouvelle : c'est tout l'interet d'un datalist par
  // rapport a une liste deroulante.
  const listeSeries = element("datalist", { id: "series-existantes" });
  form.append(listeSeries);
  api
    .series()
    .then(({ series }) => {
      listeSeries.append(
        ...series.map((serie) =>
          element("option", {
            value: serie.nom,
            label: `${serie.nb_items} ${libelleTome(serie.type).toLowerCase()}s`,
          }),
        ),
      );
    })
    .catch(() => {});

  // Le libelle du rang suit le type : on change de type, il passe de Tome a
  // Saison sans avoir a rouvrir la fiche.
  const selecteurType = form.querySelector('[name="type"]');
  const etiquetteTome = form.querySelector('[name="tome"]').closest("div").querySelector("label");
  /** Masque les champs qui ne concernent pas la famille du type choisi. */
  const appliquerPertinence = () => {
    const famille = familleDe(selecteurType.value);
    for (const bloc of form.querySelectorAll("[data-pertinence]")) {
      bloc.hidden = bloc.dataset.pertinence !== famille;
    }
  };

  selecteurType.addEventListener("change", () => {
    etiquetteTome.textContent = libelleTome(selecteurType.value);
    intervenants.surChangementType();
    appliquerPertinence();
  });

  appliquerPertinence();

  // Les intervenants arrivent des sources de metadonnees, mais doivent aussi
  // pouvoir etre saisis et retires a la main : un code inconnu n'en apporte
  // aucun, et il manque souvent le nom qui compte.
  const intervenants = editeurIntervenants(item.intervenants ?? [], {
    typeCourant: () => selecteurType.value,
  });
  form.append(intervenants.noeud);

  /**
   * Remplit le formulaire depuis une fiche de metadonnees.
   *
   * Un seul chemin de remplissage, quelle que soit l'origine : code-barres,
   * recherche par titre, ou choix dans une liste de propositions. Sans cela,
   * un champ ajoute ici manquerait ailleurs.
   */
  const remplir = ({ fiche = {}, jaquette_url = null, intervenants: gens = [] }) => {
    const mettre = (nom, valeur) => {
      const champSaisie = form.querySelector(`[name="${nom}"]`);
      if (champSaisie && valeur !== null && valeur !== undefined && valeur !== "") {
        champSaisie.value = valeur;
      }
    };

    mettre("titre", fiche.titre);
    mettre("type", fiche.type);
    mettre("titre_original", fiche.titre_original);
    mettre("annee_oeuvre", fiche.annee_oeuvre);
    mettre("annee_edition", fiche.annee_edition);
    mettre("editeur", fiche.editeur);
    mettre("ean", fiche.ean);
    mettre("isbn", fiche.isbn);
    mettre("serie_nom", fiche.serie_nom);
    mettre("tome", fiche.tome);
    mettre("duree_min", fiche.duree_min);
    mettre("nb_pages", fiche.nb_pages);
    mettre("resume", fiche.resume);
    mettre("genres", (fiche.genres ?? []).join(", "));

    if (fiche.supports?.length) {
      zoneSupports.replaceChildren(...fiche.supports.map(ligneSupport));
    }
    if (jaquette_url) jaquette.definirUrl(jaquette_url);
    if (gens.length > 0) intervenants.definir(gens);

    // Le type peut avoir change : les libelles et les champs pertinents suivent.
    selecteurType.dispatchEvent(new Event("change"));
    form.querySelector('[name="titre"]').focus();
  };

  /** Adapte un rapport de scan au remplissage commun. */
  const appliquer = (resultat, { etat, alerte }) => {
    // Le doublon est signale des le scan, avant meme d'avoir rempli quoi que ce
    // soit : c'est a ce moment qu'on a encore le boitier en main et qu'on peut
    // trancher s'il s'agit vraiment d'un second exemplaire.
    const deja = resultat.deja_possede ?? [];
    if (deja.length > 0) {
      alerte.replaceChildren(
        element("div", { class: "carte", style: "border-color:var(--alerte)" }, [
          element("strong", {
            style: "color:var(--alerte)",
            texte: `Deja en bibliotheque (${deja.length})`,
          }),
          element(
            "div",
            { class: "liste", style: "gap:.25rem;margin-top:.4rem" },
            deja.map((autre) =>
              element("div", { class: "ligne-meta" }, [
                autre.titre,
                autre.annee_oeuvre ? ` (${autre.annee_oeuvre})` : "",
                autre.doublon === "confirme" ? " - deja marque comme doublon" : "",
              ]),
            ),
          ),
          element("p", {
            class: "compteur",
            style: "margin:.4rem 0 0",
            texte: "Enregistrez uniquement s'il s'agit d'un vrai second exemplaire.",
          }),
        ]),
      );
      notifier(`Ce code est deja en bibliotheque : ${deja[0].titre}`, "erreur");
    }

    if (!resultat.trouve) {
      // Le code reste utile meme sans fiche : son prefixe dit s'il s'agit d'un
      // livre, ce qui pre-remplit correctement le type et le support.
      const estLivre = Boolean(resultat.estLivre);
      remplir({
        fiche: {
          type: estLivre ? "bd" : "film",
          [estLivre ? "isbn" : "ean"]: resultat.code,
          supports: [{ support: estLivre ? "papier" : "bluray", quantite: 1 }],
        },
      });
      etat.textContent =
        "Aucune source ne connait ce code. Cherchez par titre, ou completez a la main.";
      return;
    }

    remplir(resultat);

    etat.textContent =
      `Fiche trouvee (${resultat.sources.join(", ") || "aucune source"}).` +
      (resultat.aChoisir ? " Identification incertaine, verifiez le titre." : "");
  };

  const enregistrer = async ({ enchainer = false } = {}) => {
    const fiche = lire();
    if (!fiche.titre) {
      notifier("Le titre est obligatoire.", "erreur");
      return;
    }

    // Le controle des doublons se fait ICI, au moment d'enregistrer, et non
    // seulement au moment du scan.
    //
    // Un code-barres peut arriver par bien d'autres chemins que le scan : saisi
    // au clavier, rempli par une recherche par titre, ou recopie d'un boitier.
    // Ne verifier qu'au scan laissait passer le meme tome deux fois des lors
    // qu'on passait par la fiche complete.
    if (estNouveau) {
      const code = fiche.ean || fiche.isbn;
      if (code) {
        try {
          const { items: memes } = await api.doublons(code);
          if (memes.length > 0) {
            const liste = memes
              .map((autre) => `  - ${autre.titre}${autre.annee_oeuvre ? ` (${autre.annee_oeuvre})` : ""}`)
              .join("\n");
            const suite = confirm(
              `Ce code-barres est deja dans la bibliotheque :\n\n${liste}\n\n` +
                "Ajouter quand meme, comme second exemplaire ?",
            );
            if (!suite) {
              notifier("Ajout annule : l'article est deja en bibliotheque.", "");
              return;
            }
            fiche.doublon = "confirme";
          }
        } catch {
          // Un controle impossible ne doit pas empecher d'enregistrer.
        }
      }
    }

    try {
      const resultat = estNouveau
        ? await api.creerItem({ ...fiche, intervenants: intervenants.valeurs() })
        : await api.modifierItem(item.id, { ...fiche, intervenants: intervenants.valeurs() });
      notifier(
        estNouveau ? `"${resultat.titre}" ajoute.` : "Modifications enregistrees.",
        "succes",
      );
      surEnregistrement?.(resultat);

      // Enchainer rouvre un formulaire vierge plutot que de fermer : le champ
      // de code-barres reprend le focus et l'article suivant peut etre bipe
      // immediatement.
      if (enchainer) {
        surRelance(
          formulaire(
            { type: fiche.type, supports: [] },
            { surEnregistrement, surFin, surRelance },
          ),
        );
        return;
      }
      surFin();
    } catch (erreur) {
      notifier(erreur.message, "erreur");
    }
  };

  return element("div", {}, [
    element("h2", { style: "margin-top:0", texte: estNouveau ? "Nouvel item" : "Modifier" }),
    estNouveau
      ? blocScan(appliquer, () => {
          const type = selecteurType.value;
          ouvrirChoix({
            titreInitial: form.querySelector('[name="titre"]').value.trim(),
            propositions: [],
            categorie:
              familleDe(type) === "papier" ? "livre" : type === "serie" ? "serie" : "film",
            surChoix: remplir,
          });
        })
      : null,
    form,
    element("div", { class: "rangee", style: "margin-top:1.25rem" }, [
      element("button", {
        class: "principal",
        texte: "Enregistrer",
        onclick: () => enregistrer(),
      }),
      estNouveau
        ? element("button", {
            texte: "Enregistrer et scanner le suivant",
            onclick: () => enregistrer({ enchainer: true }),
          })
        : null,
      element("button", { texte: "Annuler", onclick: () => surFin() }),
      !estNouveau
        ? element("button", {
            class: "danger pousse",
            texte: "Supprimer",
            onclick: async () => {
              if (!confirm(`Supprimer definitivement "${item.titre}" ?`)) return;
              await api.supprimerItem(item.id);
              notifier("Item supprime.", "succes");
              surEnregistrement?.(null);
              surFin();
            },
          })
        : null,
    ]),
  ]);
}

/** Vue de consultation, avec un bouton vers l'edition. */
function consultation(item, options) {
  const info = (libelle, valeur) =>
    valeur ? [element("dt", { texte: libelle }), element("dd", { texte: valeur })] : [];

  const parRole = {};
  for (const personne of item.intervenants ?? []) {
    (parRole[personne.role] ??= []).push(personne);
  }

  return element("div", {}, [
    element("div", { class: "fiche" }, [
      jaquetteDe(item, "fiche-jaquette"),
      element("div", {}, [
        element("h2", { style: "margin:0", texte: item.titre }),
        item.titre_original && item.titre_original !== item.titre
          ? element("p", { class: "sous-titre", style: "margin:.2rem 0 0", texte: item.titre_original })
          : null,

        element("div", { class: "rangee", style: "margin:.75rem 0" }, [
          element("span", { class: "etiquette accent", texte: libelleType(item.type) }),
          item.supports?.length
            ? element("span", { class: "etiquette", texte: resumerSupports(item.supports) })
            : null,
          item.vu
            ? element("span", { class: "etiquette succes", texte: libelleVu(item.type) })
            : null,
          item.prete_a
            ? element("span", { class: "etiquette alerte", texte: `Prete a ${item.prete_a}` })
            : null,
          item.doublon
            ? element("span", {
                class: "etiquette erreur",
                texte: item.doublon === "confirme" ? "Doublon assume" : "Erreur de saisie",
              })
            : null,
        ]),

        item.resume ? element("p", { texte: item.resume }) : null,

        element("dl", {}, [
          info("Annee", item.annee_oeuvre),
          info("Edition", item.annee_edition !== item.annee_oeuvre ? item.annee_edition : null),
          // La collection est cliquable : depuis un tome, on veut voir la
          // serie entiere et ce qu'il y manque.
          item.serie
            ? [
                element("dt", { texte: "Collection" }),
                element("dd", {}, [
                  element("a", {
                    href: `#/serie/${item.serie.id}`,
                    texte: item.serie.nom,
                    onclick: fermerFenetre,
                  }),
                  item.tome
                    ? ` - ${libelleTome(item.type).toLowerCase()} ${item.tome}`
                    : "",
                ]),
              ]
            : [],
          info("Editeur", item.editeur),
          info("Duree", item.duree_min ? `${item.duree_min} min` : null),
          info("Pages", item.nb_pages),
          info("Genres", (item.genres ?? []).join(", ")),
          info("Emplacement", item.emplacement),
          info(`${libelleVu(item.type)} le`, item.vu_le),
          info("Code-barres", item.ean || item.isbn),
          info("Contenu", item.contenu),
          info("Notes", item.notes),
        ].flat()),

        ...Object.entries(parRole).map(([role, gens]) =>
          element("div", { style: "margin-top:.75rem" }, [
            element("label", { texte: libelleRole(role) }),
            element(
              "div",
              { class: "distribution" },
              gens.map((personne) =>
                element("a", {
                  class: "etiquette",
                  href: `#/personne/${personne.id}`,
                  texte: personne.personnage
                    ? `${personne.nom} (${personne.personnage})`
                    : personne.nom,
                  onclick: fermerFenetre,
                }),
              ),
            ),
          ]),
        ),
      ]),
    ]),

    element("div", { class: "rangee", style: "margin-top:1.5rem" }, [
      element("button", {
        class: "principal",
        texte: "Modifier",
        onclick: () => ouvrirFenetre(formulaire(item, options)),
      }),
      element("button", {
        texte: libelleBasculeVu(item.type, item.vu),
        onclick: async () => {
          const modifie = await api.modifierItem(item.id, {
            vu: item.vu ? 0 : 1,
            vu_le: item.vu ? null : new Date().toISOString().slice(0, 10),
          });
          const participe = estLu(item.type) ? "lu" : "vu";
          notifier(`Marque comme ${modifie.vu ? "" : "non "}${participe}.`, "succes");
          options.surEnregistrement?.(modifie);
          ouvrirFenetre(consultation(modifie, options));
        },
      }),
      element("button", { texte: "Fermer", class: "pousse", onclick: fermerFenetre }),
    ]),
  ]);
}

export async function ouvrirFiche(id, options = {}) {
  try {
    const item = await api.item(id);
    ouvrirFenetre(consultation(item, options));
  } catch (erreur) {
    notifier(erreur.message, "erreur");
  }
}

export function ouvrirNouveau(prefill = {}, options = {}) {
  ouvrirFenetre(formulaire({ type: "film", supports: [], ...prefill }, options));
}

export { formulaire as formulaireItem };
