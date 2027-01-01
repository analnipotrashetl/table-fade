// Icon Spin: двойной тап по пустому месту главного экрана вращает иконки.
//
// Новый UITapGestureRecognizer не создаётся: в описании API нет способа
// сделать target со своим методом. Вместо этого считаем два касания по
// touchesEnded:withEvent: (вызывается раз на тап, не во время прокрутки).
// Какой из классов получает тап в iOS 27, нужно проверить по логу.

const TAP_CLASSES = ["SBIconListView", "SBIconScrollView", "SBHomeScreenView"];
const TAP_WINDOW = 350; // мс между двумя тапами
const SAME_TAP = 60;    // мс: один тап, прошедший по цепочке responder
const FPS = 60;         // если дёргается, поставить 30

let switchOn = true;
let enabled = true;
let duration = 2000;
let lastTap = 0;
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

// Тап мог прийти от иконки: такие пропускаем
function fromIcon(touches) {
  try {
    const text = String(touches.anyObject().view().description());
    return /IconView|IconImageView/.test(text);
  } catch (err) {
    log("spin: не удалось проверить цель тапа: " + err);
    return false;
  }
}

function onTap(name, touches) {
  if (!switchOn || !enabled) return;
  const now = Date.now();
  if (now - lastTap < SAME_TAP) return;
  if (fromIcon(touches)) { lastTap = 0; return; }
  log("spin: тап (" + name + ")");
  if (now - lastTap <= TAP_WINDOW) {
    lastTap = 0;
    after(0, () => {
      try { start(); } catch (err) { log("spin: ошибка старта: " + err); }
    });
  } else {
    lastTap = now;
  }
}

for (const name of TAP_CLASSES) {
  try {
    if (!cls(name)) {
      log("spin: нет класса " + name);
      continue;
    }
    log("spin: класс " + name + ", на экране: " + (views(name) || []).length);
    hook(name, "touchesEnded:withEvent:", (self, orig, touches, event) => {
      orig(touches, event);
      try { onTap(name, touches); } catch (err) { log("spin: ошибка тапа: " + err); }
    });
  } catch (err) {
    log("spin: хук " + name + " не установлен: " + err);
  }
}

onSwitch(on => {
  switchOn = on;
  if (!on) stop();
});

onPrefs(() => {
  readPrefs();
  if (!enabled) stop();
});

readPrefs();
