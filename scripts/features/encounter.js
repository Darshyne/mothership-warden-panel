import { MODULE_ID } from "../utils/constants.js";
import { getVitalsApp } from "../apps/vital-signs-app.js";

const renderTemplate = foundry.applications.handlebars.renderTemplate;

const ENCOUNTER_SETTING_TABLES = "encounterTables";
const ENCOUNTER_SETTING_SELECTED = "encounterSelectedTable";
const ENCOUNTER_SETTING_GD_ENABLED = "encounterGradientDescentEnabled";
const ENCOUNTER_SETTING_LAST_CHECK = "encounterLastCheckWorldTime";
const ENCOUNTER_SETTING_LAST_RESULT = "encounterLastResult";
const ENCOUNTER_SETTING_DEGRADED_ENABLED = "encounterDegradedReactionEnabled";
const ENCOUNTER_SETTING_DEGRADED_EXPIRES = "encounterDegradedReactionExpires";
const ENCOUNTER_SETTING_FORCED_SECURITY_ENABLED = "encounterForcedSecurityEnabled";
const ENCOUNTER_SETTING_FORCED_SECURITY_EXPIRES = "encounterForcedSecurityExpires";
const ENCOUNTER_SETTING_FORCED_SECURITY_REMAINING = "encounterForcedSecurityRemaining";
const ENCOUNTER_SETTING_CUSTOM_TIMERS = "encounterCustomTimers";

const GD_INTERVAL_SECONDS = 10 * 60;

function now() {
  return Number(game.time.worldTime ?? 0);
}

function isPrimaryGM() {
  return game.user.isGM && game.users.filter(u => u.isGM && u.active).sort((a, b) => a.id.localeCompare(b.id))[0]?.id === game.user.id;
}

function registerSettings() {
  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_TABLES, {
    name: "Rencontres — tables",
    scope: "world",
    config: false,
    type: Array,
    default: []
  });

  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_SELECTED, {
    name: "Rencontres — table sélectionnée",
    scope: "world",
    config: false,
    type: String,
    default: ""
  });

  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_GD_ENABLED, {
    name: "Rencontres — mode Gradient Descent",
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_LAST_CHECK, {
    name: "Rencontres — dernier test",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });

  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_LAST_RESULT, {
    name: "Rencontres — dernier résultat",
    scope: "world",
    config: false,
    type: Object,
    default: {}
  });

  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_DEGRADED_ENABLED, {
    name: "Rencontres — réaction dégradée",
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_DEGRADED_EXPIRES, {
    name: "Rencontres — réaction dégradée expiration",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });

  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_FORCED_SECURITY_ENABLED, {
    name: "Rencontres — androïdes de sécurité forcés",
    scope: "world",
    config: false,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_FORCED_SECURITY_EXPIRES, {
    name: "Rencontres — androïdes de sécurité expiration",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });

  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_FORCED_SECURITY_REMAINING, {
    name: "Rencontres — androïdes de sécurité restants",
    scope: "world",
    config: false,
    type: Number,
    default: 0
  });

  game.settings.register(MODULE_ID, ENCOUNTER_SETTING_CUSTOM_TIMERS, {
    name: "Rencontres — timers personnalisés",
    scope: "world",
    config: false,
    type: Array,
    default: []
  });
}

function getSetting(key, fallback) {
  try {
    return game.settings.get(MODULE_ID, key) ?? fallback;
  } catch (err) {
    console.warn(`${MODULE_ID} | Setting rencontre indisponible`, key, err);
    return fallback;
  }
}

async function setSetting(key, value) {
  await game.settings.set(MODULE_ID, key, value);
}

function getTables() {
  return getSetting(ENCOUNTER_SETTING_TABLES, []);
}

async function setTables(tables) {
  await setSetting(ENCOUNTER_SETTING_TABLES, tables);
}

function getSelectedUuid() {
  return getSetting(ENCOUNTER_SETTING_SELECTED, "");
}

async function setSelectedUuid(uuid) {
  await setSetting(ENCOUNTER_SETTING_SELECTED, uuid || "");
}

function isGradientDescentEnabled() {
  return Boolean(getSetting(ENCOUNTER_SETTING_GD_ENABLED, false));
}

async function setGradientDescentEnabled(enabled) {
  await setSetting(ENCOUNTER_SETTING_GD_ENABLED, Boolean(enabled));
}

