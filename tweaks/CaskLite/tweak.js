// Icon Spin 1.0.1: вращение иконок главного экрана без хуков.
//
// Двойной тап убран: хук touchesEnded:withEvent: ронял SpringBoard.
// Запуск: переключите настройку «Крутить» (или выключите и включите
// твик), затем за 4 секунды перейдите на главный экран.
// jinsb должен оставаться запущенным в фоне.

const DELAY = 4; // секунды, чтобы успеть выйти на главный экран
const FPS = 30;  // сообщения идут по каждой иконке, 30 кадров легче

let switchOn = true;
let enabled = true;
let duration = 2000;
let pending = false;
let lastTrigger;
let stopTicker = null;
let icons = [];         // { view, original, layerMode }

function readPrefs() {
  const e = pref("enabled");
  enabled = !(e === false || e === 0 || e === "0");
  const d = Number(pref("duration"));
  duration = d > 0 ? Math.min(5000, Math.max(500, d)) : 2000;
}

// transform читаем сообщением; если пришёл не массив из 6 чисел,
// считаем исходным единичный
function readTransform(view) {
  try {
    const t = view.transform();
    if (Array.isArray(t) && t.length === 6) return t.slice();
    log("spin: transform не массив: " + typeof t);
  } catch (err) {
    log("spin: transform() не работает: " + err);
  }
  return [1, 0, 0, 1, 0, 0];
}

function apply(icon, angle) {
  if (!icon.layerMode) {
    try {
      const c = Math.cos(angle), s = Math.sin(angle);
      const [a, b, cc, d, tx, ty] = icon.original;
      // поворот, умноженный на исходную матрицу
      icon.view.setTransform_([c * a + s * cc, c * b + s * d,
                               c * cc - s * a, c * d - s * b, tx, ty]);
      return;
    } catch (err) {
      log("spin: setTransform_ не работает: " + err);
      icon.layerMode = true;
    }
  }
  icon.view.layer().setValue_forKeyPath_(angle, "transform.rotation.z");
}

function stop() {
  if (!stopTicker) return;
  stopTicker();
  stopTicker = null;
  for (const icon of icons) {
    try {
      if (icon.layerMode) apply(icon, 0);
      else icon.view.setTransform_(icon.original);
    } catch (err) {
      log("spin: не удалось восстановить: " + err);
    }
  }
  icons = [];
  log("spin: стоп");
}

function start() {
  if (stopTicker) return; // уже вращаются
  const all = views("SBIconView") || [];
  icons = [];
  for (const view of all) {
    try {
      if (!view.window()) continue;
    } catch (err) {
      log("spin: window() не работает: " + err);
    }
    icons.push({ view, original: readTransform(view), layerMode: false });
  }
  log("spin: найдено иконок: " + icons.length);
  if (!icons.length) return;

  log("spin: старт");
  const begin = Date.now();
  const total = duration;
  const turns = Math.max(1, Math.round(total / 1000));
  let checked = false;

  stopTicker = every(1 / FPS, () => {
    const t = Math.min(1, (Date.now() - begin) / total);
    if (t >= 1) return stop();
    // целое число оборотов с плавным разгоном и торможением
    const eased = t * t * (3 - 2 * t);
    const angle = 2 * Math.PI * turns * eased;
    for (const icon of icons) {
      try {
        apply(icon, angle);
      } catch (err) {
        log("spin: ошибка вращения: " + err);
        return stop();
      }
    }
    if (!checked && t > 0.2) {
      checked = true;
      log("spin: проверка transform: " + JSON.stringify(readTransform(icons[0].view)));
    }
  });
}

// Отложенный запуск; повторные переключения не накапливаются
function schedule() {
  if (pending) return;
  pending = true;
  log("spin: запуск через " + DELAY + " с");
  after(DELAY, () => {
    pending = false;
    if (!switchOn || !enabled) return;
    try { start(); } catch (err) { log("spin: ошибка старта: " + err); }
  });
}

onSwitch(on => {
  switchOn = on;
  if (on) schedule();
  else stop();
});

onPrefs(() => {
  readPrefs();
  if (!enabled) stop();
  const trigger = String(pref("spin"));
  if (trigger !== lastTrigger) {
    lastTrigger = trigger;
    if (switchOn && enabled) schedule();
  }
});

readPrefs();
lastTrigger = String(pref("spin"));
log("spin: готов");
