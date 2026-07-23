import { getVitalsApp } from "../apps/vital-signs-app.js";

/**
 * MOSH LOOT ROLLER v19 — scripts/loot-roller.js
 * Foundry VTT v13 — Mothership 1e
 *
 * Basé sur v16 (stable) + nouveautés :
 *   - Table événement (dossier "LOOT EVENT"), visible GM uniquement
 *   - Journal de Loot automatique (une page par fouille)
 *   - Liens @UUID cliquables dans chat et journal
 */

const LOOT_MODULE_ID     = "mothership-warden-panel";

const KEY_QUICK_TABLES     = "quickTables";
const KEY_TABLE          = "activeTableName";
const KEY_FORMULA        = "rollFormula";
const KEY_LOCKED         = "lootLocked";
const KEY_EVENT_TABLE    = "activeEventTableName";
const SOCKET             = `module.${LOOT_MODULE_ID}`;
const LOOT_FOLDER        = "LOOT";
const LOOT_EVENT_FOLDER  = "LOOT EVENT";
const LOOT_JOURNAL_NAME  = "Journal de Loot";
const SCAN_SOUND         = "modules/mothership-warden-panel/sounds/scan.mp3";

// ── État global ───────────────────────────────────────────────
let _pendingRequest = null;
let _scanAudio      = null;

// ─────────────────────────────────────────────────────────────
//  Helpers
// ─────────────────────────────────────────────────────────────

const GLITCH_CHARS = "▓░▒█▄▀■□▪▫◆◇●○◉◎⊕⊗⊘⊙⬛⬜";

function cryptName(name) {
  const len = Math.max(8, Math.min(name.length + Math.floor(Math.random() * 4) - 2, 22));
  let out = "";
  for (let i = 0; i < len; i++)
    out += Math.random() < 0.15 ? " " : GLITCH_CHARS[Math.floor(Math.random() * GLITCH_CHARS.length)];
  return out;
}

function getFolderIds(folder) {
  const ids = new Set([folder.id]);
  for (const child of (folder.children ?? [])) {
    const sub = child.folder ?? child;
    if (sub?.id) getFolderIds(sub).forEach(id => ids.add(id));
  }
  return ids;
}

function getLootTables() {
  const folder = game.folders.find(
    f => f.type === "RollTable" && f.name.trim().toUpperCase() === LOOT_FOLDER.toUpperCase()
  );
  if (folder) {
    const ids = getFolderIds(folder);
    return game.tables.contents.filter(t => t.folder && ids.has(t.folder.id));
  }
  return game.tables.contents;
}

function getEventTables() {
  const folder = game.folders.find(
    f => f.type === "RollTable" && f.name.trim().toUpperCase() === LOOT_EVENT_FOLDER.toUpperCase()
  );
  if (!folder) return [];
  const ids = getFolderIds(folder);
  return game.tables.contents.filter(t => t.folder && ids.has(t.folder.id));
}

// Génère un lien cliquable Foundry si UUID disponible
function itemLink(item) {
  if (item.uuid) return `@UUID[${item.uuid}]{${item.name}}`;
  return item.name;
}

function emitToGM(data) {
  game.socket.emit(SOCKET, data);
}

function emitToUser(userId, data) {
  game.socket.emit(SOCKET, { ...data, targetUserId: userId });
}

// ─────────────────────────────────────────────────────────────
//  Journal de Loot + Chat event GM
// ─────────────────────────────────────────────────────────────

async function writeJournalPage(request, items) {
  if (!game.user.isGM) return;
  let journal = game.journal.getName(LOOT_JOURNAL_NAME);
  if (!journal) {
    journal = await JournalEntry.create({
      name: LOOT_JOURNAL_NAME,
      ownership: { default: 0 }
    });
  }
  const now     = new Date();
  const dateStr = now.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const timeStr = now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  const itemRows = items.map(item => `<li>${itemLink(item)}</li>`).join("");
  const evtHtml  = request.eventResult
    ? `<h4>Événement</h4><p>${request.eventResult.text}</p>`
    : "";

  await JournalEntryPage.create({
    name: `Fouille — ${dateStr} ${timeStr} — ${request.userName}`,
    type: "text",
    text: {
      content: `<h3>Fouille — ${dateStr} ${timeStr}</h3>
<p><strong>Joueur :</strong> ${request.userName}</p>
<p><strong>Table :</strong> ${request.tableName}</p>
${evtHtml}
<h4>Objets accordés</h4>
<ul>${itemRows}</ul>`,
      format: 1
    }
  }, { parent: journal });
}

