# Mothership Warden Panel v0.10.7

Refactorisation modulaire du module.

## Mentions légales

Ce module est un projet **non officiel**, non affilié à Tuesday Knight Games.
Mothership© est la propriété de Tuesday Knight Games —
[tuesdayknightgames.com](https://www.tuesdayknightgames.com/). Tous les
droits et marques associés appartiennent à leurs propriétaires respectifs.
Ce module est distribué gratuitement à but non commercial.

## Macro d'ouverture

```js
game.moshConditions.open();
```

Alias conservé :

```js
game.moshOxygen.open();
```

## Architecture

```text
scripts/
├─ main.js
├─ settings.js
├─ apps/
│  └─ vital-signs-app.js
├─ features/
│  ├─ index.js
│  ├─ oxygen.js
│  └─ courbure.js
└─ utils/
   ├─ actors.js
   ├─ chat.js
   ├─ common.js
   └─ constants.js
```

## UI modulaire

L'interface est composée de cartes.

```text
templates/
├─ gm-panel.hbs
├─ player-panel.hbs
└─ cards/
   ├─ oxygen-gm.hbs
   ├─ oxygen-player.hbs
   ├─ courbure-gm.hbs
   └─ courbure-player.hbs
```

Chaque fonction fournit :

- ses données ;
- son template MJ ;
- son template joueur ;
- ses actions.

## Fonctions incluses

### Oxygène

- lié à l'armure équipée ;
- synchronisé avec Calendaria / game.time.worldTime ;
- 1 unité O₂ = 1 heure ;
- +10 min / -10 min ;
- alertes 50%, 10%, 0% ;
- mode critique à 0%.

### Courbures

- détecte la condition COURBURE / COURBURES / The Bends ;
- lit `item.system.severity` ;
- bouton +1 / -1 ;
- ajout / suppression ;
- test de Courbure avec `1d100 - 1`.

## Paramètres Foundry

- Gérer l'oxygène
- Gérer les Courbures
- Afficher uniquement les joueurs connectés


## Correctifs v0.2.1

- En mode "Afficher uniquement les joueurs connectés", la fenêtre MJ affiche uniquement le personnage actif assigné au joueur dans le menu utilisateur.
- Les autres acteurs possédés par le même joueur ne sont plus affichés.
- L'UI MJ est plus compacte :
  - cartes affichées côte à côte quand la largeur le permet ;
  - boutons alignés sur une ligne ;
  - portraits, marges et barres réduits.


## Correctif v0.2.2

- Correction du débordement des boutons de la carte Courbures côté MJ.
- Les boutons Courbures utilisent maintenant une grille interne en 4 colonnes.
- La largeur minimale des cartes MJ a été légèrement augmentée pour éviter les chevauchements.


## Ajouts v0.3.0

- Affichage de la Santé, des Blessures et du Stress dans l'en-tête de chaque personnage.
- Affichage compact avec icônes Font Awesome :
  - `fa-heart` : Santé actuelle / max
  - `fa-user-injured` : Blessures actuelles / max
  - `fa-brain` : Stress actuel
- Valeurs en rouge si :
  - Santé actuelle = 0
  - Blessures actuelles >= Blessures max
  - Stress actuel >= 20
- Les portraits des personnages sont cliquables et ouvrent la fiche d'acteur.


## Correctif v0.3.1

- Correction de l'affichage Santé / Blessures / Stress côté MJ.
- Ces valeurs étaient bien calculées, mais une règle CSS héritée masquait les `span` de l'en-tête MJ.


## Ajouts v0.3.2

- Les icônes Santé / Blessures / Stress sont cliquables :
  - clic gauche : +1
  - clic droit : -1
- Les valeurs sont clampées :
  - Santé : minimum 0, maximum santé max
  - Blessures : minimum 0, maximum blessures max
  - Stress : minimum 0, maximum stress max ou 20


## Correctif v0.3.3

- Correction du bug d'affichage où les valeurs vitales apparaissaient sous forme de texte brut `{vitals.health.current}`.
- Réécriture propre des templates Handlebars pour Santé / Blessures / Stress côté MJ et joueur.


## Ajustements v0.3.4

- Fenêtre joueur plus compacte.
- Carte Oxygène joueur réduite :
  - suppression du très grand timer central ;
  - timer replacé dans l'en-tête de carte ;
  - barre réduite ;
  - état O₂ affiché sur une seule ligne.
- Portrait joueur réduit.


## Ajouts v0.4.0 — Conditions personnalisées

Le module ajoute une nouvelle carte `Conditions`.

### MJ

Pour chaque personnage :

- bouton `+` pour créer une condition personnalisée ;
- formulaire avec nom, durée, unité et description ;
- unités disponibles : jours, heures, secondes, rounds ;
- `1 round = 10 secondes` ;
- durée `0` = condition permanente ;
- clic sur la condition : envoie sa description dans le chat ;
- bouton édition ;
- bouton suppression avec confirmation.

### Joueur

- voit ses conditions personnalisées ;
- voit le temps restant ;
- clic sur une condition : envoie sa description dans le chat.

### Stockage

Les conditions personnalisées sont créées comme de vrais Items :

```js
type: "condition"
```

Elles apparaissent donc dans la catégorie Conditions de la feuille MOSH.

Les métadonnées de durée sont stockées dans :

```js
item.flags["mothership-enhanced-condition"].customCondition
```


## Ajouts v0.4.1

- Ajout des **minutes** dans les unités de durée des conditions personnalisées.
- Lorsqu'une condition personnalisée arrive à expiration, le module envoie un message privé aux MJ connectés.
- La condition expirée est ensuite supprimée automatiquement de la feuille du personnage.


## Ajustement v0.4.2

- Les conditions personnalisées nouvellement créées utilisent maintenant l'image fournie par l'utilisateur.
- L'image est embarquée dans le module ici :

```text
modules/mothership-enhanced-condition/assets/custom-condition.png
```


## Ajouts v0.4.3 — Synchronisation des conditions de feuille

- La carte `Conditions` affiche désormais toutes les conditions présentes sur la feuille du personnage :
  - conditions créées par le module ;
  - conditions ajoutées manuellement depuis la feuille MOSH.
- Les conditions ajoutées à la main apparaissent côté MJ et côté joueur avec la mention `feuille`.
- Les conditions ajoutées à la main sont considérées comme permanentes tant qu'elles n'ont pas été éditées via le module.
- Clic sur une condition de feuille : envoie sa description dans le chat.
- Côté MJ :
  - la croix peut supprimer une condition ajoutée à la main ;
  - l'édition convertit la condition en condition gérée par le module avec durée et description.
- La condition `COURBURE` reste exclue de cette liste, car elle possède déjà sa propre carte dédiée.


## Ajouts v0.4.4 — Conditions préexistantes et durée permanente

- Ajout d'une option de durée `permanent`, sans timer.
- La fenêtre d'ajout de condition propose maintenant :
  - `Condition personnalisée` ;
  - ou une condition préexistante issue du compendium de monde `Condition(1e)`.
- Une condition issue du compendium conserve :
  - son nom ;
  - sa description ;
  - son icône ;
  - ses données système.
- COURBURE reste exclue de cette liste et continue d'être gérée par sa carte dédiée.
- Le module cherche automatiquement les compendiums d'Items dont le label ou l'identifiant contient `condition`, avec priorité naturelle pour `Condition(1e)`.


## Ajout v0.4.5 — Raccourci clavier

- Ajout d'un raccourci clavier configurable via le menu des raccourcis Foundry.
- Raccourci par défaut : `S`.
- Action : ouvrir / ramener au premier plan la fenêtre `Fonctions vitales`.
- Nom dans Foundry : `Ouvrir les fonctions vitales`.


## Ajustement v0.4.6

- Suppression de l'en-tête interne redondant dans les fenêtres MJ et joueur.
- La fenêtre conserve uniquement le titre Foundry dans la barre supérieure.


## Ajouts v0.5.0 — Survie : nourriture et eau

Nouvelle carte `Survie`, activable dans les paramètres Foundry.

### Règles gérées

- Nourriture : timer de 24h.
- Eau : timer de 24h.
- À expiration, le module cherche la condition `Affamé` dans les compendiums de conditions et l'applique automatiquement.
- Si la condition n'est pas trouvée, une condition `Affamé` minimale est créée.
- Message privé aux MJ connectés quand un timer expire.

### Interface MJ

- Affichage nourriture et eau.
- Bouton `Repas` : remet le timer nourriture à 24h.
- Bouton `Boire` : remet le timer eau à 24h.

### Interface joueur

- Affichage nourriture et eau uniquement.
- Pas de modification côté joueur.

### Stockage

Les données sont stockées sur l'acteur :

```js
actor.flags["mothership-enhanced-condition"].survival
```


## Ajouts v0.5.1 — Filtres MJ

- Ajout d'une barre de filtres en haut de la fenêtre MJ.
- Les cases permettent d'afficher/masquer localement les cartes :
  - O₂
  - Courbures
  - Conditions
  - Survie
- Ces filtres n'affectent pas les paramètres globaux du module ni la fenêtre joueur.


## Ajouts v0.6.0 — Panneau MJ docké

- Côté MJ uniquement, la fenêtre `Fonctions vitales` est maintenant dockée à gauche de Foundry.
- Le panneau prend toute la hauteur disponible.
- Le contenu défile verticalement.
- La fenêtre joueur reste une fenêtre flottante classique.
- Les filtres MJ restent en haut du panneau et utilisent un comportement `sticky`.
- La largeur du dock est fixée à 390 px pour cette première version.


## Correctif v0.6.1 — Tiroir MJ réel

La v0.6.0 essayait de transformer une fenêtre Foundry classique en panneau docké.  
La v0.6.1 remplace cette approche par un vrai tiroir DOM fixe, inspiré du fonctionnement fourni en référence :

- panneau `aside` injecté dans le `body` ;
- position `fixed` à gauche ;
- poignée verticale déployé/réduit ;
- contenu MJ rendu dans le tiroir ;
- plus de fenêtre flottante Foundry côté MJ ;
- fenêtre joueur inchangée.


## Ajustement v0.6.2 — Raccourci toggle

- Le raccourci clavier `S` fonctionne maintenant en bascule.
- Côté MJ :
  - si le tiroir est fermé/réduit, `S` l'ouvre ;
  - si le tiroir est ouvert, `S` le réduit.
- Côté joueur :
  - si la fenêtre est fermée, `S` l'ouvre ;
  - si la fenêtre est ouverte, `S` la ferme.


## Ajustement v0.6.3 — Décalage de la barre d'outils Foundry

- Quand le tray MJ est actif, le module ajoute déjà la classe `mec-vitals-tray-enabled` sur le `<body>`.
- Cette classe décale maintenant la barre d'outils gauche Foundry de `40px` :

```css
body.mec-vitals-tray-enabled #ui-left-column-1 {
  margin-left: 40px;
}
```

- Une règle de compatibilité est aussi ajoutée pour `#ui-left`.


## Correctifs v0.6.4 — Compatibilité Foundry V13

- Suppression de l'utilisation de l'ancien framework `Application` V1.
- La fenêtre joueur est maintenant une fenêtre DOM légère, déplaçable, sans hériter de `Application`.
- Le tray MJ reste un vrai panneau DOM fixe.
- Remplacement de tous les appels globaux dépréciés :

```js
renderTemplate(...)
```

par l'API Foundry V13 :

```js
foundry.applications.handlebars.renderTemplate(...)
```

Ces changements suppriment les avertissements de compatibilité Foundry V13 liés à `Application` V1 et à `renderTemplate` global.


## Ajouts v0.7.0 — Stimpack Overdose

Nouvelle carte spéciale `Stimpack`.

### Règle gérée

Quand un personnage prend plus d'un stimpak en 24h :

```text
Lancer 1d10.
Si le résultat est inférieur au nombre de doses prises dans les dernières 24h, effectuer un Death Save.
```

### Fonctionnement

- Chaque clic `+ dose` ajoute une dose à l'historique des dernières 24h.
- La gravité de la condition correspond au nombre de doses encore actives.
- Chaque dose expire individuellement après 24h.
- Quand une dose expire, la gravité diminue automatiquement.
- Quand il ne reste plus de dose, la condition est supprimée.
- À partir de la deuxième dose, le test d'overdose est lancé automatiquement.

### Stockage

Les doses sont stockées sur l'Actor :

```js
actor.flags["mothership-enhanced-condition"].stimpackOverdose.doses
```

La condition visible sur la feuille est un Item :

```js
type: "condition"
name: "STIMPAK OVERDOSE"
```


## Ajustements v0.7.1

- Ajout du filtre MJ `Drug` pour afficher/masquer la carte Stimpack.
- Libellés des filtres MJ raccourcis :
  - `Courbures` devient `Bend`
  - `Conditions` devient `Cond`
  - `Survie` devient `Srv`
  - `Stimpack` devient `Drug`
- Barre de filtres légèrement compactée.


## v0.8.0 — Mothership Warden Panel / intégration Loot

- Le titre affiché du module devient **Mothership Warden Panel**.
- L'identifiant technique du module reste `mothership-enhanced-condition` pour préserver les données déjà stockées.
- Le tray MJ reçoit deux onglets :
  - `Status` : fonctions vitales, conditions, survie, drug/stimpack.
  - `Loot` : configuration et lancement du module de loot.
- Le module `mosh-loot-roller` est intégré :
  - configuration de la table de loot ;
  - formule du nombre de jets ;
  - table d'événement ;
  - verrouillage/déverrouillage ;
  - fouille GM directe ;
  - API de compatibilité `game.moshLoot`.
- Les anciennes macros peuvent encore appeler :
  - `game.moshLoot.openGMConfig()`
  - `game.moshLoot.toggleLock()`
  - `game.moshLoot.rollGM()`
  - `game.moshLoot.rollFromConfig()`

Note : pour cette première intégration, les fenêtres de validation/révélation du loot réutilisent encore la logique du module de loot d'origine.


## Correctifs v0.8.1

- Correction de l'identifiant du module dans `module.json` :
  - `id: "mothership-warden-panel"`.
- Correction des chemins de templates et assets pour le nouveau dossier :
  - `modules/mothership-warden-panel/...`
- Ajout d'une compatibilité de lecture avec les anciens flags :
  - `mothership-enhanced-condition`
  - `mothership-oxygen-tracker` pour l'oxygène historique.
- Correction du rendu de l'onglet Loot :
  - le panneau Loot est rendu côté JS puis injecté en HTML ;
  - suppression de la dépendance à un partial Handlebars non enregistré.
- Correction du formulaire `Save` de l'onglet Loot.


## Correctifs v0.8.2

- Correction de l'erreur bloquante :
  - `Identifier 'MODULE_ID' has already been declared`.
- Suppression de la compatibilité legacy `mothership-enhanced-condition` pour repartir proprement.
- L'ID du module est uniquement :
  - `mothership-warden-panel`.
- Les chemins internes pointent uniquement vers :
  - `modules/mothership-warden-panel/`.

Note : les anciens états stockés sous `mothership-enhanced-condition` ne sont plus relus automatiquement dans cette version.


## Correctif v0.8.3

- Correction de la sauvegarde de la configuration Loot depuis le tray.
- Le panneau Loot utilise un conteneur `div` et non un vrai `<form>`, donc `FormData(...)` provoquait l'erreur :
  - `Failed to construct 'FormData': parameter 1 is not of type 'HTMLFormElement'`.
- La sauvegarde lit maintenant directement les champs du conteneur.


## Ajustement v0.8.4

- Amélioration de la lisibilité des fenêtres issues du Loot Roller.
- Typographie plus grande et moins condensée.
- Contraste renforcé sur les noms d'objets, boutons et champs.
- Réduction des effets de text-shadow qui rendaient certains textes peu lisibles.
- Les effets glitch/cryptés sont conservés, mais avec une taille minimale plus confortable.


## Correctifs v0.8.5

- Correction de la fenêtre joueur qui pouvait rester accrochée au curseur :
  - le drag utilise maintenant des événements globaux `document`;
  - arrêt du drag sur `pointerup`, `pointercancel` et perte de focus.
- Refonte du panneau Loot dans le tray :
  - suppression des menus déroulants ;
  - les tables de loot sont affichées sous forme de boutons ;
  - les tables d'événements sont affichées sous forme de boutons ;
  - clic sur un bouton = sélection + sauvegarde automatique ;
  - suppression du bouton Save ;
  - préselection de formule : `1`, `1d4`, `1d6`, `2d4`.


## Ajouts v0.8.6

- Ajout d'une section `Tables rapides` dans l'onglet Loot.
- Le MJ peut glisser-déposer une RollTable Foundry dans cette zone.
- Chaque table déposée crée un bouton au nom de la table.
- Cliquer sur le bouton lance directement la table.
- Une croix permet de retirer la table de la liste.
- Plusieurs tables peuvent être ajoutées.
- La liste est sauvegardée dans les world settings du module.


## Correctif v0.8.7

- Correction de l'erreur bloquante :
  - `ReferenceError: KEY_QUICK_TABLES is not defined`.
- Sécurisation de la lecture des tables rapides :
  - si le setting n'est pas encore initialisé, le tray s'affiche quand même avec une liste vide.


## Ajouts v0.9.0 — Onglet Rencontres

- Ajout d'un onglet `Rencontre` dans le tray MJ.
- Zone de glisser-déposer acceptant :
  - une RollTable ;
  - un dossier contenant des RollTables.
- Chaque table ajoutée apparaît dans une liste :
  - icône dé à gauche : lance directement la table ;
  - bouton central : sélectionne la table ;
  - croix à droite : supprime la table de la liste.

### Mode Gradient Descent

Bouton `Gradient Descent Mode`.

Quand il est actif :

- le module suit le temps du monde ;
- toutes les 10 minutes de temps monde, si le jeu n'est pas en pause :
  - lance `1d100` ;
  - un double déclenche une rencontre ;
  - résultat inférieur à 50 : rencontre proche ;
  - résultat supérieur à 50 : rencontre lointaine ;
  - lance ensuite la table de rencontre sélectionnée ;
  - ajoute un jet de réaction.

### Réaction de rencontre

Le module lance `1d100` :

- pair : réaction positive ;
- impair : réaction négative ;
- double : réaction amplifiée ;
- supérieur à 50 : groupe en position forte ;
- inférieur à 50 : groupe en position faible.

### Boutons manuels

- `Test manuel` : effectue un test hors timer et reset le timer.
- `Forcer rencontre` : lance directement la table sélectionnée + réaction + reset timer.
- `Reset timer` : remet le timer à 10 minutes.


## Ajustements v0.9.1 — Rencontres

- Les jets de rencontre sont maintenant envoyés uniquement au MJ dans le chat.
- Les lancers directs de tables depuis l'onglet Rencontre sont aussi envoyés uniquement au MJ.
- Quand le mode Gradient Descent déclenche une rencontre, le message indique clairement :
  - la distance : proche ou lointaine ;
  - la disposition : positive ou négative ;
  - la réaction extrême en cas de double ;
  - l'état : forte ou affaiblie, avec le rappel anglais des règles.
- La disposition positive utilise un fond bleu.
- La disposition négative utilise un fond rouge.


## Ajustements v0.9.2 — Rencontres

- Quand un test Gradient Descent ne déclenche pas de rencontre, le message n'affiche plus le jet de réaction.
- La mention `Réaction extrême` est maintenant explicitement liée au double obtenu sur le jet de réaction.


## Ajustement v0.9.3 — Rencontres

- Suppression du bloc texte `Réaction` qui répétait les informations déjà affichées dans le résumé.
- La carte affiche maintenant une seule fois :
  - distance ;
  - disposition ;
  - état ;
  - réaction extrême si le jet de réaction est un double ;
  - résultat de la table.


## Ajustements v0.9.4 — UI Loot et Rencontres

### Loot
- Suppression complète du sous-bloc `Compatibilité`.
- Remplacement du bouton `Lock/Unlock` par un toggle switch dans l'en-tête du bloc Loot.
- Le texte `Ouvert/Verrouillé` n'est plus affiché.

### Rencontres
- Remplacement du `ON/OFF` du mode Gradient Descent par un toggle switch.
- Suppression du bouton texte `Activer/Désactiver GD`, devenu redondant.


## Ajouts v0.9.5 — Options Gradient Descent

### Réaction dégradée
- Nouveau toggle switch dans l'onglet Rencontre.
- Activée pour 24 h de temps monde.
- Applique un désavantage au jet de réaction.
- Le timer restant est affiché.
- Expire automatiquement.

### Rencontres forcées
- Nouveau toggle switch dans l'onglet Rencontre.
- À l'activation, lance `1d5`.
- Les prochaines rencontres correspondantes deviennent des `Androïdes de sécurité hostiles`.
- Le nombre restant et le timer de 48 h sont affichés.
- L'option expire automatiquement après 48 h si toutes les rencontres n'ont pas été réalisées.


## Correctif v0.9.6 — Gradient Descent

- Correction de l'erreur bloquante sur les boutons `Test manuel` et `Forcer rencontre` :
  - `ReferenceError: forced is not defined`
- Le paramètre interne est maintenant correctement transmis sous la forme `forced: force`.


## Ajouts v0.9.7 — Timers personnalisés

Dans le sous-module Rencontre :

- Ajout d'une section `Timer personnalisé`.
- Création de timers synchronisés sur le temps du monde / Calendaria.
- Chaque timer possède :
  - un nom ;
  - une durée personnalisable en secondes, minutes, heures ou jours ;
  - un affichage du temps restant ;
  - une barre de progression.
- À la fin du timer :
  - un message d'alerte est envoyé uniquement au MJ ;
  - le timer reste visible comme terminé jusqu'à suppression ou relance.
- Actions disponibles :
  - créer ;
  - éditer ;
  - relancer ;
  - supprimer.


## Ajustement v0.9.8 — Icône du tiroir

- Remplacement du picto cœur de la poignée du tiroir par le logo `M` de Mothership.
- Ajout d'un asset 16×16 px :
  - `assets/mothership-m-logo-16.png`
- Ajout d'un asset 32×32 px en réserve :
  - `assets/mothership-m-logo-32.png`

16×16 px suffit pour la poignée du tiroir. Le 32×32 px est conservé pour un éventuel affichage plus net sur écrans haute densité.


## Correctif v0.9.9 — Logo du tiroir

- Correction du logo invisible dans la poignée du tiroir :
  - le logo noir était peu ou pas visible sur le fond sombre.
  - ajout d'une version blanche dédiée :
    - `assets/mothership-m-logo-white-16.png`
    - `assets/mothership-m-logo-white-32.png`
- Correction d'un remplacement trop large qui avait touché les icônes Santé (`fa-heart`) dans les panneaux.
- Le logo est maintenant explicitement placé dans le bouton `.mec-vitals-tray-handle`.


## Ajout v0.10.0 — Conditions d’environnement simples

Nouveau sous-module `environment.js`.

### Conditions disponibles par défaut

- Sans O₂
- Zero-G
- Chaleur
- Froid extrême
- Radiation
- Personnalisé

### Fonctionnement

- Les icônes apparaissent en colonne à droite du tiroir, uniquement dans l’onglet `Status`.
- Icône grisée : condition inactive.
- Icône colorée : condition active.
- Clic sur une icône : active/désactive la condition.
- Tooltip : nom + description.
- Si une condition possède un timer, le temps restant s’affiche à côté de l’icône.
- À expiration, la condition se désactive et un message est envoyé au MJ.

### Stockage

Les définitions et états sont stockés dans les settings du monde :

- `environmentDefinitions`
- `environmentState`

Cette première version reste volontairement simple : pas encore d’éditeur Foundry complet ni d’overlay canvas.


## Correctif v0.10.1 — Environnements

- Correction de l’affichage des icônes d’environnement :
  - la colonne est maintenant rendue dans le tray GM ;
  - les listeners sont branchés sur tout le tiroir, pas seulement sur le contenu principal.
- Ajout d’un menu dans les paramètres Foundry :
  - `Configure Settings > Mothership Warden Panel > Conditions d’environnement`.
- Ce menu permet de modifier :
  - visibilité ;
  - nom ;
  - icône Font Awesome ;
  - timer ;
  - description.
- Ajout d’un bouton `Ajouter personnalisé`.
- Ajout d’un bouton `Réinitialiser`.


## Ajustement v0.10.2 — Environnements de base

Les conditions d’environnement par défaut sont enrichies et remplacées par :

- Atmosphère toxique
- Atmosphère corrosive
- Sans O₂
- Zero-G
- Noir complet
- Froid extrême
- Chaleur extrême
- Radiation
- Personnalisé

Chaque environnement possède maintenant une description de rappel de règle adaptée à Mothership.
Les descriptions restent éditables dans :

`Configure Settings > Mothership Warden Panel > Conditions d’environnement`

Important : si une ancienne liste personnalisée existe déjà dans les settings du monde, utilisez le bouton `Réinitialiser` dans ce menu pour charger les nouveaux environnements par défaut.


## Ajustement v0.10.3 — Clic droit environnement

- L’infobulle des icônes d’environnement affiche maintenant uniquement le nom.
- Clic gauche : active/désactive rapidement la condition.
- Clic droit : ouvre une fenêtre de détail avec :
  - description / rappel de règle ;
  - état actuel ;
  - activation sans timer ;
  - durées rapides : 15 s, 1 min, 10 min, 1 h, 24 h ;
  - timer personnalisé avec formule, par exemple `1d5 minutes`, `2h`, `30 seconds` ;
  - bouton de désactivation.


## Correctifs v0.10.4 — Environnements

- Correction des notifications multiples à la fin d’un timer d’environnement.
  - L’état expiré est maintenant sauvegardé avant l’envoi du message chat.
  - Une protection interne empêche plusieurs rendus/hooks de notifier le même timer.
  - Le contrôle d’expiration n’est plus lancé depuis `getData()`.
- Les icônes d’environnement restent visibles même quand le tiroir principal est replié.


## Ajout v0.10.5 — Feedback visuel environnement

- Ajout d’un champ `Overlay vidéo` dans la configuration de chaque condition d’environnement.
- Le chemin peut pointer vers une vidéo `.webm`, `.mp4`, etc.
  - Exemple : `modules/mon-pack/overlays/radiation.webm`
- Quand une condition possédant une vidéo est active, la vidéo est affichée en overlay plein écran.
- Si plusieurs conditions actives ont une vidéo, la plus récemment activée est affichée.
- À chaque changement d’environnement, un message discret apparaît au centre de l’écran pendant 3 secondes.
- Le message est visible côté MJ et joueurs via la synchronisation des settings.

Note technique : l’overlay est un élément DOM plein écran `pointer-events:none`. Il est conçu comme un feedback visuel léger par-dessus le canvas. Une intégration PIXI réellement située sous tokens/tiles pourra être ajoutée plus tard si nécessaire.


## Correctif v0.10.6 — Lisibilité fenêtre environnement

- Correction de la fenêtre ouverte par clic droit sur une condition d’environnement.
- Les textes trop clairs sont maintenant forcés en teintes sombres sur fond clair.
- La description, les titres, l’état actif/inactif, les labels et les champs de formulaire sont plus lisibles.


## Ajustement v0.10.7 — Opacité des overlays vidéo

- Ajout d’un champ `Opacité overlay (%)` pour chaque condition d’environnement.
- Réglage disponible dans :
  - `Configure Settings > Mothership Warden Panel > Conditions d’environnement`
- Valeur par défaut : `70 %`, plus visible que l’ancienne valeur fixe de `34 %`.
- Valeurs acceptées : de `0` à `100`.
- Le changement d’opacité est appliqué même si la même vidéo est déjà active.
- Nettoyage du doublon interne `videoOverlay` dans les définitions par défaut.
