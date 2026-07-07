import { MODULE_ID } from "./utils/constants.js";
import { getVitalsApp } from "./apps/vital-signs-app.js";

export function registerSettings() {
  const rerender = () => {
    const app = getVitalsApp();
    if (app?.rendered) app.render(false);
  };

  game.settings.register(MODULE_ID, "enableOxygen", {
    name: "Gérer l'oxygène",
    hint: "Active l'affichage et la gestion de l'oxygène dans la fenêtre des fonctions vitales.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: rerender
  });

  game.settings.register(MODULE_ID, "enableCourbure", {
    name: "Gérer les Courbures",
    hint: "Active l'affichage et la gestion de la condition COURBURE.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: rerender
  });

  game.settings.register(MODULE_ID, "enableCustomConditions", {
    name: "Gérer les conditions personnalisées",
    hint: "Active l'ajout, l'affichage et la gestion de conditions temporaires personnalisées.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: rerender
  });

  game.settings.register(MODULE_ID, "enableSurvival", {
    name: "Gérer nourriture et eau",
    hint: "Active une carte Survie avec deux timers de 24h : nourriture et eau. À expiration, la condition Affamé est appliquée automatiquement si elle est trouvée.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: rerender
  });

  game.settings.register(MODULE_ID, "enableStimpackOverdose", {
    name: "Gérer Stimpack Overdose",
    hint: "Active une carte spéciale pour suivre les doses de stimpak prises dans les dernières 24h et lancer le risque d'overdose.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: rerender
  });

  game.settings.register(MODULE_ID, "showConnectedOnly", {
    name: "Afficher uniquement les joueurs connectés",
    hint: "Si désactivé, la fenêtre MJ affiche tous les personnages possédés par au moins un joueur non-MJ.",
    scope: "world",
    config: true,
    type: Boolean,
    default: true,
    onChange: rerender
  });
}

export function setting(key) {
  return game.settings.get(MODULE_ID, key);
}