async function sendEventChatGM(request, items) {
  if (!game.user.isGM) return;
  const whisperGM  = ChatMessage.getWhisperRecipients("GM");
  const itemLines  = items.map(item => `<li>${itemLink(item)}</li>`).join("");
  const evtSection = request.eventResult
    ? `<br><strong style="color:#cc3333;">// ÉVÉNEMENT</strong><br>
       <span style="color:#aaa;">${request.eventResult.text}</span>`
    : "";
  await ChatMessage.create({
    content: `<div style="font-family:'Share Tech Mono',monospace;font-size:12px;line-height:1.8;">
<strong style="color:#cc3333;letter-spacing:.1em;">// FOUILLE VALIDÉE</strong><br>
<span style="color:#888;">Joueur :</span> ${request.userName}<br>
<span style="color:#888;">Table :</span> ${request.tableName}<br>
<span style="color:#888;">Objets :</span>
<ul style="margin:4px 0 0 16px;padding:0;">${itemLines}</ul>
${evtSection}
</div>`,
    whisper: whisperGM,
    speaker: { alias: "MOSH LOOT" }
  });
}

// ─────────────────────────────────────────────────────────────
//  MoshLootApp — fenêtre de révélation joueur
// ─────────────────────────────────────────────────────────────

class MoshLootApp extends foundry.applications.api.ApplicationV2 {

  constructor(items, tableName, options = {}) {
    super(options);
    this._lootItems    = items;
    this._tableName    = tableName;
    this._addedUuids   = new Set();
    this._revealInterval = null;
    this._lastPickTime = 0;
    this._cooldown     = 2000;
    this._onCooldown   = false;
  }

  static DEFAULT_OPTIONS = {
    id: "mosh-loot-roller",
    window: { title: "FOUILLE", resizable: false },
    position: { width: 640, height: "auto" },
    classes: ["mosh-loot-roller"]
  };

  async _renderHTML(context, options) {
    const safeTable = this._tableName
      ? `<div class="mosh-loot-tablename">${this._tableName}</div>` : "";
    return `
      <div style="position:relative;">
        <div class="mosh-loot-scanline"></div>
        <div class="mosh-loot-header">
          <div>
            <div class="mosh-loot-title">// INVENTAIRE RÉCUPÉRÉ</div>
            ${safeTable}
          </div>
          <div class="mosh-loot-header-right">
            <div class="mosh-loot-status" id="mosh-status">SCAN EN COURS</div>
          </div>
        </div>
        <div class="mosh-scan-bar"><div class="mosh-scan-progress" id="mosh-progress"></div></div>
        <div class="mosh-cooldown-bar-wrap"><div class="mosh-cooldown-bar" id="mosh-cooldown-bar"></div></div>
        <ul class="mosh-loot-list" id="mosh-list">
          ${this._lootItems.length
            ? this._lootItems.map((item, i) => this._itemHTML(item, i)).join("")
            : `<li class="mosh-loot-empty">— RIEN TROUVÉ —</li>`}
        </ul>
        <div class="mosh-loot-footer">
          <div class="mosh-loot-count"><span id="mosh-count">0</span> / ${this._lootItems.length} OBJETS</div>
          <button class="mosh-btn-close" id="mosh-close">FERMER</button>
        </div>
      </div>`;
  }

  _replaceHTML(result, content, options) {
    content.innerHTML = result;
  }

  _itemHTML(item, i) {
    const index = String(i + 1).padStart(2, "0");
    return `
      <li class="mosh-loot-item crypted"
          data-index="${i}" data-uuid="${item.uuid || ""}"
          data-real-name="${encodeURIComponent(item.name)}"
          data-real-img="${encodeURIComponent(item.img || "icons/svg/mystery-man.svg")}"
          data-real-type="${encodeURIComponent(item.type || "")}">
        <span class="mosh-item-index">${index}</span>
        <img class="mosh-item-icon" src="icons/svg/mystery-man.svg" alt="">
        <span class="mosh-item-name">${cryptName(item.name)}</span>
        <span class="mosh-item-type">███</span>
        <span class="mosh-item-add">[ + ]</span>
        <span class="mosh-item-check">✓ AJOUTÉ</span>
      </li>`;
  }

  _startSound() {
    try {
      _scanAudio = new Audio(SCAN_SOUND);
      _scanAudio.loop   = true;
      _scanAudio.volume = 0.45;
      _scanAudio.play().catch(e => console.warn("MOSH LOOT | Son indisponible :", e));
    } catch(e) { console.warn("MOSH LOOT | Erreur audio :", e); }
  }

