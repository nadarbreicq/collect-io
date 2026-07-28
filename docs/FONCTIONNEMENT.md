# FONCTIONNEMENT.md - CollectIO

Recapitulatif du fonctionnement de l'application : le parcours des donnees, les sources
de metadonnees, le modele de donnees et les ecrans. C'est le document de reference pour
comprendre le projet ou le reprendre.

Chaque choix de conception est accompagne de son motif, dans une section "Pourquoi ces
choix" ou en commentaire du code concerne.

## Vue d'ensemble

CollectIO est un catalogue personnel d'objets physiques : boitiers DVD / Blu-ray / 4K / VHS
(films, series, documentaires, spectacles, concerts), albums de BD, tomes de manga,
artbooks. Le principe directeur est simple :

> Un objet physique = une ligne dans la base.

Deux Blu-ray du meme film (une edition simple et une edition collector) sont deux lignes.
Trente tomes d'un manga sont trente lignes. Un coffret integrale est UNE ligne (c'est un
seul objet physique), avec le nombre d'elements qu'il contient note dans la fiche.

Une integrale papier couvrant plusieurs tomes reste elle aussi une seule ligne : elle
porte le premier rang dans `tome` et le dernier dans `tome_fin`, et le suivi des
manques deplie l'intervalle. Creer une ligne par tome couvert aurait contredit la regle
et fausse tous les comptages d'objets.

L'application est un serveur Node.js qui expose une API HTTP et sert une interface web.
Elle tourne sur le reseau local uniquement.

## Organisation du code

    src/
      server.js          assemblage : API, fichiers statiques, sauvegarde planifiee
      db.js              ouverture de la base et reglages SQLite
      schema.sql         les six tables, en SQL lisible
      routes/api.js      toutes les routes HTTP
      models/            acces aux donnees : items, series, personnes, types
      migrations.js      evolutions du schema, rejouables sans dommage
      services/          logique metier sans lien avec HTTP
    public/
      index.html         coquille de l'interface : en-tete, rail, modale
      styles.css         feuille de style unique, jetons du systeme de design
      icones.svg         sprite des icones employees, injecte au demarrage
      polices/           Inter, trois graisses, sous-ensemble latin
      js/                modules du navigateur, un par ecran

Trois couches, avec une regle simple : **une couche ne saute jamais par-dessus la
suivante**. Une route ne fait pas de SQL, un modele ne connait pas HTTP, un service ne
sait pas qu'une base existe. C'est ce qui permet de tester la resolution d'un
code-barres sans lancer le serveur, ou de changer de source de metadonnees sans
toucher aux routes.

Le projet n'utilise que deux dependances, `express` et `better-sqlite3`. Tout le reste
vient de Node : le client HTTP (`fetch`), la lecture du fichier `.env`
(`--env-file-if-exists`), le rechargement a chaud (`--watch`). Cela evite les centaines
de paquets qu'un projet Node accumule d'ordinaire, et autant d'occasions de casse.

L'interface n'a pas de dependance non plus : ni framework, ni etape de construction.
Le navigateur charge directement les modules de `public/js/`. La police et les icones
sont **servies depuis le depot**, jamais depuis un CDN : l'application doit fonctionner
sans acces reseau, et aucune requete ne doit partir vers un tiers a l'ouverture d'une
page. Inter pese 24 Kio par graisse en sous-ensemble latin ; les icones sont reduites a
un sprite SVG des seuls traces employes, soit 22 Kio la ou la fonte complete du
catalogue en pesait dix fois plus.

## Le parcours d'un item, du scan a la fiche

C'est le coeur du fonctionnement. Il se decoupe en trois temps volontairement separes.

### 1. Le scan (rapide, hors ligne)

Le PC est equipe d'un lecteur de codes-barres USB. Ce type d'appareil se comporte comme un
clavier : il "tape" le code EAN puis valide par un Entree. Il n'y a donc aucune API
navigateur, aucune permission camera, aucune dependance a un modele de navigateur.

Dans l'interface, un champ de saisie garde le focus en permanence :

    bip -> le code s'ecrit dans le champ -> Entree -> la ligne rejoint la file -> le champ se vide

On enchaine ainsi des dizaines de boitiers sans jamais toucher la souris ni attendre le
reseau. Les codes s'accumulent dans une file d'attente locale.

Note technique : la piste "webcam sur PC" a ete abandonnee. L'API navigateur
`BarcodeDetector` n'existe sur ordinateur que sous macOS et ChromeOS ; ni Chrome, ni Opera,
ni Firefox ne la fournissent sous Linux. Elle reste utilisable plus tard cote telephone
(Chrome Android la supporte bien).

