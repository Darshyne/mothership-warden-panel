import { MODULE_ID } from "../utils/constants.js";
import { getPlayerActor, getTrackedActors } from "../utils/actors.js";
import { getEnabledFeatures } from "../features/index.js";
import { setting } from "../settings.js";
import { OxygenFeature } from "../features/oxygen.js";
import { CourbureFeature } from "../features/courbure.js";
import { CustomConditionsFeature } from "../features/custom-conditions.js";
import { SurvivalFeature } from "../features/survival.js";
import { StimpackOverdoseFeature } from "../features/stimpack-overdose.js";
import { VitalsFeature } from "../features/vitals.js";
import { LootFeature } from "../features/loot.js";
import { EncounterFeature } from "../features/encounter.js";
import { EnvironmentFeature } from "../features/environment.js";

const renderTemplate = foundry.applications.handlebars.renderTemplate;

let vitalsApp = null;

export function getVitalsApp() {
  return vitalsApp;
}

export function openVitalSigns() {
  if (game.user.isGM) {
    if (vitalsApp?.rendered && vitalsApp instanceof GmVitalsTray) {
      vitalsApp.expand();
      return vitalsApp;
    }

    vitalsApp = new GmVitalsTray();
    vitalsApp.render(true);
    return vitalsApp;
  }

  if (vitalsApp?.rendered) {
    vitalsApp.bringToTop();
    return vitalsApp;
  }

  vitalsApp = new VitalSignsApp();
  vitalsApp.render(true);
  return vitalsApp;
}

export function toggleVitalSigns() {
  if (game.user.isGM) {
    if (vitalsApp?.rendered && vitalsApp instanceof GmVitalsTray) {
      vitalsApp.toggle();
      return vitalsApp;
    }

    vitalsApp = new GmVitalsTray();
    vitalsApp.render(true);
    return vitalsApp;
  }

  if (vitalsApp?.rendered) {
    vitalsApp.close();
    vitalsApp = null;
    return null;
  }

  vitalsApp = new VitalSignsApp();
  vitalsApp.render(true);
  return vitalsApp;
}

class GmVitalsTray {
  constructor() {
    this.rendered = false;
    this.expanded = true;
    this.element = null;
    this._body = null;
    this.app = new VitalSignsApp({ embedded: true });

    // Les features appellent getVitalsApp().render(false).
    // Dans le mode tiroir, on redirige les rendus vers le DOM docké.
    this.app.render = () => {
      this.render(false);
      return this.app;
    };

    this.app.bringToTop = () => this.expand();
  }

  bringToTop() {
    this.expand();
  }

  expand() {
    this.expanded = true;
    this._applyExpandedState();
  }

  collapse() {
    this.expanded = false;
    this._applyExpandedState();
  }

  toggle() {
    this.expanded = !this.expanded;
    this._applyExpandedState();
  }

  close() {
    this.element?.remove();
    this.element = null;
    this._body = null;
    this.rendered = false;
    document.body.classList.remove("mec-vitals-tray-enabled");
  }

  _ensureElement() {
    if (this.element) return;

    document.body.classList.add("mec-vitals-tray-enabled");

    const tray = document.createElement("aside");
    tray.id = "mec-vitals-tray";
    tray.className = "mec-vitals-tray expanded";
    tray.dataset.position = "left";

    tray.innerHTML = `
      <button type="button" class="mec-vitals-tray-handle" title="Ouvrir / fermer les fonctions vitales">
        <img class="mwp-tray-logo" src="modules/mothership-warden-panel/assets/mothership-m-logo-white-16.png" alt="Mothership">
      </button>
      <div class="mec-vitals-tray-panel">
        <div class="mec-vitals-tray-title">
          <span>Warden Panel</span>
          <button type="button" class="mec-vitals-tray-close" title="Fermer">
            <i class="fas fa-times"></i>
          </button>
        </div>
        <div class="mec-vitals-tray-body"></div>
      </div>
      <div class="mec-environment-strip-host"></div>
    `;

    document.body.appendChild(tray);

    this.element = tray;
    this._body = tray.querySelector(".mec-vitals-tray-body");

    tray.querySelector(".mec-vitals-tray-handle")?.addEventListener("click", event => {
      event.preventDefault();
      this.toggle();
    });

    tray.querySelector(".mec-vitals-tray-close")?.addEventListener("click", event => {
      event.preventDefault();
      this.collapse();
    });

    this._applyExpandedState();
  }