  _stopSound() {
    if (_scanAudio) {
      _scanAudio.pause();
      _scanAudio.currentTime = 0;
      _scanAudio = null;
    }
  }

  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.querySelector(".mosh-loot-list")?.addEventListener("click", async (ev) => {
      if (this._onCooldown) return;
      const li = ev.target.closest(".mosh-loot-item.revealed:not(.added):not(.cooldown)");
      if (!li) return;
      await this._addItemToActor(this._lootItems[parseInt(li.dataset.index)], li);
    });
    this.element.querySelector("#mosh-close")?.addEventListener("click", () => this.close());
    setTimeout(() => { this._startSound(); this._startReveal(); }, 400);
  }

  _startReveal() {
    const list     = this.element.querySelector(".mosh-loot-list");
    const progress = this.element.querySelector("#mosh-progress");
    const status   = this.element.querySelector("#mosh-status");
    const counter  = this.element.querySelector("#mosh-count");
    if (!list) return;
    const items = Array.from(list.querySelectorAll(".mosh-loot-item.crypted"));
    const total = this._lootItems.length;
    let idx = 0;
    const delay = Math.round(Math.max(900, Math.min(2200, 10000 / (total || 1))));
    this._revealInterval = setInterval(() => {
      if (idx >= items.length) {
        clearInterval(this._revealInterval);
        this._stopSound();
        if (status) { status.textContent = "SCAN TERMINÉ"; status.classList.add("done"); }
        return;
      }
      this._revealItem(items[idx++]);
      const n = list.querySelectorAll(".mosh-loot-item.revealed").length;
      if (counter) counter.textContent = n;
      if (progress) progress.style.width = `${(n / total) * 100}%`;
    }, delay);
  }

  _revealItem(li) {
    li.querySelector(".mosh-item-name").textContent = decodeURIComponent(li.dataset.realName || "");
    li.querySelector(".mosh-item-icon").src         = decodeURIComponent(li.dataset.realImg  || "icons/svg/mystery-man.svg");
    li.querySelector(".mosh-item-type").textContent = decodeURIComponent(li.dataset.realType || "");
    li.classList.remove("crypted");
    li.classList.add("revealed", "just-revealed");
    setTimeout(() => li.classList.remove("just-revealed"), 600);
  }

  _startCooldown() {
    this._onCooldown = true;
    const list = this.element?.querySelector(".mosh-loot-list");
    if (list) list.classList.add("mosh-cooldown-active");
    this._animateCooldown(this._cooldown);
    setTimeout(() => {
      this._onCooldown = false;
      if (list) list.classList.remove("mosh-cooldown-active");
    }, this._cooldown);
  }

  _animateCooldown(duration) {
    const bar = this.element?.querySelector("#mosh-cooldown-bar");
    if (!bar) return;
    bar.style.transition = "none";
    bar.style.width = "100%";
    bar.offsetWidth; // force reflow
    bar.style.transition = `width ${duration}ms linear`;
    bar.style.width = "0%";
  }

  markItemTaken(index) {
    if (!this.element) return;
    const li = this.element.querySelector(`.mosh-loot-item[data-index="${index}"]`);
    if (li && !li.classList.contains("added")) {
      li.classList.add("added", "taken-by-other");
      setTimeout(() => li.classList.remove("taken-by-other"), 800);
    }
  }

  async _addItemToActor(item, liEl) {
    const actor = (() => {
      const c = canvas?.tokens?.controlled ?? [];
      return c.length === 1 ? c[0].actor : (game.user.character ?? null);
    })();
    if (!actor) { ui.notifications.warn("MOSH LOOT | Aucun personnage sélectionné."); return; }
    try {
      let data;
      if (item.uuid) { const src = await fromUuid(item.uuid); if (src) data = src.toObject(); }
      if (!data) data = { name: item.name, type: "item", img: item.img || "icons/svg/mystery-man.svg", system: {} };
      await actor.createEmbeddedDocuments("Item", [data]);
      liEl.classList.add("added");
      game.socket.emit(SOCKET, { action: "lootTaken", itemIndex: parseInt(liEl.dataset.index) });
      this._startCooldown();
      ui.notifications.info(`${item.name} → ${actor.name}`);
      // Whisper GM
      const whisperGM = ChatMessage.getWhisperRecipients("GM");
      await ChatMessage.create({
        content: `<div style="font-family:'Share Tech Mono',monospace;font-size:12px;line-height:1.6;">
<strong style="color:#cc3333;letter-spacing:.1em;">// LOOT RAMASSÉ</strong><br>
<span style="color:#888;">Joueur :</span> ${game.user.name}<br>
<span style="color:#888;">Personnage :</span> ${actor.name}<br>
<span style="color:#888;">Objet :</span> ${itemLink(item)}
</div>`,
        whisper: whisperGM,
        speaker: { alias: "MOSH LOOT" }
      });
    } catch(e) { ui.notifications.error(`Impossible d'ajouter : ${item.name}`); }
  }

  async close(options = {}) {
    if (this._revealInterval) clearInterval(this._revealInterval);
    this._stopSound();
    return super.close(options);
  }
}

// ─────────────────────────────────────────────────────────────
//  MoshWaitApp — fenêtre d'attente joueur
// ─────────────────────────────────────────────────────────────

class MoshWaitApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "mosh-loot-wait",
    window: { title: "FOUILLE EN COURS", resizable: false },
    position: { width: 380, height: "auto" },
    classes: ["mosh-loot-roller"]
  };

  async _renderHTML(context, options) {
    return `
      <div style="position:relative;padding:32px 24px;text-align:center;">
        <div class="mosh-loot-scanline"></div>
        <div class="mosh-wait-icon">◉</div>
        <div class="mosh-wait-text">FOUILLE EN COURS</div>
        <div class="mosh-wait-sub">En attente de validation...</div>
      </div>`;
  }

  _replaceHTML(result, content, options) {
    content.innerHTML = result;
  }
}

// ─────────────────────────────────────────────────────────────
//  MoshGMValidateApp — fenêtre GM : valider / refuser
// ─────────────────────────────────────────────────────────────

class MoshGMValidateApp extends foundry.applications.api.ApplicationV2 {

  constructor(request, options = {}) {
    super(options);
    this._request  = request;
    this._resolved = false;
  }

  static DEFAULT_OPTIONS = {
    id: "mosh-gm-validate",
    window: { title: "⬡ DEMANDE DE FOUILLE", resizable: false },
    position: { width: 520, height: "auto" },
    classes: ["mosh-loot-roller"]
  };

  async _renderHTML(context, options) {
    const { userName, tableName, items, eventResult } = this._request;
    const isGMSolo = !this._request.userId;

    const rows = items.map((item, i) => `
      <li class="mosh-gm-item-row" data-index="${i}">
        <label class="mosh-gm-item-label">
          <input type="checkbox" class="mosh-gm-item-check" data-index="${i}" checked>
          <img src="${item.img || "icons/svg/mystery-man.svg"}" class="mosh-gm-item-icon" alt="">
          <span class="mosh-gm-item-name">${item.name}</span>
        </label>
      </li>`).join("");

    const evtHtml = eventResult
      ? `<div class="mosh-gm-event-box">
           <div class="mosh-gm-event-label">// ÉVÉNEMENT</div>
           <div class="mosh-gm-event-text">${eventResult.text}</div>
         </div>`
      : "";

    return `
      <div class="mosh-gm-dialog" style="padding:16px 0 4px;" data-gm-solo="${isGMSolo}">
        <div class="mosh-gm-validate-header">
          <div class="mosh-gm-validate-who">
            <span class="mosh-gm-validate-label">JOUEUR</span>
            <span class="mosh-gm-validate-name">${userName}</span>
          </div>
          <div class="mosh-gm-validate-who">
            <span class="mosh-gm-validate-label">TABLE</span>
            <span class="mosh-gm-validate-name">${tableName}</span>
          </div>
        </div>
        ${evtHtml}
        <hr class="mosh-gm-separator">
        <div class="mosh-gm-hint" style="margin-bottom:8px;">
          Cochez les objets à accorder. Décochez pour les supprimer.
        </div>
        <ul class="mosh-gm-item-list" id="mosh-gm-items">${rows}</ul>
        <hr class="mosh-gm-separator">
        <div class="mosh-gm-broadcast-row">
          <label class="mosh-gm-radio-label">
            <input type="radio" name="loot-mode" value="solo" checked>
            <span>Solo — joueur ciblé uniquement</span>
          </label>
          <label class="mosh-gm-radio-label">
            <input type="radio" name="loot-mode" value="group">
            <span>Groupe — tous les joueurs connectés</span>
          </label>
        </div>
        <div style="display:flex;gap:10px;justify-content:flex-end;padding:0 4px 4px;">
          <button class="mosh-btn-deny"  id="mosh-deny">✕ REFUSER</button>
          <button class="mosh-btn-grant" id="mosh-grant">✓ ACCORDER</button>
        </div>
      </div>`;
  }

  _replaceHTML(result, content, options) {
    content.innerHTML = result;
  }

  async _onRender(context, options) {
    await super._onRender(context, options);

    this.element.querySelector("#mosh-deny")?.addEventListener("click", () => {
      if (this._request.userId !== null) {
        emitToUser(this._request.userId, { action: "lootDeny" });
      }
      this._resolved = true;
      _pendingRequest = null;
      this.close();
    });

    this.element.querySelector("#mosh-grant")?.addEventListener("click", async () => {
      const checked = Array.from(this.element.querySelectorAll(".mosh-gm-item-check:checked"))
        .map(el => parseInt(el.dataset.index));
      const granted = this._request.items.filter((_, i) => checked.includes(i));
      const mode    = this.element.querySelector("[name=loot-mode]:checked")?.value || "solo";
      const req     = this._request;

      this._resolved = true;
      _pendingRequest = null;
      this.close();

      // Journal + chat event (GM uniquement)
      await writeJournalPage(req, granted);
      await sendEventChatGM(req, granted);

      if (mode === "group") {
        game.socket.emit(SOCKET, { action: "lootBroadcast", items: granted, tableName: req.tableName });
        const ex = foundry.applications.instances.get("mosh-loot-roller");
        if (ex) ex.close();
        new MoshLootApp(granted, req.tableName).render(true);
      } else if (req.userId === null) {
        const ex = foundry.applications.instances.get("mosh-loot-roller");
        if (ex) ex.close();
        new MoshLootApp(granted, req.tableName).render(true);
      } else {
        emitToUser(req.userId, { action: "lootGrant", items: granted, tableName: req.tableName });
      }
    });
  }

