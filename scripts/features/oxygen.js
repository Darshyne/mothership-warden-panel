import { MODULE_ID, LEGACY_OXYGEN_MODULE_ID, FLAGS, OXYGEN } from "../utils/constants.js";
import { clamp, fmtTime, getRawFlag, pct, roundUnits } from "../utils/common.js";
import { getTrackedActors, isPrimaryGM } from "../utils/actors.js";
import { setting } from "../settings.js";
import { getVitalsApp } from "../apps/vital-signs-app.js";

function getEquippedOxygenItems(actor) {
  if (!actor) return [];

  return actor.items
    .filter(item => {
      const isArmor = item.type === "armor";
      const equipped = Boolean(item.system?.equipped);
      const max = Number(item.system?.oxygenMax ?? 0);
      return isArmor && equipped && max > 0;
    })
    .sort((a, b) => {
      const aMax = Number(a.system?.oxygenMax ?? 0);
      const bMax = Number(b.system?.oxygenMax ?? 0);
      return bMax - aMax || a.name.localeCompare(b.name);
    });
}

function getActiveOxygenItem(actor) {
  return getEquippedOxygenItems(actor)[0] ?? null;
}

function getActorOxygenState(actor) {
  const data = foundry.utils.deepClone(
    actor.getFlag(MODULE_ID, FLAGS.OXYGEN)
    ?? getRawFlag(actor, LEGACY_OXYGEN_MODULE_ID, FLAGS.OXYGEN)
    ?? {}
  );

  return {
    enabled: Boolean(data.enabled),
    warned50: Boolean(data.warned50),
    warned10: Boolean(data.warned10),
    critical: Boolean(data.critical),
    lastUpdate: Number.isFinite(data.lastUpdate) ? data.lastUpdate : Date.now(),
    lastWorldTime: Number.isFinite(data.lastWorldTime) ? data.lastWorldTime : game.time.worldTime
  };
}

async function setActorOxygenState(actor, patch) {
  const current = getActorOxygenState(actor);
  const next = foundry.utils.mergeObject(current, patch, { inplace: false });

  next.enabled = Boolean(next.enabled);
  next.warned50 = Boolean(next.warned50);
  next.warned10 = Boolean(next.warned10);
  next.critical = Boolean(next.critical);
  next.lastUpdate = Date.now();
  next.lastWorldTime = Number.isFinite(next.lastWorldTime) ? next.lastWorldTime : game.time.worldTime;

  await actor.setFlag(MODULE_ID, FLAGS.OXYGEN, next);
}

async function updateOxygenItem(item, patch) {
  const oldMaxUnits = Math.max(0, Number(item.system?.oxygenMax ?? 0));
  const oldCurrentUnits = Number.isFinite(Number(item.system?.oxygenCurrent))
    ? Number(item.system?.oxygenCurrent)
    : oldMaxUnits;

  const nextMax = patch.oxygenMax !== undefined
    ? Math.max(0, roundUnits(patch.oxygenMax))
    : oldMaxUnits;

  const nextCurrent = patch.oxygenCurrent !== undefined
    ? clamp(roundUnits(patch.oxygenCurrent), 0, nextMax)
    : clamp(oldCurrentUnits, 0, nextMax);

  const update = {};

  if (patch.oxygenMax !== undefined) update["system.oxygenMax"] = nextMax;
  if (patch.oxygenCurrent !== undefined || nextCurrent !== oldCurrentUnits) update["system.oxygenCurrent"] = nextCurrent;

  if (Object.keys(update).length) await item.update(update);
}

function getActorOxygen(actor) {
  const state = getActorOxygenState(actor);
  const item = getActiveOxygenItem(actor);
  const equippedItems = getEquippedOxygenItems(actor);

  if (!item) {
    return {
      hasEquipment: false,
      multipleEquipment: false,
      itemId: null,
      itemName: "",
      currentUnits: 0,
      maxUnits: 0,
      current: 0,
      max: 0,
      enabled: false,
      warned50: state.warned50,
      warned10: state.warned10,
      critical: false,
      lastUpdate: state.lastUpdate,
      lastWorldTime: state.lastWorldTime
    };
  }

  const maxUnits = Math.max(0, Number(item.system?.oxygenMax ?? 0));
  const currentUnitsRaw = Number.isFinite(Number(item.system?.oxygenCurrent))
    ? Number(item.system?.oxygenCurrent)
    : maxUnits;
  const currentUnits = clamp(currentUnitsRaw, 0, maxUnits);

  return {
    hasEquipment: true,
    multipleEquipment: equippedItems.length > 1,
    itemId: item.id,
    itemName: item.name,
    currentUnits,
    maxUnits,
    current: currentUnits * OXYGEN.SECONDS_PER_UNIT,
    max: maxUnits * OXYGEN.SECONDS_PER_UNIT,
    enabled: state.enabled && currentUnits > 0 && !state.critical,
    warned50: state.warned50,
    warned10: state.warned10,
    critical: state.critical || currentUnits <= 0,
    lastUpdate: state.lastUpdate,
    lastWorldTime: state.lastWorldTime
  };
}