### 2. Le traitement par lot (en ligne)

Une fois la file remplie, on lance le traitement. Pour chaque code, l'application interroge
les sources de metadonnees dans l'ordre et constitue une fiche candidate.

    EAN / ISBN
       |
       +--> BnF (catalogue general, API SRU)      -> titre fiable, annee, auteurs, editeur
       |      \
       |       (rien) --> UPCitemdb               -> un titre, brut, en dernier recours
       |
       +--> TMDB (si film ou serie)               -> jaquette, casting, resume, genres
       |
       +--> Google Books (si BD ou manga)         -> couverture, resume, nb de pages
       |
       v
    fiche candidate

UPCitemdb prend exactement la place de la BnF dans cette chaine : elle ne fournit pas
une fiche mais un TITRE, que l'enrichissement traite ensuite comme n'importe quel autre.
Ce titre est un intitule d'annonce de place de marche, bruyant et souvent abime :

    "Asterix & Cleopatra ( Ast rix et Cl opatre ) [ NON-USA FORMAT, PAL, Reg.0 Import ]"

Un nettoyage retire les crochets, les mentions de format et de region, et la variante
entre parentheses -- souvent celle dont les accents ont ete perdus. Le titre nettoye
tombe alors sous le seuil de ressemblance de TMDB, ce qui est **voulu** : la fiche arrive
marquee incertaine, avec ses propositions, et se confirme d'un clic. Abaisser le seuil
pour ces cas reintroduirait les rapprochements silencieusement faux que ce seuil existe
precisement pour empecher.

Elle n'est appelee qu'en tout dernier, jamais en amont : son palier gratuit est plafonne
a une centaine de requetes par jour, qu'un seul traitement par lot epuiserait.

### 3. La validation (manuelle, assumee)

Aucune source ne resout 100 % des codes-barres : imports etrangers, editions anciennes,
coffrets promotionnels passent au travers. L'application presente donc les fiches candidates
et on valide, corrige ou complete a la main. Les codes non resolus basculent sur une
recherche par titre.

Cette etape est un choix, pas un pis-aller : elle est aussi le moment ou l'on renseigne ce
qu'aucune API ne peut savoir (emplacement dans la maison, doublon assume, etat).

## Les sources de metadonnees