  // Fermeture via croix = refus implicite
  async close(options = {}) {
    if (!this._resolved) {
      if (this._request?.userId !== null) {
        emitToUser(this._request.userId, { action: "lootDeny", reason: "Le GM a fermé la fenêtre." });
      }
      _pendingRequest = null;
    }
    return super.close(options);
  }
}

// ─────────────────────────────────────────────────────────────
//  API publique
// ─────────────────────────────────────────────────────────────

class MoshLootRoller {

  static registerSettings() {
    game.settings.register(LOOT_MODULE_ID, KEY_TABLE,       { scope: "world", config: false, type: String,  default: "" });
    game.settings.register(LOOT_MODULE_ID, KEY_FORMULA,     { scope: "world", config: false, type: String,  default: "1d6" });
    game.settings.register(LOOT_MODULE_ID, KEY_LOCKED,      { scope: "world", config: false, type: Boolean, default: true });
    game.settings.register(LOOT_MODULE_ID, KEY_EVENT_TABLE, { scope: "world", config: false, type: String,  default: "" });
  

    game.settings.register(LOOT_MODULE_ID, KEY_QUICK_TABLES, {
      name: "Tables rapides de loot",
      scope: "world",
      config: false,
      type: Array,
      default: []
    });
}

  static getConfig() {
    return {
      tableName:      game.settings.get(LOOT_MODULE_ID, KEY_TABLE)       || "",
      formula:        game.settings.get(LOOT_MODULE_ID, KEY_FORMULA)     || "1d6",
      locked:         game.settings.get(LOOT_MODULE_ID, KEY_LOCKED)      ?? true,
      eventTableName: game.settings.get(LOOT_MODULE_ID, KEY_EVENT_TABLE) || ""
    };
  }

  static async setConfig(tableName, formula, eventTableName) {
    await game.settings.set(LOOT_MODULE_ID, KEY_TABLE,       tableName);
    await game.settings.set(LOOT_MODULE_ID, KEY_FORMULA,     formula);
    await game.settings.set(LOOT_MODULE_ID, KEY_EVENT_TABLE, eventTableName || "");
  }

  static isLocked() {
    return game.settings.get(LOOT_MODULE_ID, KEY_LOCKED) ?? true;
  }

  static async toggleLock() {
    if (!game.user.isGM) { ui.notifications.warn("MOSH LOOT | Réservé au GM."); return; }
    const next = !MoshLootRoller.isLocked();
    await game.settings.set(LOOT_MODULE_ID, KEY_LOCKED, next);
    if (next) {
      ui.notifications.warn("MOSH LOOT | 🔒 Fouille VERROUILLÉE.");
    } else {
      ui.notifications.info("MOSH LOOT | 🔓 Fouille DÉVERROUILLÉE.");
    }
    return next;
  }

  // ── Dialog GM config ─────────────────────────────────────

