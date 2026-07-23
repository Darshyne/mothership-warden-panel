import { MODULE_ID, STIMPACK_OVERDOSE } from "../utils/constants.js";
import { fmtTime, normalizeName } from "../utils/common.js";
import { getTrackedActors, isPrimaryGM } from "../utils/actors.js";
import { getVitalsApp } from "../apps/vital-signs-app.js";
import { setting } from "../settings.js";

const renderTemplate = foundry.applications.handlebars.renderTemplate;

function now() {
  return Number(game.time.worldTime ?? 0);
}

function pruneDoses(doses) {
  const current = now();
  return (Array.isArray(doses) ? doses : [])
    .map(Number)
    .filter(t => Number.isFinite(t) && current - t < STIMPACK_OVERDOSE.DURATION_SECONDS)
    .sort((a, b) => a - b);
}

function getState(actor) {
  const data = foundry.utils.deepClone(actor.getFlag(MODULE_ID, STIMPACK_OVERDOSE.FLAG) ?? {});
  return {
    doses: pruneDoses(data.doses ?? []),
    warned: Boolean(data.warned)
  };
}

async function setState(actor, patch) {
  const current = getState(actor);
  const next = foundry.utils.mergeObject(current, patch, { inplace: false });
  next.doses = pruneDoses(next.doses ?? []);
  await actor.setFlag(MODULE_ID, STIMPACK_OVERDOSE.FLAG, next);
}

function getConditionItem(actor) {
  if (!actor) return null;
  const target = normalizeName(STIMPACK_OVERDOSE.CONDITION_NAME);
  return actor.items.find(item => item.type === "condition" && normalizeName(item.name) === target) ?? null;
}

function getDescriptionHtml() {
  return `
    <p><strong>Stimpack Overdose.</strong> L’usage excessif de stimpaks et autres drogues dangereuses comporte un risque d’overdose.</p>
    <p>Quand un personnage prend plus d’un stimpak en 24 heures, lancez <strong>1d10</strong>. Si le résultat est inférieur au nombre de doses prises dans les dernières 24 heures, effectuez un <strong>Death Save</strong>.</p>
    <p>Chaque dose reste comptabilisée pendant 24 heures.</p>
  `;
}

async function ensureCondition(actor, severity) {
  let item = getConditionItem(actor);

  if (severity <= 0) {
    if (item) await actor.deleteEmbeddedDocuments("Item", [item.id]);
    return null;
  }

  if (!item) {
    const data = {
      name: STIMPACK_OVERDOSE.CONDITION_NAME,
      type: "condition",
      img: `modules/${MODULE_ID}/assets/custom-condition.png`,
      system: {
        description: getDescriptionHtml(),
        severity,
        treatment: { value: 0, html: "" }
      },
      flags: {
        [MODULE_ID]: {
          [STIMPACK_OVERDOSE.FLAG]: {
            special: true
          }
        }
      }
    };

    const created = await actor.createEmbeddedDocuments("Item", [data]);
    item = created[0];
  } else {
    await item.update({
      "system.severity": severity,
      "system.description": getDescriptionHtml(),
      [`flags.${MODULE_ID}.${STIMPACK_OVERDOSE.FLAG}`]: { special: true }
    });
  }

  return item;
}

async function syncActor(actor) {
  const state = getState(actor);
  await setState(actor, { doses: state.doses });
  await ensureCondition(actor, state.doses.length);
}

async function checkAll() {
  if (!setting("enableStimpackOverdose")) return;
  if (!isPrimaryGM()) return;

  for (const actor of getTrackedActors()) {
    await syncActor(actor);
  }

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

function nextExpirySeconds(doses) {
  const clean = pruneDoses(doses);
  if (!clean.length) return null;
  return Math.max(0, STIMPACK_OVERDOSE.DURATION_SECONDS - (now() - clean[0]));
}

function formatRemaining(seconds) {
  if (seconds === null || seconds === undefined) return "—";
  return fmtTime(seconds);
}

async function addDose(actor) {
  const state = getState(actor);
  const doses = pruneDoses([...state.doses, now()]);
  await setState(actor, { doses });
  await ensureCondition(actor, doses.length);

  if (doses.length > 1) {
    await rollOverdose(actor, false);
  }

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

async function removeDose(actor) {
  const state = getState(actor);
  const doses = pruneDoses(state.doses);
  doses.pop();
  await setState(actor, { doses });
  await ensureCondition(actor, doses.length);

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

async function clear(actor) {
  const confirmed = await Dialog.confirm({
    title: "Réinitialiser Stimpack Overdose",
    content: `<p>Réinitialiser toutes les doses de stimpak comptabilisées pour <strong>${foundry.utils.escapeHTML(actor.name)}</strong> ?</p>`,
    yes: () => true,
    no: () => false,
    defaultYes: false
  });

  if (!confirmed) return;

  await setState(actor, { doses: [] });
  await ensureCondition(actor, 0);

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

async function rollOverdose(actor, manual = true) {
  const state = getState(actor);
  const doses = pruneDoses(state.doses);
  const doseCount = doses.length;

  if (doseCount <= 1 && manual) {
    ui.notifications.info(`${actor.name} n'a pas pris plus d'un stimpak dans les dernières 24h.`);
  }

  const roll = await new Roll("1d10").evaluate();
  const result = roll.total;
  const overdose = doseCount > 1 && result < doseCount;

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `
      <div class="mec-chat-alert mec-stimpack-overdose-alert ${overdose ? "mec-critical" : ""}">
        <strong>STIMPAK OVERDOSE — ${foundry.utils.escapeHTML(actor.name)}</strong><br>
        Doses dans les dernières 24h : <strong>${doseCount}</strong><br>
        Test : <strong>1d10</strong>. Overdose si le résultat est inférieur au nombre de doses.<br>
        ${overdose
          ? `<hr><strong>OVERDOSE.</strong> Effectuer un <strong>Death Save</strong>.`
          : `<hr><strong>Pas d’overdose.</strong>`
        }
      </div>
    `
  });
}

async function getData(actor) {
  const state = getState(actor);
  const doses = pruneDoses(state.doses);
  const severity = doses.length;
  const next = nextExpirySeconds(doses);

  return {
    has: severity > 0,
    severity,
    doses,
    nextExpirySeconds: next,
    nextExpiry: formatRemaining(next),
    danger: severity >= 2,
    critical: severity >= 5
  };
}

async function renderCard(actor, actorData, mode) {
  return foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/cards/stimpack-overdose-${mode}.hbs`, {
    actor,
    actorData,
    stimpackOverdose: actorData.features.stimpackOverdose
  });
}

function registerHooks() {
  Hooks.on("updateActor", (actor, changes) => {
    const app = getVitalsApp();
    if (!app?.rendered) return;
    if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${STIMPACK_OVERDOSE.FLAG}`)) app.render(false);
  });

  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(hook, item => {
      const app = getVitalsApp();
      if (!app?.rendered) return;
      if (item.parent?.documentName !== "Actor") return;
      if (item.type === "condition" && normalizeName(item.name) === normalizeName(STIMPACK_OVERDOSE.CONDITION_NAME)) {
        app.render(false);
      }
    });
  }
}

export const StimpackOverdoseFeature = {
  id: "stimpackOverdose",
  label: "Stimpack",
  settingKey: "enableStimpackOverdose",
  getData,
  renderCard,
  actions: {
    addDose,
    removeDose,
    rollOverdose,
    clear,
    checkAll
  },
  checkAll,
  registerHooks
};