function getLastCheck() {
  return Number(getSetting(ENCOUNTER_SETTING_LAST_CHECK, 0)) || 0;
}

async function setLastCheck(value) {
  await setSetting(ENCOUNTER_SETTING_LAST_CHECK, Number(value) || 0);
}

function getLastResult() {
  return getSetting(ENCOUNTER_SETTING_LAST_RESULT, {}) ?? {};
}

async function setLastResult(result) {
  await setSetting(ENCOUNTER_SETTING_LAST_RESULT, result ?? {});
}

function rerender() {
  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

function normalizeTableEntry(table) {
  return {
    uuid: table.uuid,
    name: table.name
  };
}

async function resolveRollTableFromDropData(rawData) {
  let data = rawData;

  if (typeof data === "string") {
    try { data = JSON.parse(data); }
    catch (_) { return null; }
  }

  if (!data) return null;

  if (data.type === "RollTable") {
    let table = null;
    if (data.uuid) table = await fromUuid(data.uuid);
    else if (data.id) table = game.tables.get(data.id);
    else if (data.name) table = game.tables.getName(data.name);
    if (table?.documentName === "RollTable") return [normalizeTableEntry(table)];
  }

  if (data.type === "Folder") {
    let folder = null;
    if (data.uuid) folder = await fromUuid(data.uuid);
    else if (data.id) folder = game.folders.get(data.id);
    else if (data.name) folder = game.folders.getName(data.name);

    if (!folder) return null;

    const tables = [];
    const collect = (f) => {
      const contents = Array.from(f.contents ?? []);
      for (const doc of contents) {
        if (doc.documentName === "RollTable") tables.push(normalizeTableEntry(doc));
      }

      const children = Array.from(f.children ?? []);
      for (const child of children) {
        const childFolder = child.folder ?? child;
        if (childFolder) collect(childFolder);
      }
    };

    collect(folder);
    return tables;
  }

  return null;
}

async function addDropped(rawData) {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");

  const entries = await resolveRollTableFromDropData(rawData);
  if (!entries?.length) return ui.notifications.warn("RENCONTRES | Glissez une table aléatoire ou un dossier contenant des tables.");

  const current = getTables();
  const byUuid = new Map(current.map(t => [t.uuid, t]));

  for (const entry of entries) byUuid.set(entry.uuid, entry);

  const next = Array.from(byUuid.values()).sort((a, b) => a.name.localeCompare(b.name));
  await setTables(next);

  if (!getSelectedUuid() && next.length) await setSelectedUuid(next[0].uuid);

  ui.notifications.info(`RENCONTRES | ${entries.length} table(s) ajoutée(s).`);
  rerender();
}

async function removeTable(uuid) {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");

  const next = getTables().filter(t => t.uuid !== uuid);
  await setTables(next);

  if (getSelectedUuid() === uuid) {
    await setSelectedUuid(next[0]?.uuid ?? "");
  }

  rerender();
}

async function selectTable(uuid) {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");
  await setSelectedUuid(uuid);
  rerender();
}

function isDoubleD100(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return false;

  if (n === 100) return false;
  const padded = String(n).padStart(2, "0");
  return padded.length === 2 && padded[0] === padded[1];
}

function distanceFromD100(value) {
  return Number(value) < 50 ? "proche" : "lointaine";
}

function reactionFromD100(value) {
  const n = Number(value);
  const positive = n % 2 === 0;
  const doubled = isDoubleD100(n);
  const strong = n > 50;

  let reaction;
  if (positive) reaction = doubled ? "amicale" : "positive";
  else reaction = doubled ? "hostile" : "négative";

  const position = strong ? "forte" : "faible";

  return {
    roll: n,
    reaction,
    position,
    positive,
    doubled,
    strong,
    summary: `${reaction}, position ${position}`
  };
}


function reactionScore(reaction) {
  // Higher score = worse for the crew.
  // Negative reactions are worse than positive ones.
  // Extremes make the result more intense.
  // A strong encountered group is generally more dangerous.
  let score = 0;
  if (!reaction.positive) score += 100;
  if (reaction.doubled) score += reaction.positive ? -10 : 25;
  if (reaction.strong) score += 15;
  return score;
}

async function rollReaction({ disadvantage = false } = {}) {
  const first = await rollD100();
  const firstReaction = reactionFromD100(first.total);

  if (!disadvantage) {
    return {
      ...firstReaction,
      disadvantage: false,
      rolls: [first.total],
      kept: first.total
    };
  }

  const second = await rollD100();
  const secondReaction = reactionFromD100(second.total);
  const keptReaction = reactionScore(secondReaction) > reactionScore(firstReaction) ? secondReaction : firstReaction;

  return {
    ...keptReaction,
    disadvantage: true,
    rolls: [first.total, second.total],
    kept: keptReaction.roll
  };
}

function getDegradedExpires() {
  return Number(getSetting(ENCOUNTER_SETTING_DEGRADED_EXPIRES, 0)) || 0;
}

function isDegradedActiveRaw() {
  return Boolean(getSetting(ENCOUNTER_SETTING_DEGRADED_ENABLED, false));
}

function isDegradedActive() {
  return isDegradedActiveRaw() && getDegradedExpires() > now();
}

function getForcedSecurityExpires() {
  return Number(getSetting(ENCOUNTER_SETTING_FORCED_SECURITY_EXPIRES, 0)) || 0;
}

function getForcedSecurityRemaining() {
  return Math.max(0, Number(getSetting(ENCOUNTER_SETTING_FORCED_SECURITY_REMAINING, 0)) || 0);
}

function isForcedSecurityActiveRaw() {
  return Boolean(getSetting(ENCOUNTER_SETTING_FORCED_SECURITY_ENABLED, false));
}

function isForcedSecurityActive() {
  return isForcedSecurityActiveRaw() && getForcedSecurityRemaining() > 0 && getForcedSecurityExpires() > now();
}

async function expireTimedModesIfNeeded() {
  let changed = false;

  if (isDegradedActiveRaw() && getDegradedExpires() <= now()) {
    await setSetting(ENCOUNTER_SETTING_DEGRADED_ENABLED, false);
    await setSetting(ENCOUNTER_SETTING_DEGRADED_EXPIRES, 0);
    changed = true;
  }

  if (isForcedSecurityActiveRaw() && (getForcedSecurityExpires() <= now() || getForcedSecurityRemaining() <= 0)) {
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_ENABLED, false);
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_EXPIRES, 0);
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_REMAINING, 0);
    changed = true;
  }

  if (changed) rerender();
}

