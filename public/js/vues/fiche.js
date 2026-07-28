// Fiche d'un item : consultation et edition, dans la fenetre modale.

import { api } from "../api.js";
import { ouvrirChoix } from "./choix.js";
import { editeurIntervenants } from "./intervenants.js";
import { editeurJaquette } from "./jaquette.js";
import {
  SUPPORTS,
  TYPES,
  ROLES,
  adresseJaquette,
  dateLisible,
  element,
  categoriePourType,
  familleDe,
  fermerFenetre,
  icone,
  initiales,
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
import { filtrerSur } from "./bibliotheque.js";
import { ouvrirRescan } from "./rescan.js";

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
      // `champ` porte la mise en forme (libelle au-dessus, saisie en dessous,
      // largeur pleine) ; `champ-large` ne fait qu'occuper toute la rangee de
      // la grille. Omettre le premier laissait les saisies a leur largeur
      // intrinseque, ou elles chevauchaient les libelles.
      class: options.large ? "champ champ-large" : "champ",
      // Marque les champs qui ne valent que pour une famille de supports. Le
      // formulaire en masque les autres selon le type choisi.
      ...(options.pertinence ? { "data-pertinence": options.pertinence } : {}),
    },
    [element("label", { texte: libelle }), saisie],
  );
}

/** Un support et sa quantite, ligne modifiable. */
function ligneSupport(entree = { support: "bluray", quantite: 1 }) {
  const ligne = element("div", { class: "ligne-support" }, [
    element(
      "select",
      { class: "support-nom" },
      Object.entries(SUPPORTS).map(([cle, texte]) =>
        element("option", { value: cle, texte, selected: entree.support === cle }),
      ),
    ),
    element("input", {
      class: "support-quantite",
      type: "number",
      min: "1",
      value: entree.quantite ?? 1,
    }),
    element(
      "button",
      {
        type: "button",
        class: "bouton petit",
        "aria-label": "Retirer ce support",
        title: "Retirer ce support",
        onclick: () => ligne.remove(),
      },
      [icone("minus", { taille: 12 })],
    ),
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
    element("div", { class: "etiquette-champ", texte: "Remplissage automatique" }),
    element("div", { class: "rangee", style: "gap:8px;margin-top:7px;flex-wrap:nowrap" }, [
      // `champ` porte la largeur pleine de la saisie ; un simple flex:1 sur
      // l'enveloppe ne suffit pas, l'input garderait sa taille par defaut.
      element("div", { class: "champ", style: "flex:1 1 auto" }, [champCode]),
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

  // --- Integrale -----------------------------------------------------------
  //
  // Un seul objet physique peut couvrir plusieurs tomes. Le champ `tome` porte
  // alors le premier, `tome_fin` le dernier, et le suivi des manques compte
  // tout l'intervalle comme possede. La case est le seul moyen de distinguer
  // "je n'ai pas rempli la fin" de "cet objet ne couvre qu'un tome".
  const AIDE_INTEGRALE =
    "Un volume qui regroupe plusieurs tomes en un seul objet physique. " +
    "Renseignez le premier et le dernier : le suivi des manques considerera " +
    "tout l'intervalle comme possede. Trois integrales couvrant 1-5, 6-7 et 8-9 " +
    "completent ainsi une collection de neuf tomes sans creer neuf fiches.";

  const caseIntegrale = element("input", {
    type: "checkbox",
    name: "est_integrale",
    checked: Boolean(item.tome_fin),
  });

  const champTomeFin = champ("tome_fin", "Dernier tome", item.tome_fin, {
    type: "number",
    min: 1,
  });

  const blocIntegrale = element("div", { class: "champ" }, [
    element("label", { texte: "Integrale" }),
    element("label", { class: "case-a-cocher", title: AIDE_INTEGRALE }, [
      caseIntegrale,
      "Couvre plusieurs tomes",
      icone("info", { taille: 14 }),
    ]),
    element("p", { class: "compteur aide-integrale", hidden: true, texte: AIDE_INTEGRALE }),
  ]);

  const majIntegrale = () => {
    const integrale = caseIntegrale.checked;
    champTomeFin.hidden = !integrale;
    blocIntegrale.querySelector(".aide-integrale").hidden = !integrale;

    // "Tome" devient "Premier tome" : sur une integrale, le champ ne designe
    // plus l'objet mais la borne basse de ce qu'il couvre.
    const rang = libelleTome(selecteurType.value);
    etiquetteTome.textContent = integrale ? `Premier ${rang.toLowerCase()}` : rang;
    champTomeFin.querySelector("label").textContent = `Dernier ${rang.toLowerCase()}`;
  };
  caseIntegrale.addEventListener("change", majIntegrale);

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

      return { titre: recherche, categorie: categoriePourType(type) };
    },
  });

  const form = element("form", { class: "champs" }, [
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
    champ("ean", "Code-barres EAN", item.ean, { pertinence: "video autre" }),
    champ("isbn", "ISBN", item.isbn, { pertinence: "papier" }),
    // `serie?.nom` pour un item deja en base, `serie_nom` pour une fiche qui
    // arrive du scan et dont la serie n'existe pas encore. La liste rattachee
    // propose les series existantes tout en laissant saisir un nom nouveau.
    champ("serie_nom", "Serie", item.serie?.nom ?? item.serie_nom, {
      liste: "series-existantes",
    }),
    champ("tome", libelleTome(item.type), item.tome, { type: "number", min: 1 }),
    blocIntegrale,
    champTomeFin,
    champ("plateforme", "Console", item.plateforme, {
      liste: "plateformes-connues",
      pertinence: "autre",
    }),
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

    // Supports et suivi vont par paire, dans deux cartes cote a cote : ce sont
    // les deux seuls blocs du formulaire qui ne sont pas de simples champs, et
    // les isoler evite qu'ils se perdent au milieu de la grille.
    element("div", { class: "champ-large paire-cartes" }, [
      element("div", { class: "carte" }, [
        element("div", { class: "etiquette-champ", texte: "Supports" }),
        zoneSupports,
        element(
          "button",
          {
            type: "button",
            class: "bouton petit",
            style: "margin-top:10px",
            onclick: () => zoneSupports.append(ligneSupport()),
          },
          [icone("plus", { taille: 12 }), "Ajouter un support"],
        ),
      ]),

      element("div", { class: "carte" }, [
        element("div", { class: "etiquette-champ", texte: "Suivi" }),
        element("label", { class: "case-a-cocher" }, [
          element("input", { type: "checkbox", name: "vu", checked: Boolean(item.vu) }),
          "Deja vu ou lu",
        ]),
        element("label", { class: "case-a-cocher" }, [
          element("input", {
            type: "checkbox",
            name: "est_coffret",
            checked: Boolean(item.est_coffret),
          }),
          "C'est un coffret",
        ]),
      ]),
    ]),

    champ("genres", "Genres", (item.genres ?? []).join(", ")),
    champ("bande_annonce", "Bande-annonce", item.bande_annonce, {
      large: true,
      // Les jeux en ont aussi. Aucune source ne la fournit pour eux, mais
      // coller une adresse a la main reste utile.
      pertinence: "video autre",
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
      // Decocher "Integrale" doit effacer la borne, sinon un ancien intervalle
      // continuerait a couvrir des tomes que l'objet ne contient plus.
      tome_fin: form.querySelector(`[name="est_integrale"]`).checked
        ? nombre(donnees.tome_fin)
        : null,
      duree_min: nombre(donnees.duree_min),
      nb_pages: nombre(donnees.nb_pages),
      emplacement: donnees.emplacement || null,
      prete_a: donnees.prete_a || null,
      vu: form.querySelector('[name="vu"]').checked ? 1 : 0,
      // Une case non cochee n'apparait pas dans FormData : on interroge le
      // noeud, sinon decocher n'enregistrerait jamais le retour a zero.
      est_coffret: form.querySelector('[name="est_coffret"]').checked ? 1 : 0,
      vu_le: donnees.vu_le || null,
      doublon: donnees.doublon || null,
      contenu: donnees.contenu || null,
      resume: donnees.resume || null,
      notes: donnees.notes || null,
      bande_annonce: donnees.bande_annonce?.trim() || null,
      plateforme: donnees.plateforme?.trim() || null,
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

  // Suggestions de consoles. Un datalist propose sans contraindre : une machine
  // absente de la liste reste saisissable, ce qu'une liste deroulante
  // interdirait.
  form.append(
    element(
      "datalist",
      { id: "plateformes-connues" },
      [
        "Nintendo Switch", "Nintendo Switch 2", "Wii U", "Wii", "GameCube", "Nintendo 64",
        "Nintendo DS", "Nintendo 3DS", "Game Boy Advance",
        "PlayStation 5", "PlayStation 4", "PlayStation 3", "PlayStation 2", "PlayStation",
        "PSP", "PS Vita",
        "Xbox Series X", "Xbox One", "Xbox 360", "Xbox",
        "PC", "Steam Deck", "Mega Drive", "Super Nintendo", "Dreamcast",
      ].map((nom) => element("option", { value: nom })),
    ),
  );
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
  /**
   * Masque les champs qui ne concernent pas la famille du type choisi.
   *
   * L'attribut accepte plusieurs familles separees par une espace : un
   * code-barres EAN vaut pour un boitier de film comme pour celui d'un jeu,
   * alors qu'un ISBN ne concerne que le papier. Une famille unique laissait un
   * jeu video sans aucun champ de code-barres.
   */
  const appliquerPertinence = () => {
    const famille = familleDe(selecteurType.value);
    for (const bloc of form.querySelectorAll("[data-pertinence]")) {
      bloc.hidden = !bloc.dataset.pertinence.split(" ").includes(famille);
    }
  };

  selecteurType.addEventListener("change", () => {
    intervenants.surChangementType();
    appliquerPertinence();
    majIntegrale();
  });

  appliquerPertinence();
  majIntegrale();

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
    mettre("bande_annonce", fiche.bande_annonce);
    mettre("plateforme", fiche.plateforme);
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

  // Barre d'actions collante, en tete du formulaire. Elle etait en bas : sur une
  // fiche remplie, enregistrer imposait de faire defiler tout l'ecran, et le
  // bouton le plus utilise etait le plus lointain.
  const actions = element("div", { class: "barre-actions" }, [
    element(
      "button",
      { class: "bouton valider", type: "button", onclick: () => enregistrer() },
      [icone("floppy-disk"), "Enregistrer"],
    ),
    estNouveau
      ? element(
          "button",
          { class: "bouton", type: "button", onclick: () => enregistrer({ enchainer: true }) },
          [icone("barcode"), "Enregistrer et scanner le suivant"],
        )
      : null,
    element("button", { class: "bouton neutre", type: "button", texte: "Annuler", onclick: () => surFin() }),
    !estNouveau
      ? element(
          "button",
          {
            class: "bouton supprimer pousse",
            type: "button",
            onclick: async () => {
              if (!confirm(`Supprimer definitivement "${item.titre}" ?`)) return;
              await api.supprimerItem(item.id);
              notifier("Item supprime.", "succes");
              surEnregistrement?.(null);
              surFin();
            },
          },
          [icone("minus"), "Supprimer"],
        )
      : null,
  ]);

  // Deux colonnes : la jaquette a gauche, tout le reste a droite. La jaquette
  // est le seul element de largeur fixe du formulaire, et la sortir du flux des
  // champs evite qu'elle etire la grille ou se retrouve coincee au milieu.
  /**
   * Bloc de rescan, pendant du bloc de scan pour une fiche deja enregistree.
   *
   * Les catalogues se completent : une parution absente du depot legal au
   * moment de la saisie y figure souvent quelques mois plus tard. Relancer la
   * recherche et comparer evite de ressaisir a la main ce qui est devenu
   * disponible.
   */
  const blocRescan = () => {
    const code = item.ean || item.isbn;

    return element("div", { class: "carte champ-large", style: "margin-bottom:.25rem" }, [
      element("div", { class: "rangee", style: "gap:10px" }, [
        element("div", { style: "min-width:0;flex:1 1 auto" }, [
          element("div", { class: "etiquette-champ", texte: "Sources" }),
          element("p", {
            class: "compteur",
            style: "margin-top:4px",
            texte: code
              ? `Fiche saisie a partir de ${item.source ?? "une saisie manuelle"}. Les catalogues evoluent : relancez la recherche pour voir ce qui est devenu disponible.`
              : "Aucun code-barres sur cette fiche : la comparaison automatique n'est pas possible. Utilisez la recherche par titre.",
          }),
        ]),
        code
          ? element(
              "button",
              {
                class: "bouton principal",
                type: "button",
                onclick: () =>
                  ouvrirRescan(item, {
                    form,
                    surJaquette: (url) => jaquette.definirUrl(url),
                    surIntervenants: {
                      actuels: () => intervenants.valeurs(),
                      ajouter: (gens) => intervenants.definir([...intervenants.valeurs(), ...gens]),
                    },
                  }),
              },
              [icone("arrow-counter-clockwise"), "Rescanner"],
            )
          : null,
        element(
          "button",
          {
            class: "bouton",
            type: "button",
            onclick: () => {
              const type = selecteurType.value;
              ouvrirChoix({
                titreInitial: form.querySelector('[name="titre"]').value.trim(),
                propositions: [],
                categorie: categoriePourType(type),
                chercherAussitot: true,
                surChoix: remplir,
              });
            },
          },
          [icone("text-aa"), "Chercher par titre"],
        ),
      ]),
    ]);
  };

  return element("div", { class: "formulaire-item" }, [
    element("div", { class: "colonne-jaquette" }, [actions, jaquette.noeud]),

    element("div", { style: "min-width:0" }, [
      estNouveau
        ? blocScan(appliquer, () => {
            const type = selecteurType.value;
            ouvrirChoix({
              titreInitial: form.querySelector('[name="titre"]').value.trim(),
              propositions: [],
              categorie: categoriePourType(type),
              chercherAussitot: true,
              surChoix: remplir,
            });
          })
        : blocRescan(),
      form,
    ]),
  ]);
}

/** Vue de consultation, avec un bouton vers l'edition. */
/**
 * Fiche d'un objet, en modale.
 *
 * La jaquette apparait deux fois : floutee et agrandie en bandeau, nette dans
 * la colonne de gauche. Le bandeau donne sa couleur a la fiche sans qu'aucune
 * teinte soit codee en dur, et remonter la jaquette nette dedans ancre l'objet
 * au lieu de le poser sur un fond neutre.
 */
function consultation(item, options) {
  const source = item.a_jaquette ? adresseJaquette(item) : null;

  const info = (libelle, valeur) =>
    valeur
      ? element("div", {}, [
          element("div", { class: "etiquette-champ", texte: libelle }),
          element("div", { class: "valeur", texte: String(valeur) }),
        ])
      : null;

  const parRole = {};
  for (const personne of item.intervenants ?? []) {
    (parRole[personne.role] ??= []).push(personne);
  }

  const rouvrir = (modifie) => ouvrirFenetre(consultation(modifie, options));

  const basculerVu = async () => {
    const modifie = await api.modifierItem(item.id, {
      vu: item.vu ? 0 : 1,
      vu_le: item.vu ? null : new Date().toISOString().slice(0, 10),
    });
    options.surEnregistrement?.(modifie);
    rouvrir(modifie);
  };

  const basculerPret = async () => {
    if (item.prete_a) {
      const modifie = await api.modifierItem(item.id, { prete_a: null });
      notifier(`« ${item.titre} » est de retour.`, "succes");
      options.surEnregistrement?.(modifie);
      rouvrir(modifie);
      return;
    }
    const qui = prompt("Prete a qui ?");
    if (!qui?.trim()) return;
    const modifie = await api.modifierItem(item.id, { prete_a: qui.trim() });
    notifier(`« ${item.titre} » est note chez ${qui.trim()}.`, "succes");
    options.surEnregistrement?.(modifie);
    rouvrir(modifie);
  };

  return element("div", {}, [
    element("div", { class: "fiche-bandeau" }, [
      source ? element("img", { src: source, alt: "" }) : null,
    ]),

    element("div", { class: "fiche-corps" }, [
      element("div", { class: "fiche-colonne" }, [
        element("div", { class: "fiche-jaquette" }, [
          source
            ? element("img", { src: source, alt: "" })
            : element("div", { class: "jaquette-absente", texte: item.titre }),
        ]),
        element("div", { class: "fiche-actions" }, [
          element(
            "button",
            { class: "bouton principal", type: "button", onclick: basculerVu },
            [icone(item.vu ? "arrow-counter-clockwise" : "check-circle"), libelleBasculeVu(item.type, item.vu)],
          ),
          // La bande-annonce ouvre un onglet : `noopener` empeche la page
          // ouverte d'acceder a celle-ci par `window.opener`.
          item.bande_annonce
            ? element(
                "a",
                {
                  class: "bouton",
                  href: item.bande_annonce,
                  target: "_blank",
                  rel: "noopener noreferrer",
                },
                [icone("film-slate"), "Bande-annonce"],
              )
            : null,
          element("div", { class: "paire" }, [
            element(
              "button",
              {
                class: "bouton",
                type: "button",
                onclick: () => ouvrirFenetre(formulaire(item, options)),
              },
              [icone("pencil-simple"), "Modifier"],
            ),
            element("button", { class: "bouton", type: "button", onclick: basculerPret }, [
              icone("hand-arrow-up"),
              item.prete_a ? "Retour" : "Preter",
            ]),
          ]),
        ]),
      ]),

      element("div", {}, [
        element("h2", { class: "fiche-titre", texte: item.titre }),
        element("p", {
          class: "fiche-chapeau",
          texte: [item.annee_oeuvre, item.editeur, item.emplacement].filter(Boolean).join(" - "),
        }),
        item.titre_original && item.titre_original !== item.titre
          ? element("p", { class: "compteur", style: "margin-top:4px", texte: item.titre_original })
          : null,

        element("div", { class: "rangee", style: "margin:14px 0" }, [
          element("span", { class: "past accent", texte: libelleType(item.type) }),
          item.supports?.length
            ? element("span", { class: "past", texte: resumerSupports(item.supports) })
            : null,
          item.vu
            ? element("span", { class: "past ok" }, [icone("check"), libelleVu(item.type)])
            : null,
          item.prete_a
            ? element("span", { class: "past warn" }, [icone("hand-arrow-up"), `Chez ${item.prete_a}`])
            : null,
          item.doublon
            ? element("span", { class: "past warn" }, [
                icone("copy"),
                item.doublon === "confirme" ? "Doublon assume" : "Erreur de saisie",
              ])
            : null,
        ]),

        item.resume ? element("p", { style: "font-size:13.5px", texte: item.resume }) : null,

        element("hr", { class: "filet" }),

        element(
          "div",
          { class: "fiche-infos" },
          [
            info("Edition", item.annee_edition !== item.annee_oeuvre ? item.annee_edition : null),
            info("Editeur", item.editeur),
            info("Duree", item.duree_min ? `${item.duree_min} min` : null),
            info("Pages", item.nb_pages),
            info("Genres", (item.genres ?? []).join(", ")),
            info("Emplacement", item.emplacement),
            info(`${libelleVu(item.type)} le`, dateLisible(item.vu_le)),
            info("Code-barres", item.ean || item.isbn),
            info("Contenu", item.contenu),
            info("Notes", item.notes),
          ].filter(Boolean),
        ),

        // La collection est cliquable : depuis un tome, on veut voir la serie
        // entiere et reperer ce qu'il y manque.
        item.serie
          ? element("div", { style: "margin-top:16px" }, [
              element("div", { class: "etiquette-champ", texte: "Collection" }),
              element(
                "a",
                {
                  class: "bouton petit",
                  style: "margin-top:6px",
                  href: `#/serie/${item.serie.id}`,
                  onclick: fermerFenetre,
                },
                [
                  icone("stack"),
                  item.tome
                    ? `${item.serie.nom} - ${libelleTome(item.type).toLowerCase()} ${item.tome}`
                    : item.serie.nom,
                ],
              ),
            ])
          : null,

        ...Object.entries(parRole).map(([role, gens]) =>
          element("div", { style: "margin-top:16px" }, [
            element("div", { class: "etiquette-champ", texte: libelleRole(role) }),
            element(
              "div",
              { class: "rangee", style: "margin-top:7px;gap:7px" },
              gens.map((personne) =>
                element(
                  "button",
                  {
                    class: "personne-puce",
                    type: "button",
                    title: `Voir tout ce qui est credite a ${personne.nom}`,
                    onclick: () => {
                      fermerFenetre();
                      filtrerSur("personne_id", personne.id, personne.nom);
                    },
                  },
                  [
                    element("span", { class: "avatar", texte: initiales(personne.nom) }),
                    personne.personnage ? `${personne.nom} (${personne.personnage})` : personne.nom,
                  ],
                ),
              ),
            ),
          ]),
        ),
      ]),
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
