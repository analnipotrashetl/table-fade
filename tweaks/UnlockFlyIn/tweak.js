// UnlockFlyIn: пружина "вылета" иконок после разблокировки.
// Имена взяты из runtime-заголовков iOS 18; на iOS 27 проверяйте по логу.
// Хуки меняют только возвращаемые значения, поэтому откатывать нечего.

const TARGET = "SBCoverSheetPresentationManager";
const seen = {}; // что уже записано в лог

function num(key, fallback) {
  const v = Number(pref(key));
  return isFinite(v) && v > 0 ? v : fallback;
}

function logOnce(key, text) {
  if (!pref("debug") || seen[key] === text) return;
  seen[key] = text;
  log("UnlockFlyIn " + key + ": " + text);
}

// change(v, s, b): s = скорость, b = пружинистость
function tune(selector, change) {
  try {
    hook(TARGET, selector, (self, orig) => {
      const v = orig();
      if (!pref("enabled") || !(Number(v) > 0)) return v;
      const out = change(Number(v), num("speed", 1), num("bounce", 1));
      logOnce(selector, v + " -> " + out);
      return out;
    });
  } catch (e) {
    log("UnlockFlyIn: нет хука " + selector + ": " + e);
  }
}

// Меньше коэффициент затухания = сильнее отскок (не ниже 0.3)
const damp = (v, s, b) => (b === 1 ? v : Math.max(0.3, v / b));

if (!cls(TARGET)) {
  log("UnlockFlyIn: класс " + TARGET + " не найден");
} else {
  // Пружина tension/friction (обычная разблокировка)
  tune("iconFlyInTension", (v, s) => v * s * s);
  tune("iconFlyInFriction", (v, s, b) => (v * s) / b);

  // Пружина response/damping (интерактивный свайп)
  tune("iconFlyInInteractiveResponseMin", (v, s) => v / s);
  tune("iconFlyInInteractiveResponseMax", (v, s) => v / s);
  tune("iconFlyInInteractiveDampingRatioMin", damp);
  tune("iconFlyInInteractiveDampingRatioMax", damp);

  // Диагностика: описание объекта настроек (ничего не меняет)
  try {
    hook(TARGET, "flyInSettings", (self, orig) => {
      const settings = orig();
      if (settings && pref("debug") && !seen.dump) {
        seen.dump = true;
        log("UnlockFlyIn flyInSettings: " + settings.call("description"));
      }
      return settings;
    });
  } catch (e) {
    log("UnlockFlyIn: нет хука flyInSettings: " + e);
  }
}
