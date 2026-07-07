import { MODULE_ID, CUSTOM_CONDITIONS, COURBURE } from "../utils/constants.js";
import { normalizeName } from "../utils/common.js";
import { getVitalsApp } from "../apps/vital-signs-app.js";

function stripHtml(html = "") {
  const div = document.createElement("div");
  div.innerHTML = html;
  return div.textContent || div.innerText || "";
}

function secondsFromDuration(value, unit) {
  const n = Math.max(0, Number(value) || 0);
  if (unit === "permanent") return 0;
  if (unit === "days") return n * 86400;
  if (unit === "hours") return n * 3600;
  if (unit === "minutes") return n * 60;
  if (unit === "rounds") return n * CUSTOM_CONDITIONS.ROUND_SECONDS;
  return n;
}

function formatRemaining(seconds) {
  seconds = Math.max(0, Math.floor(Number(seconds) || 0));
  const d = Math.floor(seconds / 86400);
  seconds %= 86400;
  const h = Math.floor(seconds / 3600);
  seconds %= 3600;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (d > 0) return `${d}j ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function isCourbureItem(item) {
  const normalized = normalizeName(item.name);
  const original = normalizeName(item.flags?.babele?.originalName);
  return (
    normalized === COURBURE.NAME ||
    normalized === COURBURE.NAME_PLURAL ||
    original === COURBURE.ORIGINAL_NAME
  );
}

function isDisplayableCondition(item) {
  // Le système MOSH utilise des Items de type "condition".
  // On synchronise donc toutes les conditions de la feuille, même celles créées à la main,
  // sauf COURBURE qui possède déjà sa propre carte dédiée.
  return item?.type === "condition" && !isCourbureItem(item);
}


function getConditionPacks() {
  return game.packs.filter(pack => {
    const label = String(pack.metadata?.label ?? pack.title ?? pack.collection ?? "");
    const collection = String(pack.collection ?? "");
    const type = String(pack.documentName ?? pack.metadata?.type ?? "");
    const normalizedLabel = label.toLowerCase();
    const normalizedCollection = collection.toLowerCase();

    return (
      type === "Item" &&
      (
        normalizedLabel === "condition(1e)" ||
        normalizedLabel === "conditions(1e)" ||
        normalizedLabel.includes("condition") ||
        normalizedCollection.includes("condition")
      )
    );
  });
}

async function getCompendiumConditionChoices() {
  const packs = getConditionPacks();
  const choices = [];

  for (const pack of packs) {
    let index;
    try {
      index = await pack.getIndex({ fields: ["name", "type", "img"] });
    } catch (err) {
      console.warn(`${MODULE_ID} | Impossible de lire l'index du compendium`, pack.collection, err);
      continue;
    }

    for (const entry of index) {
      if (entry.type && entry.type !== "condition") continue;
      const normalized = normalizeName(entry.name);
      if (
        normalized === COURBURE.NAME ||
        normalized === COURBURE.NAME_PLURAL ||
        normalized === COURBURE.ORIGINAL_NAME
      ) continue;

      choices.push({
        uuid: `Compendium.${pack.collection}.Item.${entry._id}`,
        name: entry.name,
        packLabel: pack.metadata?.label ?? pack.title ?? pack.collection
      });
    }
  }

  return choices.sort((a, b) => a.name.localeCompare(b.name));
}

async function getCompendiumConditionByUuid(uuid) {
  if (!uuid) return null;

  try {
    const item = await fromUuid(uuid);
    if (!item || item.type !== "condition") return null;
    if (isCourbureItem(item)) return null;
    return item;
  } catch (err) {
    console.warn(`${MODULE_ID} | Impossible de charger la condition de compendium`, uuid, err);
    return null;
  }
}

