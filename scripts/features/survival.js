import { MODULE_ID, SURVIVAL } from "../utils/constants.js";
import { fmtTime, normalizeName } from "../utils/common.js";
import { getTrackedActors, isPrimaryGM } from "../utils/actors.js";
import { setting } from "../settings.js";
import { getVitalsApp } from "../apps/vital-signs-app.js";

function now() {
  return Number(game.time.worldTime ?? 0);
}

function getState(actor) {
  const data = foundry.utils.deepClone(actor.getFlag(MODULE_ID, SURVIVAL.FLAG) ?? {});
  const currentTime = now();

  return {
    foodLastResetWorldTime: Number.isFinite(data.foodLastResetWorldTime) ? data.foodLastResetWorldTime : currentTime,
    waterLastResetWorldTime: Number.isFinite(data.waterLastResetWorldTime) ? data.waterLastResetWorldTime : currentTime,
    foodDurationSeconds: Number.isFinite(data.foodDurationSeconds) ? data.foodDurationSeconds : SURVIVAL.DEFAULT_DURATION_SECONDS,
    waterDurationSeconds: Number.isFinite(data.waterDurationSeconds) ? data.waterDurationSeconds : SURVIVAL.DEFAULT_DURATION_SECONDS,
    foodWarned: Boolean(data.foodWarned),
    waterWarned: Boolean(data.waterWarned),
    autoApplyCondition: data.autoApplyCondition !== false
  };
}

async function setState(actor, patch) {
  const state = getState(actor);
  const next = foundry.utils.mergeObject(state, patch, { inplace: false });
  await actor.setFlag(MODULE_ID, SURVIVAL.FLAG, next);
}

async function ensureInitialized(actor) {
  if (!actor.getFlag(MODULE_ID, SURVIVAL.FLAG)) {
    await setState(actor, {
      foodLastResetWorldTime: now(),
      waterLastResetWorldTime: now(),
      foodDurationSeconds: SURVIVAL.DEFAULT_DURATION_SECONDS,
      waterDurationSeconds: SURVIVAL.DEFAULT_DURATION_SECONDS,
      foodWarned: false,
      waterWarned: false,
      autoApplyCondition: true
    });
  }
}

function getRemaining(state, type) {
  const currentTime = now();
  const last = type === "food" ? state.foodLastResetWorldTime : state.waterLastResetWorldTime;
  const duration = type === "food" ? state.foodDurationSeconds : state.waterDurationSeconds;
  return Math.max(0, duration - (currentTime - last));
}

function formatCompact(seconds) {
  seconds = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);

  if (h >= 24) {
    const d = Math.floor(h / 24);
    const rh = h % 24;
    return `${d}j ${rh}h`;
  }

  if (h > 0) return `${h}h ${m}m`;
  return fmtTime(seconds);
}

function hasHungryCondition(actor) {
  const target = normalizeName(SURVIVAL.HUNGRY_CONDITION_NAME);
  return actor.items.some(item => item.type === "condition" && normalizeName(item.name) === target);
}

function findHungryConditionOnActor(actor) {
  const target = normalizeName(SURVIVAL.HUNGRY_CONDITION_NAME);
  return actor.items.find(item => item.type === "condition" && normalizeName(item.name) === target) ?? null;
}

function getConditionPacks() {
  return game.packs.filter(pack => {
    const label = String(pack.metadata?.label ?? pack.title ?? pack.collection ?? "").toLowerCase();
    const collection = String(pack.collection ?? "").toLowerCase();
    const type = String(pack.documentName ?? pack.metadata?.type ?? "");
    return type === "Item" && (label.includes("condition") || collection.includes("condition"));
  });
}

async function findHungryConditionSource() {
  const target = normalizeName(SURVIVAL.HUNGRY_CONDITION_NAME);

  for (const pack of getConditionPacks()) {
    let index;
    try {
      index = await pack.getIndex({ fields: ["name", "type", "img"] });
    } catch (err) {
      console.warn(`${MODULE_ID} | Impossible de lire l'index du compendium`, pack.collection, err);
      continue;
    }

    const entry = index.find(e => e.type === "condition" && normalizeName(e.name) === target);
    if (!entry) continue;

    try {
      return await fromUuid(`Compendium.${pack.collection}.Item.${entry._id}`);
    } catch (err) {
      console.warn(`${MODULE_ID} | Impossible de charger la condition Affamé`, err);
    }
  }

  return null;
}