async function ensureInitialized(actor) {
  if (!actor) return;

  if (!actor.getFlag(MODULE_ID, FLAGS.OXYGEN)) {
    const legacy = getRawFlag(actor, LEGACY_OXYGEN_MODULE_ID, FLAGS.OXYGEN);
    await setActorOxygenState(actor, legacy ?? {
      enabled: false,
      warned50: false,
      warned10: false,
      critical: false,
      lastWorldTime: game.time.worldTime
    });
  }

  const item = getActiveOxygenItem(actor);
  if (!item) return;

  const max = Number(item.system?.oxygenMax ?? 0);
  const cur = item.system?.oxygenCurrent;

  if (!Number.isFinite(Number(cur))) {
    await item.update({ "system.oxygenCurrent": max });
  }

  const oxy = getActorOxygen(actor);
  if (oxy.currentUnits > 0 && oxy.critical) {
    await setActorOxygenState(actor, { critical: false, lastWorldTime: game.time.worldTime });
  }
}

async function sendOxygenAlert(actor, type) {
  let content = "";

  if (type === "50") {
    content = `
      <div class="mec-chat-alert mec-warning">
        <strong>OXYGÈNE — 50%</strong><br>
        ${foundry.utils.escapeHTML(actor.name)} a atteint 50% d'oxygène restant.
      </div>
    `;
  }

  if (type === "10") {
    content = `
      <div class="mec-chat-alert mec-critical">
        <strong>OXYGÈNE CRITIQUE — 10%</strong><br>
        ${foundry.utils.escapeHTML(actor.name)} a moins de 10% d'oxygène restant.
      </div>
    `;
  }

  if (type === "0") {
    content = `
      <div class="mec-chat-alert mec-zero">
        <strong>OXYGÈNE ÉPUISÉ — MODE CRITIQUE</strong><br>
        ${foundry.utils.escapeHTML(actor.name)} n'a plus d'oxygène. Procédure d'asphyxie requise.
      </div>
    `;
  }

  if (!content) return;

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content
  });
}

