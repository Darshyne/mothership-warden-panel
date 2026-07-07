function valueAt(obj, path, fallback = 0) {
  return foundry.utils.getProperty(obj, path) ?? fallback;
}

function getData(actor) {
  const healthCurrent = Number(valueAt(actor, "system.health.value", 0));
  const healthMax = Number(valueAt(actor, "system.health.max", 0));

  const woundsCurrent = Number(valueAt(actor, "system.hits.value", 0));
  const woundsMax = Number(valueAt(actor, "system.hits.max", 0));

  const stressCurrent = Number(valueAt(actor, "system.other.stress.value", 0));

  return {
    health: {
      current: healthCurrent,
      max: healthMax,
      critical: healthCurrent <= 0
    },
    wounds: {
      current: woundsCurrent,
      max: woundsMax,
      critical: woundsMax > 0 && woundsCurrent >= woundsMax
    },
    stress: {
      current: stressCurrent,
      critical: stressCurrent >= 20
    }
  };
}

async function adjust(actor, stat, delta) {
  if (!actor) return;

  const d = Number(delta) || 0;
  if (!d) return;

  if (stat === "health") {
    const current = Number(valueAt(actor, "system.health.value", 0));
    const max = Number(valueAt(actor, "system.health.max", 0));
    const next = Math.max(0, Math.min(max || Infinity, current + d));
    await actor.update({ "system.health.value": next });
    return;
  }

  if (stat === "wounds") {
    const current = Number(valueAt(actor, "system.hits.value", 0));
    const max = Number(valueAt(actor, "system.hits.max", 0));
    const next = Math.max(0, Math.min(max || Infinity, current + d));
    await actor.update({ "system.hits.value": next });
    return;
  }

  if (stat === "stress") {
    const current = Number(valueAt(actor, "system.other.stress.value", 0));
    const max = Number(valueAt(actor, "system.other.stress.max", 20));
    const next = Math.max(0, Math.min(max || 20, current + d));
    await actor.update({ "system.other.stress.value": next });
    return;
  }

  ui.notifications.warn(`Stat vitale inconnue : ${stat}`);
}

export const VitalsFeature = {
  id: "vitals",
  label: "Valeurs vitales",
  getData,
  actions: {
    adjust
  }
};
