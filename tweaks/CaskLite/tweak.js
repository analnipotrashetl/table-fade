// Icon Spin 1.0.2: автоспин по таймеру. Хуков нет.

const FRAME = 1 / 60; // если дёргается, поставить 1 / 30

let switchOn = true;
let enabled = true;
let duration = 2000;
let interval = 5000;
let generation = 0;   // отменяет уже поставленный after
let stopSpin = null;  // стоп-функция анимации
let stopRepeat = null; // стоп-функция интервала
let icons = [];       // { view, original }

function clamp(value, min, max, fallback) {
  const n = Number(value);
  return n > 0 ? Math.min(max, Math.max(min, n)) : fallback;
}

function readPrefs() {
  const e = pref("enabled");
  enabled = !(e === false || e === 0 || e === "0");
  duration = clamp(pref("duration"), 500, 5000, 2000);
  interval = clamp(pref("interval"), 3000, 10000, 5000);
}

// Не массив из 6 чисел или ошибка: считаем transform единичным
function readTransform(view) {
  try {
    const t = view.transform();
    if (Array.isArray(t) && t.length === 6) return t.slice();
    log("spin: transform не массив");
  } catch (err) {
    log("spin: transform не прочитан: " + err);
  }
  return [1, 0, 0, 1, 0, 0];
}

function finish() {
  if (!stopSpin) return;
  try { stopSpin(); } catch (err) { log("spin: таймер: " + err); }
  stopSpin = null;
  for (const icon of icons) {
    try {
      icon.view.setTransform_(icon.original);
    } catch (err) {
      log("spin: не восстановлено: " + err);
    }
  }
  icons = [];
  log("spin: стоп");
}

function spin() {
  try {
    // пока идёт прошлое вращение, новое не начинаем
    if (!switchOn || !enabled || stopSpin) return;
    icons = (views("SBIconView") || []).map(view => ({ view, original: readTransform(view) }));
    log("spin: найдено иконок: " + icons.length);
    if (!icons.length) return;

    const begin = Date.now();
    const total = duration;
    const turns = Math.max(1, Math.round(total / 1000));
    log("spin: старт");

    stopSpin = every(FRAME, () => {
      try {
        const t = Math.min(1, (Date.now() - begin) / total);
        if (t >= 1) return finish();
        const angle = 2 * Math.PI * turns * t * t * (3 - 2 * t);
        const c = Math.cos(angle), s = Math.sin(angle);
        for (const { view, original } of icons) {
          const [a, b, cc, d, tx, ty] = original;
          view.setTransform_([c * a + s * cc, c * b + s * d,
                              c * cc - s * a, c * d - s * b, tx, ty]);
        }
      } catch (err) {
        log("spin: ошибка кадра: " + err);
        finish();
      }
    });
  } catch (err) {
    log("spin: ошибка старта: " + err);
  }
}

function cancel() {
  generation++;
  if (stopRepeat) stopRepeat();
  stopRepeat = null;
  finish();
}

// Первый запуск через 3 с, дальше каждые interval мс
function schedule() {
  try {
    cancel();
    if (!switchOn || !enabled) return;
    const mine = generation;
    after(3, () => {
      if (mine !== generation) return;
      spin();
      stopRepeat = every(interval / 1000, spin);
    });
    log("spin: расписание, интервал " + interval + " мс");
  } catch (err) {
    log("spin: ошибка расписания: " + err);
  }
}

onSwitch(on => {
  try {
    switchOn = on;
    if (on) schedule();
    else cancel();
  } catch (err) {
    log("spin: onSwitch: " + err);
  }
});

onPrefs(() => {
  try {
    readPrefs();
    schedule();
  } catch (err) {
    log("spin: onPrefs: " + err);
  }
});

try {
  readPrefs();
  schedule();
} catch (err) {
  log("spin: ошибка запуска: " + err);
}