async function consumeGameSeconds(deltaSeconds, source = "worldTime") {
  if (!setting("enableOxygen")) return;
  if (!isPrimaryGM()) return;

  const elapsed = Math.max(0, Number(deltaSeconds) || 0);
  if (elapsed <= 0) return;

  for (const actor of getTrackedActors()) {
    await ensureInitialized(actor);

    const oxy = getActorOxygen(actor);

    if (!oxy.hasEquipment) continue;
    if (!oxy.enabled || oxy.critical || oxy.currentUnits <= 0) {
      await setActorOxygenState(actor, { lastWorldTime: game.time.worldTime });
      continue;
    }

    const consumedUnits = elapsed / OXYGEN.SECONDS_PER_UNIT;
    const nextUnits = Math.max(0, oxy.currentUnits - consumedUnits);
    const nextPct = pct(nextUnits, oxy.maxUnits);

    const statePatch = { lastWorldTime: game.time.worldTime };
    let alert = null;

    if (!oxy.warned50 && nextPct <= OXYGEN.WARNING_50) {
      statePatch.warned50 = true;
      alert = "50";
    }

    if (!oxy.warned10 && nextPct <= OXYGEN.WARNING_10) {
      statePatch.warned10 = true;
      alert = "10";
    }

    if (nextUnits <= 0) {
      statePatch.enabled = false;
      statePatch.critical = true;
      statePatch.warned50 = true;
      statePatch.warned10 = true;
      alert = "0";
    }

    const item = actor.items.get(oxy.itemId);
    if (item) await updateOxygenItem(item, { oxygenCurrent: nextUnits });
    await setActorOxygenState(actor, statePatch);
    if (alert) await sendOxygenAlert(actor, alert);
  }

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

async function toggle(actor) {
  const oxy = getActorOxygen(actor);

  if (!oxy.hasEquipment) {
    ui.notifications.warn(`${actor.name} n'a aucune armure équipée avec une réserve d'oxygène.`);
    return;
  }

  await setActorOxygenState(actor, {
    enabled: !oxy.enabled && oxy.currentUnits > 0 && !oxy.critical,
    lastWorldTime: game.time.worldTime
  });
}

async function fill(actor) {
  const item = getActiveOxygenItem(actor);

  if (!item) {
    ui.notifications.warn(`${actor.name} n'a aucune armure équipée avec une réserve d'oxygène.`);
    return;
  }

  const max = Math.max(0, Number(item.system?.oxygenMax ?? OXYGEN.DEFAULT_MAX_UNITS));
  await updateOxygenItem(item, { oxygenCurrent: max });
  await setActorOxygenState(actor, {
    enabled: false,
    warned50: false,
    warned10: false,
    critical: false,
    lastWorldTime: game.time.worldTime
  });
}

async function adjust(actor, deltaUnits) {
  const item = getActiveOxygenItem(actor);

  if (!item) {
    ui.notifications.warn(`${actor.name} n'a aucune armure équipée avec une réserve d'oxygène.`);
    return;
  }

  const oxy = getActorOxygen(actor);
  const nextUnits = clamp(oxy.currentUnits + deltaUnits, 0, oxy.maxUnits);

  await updateOxygenItem(item, { oxygenCurrent: nextUnits });
  await setActorOxygenState(actor, {
    critical: nextUnits <= 0,
    enabled: nextUnits <= 0 ? false : oxy.enabled,
    warned50: pct(nextUnits, oxy.maxUnits) <= OXYGEN.WARNING_50,
    warned10: pct(nextUnits, oxy.maxUnits) <= OXYGEN.WARNING_10,
    lastWorldTime: game.time.worldTime
  });
}

async function setMaxUnits(actor, units) {
  const item = getActiveOxygenItem(actor);

  if (!item) {
    ui.notifications.warn(`${actor.name} n'a aucune armure équipée avec oxygène.`);
    return;
  }

  const oxy = getActorOxygen(actor);
  const newMax = Math.max(0, Number(units) || 0);
  const newCurrent = Math.min(oxy.currentUnits, newMax);

  await updateOxygenItem(item, {
    oxygenMax: newMax,
    oxygenCurrent: newCurrent
  });

  await setActorOxygenState(actor, {
    critical: newCurrent <= 0,
    enabled: newCurrent <= 0 ? false : oxy.enabled,
    warned50: pct(newCurrent, newMax) <= OXYGEN.WARNING_50,
    warned10: pct(newCurrent, newMax) <= OXYGEN.WARNING_10,
    lastWorldTime: game.time.worldTime
  });
}

async function toggleAll() {
  const actors = getTrackedActors();
  const shouldEnable = actors.some(actor => {
    const oxy = getActorOxygen(actor);
    return oxy.hasEquipment && !oxy.enabled && oxy.currentUnits > 0 && !oxy.critical;
  });

  for (const actor of actors) {
    const oxy = getActorOxygen(actor);
    if (!oxy.hasEquipment) continue;

    await setActorOxygenState(actor, {
      enabled: shouldEnable && oxy.currentUnits > 0 && !oxy.critical,
      lastWorldTime: game.time.worldTime
    });
  }
}

async function fillAll() {
  for (const actor of getTrackedActors()) await fill(actor);
}

async function adjustAll(deltaUnits) {
  for (const actor of getTrackedActors()) await adjust(actor, deltaUnits);
}

async function getData(actor) {
  await ensureInitialized(actor);
  const oxy = getActorOxygen(actor);
  const ratio = pct(oxy.currentUnits, oxy.maxUnits);

  return {
    itemId: oxy.itemId,
    itemName: oxy.itemName,
    hasEquipment: oxy.hasEquipment,
    multipleEquipment: oxy.multipleEquipment,
    currentUnits: Math.round(oxy.currentUnits * 100) / 100,
    maxUnits: Math.round(oxy.maxUnits * 100) / 100,
    time: fmtTime(oxy.current),
    maxMinutes: Math.round(oxy.max / 60),
    percent: Math.round(ratio * 100),
    barWidth: Math.round(ratio * 100),
    enabled: oxy.enabled,
    critical: oxy.critical,
    className: oxy.critical ? "critical" : ratio <= OXYGEN.WARNING_10 ? "danger" : ""
  };
}

async function renderCard(actor, actorData, mode) {
  const data = {
    actor,
    actorData,
    oxygen: actorData.features.oxygen,
    unitLabel: "1 unité O₂ = 1 heure"
  };

  return foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/cards/oxygen-${mode}.hbs`, data);
}

function registerHooks() {
  Hooks.on("updateItem", (item, changes) => {
    const app = getVitalsApp();
    if (!app?.rendered) return;
    if (item.parent?.documentName !== "Actor") return;

    if (
      foundry.utils.hasProperty(changes, "system.oxygenCurrent") ||
      foundry.utils.hasProperty(changes, "system.oxygenMax") ||
      foundry.utils.hasProperty(changes, "system.equipped")
    ) {
      app.render(false);
    }
  });

  Hooks.on("deleteItem", item => {
    const app = getVitalsApp();
    if (!app?.rendered) return;
    if (item.parent?.documentName !== "Actor") return;
    if (item.type === "armor") app.render(false);
  });

  Hooks.on("createItem", item => {
    const app = getVitalsApp();
    if (!app?.rendered) return;
    if (item.parent?.documentName !== "Actor") return;
    if (item.type === "armor") app.render(false);
  });
}

export const OxygenFeature = {
  id: "oxygen",
  label: "Oxygène",
  settingKey: "enableOxygen",
  gmTemplate: `modules/${MODULE_ID}/templates/cards/oxygen-gm.hbs`,
  playerTemplate: `modules/${MODULE_ID}/templates/cards/oxygen-player.hbs`,
  getData,
  renderCard,
  actions: {
    toggle,
    fill,
    adjust,
    setMaxUnits,
    toggleAll,
    fillAll,
    adjustAll
  },
  consumeGameSeconds,
  get: getActorOxygen,
  getEquippedItem: getActiveOxygenItem,
  ensureInitialized,
  registerHooks
};
