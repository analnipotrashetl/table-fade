// UnlockFlyIn 0.1.2
const TARGET = "SBCoverSheetPresentationManager";
const seen = {};

// Если настройка не пришла, берём значение по умолчанию
function on(key) {
  const v = pref(key);
  return v === undefined || v === null || Number(v) !== 0;
}
function num(key, fallback) {
  const v = Number(pref(key));
  return isFinite(v) && v > 0 ? v : fallback;
}
function note(key, text) {
  if (!on("debug") || seen[key] === text) return;
  seen[key] = text;
  log("UnlockFlyIn " + key + ": " + text);
}

function tune(selector, change) {
  try {
    hook(TARGET, selector, (self, orig) => {
      const v = orig();
      if (!on("enabled") || !(Number(v) > 0)) {
        note(selector, "вызван, без изменений: " + v);
        return v;
      }
      const out = change(Number(v), num("speed", 0.85), num("bounce", 1.15));
      note(selector, v + " -> " + out);
      return out;
    });
  } catch (e) {
    log("UnlockFlyIn: нет хука " + selector + ": " + e);
  }
}

const damp = (v, s, b) => (b === 1 ? v : Math.max(0.3, v / b));

if (!cls(TARGET)) {
  log("UnlockFlyIn: класс не найден");
} else {
  tune("iconFlyInTension", (v, s) => v * s * s);
  tune("iconFlyInFriction", (v, s, b) => (v * s) / b);
  tune("iconFlyInInteractiveResponseMin", (v, s) => v / s);
  tune("iconFlyInInteractiveResponseMax", (v, s) => v / s);
  tune("iconFlyInInteractiveDampingRatioMin", damp);
  tune("iconFlyInInteractiveDampingRatioMax", damp);
  log("UnlockFlyIn 0.1.2: хуки поставлены, enabled=" + pref("enabled") +
      " speed=" + pref("speed") + " bounce=" + pref("bounce"));

  // Сразу показываем настоящие настройки вылета этой версии iOS
  try {
    const manager = cls(TARGET).call("sharedInstance");
    const settings = manager && manager.call("flyInSettings");
    log("UnlockFlyIn flyInSettings: " +
        (settings ? settings.call("description") : "нет объекта"));
  } catch (e) {
    log("UnlockFlyIn: настройки прочитать не удалось: " + e);
  }
}
