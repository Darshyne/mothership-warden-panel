import { MODULE_ID } from "../utils/constants.js";
import { getVitalsApp } from "../apps/vital-signs-app.js";

const renderTemplate = foundry.applications.handlebars.renderTemplate;

const SETTING_ENVIRONMENTS = "environmentDefinitions";
const SETTING_ENVIRONMENT_STATE = "environmentState";
const EXPIRING_ENVIRONMENTS = new Set();
let LAST_ENVIRONMENT_ACTIVE_SIGNATURE = null;
let ACTIVE_ENVIRONMENT_VIDEO = null;

const DEFAULT_ENVIRONMENTS = [
  {
    id: "toxic-atmosphere",
    name: "Atmosphère toxique",
    description: "L’atmosphère est irrespirable, mais autrement sans danger direct. Un rebreather ou une armure disposant de sa propre réserve d’oxygène est nécessaire. Sans protection : 1d10 DMG par round, Body Save pour moitié.",
    icon: "fas fa-skull-crossbones",
    timerFormula: "",
    visible: true,
    videoOverlay: "",
    videoOpacity: 70
  },
  {
    id: "corrosive-atmosphere",
    name: "Atmosphère corrosive",
    description: "L’atmosphère est mortelle et destructrice. Elle inflige des dégâts à chaque round passé à sa surface : de 1 DMG / round pour une corrosion légère à 10 DMG / round pour une corrosion élevée. Au-delà, survie impossible sans équipement hautement spécialisé.",
    icon: "fas fa-flask-vial",
    timerFormula: "",
    visible: true,
    videoOverlay: "",
    videoOpacity: 70
  },
  {
    id: "no-o2",
    name: "Sans O₂",
    description: "Dans l’espace ou sans oxygène respirable : un personnage peut survivre 15 secondes avant de perdre connaissance. Après cela, il survit encore 1d5 minutes avant de mourir.",
    icon: "fas fa-lungs",
    timerFormula: "",
    visible: true,
    videoOverlay: "",
    videoOpacity: 70
  },
  {
    id: "zero-g",
    name: "Zero-G",
    description: "Absence de gravité artificielle. La vitesse acquise ne disparaît pas d’elle-même ; il faut l’annuler activement. Les personnages sans entraînement approprié peuvent agir avec désavantage.",
    icon: "fas fa-user-astronaut",
    timerFormula: "",
    visible: true,
    videoOverlay: "",
    videoOpacity: 70
  },
  {
    id: "complete-darkness",
    name: "Noir complet",
    description: "Obscurité totale. Sans source lumineuse, les personnages ne peuvent pas se repérer visuellement. Les menaces, distances et issues deviennent incertaines.",
    icon: "fas fa-moon",
    timerFormula: "",
    visible: true,
    videoOverlay: "",
    videoOpacity: 70
  },
  {
    id: "extreme-cold",
    name: "Froid extrême",
    description: "Sous des températures négatives, l’hypothermie et les engelures peuvent survenir en 10 à 30 minutes sans vêtements appropriés. Pour survivre, il faut ramener le corps à sa température normale. L’hypothermie peut tuer en 30 minutes à 6 heures.",
    icon: "fas fa-snowflake",
    timerFormula: "",
    visible: true,
    videoOverlay: "",
    videoOpacity: 70
  },
  {
    id: "extreme-heat",
    name: "Chaleur extrême",
    description: "Une chaleur supérieure à 100°F / 40°C peut provoquer un coup de chaleur et tuer en quelques heures. Les victimes doivent se déplacer immédiatement vers un endroit plus frais pour faire baisser leur température corporelle.",
    icon: "fas fa-temperature-high",
    timerFormula: "",
    visible: true,
    videoOverlay: "",
    videoOpacity: 70
  },
  {
    id: "radiation",
    name: "Radiation",
    description: "Radiation dangereuse : Niveau 1 trace, aucun effet immédiat ; Niveau 2 aigu, réduisez toutes les Stats et Saves de 1 à chaque round ; Niveau 3 létal, Body Save à chaque round ou dose létale, mort en 1d5 jours. Une armure avec blindage anti-radiation bloque les trois niveaux.",
    icon: "fas fa-radiation",
    timerFormula: "",
    visible: true,
    videoOverlay: "",
    videoOpacity: 70
  },
  {
    id: "custom",
    name: "Personnalisé",
    description: "Condition environnementale personnalisée.",
    icon: "fas fa-exclamation-triangle",
    timerFormula: "",
    visible: true,
    videoOverlay: "",
    videoOpacity: 70
  }
];

