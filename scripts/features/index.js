import { OxygenFeature } from "./oxygen.js";
import { CourbureFeature } from "./courbure.js";
import { CustomConditionsFeature } from "./custom-conditions.js";
import { SurvivalFeature } from "./survival.js";
import { StimpackOverdoseFeature } from "./stimpack-overdose.js";
import { setting } from "../settings.js";

export const FEATURES = [
  OxygenFeature,
  CourbureFeature,
  CustomConditionsFeature,
  SurvivalFeature,
  StimpackOverdoseFeature
];

export function getEnabledFeatures() {
  return FEATURES.filter(feature => setting(feature.settingKey));
}

export function getFeature(id) {
  return FEATURES.find(feature => feature.id === id);
}

export function registerFeatureHooks() {
  for (const feature of FEATURES) {
    feature.registerHooks?.();
  }
}