  _applyExpandedState() {
    if (!this.element) return;
    this.element.classList.toggle("expanded", this.expanded);
    this.element.classList.toggle("collapsed", !this.expanded);
  }

  async render(force = false) {
    this._ensureElement();

    const data = await this.app.getData({});
    const html = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/gm-panel.hbs`, data);

    this._body.innerHTML = html;

    const envHost = this.element.querySelector(".mec-environment-strip-host");
    if (envHost) envHost.innerHTML = data.isStatusTab ? (data.environmentHtml ?? "") : "";

    // Les icônes d'environnement sont hors de .mec-vitals-tray-body,
    // donc on branche les listeners sur tout le tray.
    this.app.activateListeners(this.element);

    this.rendered = true;
    this._applyExpandedState();

    return this;
  }
}

/**
 * Petit contrôleur d'interface interne.
 *
 * Cette classe ne dérive volontairement plus de l'ancien framework Application V1.
 * - Le MJ utilise le vrai tray DOM GmVitalsTray.
 * - Le joueur utilise une fenêtre DOM légère, sans Application V1.
 *
 * Cela supprime l'avertissement Foundry V13 :
 * "The V1 Application framework is deprecated".
 */
export class VitalSignsApp {
  constructor(options = {}) {
    this.options = options;
    this.embedded = Boolean(options.embedded);
    this.rendered = false;
    this.element = null;

    this.activeGmTab = "status";

    this.gmFilters = {
      oxygen: true,
      courbure: true,
      customConditions: true,
      survival: true,
      stimpackOverdose: true
    };
  }

  bringToTop() {
    if (!this.element) return;
    const maxZ = Math.max(
      100,
      ...Array.from(document.querySelectorAll(".mec-player-window"))
        .map(el => Number.parseInt(getComputedStyle(el).zIndex) || 100)
    );
    this.element.style.zIndex = String(maxZ + 1);
  }

  close() {
    this.element?.remove();
    this.element = null;
    this.rendered = false;
  }

  async _buildActorData(actor, mode) {
    const features = getEnabledFeatures();
    const actorData = {
      id: actor.id,
      name: actor.name,
      img: actor.img,
      vitals: VitalsFeature.getData(actor),
      features: {},
      cards: []
    };

    const visibleFeatures = mode === "gm"
      ? features.filter(feature => this.gmFilters[feature.id] !== false)
      : features;

    for (const feature of visibleFeatures) {
      actorData.features[feature.id] = await feature.getData(actor);
    }

    for (const feature of visibleFeatures) {
      actorData.cards.push({
        id: feature.id,
        label: feature.label,
        html: await feature.renderCard(actor, actorData, mode)
      });
    }

    return actorData;
  }

  async getData(options = {}) {
    const mode = game.user.isGM ? "gm" : "player";
    const data = {};

    data.enabledFeatures = getEnabledFeatures().map(f => f.id);
    data.features = {
      oxygen: setting("enableOxygen"),
      courbure: setting("enableCourbure"),
      customConditions: setting("enableCustomConditions"),
      survival: setting("enableSurvival"),
      stimpackOverdose: setting("enableStimpackOverdose")
    };
    data.gmFilters = this.gmFilters;
    data.timeSource = "Synchronisé avec le temps du monde";
    data.showConnectedOnly = game.user.isGM ? setting("showConnectedOnly") : null;
    data.environment = await EnvironmentFeature.getData();
    data.environmentHtml = await EnvironmentFeature.renderStrip(data);
    data.activeGmTab = this.activeGmTab;
    data.isStatusTab = this.activeGmTab === "status";
    data.isLootTab = this.activeGmTab === "loot";
    data.isEncounterTab = this.activeGmTab === "encounter";

    if (game.user.isGM) {
      data.loot = await LootFeature.getData();
      data.lootHtml = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/panels/loot-panel.hbs`, data);
      data.encounter = await EncounterFeature.getData();
      data.encounterHtml = await EncounterFeature.renderPanel(data);

      if (this.activeGmTab === "loot" || this.activeGmTab === "encounter") {
        data.actors = [];
        data.hasActors = false;
        return data;
      }
      const actors = getTrackedActors();
      data.actors = [];

      for (const actor of actors) {
        data.actors.push(await this._buildActorData(actor, mode));
      }

