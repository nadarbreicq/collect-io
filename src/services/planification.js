// Sauvegarde automatique.
//
// Le contexte prevoyait un double declenchement, automatique et manuel, avec la
// MEME fonction sous-jacente : c'est bien `sauvegarde.sauvegarder()` qui est
// appelee dans les deux cas, ici comme depuis le bouton de l'interface.
//
// Le declenchement ne repose pas sur une syntaxe cron mais sur une regle plus
// simple et plus sure pour une application qui n'est pas allumee en permanence :
// verifier regulierement si la derniere sauvegarde date de plus de N heures.
// Une planification a heure fixe raterait purement et simplement son creneau
// si l'application etait arretee a ce moment-la.

import * as sauvegarde from "./sauvegarde.js";

const HEURE_MS = 60 * 60 * 1000;
const VERIFICATION_MS = 30 * 60 * 1000;

function heuresDepuisDerniere() {
  const derniere = sauvegarde.lister()[0];
  if (!derniere) return Infinity;
  return (Date.now() - new Date(derniere.date).getTime()) / HEURE_MS;
}

async function verifier(intervalleHeures) {
  try {
    if (heuresDepuisDerniere() < intervalleHeures) return;

    const faite = await sauvegarde.sauvegarder();
    const supprimees = sauvegarde.nettoyer();

    console.log(`Sauvegarde automatique : ${faite.nom} (${Math.round(faite.octets / 1024)} ko)`);
    if (supprimees.length > 0) {
      console.log(`Sauvegardes expirees supprimees : ${supprimees.length}`);
    }
  } catch (erreur) {
    // Une sauvegarde ratee ne doit jamais arreter l'application.
    console.error(`Sauvegarde automatique impossible : ${erreur.message}`);
  }
}

export function demarrer({ intervalleHeures = Number(process.env.BACKUP_INTERVAL_HOURS) || 24 } = {}) {
  if (intervalleHeures <= 0) {
    console.log("Sauvegarde automatique desactivee.");
    return null;
  }

  // Une premiere verification peu apres le demarrage : si l'application n'a pas
  // tourne depuis plusieurs jours, la sauvegarde est faite tout de suite.
  const amorce = setTimeout(() => verifier(intervalleHeures), 60 * 1000);
  amorce.unref();

  const minuterie = setInterval(() => verifier(intervalleHeures), VERIFICATION_MS);

  // unref() empeche cette minuterie de maintenir le processus en vie a elle
  // seule : sans cela, le serveur refuserait de s'arreter proprement.
  minuterie.unref();

  console.log(`Sauvegarde automatique toutes les ${intervalleHeures} h.`);
  return minuterie;
}
