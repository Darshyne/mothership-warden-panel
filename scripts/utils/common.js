export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function roundUnits(value) {
  return Math.round(Number(value || 0) * 1000) / 1000;
}

export function pct(current, max) {
  if (!max || max <= 0) return 0;
  return clamp((current ?? 0) / max, 0, 1);
}

export function fmtTime(seconds) {
  seconds = Math.max(0, Math.floor(seconds ?? 0));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;

  if (h > 0) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function normalizeName(name) {
  return String(name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase();
}

export function getRawFlag(document, scope, key) {
  // Ne pas utiliser document.getFlag(scope, key) pour un ancien module inactif :
  // Foundry V13 lance une erreur si le scope n'est pas un module actif.
  return document.flags?.[scope]?.[key];
}
