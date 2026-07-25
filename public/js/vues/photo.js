// Prise de photo d'une jaquette, avec repere de cadrage puis recadrage.
//
// C'est la reponse la plus fiable au manque de couvertures : sur les BD, comics
// et mangas francais, aucune source gratuite ne les fournit correctement. Or les
// objets sont physiquement la, sous la main. Les photographier donne exactement
// la bonne edition, ce qu'aucune base ne peut garantir.
//
// La camera passe par getUserMedia, disponible dans Firefox comme dans Opera,
// contrairement a BarcodeDetector qui n'existe pas sur Linux. Elle exige en
// revanche un contexte securise : localhost convient, une adresse http en
// reseau local non. Ce cas est detecte et explique plutot que de laisser un
// ecran noir sans raison.

import { element, fermerFenetre, notifier, octetsLisibles, ouvrirFenetre, vider } from "../ui.js";

// Proportion d'une jaquette, commune aux boitiers et aux albums.
const RATIO = 2 / 3;

const LARGEUR_APERCU = 620;
const LARGEUR_SORTIE_MAX = 1000;
const POIGNEE = 16;

/** Encombrement du repere dans la video, centre et respectant la proportion. */
function repere(largeur, hauteur, ratio = RATIO) {
  let h = hauteur * 0.82;
  let l = h * ratio;
  if (l > largeur * 0.9) {
    l = largeur * 0.9;
    h = l / ratio;
  }
  return { x: (largeur - l) / 2, y: (hauteur - h) / 2, l, h };
}

// --- Etape 1 : la camera ----------------------------------------------------