function isPrimaryGM() {
  return game.user.isGM && game.users.filter(u => u.isGM && u.active).sort((a, b) => a.id.localeCompare(b.id))[0]?.id === game.user.id;
}

function now() {
  return Number(game.time.worldTime ?? 0);
}

function rerender() {
  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

function getActiveGmWhisperIds() {
  return game.users.filter(u => u.isGM && u.active).map(u => u.id);
}

function getSetting(key, fallback) {
  try {
    return game.settings.get(MODULE_ID, key) ?? fallback;
  } catch (err) {
    console.warn(`${MODULE_ID} | Setting environnement indisponible`, key, err);
    return fallback;
  }
}

async function setSetting(key, value) {
  await game.settings.set(MODULE_ID, key, value);
}

function registerSettings() {
  game.settings.register(MODULE_ID, SETTING_ENVIRONMENTS, {
    name: "Conditions d’environnement",
    scope: "world",
    config: false,
    type: Array,
    default: DEFAULT_ENVIRONMENTS
  });

  game.settings.register(MODULE_ID, SETTING_ENVIRONMENT_STATE, {
    name: "État des conditions d’environnement",
    scope: "world",
    config: false,
    type: Object,
    default: {}
  });

  game.settings.registerMenu(MODULE_ID, "configureEnvironmentMenu", {
    name: "Conditions d’environnement",
    label: "Configurer",
    hint: "Modifier les noms, descriptions, icônes et timers des conditions d’environnement.",
    icon: "fas fa-temperature-half",
    type: EnvironmentConfigApp,
    restricted: true
  });
}

function getDefinitions() {
  const defs = getSetting(SETTING_ENVIRONMENTS, DEFAULT_ENVIRONMENTS);
  if (!Array.isArray(defs) || !defs.length) return foundry.utils.deepClone(DEFAULT_ENVIRONMENTS);

  const byId = new Map(DEFAULT_ENVIRONMENTS.map(d => [d.id, d]));
  return defs.map(d => ({
    ...(byId.get(d.id) ?? {}),
    ...d,
    visible: d.visible !== false,
    videoOpacity: Math.max(0, Math.min(100, Number(d.videoOpacity ?? byId.get(d.id)?.videoOpacity ?? 70) || 70))
  }));
}

function getState() {
  return foundry.utils.deepClone(getSetting(SETTING_ENVIRONMENT_STATE, {}));
}

async function setState(state) {
  await setSetting(SETTING_ENVIRONMENT_STATE, state);
}

function fmtTime(seconds) {
  seconds = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}:${String(s).padStart(2, "0")}`;
  return `${s}s`;
}

function parseSimpleDurationToSeconds(text) {
  const raw = String(text ?? "").trim().toLowerCase();
  if (!raw) return 0;

  const compact = raw
    .replace(/heures?/g, "h")
    .replace(/hours?/g, "h")
    .replace(/minutes?/g, "m")
    .replace(/mins?/g, "m")
    .replace(/secondes?/g, "s")
    .replace(/seconds?/g, "s")
    .replace(/secs?/g, "s")
    .replace(/jours?/g, "d")
    .replace(/days?/g, "d")
    .replace(/\s+/g, "");

  const fixed = compact.match(/^(\d+)(d|h|m|s)$/);
  if (fixed) {
    const value = Number(fixed[1]);
    const unit = fixed[2];
    if (unit === "d") return value * 86400;
    if (unit === "h") return value * 3600;
    if (unit === "m") return value * 60;
    return value;
  }

  const numberOnly = compact.match(/^(\d+)$/);
  if (numberOnly) return Number(numberOnly[1]) * 60;

  return 0;
}

async function rollTimerFormulaToSeconds(formula) {
  const raw = String(formula ?? "").trim();
  if (!raw) return 0;

  const match = raw.match(/^(.+?)(?:\s*(seconds?|secondes?|secs?|s|minutes?|mins?|m|hours?|heures?|h|days?|jours?|d))?$/i);
  if (!match) return parseSimpleDurationToSeconds(raw);

  const expr = match[1].trim();
  const unit = (match[2] ?? "minutes").toLowerCase();

  let value;
  if (/\dd\d/i.test(expr)) {
    const roll = await new Roll(expr).evaluate();
    value = roll.total;
  } else {
    value = Number(expr);
  }

  if (!Number.isFinite(value) || value <= 0) return parseSimpleDurationToSeconds(raw);

  if (["s", "sec", "secs", "second", "seconds", "seconde", "secondes"].includes(unit)) return Math.floor(value);
  if (["h", "hour", "hours", "heure", "heures"].includes(unit)) return Math.floor(value * 3600);
  if (["d", "day", "days", "jour", "jours"].includes(unit)) return Math.floor(value * 86400);
  return Math.floor(value * 60);
}

function isActive(condition, state) {
  const s = state[condition.id] ?? {};
  if (!s.active) return false;
  if (s.expiresAt && s.expiresAt <= now()) return false;
  return true;
}

async function notifyExpired(condition) {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker(),
    whisper: getActiveGmWhisperIds(),
    content: `
      <div class="mec-chat-alert mec-environment-alert">
        <strong>CONDITION D’ENVIRONNEMENT TERMINÉE</strong><br>
        ${foundry.utils.escapeHTML(condition.name)}
      </div>
    `
  });
}

async function checkExpired() {
  if (!game.user.isGM || !isPrimaryGM()) return;
  if (game.paused) return;

  const defs = getDefinitions();
  const state = getState();
  const expiredDefinitions = [];
  let changed = false;

  for (const def of defs) {
    const s = state[def.id];
    if (!s?.active || !s.expiresAt) continue;
    if (s.expiresAt > now()) continue;
    if (EXPIRING_ENVIRONMENTS.has(def.id)) continue;

    EXPIRING_ENVIRONMENTS.add(def.id);

    state[def.id] = {
      ...s,
      active: false,
      expiresAt: null,
      startedAt: null,
      durationSeconds: 0,
      expiredNotifiedAt: now()
    };

    changed = true;
    expiredDefinitions.push(def);
  }

  if (!changed) return;

  // Sauvegarde d'abord l'état expiré afin que les re-renders ou hooks de setting
  // ne puissent pas redéclencher la même notification.
  await setState(state);

  for (const def of expiredDefinitions) {
    await notifyExpired(def);
    EXPIRING_ENVIRONMENTS.delete(def.id);
  }

  rerender();
  syncEnvironmentVisuals();
}

async function toggle(conditionId) {
  if (!game.user.isGM) return ui.notifications.warn("ENVIRONNEMENT | Réservé au MJ.");

  const defs = getDefinitions();
  const def = defs.find(d => d.id === conditionId);
  if (!def) return ui.notifications.warn("ENVIRONNEMENT | Condition introuvable.");

  const state = getState();
  const current = state[conditionId] ?? {};
  const currentlyActive = isActive(def, state);

  if (currentlyActive) {
    state[conditionId] = {
      ...current,
      active: false,
      expiresAt: null,
      startedAt: null
    };
  } else {
    const durationSeconds = await rollTimerFormulaToSeconds(def.timerFormula);
    state[conditionId] = {
      ...current,
      active: true,
      startedAt: now(),
      expiresAt: durationSeconds > 0 ? now() + durationSeconds : null,
      durationSeconds
    };
  }

  await setState(state);
  rerender();
  syncEnvironmentVisuals();
}

async function activateWithDuration(conditionId, durationSeconds = 0) {
  if (!game.user.isGM) return ui.notifications.warn("ENVIRONNEMENT | Réservé au MJ.");

  const defs = getDefinitions();
  const def = defs.find(d => d.id === conditionId);
  if (!def) return ui.notifications.warn("ENVIRONNEMENT | Condition introuvable.");

  const state = getState();
  const current = state[conditionId] ?? {};
  durationSeconds = Math.max(0, Number(durationSeconds) || 0);

  state[conditionId] = {
    ...current,
    active: true,
    startedAt: now(),
    expiresAt: durationSeconds > 0 ? now() + durationSeconds : null,
    durationSeconds
  };

  await setState(state);
  rerender();
  syncEnvironmentVisuals();
}

async function deactivate(conditionId) {
  if (!game.user.isGM) return ui.notifications.warn("ENVIRONNEMENT | Réservé au MJ.");

  const state = getState();
  const current = state[conditionId] ?? {};
  state[conditionId] = {
    ...current,
    active: false,
    startedAt: null,
    expiresAt: null,
    durationSeconds: 0
  };

  await setState(state);
  rerender();
  syncEnvironmentVisuals();
}

async function openConditionDialog(conditionId) {
  if (!game.user.isGM) return ui.notifications.warn("ENVIRONNEMENT | Réservé au MJ.");

  const defs = getDefinitions();
  const def = defs.find(d => d.id === conditionId);
  if (!def) return ui.notifications.warn("ENVIRONNEMENT | Condition introuvable.");

  const state = getState();
  const s = state[conditionId] ?? {};
  const active = isActive(def, state);
  const remainingSeconds = active && s.expiresAt ? Math.max(0, s.expiresAt - now()) : 0;
  const timerInfo = active
    ? (remainingSeconds ? `Actif — reste ${fmtTime(remainingSeconds)}` : "Actif — sans timer")
    : "Inactif";

  const escapedName = foundry.utils.escapeHTML(def.name ?? "Condition");
  const escapedDescription = foundry.utils.escapeHTML(def.description ?? "").replace(/\n/g, "<br>");
  const escapedFormula = foundry.utils.escapeHTML(def.timerFormula ?? "");

  const content = `
    <div class="mwp-env-dialog">
      <header class="mwp-env-dialog-head">
        <i class="${def.icon ?? "fas fa-circle"}"></i>
        <div>
          <strong>${escapedName}</strong>
          <span>${timerInfo}</span>
        </div>
      </header>

      <section class="mwp-env-dialog-rules">
        <h4>Description / règle</h4>
        <p>${escapedDescription || "Aucune description."}</p>
      </section>

      <section class="mwp-env-dialog-times">
        <h4>Activer avec une durée</h4>
        <div class="mwp-env-time-grid">
          <button type="button" data-env-duration="0">Sans timer</button>
          <button type="button" data-env-duration="15">15 s</button>
          <button type="button" data-env-duration="60">1 min</button>
          <button type="button" data-env-duration="600">10 min</button>
          <button type="button" data-env-duration="3600">1 h</button>
          <button type="button" data-env-duration="86400">24 h</button>
        </div>

        <div class="mwp-env-custom-time">
          <label>Timer personnalisé</label>
          <div>
            <input type="text" name="customFormula" value="${escapedFormula}" placeholder="ex. 1d5 minutes, 2h, 30 seconds">
            <button type="button" data-env-custom-duration>Activer</button>
          </div>
        </div>
      </section>
    </div>
  `;

  const dialog = new Dialog({
    title: `Environnement — ${def.name}`,
    content,
    buttons: {
      deactivate: {
        icon: '<i class="fas fa-ban"></i>',
        label: "Désactiver",
        callback: async () => deactivate(conditionId)
      },
      close: {
        icon: '<i class="fas fa-times"></i>',
        label: "Fermer"
      }
    },
    render: html => {
      const root = html[0] ?? html;

      root.querySelectorAll("[data-env-duration]").forEach(button => {
        button.addEventListener("click", async event => {
          event.preventDefault();
          const seconds = Number(event.currentTarget.dataset.envDuration) || 0;
          await activateWithDuration(conditionId, seconds);
          dialog.close();
        });
      });

      root.querySelector("[data-env-custom-duration]")?.addEventListener("click", async event => {
        event.preventDefault();
        const formula = root.querySelector('[name="customFormula"]')?.value?.trim() ?? "";
        const seconds = await rollTimerFormulaToSeconds(formula);
        if (!seconds) return ui.notifications.warn("ENVIRONNEMENT | Timer personnalisé invalide.");
        await activateWithDuration(conditionId, seconds);
        dialog.close();
      });
    },
    default: "close"
  });

  dialog.render(true);
}


async function getData() {
  const defs = getDefinitions().filter(d => d.visible !== false);
  const state = getState();

  return defs.map(def => {
    const s = state[def.id] ?? {};
    const active = isActive(def, state);
    const remainingSeconds = active && s.expiresAt ? Math.max(0, s.expiresAt - now()) : 0;

    return {
      ...def,
      active,
      hasTimer: active && Boolean(s.expiresAt),
      remainingSeconds,
      remaining: remainingSeconds ? fmtTime(remainingSeconds) : "",
      tooltip: `${def.name} — ${def.description ?? ""}${remainingSeconds ? ` (${fmtTime(remainingSeconds)})` : ""}`
    };
  });
}

async function renderStrip(data) {
  return foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/environment-strip.hbs`, data);
}


