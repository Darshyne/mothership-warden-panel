import { setting } from "../settings.js";

export function getPrimaryGM() {
  return game.users
    .filter(u => u.isGM && u.active)
    .sort((a, b) => a.id.localeCompare(b.id))[0];
}

export function isPrimaryGM() {
  return game.user.isGM && getPrimaryGM()?.id === game.user.id;
}

export function getPlayerActor() {
  return game.user.character;
}

export function actorIsOwnedByPlayer(actor) {
  return game.users.some(user => {
    if (user.isGM) return false;
    if (user.character?.id === actor.id) return true;
    return actor.testUserPermission(user, "OWNER");
  });
}

export function getTrackedActors() {
  const actors = [];
  const seen = new Set();

  const addActor = (actor) => {
    if (!actor) return;
    if (actor.type !== "character") return;
    if (seen.has(actor.id)) return;
    seen.add(actor.id);
    actors.push(actor);
  };

  if (setting("showConnectedOnly")) {
    // Mode connecté strict :
    // on n'affiche que le personnage ACTIF assigné dans le menu utilisateur du joueur.
    // On n'affiche PAS tous les acteurs possédés par le joueur.
    for (const user of game.users) {
      if (user.isGM || !user.active) continue;
      addActor(user.character);
    }
  } else {
    // Mode large optionnel :
    // tous les personnages possédés par au moins un joueur non-MJ.
    for (const actor of game.actors) {
      if (actor.type !== "character") continue;
      if (!actorIsOwnedByPlayer(actor)) continue;
      addActor(actor);
    }
  }

  return actors.sort((a, b) => a.name.localeCompare(b.name));
}