function secondsUntilTimestamp(timestamp) {
  const target = Number(timestamp) || 0;
  if (!target) return 0;
  return Math.max(0, target - now());
}

async function toggleDegradedMode() {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");

  if (isDegradedActive()) {
    await setSetting(ENCOUNTER_SETTING_DEGRADED_ENABLED, false);
    await setSetting(ENCOUNTER_SETTING_DEGRADED_EXPIRES, 0);
  } else {
    await setSetting(ENCOUNTER_SETTING_DEGRADED_ENABLED, true);
    await setSetting(ENCOUNTER_SETTING_DEGRADED_EXPIRES, now() + 24 * 60 * 60);
  }

  rerender();
}

async function toggleForcedSecurityMode() {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");

  if (isForcedSecurityActive()) {
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_ENABLED, false);
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_EXPIRES, 0);
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_REMAINING, 0);
  } else {
    const roll = await new Roll("1d5").evaluate();
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_ENABLED, true);
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_EXPIRES, now() + 48 * 60 * 60);
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_REMAINING, roll.total);

    await ChatMessage.create({
      speaker: ChatMessage.getSpeaker(),
      whisper: getActiveGmWhisperIds(),
      content: `
        <div class="mec-chat-alert mec-encounter-alert">
          <strong>RENCONTRES FORCÉES</strong><br>
          Les <strong>${roll.total}</strong> prochaines rencontres sont des <strong>Androïdes de sécurité hostiles</strong>.<br>
          Expiration dans <strong>48 h</strong>.
        </div>
      `
    });
  }

  rerender();
}

async function consumeForcedSecurityEncounter() {
  const remaining = getForcedSecurityRemaining();
  if (!isForcedSecurityActive() || remaining <= 0) return;

  const next = Math.max(0, remaining - 1);
  await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_REMAINING, next);

  if (next <= 0) {
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_ENABLED, false);
    await setSetting(ENCOUNTER_SETTING_FORCED_SECURITY_EXPIRES, 0);
  }
}