      data.hasActors = data.actors.length > 0;
      return data;
    }

    const actor = getPlayerActor();
    data.hasActor = Boolean(actor);

    if (actor) {
      data.actor = await this._buildActorData(actor, mode);
    }

    return data;
  }

  _ensurePlayerWindow() {
    if (this.embedded || this.element) return;

    const win = document.createElement("section");
    win.id = "mothership-enhanced-condition-player-window";
    win.className = "mec-player-window mothership-enhanced-condition";
    win.innerHTML = `
      <header class="mec-player-window-header">
        <span>Warden Panel</span>
        <button type="button" class="mec-player-window-close" title="Fermer">
          <i class="fas fa-times"></i>
        </button>
      </header>
      <div class="mec-player-window-body"></div>
    `;

    document.body.appendChild(win);
    this.element = win;

    win.querySelector(".mec-player-window-close")?.addEventListener("click", event => {
      event.preventDefault();
      this.close();
      if (vitalsApp === this) vitalsApp = null;
    });

    this._makeDraggable(win, win.querySelector(".mec-player-window-header"));
    this.bringToTop();
  }

  _makeDraggable(element, handle) {
    if (!element || !handle) return;

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let startTop = 0;
    let pointerId = null;

    const stopDrag = () => {
      if (!dragging) return;
      dragging = false;

      if (pointerId !== null) {
        try { handle.releasePointerCapture?.(pointerId); } catch (_) {}
      }

      pointerId = null;
      document.body.classList.remove("mec-dragging-player-window");

      document.removeEventListener("pointermove", onMove, true);
      document.removeEventListener("pointerup", stopDrag, true);
      document.removeEventListener("pointercancel", stopDrag, true);
      window.removeEventListener("blur", stopDrag, true);
    };

    const onMove = (event) => {
      if (!dragging) return;

      const left = Math.max(0, Math.min(window.innerWidth - 120, startLeft + event.clientX - startX));
      const top = Math.max(0, Math.min(window.innerHeight - 40, startTop + event.clientY - startY));

      element.style.left = `${left}px`;
      element.style.top = `${top}px`;
      element.style.transform = "none";
    };

    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      if (event.target.closest("button")) return;

      event.preventDefault();

      dragging = true;
      pointerId = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;

      const rect = element.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;

      try { handle.setPointerCapture?.(pointerId); } catch (_) {}

      document.body.classList.add("mec-dragging-player-window");
      this.bringToTop();

      document.addEventListener("pointermove", onMove, true);
      document.addEventListener("pointerup", stopDrag, true);
      document.addEventListener("pointercancel", stopDrag, true);
      window.addEventListener("blur", stopDrag, true);
    });
  }

  async render(force = false) {
    if (this.embedded) return this;

    this._ensurePlayerWindow();

    const data = await this.getData({});
    const html = await foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/player-panel.hbs`, data);

    const body = this.element.querySelector(".mec-player-window-body");
    body.innerHTML = html;

    this.activateListeners(body);

    this.rendered = true;
    this.bringToTop();

    return this;
  }

  activateListeners(root) {
    const html = root instanceof HTMLElement ? root : root?.[0];
    if (!html) return;

    html.querySelectorAll("[data-tray-tab]").forEach(element => {
      element.addEventListener("click", event => {
        event.preventDefault();
        this.activeGmTab = event.currentTarget.dataset.trayTab || "status";
        this.render(false);
      });
    });

    html.querySelectorAll("[data-action]").forEach(element => {
      element.addEventListener("click", async event => {
        event.preventDefault();
        await this._handleAction(event.currentTarget, event);
      });
    });

    html.querySelectorAll("[data-environment-id]").forEach(element => {
      element.addEventListener("contextmenu", async event => {
        event.preventDefault();
        event.stopPropagation();
        await EnvironmentFeature.actions.openConditionDialog(event.currentTarget.dataset.environmentId);
      });
    }); // environment-right-click


    html.querySelectorAll("[data-gm-filter]").forEach(element => {
      element.addEventListener("change", event => {
        const input = event.currentTarget;
        this.gmFilters[input.dataset.gmFilter] = input.checked;
        this.render(false);
      });
    });

    html.querySelectorAll("[data-loot-table-drop]").forEach(element => {
      element.addEventListener("dragover", event => {
        event.preventDefault();
        event.currentTarget.classList.add("dragover");
      });

      element.addEventListener("dragleave", event => {
        event.currentTarget.classList.remove("dragover");
      });

      element.addEventListener("drop", async event => {
        event.preventDefault();
        event.currentTarget.classList.remove("dragover");

        const raw = event.dataTransfer?.getData("text/plain") || event.dataTransfer?.getData("application/json");
        if (!raw) return ui.notifications.warn("MOSH LOOT | Données de glisser-déposer introuvables.");

        await LootFeature.actions.addQuickTable(raw);
      });
    });

    html.querySelectorAll("[data-encounter-drop]").forEach(element => {
      element.addEventListener("dragover", event => {
        event.preventDefault();
        event.currentTarget.classList.add("dragover");
      });

      element.addEventListener("dragleave", event => {
        event.currentTarget.classList.remove("dragover");
      });

      element.addEventListener("drop", async event => {
        event.preventDefault();
        event.currentTarget.classList.remove("dragover");

        const raw = event.dataTransfer?.getData("text/plain") || event.dataTransfer?.getData("application/json");
        if (!raw) return ui.notifications.warn("RENCONTRES | Données de glisser-déposer introuvables.");

        await EncounterFeature.actions.addDropped(raw);
      });
    });

    html.querySelectorAll("[data-right-action]").forEach(element => {
      element.addEventListener("contextmenu", async event => {
        event.preventDefault();
        await this._handleRightAction(event.currentTarget, event);
      });
    });

    html.querySelectorAll("[data-feature-input]").forEach(element => {
      element.addEventListener("change", async event => {
        await this._handleInput(event.currentTarget);
      });
    });
  }

  async _handleAction(button, event = null) {
    const action = button.dataset.action;
    const actorId = button.dataset.actorId;
    const actor = actorId ? game.actors.get(actorId) : getPlayerActor();

    if (action === "open-actor-sheet" && actor) {
      actor.sheet?.render(true);
      return;
    }

    if (action === "vital-adjust" && actor) {
      await VitalsFeature.actions.adjust(actor, button.dataset.stat, 1);
      this.render(false);
      return;
    }

    if (action?.startsWith("oxygen-") && !game.user.isGM) return;

    if (action === "oxygen-toggle-all") await OxygenFeature.actions.toggleAll();
    else if (action === "oxygen-fill-all") await OxygenFeature.actions.fillAll();
    else if (action === "oxygen-minus-all") await OxygenFeature.actions.adjustAll(-1 / 6);
    else if (action === "oxygen-plus-all") await OxygenFeature.actions.adjustAll(1 / 6);
    else if (action === "oxygen-toggle" && actor) await OxygenFeature.actions.toggle(actor);
    else if (action === "oxygen-fill" && actor) await OxygenFeature.actions.fill(actor);
    else if (action === "oxygen-minus" && actor) await OxygenFeature.actions.adjust(actor, -1 / 6);
    else if (action === "oxygen-plus" && actor) await OxygenFeature.actions.adjust(actor, 1 / 6);

    else if (action === "courbure-add" && game.user.isGM && actor) await CourbureFeature.actions.add(actor);
    else if (action === "courbure-remove" && game.user.isGM && actor) await CourbureFeature.actions.remove(actor);
    else if (action === "courbure-minus" && game.user.isGM && actor) await CourbureFeature.actions.adjust(actor, -1);
    else if (action === "courbure-plus" && game.user.isGM && actor) await CourbureFeature.actions.adjust(actor, 1);
    else if (action === "courbure-roll" && actor) await CourbureFeature.actions.roll(actor);

    else if (action === "custom-condition-add" && game.user.isGM && actor) await CustomConditionsFeature.actions.openDialog(actor);
    else if (action === "custom-condition-edit" && game.user.isGM && actor) await CustomConditionsFeature.actions.openDialog(actor, button.dataset.itemId);
    else if (action === "custom-condition-remove" && game.user.isGM && actor) await CustomConditionsFeature.actions.remove(actor, button.dataset.itemId);
    else if (action === "custom-condition-show" && actor) await CustomConditionsFeature.actions.showDescription(actor, button.dataset.itemId);

    else if (action === "survival-food-reset" && game.user.isGM && actor) await SurvivalFeature.actions.reset(actor, "food");
    else if (action === "survival-water-reset" && game.user.isGM && actor) await SurvivalFeature.actions.reset(actor, "water");
    else if (action === "survival-food-reset-all" && game.user.isGM) await SurvivalFeature.actions.resetAll("food");
    else if (action === "survival-water-reset-all" && game.user.isGM) await SurvivalFeature.actions.resetAll("water");

    else if (action === "stimpack-add-dose" && game.user.isGM && actor) await StimpackOverdoseFeature.actions.addDose(actor);
    else if (action === "stimpack-remove-dose" && game.user.isGM && actor) await StimpackOverdoseFeature.actions.removeDose(actor);
    else if (action === "stimpack-roll" && actor) await StimpackOverdoseFeature.actions.rollOverdose(actor, true);
    else if (action === "stimpack-clear" && game.user.isGM && actor) await StimpackOverdoseFeature.actions.clear(actor);

    else if (action === "loot-save-config" && game.user.isGM) {
      const root = button.closest(".mec-loot-panel") ?? button.closest(".mec-panel") ?? document;
      const form = root.querySelector("[data-loot-config-form]");
      if (form) await LootFeature.actions.saveFromForm(form);
    }
    else if (action === "loot-select-table" && game.user.isGM) {
      await LootFeature.actions.updateConfigPatch({ tableName: button.dataset.tableName || "" });
    }
    else if (action === "loot-select-event-table" && game.user.isGM) {
      await LootFeature.actions.updateConfigPatch({ eventTableName: button.dataset.tableName || "" });
    }
    else if (action === "loot-select-formula" && game.user.isGM) {
      await LootFeature.actions.updateConfigPatch({ formula: button.dataset.formula || "1d6" });
    }
    else if (action === "loot-roll-quick-table" && game.user.isGM) {
      await LootFeature.actions.rollQuickTable(button.dataset.tableUuid);
    }
    else if (action === "loot-remove-quick-table" && game.user.isGM) {
      await LootFeature.actions.removeQuickTable(button.dataset.tableUuid);
    }
    else if (action === "loot-toggle-lock" && game.user.isGM) await LootFeature.actions.toggleLock();
    else if (action === "loot-roll-gm" && game.user.isGM) await LootFeature.actions.rollGM();
    else if (action === "loot-open-old-config" && game.user.isGM) await LootFeature.actions.openGMConfig();
    else if (action === "loot-player-request") await LootFeature.actions.rollFromConfig();

    else if (action === "encounter-select-table" && game.user.isGM) {
      await EncounterFeature.actions.selectTable(button.dataset.tableUuid);
    }
    else if (action === "encounter-roll-table" && game.user.isGM) {
      await EncounterFeature.actions.rollTableOnly(button.dataset.tableUuid);
    }
    else if (action === "encounter-remove-table" && game.user.isGM) {
      await EncounterFeature.actions.removeTable(button.dataset.tableUuid);
    }
    else if (action === "encounter-toggle-gradient" && game.user.isGM) {
      await EncounterFeature.actions.toggleGradientMode();
    }
    else if (action === "encounter-manual-check" && game.user.isGM) {
      await EncounterFeature.actions.runGradientCheck({ manual: true, force: false, resetTimer: true });
    }
    else if (action === "encounter-force" && game.user.isGM) {
      await EncounterFeature.actions.runGradientCheck({ manual: true, force: true, resetTimer: true });
    }
    else if (action === "encounter-reset-timer" && game.user.isGM) {
      await EncounterFeature.actions.resetTimerToNow();
    }
    else if (action === "encounter-toggle-degraded" && game.user.isGM) {
      await EncounterFeature.actions.toggleDegradedMode();
    }
    else if (action === "encounter-toggle-forced-security" && game.user.isGM) {
      await EncounterFeature.actions.toggleForcedSecurityMode();
    }
    else if (action === "encounter-timer-add" && game.user.isGM) {
      await EncounterFeature.actions.openCustomTimerDialog();
    }
    else if (action === "encounter-timer-edit" && game.user.isGM) {
      await EncounterFeature.actions.openCustomTimerDialog(button.dataset.timerId);
    }
    else if (action === "encounter-timer-delete" && game.user.isGM) {
      await EncounterFeature.actions.deleteCustomTimer(button.dataset.timerId);
    }
    else if (action === "encounter-timer-restart" && game.user.isGM) {
      await EncounterFeature.actions.restartCustomTimer(button.dataset.timerId);
    }
    else if (action === "environment-toggle" && game.user.isGM) {
      await EnvironmentFeature.actions.toggle(button.dataset.environmentId);
    }

    this.render(false);
  }

  async _handleRightAction(button, event = null) {
    const action = button.dataset.rightAction;
    const actorId = button.dataset.actorId;
    const actor = actorId ? game.actors.get(actorId) : getPlayerActor();

    if (action === "vital-adjust" && actor) {
      await VitalsFeature.actions.adjust(actor, button.dataset.stat, -1);
      this.render(false);
    }
  }

  async _handleInput(input) {
    if (!game.user.isGM) return;

    const action = input.dataset.action;
    const actor = game.actors.get(input.dataset.actorId);
    if (!actor) return;

    if (action === "oxygen-set-max") {
      await OxygenFeature.actions.setMaxUnits(actor, Number(input.value) || 0);
      this.render(false);
    }
  }
}