async function applyHungryCondition(actor, reason) {
  if (hasHungryCondition(actor)) return;

  const source = await findHungryConditionSource();
  let data;

  if (source) {
    data = source.toObject();
    delete data._id;
    delete data.folder;
  } else {
    data = {
      name: SURVIVAL.HUNGRY_CONDITION_NAME,
      type: "condition",
      img: "icons/svg/hazard.svg",
      system: {
        description: "<p>Le personnage souffre de faim, de soif ou d'un manque critique de ressources. Il agit avec un désavantage approprié selon la situation.</p>",
        severity: 0,
        treatment: { value: 0, html: "" }
      }
    };
  }

  await actor.createEmbeddedDocuments("Item", [data]);

  const gmIds = game.users.filter(u => u.isGM && u.active).map(u => u.id);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: gmIds,
    content: `
      <div class="mec-chat-alert mec-survival-alert">
        <strong>CONDITION APPLIQUÉE — ${SURVIVAL.HUNGRY_CONDITION_NAME}</strong><br>
        <span>${foundry.utils.escapeHTML(actor.name)} : ${reason}</span>
      </div>
    `
  });
}

async function notifyGMs(actor, title, message) {
  const gmIds = game.users.filter(u => u.isGM && u.active).map(u => u.id);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper: gmIds,
    content: `
      <div class="mec-chat-alert mec-survival-alert">
        <strong>${foundry.utils.escapeHTML(title)}</strong><br>
        <span>${foundry.utils.escapeHTML(message)}</span>
      </div>
    `
  });
}

async function reset(actor, type) {
  await ensureInitialized(actor);
  const patch = {};

  if (type === "food") {
    patch.foodLastResetWorldTime = now();
    patch.foodWarned = false;
  }

  if (type === "water") {
    patch.waterLastResetWorldTime = now();
    patch.waterWarned = false;
  }

  await setState(actor, patch);
}

async function resetAll(type) {
  for (const actor of getTrackedActors()) {
    await reset(actor, type);
  }
}

async function checkActor(actor) {
  await ensureInitialized(actor);

  const state = getState(actor);
  const foodRemaining = getRemaining(state, "food");
  const waterRemaining = getRemaining(state, "water");
  const patch = {};

  if (state.autoApplyCondition && foodRemaining <= 0 && !state.foodWarned) {
    patch.foodWarned = true;
    await notifyGMs(actor, "NOURRITURE ÉPUISÉE", `${actor.name} n'a pas mangé depuis 24 heures.`);
    await applyHungryCondition(actor, "n'a pas mangé depuis 24 heures");
  }

  if (state.autoApplyCondition && waterRemaining <= 0 && !state.waterWarned) {
    patch.waterWarned = true;
    await notifyGMs(actor, "EAU ÉPUISÉE", `${actor.name} n'a pas bu depuis 24 heures.`);
    await applyHungryCondition(actor, "n'a pas bu depuis 24 heures");
  }

  if (Object.keys(patch).length) await setState(actor, patch);
}

async function checkAll() {
  if (!setting("enableSurvival")) return;
  if (!isPrimaryGM()) return;

  for (const actor of getTrackedActors()) {
    await checkActor(actor);
  }

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

async function getData(actor) {
  await ensureInitialized(actor);
  const state = getState(actor);
  const foodRemaining = getRemaining(state, "food");
  const waterRemaining = getRemaining(state, "water");
  const hungry = Boolean(findHungryConditionOnActor(actor));

  return {
    food: {
      remainingSeconds: foodRemaining,
      remaining: formatCompact(foodRemaining),
      expired: foodRemaining <= 0
    },
    water: {
      remainingSeconds: waterRemaining,
      remaining: formatCompact(waterRemaining),
      expired: waterRemaining <= 0
    },
    hungry,
    autoApplyCondition: state.autoApplyCondition
  };
}

async function renderCard(actor, actorData, mode) {
  return foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/cards/survival-${mode}.hbs`, {
    actor,
    actorData,
    survival: actorData.features.survival
  });
}

function registerHooks() {
  Hooks.on("updateActor", (actor, changes) => {
    const app = getVitalsApp();
    if (!app?.rendered) return;
    if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${SURVIVAL.FLAG}`)) app.render(false);
  });

  for (const hook of ["createItem", "deleteItem"]) {
    Hooks.on(hook, item => {
      const app = getVitalsApp();
      if (!app?.rendered) return;
      if (item.parent?.documentName !== "Actor") return;
      if (item.type === "condition" && normalizeName(item.name) === normalizeName(SURVIVAL.HUNGRY_CONDITION_NAME)) {
        app.render(false);
      }
    });
  }
}

export const SurvivalFeature = {
  id: "survival",
  label: "Survie",
  settingKey: "enableSurvival",
  getData,
  renderCard,
  actions: {
    reset,
    resetAll,
    checkAll
  },
  checkAll,
  registerHooks
};