async function drawSelectedTable({ displayChat = true } = {}) {
  const uuid = getSelectedUuid();
  if (!uuid) {
    ui.notifications.warn("RENCONTRES | Aucune table sélectionnée.");
    return null;
  }

  const table = await fromUuid(uuid);
  if (!table || table.documentName !== "RollTable") {
    ui.notifications.warn("RENCONTRES | Table sélectionnée introuvable.");
    return null;
  }

  return table.draw({ displayChat });
}

async function rollD100() {
  const roll = await new Roll("1d100").evaluate();
  return roll;
}

async function postGradientMessage({
  checkRoll,
  encounter,
  distance,
  reaction,
  forced = false,
  tableDraw = null,
  forcedSecurity = false,
  forcedSecurityRemainingBefore = 0
}) {
  const tableName = getTables().find(t => t.uuid === getSelectedUuid())?.name ?? "—";
  const resultHtml = renderTableResultsList(tableDraw);

  let encounterDetails = "";

  if (encounter && forcedSecurity) {
    const nextRemaining = Math.max(0, forcedSecurityRemainingBefore - 1);

    encounterDetails = `
      <div class="mec-encounter-gd-summary">
        <div><span>Distance</span><strong>${distance ? String(distance) : "—"}</strong></div>
        <div class="mec-encounter-negative"><span>Disposition</span><strong>Hostile</strong></div>
        <div><span>État</span><strong>Forte</strong><small>Androïdes de sécurité en mode offensif.</small></div>
      </div>

      <div class="mec-encounter-extreme">
        <strong>Rencontre forcée</strong><br>
        <small>Androïdes de sécurité hostiles — restantes : ${nextRemaining}</small>
      </div>
    `;
  } else if (encounter && reaction) {
    const dispositionClass = reaction.positive ? "mec-encounter-positive" : "mec-encounter-negative";
    const dispositionLabel = reaction.positive ? "Positive" : "Négative";
    const distanceLabel = distance ? String(distance) : "—";
    const extremeHtml = reaction.doubled
      ? `<div class="mec-encounter-extreme"><strong>Réaction extrême</strong><br><small>Double sur le jet de réaction : ${reaction.roll}</small></div>`
      : "";

    const disadvantageHtml = reaction.disadvantage
      ? `<div class="mec-encounter-disadvantage"><strong>Réaction en mode dégradé</strong><br><small>Désavantage : ${reaction.rolls.join(" / ")} — gardé : ${reaction.kept}</small></div>`
      : "";

    const stateLabel = reaction.strong ? "Forte" : "Affaiblie";
    const stateDetail = reaction.strong
      ? "well stocked, uninjured, confident, etc."
      : "injured, low on supplies, in need of aid, frightened, etc.";

    encounterDetails = `
      <div class="mec-encounter-gd-summary">
        <div><span>Distance</span><strong>${distanceLabel}</strong></div>
        <div class="${dispositionClass}"><span>Disposition</span><strong>${dispositionLabel}</strong></div>
        <div><span>État</span><strong>${stateLabel}</strong><small>${stateDetail}</small></div>
      </div>
      ${extremeHtml}
      ${disadvantageHtml}

      <hr>
      Table : <strong>${foundry.utils.escapeHTML(tableName)}</strong>
      ${resultHtml ? `<ul>${resultHtml}</ul>` : ""}
    `;
  }

  const content = `
    <div class="mec-chat-alert mec-encounter-alert">
      <strong>${forced ? "RENCONTRE FORCÉE" : "TEST DE RENCONTRE — GRADIENT DESCENT"}</strong><br>
      ${forced ? "" : `Jet de rencontre : <strong>${checkRoll.total}</strong><br>`}
      ${forced ? `<strong>Rencontre déclenchée directement.</strong><br>` : encounter
        ? `<strong>Double : rencontre.</strong><br>`
        : `<strong>Pas de rencontre.</strong><br>`
      }
      ${encounterDetails}
    </div>
  `;

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker(),
    whisper: getActiveGmWhisperIds(),
    content
  });
}