function getActiveEnvironmentEntries() {
  const defs = getDefinitions().filter(d => d.visible !== false);
  const state = getState();

  return defs
    .map(def => {
      const s = state[def.id] ?? {};
      const active = isActive(def, state);
      return {
        ...def,
        active,
        startedAt: Number(s.startedAt) || 0,
        expiresAt: s.expiresAt ?? null
      };
    })
    .filter(e => e.active);
}

function ensureVisualRoot() {
  let root = document.getElementById("mwp-environment-visuals");
  if (root) return root;

  root = document.createElement("div");
  root.id = "mwp-environment-visuals";
  root.innerHTML = `
    <video class="mwp-environment-video" muted loop playsinline></video>
    <div class="mwp-environment-announcement"></div>
  `;

  // On l'accroche au body en pointer-events:none. Visuellement c'est un overlay plein écran.
  // Dans Foundry, un vrai rendu "sous tokens et tiles" demanderait une intégration PIXI par scène.
  document.body.appendChild(root);
  return root;
}

function showEnvironmentAnnouncement(text) {
  if (!text) return;

  const root = ensureVisualRoot();
  const node = root.querySelector(".mwp-environment-announcement");
  if (!node) return;

  node.textContent = text;
  node.classList.remove("show");

  // Force reflow for restarting animation.
  void node.offsetWidth;

  node.classList.add("show");
  window.setTimeout(() => node.classList.remove("show"), 3000);
}

