// Export d'une page de partage : un seul fichier HTML, autonome et consultable.
//
// Le besoin : montrer sa collection a quelqu'un sans lui donner acces a la base,
// et sans qu'il ait quoi que ce soit a installer. Un CSV ne se regarde pas, un
// PDF ne se filtre pas, un acces distant demanderait authentification et
// exposition sur internet.
//
// La reponse est une page unique qui embarque tout : donnees, styles, script et
// jaquettes. Elle s'ouvre hors ligne, se depose sur n'importe quel hebergement
// statique, et ne fait aucune requete vers l'exterieur.
//
// **Les jaquettes sont reduites dans le navigateur, pas sur le serveur.** Node
// ne sait pas traiter une image sans bibliotheque native, la ou tout navigateur
// embarque les codecs : chaque image est dessinee dans un canvas a taille
// reduite puis reencodee. Soixante mega-octets d'originaux tiennent ainsi en
// une dizaine, sans ajouter une seule dependance.

import { api } from "../api.js";
import { element, fermerFenetre, icone, notifier, ouvrirFenetre, typesConnus, vider } from "../ui.js";
import { archiver } from "../zip.js";

// Largeur de reencodage. C'est la taille d'affichage reelle d'une vignette dans
// la grille : au-dela on stocke des pixels que personne ne verra, en deca les
// couvertures deviennent floues sur un ecran dense.
const LARGEUR = 220;
const QUALITE = 0.72;

// Champs deliberement absents de l'export. Ils relevent du suivi personnel :
// ou l'objet est range, a qui il est prete, s'il a ete vu, les notes prises.
// Celui qui consulte veut savoir ce qui est possede, pas comment c'est gere.
const EXCLUS = ["emplacement", "prete_a", "vu", "vu_le", "notes", "doublon", "created_at", "updated_at"];

/** Recupere tous les items, page par page : l'API en sert 500 au maximum. */
async function toutLire(surAvancement) {
  const items = [];
  let decalage = 0;
  let total = Infinity;

  while (items.length < total) {
    const page = await api.items({ tri: "titre", limite: 500, decalage });
    total = page.total;
    items.push(...page.items);
    decalage += page.items.length;
    surAvancement(`Lecture du catalogue : ${items.length} sur ${total}`);
    if (page.items.length === 0) break;
  }
  return items;
}

/**
 * Reduit une jaquette et la rend en data URI.
 *
 * Le canvas n'est pas souille : l'image vient de la meme origine que la page,
 * donc `toDataURL` est autorise. Une image qui echoue rend null plutot que de
 * faire echouer tout l'export : mieux vaut une vignette manquante que rien.
 */
function reduireJaquette(url) {
  return new Promise((resoudre) => {
    const image = new Image();
    image.onload = () => {
      try {
        const echelle = Math.min(1, LARGEUR / image.naturalWidth);
        const toile = document.createElement("canvas");
        toile.width = Math.round(image.naturalWidth * echelle);
        toile.height = Math.round(image.naturalHeight * echelle);
        toile.getContext("2d").drawImage(image, 0, 0, toile.width, toile.height);
        resoudre(toile.toDataURL("image/jpeg", QUALITE));
      } catch {
        resoudre(null);
      }
    };
    image.onerror = () => resoudre(null);
    image.src = url;
  });
}

/**
 * Prepare les collections, avec leurs trous.
 *
 * C'est ce qui rend la page utile a celui qui la consulte plutot qu'a celui qui
 * l'envoie : voir d'un coup d'oeil qu'il manque les tomes 4 et 7, donc savoir
 * quoi offrir.
 *
 * `manquants` vient du serveur, qui sait deja deduire les trous et deplier les
 * integrales. Les tomes possedes s'en deduisent par soustraction : le serveur
 * cherche les manques de 1 jusqu'a la cible, donc tout ce qui n'est pas manquant
 * dans cet intervalle est possede. Inutile d'interroger chaque collection une a
 * une pour une information deja implicite.
 */
function collectionsPartagees(series) {
  return series
    .map((serie) => {
      const cible = serie.nb_tomes_total ?? serie.dernier_tome;
      const manquants = serie.manquants ?? [];

      const possedes = [];
      for (let tome = 1; tome <= (cible ?? 0); tome += 1) {
        if (!manquants.includes(tome)) possedes.push(tome);
      }

      return {
        nom: serie.nom,
        type: serie.type,
        nb: serie.nb_items,
        possedes,
        manquants,
        // Un total su change le sens de l'affichage : sans lui on ne peut dire
        // que "complete jusqu'au tome N", jamais "collection complete".
        total: serie.nb_tomes_total ?? null,
      };
    })
    .filter((serie) => serie.nb > 0);
}