function getItems(actor) {
  if (!actor) return [];
  return actor.items
    .filter(isDisplayableCondition)
    .sort((a, b) => {
      const af = a.getFlag(MODULE_ID, CUSTOM_CONDITIONS.FLAG) ?? {};
      const bf = b.getFlag(MODULE_ID, CUSTOM_CONDITIONS.FLAG) ?? {};
      const aEnd = af.hasDuration ? af.endWorldTime : Infinity;
      const bEnd = bf.hasDuration ? bf.endWorldTime : Infinity;
      return (aEnd ?? Infinity) - (bEnd ?? Infinity) || a.name.localeCompare(b.name);
    });
}

function getItem(actor, itemId) {
  return actor?.items?.get(itemId) ?? null;
}

function getFlagData(item) {
  return item.getFlag(MODULE_ID, CUSTOM_CONDITIONS.FLAG) ?? {};
}

function buildItemData(item) {
  const flag = getFlagData(item);
  const isManaged = Boolean(flag.custom);
  const now = game.time.worldTime ?? 0;
  const hasDuration = Boolean(flag.hasDuration);
  const end = Number(flag.endWorldTime ?? 0);
  const remainingSeconds = hasDuration ? Math.max(0, end - now) : null;
  const expired = hasDuration && remainingSeconds <= 0;

  return {
    id: item.id,
    name: item.name,
    description: item.system?.description ?? "",
    isManaged,
    isManual: !isManaged,
    hasDuration,
    durationValue: flag.durationValue ?? 0,
    durationUnit: flag.durationUnit ?? "hours",
    durationSeconds: flag.durationSeconds ?? 0,
    startWorldTime: flag.startWorldTime ?? now,
    endWorldTime: flag.endWorldTime ?? null,
    remainingSeconds,
    remaining: hasDuration ? (expired ? "expirée" : formatRemaining(remainingSeconds)) : "permanent",
    expired
  };
}

async function getData(actor) {
  const items = getItems(actor).map(buildItemData);
  return { items, count: items.length };
}

async function create(actor, payload) {
  const sourceItem = payload.sourceUuid ? await getCompendiumConditionByUuid(payload.sourceUuid) : null;

  const cleanName = String(sourceItem?.name ?? payload.name ?? "").trim();
  if (!cleanName) return ui.notifications.warn("Nom de condition obligatoire.");

  const seconds = secondsFromDuration(payload.durationValue, payload.durationUnit);
  const now = game.time.worldTime ?? 0;
  const hasDuration = seconds > 0;

  let data;

  if (sourceItem) {
    data = sourceItem.toObject();
    delete data._id;
    delete data.folder;
    data.name = sourceItem.name;
    data.img = sourceItem.img;
    data.type = "condition";
    data.system = data.system ?? {};
    data.system.description = sourceItem.system?.description ?? "";
  } else {
    data = {
      name: cleanName,
      type: "condition",
      img: `modules/${MODULE_ID}/assets/custom-condition.png`,
      system: {
        description: payload.description ?? "",
        severity: 0,
        treatment: { value: 0, html: "" }
      }
    };
  }

  data.flags = data.flags ?? {};
  data.flags[MODULE_ID] = data.flags[MODULE_ID] ?? {};
  data.flags[MODULE_ID][CUSTOM_CONDITIONS.FLAG] = {
    custom: !sourceItem,
    fromCompendium: Boolean(sourceItem),
    sourceUuid: payload.sourceUuid || null,
    durationValue: Number(payload.durationValue) || 0,
    durationUnit: payload.durationUnit,
    durationSeconds: seconds,
    hasDuration,
    startWorldTime: now,
    endWorldTime: hasDuration ? now + seconds : null
  };

  await actor.createEmbeddedDocuments("Item", [data]);
}