async function etapeCamera(conteneur, surCapture) {
  vider(conteneur);

  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    conteneur.append(
      element("h2", { style: "margin-top:0", texte: "Camera indisponible" }),
      element("p", {}, [
        "Le navigateur n'autorise la camera que sur une adresse securisee. ",
        "Depuis cette machine, utilisez ",
        element("code", { texte: "http://localhost:3000" }),
        ". Depuis un autre appareil du reseau, il faudra passer l'application en HTTPS.",
      ]),
      element("p", { class: "compteur", texte: `Contexte securise : ${window.isSecureContext ? "oui" : "non"}. Adresse : ${location.origin}` }),
      element("div", { class: "rangee" }, [
        element("button", { texte: "Fermer", onclick: fermerFenetre }),
      ]),
    );
    return;
  }

  const video = element("video", {
    autoplay: true,
    playsInline: true,
    muted: true,
    style: "width:100%;display:block;border-radius:8px;background:#000",
  });

  const cadre = element("div", {
    style:
      "position:absolute;border:3px solid #f2c200;border-radius:4px;" +
      "box-shadow:0 0 0 9999px rgba(0,0,0,.45);pointer-events:none",
  });

  const scene = element("div", { style: "position:relative;overflow:hidden;border-radius:8px" }, [
    video,
    cadre,
  ]);

  const selecteurCamera = element("select", { style: "width:auto" });
  const etat = element("p", { class: "compteur", texte: "Ouverture de la camera..." });

  let flux = null;

  const arreter = () => {
    for (const piste of flux?.getTracks() ?? []) piste.stop();
    flux = null;
  };

  const placerCadre = () => {
    const { width, height } = video.getBoundingClientRect();
    if (!width || !height) return;
    const r = repere(width, height);
    Object.assign(cadre.style, {
      left: `${r.x}px`,
      top: `${r.y}px`,
      width: `${r.l}px`,
      height: `${r.h}px`,
    });
  };

  const demarrer = async (deviceId) => {
    arreter();
    try {
      flux = await navigator.mediaDevices.getUserMedia({
        video: deviceId
          ? { deviceId: { exact: deviceId } }
          : { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      video.srcObject = flux;
      await video.play();
      etat.textContent = "Alignez la jaquette sur le repere jaune, puis prenez la photo.";
      placerCadre();
    } catch (erreur) {
      etat.textContent =
        erreur.name === "NotAllowedError"
          ? "Acces a la camera refuse. Autorisez-le dans la barre d'adresse, puis reessayez."
          : `Camera inaccessible : ${erreur.message}`;
    }
  };

  video.addEventListener("loadedmetadata", placerCadre);
  window.addEventListener("resize", placerCadre);

  conteneur.append(
    element("h2", { style: "margin-top:0", texte: "Photographier la jaquette" }),
    element("p", {
      class: "sous-titre",
      texte: "Le repere jaune donne la proportion d'une jaquette. Le recadrage precis vient juste apres.",
    }),
    scene,
    etat,
    element("div", { class: "rangee", style: "margin-top:1rem" }, [
      selecteurCamera,
      element("button", {
        class: "principal",
        texte: "Prendre la photo",
        onclick: () => {
          if (!flux) {
            notifier("La camera n'est pas prete.", "erreur");
            return;
          }
          // La capture prend l'image entiere, pas seulement le repere : le
          // recadrage doit rester ajustable apres coup, sans perdre de pixels.
          const toile = document.createElement("canvas");
          toile.width = video.videoWidth;
          toile.height = video.videoHeight;
          toile.getContext("2d").drawImage(video, 0, 0);

          arreter();
          window.removeEventListener("resize", placerCadre);
          surCapture(toile.toDataURL("image/jpeg", 0.95));
        },
      }),
      element("button", {
        class: "pousse",
        texte: "Annuler",
        onclick: () => {
          arreter();
          window.removeEventListener("resize", placerCadre);
          fermerFenetre();
        },
      }),
    ]),
  );

  await demarrer();

  // Les libelles des cameras ne sont divulgues qu'apres une autorisation :
  // la liste est donc remplie une fois le flux obtenu.
  try {
    const appareils = (await navigator.mediaDevices.enumerateDevices()).filter(
      (appareil) => appareil.kind === "videoinput",
    );
    if (appareils.length > 1) {
      selecteurCamera.append(
        ...appareils.map((appareil, index) =>
          element("option", {
            value: appareil.deviceId,
            texte: appareil.label || `Camera ${index + 1}`,
          }),
        ),
      );
      selecteurCamera.addEventListener("change", () => demarrer(selecteurCamera.value));
    } else {
      selecteurCamera.remove();
    }
  } catch {
    selecteurCamera.remove();
  }
}

// --- Etape 2 : le recadrage -------------------------------------------------

function etapeRecadrage(conteneur, source, { surValider, surReprise }) {
  vider(conteneur);

  const image = new Image();
  const toile = element("canvas", {
    style: "max-width:100%;border-radius:8px;touch-action:none;cursor:move",
  });
  const contexte = toile.getContext("2d");

  // Rectangle de recadrage, exprime en coordonnees de l'image d'origine pour
  // rester juste quelle que soit la taille d'affichage.
  let zone = { x: 0, y: 0, l: 0, h: 0 };
  let echelle = 1;
  let ratioBloque = true;

  const etatRatio = element("span", { class: "etiquette", texte: "Proportion jaquette" });

  const dessiner = () => {
    contexte.clearRect(0, 0, toile.width, toile.height);
    contexte.drawImage(image, 0, 0, toile.width, toile.height);

    const x = zone.x * echelle;
    const y = zone.y * echelle;
    const l = zone.l * echelle;
    const h = zone.h * echelle;

    // Assombrit tout sauf la zone retenue, pour juger le cadrage d'un coup d'oeil.
    contexte.fillStyle = "rgba(0,0,0,.5)";
    contexte.fillRect(0, 0, toile.width, y);
    contexte.fillRect(0, y + h, toile.width, toile.height - y - h);
    contexte.fillRect(0, y, x, h);
    contexte.fillRect(x + l, y, toile.width - x - l, h);

    contexte.strokeStyle = "#f2c200";
    contexte.lineWidth = 3;
    contexte.strokeRect(x, y, l, h);

    contexte.fillStyle = "#f2c200";
    for (const [px, py] of [
      [x, y],
      [x + l, y],
      [x, y + h],
      [x + l, y + h],
    ]) {
      contexte.fillRect(px - POIGNEE / 2, py - POIGNEE / 2, POIGNEE, POIGNEE);
    }
  };

  const brider = () => {
    zone.l = Math.max(40, Math.min(zone.l, image.width));
    zone.h = Math.max(40, Math.min(zone.h, image.height));
    if (ratioBloque) zone.h = zone.l / RATIO;
    zone.x = Math.max(0, Math.min(zone.x, image.width - zone.l));
    zone.y = Math.max(0, Math.min(zone.y, image.height - zone.h));
    if (zone.y + zone.h > image.height) {
      zone.h = image.height - zone.y;
      if (ratioBloque) zone.l = zone.h * RATIO;
    }
  };

  let action = null;
  let depart = null;

  const positionImage = (evenement) => {
    const boite = toile.getBoundingClientRect();
    return {
      x: ((evenement.clientX - boite.left) / boite.width) * image.width,
      y: ((evenement.clientY - boite.top) / boite.height) * image.height,
    };
  };

  toile.addEventListener("pointerdown", (evenement) => {
    toile.setPointerCapture(evenement.pointerId);
    const p = positionImage(evenement);
    const marge = (POIGNEE / echelle) * 1.2;

    const coins = {
      hg: [zone.x, zone.y],
      hd: [zone.x + zone.l, zone.y],
      bg: [zone.x, zone.y + zone.h],
      bd: [zone.x + zone.l, zone.y + zone.h],
    };
    const coin = Object.entries(coins).find(
      ([, [cx, cy]]) => Math.abs(p.x - cx) < marge && Math.abs(p.y - cy) < marge,
    );

    action = coin ? { type: "taille", coin: coin[0] } : { type: "deplacer" };
    depart = { p, zone: { ...zone } };
  });

  toile.addEventListener("pointermove", (evenement) => {
    if (!action) return;
    const p = positionImage(evenement);
    const dx = p.x - depart.p.x;
    const dy = p.y - depart.p.y;

    if (action.type === "deplacer") {
      zone.x = depart.zone.x + dx;
      zone.y = depart.zone.y + dy;
    } else {
      const droite = action.coin.endsWith("d");
      const bas = action.coin.startsWith("b");

      let l = droite ? depart.zone.l + dx : depart.zone.l - dx;
      l = Math.max(40, l);
      const h = ratioBloque ? l / RATIO : Math.max(40, bas ? depart.zone.h + dy : depart.zone.h - dy);

      zone.l = l;
      zone.h = h;
      zone.x = droite ? depart.zone.x : depart.zone.x + (depart.zone.l - l);
      zone.y = bas ? depart.zone.y : depart.zone.y + (depart.zone.h - h);
    }
    brider();
    dessiner();
  });

  const finir = () => {
    action = null;
  };
  toile.addEventListener("pointerup", finir);
  toile.addEventListener("pointercancel", finir);

  const valider = () => {
    // La sortie est bornee en largeur : une photo de telephone ferait plusieurs
    // mega octets une fois stockee, pour une vignette affichee en 150 pixels.
    const largeur = Math.min(Math.round(zone.l), LARGEUR_SORTIE_MAX);
    const hauteur = Math.round((largeur * zone.h) / zone.l);

    const sortie = document.createElement("canvas");
    sortie.width = largeur;
    sortie.height = hauteur;
    sortie
      .getContext("2d")
      .drawImage(image, zone.x, zone.y, zone.l, zone.h, 0, 0, largeur, hauteur);

    const donnees = sortie.toDataURL("image/jpeg", 0.88);
    const poids = Math.round((donnees.length * 3) / 4);

    surValider({ base64: donnees, mime: "image/jpeg", octets: poids });
    notifier(`Jaquette photographiee (${largeur}x${hauteur}, ${octetsLisibles(poids)}).`, "succes");
    fermerFenetre();
  };

  image.onload = () => {
    echelle = Math.min(1, LARGEUR_APERCU / image.width);
    toile.width = Math.round(image.width * echelle);
    toile.height = Math.round(image.height * echelle);

    const r = repere(image.width, image.height);
    zone = { x: r.x, y: r.y, l: r.l, h: r.h };
    brider();
    dessiner();
  };
  image.src = source;

  conteneur.append(
    element("h2", { style: "margin-top:0", texte: "Recadrer" }),
    element("p", {
      class: "sous-titre",
      texte: "Deplacez le cadre, ajustez-le par les coins jaunes.",
    }),
    toile,
    element("div", { class: "rangee", style: "margin-top:1rem" }, [
      etatRatio,
      element("button", {
        texte: "Proportion libre",
        onclick: (evenement) => {
          ratioBloque = !ratioBloque;
          evenement.target.textContent = ratioBloque ? "Proportion libre" : "Bloquer la proportion";
          etatRatio.textContent = ratioBloque ? "Proportion jaquette" : "Proportion libre";
          brider();
          dessiner();
        },
      }),
      element("button", { class: "principal pousse", texte: "Utiliser cette image", onclick: valider }),
      element("button", { texte: "Reprendre la photo", onclick: surReprise }),
      element("button", { texte: "Annuler", onclick: fermerFenetre }),
    ]),
  );
}

/** Ouvre la prise de photo, du cadrage jusqu'au recadrage. */
export function ouvrirPhoto({ surValider }) {
  const conteneur = element("div", {});

  // Empilee : cet ecran s'ouvre depuis le formulaire d'un item, qui doit etre
  // retrouve intact ensuite, avec la saisie deja faite.
  ouvrirFenetre(conteneur, { empiler: true });

  const camera = () =>
    etapeCamera(conteneur, (source) =>
      etapeRecadrage(conteneur, source, { surValider, surReprise: camera }),
    );

  camera();
}