/** Ne garde que ce qui est partage, et allege ce qui ne sert pas a l'affichage. */
function fichePartagee(item, vignette) {
  const propre = {};
  for (const [cle, valeur] of Object.entries(item)) {
    if (EXCLUS.includes(cle)) continue;
    if (valeur === null || valeur === "" || (Array.isArray(valeur) && valeur.length === 0)) continue;
    propre[cle] = valeur;
  }

  delete propre.a_jaquette;
  delete propre.jaquette_octets;
  delete propre.serie_id;
  delete propre.source;
  delete propre.tmdb_id;
  delete propre.id;

  // Aplatis : la page partagee n'a ni table ni jointure.
  if (item.serie?.nom) propre.serie = item.serie.nom;
  if (item.intervenants?.length) {
    propre.gens = item.intervenants.map((personne) => ({
      nom: personne.nom,
      role: personne.role,
    }));
  }

  if (vignette) propre.img = vignette;
  return propre;
}

/**
 * Gabarit de la page produite.
 *
 * Volontairement ecrit d'une traite plutot que decoupe : c'est un artefact
 * autonome, qui doit rester lisible et modifiable sans rien connaitre du reste
 * de l'application. Les jetons de couleur sont ceux de CollectIO, pour que la
 * page partagee ait la meme allure que l'originale.
 */
