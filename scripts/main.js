import { MODULE_ID } from "./utils/constants.js";
import { registerSettings } from "./settings.js";
import { openVitalSigns, toggleVitalSigns, getVitalsApp } from "./apps/vital-signs-app.js";
import { OxygenFeature } from "./features/oxygen.js";
import { CourbureFeature } from "./features/courbure.js";
import { CustomConditionsFeature } from "./features/custom-conditions.js";
import { SurvivalFeature } from "./features/survival.js";
import { StimpackOverdoseFeature } from "./features/stimpack-overdose.js";
import { LootFeature } from "./features/loot.js";
import { EncounterFeature } from "./features/encounter.js";
import { EnvironmentFeature } from "./features/environment.js";
import { registerFeatureHooks } from "./features/index.js";
import { isPrimaryGM } from "./utils/actors.js";

let lastKnownWorldTime = null;
let renderTimer = null;

Hooks.once("init", () => {
  registerSettings();
  LootFeature.registerSettings();
  EncounterFeature.registerSettings();
  EnvironmentFeature.registerSettings();

  game.keybindings.register(MODULE_ID, "openVitalSigns", {
    name: "Ouvrir les fonctions vitales",
    hint: "Ouvre ou ramène au premier plan la fenêtre Mothership Enhanced Condition.",
    editable: [
      {
        key: "KeyS"
      }
    ],
    onDown: () => {
      toggleVitalSigns();
      return true;
    },
    restricted: false,
    reservedModifiers: [],
    precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL
  });
});

Hooks.once("ready", () => {
  game.moshConditions = {
    open: openVitalSigns,
    oxygen: OxygenFeature,
    courbure: CourbureFeature,
    customConditions: CustomConditionsFeature,
    survival: SurvivalFeature,
    stimpackOverdose: StimpackOverdoseFeature,
    loot: LootFeature,
    encounter: EncounterFeature,
    environment: EnvironmentFeature,
    consumeGameSeconds: OxygenFeature.consumeGameSeconds
  };

  // Alias de compatibilité avec les anciennes macros.
  game.moshLoot = LootFeature.api;

  game.moshOxygen = {
    open: openVitalSigns,
    get: OxygenFeature.get,
    getEquippedItem: OxygenFeature.getEquippedItem,
    secondsPerUnit: OxygenFeature.secondsPerUnit,
    consumeGameSeconds: OxygenFeature.consumeGameSeconds
  };

  lastKnownWorldTime = game.time.worldTime;
  LootFeature.registerHooks();
  EncounterFeature.registerHooks();
  EnvironmentFeature.registerHooks();
  registerFeatureHooks();

  if (!renderTimer) {
    renderTimer = setInterval(() => {
      const app = getVitalsApp();
      if (app?.rendered) app.render(false);
    }, 3000);
  }

  console.log(`${MODULE_ID} | Ready.`);
});

Hooks.on("calendaria.dateTimeChange", async data => {
  if (!isPrimaryGM()) return;

  const diff = Number(data?.diff ?? 0);
  if (diff <= 0) {
    lastKnownWorldTime = Number(data?.worldTime ?? game.time.worldTime);
    return;
  }

  lastKnownWorldTime = Number(data?.worldTime ?? game.time.worldTime);
  await OxygenFeature.consumeGameSeconds(diff, "calendaria.dateTimeChange");
  await CustomConditionsFeature.actions.expireElapsedConditions();
  await SurvivalFeature.actions.checkAll();
  await StimpackOverdoseFeature.actions.checkAll();
  await StimpackOverdoseFeature.actions.checkAll();
  await SurvivalFeature.actions.checkAll();
});

Hooks.on("updateWorldTime", async (worldTime, diff, options, userId) => {
  if (!isPrimaryGM()) return;

  // Calendaria déclenche son propre hook. S'il est actif, on évite la double décrémentation.
  if (globalThis.CALENDARIA) return;

  let delta = Number(diff);
  if (!Number.isFinite(delta)) {
    const previous = Number.isFinite(lastKnownWorldTime) ? lastKnownWorldTime : worldTime;
    delta = Number(worldTime) - previous;
  }

  lastKnownWorldTime = Number(worldTime);

  if (delta <= 0) return;
  await OxygenFeature.consumeGameSeconds(delta, "updateWorldTime");
  await CustomConditionsFeature.actions.expireElapsedConditions();
});

Hooks.on("updateActor", (actor, changes) => {
  const app = getVitalsApp();
  if (!app?.rendered) return;

  if (
    foundry.utils.hasProperty(changes, `flags.${MODULE_ID}`) ||
    foundry.utils.hasProperty(changes, "system.health") ||
    foundry.utils.hasProperty(changes, "system.hits") ||
    foundry.utils.hasProperty(changes, "system.other.stress")
  ) {
    app.render(false);
  }
});