function updateEnvironmentVideo(activeEntries) {
  const root = ensureVisualRoot();
  const video = root.querySelector(".mwp-environment-video");
  if (!video) return;

  const selected = activeEntries
    .filter(e => e.videoOverlay)
    .sort((a, b) => b.startedAt - a.startedAt)[0];

  const nextSrc = selected?.videoOverlay ?? "";
  const nextOpacityPercent = Math.max(0, Math.min(100, Number(selected?.videoOpacity ?? 70) || 70));
  const nextOpacity = nextOpacityPercent / 100;

  if (!nextSrc) {
    if (ACTIVE_ENVIRONMENT_VIDEO) {
      video.pause();
      video.removeAttribute("src");
      video.load();
      ACTIVE_ENVIRONMENT_VIDEO = null;
    }
    video.style.removeProperty("--mwp-overlay-opacity");
    root.classList.remove("has-video");
    return;
  }

  root.classList.add("has-video");
  video.style.setProperty("--mwp-overlay-opacity", String(nextOpacity));

  if (ACTIVE_ENVIRONMENT_VIDEO === nextSrc) return;

  ACTIVE_ENVIRONMENT_VIDEO = nextSrc;
  video.src = nextSrc;
  video.muted = true;
  video.loop = true;
  video.playsInline = true;

  const playPromise = video.play();
  if (playPromise?.catch) {
    playPromise.catch(err => console.warn(`${MODULE_ID} | Overlay vidéo environnement impossible à lire`, err));
  }
}