async function runGradientCheck({ manual = false, force = false, resetTimer = true } = {}) {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");

  await expireTimedModesIfNeeded();

  let checkRoll = null;
  let encounter = Boolean(force);
  let distance = force ? "forcée" : null;
  let tableDraw = null;
  let forcedSecurity = false;
  let forcedSecurityRemainingBefore = getForcedSecurityRemaining();

  if (!force) {
    checkRoll = await rollD100();
    encounter = isDoubleD100(checkRoll.total);
    distance = encounter ? distanceFromD100(checkRoll.total) : null;
  } else {
    checkRoll = { total: null };
  }

  let reaction = null;

  if (encounter) {
    forcedSecurity = isForcedSecurityActive();

    if (forcedSecurity) {
      reaction = {
        roll: null,
        reaction: "hostile",
        position: "forte",
        positive: false,
        doubled: false,
        strong: true,
        summary: "hostile, position forte",
        forcedSecurity: true
      };
      await consumeForcedSecurityEncounter();
    } else {
      reaction = await rollReaction({ disadvantage: isDegradedActive() });
      tableDraw = await drawSelectedTable({ displayChat: false });
    }
  }

  await postGradientMessage({
    checkRoll,
    encounter,
    distance,
    reaction,
    forced: force,
    tableDraw,
    forcedSecurity,
    forcedSecurityRemainingBefore
  });

  await setLastResult({
    time: now(),
    mode: "gradient",
    manual,
    force,
    encounter,
    check: checkRoll.total,
    distance,
    reaction,
    forcedSecurity
  });

  if (resetTimer) await resetTimerToNow();

  rerender();
}

async function rollTableOnly(uuid = null) {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");

  let table = null;
  if (uuid) table = await fromUuid(uuid);
  else if (getSelectedUuid()) table = await fromUuid(getSelectedUuid());

  if (!table || table.documentName !== "RollTable") {
    return ui.notifications.warn("RENCONTRES | Table introuvable.");
  }

  const draw = await table.draw({ displayChat: false });
  const resultHtml = renderTableResultsList(draw);

  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker(),
    whisper: getActiveGmWhisperIds(),
    content: `
      <div class="mec-chat-alert mec-encounter-alert">
        <strong>TABLE DE RENCONTRE</strong><br>
        Table : <strong>${foundry.utils.escapeHTML(table.name)}</strong>
        ${resultHtml ? `<ul>${resultHtml}</ul>` : ""}
      </div>
    `
  });
}

async function toggleGradientMode() {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");
  const next = !isGradientDescentEnabled();
  await setGradientDescentEnabled(next);
  if (next && !getLastCheck()) await resetTimerToNow();
  rerender();
}

async function resetTimerToNow() {
  await setLastCheck(now());
  rerender();
}

function secondsUntilNextCheck() {
  const last = getLastCheck();
  if (!last) return 0;
  const elapsed = Math.max(0, now() - last);
  return Math.max(0, GD_INTERVAL_SECONDS - elapsed);
}

function fmtTime(seconds) {
  seconds = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function fmtLongTime(seconds) {
  seconds = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return fmtTime(seconds);
}

function getActiveGmWhisperIds() {
  return game.users.filter(u => u.isGM && u.active).map(u => u.id);
}

function renderTableResultsList(tableDraw) {
  if (!tableDraw?.results?.length) return "";
  return tableDraw.results
    .map(r => `<li>${r.text ?? r.name ?? "Résultat"}</li>`)
    .join("");
}


async function checkTimer() {
  if (!game.user.isGM || !isPrimaryGM()) return;
  await checkCustomTimers();
  await expireTimedModesIfNeeded();
  if (!isGradientDescentEnabled()) return;
  if (game.paused) return;
  if (!getSelectedUuid()) return;

  const last = getLastCheck();
  if (!last) {
    await resetTimerToNow();
    return;
  }

  const elapsed = now() - last;
  if (elapsed < GD_INTERVAL_SECONDS) return;

  await runGradientCheck({ manual: false, force: false, resetTimer: true });
}


function randomId() {
  return foundry.utils.randomID(16);
}

function getCustomTimers() {
  return getSetting(ENCOUNTER_SETTING_CUSTOM_TIMERS, []);
}

async function setCustomTimers(timers) {
  await setSetting(ENCOUNTER_SETTING_CUSTOM_TIMERS, timers);
}

function normalizeCustomTimer(timer) {
  const duration = Math.max(1, Number(timer.durationSeconds) || 60);
  const start = Math.max(0, Number(timer.startWorldTime) || now());
  const end = Math.max(start + 1, Number(timer.endWorldTime) || (start + duration));

  return {
    id: timer.id || randomId(),
    name: String(timer.name || "Timer").trim() || "Timer",
    durationSeconds: duration,
    startWorldTime: start,
    endWorldTime: end,
    expired: Boolean(timer.expired),
    createdAt: Number(timer.createdAt) || Date.now()
  };
}

function formatTimerDuration(seconds) {
  seconds = Math.max(1, Math.floor(Number(seconds) || 60));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  if (days > 0) return `${days}j ${hours}h`;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes > 0) return `${minutes}m ${String(secs).padStart(2, "0")}s`;
  return `${secs}s`;
}

