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
// ---------- Диагностика и доступ к свойствам ----------

// Лимит строк, чтобы прокрутка не забила лог
let logBudget = 200;
function debug(msg) {
  if (logBudget <= 0) return;
  logBudget--;
  log(msg);
  if (logBudget === 0) log("cask: лимит отладочного лога исчерпан");
}

// Сначала обычный вызов, при ошибке или пустом ответе valueForKey:
function read(obj, name) {
  try {
    const v = obj[name]();
    if (v !== undefined) return v;
  } catch (err) {
    debug("cask: " + name + "() не работает: " + err);
  }
  try {
    return obj.valueForKey_(name);
  } catch (err) {
    debug("cask: valueForKey " + name + " не работает: " + err);
  }
  return undefined;
}

function setAlpha(obj, value) {
  try {
    obj.setAlpha_(value);
  } catch (err) {
    debug("cask: setAlpha_ не работает: " + err);
    obj.setValue_forKey_(value, "alpha");
  }
}

// Адрес из description или String(obj); null, если адреса нет
function keyOf(obj) {
  let text = String(read(obj, "description"));
  let match = text.match(/0x[0-9a-fA-F]+/);
  if (!match) {
    try {
      text = String(obj);
      match = text.match(/0x[0-9a-fA-F]+/);
    } catch (err) {
      debug("cask: String(obj) не работает: " + err);
    }
  }
  if (match) return match[0];
  debug("cask: нет адреса, description=" + text);
  return null;
}

function toArray(list) {
  if (!list) return [];
  if (Array.isArray(list)) return list;
  const n = Number(read(list, "count"));
  if (!(n >= 0)) {
    debug("cask: неизвестный тип списка: " + typeof list);
    return [];
  }
  const out = [];
  for (let i = 0; i < n; i++) out.push(list.objectAtIndex_(i));
  return out;
}

function readPrefs() {
  const e = pref("enabled");
  enabled = e === undefined || e === null ? true : !(e === false || e === 0 || e === "0");
  const d = Number(pref("duration"));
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
      setAlpha(a.cell, a.alpha * eased);
      if (t >= 1) debug("cask: готово " + key + " alpha=" + read(a.cell, "alpha"));
    } catch (err) {
      log("cask: ячейка недоступна: " + err);
      anims.delete(key);
      continue;
    }
    if (t >= 1) anims.delete(key);
  }
  if (anims.size === 0) stopAnimation();
}

function fadeIn(cell, key) {
  const running = anims.get(key);
  let alpha = running ? running.alpha : Number(read(cell, "alpha"));
  debug("cask: alpha до анимации=" + alpha);
  if (!Number.isFinite(alpha)) alpha = 1; // прочитать не удалось
  if (alpha <= 0) {
    debug("cask: пропуск, alpha=0 " + key);
    return;
  }
  debug("cask: fadeIn " + key);
  anims.set(key, { cell, alpha, start: Date.now(), duration });
  setAlpha(cell, 0);
  // Проверка записи: здесь должно быть 0
  debug("cask: после записи alpha=" + read(cell, "alpha"));
  if (!stopTicker) stopTicker = every(FRAME, tick);
}

// ---------- Поиск появившихся ячеек ----------

function processTable(table, tableKey) {
  const inWindow = !!read(table, "window");
  debug("cask: processTable window=" + inWindow);
  if (!inWindow) {
    visible.delete(tableKey);
    return;
  }
  const cells = toArray(read(table, "visibleCells"));
  debug("cask: visibleCells count=" + cells.length);
  debug("cask: таблица hidden=" + read(table, "isHidden") +
        " alpha=" + read(table, "alpha") + " " + read(table, "description"));

  // Объект можно брать ключом, только если обёртка не меняется
  let again = null;
  const before = visible.get(tableKey) || new Set();
  const now = new Set();
  cells.forEach((cell, i) => {
    let key = keyOf(cell);
    if (key === null) {
      again = again || toArray(read(table, "visibleCells"));
      if (again[i] !== cell) {
        debug("cask: нет устойчивого ключа, ячейка пропущена");
        return;
      }
      key = cell;
    }
    debug("cask: cell key=" + String(typeof key === "string" ? key : "объект"));
    now.add(key);
    if (!before.has(key)) fadeIn(cell, key);
  });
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
  const key = keyOf(table);
  if (key === null) return;
  queue.set(key, table);
  if (scheduled) return;
  scheduled = true;
  after(0, flush);
}

// ---------- Включение и выключение ----------

function restore() {
  stopAnimation();
  for (const a of anims.values()) {
    try {
      setAlpha(a.cell, a.alpha);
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