function syncEnvironmentVisuals({ announce = true } = {}) {
  const activeEntries = getActiveEnvironmentEntries();
  updateEnvironmentVideo(activeEntries);

  const signature = activeEntries
    .map(e => e.id)
    .sort()
    .join("|");

  if (LAST_ENVIRONMENT_ACTIVE_SIGNATURE === null) {
    LAST_ENVIRONMENT_ACTIVE_SIGNATURE = signature;
    return;
  }

  if (signature === LAST_ENVIRONMENT_ACTIVE_SIGNATURE) return;

  const oldSet = new Set(LAST_ENVIRONMENT_ACTIVE_SIGNATURE.split("|").filter(Boolean));
  const newSet = new Set(signature.split("|").filter(Boolean));

  const activated = activeEntries.filter(e => !oldSet.has(e.id));
  const deactivatedIds = [...oldSet].filter(id => !newSet.has(id));

  LAST_ENVIRONMENT_ACTIVE_SIGNATURE = signature;

  if (!announce) return;

  if (activated.length) {
    showEnvironmentAnnouncement(`ENVIRONNEMENT : ${activated.map(e => e.name).join(", ")}`);
  } else if (deactivatedIds.length) {
    const defs = getDefinitions();
    const names = deactivatedIds.map(id => defs.find(d => d.id === id)?.name ?? id);
    showEnvironmentAnnouncement(`ENVIRONNEMENT TERMINÉ : ${names.join(", ")}`);
  }
}

