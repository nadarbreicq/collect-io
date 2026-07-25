# Image de CollectIO.
#
# Un Dockerfile est une recette executee une seule fois, au moment du
# `docker build`, du haut vers le bas. Ce n'est pas un fichier surveille en
# continu : si le code change, il faut reconstruire l'image puis relancer le
# conteneur.
#
# Construction en deux etapes. La premiere installe de quoi compiler
# better-sqlite3 si aucun binaire pret a l'emploi n'existe pour la plateforme.
# La seconde ne recupere que le resultat, ce qui evite de trainer un
# compilateur C++ dans l'image finale.

# --- Etape 1 : dependances -------------------------------------------------
FROM node:22-slim AS dependances

WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*

# Copier d'abord les seuls manifestes : tant qu'ils ne changent pas, Docker
# reutilise le resultat de `npm ci` sans le rejouer. Copier tout le code avant
# cette etape invaliderait ce cache a la moindre modification d'une ligne.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# --- Etape 2 : image finale ------------------------------------------------
FROM node:22-slim

# rclone sert a envoyer les sauvegardes vers Google Drive. Il est installe ici,
# mais sa configuration ne l'est PAS : elle contient les jetons OAuth du Drive
# et sera montee en volume. Une image se pousse sur un registre et se partage,
# ce qu'elle contient est aussi durable qu'un commit.
RUN apt-get update \
 && apt-get install -y --no-install-recommends rclone ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=dependances /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
COPY public ./public

# La base vit dans un volume monte sur /data, jamais dans l'image : le contenu
# d'une image disparait a chaque reconstruction.
ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/data/catalogue.db \
    BACKUP_PATH=/data/backups

RUN mkdir -p /data && chown -R node:node /data /app

# Ne pas tourner en root : si l'application etait compromise, l'attaquant
# heriterait de ses droits.
USER node

EXPOSE 3000

# Docker interroge cette route pour savoir si le conteneur est vraiment en
# etat de marche. Un processus encore lance ne signifie pas une application
# fonctionnelle : /health verifie aussi que la base repond.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# `node` directement, et non `npm start` : npm ajoute un processus
# intermediaire qui transmet mal les signaux d'arret, et le script prestart
# n'a pas lieu d'etre ici puisque la configuration vient des variables
# d'environnement du compose.
CMD ["node", "src/server.js"]