function enrichCustomTimer(timer) {
  const normalized = normalizeCustomTimer(timer);
  const remainingSeconds = Math.max(0, normalized.endWorldTime - now());
  const progress = Math.max(
    0,
    Math.min(100, 100 - Math.round((remainingSeconds / normalized.durationSeconds) * 100))
  );

  return {
    ...normalized,
    remainingSeconds,
    remaining: formatTimerDuration(remainingSeconds),
    duration: formatTimerDuration(normalized.durationSeconds),
    progress,
    isExpired: remainingSeconds <= 0
  };
}

async function notifyCustomTimerExpired(timer) {
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker(),
    whisper: getActiveGmWhisperIds(),
    content: `
      <div class="mec-chat-alert mec-encounter-alert">
        <strong>TIMER TERMINÉ</strong><br>
        <span>${foundry.utils.escapeHTML(timer.name)}</span>
      </div>
    `
  });
}

async function checkCustomTimers() {
  if (!game.user.isGM || !isPrimaryGM()) return;
  if (game.paused) return;

  const timers = getCustomTimers().map(normalizeCustomTimer);
  let changed = false;

  for (const timer of timers) {
    if (!timer.expired && timer.endWorldTime <= now()) {
      timer.expired = true;
      changed = true;
      await notifyCustomTimerExpired(timer);
    }
  }

  if (changed) {
    await setCustomTimers(timers);
    rerender();
  }
}

async function openCustomTimerDialog(timerId = null) {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");

  const timers = getCustomTimers().map(normalizeCustomTimer);
  const existing = timerId ? timers.find(t => t.id === timerId) : null;

  const currentDuration = existing?.durationSeconds ?? 600;
  const currentUnit = currentDuration % 86400 === 0 ? "days"
    : currentDuration % 3600 === 0 ? "hours"
    : currentDuration % 60 === 0 ? "minutes"
    : "seconds";
  const currentValue = currentUnit === "days" ? currentDuration / 86400
    : currentUnit === "hours" ? currentDuration / 3600
    : currentUnit === "minutes" ? currentDuration / 60
    : currentDuration;

  const content = `
    <form class="mec-custom-timer-form">
      <div class="form-group">
        <label>Nom</label>
        <input type="text" name="name" value="${foundry.utils.escapeHTML(existing?.name ?? "Nouveau timer")}" />
      </div>

      <div class="form-group">
        <label>Durée</label>
        <div class="form-fields">
          <input type="number" name="durationValue" min="1" step="1" value="${currentValue}" />
          <select name="durationUnit">
            <option value="seconds" ${currentUnit === "seconds" ? "selected" : ""}>secondes</option>
            <option value="minutes" ${currentUnit === "minutes" ? "selected" : ""}>minutes</option>
            <option value="hours" ${currentUnit === "hours" ? "selected" : ""}>heures</option>
            <option value="days" ${currentUnit === "days" ? "selected" : ""}>jours</option>
          </select>
        </div>
      </div>
    </form>
  `;

  const confirmed = await Dialog.confirm({
    title: existing ? "Éditer le timer" : "Créer un timer",
    content,
    yes: html => {
      const root = html[0] ?? html;
      const name = root.querySelector('[name="name"]')?.value?.trim() || "Timer";
      const durationValue = Math.max(1, Number(root.querySelector('[name="durationValue"]')?.value) || 1);
      const unit = root.querySelector('[name="durationUnit"]')?.value || "minutes";

      const multiplier = unit === "days" ? 86400
        : unit === "hours" ? 3600
        : unit === "minutes" ? 60
        : 1;

      return {
        name,
        durationSeconds: Math.max(1, Math.floor(durationValue * multiplier))
      };
    },
    no: () => null,
    defaultYes: true
  });

  if (!confirmed) return;

  const start = now();
  const updated = {
    id: existing?.id || randomId(),
    name: confirmed.name,
    durationSeconds: confirmed.durationSeconds,
    startWorldTime: start,
    endWorldTime: start + confirmed.durationSeconds,
    expired: false,
    createdAt: existing?.createdAt || Date.now()
  };

  const next = existing
    ? timers.map(t => t.id === existing.id ? updated : t)
    : [...timers, updated];

  await setCustomTimers(next);
  rerender();
}