async function update(actor, itemId, payload) {
  const item = getItem(actor, itemId);
  if (!item) return;

  const sourceItem = payload.sourceUuid ? await getCompendiumConditionByUuid(payload.sourceUuid) : null;
  const cleanName = String(sourceItem?.name ?? payload.name ?? "").trim();
  if (!cleanName) return ui.notifications.warn("Nom de condition obligatoire.");

  const seconds = secondsFromDuration(payload.durationValue, payload.durationUnit);
  const now = game.time.worldTime ?? 0;
  const hasDuration = seconds > 0;

  const updateData = {
    name: cleanName,
    [`flags.${MODULE_ID}.${CUSTOM_CONDITIONS.FLAG}`]: {
      custom: !sourceItem,
      fromCompendium: Boolean(sourceItem),
      sourceUuid: payload.sourceUuid || null,
      durationValue: Number(payload.durationValue) || 0,
      durationUnit: payload.durationUnit,
      durationSeconds: seconds,
      hasDuration,
      startWorldTime: now,
      endWorldTime: hasDuration ? now + seconds : null
    }
  };

  if (sourceItem) {
    updateData.img = sourceItem.img;
    updateData.system = foundry.utils.deepClone(sourceItem.system ?? {});
  } else {
    updateData["system.description"] = payload.description ?? "";
  }

  await item.update(updateData);
}

async function remove(actor, itemId) {
  const item = getItem(actor, itemId);
  if (!item) return;

  const confirmed = await Dialog.confirm({
    title: "Supprimer la condition",
    content: `<p>Supprimer la condition <strong>${foundry.utils.escapeHTML(item.name)}</strong> de <strong>${foundry.utils.escapeHTML(actor.name)}</strong> ?</p>`,
    yes: () => true,
    no: () => false,
    defaultYes: false
  });

  if (confirmed) await actor.deleteEmbeddedDocuments("Item", [item.id]);
}

async function showDescription(actor, itemId) {
  const item = getItem(actor, itemId);
  if (!item) return;

  const built = buildItemData(item);
  const description = item.system?.description || "<p><em>Aucune description.</em></p>";

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    content: `
      <div class="mec-chat-alert mec-custom-condition">
        <strong>${foundry.utils.escapeHTML(item.name)}</strong><br>
        <span>Personnage : ${foundry.utils.escapeHTML(actor.name)}</span><br>
        <span>Durée restante : <strong>${built.remaining}</strong></span>
        <hr>
        ${description}
      </div>
    `
  });
}

async function openDialog(actor, itemId = null) {
  const item = itemId ? getItem(actor, itemId) : null;
  const flag = item ? getFlagData(item) : {};
  const name = item?.name ?? "";
  const durationValue = flag.durationValue ?? 1;
  const durationUnit = flag.hasDuration === false ? "permanent" : (flag.durationUnit ?? "hours");
  const description = item?.system?.description ?? "";
  const sourceUuid = flag.sourceUuid ?? "";

  const choices = await getCompendiumConditionChoices();
  const choiceOptions = choices.map(choice => {
    const selected = choice.uuid === sourceUuid ? "selected" : "";
    return `<option value="${choice.uuid}" ${selected}>${foundry.utils.escapeHTML(choice.name)}</option>`;
  }).join("");

  const content = `
    <form class="mec-condition-form">
      <div class="form-group">
        <label>Condition préexistante</label>
        <select name="sourceUuid" class="mec-condition-source">
          <option value="">— Condition personnalisée —</option>
          ${choiceOptions}
        </select>
        <p class="notes">Les conditions du compendium Condition(1e) utilisent leur nom, description et icône. COURBURE reste gérée à part.</p>
      </div>

      <div class="form-group mec-custom-condition-fields">
        <label>Nom de la condition personnalisée</label>
        <input type="text" name="name" value="${foundry.utils.escapeHTML(name)}" autofocus>
      </div>

      <div class="form-group">
        <label>Durée</label>
        <div class="mec-duration-row">
          <input type="number" name="durationValue" min="0" step="1" value="${durationValue}">
          <select name="durationUnit">
            <option value="permanent" ${durationUnit === "permanent" ? "selected" : ""}>permanent</option>
            <option value="days" ${durationUnit === "days" ? "selected" : ""}>jours</option>
            <option value="hours" ${durationUnit === "hours" ? "selected" : ""}>heures</option>
            <option value="minutes" ${durationUnit === "minutes" ? "selected" : ""}>minutes</option>
            <option value="seconds" ${durationUnit === "seconds" ? "selected" : ""}>secondes</option>
            <option value="rounds" ${durationUnit === "rounds" ? "selected" : ""}>rounds</option>
          </select>
        </div>
        <p class="notes">1 round = 10 secondes. Permanent = pas de timer.</p>
      </div>

      <div class="form-group mec-custom-condition-fields">
        <label>Description personnalisée</label>
        <textarea name="description" rows="6">${foundry.utils.escapeHTML(stripHtml(description))}</textarea>
      </div>
    </form>
  `;

  return new Promise(resolve => {
    const dialog = new Dialog({
      title: item ? "Modifier une condition" : "Ajouter une condition",
      content,
      buttons: {
        save: {
          icon: '<i class="fas fa-save"></i>',
          label: item ? "Modifier" : "Ajouter",
          callback: async html => {
            const form = html[0].querySelector("form");
            const fd = new FormData(form);
            const unit = fd.get("durationUnit");
            const isPermanent = unit === "permanent";

            const payload = {
              sourceUuid: fd.get("sourceUuid"),
              name: fd.get("name"),
              durationValue: isPermanent ? 0 : (Number(fd.get("durationValue")) || 0),
              durationUnit: isPermanent ? "permanent" : unit,
              description: `<p>${foundry.utils.escapeHTML(fd.get("description") ?? "").replaceAll("\n", "<br>")}</p>`
            };

            if (item) await update(actor, item.id, payload);
            else await create(actor, payload);
            resolve(true);
          }
        },
        cancel: { icon: '<i class="fas fa-times"></i>', label: "Annuler", callback: () => resolve(false) }
      },
      default: "save",
      close: () => resolve(false),
      render: html => {
        const root = html[0];
        const source = root.querySelector("[name='sourceUuid']");
        const customFields = root.querySelectorAll(".mec-custom-condition-fields");

        const toggleCustomFields = () => {
          const isCompendium = Boolean(source?.value);
          customFields.forEach(field => field.style.display = isCompendium ? "none" : "");
        };

        source?.addEventListener("change", toggleCustomFields);
        toggleCustomFields();
      }
    });

    dialog.render(true);
  });
}