  static async openGMConfig() {
    if (!game.user.isGM) { ui.notifications.warn("MOSH LOOT | Réservé au GM."); return; }
    const tables = getLootTables();
    if (!tables.length) { ui.notifications.warn("MOSH LOOT | Aucune table trouvée."); return; }

    const cfg          = MoshLootRoller.getConfig();
    const eventTables  = getEventTables();
    const folderExists = game.folders.find(
      f => f.type === "RollTable" && f.name.trim().toUpperCase() === LOOT_FOLDER.toUpperCase()
    );

    const folderInfo = folderExists
      ? `<div class="mosh-gm-hint" style="margin-bottom:10px;">📁 Dossier <strong style="color:#888;">${folderExists.name}</strong> (${tables.length} tables)</div>`
      : `<div class="mosh-gm-hint" style="margin-bottom:10px;">⚠ Dossier "${LOOT_FOLDER}" introuvable — toutes les tables affichées</div>`;

    const tableOptions = tables.map(t =>
      `<option value="${t.name}" ${t.name === cfg.tableName ? "selected" : ""}>${t.name}</option>`
    ).join("");

    const eventOptions = [
      `<option value="">— Aucune —</option>`,
      ...eventTables.map(t =>
        `<option value="${t.name}" ${t.name === cfg.eventTableName ? "selected" : ""}>${t.name}</option>`
      )
    ].join("");

    const lockColor = cfg.locked ? "#cc3333" : "#447744";
    const lockLabel = cfg.locked ? "🔒 VERROUILLÉ" : "🔓 DÉVERROUILLÉ";
    const activeInfo = cfg.tableName
      ? `<div class="mosh-gm-active">
           CONFIG ACTIVE — <strong>${cfg.tableName}</strong>
           &nbsp;·&nbsp; <strong>${cfg.formula}</strong> jet(s)
           &nbsp;·&nbsp; <strong style="color:${lockColor};">${lockLabel}</strong>
         </div>`
      : `<div class="mosh-gm-active" style="color:#555;">Aucune config active</div>`;

    new Dialog({
      title: "⬡ LOOT CONFIG — GM",
      content: `<div class="mosh-gm-dialog">
        ${activeInfo}
        <hr class="mosh-gm-separator">
        ${folderInfo}
        <div class="mosh-gm-row">
          <label>Table de loot</label>
          <select name="table">${tableOptions}</select>
        </div>
        <div class="mosh-gm-row">
          <label>Nombre de jets</label>
          <input type="text" name="formula" value="${cfg.formula}" placeholder="1d6">
          <div class="mosh-gm-hint">Formule de dés (ex: 1d6, 2d4, 3, 1d4+1)</div>
        </div>
        <hr class="mosh-gm-separator">
        <div class="mosh-gm-row">
          <label>Table d'événement (optionnel)</label>
          <select name="event-table">${eventOptions}</select>
          <div class="mosh-gm-hint">📁 Dossier "${LOOT_EVENT_FOLDER}" · Résultat visible GM uniquement</div>
        </div>
      </div>`,
      buttons: {
        save: {
          label: "ENREGISTRER",
          callback: async (html) => {
            await MoshLootRoller.setConfig(
              html.find("[name=table]").val(),
              html.find("[name=formula]").val().trim() || "1d6",
              html.find("[name=event-table]").val() || ""
            );
            ui.notifications.info("MOSH LOOT | Config sauvegardée.");
          }
        },
        cancel: { label: "Annuler" }
      },
      default: "save"
    }, { id: "mosh-loot-gm-config", width: 460 }).render(true);
  }

  // ── Tirage event ─────────────────────────────────────────

  static async drawEventResult() {
    const { eventTableName } = MoshLootRoller.getConfig();
    if (!eventTableName) return null;
    const table = game.tables.getName(eventTableName);
    if (!table) return null;
    try {
      const draw = await table.draw({ displayChat: false });
      const r = draw.results[0];
      if (!r) return null;
      return { text: r.text || r.name || "" };
    } catch(e) { return null; }
  }

  // ── Fouille joueur ────────────────────────────────────────

  static async rollFromConfig() {
    if (MoshLootRoller.isLocked()) {
      ui.notifications.warn("MOSH LOOT | La fouille n'est pas disponible pour le moment.");
      return;
    }
    const { tableName, formula } = MoshLootRoller.getConfig();
    if (!tableName) { ui.notifications.warn("MOSH LOOT | Aucune table configurée. Demandez au GM."); return; }
    const table = game.tables.getName(tableName);
    if (!table) { ui.notifications.error(`MOSH LOOT | Table introuvable : "${tableName}"`); return; }
    if (_pendingRequest) { ui.notifications.warn("MOSH LOOT | Une fouille est déjà en cours, patientez."); return; }

    let rolls = 1;
    try { const r = new Roll(formula); await r.evaluate(); rolls = Math.max(1, Math.floor(r.total)); }
    catch(e) { const n = parseInt(formula); rolls = isNaN(n) ? 1 : Math.max(1, n); }

    const items = await MoshLootRoller._drawFromTable(table, rolls);
    if (!items.length) { ui.notifications.warn("MOSH LOOT | Aucun résultat obtenu."); return; }

    const existing = foundry.applications.instances.get("mosh-loot-wait");
    if (existing) existing.close();
    new MoshWaitApp().render(true);

    emitToGM({
      action: "lootRequest", userId: game.user.id,
      userName: game.user.name, tableName, items
    });
  }

  // ── Fouille GM ────────────────────────────────────────────

  static async rollGM() {
    if (!game.user.isGM) { ui.notifications.warn("MOSH LOOT | Réservé au GM."); return; }
    const { tableName, formula } = MoshLootRoller.getConfig();
    if (!tableName) { ui.notifications.warn("MOSH LOOT | Aucune table configurée."); return; }
    const table = game.tables.getName(tableName);
    if (!table) { ui.notifications.error(`MOSH LOOT | Table introuvable : "${tableName}"`); return; }
    if (_pendingRequest) { ui.notifications.warn("MOSH LOOT | Une fouille est déjà en cours."); return; }

    let rolls = 1;
    try { const r = new Roll(formula); await r.evaluate(); rolls = Math.max(1, Math.floor(r.total)); }
    catch(e) { const n = parseInt(formula); rolls = isNaN(n) ? 1 : Math.max(1, n); }

    const items = await MoshLootRoller._drawFromTable(table, rolls);
    if (!items.length) { ui.notifications.warn("MOSH LOOT | Aucun résultat obtenu."); return; }

    const eventResult = await MoshLootRoller.drawEventResult();
    _pendingRequest = { userId: null, userName: "GM", items, tableName, eventResult };

    const ex = foundry.applications.instances.get("mosh-gm-validate");
    if (ex) ex.close();
    new MoshGMValidateApp(_pendingRequest).render(true);
  }

