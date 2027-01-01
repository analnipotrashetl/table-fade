// Cask 2 Lite (только Fade) для jinsb
//
// ВАЖНО: действует только на UITableView внутри SpringBoard.
// В Настройках, Safari и других приложениях эффекта НЕ будет.
//
// Настройки: enabled (bool), duration (100–1250 мс).
// Требуется проверка в реальной среде: description(), window(),
// visibleCells(), alpha(). В справочнике jinsb они не описаны.

const MIN_DURATION = 100;
const MAX_DURATION = 1250;
const DEFAULT_DURATION = 333;
const FRAME = 1 / 60;

let switchOn = true;
let enabled = true;
let duration = DEFAULT_DURATION;

const queue = new Map();   // таблицы, ожидающие обработки
const visible = new Map(); // ключ таблицы -> Set ключей видимых ячеек
const anims = new Map();   // ключ ячейки -> { cell, alpha, start, duration }
let scheduled = false;
let stopTicker = null;

const isActive = () => switchOn && enabled;

// Ключ: адрес объекта из description (остальной текст меняется вместе
// с frame и alpha). Требуется проверка в реальной среде.
function keyOf(obj) {
  const text = String(obj.description());
  const match = text.match(/0x[0-9a-fA-F]+/);
  return match ? match[0] : text;
}

function toArray(list) {
  if (!list) return [];
  // Требуется проверка в реальной среде: JS-массив или NSArray
  if (Array.isArray(list)) return list;
  const out = [];
  const n = list.count();
  for (let i = 0; i < n; i++) out.push(list.objectAtIndex_(i));
  return out;
}

function readPrefs() {
  const e = pref("enabled");
  enabled = e === undefined || e === null ? true : !(e === false || e === 0 || e === "0");
  const d = Number(pref("duration"));
  // Нет значения или 0: берём стандартное, иначе ограничиваем диапазон
  duration = d > 0
    ? Math.min(MAX_DURATION, Math.max(MIN_DURATION, Math.round(d)))
    : DEFAULT_DURATION;
}

// ---------- Анимация: один общий таймер вместо блоков ----------

function stopAnimation() {
  if (stopTicker) stopTicker();
  stopTicker = null;
}

function tick() {
  const now = Date.now();
  for (const [key, a] of anims) {
    const t = Math.min(1, (now - a.start) / a.duration);
    const eased = 1 - (1 - t) * (1 - t); // ease-out
    try {
      a.cell.setAlpha_(a.alpha * eased);
    } catch (err) {
      log("cask: ячейка недоступна: " + err);
      anims.delete(key);
      continue;
    }
    if (t >= 1) anims.delete(key);
  }
  // Без активных анимаций таймер не нужен
  if (anims.size === 0) stopAnimation();
}

function fadeIn(cell, key) {
  const running = anims.get(key);
  // При повторном запуске сохраняем исходную alpha, а не промежуточную
  const alpha = running ? running.alpha : cell.alpha();
  if (alpha <= 0) return; // прозрачную изначально ячейку не трогаем
  anims.set(key, { cell, alpha, start: Date.now(), duration });
  cell.setAlpha_(0);
  if (!stopTicker) stopTicker = every(FRAME, tick);
}

// ---------- Поиск появившихся ячеек ----------

function processTable(table, tableKey) {
  if (!table.window()) {
    visible.delete(tableKey);
    return;
  }
  const before = visible.get(tableKey) || new Set();
  const now = new Set();
  for (const cell of toArray(table.visibleCells())) {
    const key = keyOf(cell);
    now.add(key);
    // Анимируем только те, которых не было в прошлом проходе
    if (!before.has(key)) fadeIn(cell, key);
  }
  visible.set(tableKey, now);
}

function flush() {
  scheduled = false;
  const batch = Array.from(queue);
  queue.clear();
  if (!isActive()) return;
  for (const [key, table] of batch) {
    try {
      processTable(table, key);
    } catch (err) {
      log("cask: ошибка обработки таблицы: " + err);
    }
  }
}

// Вызовы за один проход run loop объединяются в один after
function enqueue(table) {
  queue.set(keyOf(table), table);
  if (scheduled) return;
  scheduled = true;
  after(0, flush);
}

// ---------- Включение и выключение ----------

function restore() {
  stopAnimation();
  for (const a of anims.values()) {
    try {
      a.cell.setAlpha_(a.alpha);
    } catch (err) {
      log("cask: не удалось восстановить alpha: " + err);
    }
  }
  anims.clear();
  queue.clear();
  visible.clear();
}

// Повторное применение к уже открытым таблицам
function scan() {
  after(0, () => {
    if (!isActive()) return;
    const tables = toArray(views("UITableView"));
    log("cask: таблиц в SpringBoard: " + tables.length);
    for (const table of tables) enqueue(table);
  });
}

// ---------- Хуки ----------

if (cls("UITableView")) {
  // layoutSubviews при прокрутке может вызываться каждый кадр,
  // поэтому в самом хуке только ставим таблицу в очередь
  hook("UITableView", "layoutSubviews", (self, orig, ...args) => {
    orig(...args);
    try {
      if (isActive()) enqueue(self);
    } catch (err) {
      log("cask: layoutSubviews: " + err);
    }
  });

  // Уход из окна и возврат: забываем ячейки, чтобы анимировать их снова
  hook("UITableView", "didMoveToWindow", (self, orig, ...args) => {
    orig(...args);
    if (!isActive()) return;
    try {
      visible.delete(keyOf(self));
      enqueue(self);
    } catch (err) {
      log("cask: didMoveToWindow: " + err);
    }
  });
} else {
  log("cask: класс UITableView не найден");
}

onSwitch(on => {
  switchOn = on;
  if (on) {
    readPrefs();
    scan();
  } else {
    restore();
  }
});

onPrefs(() => {
  const wasActive = isActive();
  readPrefs();
  if (!isActive()) restore();
  else if (!wasActive) scan();
});

readPrefs();
scan();