function gabarit({ donnees, series, types, unites, titre, total }) {
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${titre}</title>
<style>
:root{
  --bg:#12141f; --panel:#1c1e2b; --panel2:#232532; --line:#31343f;
  --text:#e9e9ed; --dim:#9397ab; --faint:#75798c; --accent:#9184d9; --accent-fort:#b5abfc;
  --accent-doux:#2b2741; --manque:#e0a44a; --plein:#63c08f;
  color-scheme:dark;
}
@media (prefers-color-scheme:light){
  :root{
    --bg:#dadeef; --panel:#f3f5fe; --panel2:#e9ecf9; --line:#cfd3e5;
    --text:#292b31; --dim:#75798c; --faint:#9397ab; --accent:#5d5294; --accent-fort:#423a6a;
    --accent-doux:#e7e5fe; --manque:#8a5a10; --plein:#2c7a58;
    color-scheme:light;
  }
}
*{box-sizing:border-box}
/* Sans cela, un display: pose par une regle d'auteur l'emporte sur [hidden],
   qui n'est qu'une regle par defaut du navigateur. Les sections cachees
   resteraient visibles. */
[hidden]{display:none !important}
body{margin:0;background:var(--bg);color:var(--text);
  font:14px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  -webkit-font-smoothing:antialiased}
header{position:sticky;top:0;z-index:5;padding:14px 16px;
  background:color-mix(in srgb,var(--bg) 92%,transparent);backdrop-filter:blur(12px);
  border-bottom:1px solid var(--line)}
h1{margin:0;font-size:19px;font-weight:600;letter-spacing:-.02em}
.compte{color:var(--faint);font-size:12.5px;margin-top:2px}
input[type=search]{width:100%;margin-top:12px;padding:11px 13px;font-size:16px;
  border-radius:10px;border:1px solid var(--line);background:var(--panel2);color:inherit}
input[type=search]::placeholder{color:var(--faint)}
.filtres{display:flex;gap:7px;overflow-x:auto;margin-top:10px;padding-bottom:2px;
  scrollbar-width:none}
.filtres::-webkit-scrollbar{display:none}
.filtres button{flex:none;padding:7px 13px;border-radius:8px;border:1px solid var(--line);
  background:var(--panel);color:var(--dim);font-size:13px;cursor:pointer}
.filtres button[aria-pressed=true]{background:var(--accent-doux);color:var(--accent-fort);
  border-color:transparent}
.modes{display:flex;gap:4px;margin-top:11px;padding:3px;border-radius:10px;background:var(--panel2)}
.modes button{flex:1;padding:8px;border:none;border-radius:7px;background:none;color:var(--dim);
  font-size:13.5px;font-weight:500;cursor:pointer}
.modes button[aria-pressed=true]{background:var(--panel);color:var(--text);
  box-shadow:0 1px 3px rgba(0,0,0,.25)}
main{padding:16px}
.grille{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:18px 12px}
@media(min-width:700px){.grille{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}}
.carte{background:none;border:none;padding:0;color:inherit;text-align:left;cursor:pointer;
  display:flex;flex-direction:column;gap:7px}
.img{position:relative;aspect-ratio:2/3;border-radius:3px 8px 8px 3px;overflow:hidden;
  background:var(--panel2);box-shadow:0 8px 16px -8px rgba(0,0,0,.6)}
.img img{width:100%;height:100%;object-fit:cover;display:block}
.vide{display:grid;place-items:center;height:100%;padding:8px;font-size:11px;
  color:var(--faint);text-align:center}
.rang{position:absolute;bottom:6px;left:6px;padding:2px 6px;border-radius:5px;
  font-size:10.5px;font-weight:600;background:rgba(18,20,31,.75);color:#f3f5fe}
.t{font-size:12.5px;font-weight:500;line-height:1.25;
  display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.m{font-size:11px;color:var(--faint)}
dialog{border:none;border-radius:16px;padding:0;max-width:min(660px,92vw);width:100%;
  max-height:86vh;position:relative;background:var(--panel);color:var(--text)}
/* Le display ne se pose que sur [open] : impose sans condition, il annulerait la
   regle du navigateur qui masque une fenetre fermee, et la boite resterait la. */
dialog[open]{display:flex;flex-direction:column}
.corps{overflow:auto}
dialog::backdrop{background:rgba(8,9,15,.7)}
.lien{display:block;margin:0 0 7px;padding:0;border:none;background:none;text-align:left;
  color:var(--accent-fort);font:inherit;font-size:12.5px;font-weight:500;cursor:pointer}
.lien:hover{text-decoration:underline}
.dans{padding:0 20px 20px}
.dans h4{margin:0 0 12px;font-size:13px;font-weight:600;color:var(--dim);
  text-transform:uppercase;letter-spacing:.04em}
.detail{padding:20px;display:grid;grid-template-columns:120px 1fr;gap:18px}
@media(max-width:520px){.detail{grid-template-columns:1fr}.detail .img{max-width:150px}}
/* L'en-tete d'une collection ne se laisse pas empiler : ce qu'on vient y
   chercher, ce sont les manques et les numeros, pas la jaquette. Elle reste
   donc etroite et a cote, meme sur un telephone. */
.detail.entete-serie{grid-template-columns:96px 1fr;gap:16px}
@media(max-width:520px){
  .detail.entete-serie{grid-template-columns:72px 1fr;gap:13px;padding:18px 16px}
  .detail.entete-serie .img{max-width:none}
}
.detail h2{margin:0 0 4px;font-size:19px;font-weight:600}
.chapeau{color:var(--dim);font-size:13px;margin:0 0 12px}
.past{display:inline-block;padding:3px 8px;border-radius:6px;font-size:11.5px;
  background:var(--panel2);color:var(--dim);margin:0 5px 5px 0}
.past.a{background:var(--accent-doux);color:var(--accent-fort)}
.res{font-size:13px;margin:12px 0 0}
.infos{margin-top:14px;font-size:12.5px;color:var(--dim);display:grid;gap:4px}
.fermer{position:absolute;top:12px;right:12px;width:32px;height:32px;border-radius:8px;
  border:1px solid var(--line);background:var(--panel2);color:var(--dim);cursor:pointer;font-size:16px}
.series{display:grid;gap:12px;max-width:820px;margin:0 auto}
.serie{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:13px;
  display:grid;grid-template-columns:54px 1fr;gap:0 14px}
.serie .img{border-radius:2px 6px 6px 2px;box-shadow:0 5px 12px -6px rgba(0,0,0,.6)}
.serie h3{margin:0;font-size:15px;font-weight:600;line-height:1.3}
.serie .m{margin-top:2px}
/* Couverture et titre sont deux zones cliquables distinctes qui menent au meme
   endroit : c'est la ou l'on cliquerait spontanement pour entrer. Les numeros
   restent des boutons a part, un bouton ne pouvant en contenir un autre. */
.serie-couv{grid-column:1;grid-row:1/span 3;align-self:start;padding:0;border:none;
  background:none;cursor:pointer;width:100%}
.serie-titre{grid-column:2;grid-row:1;padding:0;border:none;background:none;color:inherit;
  font:inherit;text-align:left;cursor:pointer}
.serie-titre:hover h3{color:var(--accent-fort)}
.serie-couv:hover .img{outline:2px solid var(--accent);outline-offset:2px}
.tomes{grid-column:2;display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}
/* Meme codage que l'application : le possede est plein et cerne d'accent, le
   manquant est evide et pointille. La difference doit se lire sans lire les
   chiffres. */
.tome{min-width:31px;height:31px;padding:0 8px;border-radius:8px;font-size:12.5px;font-weight:600;
  font-variant-numeric:tabular-nums;display:grid;place-items:center;font-family:inherit;
  background:var(--accent-doux);border:1px solid var(--accent);color:var(--accent-fort)}
button.tome{cursor:pointer}
button.tome:hover{background:var(--accent);color:var(--bg)}
.tome.absent{background:none;border-style:dashed;border-color:var(--line);color:var(--faint)}
.etat{grid-column:2;margin-top:10px;font-size:12.5px;font-weight:500}
.etat.manque{color:var(--manque)}
.etat.plein{color:var(--plein)}
.bilan{max-width:820px;margin:0 auto 14px;padding:12px 14px;border-radius:10px;
  background:var(--panel);border:1px solid var(--line);font-size:13px;color:var(--dim)}
.bilan b{color:var(--manque)}
.bilan button{margin-left:9px;padding:5px 11px;border-radius:7px;border:1px solid var(--line);
  background:var(--panel2);color:var(--dim);font-size:12.5px;font-family:inherit;cursor:pointer}
.bilan button[aria-pressed=true]{background:var(--accent-doux);color:var(--accent-fort);
  border-color:transparent}
.rien{padding:50px 20px;text-align:center;color:var(--dim)}
footer{padding:26px 16px 40px;text-align:center;color:var(--faint);font-size:11.5px}
</style>
</head>
<body>
<header>
  <h1>${titre}</h1>
  <div class="compte" id="compte">${total} objets</div>
  <input type="search" id="q" placeholder="Titre, auteur, serie, editeur..." autocomplete="off">
  <div class="modes">
    <button id="m-objets" type="button" aria-pressed="true">Objets</button>
    <button id="m-series" type="button" aria-pressed="false">Collections</button>
  </div>
  <div class="filtres" id="filtres"></div>
</header>
<main>
  <div class="bilan" id="bilan" hidden></div>
  <div class="grille" id="grille"></div>
  <div class="series" id="series" hidden></div>
</main>
<footer>Catalogue exporte le ${new Date().toLocaleDateString("fr-FR")}. Page autonome, aucune donnee n'est envoyee.</footer>
<dialog id="fiche"></dialog>
<script>
const OBJETS = ${JSON.stringify(donnees)};
const SERIES = ${JSON.stringify(series)};
const TYPES = ${JSON.stringify(types)};
const UNITES = ${JSON.stringify(unites)};

const grille = document.getElementById("grille");
const zoneSeries = document.getElementById("series");
const bilan = document.getElementById("bilan");
const champ = document.getElementById("q");
const compte = document.getElementById("compte");
const dialogue = document.getElementById("fiche");
let filtre = "";
let mode = "objets";
let aCompleter = false;

// Les jaquettes ne sont posees qu'a l'approche de l'ecran. Elles vivent toutes
// en memoire, mais decoder sept cents images d'un coup fige un telephone.
const guetteur = new IntersectionObserver((entrees) => {
  for (const e of entrees) {
    if (!e.isIntersecting) continue;
    const img = e.target;
    if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
    guetteur.unobserve(img);
  }
}, { rootMargin: "300px" });

// Personne ne tape "Asterix et Obelix" avec ses accents dans une barre de
// recherche. On compare donc des textes debarrasses de leurs signes : la forme
// decomposee separe la lettre de son accent, qu'il suffit alors de retirer.
const aplatir = (texte) => String(texte).toLowerCase()
  .normalize("NFD").replace(/[\\u0300-\\u036f]/g, "");

const texteDe = (o) => aplatir([o.titre, o.titre_original, o.serie, o.editeur, o.annee_oeuvre,
  o.resume, (o.genres || []).join(" "), (o.gens || []).map(g => g.nom).join(" "),
  TYPES[o.type]].filter(Boolean).join(" "));

for (const o of OBJETS) o._t = texteDe(o);

const rang = (o) => {
  if (!o.tome) return null;
  const lettre = UNITES[o.type] === "saison" ? "S" : "T";
  return o.tome_fin && o.tome_fin > o.tome
    ? lettre + ". " + o.tome + "-" + o.tome_fin
    : lettre + ". " + o.tome;
};

function carte(o, depuis) {
  const b = document.createElement("button");
  b.className = "carte";
  b.onclick = () => ouvrir(o, depuis);

  const boite = document.createElement("div");
  boite.className = "img";
  if (o.img) {
    const img = document.createElement("img");
    img.alt = ""; img.dataset.src = o.img; img.loading = "lazy";
    boite.append(img); guetteur.observe(img);
  } else {
    const v = document.createElement("div");
    v.className = "vide"; v.textContent = o.titre;
    boite.append(v);
  }
  const r = rang(o);
  if (r) { const s = document.createElement("span"); s.className = "rang"; s.textContent = r; boite.append(s); }

  const t = document.createElement("div"); t.className = "t"; t.textContent = o.titre;
  const m = document.createElement("div"); m.className = "m";
  m.textContent = [o.annee_oeuvre, TYPES[o.type]].filter(Boolean).join(" - ");

  b.append(boite, t, m);
  return b;
}

/**
 * Pose un contenu dans la fenetre, avec sa croix de fermeture.
 *
 * La croix reste hors de la zone qui defile : sur une collection de quarante
 * tomes, le contenu est long, et une croix qui disparait vers le haut laisse
 * l'impression d'etre enferme.
 */
function poser(contenu) {
  dialogue.innerHTML = "";
  const corps = document.createElement("div"); corps.className = "corps";
  corps.append(contenu);

  const croix = document.createElement("button");
  croix.className = "fermer"; croix.type = "button"; croix.textContent = "\\u00d7";
  croix.setAttribute("aria-label", "Fermer");
  croix.onclick = () => dialogue.close();

  dialogue.append(croix, corps);
  if (!dialogue.open) dialogue.showModal();
  corps.scrollTop = 0;
}

/** Bouton de navigation interne a la fenetre : retour, ou passage a la collection. */
function lien(texte, action) {
  const b = document.createElement("button");
  b.className = "lien"; b.type = "button"; b.textContent = texte;
  b.onclick = action;
  return b;
}

function ouvrir(o, depuis) {
  const d = document.createElement("div"); d.className = "detail";

  const boite = document.createElement("div"); boite.className = "img";
  if (o.img) { const i = document.createElement("img"); i.src = o.img; i.alt = ""; boite.append(i); }
  else { const v = document.createElement("div"); v.className = "vide"; v.textContent = o.titre; boite.append(v); }

  const droite = document.createElement("div");

  // Venu d'une collection, on peut y retourner ; venu d'ailleurs, on peut y
  // entrer. Dans les deux cas la fiche ne mene pas a une impasse.
  const serie = depuis || SERIE_PAR_NOM[o.serie];
  if (serie) {
    droite.append(depuis
      ? lien("Retour a " + serie.nom, () => ouvrirSerie(serie))
      : lien("Voir la collection " + serie.nom, () => ouvrirSerie(serie)));
  }

  const h = document.createElement("h2"); h.textContent = o.titre;
  const c = document.createElement("p"); c.className = "chapeau";
  c.textContent = [o.annee_oeuvre, o.editeur, o.serie && (o.serie + (o.tome ? " " + rang(o) : ""))]
    .filter(Boolean).join(" - ");
  droite.append(h, c);

  const past = document.createElement("div");
  const p = (texte, accent) => { const s = document.createElement("span");
    s.className = "past" + (accent ? " a" : ""); s.textContent = texte; past.append(s); };
  p(TYPES[o.type] || o.type, true);
  if (o.plateforme) p(o.plateforme);
  for (const s of o.supports || []) p(s.quantite > 1 ? s.support + " x" + s.quantite : s.support);
  for (const g of o.genres || []) p(g);
  droite.append(past);

  if (o.resume) { const r = document.createElement("p"); r.className = "res"; r.textContent = o.resume; droite.append(r); }

  const infos = document.createElement("div"); infos.className = "infos";
  const ligne = (l, v) => { if (!v) return; const e = document.createElement("div");
    e.textContent = l + " : " + v; infos.append(e); };
  ligne("Duree", o.duree_min && o.duree_min + " min");
  ligne("Pages", o.nb_pages);
  ligne("Titre original", o.titre_original !== o.titre ? o.titre_original : null);
  ligne("Contenu", o.contenu);
  for (const role of Object.keys(o.gens ? Object.fromEntries((o.gens||[]).map(g=>[g.role,1])) : {}))
    ligne(role, (o.gens||[]).filter(g=>g.role===role).map(g=>g.nom).join(", "));
  droite.append(infos);

  if (o.bande_annonce) {
    const b = document.createElement("a");
    b.className = "past a"; b.href = o.bande_annonce;
    b.target = "_blank"; b.rel = "noopener noreferrer";
    b.style.textDecoration = "none"; b.style.marginTop = "12px"; b.style.display = "inline-block";
    b.textContent = "Voir la bande-annonce";
    droite.append(b);
  }

  d.append(boite, droite);
  poser(d);
}

// --- Collections -----------------------------------------------------------

const unite = (type) => UNITES[type] === "saison" ? "saison" : "tome";

// Jaquette representative d'une collection : celle du plus petit tome qui en a
// une. Meme regle que l'application, pour que la couverture ne change pas d'un
// export a l'autre. Rien n'est duplique : on pointe l'image deja embarquee.
const COUV = {};
const PAR_SERIE = {};
for (const o of OBJETS) {
  if (!o.serie) continue;
  (PAR_SERIE[o.serie] = PAR_SERIE[o.serie] || []).push(o);
  if (!o.img) continue;
  const tenant = COUV[o.serie];
  if (!tenant || (o.tome || 9999) < (tenant.tome || 9999)) COUV[o.serie] = o;
}

for (const s of SERIES) s._t = aplatir(s.nom + " " + (TYPES[s.type] || ""));

/** Retrouve l'objet qui couvre un numero, integrales comprises. */
function objetDuTome(nom, numero) {
  return (PAR_SERIE[nom] || []).find((o) => {
    if (o.tome == null) return false;
    const fin = o.tome_fin && o.tome_fin > o.tome ? o.tome_fin : o.tome;
    return numero >= o.tome && numero <= fin;
  });
}

/** "4, 7 et 12", tronquee quand la liste devient illisible. */
function enumerer(nombres) {
  const vus = nombres.slice(0, 12);
  const reste = nombres.length - vus.length;
  if (reste > 0) return vus.join(", ") + " et " + reste + " autres";
  const coupure = vus.join(", ").lastIndexOf(", ");
  const texte = vus.join(", ");
  return coupure === -1 ? texte : texte.slice(0, coupure) + " et " + texte.slice(coupure + 2);
}

const SERIE_PAR_NOM = {};
for (const s of SERIES) SERIE_PAR_NOM[s.nom] = s;

/** Dernier numero connu : il borne la grille, au-dela on inventerait des tomes. */
const borne = (s) => Math.max(0, ...s.possedes, ...s.manquants);

function jaquetteSerie(s, differee) {
  const boite = document.createElement("div");
  boite.className = "img";
  const couv = COUV[s.nom];
  if (!couv) {
    const v = document.createElement("div"); v.className = "vide"; v.textContent = s.nom;
    boite.append(v);
    return boite;
  }
  const i = document.createElement("img"); i.alt = "";
  if (differee) { i.dataset.src = couv.img; i.loading = "lazy"; guetteur.observe(i); }
  else { i.src = couv.img; }
  boite.append(i);
  return boite;
}

function grilleTomes(s) {
  const dernier = borne(s);
  if (dernier === 0) return null;

  const tomes = document.createElement("div"); tomes.className = "tomes";
  for (let numero = 1; numero <= dernier; numero += 1) {
    // La couleur dit la possession, le clic dit qu'une fiche existe : un tome
    // possede via une integrale peut n'avoir aucune fiche propre a ouvrir.
    const possede = s.manquants.indexOf(numero) === -1;
    const objet = possede ? objetDuTome(s.nom, numero) : null;

    const marque = document.createElement(objet ? "button" : "span");
    marque.className = possede ? "tome" : "tome absent";
    marque.textContent = numero;
    if (objet) {
      marque.type = "button";
      marque.title = objet.titre;
      marque.onclick = () => ouvrir(objet, s);
    } else {
      marque.title = unite(s.type) + " " + numero + (possede ? "" : " : manquant");
    }
    tomes.append(marque);
  }
  return tomes;
}

function ligneEtat(s) {
  const etat = document.createElement("div");
  const dernier = borne(s);
  if (s.manquants.length > 0) {
    etat.className = "etat manque";
    etat.textContent = "A offrir : " + unite(s.type) + (s.manquants.length > 1 ? "s " : " ")
      + enumerer(s.manquants);
  } else if (s.total) {
    etat.className = "etat plein";
    etat.textContent = "Collection complete";
  } else if (dernier > 0) {
    // Sans total connu, on ne peut affirmer que l'absence de trou.
    etat.className = "etat plein";
    etat.textContent = "Complete jusqu'au " + unite(s.type) + " " + dernier;
  } else {
    etat.className = "etat"; etat.style.color = "var(--faint)";
    etat.textContent = "Sans numerotation";
  }
  return etat;
}

const descriptionSerie = (s) =>
  [TYPES[s.type] || s.type, s.nb + (s.nb > 1 ? " objets" : " objet")].filter(Boolean).join(" - ");

function carteSerie(s) {
  const bloc = document.createElement("div");
  bloc.className = "serie";

  const couverture = document.createElement("button");
  couverture.className = "serie-couv"; couverture.type = "button";
  couverture.setAttribute("aria-label", "Ouvrir " + s.nom);
  couverture.onclick = () => ouvrirSerie(s);
  couverture.append(jaquetteSerie(s, true));

  const entete = document.createElement("button");
  entete.className = "serie-titre"; entete.type = "button";
  entete.onclick = () => ouvrirSerie(s);
  const titre = document.createElement("h3"); titre.textContent = s.nom;
  const meta = document.createElement("div"); meta.className = "m";
  meta.textContent = descriptionSerie(s);
  entete.append(titre, meta);

  bloc.append(couverture, entete);
  const tomes = grilleTomes(s);
  if (tomes) bloc.append(tomes);
  bloc.append(ligneEtat(s));
  return bloc;
}

/** Ouvre une collection : son etat, ses numeros, et tout ce qu'elle contient. */
function ouvrirSerie(s) {
  const bloc = document.createElement("div");

  const haut = document.createElement("div"); haut.className = "detail entete-serie";
  const droite = document.createElement("div");

  const h = document.createElement("h2"); h.textContent = s.nom;
  const c = document.createElement("p"); c.className = "chapeau";
  c.textContent = descriptionSerie(s) + (s.total ? " - " + s.total + " au total" : "");
  droite.append(h, c, ligneEtat(s));

  const tomes = grilleTomes(s);
  if (tomes) droite.append(tomes);

  haut.append(jaquetteSerie(s, false), droite);

  // Les objets de la collection, ranges comme sur une etagere. Ils sont peu
  // nombreux : leurs jaquettes sont posees tout de suite, l'observateur ne
  // verrait rien de ce qui est dans une fenetre qui defile pour son compte.
  const objets = (PAR_SERIE[s.nom] || []).slice().sort((a, b) => {
    const ra = a.tome == null ? Infinity : a.tome;
    const rb = b.tome == null ? Infinity : b.tome;
    return ra - rb || String(a.titre).localeCompare(String(b.titre), "fr");
  });

  bloc.append(haut);
  if (objets.length > 0) {
    const dans = document.createElement("div"); dans.className = "dans";
    const t = document.createElement("h4");
    t.textContent = objets.length > 1 ? objets.length + " objets possedes" : "1 objet possede";
    const g = document.createElement("div"); g.className = "grille";
    for (const o of objets) g.append(carte(o, s));
    for (const img of g.querySelectorAll("img[data-src]")) {
      img.src = img.dataset.src; delete img.dataset.src; guetteur.unobserve(img);
    }
    dans.append(t, g);
    bloc.append(dans);
  }

  poser(bloc);
}

function rendreBilan() {
  const troues = SERIES.filter((s) => s.manquants.length > 0);
  const manques = troues.reduce((somme, s) => somme + s.manquants.length, 0);

  bilan.innerHTML = "";
  const texte = document.createElement("span");
  texte.append(SERIES.length + (SERIES.length > 1 ? " collections. " : " collection. "));
  if (manques > 0) {
    const fort = document.createElement("b");
    fort.textContent = troues.length + (troues.length > 1 ? " incompletes" : " incomplete")
      + ", " + manques + (manques > 1 ? " numeros manquants" : " numero manquant");
    texte.append(fort, ".");
  } else {
    texte.append("Aucun manque connu.");
  }
  bilan.append(texte);

  if (manques === 0) return;
  const bouton = document.createElement("button");
  bouton.type = "button";
  bouton.textContent = aCompleter ? "Revoir toutes les collections" : "Voir seulement celles-la";
  bouton.setAttribute("aria-pressed", String(aCompleter));
  bouton.onclick = () => { aCompleter = !aCompleter; rendre(); };
  bilan.append(bouton);
}

// --- Rendu -----------------------------------------------------------------

function rendreObjets(q) {
  const vus = OBJETS.filter(o => (!filtre || o.type === filtre) && (!q || o._t.includes(q)));

  grille.innerHTML = "";
  if (vus.length === 0) {
    const v = document.createElement("div"); v.className = "rien";
    v.textContent = "Aucun resultat.";
    grille.append(v);
  } else {
    const lot = document.createDocumentFragment();
    for (const o of vus) lot.append(carte(o));
    grille.append(lot);
  }
  compte.textContent = vus.length + (vus.length > 1 ? " objets" : " objet")
    + (vus.length !== OBJETS.length ? " sur " + OBJETS.length : "");
}

function rendreSeries(q) {
  const vues = SERIES.filter(s => (!filtre || s.type === filtre) && (!q || s._t.includes(q))
    && (!aCompleter || s.manquants.length > 0));

  rendreBilan();
  zoneSeries.innerHTML = "";
  if (vues.length === 0) {
    const v = document.createElement("div"); v.className = "rien";
    v.textContent = "Aucune collection.";
    zoneSeries.append(v);
  } else {
    const lot = document.createDocumentFragment();
    for (const s of vues) lot.append(carteSerie(s));
    zoneSeries.append(lot);
  }
  compte.textContent = vues.length + (vues.length > 1 ? " collections" : " collection")
    + (vues.length !== SERIES.length ? " sur " + SERIES.length : "");
}

function rendre() {
  const q = aplatir(champ.value.trim());
  const series = mode === "series";

  grille.hidden = series;
  zoneSeries.hidden = !series;
  bilan.hidden = !series;
  champ.placeholder = series ? "Nom d'une collection..." : "Titre, auteur, serie, editeur...";

  if (series) rendreSeries(q); else rendreObjets(q);
}

const zone = document.getElementById("filtres");
const presents = [...new Set(OBJETS.map(o => o.type))]
  .sort((a, b) => Object.keys(TYPES).indexOf(a) - Object.keys(TYPES).indexOf(b));
for (const [cle, libelle] of [["", "Tout"], ...presents.map(t => [t, TYPES[t] || t])]) {
  const b = document.createElement("button");
  b.textContent = libelle;
  b.setAttribute("aria-pressed", String(cle === ""));
  b.onclick = () => {
    filtre = cle;
    for (const autre of zone.children) autre.setAttribute("aria-pressed", String(autre === b));
    rendre();
  };
  zone.append(b);
}

const ongletObjets = document.getElementById("m-objets");
const ongletSeries = document.getElementById("m-series");
const basculer = (vers) => {
  mode = vers;
  ongletObjets.setAttribute("aria-pressed", String(vers === "objets"));
  ongletSeries.setAttribute("aria-pressed", String(vers === "series"));
  rendre();
};
ongletObjets.onclick = () => basculer("objets");
ongletSeries.onclick = () => basculer("series");

champ.addEventListener("input", rendre);
dialogue.addEventListener("click", (e) => { if (e.target === dialogue) dialogue.close(); });
// Une fenetre fermee garde son contenu : il resterait des vignettes invisibles
// dans la page, que la recherche et les clics pourraient encore atteindre.
dialogue.addEventListener("close", () => { dialogue.innerHTML = ""; });
rendre();
</script>
</body>
</html>
`;
}

/** Ecran de preparation : avancement, puis telechargement. */
export async function ouvrirPartage() {
  const etat = element("p", { class: "compteur", texte: "Preparation..." });
  const piste = element("div", { class: "piste" }, [element("span", { style: "width:0%" })]);
  const barre = piste.firstChild;

  const boite = element("div", { class: "formulaire" }, [
    element("h2", { style: "font-size:23px;font-weight:500", texte: "Preparer un partage" }),
    element("p", {
      class: "sous-titre",
      style: "margin-bottom:16px",
      texte: "Une page unique, consultable hors ligne, sans acces a la base : les objets, et les collections avec leurs tomes manquants. Les jaquettes sont reduites au passage, la preparation prend une minute ou deux.",
    }),
    piste,
    etat,
  ]);
  ouvrirFenetre(boite);

  const avancer = (texte, part) => {
    etat.textContent = texte;
    if (part !== undefined) barre.style.width = `${Math.round(part * 100)}%`;
  };

  try {
    const items = await toutLire((texte) => avancer(texte, 0));

    const donnees = [];
    for (const [rang, item] of items.entries()) {
      // La liste ne transporte ni le nom de la serie ni les intervenants. Une
      // lecture par objet les ramene ; c'est une requete locale sur un fichier
      // SQLite, negligeable a cote du reencodage de l'image.
      const complet = await api.item(item.id).catch(() => item);

      const vignette = item.a_jaquette
        ? await reduireJaquette(
            `/api/items/${item.id}/jaquette?v=${encodeURIComponent(item.updated_at ?? "")}`,
          )
        : null;

      donnees.push(fichePartagee(complet, vignette));
      if (rang % 10 === 0 || rang === items.length - 1) {
        avancer(`Reduction des jaquettes : ${rang + 1} sur ${items.length}`, (rang + 1) / items.length);
      }
    }

    avancer("Lecture des collections...");
    const series = collectionsPartagees((await api.series()).series ?? []);

    const types = Object.fromEntries(typesConnus().map((type) => [type.cle, type.libelle]));
    const unites = Object.fromEntries(typesConnus().map((type) => [type.cle, type.unite]));

    const html = gabarit({
      donnees,
      series,
      types,
      unites,
      titre: "Ma collection",
      total: donnees.length,
    });

    avancer("Preparation de l'archive...", 1);

    const jour = new Date().toISOString().slice(0, 10);
    const page = new Blob([html], { type: "text/html;charset=utf-8" });

    // Le fichier s'appelle `index.html` DANS l'archive : c'est le nom que tout
    // hebergeur statique sert par defaut a la racine. Produire directement la
    // forme attendue evite d'avoir a renommer le telechargement puis a le ranger
    // dans un dossier avant de le deposer.
    const archive = await archiver("index.html", html);

    const telechargement = (blob, nom, libelle, classe) => {
      const lien = element("a", { class: classe, href: URL.createObjectURL(blob), download: nom });
      lien.append(icone("download-simple"), libelle);
      return lien;
    };

    const poids = (blob) => `${(blob.size / 1048576).toFixed(1)} Mo`;

    vider(boite).append(
      element("h2", { style: "font-size:23px;font-weight:500", texte: "Page prete" }),
      element("p", {
        class: "sous-titre",
        texte: `${donnees.length} objets. L'archive contient un fichier index.html, deja au format attendu par un hebergeur : deposez-la telle quelle, sans la decompresser ni la renommer.`,
      }),
      element("p", {
        class: "sous-titre",
        style: "margin-bottom:16px",
        texte: `La page seule sert a la consulter tout de suite, ou a l'envoyer a quelqu'un directement.`,
      }),
      element("div", { class: "rangee" }, [
        telechargement(archive, `collection-${jour}.zip`, `Archive a mettre en ligne (${poids(archive)})`, "bouton valider"),
        telechargement(page, `collection-${jour}.html`, `Page seule (${poids(page)})`, "bouton"),
        element("button", { class: "bouton neutre", type: "button", texte: "Fermer", onclick: fermerFenetre }),
      ]),
    );
  } catch (erreur) {
    notifier(erreur.message, "erreur");
    avancer(`Echec : ${erreur.message}`);
  }
}