async function deleteCustomTimer(timerId) {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");

  const timers = getCustomTimers().map(normalizeCustomTimer);
  const timer = timers.find(t => t.id === timerId);
  if (!timer) return;

  const confirmed = await Dialog.confirm({
    title: "Supprimer le timer",
    content: `<p>Supprimer le timer <strong>${foundry.utils.escapeHTML(timer.name)}</strong> ?</p>`,
    yes: () => true,
    no: () => false,
    defaultYes: false
  });

  if (!confirmed) return;

  await setCustomTimers(timers.filter(t => t.id !== timerId));
  rerender();
}

async function restartCustomTimer(timerId) {
  if (!game.user.isGM) return ui.notifications.warn("RENCONTRES | Réservé au MJ.");

  const timers = getCustomTimers().map(normalizeCustomTimer);
  const start = now();

  const next = timers.map(timer => {
    if (timer.id !== timerId) return timer;
    return {
      ...timer,
      startWorldTime: start,
      endWorldTime: start + timer.durationSeconds,
      expired: false
    };
  });

  await setCustomTimers(next);
  rerender();
}

async function getData() {
  const tables = getTables();
  const selectedUuid = getSelectedUuid();
  const selected = tables.find(t => t.uuid === selectedUuid) ?? null;
  const gdEnabled = isGradientDescentEnabled();
  const remaining = secondsUntilNextCheck();
  const lastResult = getLastResult();
  await expireTimedModesIfNeeded();

  const degradedActive = isDegradedActive();
  const degradedRemaining = secondsUntilTimestamp(getDegradedExpires());
  const forcedSecurityActive = isForcedSecurityActive();
  const forcedSecurityRemainingSeconds = secondsUntilTimestamp(getForcedSecurityExpires());
  const forcedSecurityRemainingCount = getForcedSecurityRemaining();

  return {
    tables: tables.map(t => ({
      ...t,
      selected: t.uuid === selectedUuid
    })),
    hasTables: tables.length > 0,
    selected,
    selectedUuid,
    gradient: {
      enabled: gdEnabled,
      remainingSeconds: remaining,
      remaining: fmtTime(remaining),
      interval: "10:00",
      lastResult
    },
    degraded: {
      enabled: degradedActive,
      remainingSeconds: degradedRemaining,
      remaining: fmtLongTime(degradedRemaining)
    },
    forcedSecurity: {
      enabled: forcedSecurityActive,
      remainingCount: forcedSecurityRemainingCount,
      remainingSeconds: forcedSecurityRemainingSeconds,
      remaining: fmtLongTime(forcedSecurityRemainingSeconds)
    },
    customTimers: getCustomTimers().map(enrichCustomTimer).sort((a, b) => a.endWorldTime - b.endWorldTime),
    hasCustomTimers: getCustomTimers().length > 0
  };
}

async function renderPanel(data) {
  return foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/panels/encounter-panel.hbs`, data);
}

function registerHooks() {
  Hooks.on("updateWorldTime", () => checkTimer());

  Hooks.on("updateSetting", setting => {
    if (!setting.key?.startsWith(`${MODULE_ID}.encounter`)) return;
    rerender();
  });
}

export const EncounterFeature = {
  id: "encounter",
  label: "Rencontres",
  registerSettings,
  registerHooks,
  getData,
  renderPanel,
  actions: {
    addDropped,
    removeTable,
    selectTable,
    rollTableOnly,
    toggleGradientMode,
    toggleDegradedMode,
    toggleForcedSecurityMode,
    openCustomTimerDialog,
    deleteCustomTimer,
    restartCustomTimer,
    runGradientCheck,
    resetTimerToNow
  }
};
