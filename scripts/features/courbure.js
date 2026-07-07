import { MODULE_ID, COURBURE } from "../utils/constants.js";
import { normalizeName } from "../utils/common.js";
import { getVitalsApp } from "../apps/vital-signs-app.js";

const COURBURE_ITEM_TEMPLATE = {
  "name": "COURBURE",
  "type": "condition",
  "img": "https://assets.forge-vtt.com/609639704a0bafb86fc2ce06/Mothership/UI/icons/Mothership_Conditions_1.0/Spiraling.png",
  "system": {
    "description": "<p>Vous doutez de la vraie nature de votre identité. Si vous êtes humain, vous avez commencé à croire que vous pourriez être un androïde avec des souvenirs implantés. Si vous êtes un androïde, vous avez commencé à croire que vous êtes une vraie personne.<br><br>La gravité de cette condition commence à 5, sauf si vous possédez toujours votre <strong>Bibelot</strong> de création de personnage, auquel cas elle commence à 0. Le Doute ne peut jamais être réduit en dessous de 5, sauf si vous ne perdez jamais le contrôle de votre Bibelot. Alors ne le perdez jamais. <strong>Jamais.</strong></p>",
    "severity": 1,
    "treatment": {
      "value": 0,
      "html": ""
    }
  },
  "effects": [],
  "flags": {
    "babele": {
      "translated": true,
      "hasTranslation": true,
      "originalName": "The Bends"
    }
  },
  "folder": null,
  "_stats": {
    "compendiumSource": "Compendium.mosh.conditions_1e.Item.PCPGYzzFaFjws1LL",
    "duplicateSource": null,
    "exportSource": {
      "worldId": "mothership2",
      "uuid": "Item.bDmxSNtnwIDMM04T",
      "coreVersion": "13.351",
      "systemId": "mosh",
      "systemVersion": "0.6.0"
    },
    "coreVersion": "13.351",
    "systemId": "mosh",
    "systemVersion": "0.6.0",
    "createdTime": 1777736589570,
    "modifiedTime": 1778325919117,
    "lastModifiedBy": "dutS9fDETXwReRLg"
  },
  "ownership": {
    "default": 0
  }
};

const COURBURE_TABLE = [
  {
    min: 0,
    max: 9,
    title: "Empathie exacerbée",
    text: "Gagnez 1 point de Stress chaque fois que vous êtes témoin de la mort d'un androïde."
  },
  {
    min: 10,
    max: 14,
    title: "Trou de mémoire",
    text: "Certains détails de votre passé vous échappent. Gagnez 1d10 Courbures."
  },
  {
    min: 15,
    max: 20,
    title: "Chez soi",
    text: "Vous refusez de quitter THE DEEP pendant 24 heures."
  },
  {
    min: 21,
    max: 24,
    title: "Simulation",
    text: "Vous rêvez, êtes dans le coma, drogué, ou piégé dans une simulation virtuelle. Pour redémarrer, il suffit de tout casser autour de vous. Gagnez 1 Courbure par round où vous ne détruisez rien, pendant 1d10 rounds."
  },
  {
    min: 25,
    max: 29,
    title: "Fraternité",
    text: "Les androïdes de THE DEEP vous reconnaissent comme l'un des leurs. Gagnez 1d10 Courbures."
  },
  {
    min: 30,
    max: 34,
    title: "Sosie",
    text: "Chaque rencontre a désormais 50% de chances d'inclure un androïde qui vous ressemble trait pour trait."
  },
  {
    min: 35,
    max: 39,
    title: "Le Basilic de Roko",
    text: "Si vous obéissez à Monarch, il transférera votre conscience dans un androïde et vous offrira l'immortalité. Faites-vous scanner au plus vite et soyez à l'écoute de ses ordres."
  },
  {
    min: 40,
    max: 44,
    title: "Paranoïa",
    text: "Les autres membres de l'équipage sont des imposteurs — et ils vous surveillent. Ils effectuent tous un Jet de Peur à [-]."
  },
  {
    min: 45,
    max: 49,
    title: "Remplacement",
    text: "Perdez 1d5 de Sanité. Votre esprit s'emballe. QUE FERAIT MONARCH ? IL REMPLACERAIT QUELQU'UN PAR UNE BOMBE HUMAINE. C'EST L'UN D'EUX. OUI. PAS VOUS. L'UN D'EUX A ÉTÉ REMPLACÉ. ARRÊTEZ-LE AVANT QUE LES AUTRES MEURENT. ILS COMPRENDRONT QUAND VOUS LEUR MONTREREZ SES ENTRAILLES DE PLASTIQUE. ILS VERRONT."
  },
  {
    min: 50,
    max: 99,
    title: "Vous êtes un androïde",
    text: "Votre place est ici. Le Gardien reprend le contrôle de votre personnage."
  }
];