async function notifyGMsConditionExpired(actor, item) {
  const gmUsers = game.users.filter(u => u.isGM && u.active);
  const whisper = gmUsers.map(u => u.id);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor }),
    whisper,
    content: `
      <div class="mec-chat-alert mec-custom-condition mec-expired-condition">
        <strong>CONDITION TERMINÉE</strong><br>
        <span><strong>${foundry.utils.escapeHTML(item.name)}</strong> vient de se terminer pour <strong>${foundry.utils.escapeHTML(actor.name)}</strong>.</span>
      </div>
    `
  });
}

async function expireElapsedConditions() {
  const now = game.time.worldTime ?? 0;

  for (const actor of game.actors) {
    if (actor.type !== "character") continue;

    const expiredItems = getItems(actor).filter(item => {
      const flag = getFlagData(item);
      return flag.custom && flag.hasDuration && Number(flag.endWorldTime ?? Infinity) <= now;
    });

    if (!expiredItems.length) continue;

    for (const item of expiredItems) {
      await notifyGMsConditionExpired(actor, item);
    }

    await actor.deleteEmbeddedDocuments("Item", expiredItems.map(item => item.id));
  }

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

async function renderCard(actor, actorData, mode) {
  return foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/cards/custom-conditions-${mode}.hbs`, {
    actor,
    actorData,
    customConditions: actorData.features.customConditions
  });
}

function registerHooks() {
  for (const hook of ["updateItem", "createItem", "deleteItem"]) {
    Hooks.on(hook, item => {
      const app = getVitalsApp();
      if (!app?.rendered) return;
      if (item.parent?.documentName !== "Actor") return;
      if (item.type === "condition") app.render(false);
    });
  }
}

export const CustomConditionsFeature = {
  id: "customConditions",
  label: "Conditions",
  settingKey: "enableCustomConditions",
  getData,
  renderCard,
  actions: { openDialog, remove, showDescription, expireElapsedConditions },
  registerHooks
};