| Source | Role | Cle API | Couverture |
|---|---|---|---|
| BnF, catalogue general (API SRU) | Resoudre un EAN ou un ISBN en titre/annee/auteur | Aucune | Depot legal francais : tres bonne sur les editions commercialisees en France, nulle sur les imports |
| TMDB | Enrichir films et series : jaquette, casting, resume, genres | Oui, gratuite | Internationale, excellente, mais ne connait PAS les codes-barres |
| Google Books | Enrichir BD et mangas : couverture, resume, pagination | Recommandee (quota par IP sans cle) | Bonne via ISBN |
| Open Library | Dernier recours pour les livres : titre, auteur, couverture | Aucune | Faible sur les BD et mangas francais, correcte sur les romans courants |
| RAWG | Jeux video : jaquette, annee, plateformes, genres | Oui, gratuite | Toutes machines, plus de 800 000 titres. Ne connait PAS les codes-barres |
| Wikipedia | Repli sans cle pour les jeux | Aucune | Tres limitee : son API exclut les images non libres, donc les jaquettes de jeux |
| UPCitemdb | Dernier recours pour resoudre un code-barres inconnu de tous | Aucune (palier d'essai, 100 requetes par jour) | Generaliste. Reconnait des imports et des DVD anciens que le depot legal ignore |

Ordre d'appel pour un ISBN : BnF, puis Google Books, puis Open Library. Chacune ne
comble que ce qui manque encore. Sans cle Google Books, le quota par adresse IP est
epuise des les premiers lots et repond 429 : c'est precisement le cas ou Open Library
prend le relais, ce qui justifie sa presence malgre sa couverture limitee.

### Le cas particulier des jeux video

Aucune des sources historiques ne couvre le jeu. Cherche parmi les films, un jeu
ramenait des adaptations au cinema, ou des captures venues de sites de telechargement.
Une categorie de recherche dediee corrige cela, servie par RAWG.

La ou le bat blesse : **aucune base gratuite ne fait le lien entre un code-barres et un
jeu**. RAWG indexe des OEUVRES, pas des editions ; elle sait ce qu'est Watch Dogs, pas
quel boitier porte tel EAN. Le depot legal francais couvre mal le jeu, et UPCitemdb n'y
change rien. Pour un jeu, la voie est donc la recherche **par titre**, le code-barres
etant saisi a la main ensuite -- il ne sert alors qu'a identifier l'exemplaire lors d'un
scan ulterieur, et a declencher l'alerte doublon.

Wikipedia a ete branchee en repli sans cle, puis retrogradee : son API `pageimages`
**exclut deliberement les images non libres**, or une jaquette de jeu l'est toujours.
Verifie sur Watch Dogs, Mario Kart 8 et Ocarina of Time : aucune image par cette voie.
Elle ne remonte que des logos et des illustrations libres, et melangee aux resultats de
RAWG elle salissait la grille de choix. Tant que RAWG repond, il repond seul.

### Le cas particulier des jaquettes de BD, comics et mangas

C'est le point faible assume de la chaine automatique, et il vaut d'etre explique.

La BnF identifie parfaitement l'ouvrage mais ne fournit aucune image : son service de
couvertures a ete teste et repond en erreur. La recherche **par ISBN** d'Open Library
echoue sur la plupart des editions francaises. Google Books est la source la plus
prometteuse mais exige une cle pour etre utilisable en lot.

Les pistes ecartees apres essai :

| Piste | Verdict |
|---|---|
| Service de couvertures de la BnF | Repond HTTP 500 |
| Bedetheque, BDGest | Bases tres completes mais aucune API publique |
| MangaDex | Gratuite et sans cle, couvertures par tome, mais **uniquement les editions japonaises** : inutilisable pour un catalogue qui distingue les editions |

Ce qui fonctionne reellement : la recherche **par titre** d'Open Library. Contrairement a
sa recherche par ISBN, elle retrouve les editions francaises avec leur couverture,
tome par tome (verifie sur Asterix, Blacksad, Gunnm : dix propositions illustrees).

Elle n'est en revanche jamais appliquee automatiquement, car la couverture trouvee peut
appartenir a une autre edition que celle possedee, ce que ce catalogue cherche
justement a distinguer. Elle alimente l'ecran de choix, ou les jaquettes sont affichees
et ou c'est l'utilisateur qui tranche.

Et pour le reste, deux chemins manuels, concus pour etre rapides :

**La photographie.** C'est la reponse la plus fiable, et elle repose sur une evidence :
les objets sont physiquement la. Les photographier donne la jaquette de l'edition
reellement possedee, ce qu'aucune base ne peut garantir. L'ecran affiche un repere jaune
a la proportion d'une jaquette, puis propose un recadrage ajustable par les coins, avec
la proportion verrouillee ou libre. L'image sort en JPEG bornee a 1000 pixels de large,
soit une dizaine de kilo octets, et emprunte le meme chemin que les jaquettes
telechargees.

Une contrainte a connaitre : le navigateur n'ouvre la camera que dans un **contexte
securise**. `http://localhost:3000` en fait partie, une adresse http en reseau local
non. L'ecran detecte le cas et l'explique au lieu de rester noir. Le jour ou la
consultation depuis le telephone sera mise en place, il faudra passer l'application en
HTTPS pour photographier depuis l'appareil.

**L'import** : coller depuis le presse-papier, glisser une image ou un lien depuis un
autre onglet, choisir un fichier, ou donner une adresse.

Le point important : **TMDB n'a aucune recherche par code-barres**. Un EAN identifie une
edition commerciale (un produit d'un editeur), pas une oeuvre. C'est la BnF qui fait le pont
entre les deux, parce que le depot legal enregistre les videogrammes avec leur EAN.

Exemples reels verifies :

    EAN  3475001058171 -> BnF -> "Arctic", 2019, Warner home video France, real. Joe Penna
    ISBN 9782505069898 -> BnF -> "Ryle & Louis. 01", 2018, Kana, Nana Natsunishi

Piste de secours en cas de trou de couverture : l'API DVDFr (recherche par `gencode`, tres
bonne sur les editions Blu-ray francaises, mais quota serre et endpoint actuellement en
panne au moment de la redaction).

## Modele de donnees

Un seul fichier SQLite, six tables : les cinq du catalogue, plus `types` qui sert de
reference. Les jaquettes sont stockees DANS la base, en BLOB :
la base reste un fichier unique, donc la sauvegarde reste une seule operation et l'appli
ne depend pas de la survie des URLs de TMDB.

    items ---< item_supports        quel(s) support(s) porte l'objet
      |
      +------< item_personnes >--- personnes    qui a participe, et a quel titre
      |
      +------> series             regroupement et suivi des manques

### Table `items`

Une ligne = un objet physique.

```sql
CREATE TABLE items (
  id              INTEGER PRIMARY KEY,

  -- Nature de l'oeuvre. C'etait une contrainte CHECK figee : ajouter un type
  -- imposait alors de recreer la table, SQLite ne sachant pas alterer une
  -- contrainte. La table de reference `types` rend l'ajout gratuit tout en
  -- gardant l'integrite.
  type            TEXT NOT NULL REFERENCES types(cle),

  -- Identification
  titre           TEXT NOT NULL,
  titre_original  TEXT,
  annee_oeuvre    INTEGER,   -- annee du film / de l'album
  annee_edition   INTEGER,   -- annee du boitier possede
  ean             TEXT,      -- code-barres scanne
  isbn            TEXT,

  -- Regroupement en serie (BD, manga, sagas)
  serie_id        INTEGER REFERENCES series(id),
  tome            INTEGER,

  -- Integrale : un seul objet couvrant plusieurs tomes. `tome` porte le
  -- premier, `tome_fin` le dernier. NULL pour un volume ordinaire.
  tome_fin        INTEGER,

  -- Coffrets et objets composites
  est_coffret     INTEGER NOT NULL DEFAULT 0,
  contenu         TEXT,      -- liste libre de ce qu'il y a dedans

  -- Doublons
  doublon         TEXT CHECK (doublon IN ('confirme','erreur')),

  -- Fiche descriptive
  editeur         TEXT,
  resume          TEXT,
  duree_min       INTEGER,   -- video
  nb_pages        INTEGER,   -- papier
  genres          TEXT,      -- JSON : ["Drame","Survie"]
  bande_annonce   TEXT,      -- adresse YouTube, famille video uniquement
  plateforme      TEXT,      -- console d'un jeu : Switch, PS5, PC...

  -- Jaquette
  jaquette        BLOB,
  jaquette_mime   TEXT,      -- 'image/jpeg' ou 'image/webp'

  -- Suivi personnel
  vu              INTEGER NOT NULL DEFAULT 0,   -- vu ou lu
  vu_le           TEXT,      -- date, NULL si vu sans savoir quand
  emplacement     TEXT,      -- ou l'objet se trouve physiquement
  prete_a         TEXT,      -- a qui il est prete, NULL si present
  notes           TEXT,

  -- Tracabilite
  source          TEXT,      -- 'bnf' | 'tmdb' | 'google_books' | 'manuel'
  tmdb_id         INTEGER,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
```

### Table `item_supports`

Un objet peut porter plusieurs supports : coffret mixte DVD + Blu-ray, livre avec un DVD
encarte, integrale de 30 volumes papier.

```sql
CREATE TABLE item_supports (
  item_id   INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  support   TEXT NOT NULL CHECK (support IN (
              'dvd','bluray','bluray4k','vhs','cd','papier')),
  quantite  INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (item_id, support)
);
```

Exemples :

    Un Blu-ray simple            -> (bluray, 1)
    Un coffret 3 BR + 1 DVD      -> (bluray, 3) et (dvd, 1)
    Un artbook avec un DVD       -> (papier, 1) et (dvd, 1)
    Un tome de manga             -> (papier, 1)

Le nombre d'elements d'un coffret n'a donc pas besoin d'etre saisi : c'est la somme des
quantites.

### Tables `personnes` et `item_personnes`

Un seul mecanisme pour tous les intervenants, quel que soit le type d'objet.

```sql
CREATE TABLE personnes (
  id       INTEGER PRIMARY KEY,
  nom      TEXT NOT NULL UNIQUE,
  tmdb_id  INTEGER
);

CREATE TABLE item_personnes (
  item_id      INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  personne_id  INTEGER NOT NULL REFERENCES personnes(id),
  role         TEXT NOT NULL CHECK (role IN (
                 'realisateur','acteur','scenariste','dessinateur',
                 'auteur','compositeur','interprete')),
  personnage   TEXT,      -- le role joue, pour les acteurs
  ordre        INTEGER,   -- ordre d'apparition au generique
  PRIMARY KEY (item_id, personne_id, role)
);
```

C'est ce qui permet de cliquer sur un nom et d'obtenir tout ce qu'on possede de cette
personne, tous types confondus :

```sql
SELECT i.* FROM items i
  JOIN item_personnes ip ON ip.item_id = i.id
  JOIN personnes p       ON p.id = ip.personne_id
 WHERE p.nom = 'Mads Mikkelsen';
```

### Table `series`

Sert au regroupement a l'affichage et au suivi des manques.

```sql
CREATE TABLE series (
  id              INTEGER PRIMARY KEY,
  nom             TEXT NOT NULL,
  type            TEXT,
  nb_tomes_total  INTEGER,   -- NULL si inconnu ou serie en cours
  terminee        INTEGER NOT NULL DEFAULT 0,
  notes           TEXT
);
```

### Index

```sql
CREATE INDEX idx_items_ean         ON items(ean);
CREATE INDEX idx_items_titre       ON items(titre);
CREATE INDEX idx_items_serie       ON items(serie_id);
CREATE INDEX idx_ip_personne       ON item_personnes(personne_id);
```

### Pourquoi ces choix

**Une seule table `items` plutot qu'une table par type.** L'objectif est de chercher dans
toute la collection d'un coup. Des tables separees imposeraient des UNION pour chaque
recherche et compliqueraient l'export CSV, pour le seul benefice d'eviter des colonnes
vides, ce qui ne coute rien a cette echelle.

**Le support dans une table liee, pas une colonne.** Les objets composites (coffret mixte,
livre avec DVD) portent plusieurs supports a la fois. Une colonne unique obligerait a
inventer des valeurs du genre `"bluray+dvd"`, impossibles a interroger proprement.
Benefice collateral : le nombre d'elements d'un coffret devient une somme, plus une saisie.

**Les intervenants dans une table liee, pas en JSON.** Choix assume au profit du clic sur
un nom d'acteur pour voir tout ce qu'on possede de lui. Cela remplace du meme coup les
colonnes `realisateur`, `casting`, `scenariste`, `dessinateur` par un seul mecanisme
valable pour un film comme pour une BD ou un concert. Contrepartie : deux tables de plus,
et l'ajout d'un item ecrit dans plusieurs tables.

**Les genres restent en JSON.** Contrairement aux personnes, on ne cherche pas a naviguer
depuis un genre vers sa fiche : une liste de mots suffit. Pas de table pour ca.

**Deux annees.** Un Blu-ray de Blade Runner edite en 2017 concerne un film de 1982. Une
seule colonne perdrait l'information la plus utile a la recherche.

**`vu` et `vu_le` separes.** Une date seule ne permettrait pas d'exprimer "vu, mais sans
souvenir de la date", qui est le cas courant sur un fond de collection. Un historique
complet des visionnages (plusieurs dates par item) demanderait une table de plus : pas
retenu pour l'instant.

**Les jaquettes en BLOB.** Voir plus haut : un seul fichier a sauvegarder, autonomie vis a
vis de TMDB. A quelques centaines d'items la base pese quelques dizaines de Mo, ce qui est
sans consequence. Si elle devenait genante, basculer vers un dossier d'images a cote est un
changement localise.

**Attention, piege SQLite** : les cles etrangeres sont desactivees par defaut. Il faut
executer `PRAGMA foreign_keys = ON;` a chaque ouverture de la base, sinon les `REFERENCES`
et les `ON DELETE CASCADE` ci-dessus ne sont que decoratifs.

## L'API

Tout passe par elle. Le navigateur ne touche jamais la base ni les services externes :
c'est ce qui garde les cles d'API cote serveur, la ou elles sont invisibles. Une cle
envoyee au navigateur est une cle publique, quel que soit le soin apporte a la cacher.

C'est aussi ce qui rendra la consultation depuis le telephone simple a brancher : une
autre interface, la meme API.

| Route | Effet |
|---|---|
| `GET /health` | Etat du serveur, de la base et des sources |
| `GET /api/stats` | Compteurs, repartitions, emplacements |
| `GET /api/items` | Recherche filtree. Parametres : `q`, `type`, `support`, `vu`, `prete`, `doublon`, `serie_id`, `personne_id`, `emplacement`, `tri` |
| `POST /api/items` | Ajoute un item, ses supports et ses intervenants |
| `GET /api/items/:id` | Fiche complete |
| `PATCH /api/items/:id` | Modifie un item |
| `DELETE /api/items/:id` | Supprime un item |
| `GET /api/items/:id/jaquette` | L'image, servie a part |
| `GET /api/doublons/:code` | Items portant deja ce code-barres |
| `GET /api/series` | Series, avec leurs tomes manquants |
| `GET /api/series/:id` | Detail d'une serie |
| `GET /api/personnes` | Personnes creditees, avec leur nombre d'items |
| `GET /api/personnes/:id` | Une personne et tout ce qu'on possede d'elle |
| `POST /api/personnes/fusion` | Fusionne deux orthographes d'un meme nom |
| `GET /api/types` | Les types d'objets et leurs attributs |
| `POST /api/types` | Ajoute un type |
| `PATCH /api/types/:cle` | Modifie famille, unite ou verbe |
| `DELETE /api/types/:cle` | Retire un type ajoute, si aucun item ne l'utilise |
| `GET /api/scan/:code` | Resout un code-barres |
| `POST /api/scan/lot` | Traite une file de codes |
| `GET /api/recherche` | Recherche par titre, en repli |
| `GET /api/export.csv` | Export de toute la collection |
| `GET /api/sauvegardes` | Liste les sauvegardes |
| `POST /api/sauvegardes` | Declenche une sauvegarde |

Deux details qui ne se devinent pas :

**La jaquette a sa propre route** au lieu d'etre incluse dans le JSON. Renvoyer des
centaines de milliers d'octets d'images pour afficher une liste serait absurde, et une
route separee laisse le navigateur mettre les images en cache.

**Le traitement par lot enchaine les codes en serie**, avec une courte pause, plutot
que de les traiter en parallele. Les services interroges sont gratuits : leur envoyer
trente requetes simultanees serait un bon moyen de se faire bloquer.

## Les ecrans

| Ecran | Role |
|---|---|
| Bibliotheque | Les objets, en etagere ou en grille, avec les cartes Progression et A surveiller |
| Ajouter | Trois modes : fiche complete, a la suite, par lot |
| Collections | Series et sagas, une case par tome, suivi des manques |
| Personnes | Qui figure dans la collection, et fusion des doublons de noms |
| Outils | Statistiques, types d'objets, export CSV, sauvegardes, etat des sources |

Les anciens noms restent acceptes dans l'adresse (`#/collection`, `#/scan`,
`#/series`) : un signet ou un lien deja pris continue de fonctionner.