function getItem(actor) {
  if (!actor) return null;

  return actor.items.find(item => {
    const normalized = normalizeName(item.name);
    const original = normalizeName(item.flags?.babele?.originalName);
    return item.type === "condition" && (
      normalized === COURBURE.NAME ||
      normalized === COURBURE.NAME_PLURAL ||
      original === COURBURE.ORIGINAL_NAME
    );
  }) ?? null;
}

function getValue(actor) {
  const item = getItem(actor);
  if (!item) return null;
  return Number(item.system?.severity ?? 0);
}

async function add(actor) {
  if (!actor) return;

  if (getItem(actor)) {
    ui.notifications.info(`${actor.name} possède déjà la condition COURBURE.`);
    return;
  }

  const data = foundry.utils.deepClone(COURBURE_ITEM_TEMPLATE);
  delete data._id;
  delete data.folder;

  data.name = "COURBURE";
  data.type = "condition";
  data.system = data.system ?? {};
  data.system.severity = COURBURE.DEFAULT_SEVERITY;

  await actor.createEmbeddedDocuments("Item", [data]);
  ui.notifications.info(`COURBURE ajoutée à ${actor.name}.`);
}

async function remove(actor) {
  const item = getItem(actor);
  if (!item) return;

  const confirmed = await Dialog.confirm({
    title: "Supprimer COURBURE",
    content: `<p>Supprimer la condition <strong>COURBURE</strong> de <strong>${foundry.utils.escapeHTML(actor.name)}</strong> ?</p>`,
    yes: () => true,
    no: () => false,
    defaultYes: false
  });

  if (!confirmed) return;

  await actor.deleteEmbeddedDocuments("Item", [item.id]);
  ui.notifications.info(`COURBURE supprimée de ${actor.name}.`);
}

async function adjust(actor, delta) {
  const item = getItem(actor);

  if (!item) {
    ui.notifications.warn(`${actor.name} n'a pas la condition COURBURE.`);
    return;
  }

  const current = Number(item.system?.severity ?? 0);
  const next = Math.max(0, current + delta);

  await item.update({ "system.severity": next });
}

function getEffect(rollTotal) {
  return COURBURE_TABLE.find(row => rollTotal >= row.min && rollTotal <= row.max) ?? COURBURE_TABLE[COURBURE_TABLE.length - 1];
}

async function roll(actor) {
  const item = getItem(actor);

  if (!item) {
    ui.notifications.warn(`${actor.name} n'a pas la condition COURBURE.`);
    return;
  }

  const value = Number(item.system?.severity ?? 0);
  const roll = await new Roll("1d100 - 1").evaluate();
  const total = Math.max(0, Math.min(99, roll.total));
  const triggered = total < value;
  const effect = getEffect(total);

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor }),
    flavor: `
      <div class="mec-chat-alert mec-courbure">
        <strong>TEST DE COURBURE — ${foundry.utils.escapeHTML(actor.name)}</strong><br>
        Score de Courbure : <strong>${value}</strong><br>
        Résultat : <strong>${String(total).padStart(2, "0")}</strong><br>
        ${triggered
          ? `<hr><strong>${effect.title}</strong><br>${effect.text}`
          : `<hr><strong>Aucun effet.</strong><br>Le résultat n'est pas inférieur au score de Courbure.`
        }
      </div>
    `
  });
}

async function getData(actor) {
  const item = getItem(actor);
  const value = item ? Number(item.system?.severity ?? 0) : null;

  return {
    has: Boolean(item),
    itemId: item?.id ?? "",
    value: value ?? 0,
    barWidth: Math.max(0, Math.min(100, value ?? 0))
  };
}

async function renderCard(actor, actorData, mode) {
  const data = {
    actor,
    actorData,
    courbure: actorData.features.courbure
  };

  return foundry.applications.handlebars.renderTemplate(`modules/${MODULE_ID}/templates/cards/courbure-${mode}.hbs`, data);
}

function registerHooks() {
  Hooks.on("updateItem", (item, changes) => {
    const app = getVitalsApp();
    if (!app?.rendered) return;
    if (item.parent?.documentName !== "Actor") return;

    if (
      item.type === "condition" &&
      foundry.utils.hasProperty(changes, "system.severity")
    ) {
      app.render(false);
    }
  });

  Hooks.on("createItem", item => {
    const app = getVitalsApp();
    if (!app?.rendered) return;
    if (item.parent?.documentName !== "Actor") return;
    if (item.type === "condition") app.render(false);
  });

  Hooks.on("deleteItem", item => {
    const app = getVitalsApp();
    if (!app?.rendered) return;
    if (item.parent?.documentName !== "Actor") return;
    if (item.type === "condition") app.render(false);
  });
}

export const CourbureFeature = {
  id: "courbure",
  label: "Courbures",
  settingKey: "enableCourbure",
  gmTemplate: `modules/${MODULE_ID}/templates/cards/courbure-gm.hbs`,
  playerTemplate: `modules/${MODULE_ID}/templates/cards/courbure-player.hbs`,
  getData,
  renderCard,
  actions: {
    add,
    remove,
    adjust,
    roll
  },
  get: getValue,
  getItem,
  registerHooks
};