  // ── Tirage table ──────────────────────────────────────────

  static async _drawFromTable(table, rolls) {
    const results = [];
    for (let i = 0; i < rolls; i++) {
      const draw = await table.draw({ displayChat: false });
      for (const r of draw.results) results.push(await MoshLootRoller._parseResult(r));
    }
    return results;
  }

  static async _parseResult(result) {
    const base = {
      name: result.text || result.name || "Objet inconnu",
      img:  result.img  || "icons/svg/mystery-man.svg",
      type: "", uuid: null
    };
    if (result.documentUuid) {
      try {
        const doc = await fromUuid(result.documentUuid);
        if (doc) { base.name = doc.name; base.img = doc.img; base.type = doc.type || ""; base.uuid = result.documentUuid; }
      } catch(e) {}
    }
    return base;
  }
}

// ─────────────────────────────────────────────────────────────
//  Gestion des messages socket
// ─────────────────────────────────────────────────────────────

async function handleSocket(data) {

  // CÔTÉ GM : reçoit une demande joueur
  if (data.action === "lootRequest" && game.user.isGM) {
    if (_pendingRequest) {
      emitToUser(data.userId, { action: "lootDeny", reason: "Une fouille est déjà en cours." });
      return;
    }
    const eventResult = await MoshLootRoller.drawEventResult();
    _pendingRequest = {
      userId: data.userId, userName: data.userName,
      items: data.items, tableName: data.tableName, eventResult
    };
    const existing = foundry.applications.instances.get("mosh-gm-validate");
    if (existing) existing.close();
    new MoshGMValidateApp(_pendingRequest).render(true);
    return;
  }

  // Synchronisation : item ramassé par un autre joueur
  if (data.action === "lootTaken") {
    const app = foundry.applications.instances.get("mosh-loot-roller");
    if (app) app.markItemTaken(data.itemIndex);
    return;
  }

  // Broadcast groupe (tous les clients, y compris GM — mais GM s'affiche en local)
  if (data.action === "lootBroadcast" && !game.user.isGM) {
    const wait = foundry.applications.instances.get("mosh-loot-wait");
    if (wait) wait.close();
    if (!data.items?.length) return;
    const ex = foundry.applications.instances.get("mosh-loot-roller");
    if (ex) ex.close();
    new MoshLootApp(data.items, data.tableName).render(true);
    return;
  }

  // CÔTÉ JOUEUR : réponses ciblées du GM
  if (data.targetUserId && data.targetUserId !== game.user.id) return;

  const wait = foundry.applications.instances.get("mosh-loot-wait");
  if (wait) wait.close();

  if (data.action === "lootDeny") {
    new Dialog({
      title: "FOUILLE",
      content: `<div class="mosh-gm-dialog" style="padding:20px 0 8px;text-align:center;">
        <div style="font-size:28px;color:#333;margin-bottom:10px;">✕</div>
        <div style="font-size:13px;letter-spacing:.15em;color:#888;">${data.reason || "Il n'y a rien ici."}</div>
      </div>`,
      buttons: { ok: { label: "FERMER" } },
      default: "ok"
    }, { id: "mosh-loot-denied", width: 320 }).render(true);
    return;
  }

  if (data.action === "lootGrant") {
    if (!data.items?.length) return;
    const ex = foundry.applications.instances.get("mosh-loot-roller");
    if (ex) ex.close();
    new MoshLootApp(data.items, data.tableName).render(true);
  }
}

function buildTableChoices(tables, selectedName) {
  return tables.map(t => ({
    name: t.name,
    selected: t.name === selectedName
  }));
}


function getQuickTables() {
  try {
    return game.settings.get(LOOT_MODULE_ID, KEY_QUICK_TABLES) ?? [];
  } catch (err) {
    console.warn("MOSH LOOT | Tables rapides non initialisées, retour liste vide.", err);
    return [];
  }
}

async function setQuickTables(tables) {
  try {
    await game.settings.set(LOOT_MODULE_ID, KEY_QUICK_TABLES, tables);
  } catch (err) {
    console.error("MOSH LOOT | Impossible de sauvegarder les tables rapides.", err);
    ui.notifications.error("MOSH LOOT | Impossible de sauvegarder les tables rapides. Rechargez le monde après installation du module.");
  }
}

async function resolveDroppedRollTable(rawData) {
  let data = rawData;

  if (typeof data === "string") {
    try { data = JSON.parse(data); }
    catch (_) { return null; }
  }

  if (!data || data.type !== "RollTable") return null;

  let table = null;
  if (data.uuid) table = await fromUuid(data.uuid);
  else if (data.id) table = game.tables.get(data.id);
  else if (data.name) table = game.tables.getName(data.name);

  if (!table || table.documentName !== "RollTable") return null;

  return {
    uuid: table.uuid,
    name: table.name
  };
}

