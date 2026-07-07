# mothership-warden-panel — Contexte module

## Identité

| Élément | Valeur |
|---|---|
| ID technique | `mothership-warden-panel` |
| Ancien namespace (ne pas réintroduire) | `mothership-enhanced-condition` |
| Version documentée | `0.10.7` |
| Foundry min/vérifié/max | 12 / 13 / 13 |
| Entrée JS | `scripts/main.js` |
| Style principal | `styles/enhanced-condition.css` |

## Rôle

Centralise les outils du MJ : tiroir latéral MJ (Status/Loot/Rencontre),
fenêtre compacte joueur, fonctions vitales, oxygène, Courbure, conditions
custom, survie, overdose de stimpak, environnements avec feedback vidéo.

## API globale

```js
game.moshConditions.open()   // ouverture principale
game.moshOxygen.open()       // alias conservé
game.moshLoot                // alias conservé
```

## Structure

```
mothership-warden-panel/
├── module.json
├── assets/            # logos, icônes
├── sounds/scan.mp3
├── scripts/
│   ├── main.js                    # entrée : settings, raccourci, API globale, hooks temps
│   ├── settings.js                # enableOxygen, enableCourbure, enableCustomConditions,
│   │                               #  enableSurvival, enableStimpackOverdose, showConnectedOnly
│   ├── apps/vital-signs-app.js    # contrôleur central de l'UI (tiroir + fenêtre joueur)
│   ├── features/
│   │   ├── index.js               # FEATURES, getEnabledFeatures(), getFeature(), registerFeatureHooks()
│   │   ├── vitals.js / oxygen.js / courbure.js / custom-conditions.js
│   │   ├── survival.js / stimpack-overdose.js
│   │   └── loot.js / encounter.js / environment.js
│   └── utils/
│       ├── actors.js / chat.js / common.js / constants.js
├── styles/enhanced-condition.css
└── templates/
    ├── gm-panel.hbs / player-panel.hbs
    ├── environment-strip.hbs / environment-config.hbs
    ├── panels/{loot-panel,encounter-panel}.hbs
    └── cards/{oxygen,courbure,custom-conditions,survival,stimpack-overdose}-{gm,player}.hbs
```

## Contrat `Feature` (pattern à respecter pour toute nouvelle fonctionnalité)

```js
export const ExampleFeature = {
  id: "example",
  label: "Exemple",
  settingKey: "...",            // optionnel
  async getData(actor) { ... },
  async renderCard(data, isGM) {
    const template = isGM
      ? "modules/mothership-warden-panel/templates/cards/example-gm.hbs"
      : "modules/mothership-warden-panel/templates/cards/example-player.hbs";
    return foundry.applications.handlebars.renderTemplate(template, data);
  },
  actions: {},
  registerHooks() {}
};
```
Fonctionnalités plus importantes peuvent aussi ajouter `registerSettings`,
`renderPanel`, `api`.

## Champs système lus (dépendance directe au système `mosh` — vérifier à chaque MàJ système)

```js
actor.system.health
actor.system.hits
actor.system.other.stress
item.system.oxygenMax / item.system.oxygenCurrent   // 1 unité = 1 heure
item.system.severity      // Courbure
item.system.equipped
```

## Règles métier notables

- **Oxygène** : recherche une armure `equipped === true` avec `oxygenMax > 0` ; sync avec Calendaria si présent, sinon `updateWorldTime` ; pause = arrêt conso ; alertes à 50/10/0 %
- **Courbure** : noms reconnus `COURBURE`/`COURBURES`/`THE BENDS`, gérée séparément des autres conditions
- **Stimpak Overdose** : dès la 2e dose en 24h → jet `1d10`, Death Save si résultat < nombre de doses actives ; chaque dose expire indépendamment après 24h
- **Survie** (nourriture/eau) : compteurs 24h, à expiration whisper MJ + recherche/création condition `Affamé`
- **Gradient Descent Mode** : test toutes les 10 min de temps monde, `1d100` — double = rencontre, <50 proche, >50 lointaine ; timer suspendu en pause
- **Réaction de rencontre** : pair = positif, impair = négatif, double = extrême, >50 groupe fort, <50 groupe affaibli
- **Rencontres forcées** : `1d5` deviennent Androïdes de sécurité hostiles, expire après 48h si charges non utilisées
- **1 round = 10 secondes** (conversion utilisée pour les durées de conditions)

## Persistance — trois mécanismes, ne pas les mélanger

| Type de donnée | Mécanisme |
|---|---|
| Config Loot, tables rapides, tables rencontre, Gradient Descent, timers, environnements | `game.settings` (monde) |
| État O2, conditions temporisées, survie, doses stimpak | Flags Actor/Item |
| Santé, blessures, stress, oxygène, courbure natifs | Données système (`actor.system.*`) |

## Points de vigilance actifs

- Le MJ **principal uniquement** doit exécuter les contrôles de temps/expiration (éviter double traitement multi-clients)
- Toujours sauvegarder l'état expiré **avant** d'envoyer la notification
- Sous-module Loot et config Environnement utilisent encore `Application`/`FormApplication` (V1) — migration ApplicationV2 possible sans changer le comportement utilisateur
- CSS centralisé et volumineux (`enhanced-condition.css`) — split possible en `base/tray/status/loot/encounter/environment.css` si ça grossit encore
- Ne jamais réintroduire l'ancien namespace `mothership-enhanced-condition`

## Pour ajouter une fonctionnalité (checklist)

1. Fichier dans `scripts/features/`, export d'un objet `Feature`
2. Import dans `scripts/main.js`
3. Settings dans `init` si nécessaire, hooks dans `ready`
4. Template dans `templates/`, déclaré dans `module.json`
5. Style ajouté dans `enhanced-condition.css`
6. Actions connectées dans `vital-signs-app.js`