La coque est commune a tous les ecrans : un en-tete collant avec la recherche et le
selecteur de theme, un rail a gauche qui liste les rayons et trois "coups d'oeil"
transverses (pas encore vus, sortis de la maison, doubles exemplaires). Sous 900 px, le
rail cede la place a une barre d'onglets basse ; **seules des variables CSS changent**,
la structure du document est identique des deux cotes, ce qui evite d'entretenir deux
interfaces en parallele.

Le theme suit le systeme d'exploitation par defaut, avec une bascule manuelle claire /
sombre retenue d'une visite a l'autre.

Les filtres de la bibliotheque sont **mutuellement exclusifs** : poser un rayon efface
la recherche, et inversement. Deux filtres cumules produiraient des ecrans vides qu'on
ne saurait pas expliquer, et la puce d'annulation ne pourrait plus dire d'un mot ce qui
est en cours.

La recherche de la barre superieure porte sur les titres, mais aussi sur les noms des
intervenants, les editeurs, les emplacements et les notes : taper "Mikkelsen" retrouve
ses films.

Les champs d'une fiche suivent la **famille** du type choisi : un film montre sa duree,
une BD ses pages, un jeu sa console. L'attribut de pertinence accepte plusieurs familles,
car certains champs en concernent plusieurs -- un code-barres EAN vaut pour un boitier de
film comme pour celui d'un jeu, alors qu'un ISBN ne concerne que le papier. Les roles des
intervenants suivent la meme logique : un jeu propose auteur, realisation, musique et
scenario, pas une distribution d'acteurs.