async function addQuickTable(rawData) {
  if (!game.user.isGM) return ui.notifications.warn("MOSH LOOT | Réservé au GM.");

  const tableData = await resolveDroppedRollTable(rawData);
  if (!tableData) {
    return ui.notifications.warn("MOSH LOOT | Déposez une table aléatoire Foundry.");
  }

  const current = getQuickTables();
  if (current.some(t => t.uuid === tableData.uuid)) {
    ui.notifications.info(`MOSH LOOT | ${tableData.name} est déjà dans les tables rapides.`);
    return;
  }

  await setQuickTables([...current, tableData]);
  ui.notifications.info(`MOSH LOOT | Table rapide ajoutée : ${tableData.name}`);

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

async function removeQuickTable(uuid) {
  if (!game.user.isGM) return ui.notifications.warn("MOSH LOOT | Réservé au GM.");

  const current = getQuickTables();
  await setQuickTables(current.filter(t => t.uuid !== uuid));

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

async function rollQuickTable(uuid) {
  const table = await fromUuid(uuid);
  if (!table || table.documentName !== "RollTable") {
    return ui.notifications.warn("MOSH LOOT | Table introuvable.");
  }

  await table.draw({ displayChat: true });
}

async function getData() {
  const cfg = MoshLootRoller.getConfig();
  const tables = getLootTables();
  const eventTables = getEventTables();

  const formulaPresets = ["1", "1d4", "1d6", "2d4"].map(formula => ({
    formula,
    selected: formula === cfg.formula
  }));

  return {
    tableName: cfg.tableName,
    formula: cfg.formula,
    locked: cfg.locked,
    eventTableName: cfg.eventTableName,
    tables: buildTableChoices(tables, cfg.tableName),
    eventTables: buildTableChoices(eventTables, cfg.eventTableName),
    formulaPresets,
    quickTables: getQuickTables(),
    hasQuickTables: getQuickTables().length > 0,
    tableCount: tables.length,
    eventTableCount: eventTables.length
  };
}

async function saveFromForm(container) {
  if (!game.user.isGM) return ui.notifications.warn("MOSH LOOT | Réservé au GM.");
  if (!container) return ui.notifications.warn("MOSH LOOT | Formulaire introuvable.");

  const getField = (name) => {
    const field = container.querySelector(`[name="${name}"]`);
    return field?.value ?? "";
  };

  const tableName = getField("tableName");
  const formula = String(getField("formula") || "1d6").trim() || "1d6";
  const eventTableName = getField("eventTableName");

  await MoshLootRoller.setConfig(tableName, formula, eventTableName);

  ui.notifications.info("MOSH LOOT | Config sauvegardée.");

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}

async function updateConfigPatch(patch = {}) {
  if (!game.user.isGM) return ui.notifications.warn("MOSH LOOT | Réservé au GM.");

  const cfg = MoshLootRoller.getConfig();

  const tableName = patch.tableName !== undefined ? patch.tableName : cfg.tableName;
  const formula = patch.formula !== undefined ? patch.formula : cfg.formula;
  const eventTableName = patch.eventTableName !== undefined ? patch.eventTableName : cfg.eventTableName;

  await MoshLootRoller.setConfig(tableName || "", String(formula || "1d6").trim() || "1d6", eventTableName || "");

  const app = getVitalsApp();
  if (app?.rendered) app.render(false);
}


function registerSettings() {
  MoshLootRoller.registerSettings();
}

function registerHooks() {
  game.socket.on(SOCKET, handleSocket);

  Hooks.on("updateSetting", (setting) => {
    if (setting.key !== `${LOOT_MODULE_ID}.${KEY_LOCKED}`) return;
    const app = getVitalsApp();
    if (app?.rendered) app.render(false);

    if (!game.user.isGM) {
      if (setting.value) ui.notifications.warn("MOSH LOOT | 🔒 Fouille verrouillée par le GM.");
      else ui.notifications.info("MOSH LOOT | 🔓 Fouille disponible.");
    }
  });
}

export const LootFeature = {
  id: "loot",
  label: "Loot",
  getData,
  registerSettings,
  registerHooks,
  actions: {
    saveFromForm,
    updateConfigPatch,
    addQuickTable,
    removeQuickTable,
    rollQuickTable,
    toggleLock: MoshLootRoller.toggleLock,
    rollGM: MoshLootRoller.rollGM,
    rollFromConfig: MoshLootRoller.rollFromConfig,
    openGMConfig: MoshLootRoller.openGMConfig,
    getConfig: MoshLootRoller.getConfig,
    setConfig: MoshLootRoller.setConfig
  },
  api: MoshLootRoller
};
