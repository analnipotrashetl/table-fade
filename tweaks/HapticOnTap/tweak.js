// Haptik on Tap Lite для jinsb. На устройстве не проверялся.
//
// touchesEnded:withEvent: не перехватывается намеренно: такой хук на
// SBIconListView ронял SpringBoard. didAddIconView: не связан с тапом.
// Вместо них setHighlighted: на SBIconView (аргумент BOOL). Он срабатывает
// при НАЖАТИИ, поэтому отклик возможен и при долгом удержании или начале
// свайпа. Есть ли метод в iOS 27, покажет лог.
//
// Настройки: enabled (switch, true), style (choice: light/medium/heavy).
// Создание объекта через alloc из jinsb не подтверждено: смотрите лог.
// При выключенном System Haptics в настройках iOS вибрации не будет.

const STYLES = { light: 0, medium: 1, heavy: 2, 0: 0, 1: 1, 2: 2 };
const MIN_GAP = 80; // мс: защита от повторных вызовов

let switchOn = true;
let enabled = true;
let style = 0;
let generator = null;
let last = 0;

function readPrefs() {
  const e = pref("enabled");
  enabled = !(e === false || e === 0 || e === "0");
  const value = STYLES[pref("style")];
  const next = value === undefined ? 0 : value;
  if (next !== style) generator = null;
  style = next;
}

function getGenerator() {
  if (generator) return generator;
  const Generator = cls("UIImpactFeedbackGenerator");
  if (!Generator) throw new Error("нет класса UIImpactFeedbackGenerator");
  generator = Generator.alloc().initWithStyle_(style);
  if (!generator) throw new Error("initWithStyle: вернул null");
  log("haptic: init, style=" + style);
  return generator;
}

function feedback() {
  try {
    if (!switchOn || !enabled) return;
    const g = getGenerator();
    try {
      g.prepare();
    } catch (err) {
      log("haptic: prepare не сработал: " + err);
    }
    try {
      g.impactOccurred();
    } catch (err) {
      log("haptic: impactOccurred не сработал: " + err);
      g.impactOccurredWithIntensity_([0.5, 0.75, 1][style]);
    }
    // классового +impactOccurred у UIKit нет, поэтому его не пробуем
    log("haptic: tap");
  } catch (err) {
    generator = null;
    log("haptic: feedback failed: " + err);
  }
}

try {
  readPrefs();
  if (cls("SBIconView")) {
    hook("SBIconView", "setHighlighted:", (self, orig, highlighted) => {
      orig(highlighted);
      try {
        if (!highlighted || !switchOn || !enabled) return;
        const now = Date.now();
        if (now - last < MIN_GAP) return;
        last = now;
        after(0, feedback); // работу выносим из хука
      } catch (err) {
        log("haptic: feedback failed: " + err);
      }
    });
    log("haptic: init, хук setHighlighted: запрошен");
  } else {
    log("haptic: feedback failed: нет класса SBIconView");
  }
} catch (err) {
  log("haptic: feedback failed: " + err);
}

onSwitch(on => {
  switchOn = on;
  if (!on) generator = null;
});

onPrefs(() => {
  try {
    readPrefs();
  } catch (err) {
    log("haptic: feedback failed: " + err);
  }
});