Le code de l'interface construit le HTML par `textContent`, jamais par `innerHTML`. Un
titre contenant un chevron doit s'afficher tel quel et non etre interprete comme du
HTML : c'est la protection la plus simple contre l'injection de code par une donnee
venue d'une API externe.

## Le rescan d'une fiche existante

Les catalogues se completent avec le temps. Une parution absente du depot legal au
moment de la saisie y figure quelques mois plus tard, avec son resume, sa couverture et
ses auteurs. Une fiche saisie a la main merite donc d'etre reproposee a la comparaison.

Le bouton **Rescanner** occupe, sur une fiche existante, la place que le bloc de scan
occupe sur une fiche neuve. Il relance la resolution du code-barres et compare le
resultat au **formulaire en cours**, pas a la fiche enregistree : comparer a la base
proposerait de reappliquer ce que l'on vient de corriger.

Trois issues par champ :

| Situation | Traitement |
|---|---|
| Valeur identique | ignoree |
| Champ vide ici | proposee, **cochee d'office** : rien a perdre |
| Valeur differente | proposee, **decochee**, cernee d'ambre |

La regle qui gouverne l'ecran : **une valeur saisie ne se remplace jamais toute seule**.
L'utilisateur a pu corriger une coquille de la source ; la lui rendre serait le pire
service a lui rendre. La jaquette suit la meme logique et n'est proposee que si la fiche
n'en a aucune : en remplacer une ferait perdre celle de l'edition reellement possedee,
souvent photographiee a la main faute de source fiable.

