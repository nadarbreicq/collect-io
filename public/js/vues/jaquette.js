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

import { element, notifier, octetsLisibles } from "../ui.js";

const TAILLE_MAX = 3 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/**
 * Construit l'editeur.
 *
 * Retourne le noeud a inserer et une fonction `valeurs()` qui rend ce qu'il
 * faut envoyer a l'API : `jaquette_url`, ou `jaquette_base64` + `jaquette_mime`,
 * ou rien du tout si l'image n'a pas ete touchee.
 */
export function editeurJaquette(item = {}) {
  // Etat local. `retiree` se distingue de "pas touchee" : retirer une jaquette
  // existante est une action, ne rien faire n'en est pas une.
  const etat = {
    apercu: item.a_jaquette ? `/api/items/${item.id}/jaquette` : (item.jaquette_url ?? null),
    url: item.jaquette_url ?? null,
    base64: null,
    mime: null,
    retiree: false,
  };

  const zoneApercu = element("div", { class: "fiche-jaquette", style: "max-width:150px" });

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

  champFichier.addEventListener("change", () => {
    const fichier = champFichier.files?.[0];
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
      notifier(`Jaquette chargee (${octetsLisibles(fichier.size)}).`, "succes");
    };
    lecteur.onerror = () => notifier("Lecture du fichier impossible.", "erreur");
    lecteur.readAsDataURL(fichier);
  });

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

  rendreApercu();

  const noeud = element("div", { class: "champ-large" }, [
    element("label", { texte: "Jaquette" }),
    element("div", { class: "rangee", style: "align-items:flex-start;gap:1rem" }, [
      zoneApercu,
      element("div", { style: "flex:1;min-width:12rem" }, [
        element("label", { texte: "Depuis un fichier" }),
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
          texte: `JPEG, PNG, WebP ou GIF, ${octetsLisibles(TAILLE_MAX)} au maximum. L'image est stockee dans la base, pas en lien externe.`,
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

  return { noeud, valeurs, definirUrl: (url) => {
    etat.url = url;
    etat.base64 = null;
    etat.apercu = url;
    etat.retiree = false;
    rendreApercu();
  } };
}