function registerHooks() {
  Hooks.once("canvasReady", () => syncEnvironmentVisuals({ announce: false }));
  Hooks.on("canvasReady", () => syncEnvironmentVisuals({ announce: false }));
  Hooks.on("updateWorldTime", () => checkExpired());

  Hooks.on("updateSetting", setting => {
    if (!setting.key?.startsWith(`${MODULE_ID}.environment`)) return;
    rerender();
    syncEnvironmentVisuals();
  });
}


class EnvironmentConfigApp extends foundry.applications.api.HandlebarsApplicationMixin(foundry.applications.api.ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "mwp-environment-config",
    tag: "form",
    classes: ["mwp-environment-config-form"],
    window: {
      title: "Conditions d’environnement",
      resizable: true
    },
    position: {
      width: 680,
      height: "auto"
    },
    form: {
      handler: EnvironmentConfigApp.#onSubmit,
      submitOnChange: false,
      closeOnSubmit: true
    },
    actions: {
      "environment-reset-defaults": EnvironmentConfigApp.#onResetDefaults,
      "environment-add-custom": EnvironmentConfigApp.#onAddCustom
    }
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/templates/environment-config.hbs`,
      root: true
    }
  };

  async _prepareContext(options) {
    return {
      environments: getDefinitions()
    };
  }

  static async #onResetDefaults(event, target) {
    event.preventDefault();
    const ok = await Dialog.confirm({
      title: "Réinitialiser",
      content: "<p>Réinitialiser les conditions d’environnement par défaut ?</p>",
      yes: () => true,
      no: () => false,
      defaultYes: false
    });
    if (!ok) return;

    await setSetting(SETTING_ENVIRONMENTS, foundry.utils.deepClone(DEFAULT_ENVIRONMENTS));
    await setSetting(SETTING_ENVIRONMENT_STATE, {});
    ui.notifications.info("ENVIRONNEMENT | Conditions réinitialisées.");
    rerender();
    this.render();
  }

  static async #onAddCustom(event, target) {
    event.preventDefault();
    const defs = getDefinitions();
    const id = `custom-${foundry.utils.randomID(8)}`;
    defs.push({
      id,
      name: "Nouvel environnement",
      description: "Description à compléter.",
      icon: "fas fa-exclamation-triangle",
      timerFormula: "",
      videoOverlay: "",
      videoOpacity: 70,
      visible: true
    });
    await setSetting(SETTING_ENVIRONMENTS, defs);
    this.render();
    rerender();
  }

  static async #onSubmit(event, form, formData) {
    const expanded = foundry.utils.expandObject(formData.object);
    const raw = expanded.environments ?? {};
    const current = getDefinitions();
    const next = [];

    for (const def of current) {
      const patch = raw[def.id] ?? {};
      next.push({
        id: def.id,
        name: String(patch.name ?? def.name ?? "").trim() || def.name,
        description: String(patch.description ?? def.description ?? "").trim(),
        icon: String(patch.icon ?? def.icon ?? "fas fa-circle").trim() || "fas fa-circle",
        timerFormula: String(patch.timerFormula ?? def.timerFormula ?? "").trim(),
        videoOverlay: String(patch.videoOverlay ?? def.videoOverlay ?? "").trim(),
        videoOpacity: Math.max(0, Math.min(100, Number(patch.videoOpacity ?? def.videoOpacity ?? 70) || 70)),
        visible: Boolean(patch.visible)
      });
    }

    await setSetting(SETTING_ENVIRONMENTS, next);
    ui.notifications.info("ENVIRONNEMENT | Configuration sauvegardée.");
    rerender();
  }
}

export const EnvironmentFeature = {
  id: "environment",
  label: "Environnement",
  registerSettings,
  registerHooks,
  getData,
  renderStrip,
  actions: {
    toggle,
    openConditionDialog,
    activateWithDuration,
    deactivate
  }
};