Rien n'est enregistre : les valeurs retenues sont ecrites dans le formulaire, que l'on
valide ensuite apres avoir vu le resultat complet.

## Recherche et regroupements

A quelques centaines de lignes, une recherche SQL simple (`LIKE` sur les colonnes texte)
repond instantanement. Pas besoin de moteur de recherche plein texte (FTS5) pour l'instant.

Regroupements prevus a l'affichage :
- par serie (les 30 tomes d'un manga presentes comme une seule entree depliable)
- par type, par support, par annee, par emplacement

## Le suivi des doublons

Au moment d'ajouter un item dont l'EAN existe deja, l'application ne bloque pas : elle
signale la collision et demande de trancher.

- **Doublon confirme** : c'est un vrai second exemplaire, il faut deux lignes.
- **Erreur de saisie** : le meme boitier a ete scanne deux fois, la ligne est a supprimer.

Le champ `doublon` garde cette decision, ce qui evite que la meme alerte se represente a
chaque reprise du catalogue.

## Le suivi des manques

Deux mecanismes complementaires :

1. **Les trous** : si les tomes 1, 2, 3 et 5 sont presents, le 4 manque. Deduit
   automatiquement, sans rien saisir.
2. **La fin de serie** : si `series.nb_tomes_total` vaut 30 et que le dernier tome possede
   est le 24, les tomes 25 a 30 manquent. Necessite de renseigner le total une fois.

Les **integrales** sont depliees avant le calcul : un objet portant `tome = 1` et
`tome_fin = 5` compte pour les cinq rangs. Trois integrales couvrant 1-5, 6-7 et 8-9
completent donc une collection de neuf tomes sans creer neuf fiches, ce qui reste fidele
a la regle "un objet physique = une ligne".

L'ecran Collections traduit tout cela en **une case par tome** : pleine si le rang est
couvert, en pointilles sinon. Cliquer une case pleine ouvre la fiche de l'objet qui la
couvre ; cliquer une case vide bascule vers Ajouter avec la serie et le rang deja poses.
Une phrase suffisait a dire ce qui manque, mais elle demandait d'etre lue ; les cases se
voient.

## Sauvegarde

La base est ce qu'il ne faut pas perdre : le code est deja sauvegarde par Git, la base ne
l'est par rien.

- Copie a chaud via `db.backup()` de `better-sqlite3` (pas un `cp`, qui donnerait une copie
  incoherente si l'appli ecrit au meme moment ; pas non plus le binaire `sqlite3`, qui
  serait une dependance de plus a installer dans l'image Docker).
- Fichiers dates, jamais ecrases. Conservation 30 jours, puis nettoyage automatique.
  **La plus recente est toujours conservee**, quel que soit son age : mieux vaut une
  sauvegarde vieille de deux mois que pas de sauvegarde du tout, si l'application n'a
  pas tourne entre-temps.
- Envoi vers Google Drive via rclone, si `RCLONE_REMOTE` est renseigne. Une sauvegarde
  locale protege d'une fausse manoeuvre, pas d'une panne du disque qui porte deja la
  base : la copie distante couvre ce second cas. Un echec d'envoi ne fait jamais
  echouer la sauvegarde, le fichier local existant deja.
- Deux declencheurs, une seule fonction sous-jacente :
  - automatique, planifie
  - manuel, via le bouton de l'ecran Outils, qui appelle `POST /api/sauvegardes`

La planification ne repose pas sur une heure fixe mais sur une regle plus sure pour une
application qui n'est pas allumee en permanence : verifier regulierement si la derniere
sauvegarde date de plus de N heures. Un declenchement a heure fixe raterait purement et
simplement son creneau si l'application etait arretee a ce moment-la.

## Acces reseau

- **Aujourd'hui** : reseau local uniquement, pas d'authentification, pas d'exposition sur
  Internet. Le serveur ecoute sur `0.0.0.0`, donc l'application est joignable depuis les
  autres machines du reseau des son demarrage.
- **Plus tard** : consultation depuis un telephone en lecture seule. L'application etant
  concue API-first, ce sera une interface supplementaire branchee sur la meme API, sans
  refonte.
- **Non prevu** : acces depuis l'exterieur. Le jour ou ce besoin apparait, il imposera une
  authentification et HTTPS, tous deux absents a ce stade. Ne pas exposer le port sur
  Internet en l'etat : l'API accepte les suppressions sans aucun controle.

## Environnement d'execution

| | Developpement | Production |
|---|---|---|
| Ou | PC Linux, en local | Serveur Ubuntu |
| Node | 22 LTS via nvm | image `node:22-slim` |
| Lancement | service systemd utilisateur, ou `npm start` a la main | conteneur Docker |
| Base | `../data/catalogue.db`, hors du depot | volume Docker monte sur `/data` |
| Chemin | defini par `DB_PATH`, jamais en dur | defini par `DB_PATH` dans le compose |

Le developpement se fait d'abord en local sans Docker. La conteneurisation vient une fois
l'application stable, pour ne pas melanger deux apprentissages (bug de code contre erreur
de configuration Docker).

Regle absolue : le fichier SQLite ne se trouve JAMAIS dans le depot Git.

## Demarrage automatique

Tant que l'application vit sur le PC fixe, elle est lancee par un service systemd
**utilisateur**, decrit dans `deploy/collectio.service`. Elle demarre donc avec la
machine, se relance seule si elle tombe, et n'a plus besoin d'un terminal ouvert.

Le service tourne sous le compte de l'utilisateur, pas en root : la base vit dans le
dossier personnel, et un service systeme obligerait a gerer les droits sur les fichiers
a la main pour aucun benefice.

### Installation

    cp deploy/collectio.service ~/.config/systemd/user/
    systemctl --user daemon-reload
    systemctl --user enable --now collectio

Puis, une seule fois, pour que le service demarre avec la machine et non a l'ouverture
de session :

    sudo loginctl enable-linger $USER

Sans cette derniere commande, systemd arrete tous les services d'un utilisateur des qu'il
ferme sa session, et ne les demarre qu'a l'ouverture de la suivante. La persistance
(*linger*) leve cette regle pour le compte concerne.

### Commandes courantes

| Besoin | Commande |
|---|---|
| Etat | `systemctl --user status collectio` |
| Redemarrer apres une modification du code | `systemctl --user restart collectio` |
| Arreter | `systemctl --user stop collectio` |
| Journaux en direct | `journalctl --user -u collectio -f` |
| Ne plus demarrer au boot | `systemctl --user disable collectio` |

Aucune de ces commandes ne demande `sudo` : c'est l'interet du service utilisateur.

### Points d'attention

**Le chemin de Node est ecrit en dur.** systemd ne lit ni `.bashrc` ni `.profile`, donc
nvm n'est jamais charge : `node` seul serait introuvable, ou pointerait sur le Node 18
du systeme. L'unite designe donc le binaire par son chemin complet, qui contient le
numero de version. Une mise a jour de Node via nvm demande de corriger cette ligne.

**Le service et `npm run dev` ne peuvent pas coexister.** Ils veulent le meme port. Pour
developper avec le rechargement automatique, arreter le service d'abord.

**Les chemins de l'unite utilisent `%h`**, que systemd remplace par le dossier personnel.
Cela evite d'inscrire un nom de compte dans un fichier suivi par Git (voir SECURITE.md),
mais suppose que le depot est clone dans `~/Documents/GitHub/collect-io/`.

## Deploiement Docker

Sur le serveur, la structure attendue est celle-ci :

    /srv/collectio/            (ou tout autre emplacement au choix)
    |- collect-io-app/         le depot clone
    |- data/                   la base et les sauvegardes
    |- .env                    les cles d'API
    |- rclone.conf             la configuration Google Drive

    cd /srv/collectio/collect-io-app
    docker compose up -d --build

### Choix du Dockerfile

**Construction en deux etapes.** La premiere installe `python3`, `make` et `g++`, de quoi
compiler `better-sqlite3` si aucun binaire pret a l'emploi n'existe pour la plateforme.
La seconde ne recupere que le resultat : l'image finale ne traine pas de compilateur C++,
ce qui la rend plus legere et reduit sa surface d'attaque.

**Les manifestes sont copies avant le code.** Docker met chaque etape en cache et
recommence a partir de la premiere qui a change. Copier tout le code avant `npm ci`
invaliderait ce cache a chaque modification d'une ligne, et reinstallerait les
dependances pour rien.

**rclone est installe, sa configuration ne l'est pas.** Le fichier `rclone.conf`
contient les jetons OAuth du Drive et arrive par un volume, en lecture seule. Une image
se pousse sur un registre et se partage : ce qu'elle contient est aussi durable qu'un
commit.

**Le conteneur ne tourne pas en root**, mais sous l'utilisateur `node` fourni par
l'image officielle. Si l'application etait compromise, l'attaquant heriterait de ses
droits.

**La commande est `node src/server.js`, pas `npm start`.** npm ajoute un processus
intermediaire qui transmet mal les signaux d'arret, ce qui aboutit a des conteneurs qui
mettent dix secondes a s'eteindre. La configuration vient d'ailleurs des variables du
compose, donc le script `prestart` n'a rien a faire ici.

**Le HEALTHCHECK interroge `/health`.** Sans lui, Docker ne surveille qu'une chose : le
processus tourne-t-il encore. Or une application peut etre plantee tout en ayant un
processus bien vivant. La route verifiant aussi que la base repond, un conteneur declare
sain l'est reellement, et toute interface de supervision l'affichera comme tel.
