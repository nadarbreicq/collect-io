// Editeur de jaquette : apercu, import depuis le disque, adresse web, retrait.
//
// Utile dans deux cas frequents : aucune source ne fournit d'image, ou celle
// trouvee ne correspond pas a l'edition possedee (une reedition n'a pas la meme
// jaquette que l'originale, et c'est precisement ce que ce catalogue veut
// distinguer).
//
// Le navigateur ne peut pas transmettre un chemin de fichier : il lit le
// contenu et l'envoie encode en base64. C'est la meme restriction de securite
// que celle decrite dans le glossaire, et elle est ici contournee proprement,
// avec l'accord explicite de l'utilisateur qui designe le fichier.

import { adresseJaquette, element, notifier, octetsLisibles } from "../ui.js";
import { ouvrirChoix } from "./choix.js";
import { ouvrirPhoto } from "./photo.js";

const TAILLE_MAX = 3 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/**
 * Construit l'editeur.
 *
 * Retourne le noeud a inserer et une fonction `valeurs()` qui rend ce qu'il
 * faut envoyer a l'API : `jaquette_url`, ou `jaquette_base64` + `jaquette_mime`,
 * ou rien du tout si l'image n'a pas ete touchee.
 */
export function editeurJaquette(item = {}, { contexte = null } = {}) {
  // Etat local. `retiree` se distingue de "pas touchee" : retirer une jaquette
  // existante est une action, ne rien faire n'en est pas une.
  const etat = {
    apercu: item.a_jaquette ? adresseJaquette(item) : (item.jaquette_url ?? null),
    url: item.jaquette_url ?? null,
    base64: null,
    mime: null,
    retiree: false,
  };

  // tabindex rend l'apercu focalisable, sans quoi il ne recevrait jamais
  // d'evenement de collage.
  const zoneApercu = element("div", {
    class: "fiche-jaquette",
    style: "cursor:pointer",
    tabIndex: 0,
    title: "Glissez une image ici, ou cliquez puis collez avec Ctrl+V",
  });

  const rendreApercu = () => {
    zoneApercu.replaceChildren(
      etat.apercu && !etat.retiree
        ? element("img", { src: etat.apercu, alt: "" })
        : element("div", { class: "vignette-absente", texte: "Aucune jaquette" }),
    );
  };

  const champUrl = element("input", {
    type: "text",
    placeholder: "https://... adresse d'une image",
  });

  const champFichier = element("input", {
    type: "file",
    accept: TYPES.join(","),
    style: "padding:.3rem",
  });

  /** Charge une image, d'ou qu'elle vienne : champ, glisser-deposer, collage. */
  const charger = (fichier, origine = "fichier") => {
    if (!fichier) return;

    if (!TYPES.includes(fichier.type)) {
      notifier(`Format non accepte : ${fichier.type || "inconnu"}.`, "erreur");
      champFichier.value = "";
      return;
    }
    if (fichier.size > TAILLE_MAX) {
      notifier(
        `Image trop lourde (${octetsLisibles(fichier.size)}, maximum ${octetsLisibles(TAILLE_MAX)}).`,
        "erreur",
      );
      champFichier.value = "";
      return;
    }

    const lecteur = new FileReader();
    lecteur.onload = () => {
      etat.base64 = lecteur.result;
      etat.mime = fichier.type;
      etat.url = null;
      etat.apercu = lecteur.result;
      etat.retiree = false;
      champUrl.value = "";
      rendreApercu();
      notifier(`Jaquette chargee depuis le ${origine} (${octetsLisibles(fichier.size)}).`, "succes");
    };
    lecteur.onerror = () => notifier("Lecture de l'image impossible.", "erreur");
    lecteur.readAsDataURL(fichier);
  };

  champFichier.addEventListener("change", () => charger(champFichier.files?.[0]));

  // Glisser-deposer sur l'apercu. Les deux premiers ecouteurs sont obligatoires :
  // sans annuler le comportement par defaut, le navigateur quitte la page pour
  // afficher l'image deposee.
  for (const evenement of ["dragenter", "dragover"]) {
    zoneApercu.addEventListener(evenement, (declencheur) => {
      declencheur.preventDefault();
      zoneApercu.style.borderColor = "var(--accent)";
    });
  }
  zoneApercu.addEventListener("dragleave", () => {
    zoneApercu.style.borderColor = "";
  });
  zoneApercu.addEventListener("drop", (declencheur) => {
    declencheur.preventDefault();
    zoneApercu.style.borderColor = "";

    const fichier = declencheur.dataTransfer?.files?.[0];
    if (fichier) return charger(fichier, "glisser-deposer");

    // Une image glissee depuis un autre onglet n'arrive pas comme un fichier
    // mais comme son adresse.
    const adresse = declencheur.dataTransfer?.getData("text/uri-list")
      || declencheur.dataTransfer?.getData("text/plain");
    if (adresse?.startsWith("http")) {
      champUrl.value = adresse;
      champUrl.dispatchEvent(new Event("change"));
    }
  });

  // Collage. C'est le chemin le plus rapide en pratique : sur les BD et mangas
  // francais, aucune source gratuite ne fournit de couverture fiable, et la
  // sequence "clic droit, copier l'image, coller ici" evite d'enregistrer un
  // fichier pour le retrouver ensuite.
  const surCollage = (declencheur) => {
    for (const element of declencheur.clipboardData?.items ?? []) {
      if (element.type?.startsWith("image/")) {
        declencheur.preventDefault();
        charger(element.getAsFile(), "presse-papier");
        return;
      }
    }
  };
  zoneApercu.addEventListener("paste", surCollage);
  champUrl.addEventListener("paste", surCollage);

  champUrl.addEventListener("change", () => {
    const valeur = champUrl.value.trim();
    if (!valeur) return;
    etat.url = valeur;
    etat.base64 = null;
    etat.mime = null;
    etat.apercu = valeur;
    etat.retiree = false;
    champFichier.value = "";
    rendreApercu();
  });

  function definirUrl(url) {
    etat.url = url;
    etat.base64 = null;
    etat.mime = null;
    etat.apercu = url;
    etat.retiree = false;
    champFichier.value = "";
    rendreApercu();
  }

  rendreApercu();

  // Colonne etroite : l'apercu occupe toute la largeur disponible, les moyens
  // d'obtenir une image s'empilent dessous. La disposition en rangee supposait
  // une largeur de formulaire entier, qu'on n'a plus ici.
  const noeud = element("div", { class: "editeur-jaquette" }, [
    element("div", {}, [
      zoneApercu,
      element("div", { class: "moyens-jaquette" }, [
        // La photo est mise en premier : c'est le seul chemin qui garantisse la
        // jaquette de l'edition reellement possedee, ce qu'aucune base ne peut
        // promettre. Sur les BD et mangas francais, c'est souvent le plus rapide
        // aussi, l'objet etant deja en main.
        element("button", {
          type: "button",
          class: "principal",
          texte: "Photographier la jaquette",
          onclick: () =>
            ouvrirPhoto({
              surValider: ({ base64, mime }) => {
                etat.base64 = base64;
                etat.mime = mime;
                etat.url = null;
                etat.apercu = base64;
                etat.retiree = false;
                champUrl.value = "";
                champFichier.value = "";
                rendreApercu();
              },
            }),
        }),

        // Recherche d'une couverture parmi les sources deja branchees. Aucune
        // API d'images generalistes n'etant plus gratuite, on cherche la ou les
        // couvertures sont correctement indexees : TMDB pour les films, Open
        // Library et Google Books pour les livres.
        contexte
          ? element("button", {
              type: "button",
              style: "margin-top:.6rem",
              texte: "Chercher une couverture",
              onclick: () => {
                const { titre, categorie } = contexte();
                if (!titre) {
                  notifier("Renseignez d'abord un titre.", "erreur");
                  return;
                }
                ouvrirChoix({
                  titreInitial: titre,
                  propositions: [],
                  categorie,
                  imageSeule: true,
                  chercherAussitot: true,
                  surChoix: ({ jaquette_url }) => definirUrl(jaquette_url),
                });
              },
            })
          : null,

        element("label", { style: "margin-top:.6rem", texte: "Ou depuis un fichier" }),
        champFichier,
        element("label", { style: "margin-top:.6rem", texte: "Ou depuis une adresse web" }),
        champUrl,
        element("button", {
          type: "button",
          class: "discret",
          style: "margin-top:.5rem",
          texte: "Retirer la jaquette",
          onclick: () => {
            etat.retiree = true;
            etat.base64 = null;
            etat.url = null;
            etat.apercu = null;
            champUrl.value = "";
            champFichier.value = "";
            rendreApercu();
          },
        }),
        element("p", {
          class: "compteur",
          style: "margin:.4rem 0 0",
          texte: `Vous pouvez aussi glisser une image sur l'apercu, ou cliquer dessus et coller avec Ctrl+V. JPEG, PNG, WebP ou GIF, ${octetsLisibles(TAILLE_MAX)} au maximum. L'image est stockee dans la base, pas en lien externe.`,
        }),
      ]),
    ]),
  ]);

  const valeurs = () => {
    if (etat.base64) return { jaquette_base64: etat.base64, jaquette_mime: etat.mime };
    if (etat.url) return { jaquette_url: etat.url };
    if (etat.retiree) return { jaquette_retiree: true };
    return {};
  };

  return { noeud, valeurs, definirUrl };
}
