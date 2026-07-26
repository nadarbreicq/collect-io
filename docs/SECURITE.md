# SECURITE.md - ce qui ne doit jamais sortir du disque

Ce depot est prive aujourd'hui, mais il est ecrit pour pouvoir passer en public sans
avoir a nettoyer quoi que ce soit dans l'urgence. Ce fichier dit ou passe la frontiere.

Principe de base : **un depot Git n'oublie rien**. Supprimer un fichier lors d'un commit
ulterieur ne l'efface pas de l'historique ; il reste consultable par n'importe qui ayant
acces au depot. Tout repose donc sur le fait de ne jamais commiter la donnee sensible,
pas sur le fait de la retirer apres coup.

## Ce qui ne doit jamais entrer dans le depot

| Quoi | Pourquoi |
|---|---|
| Le fichier `catalogue.db` et ses sauvegardes | C'est le contenu de la collection : une donnee personnelle, potentiellement volumineuse, et sans interet pour qui lit le code |
| `.env` | Contient les cles TMDB et Google Books en clair |
| `rclone.conf` | Contient les **jetons OAuth Google Drive**. Le commiter donnerait a tout lecteur du depot un acces au Drive, pas seulement au dossier de sauvegarde. C'est le secret le plus dangereux du projet |
| Le dossier `private/` | Notes personnelles, details d'infrastructure |
| Adresses IP, noms d'hote, ports exposes | Cartographie du reseau domestique |
| Chemins absolus contenant le nom d'utilisateur | Fuite d'identite, et rend le code non portable |

Tout cela est couvert par `.gitignore`. Ce fichier est une protection, pas une garantie :
il n'agit que sur les fichiers non encore suivis. Un fichier deja commite continue d'etre
suivi meme si on l'ajoute au `.gitignore` ensuite.

## Les trois filets, du plus faible au plus fort

Aucun ne suffit seul, chacun rattrape ce que le precedent laisse passer.

**1. `.gitignore`.** Ecarte les fichiers sensibles de la liste des candidats. Ne protege
ni d'un `git add -f`, ni d'un fichier deja suivi.

**2. Le hook `pre-commit`**, dans `.githooks/`. Inspecte ce qui est reellement dans
l'index et refuse le commit s'il y trouve `.env`, une base SQLite, `rclone.conf`,
`private/` ou une valeur ressemblant a une cle. Il est suivi par Git, donc present apres
un clone, mais demande une activation par machine car Git ne lit `.git/hooks/` que par
defaut :

    git config core.hooksPath .githooks

Il se contourne volontairement avec `git commit --no-verify` : un garde-fou qu'on ne peut
pas lever finit par etre desactive en entier.

**3. La protection anti-poussee de GitHub.** Gratuite sur les depots publics, a activer
dans *Settings > Code security > Secret scanning > Push protection*. Elle rejette une
poussee contenant une cle reconnue, y compris celles des services utilises ici. C'est le
seul filet qui agisse encore quand les deux premiers ont ete contournes.

## Comment les secrets sont geres

Les cles d'API vivent dans un fichier `.env` a la racine, jamais commite. Le depot
contient a la place `.env.example`, qui liste les variables attendues avec des valeurs
vides. C'est la convention habituelle : elle documente la configuration sans reveler
aucune valeur.

Regle d'architecture qui compte autant que le `.gitignore` : **les cles d'API restent
cote serveur**. C'est le backend Node qui appelle TMDB et Google Books, jamais le
JavaScript du navigateur. Une cle envoyee au frontend est une cle publique, quel que
soit le soin apporte a la cacher : il suffit d'ouvrir les outils de developpement pour
la lire.

De meme, la configuration rclone est **montee en volume** dans le conteneur Docker, et
n'est jamais copiee dans l'image. Une image Docker se pousse sur un registre et se
partage : ce qu'elle contient est aussi durable qu'un commit.

## Avant de passer le depot en public

1. Verifier qu'aucun secret n'est present dans l'historique, pas seulement dans les
   fichiers actuels :

       git log -p | grep -niE "api[_-]?key|token|password|secret|BEGIN .*PRIVATE KEY"

2. Verifier qu'aucune adresse IP ni chemin personnel ne traine :

       git grep -nE "([0-9]{1,3}\.){3}[0-9]{1,3}|/home/[a-z]+"

3. **Masquer l'adresse email des commits.** Par defaut, chaque commit contient l'adresse
   configuree dans `git config user.email`, et elle devient publique avec le depot.
   GitHub fournit une adresse de redirection anonyme, de la forme
   `12345678+pseudo@users.noreply.github.com`, visible dans Settings > Emails.

       git config user.email "12345678+pseudo@users.noreply.github.com"

   Attention : cela ne change que les commits **futurs**. Les commits deja pousses
   gardent l'ancienne adresse, sauf reecriture complete de l'historique.

4. Relire la documentation avec un oeil neuf. Les fichiers Markdown sont les plus
   susceptibles d'accumuler des details personnels au fil des discussions : tout ce qui
   releve du contexte de l'auteur, de son infrastructure ou de son niveau d'explication
   attendu appartient a `private/`, jamais a `docs/`.

## Si un secret a ete commite par erreur

L'ordre compte, et il est contre-intuitif :

1. **Revoquer le secret d'abord.** Regenerer la cle TMDB, revoquer l'acces rclone au
   Drive. Considerer le secret comme compromis des l'instant ou il a ete pousse : il a
   pu etre indexe, clone ou mis en cache avant tout nettoyage.
2. Nettoyer l'historique ensuite (`git filter-repo`, ou l'assistance de GitHub), en
   sachant que c'est une reecriture complete et que les copies deja clonees subsistent.

Reparer sans revoquer ne protege de rien.
