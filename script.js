/* ===== Hz / dB — график по точкам из таблицы ===== */

const tableBody = document.getElementById('tableBody');
const addRowBtn = document.getElementById('addRow');
const clearCol2Btn = document.getElementById('clearCol2');
const buildBtn = document.getElementById('build');
const clearBtn = document.getElementById('clearAll');
const swapCheckbox = document.getElementById('swapAxes');
const errorBox = document.getElementById('error');
const chartCard = document.getElementById('chartCard');
const downloadBtn = document.getElementById('download');
const noteInput = document.getElementById('chartNote');
const limX1 = document.getElementById('limX1');
const limX2 = document.getElementById('limX2');
const limY1 = document.getElementById('limY1');
const limY2 = document.getElementById('limY2');
const limApplyBtn = document.getElementById('limApply');
const limResetBtn = document.getElementById('limReset');
const limErrorBox = document.getElementById('limError');
const limXName = document.getElementById('limXName');
const limYName = document.getElementById('limYName');
const root = document.documentElement;
const name1Input = document.getElementById('name1');
const name2Input = document.getElementById('name2');
const axis1Hint = document.getElementById('axis1');
const axis2Hint = document.getElementById('axis2');
const title1 = document.getElementById('title1');
const title2 = document.getElementById('title2');

let chart = null;
let rowCounter = 0;

// наложенные графики из кабинета: {rows, note, color} — рисуются поверх текущего
let overlays = [];

// палитра наложений (базовая линия графика — фирменная синяя)
const OVERLAY_COLORS = ['#dc2626', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#db2777', '#65a30d', '#ea580c'];

/* ---------- Названия колонок и оси ---------- */

const DEFAULT_NAME1 = 'Hz';
const DEFAULT_NAME2 = 'dB';

// текущие названия колонок (с фолбэком на Hz/dB, если поле пустое)
function colNames() {
  return [
    name1Input.value.trim() || DEFAULT_NAME1,
    name2Input.value.trim() || DEFAULT_NAME2
  ];
}

// подписи «(ось X)»/«(ось Y)» в шапке + подписи в автозаполнении + плейсхолдеры
// по умолчанию первая колонка -> ось X, вторая -> ось Y
function updateAxisLabels() {
  const swapped = swapCheckbox.checked;
  const n = colNames();

  axis1Hint.textContent = swapped ? '(ось Y)' : '(ось X)';
  axis2Hint.textContent = swapped ? '(ось X)' : '(ось Y)';

  // заголовок сайта повторяет названия колонок
  title1.textContent = n[0];
  title2.textContent = n[1];
  document.title = `${n[0]} / ${n[1]} — построение графика`;

  // подписи в автозаполнении
  af1Name.textContent = `${n[0]} (${swapped ? 'Y' : 'X'})`;

  document.querySelectorAll('.val-hz').forEach(i => { i.placeholder = n[0]; });
  document.querySelectorAll('.val-db').forEach(i => { i.placeholder = n[1]; });

  clearCol2Btn.textContent = `Очистить ${n[1]}`;

  // подписи осей в блоке «Пределы осей» (учитывают swap)
  limXName.textContent = swapped ? n[1] : n[0];
  limYName.textContent = swapped ? n[0] : n[1];
}

/* ---------- Тема ---------- */

function isDark() { return root.getAttribute('data-theme') === 'dark'; }

function chartTheme() {
  const dark = isDark();
  return {
    grid: dark ? '#262930' : '#f0f1f4',
    tick: dark ? '#9aa0aa' : '#6b7078',
    title: dark ? '#e8eaee' : '#17181a',
    pointBg: dark ? '#171a20' : '#ffffff',
    fill: dark ? 'rgba(91, 140, 247, 0.12)' : 'rgba(37, 99, 235, 0.08)'
  };
}

/* ---------- Строки таблицы ---------- */

function addRow() {
  rowCounter++;
  const tr = document.createElement('tr');

  tr.innerHTML = `
    <td class="num">${rowCounter}</td>
    <td><input type="number" step="any" placeholder="${colNames()[0]}" class="val-hz"></td>
    <td><input type="number" step="any" placeholder="${colNames()[1]}" class="val-db"></td>
    <td><button class="btn btn-del" title="Удалить строку" type="button">✕</button></td>
  `;

  tr.querySelector('.btn-del').addEventListener('click', () => {
    tr.remove();
    renumber();
    if (!tableBody.rows.length) addRow();
  });

  tableBody.appendChild(tr);
}

function renumber() {
  [...tableBody.rows].forEach((row, i) => {
    row.querySelector('.num').textContent = i + 1;
  });
}

function clearTable() {
  tableBody.innerHTML = '';
  rowCounter = 0;
  addRow();
  hideError();
  overlays = [];
  chartCard.hidden = true;
  if (chart) { chart.destroy(); chart = null; }
}

/* ---------- Сбор и проверка данных ---------- */

function collectData() {
  hideError();
  const points = [];

  [...tableBody.rows].forEach((row) => {
    const hzInput = row.querySelector('.val-hz');
    const dbInput = row.querySelector('.val-db');
    hzInput.classList.remove('invalid');
    dbInput.classList.remove('invalid');

    const hzRaw = hzInput.value.trim();
    const dbRaw = dbInput.value.trim();

    // пустая строка целиком — пропускаем
    if (hzRaw === '' && dbRaw === '') return;

    const hz = Number(hzRaw);
    const db = Number(dbRaw);

    if (hzRaw === '' || dbRaw === '' || !Number.isFinite(hz) || !Number.isFinite(db)) {
      if (hzRaw === '' || !Number.isFinite(hz)) hzInput.classList.add('invalid');
      if (dbRaw === '' || !Number.isFinite(db)) dbInput.classList.add('invalid');
      return;
    }

    points.push({ hz, db });
  });

  if (document.querySelector('td input.invalid')) {
    showError('Проверьте выделенные поля: значения должны быть числами.');
    return null;
  }

  if (points.length < 2) {
    showError('Нужно минимум 2 заполненные точки, чтобы построить график.');
    return null;
  }

  return points;
}

function showError(msg) { errorBox.textContent = msg; errorBox.hidden = false; }
function hideError() { errorBox.hidden = true; }

/* ---------- Пределы осей ---------- */

// читает поля пределов; пустое или нечисловое поле -> null (авто)
function getAxisLimits() {
  const val = (el) => {
    const raw = el.value.trim();
    if (raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  };
  return { x1: val(limX1), x2: val(limX2), y1: val(limY1), y2: val(limY2) };
}

function showLimError(msg) { limErrorBox.textContent = msg; limErrorBox.hidden = false; }
function hideLimError() { limErrorBox.hidden = true; }

function applyLimits() {
  const bad = [limX1, limX2, limY1, limY2]
    .find(el => el.value.trim() !== '' && !Number.isFinite(Number(el.value.trim())));
  if (bad) { showLimError('Пределы должны быть числами.'); return; }

  const l = getAxisLimits();
  if (l.x1 !== null && l.x2 !== null && l.x1 >= l.x2) { showLimError('Минимум оси X должен быть меньше максимума.'); return; }
  if (l.y1 !== null && l.y2 !== null && l.y1 >= l.y2) { showLimError('Минимум оси Y должен быть меньше максимума.'); return; }

  hideLimError();
  if (chart) buildChart();
}

function resetLimits() {
  [limX1, limX2, limY1, limY2].forEach(el => { el.value = ''; });
  hideLimError();
  if (chart) buildChart();
}

/* ---------- Построение графика ---------- */

function buildChart() {
  const points = collectData();
  if (!points) return;

  // по умолчанию: первая колонка -> ось X, вторая -> ось Y
  const swapped = swapCheckbox.checked;
  const n = colNames();
  const pts = points
    .map(p => swapped ? { x: p.db, y: p.hz } : { x: p.hz, y: p.db })
    .sort((a, b) => a.x - b.x);

  const xLabel = swapped ? n[1] : n[0];
  const yLabel = swapped ? n[0] : n[1];

  // пользовательские пределы осей: всё, что за ними — обрезается (Chart.js клипует отрисовку)
  const lim = getAxisLimits();
  if ((lim.x1 !== null && lim.x2 !== null && lim.x1 >= lim.x2) ||
      (lim.y1 !== null && lim.y2 !== null && lim.y1 >= lim.y2)) {
    // поля заполнены неправильно, но «Применить» не нажато — рисуем авто
    lim.x1 = lim.x2 = lim.y1 = lim.y2 = null;
  }

  chartCard.hidden = false;

  if (chart) chart.destroy();

  const t = chartTheme();
  Chart.defaults.color = t.tick;

  // при наложении заливку убираем — несколько полупрозрачных областей сливаются в кашу
  const hasOverlay = overlays.length > 0;
  const baseColor = isDark() ? '#5b8cf7' : '#2563eb';

  const datasets = [{
    label: noteInput.value.trim() || `${yLabel} / ${xLabel}`,
    data: pts,
    borderColor: baseColor,
    backgroundColor: hasOverlay ? 'transparent' : t.fill,
    fill: !hasOverlay,
    tension: 0.3,
    pointRadius: 5,
    pointHoverRadius: 7,
    pointBackgroundColor: t.pointBg,
    pointBorderColor: baseColor,
    pointBorderWidth: 2,
  }];

  // наложенные графики: те же координаты (учитывают «Поменять оси») и пределы осей
  overlays.forEach((o) => {
    const oPts = o.rows
      .map(r => swapped ? { x: r.b, y: r.a } : { x: r.a, y: r.b })
      .sort((a, b) => a.x - b.x);
    datasets.push({
      label: o.note || 'График',
      data: oPts,
      borderColor: o.color,
      backgroundColor: 'transparent',
      fill: false,
      tension: 0.3,
      pointRadius: 4,
      pointHoverRadius: 6,
      pointBackgroundColor: o.color,
      pointBorderColor: o.color,
      pointBorderWidth: 2,
    });
  });

  chart = new Chart(document.getElementById('chart'), {
    type: 'line',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'nearest', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${xLabel}: ${fmt(ctx.parsed.x)}, ${yLabel}: ${fmt(ctx.parsed.y)}`
          }
        }
      },
      scales: {
        // ВАЖНО: явно числовые оси — иначе ось X «категорийная»
        // и точки теряют координаты (уезжают в 0)
        x: {
          type: 'linear',
          min: lim.x1 ?? undefined,
          max: lim.x2 ?? undefined,
          title: { display: true, text: xLabel, color: t.title },
          grid: { color: t.grid },
          ticks: { color: t.tick }
        },
        y: {
          type: 'linear',
          min: lim.y1 ?? undefined,
          max: lim.y2 ?? undefined,
          title: { display: true, text: yLabel, color: t.title },
          grid: { color: t.grid },
          ticks: { color: t.tick }
        }
      }
    }
  });

  renderLegend();

  chartCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function fmt(n) {
  return Number.isInteger(n) ? n : Number(n).toFixed(2);
}

/* ---------- Легенда наложений (справа от графика) ---------- */

// пункты: цветной квадратик + заметка; у наложений есть крестик «убрать»
function renderLegend() {
  const box = document.getElementById('chartLegend');
  box.innerHTML = '';
  if (!overlays.length) { box.hidden = true; return; }
  box.hidden = false;

  const mkItem = (color, note, overlayIdx) => {
    const item = document.createElement('div');
    item.className = 'legend-item';

    const sw = document.createElement('span');
    sw.className = 'legend-swatch';
    sw.style.background = color;

    const txt = document.createElement('span');
    txt.className = 'legend-text';
    txt.textContent = note || 'без заметки';

    item.appendChild(sw);
    item.appendChild(txt);

    if (overlayIdx !== null) {
      const x = document.createElement('button');
      x.className = 'legend-remove';
      x.type = 'button';
      x.title = 'Убрать наложение';
      x.textContent = '✕';
      x.addEventListener('click', () => {
        overlays.splice(overlayIdx, 1);
        buildChart();
      });
      item.appendChild(x);
    }
    return item;
  };

  // базовый график (текущая таблица) + все наложения
  box.appendChild(mkItem(isDark() ? '#5b8cf7' : '#2563eb', noteInput.value.trim(), null));
  overlays.forEach((o, i) => box.appendChild(mkItem(o.color, o.note, i)));
}

/* ---------- Наложение графиков ---------- */

// добавляет сохранённый из кабинета график поверх построенного, другим цветом;
// если сохранение составное (с наложениями) — переносим все его линии
function addOverlayFromCabinet(item) {
  if (!chart) {
    showError('Сначала постройте график — затем наложите сохранённый поверх.');
    return;
  }

  const series = [{ rows: item.rows, note: item.note || '' }, ...(item.overlays || [])];
  if (overlays.length + series.length > OVERLAY_COLORS.length) {
    showError(`Максимум ${OVERLAY_COLORS.length} наложений: сейчас ${overlays.length}, в этом графике ${series.length} линий.`);
    return;
  }

  series.forEach(s => overlays.push({
    rows: s.rows.map(r => ({ a: r.a, b: r.b })),
    note: s.note || '',
    color: OVERLAY_COLORS[overlays.length % OVERLAY_COLORS.length],
  }));

  hideError();
  buildChart();
  const closeBtn = document.getElementById('cabClose');
  if (closeBtn) closeBtn.click();
}

/* ---------- Экспорт PNG ---------- */

// заметка рисуется ниже графика; шрифты/отступы масштабируем под DPR canvas,
// иначе текст будет в 2 раза мельче самой картинки (canvas рендерится с учётом devicePixelRatio)
function downloadPNG() {
  if (!chart) return;
  const src = chart.canvas;
  const cssW = src.getBoundingClientRect().width || src.width;
  const dpr = src.width / cssW || 1;
  const pad = Math.round(24 * dpr);
  const lineH = Math.round(22 * dpr);
  const font = `${Math.round(15 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif`;

  const note = noteInput.value.trim();
  const out = document.createElement('canvas');
  const ctx = out.getContext('2d');

  // перенос слов заметки на строки по ширине графика
  ctx.font = font;
  const maxW = src.width - pad * 2;
  const lines = [];
  let line = '';
  note.split(/\s+/).filter(Boolean).forEach((w) => {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  });
  if (line) lines.push(line);

  // легенда наложений справа: [цвет] — заметка (базовый график первым)
  const legendItems = overlays.length
    ? [{ color: isDark() ? '#5b8cf7' : '#2563eb', note }, ...overlays.map(o => ({ color: o.color, note: o.note }))]
    : [];
  const legendColW = legendItems.length ? Math.round(230 * dpr) : 0;

  const noteH = lines.length ? lines.length * lineH + Math.round(10 * dpr) : 0;
  out.width = src.width + legendColW;
  out.height = src.height + noteH;

  // белый фон вместо прозрачного — заметка читается в любой просмотрщике
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(src, 0, 0);

  if (legendColW) {
    const smFont = `${Math.round(13 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif`;
    const swatch = Math.round(14 * dpr);
    const gap = Math.round(8 * dpr);
    const lh = Math.round(18 * dpr);
    const textX = src.width + pad + swatch + gap;
    const maxTextW = legendColW - pad * 2 - swatch - gap;

    ctx.font = smFont;
    ctx.textBaseline = 'top';
    let y = pad;
    legendItems.forEach((it) => {
      ctx.fillStyle = it.color;
      ctx.fillRect(src.width + pad, y + Math.round(2 * dpr), swatch, swatch);

      // перенос текста заметки по ширине колонки легенды
      ctx.fillStyle = '#3d4148';
      let ly = y;
      let l = '';
      (it.note || 'без заметки').split(/\s+/).filter(Boolean).forEach((w) => {
        const test = l ? l + ' ' + w : w;
        if (ctx.measureText(test).width > maxTextW && l) { ctx.fillText(l, textX, ly); ly += lh; l = w; }
        else l = test;
      });
      if (l) { ctx.fillText(l, textX, ly); ly += lh; }

      y = Math.max(ly, y + swatch) + gap;
    });
  }

  if (lines.length) {
    ctx.font = font;
    ctx.fillStyle = '#3d4148';
    ctx.textBaseline = 'top';
    let y = src.height + Math.round(6 * dpr);
    lines.forEach((l) => { ctx.fillText(l, pad, y); y += lineH; });
  }

  const a = document.createElement('a');
  a.href = out.toDataURL('image/png');
  a.download = 'graph.png';
  a.click();
}

/* ---------- Автозаполнение ---------- */

const af1Name = document.getElementById('af1Name');
const af1Start = document.getElementById('af1Start');
const af1End = document.getElementById('af1End');
const af1Step = document.getElementById('af1Step');
const afFill = document.getElementById('afFill');
const afError = document.getElementById('afError');

const MAX_ROWS = 500;

function autofill() {
  afError.hidden = true;

  const start = Number(af1Start.value);
  const end = Number(af1End.value);
  const step = Number(af1Step.value);

  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(step)) {
    afError.textContent = 'Все три поля должны быть числами.';
    afError.hidden = false;
    return;
  }
  if (step <= 0) {
    afError.textContent = 'Шаг должен быть больше нуля.';
    afError.hidden = false;
    return;
  }

  const n = Math.floor((end - start) / step + 1e-6); // количество шагов
  if (n < 0) {
    afError.textContent = 'Конечное значение должно быть больше начального.';
    afError.hidden = false;
    return;
  }

  // сохраняем значения ВТОРОЙ колонки — они не должны пропасть
  const savedOther = [...tableBody.querySelectorAll('.val-db')].map(i => i.value);

  // последняя строка, где во второй колонке есть данные
  let lastData = -1;
  savedOther.forEach((v, i) => { if (v.trim() !== '') lastData = i; });

  // оставляем: заполненные строки ИЛИ строки с данными во второй колонке,
  // плюс ровно одна пустая строка в конце
  const keep = Math.max(n + 1, lastData + 1);
  const rows = keep + 1;
  if (rows > MAX_ROWS) {
    afError.textContent = `Слишком много строк (максимум ${MAX_ROWS}). Увеличьте шаг.`;
    afError.hidden = false;
    return;
  }

  tableBody.innerHTML = '';
  rowCounter = 0;

  for (let i = 0; i < rows; i++) {
    addRow();
    const tr = tableBody.lastElementChild;
    if (i <= n) tr.querySelector('.val-hz').value = fmt(start + i * step);
    if (savedOther[i] !== undefined) tr.querySelector('.val-db').value = savedOther[i];
  }

  hideError();
}

// Enter в поле ввода → строим график
tableBody.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); buildChart(); }
});

// Enter в названии колонки — просто снимаем фокус
[name1Input, name2Input].forEach(inp => inp.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); inp.blur(); }
}));

afFill.addEventListener('click', autofill);

/* ---------- События ---------- */

// переключение темы: светлая <-> тёмная с сохранением выбора
const themeToggle = document.getElementById('themeToggle');
themeToggle.addEventListener('click', () => {
  const next = isDark() ? 'light' : 'dark';
  root.setAttribute('data-theme', next);
  localStorage.setItem('theme', next);
  if (chart) buildChart(); // перерисовать график под тему
});

addRowBtn.addEventListener('click', addRow);

// очистка второй колонки с подтверждением
clearCol2Btn.addEventListener('click', () => {
  const inputs = [...tableBody.querySelectorAll('.val-db')];
  const filled = inputs.filter(i => i.value.trim() !== '');
  if (!filled.length) return; // колонка и так пуста

  if (confirm(`Удалить все значения из колонки «${colNames()[1]}»? (${filled.length} шт.)`)) {
    inputs.forEach(i => { i.value = ''; });
  }
});

buildBtn.addEventListener('click', buildChart);
clearBtn.addEventListener('click', clearTable);
downloadBtn.addEventListener('click', downloadPNG);
limApplyBtn.addEventListener('click', applyLimits);
limResetBtn.addEventListener('click', resetLimits);
[limX1, limX2, limY1, limY2].forEach(el => el.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); applyLimits(); }
}));
name1Input.addEventListener('input', updateAxisLabels);
name2Input.addEventListener('input', updateAxisLabels);
name1Input.addEventListener('change', () => { if (chart) buildChart(); });
name2Input.addEventListener('change', () => { if (chart) buildChart(); });
swapCheckbox.addEventListener('change', () => {
  updateAxisLabels();
  if (chart) buildChart();
});

// старт: обновить подписи и создать три пустые строки
updateAxisLabels();
addRow();
addRow();
addRow();

/* ---------- Аккаунт: вход / регистрация ---------- */

const USERS_KEY = 'gc_users_v1';
const SESSION_KEY = 'gc_session_v1';
const REMEMBER_KEY = 'gc_remember_v1'; // «Запомнить меня»: устройство остаётся доверенным
const chartsKey = (login) => `gc_charts_${login}`;
const foldersKey = (login) => `gc_folders_${login}`;
const MAX_SAVED = 50;

const btnLogin = document.getElementById('btnLogin');
const userChip = document.getElementById('userChip');
const userLoginSpan = document.getElementById('userLogin');
const btnCabinet = document.getElementById('btnCabinet');
const btnLogout = document.getElementById('btnLogout');
const saveCabBtn = document.getElementById('saveCab');

const authModal = document.getElementById('authModal');
const authForm = document.getElementById('authForm');
const authLoginInput = document.getElementById('authLogin');
const authPassInput = document.getElementById('authPass');
const authError = document.getElementById('authError');
const authSubmit = document.getElementById('authSubmit');
const authClose = document.getElementById('authClose');
const tabLogin = document.getElementById('tabLogin');
const tabRegister = document.getElementById('tabRegister');

const cabModal = document.getElementById('cabModal');
const cabClose = document.getElementById('cabClose');
const cabUser = document.getElementById('cabUser');
const cabFoldersEl = document.getElementById('cabFolders');
const cabList = document.getElementById('cabList');
const authRemember = document.getElementById('authRemember');

function sha256(str) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then((buf) =>
    [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
  );
}

function getUsers() {
  try { return JSON.parse(localStorage.getItem(USERS_KEY)) || []; } catch (e) { return []; }
}
function setUsers(list) { localStorage.setItem(USERS_KEY, JSON.stringify(list)); }

function currentLogin() {
  // сессия живёт в localStorage (запомнен) или sessionStorage (до закрытия браузера)
  return localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY) || '';
}

function getCharts(login) {
  try { return JSON.parse(localStorage.getItem(chartsKey(login))) || []; } catch (e) { return []; }
}
function setCharts(login, list) { localStorage.setItem(chartsKey(login), JSON.stringify(list)); }

/* ---------- Папки кабинета ---------- */

// активная папка: null = «Все»
let activeFolder = null;

function getFolders(login) {
  try { const v = JSON.parse(localStorage.getItem(foldersKey(login))); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
}
function setFolders(login, list) { localStorage.setItem(foldersKey(login), JSON.stringify(list)); }

function getRemember() {
  try {
    const v = JSON.parse(localStorage.getItem(REMEMBER_KEY));
    return (v && v.login) ? v : null;
  } catch (e) { return null; }
}

function updateAuthUI() {
  const login = currentLogin();
  btnLogin.hidden = !!login;
  userChip.hidden = !login;
  userLoginSpan.textContent = login;
}

let authMode = 'login';

function openAuth(mode, msg) {
  authMode = mode;
  authError.hidden = true;
  authPassInput.value = '';
  tabLogin.classList.toggle('active', mode === 'login');
  tabRegister.classList.toggle('active', mode === 'register');
  authSubmit.textContent = mode === 'login' ? 'Войти' : 'Создать аккаунт';
  // «Запомнить меня»: подставляем сохранённый логин
  const rem = getRemember();
  if (mode === 'login' && rem) {
    authLoginInput.value = rem.login;
    authRemember.checked = true;
  } else if (mode === 'register') {
    authLoginInput.value = '';
    authRemember.checked = false;
  }
  if (msg) { authError.textContent = msg; authError.hidden = false; }
  authModal.hidden = false;
  setTimeout(() => authLoginInput.focus(), 50);
}

function closeModals() {
  authModal.hidden = true;
  cabModal.hidden = true;
}

function authFail(msg) {
  authError.textContent = msg;
  authError.hidden = false;
}

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.hidden = true;

  const login = authLoginInput.value.trim();
  const pass = authPassInput.value;

  if (login.length < 3 || login.length > 20) return authFail('Логин должен быть от 3 до 20 символов.');
  if (pass.length < 4) return authFail('Пароль должен быть минимум 4 символа.');

  const users = getUsers();
  const existing = users.find(u => u.login.toLowerCase() === login.toLowerCase());

  if (authMode === 'register') {
    if (existing) return authFail('Такой логин уже занят.');
    const salt = [...crypto.getRandomValues(new Uint8Array(8))]
      .map(b => b.toString(16).padStart(2, '0')).join('');
    const hash = await sha256(salt + pass);
    users.push({ login, salt, hash });
    setUsers(users);
    setSessionFor(login, authRemember.checked);
  } else {
    if (!existing) return authFail('Неверный логин или пароль.');
    const hash = await sha256(existing.salt + pass);
    if (hash !== existing.hash) return authFail('Неверный логин или пароль.');
    setSessionFor(existing.login, authRemember.checked);
  }

  updateAuthUI();
  closeModals();
  authForm.reset();
});

// сессия: «Запомнить меня» — надолго в localStorage, иначе — до закрытия браузера
function setSessionFor(login, remember) {
  if (remember) {
    localStorage.setItem(SESSION_KEY, login);
    localStorage.setItem(REMEMBER_KEY, JSON.stringify({ login }));
  } else {
    sessionStorage.setItem(SESSION_KEY, login);
    localStorage.removeItem(REMEMBER_KEY);
  }
}

btnLogin.addEventListener('click', () => openAuth('login'));
tabLogin.addEventListener('click', () => openAuth('login'));
tabRegister.addEventListener('click', () => openAuth('register'));
authClose.addEventListener('click', closeModals);

btnLogout.addEventListener('click', () => {
  // явный выход — забываем и сессию, и «Запомнить меня»
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(REMEMBER_KEY);
  updateAuthUI();
  closeModals();
});

// клик по фону модалки и Esc — закрыть
[authModal, cabModal].forEach(m => m.addEventListener('click', (e) => {
  if (e.target === m) closeModals();
}));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModals(); });

/* ---------- Личный кабинет: сохранение графиков ---------- */

function saveChartToCabinet() {
  const login = currentLogin();
  if (!login) { openAuth('login', 'Войдите, чтобы сохранять графики в кабинете.'); return; }

  const rows = [...tableBody.rows]
    .map(tr => ({
      a: tr.querySelector('.val-hz').value.trim(),
      b: tr.querySelector('.val-db').value.trim()
    }))
    .filter(r => r.a !== '' || r.b !== '');

  if (!rows.length) {
    saveCabBtn.textContent = 'Таблица пуста';
    setTimeout(() => { saveCabBtn.textContent = 'Сохранить в кабинет'; }, 1500);
    return;
  }

  const [c1, c2] = colNames();
  const now = new Date();
  const entry = {
    id: 'c' + now.getTime(),
    name: `${c1} / ${c2}`,
    date: now.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    col1: c1,
    col2: c2,
    swapped: swapCheckbox.checked,
    note: noteInput.value.trim(),
    lim: getAxisLimits(),
    rows,
    // наложенные линии сохраняются вместе с основной — плитка повторяет то, что на экране
    overlays: overlays.map(o => ({
      rows: o.rows.map(r => ({ a: r.a, b: r.b })),
      note: o.note || '',
      color: o.color
    }))
  };

  const list = getCharts(login);
  list.unshift(entry);
  if (list.length > MAX_SAVED) list.length = MAX_SAVED;
  setCharts(login, list);

  saveCabBtn.textContent = 'Сохранено ✓';
  saveCabBtn.disabled = true;
  setTimeout(() => {
    saveCabBtn.textContent = 'Сохранить в кабинет';
    saveCabBtn.disabled = false;
  }, 1500);
}

function openCabinet() {
  const login = currentLogin();
  if (!login) { openAuth('login', 'Войдите, чтобы открыть кабинет.'); return; }
  cabUser.textContent = `Аккаунт: ${login}`;
  // сначала показываем модалку: Chart.js не может измерить контейнер, пока она скрыта
  cabModal.hidden = false;
  renderCabinet();
}

// превью-графики плиток кабинета: уничтожаем при каждой перерисовке списка
let cabCharts = [];

function destroyCabCharts() {
  cabCharts.forEach(c => c.destroy());
  cabCharts = [];
}

function renderCabinet() {
  const login = currentLogin();
  const all = getCharts(login);
  destroyCabCharts();
  cabList.innerHTML = '';

  renderFolderBar(login, all);

  // активная папка фильтрует плитки; null = «Все»
  const list = activeFolder ? all.filter(c => (c.folder || '') === activeFolder) : all;

  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'cab-empty';
    p.textContent = activeFolder
      ? `В папке «${activeFolder}» пока пусто. Откройте «Все» и на плитке графика нажмите «В папку».`
      : 'Пока нет сохранённых графиков. Постройте график и нажмите «Сохранить в кабинет».';
    cabList.appendChild(p);
    return;
  }

  const t = chartTheme();
  const previewColor = isDark() ? '#5b8cf7' : '#2563eb';
  const pendingPreviews = [];

  list.forEach((item) => {
    const tile = document.createElement('div');
    tile.className = 'cab-tile';

    // мини-превью графика (без осей и подписей — только линия)
    const prev = document.createElement('div');
    prev.className = 'cab-preview';
    const cv = document.createElement('canvas');
    prev.appendChild(cv);
    tile.appendChild(prev);

    const info = document.createElement('div');
    info.className = 'cab-tile-info';
    const name = document.createElement('div');
    name.className = 'cab-name';
    name.textContent = item.name;
    const date = document.createElement('div');
    date.className = 'cab-date';
    const ovlN = (item.overlays || []).length;
    date.textContent = `${item.date} · точек: ${item.rows.length}` + (ovlN ? ` · наложено: ${ovlN}` : '');
    info.appendChild(name);
    info.appendChild(date);

    // бейдж папки — только в общем списке «Все»
    if (item.folder && !activeFolder) {
      const fDiv = document.createElement('div');
      fDiv.className = 'cab-tile-folder';
      fDiv.textContent = `📁 ${item.folder}`;
      info.appendChild(fDiv);
    }

    if (item.note) {
      const noteDiv = document.createElement('div');
      noteDiv.className = 'cab-note';
      noteDiv.textContent = item.note;
      info.appendChild(noteDiv);
    }
    tile.appendChild(info);

    const actions = document.createElement('div');
    actions.className = 'cab-actions';

    const dlBtn = document.createElement('button');
    dlBtn.className = 'btn btn-primary btn-sm';
    dlBtn.type = 'button';
    dlBtn.textContent = 'Скачать PNG';
    dlBtn.title = 'Скачать этот график картинкой (с заметкой внизу)';
    dlBtn.addEventListener('click', () => downloadItemPNG(item));

    const loadBtn = document.createElement('button');
    loadBtn.className = 'btn btn-ghost btn-sm';
    loadBtn.type = 'button';
    loadBtn.textContent = 'Загрузить';
    loadBtn.title = 'Открыть этот график в таблице';
    loadBtn.addEventListener('click', () => loadChartFromCabinet(item));

    const overlayBtn = document.createElement('button');
    overlayBtn.className = 'btn btn-ghost btn-sm';
    overlayBtn.type = 'button';
    overlayBtn.textContent = 'Наложить';
    overlayBtn.title = 'Наложить этот график поверх построенного (другим цветом, заметка — в легенде)';
    overlayBtn.addEventListener('click', () => addOverlayFromCabinet(item));

    // переместить график в папку
    const moveBtn = document.createElement('button');
    moveBtn.className = 'btn btn-ghost btn-sm';
    moveBtn.type = 'button';
    moveBtn.textContent = 'В папку';
    moveBtn.title = 'Переместить график в папку';
    moveBtn.addEventListener('click', () => moveChartToFolder(tile, item));

    // заметка: по клику — редактирование прямо в плитке
    const noteBtn = document.createElement('button');
    noteBtn.className = 'btn btn-ghost btn-sm';
    noteBtn.type = 'button';
    noteBtn.textContent = 'Заметка';
    noteBtn.addEventListener('click', () => editNoteInCabinet(tile, item));

    const delBtn = document.createElement('button');
    delBtn.className = 'btn btn-ghost btn-sm cab-del';
    delBtn.type = 'button';
    delBtn.textContent = 'Удалить';
    delBtn.addEventListener('click', () => {
      if (!confirm(`Удалить график «${item.name}» (${item.date})?`)) return;
      const fresh = getCharts(currentLogin()).filter(c => c.id !== item.id);
      setCharts(currentLogin(), fresh);
      renderCabinet();
    });

    actions.appendChild(dlBtn);
    actions.appendChild(loadBtn);
    actions.appendChild(overlayBtn);
    actions.appendChild(moveBtn);
    actions.appendChild(noteBtn);
    actions.appendChild(delBtn);

    tile.appendChild(actions);
    cabList.appendChild(tile);
    pendingPreviews.push({ cv, item });
  });

  // все плитки уже в DOM — размеры контейнеров финальные; создаём превью в следующем кадре
  requestAnimationFrame(() => {
    pendingPreviews.forEach(({ cv, item }) => {
      const prev = cv.parentElement;
      const mapped = item.rows
        .map(r => item.swapped ? { x: Number(r.b), y: Number(r.a) } : { x: Number(r.a), y: Number(r.b) })
        .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
        .sort((a, b) => a.x - b.x);

      // наложенные линии из сохранения — теми же цветами, что были на экране
      const oDatasets = (item.overlays || []).map(o => ({
        data: o.rows
          .map(r => item.swapped ? { x: Number(r.b), y: Number(r.a) } : { x: Number(r.a), y: Number(r.b) })
          .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
          .sort((a, b) => a.x - b.x),
        borderColor: o.color,
        backgroundColor: 'transparent',
        fill: false,
        tension: 0.3,
        pointRadius: 0,
        pointHoverRadius: 0,
        borderWidth: 2,
      }));
      const hasOv = oDatasets.length > 0;

      // фиксированный размер из реального контейнера
      // (responsive:false — иначе Chart.js залипает на фолбэке 300px в скрытой модалке)
      const w = Math.max(50, prev.clientWidth || 250);
      const h = Math.max(40, prev.clientHeight || 116);
      cv.width = w;
      cv.height = h;
      cv.style.width = w + 'px';
      cv.style.height = h + 'px';

      cabCharts.push(new Chart(cv, {
        type: 'line',
        data: {
          datasets: [{
            data: mapped,
            borderColor: previewColor,
            backgroundColor: hasOv ? 'transparent' : t.fill,
            fill: !hasOv,
            tension: 0.3,
            pointRadius: 0,
            pointHoverRadius: 0,
            borderWidth: 2,
          }, ...oDatasets]
        },
        options: {
          responsive: false,
          animation: false,
          events: [], // превью не реагирует на мышь
          plugins: { legend: { display: false }, tooltip: { enabled: false } },
          scales: {
            x: { type: 'linear', display: false },
            y: { type: 'linear', display: false }
          }
        }
      }));
    });
  });
}

/* ---------- Панель папок ---------- */

// чипы: «Все · N», папки с количеством, «+ Папка»
function renderFolderBar(login, all) {
  cabFoldersEl.innerHTML = '';
  const folders = getFolders(login);
  const countIn = f => all.filter(c => (c.folder || '') === f).length;

  const mkChip = (label, val, cnt, deletable) => {
    const chip = document.createElement('div');
    chip.className = 'cab-chip' + (activeFolder === val ? ' active' : '');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cab-chip-btn';
    btn.textContent = cnt != null ? `${label} · ${cnt}` : label;
    btn.addEventListener('click', () => { activeFolder = val; renderCabinet(); });
    chip.appendChild(btn);

    if (deletable) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'cab-chip-del';
      del.title = 'Удалить папку (графики останутся без папки)';
      del.textContent = '✕';
      del.addEventListener('click', () => deleteFolder(login, label));
      chip.appendChild(del);
    }
    return chip;
  };

  cabFoldersEl.appendChild(mkChip('Все', null, all.length, false));
  folders.forEach(f => cabFoldersEl.appendChild(mkChip(f, f, countIn(f), true)));

  const addChip = document.createElement('div');
  addChip.className = 'cab-chip cab-chip-new';
  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'cab-chip-btn';
  addBtn.textContent = '+ Папка';
  addBtn.title = 'Создать папку';
  addBtn.addEventListener('click', () => newFolderInline(login, addChip));
  addChip.appendChild(addBtn);
  cabFoldersEl.appendChild(addChip);
}

// создание папки прямо в панели: input + ОК + Отмена
function newFolderInline(login, chip) {
  chip.innerHTML = '';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'cab-newfolder-input';
  input.maxLength = 40;
  input.placeholder = 'Название папки';

  const create = () => {
    const name = input.value.trim();
    const folders = getFolders(login);
    if (!name || name.toLowerCase() === 'все' ||
        folders.some(f => f.toLowerCase() === name.toLowerCase())) {
      input.classList.add('invalid');
      input.focus();
      return;
    }
    folders.push(name);
    setFolders(login, folders);
    activeFolder = name;
    renderCabinet();
  };

  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'btn btn-primary btn-sm';
  ok.textContent = 'ОК';
  ok.addEventListener('click', create);

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'btn btn-ghost btn-sm';
  cancel.textContent = 'Отмена';
  cancel.addEventListener('click', renderCabinet);

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); create(); }
  });

  chip.appendChild(input);
  chip.appendChild(ok);
  chip.appendChild(cancel);
  input.focus();
}

function deleteFolder(login, name) {
  if (!confirm(`Удалить папку «${name}»? Графики останутся, но без папки.`)) return;
  setFolders(login, getFolders(login).filter(f => f !== name));
  const charts = getCharts(login);
  charts.forEach(c => { if (c.folder === name) c.folder = ''; });
  setCharts(login, charts);
  if (activeFolder === name) activeFolder = null;
  renderCabinet();
}

// переместить график: выбор папки прямо в плитке
function moveChartToFolder(tile, item) {
  const login = currentLogin();
  const actions = tile.querySelector('.cab-actions');
  actions.innerHTML = '';

  const sel = document.createElement('select');
  sel.className = 'cab-folder-select';
  sel.appendChild(new Option('— Без папки —', ''));
  getFolders(login).forEach(f => sel.appendChild(new Option(f, f)));
  sel.value = item.folder || '';

  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'btn btn-primary btn-sm';
  ok.textContent = 'Переместить';
  ok.addEventListener('click', () => {
    const fresh = getCharts(login);
    const it = fresh.find(c => c.id === item.id);
    if (it) it.folder = sel.value;
    setCharts(login, fresh);
    renderCabinet();
  });

  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.className = 'btn btn-ghost btn-sm';
  cancel.textContent = 'Отмена';
  cancel.addEventListener('click', renderCabinet);

  actions.appendChild(sel);
  actions.appendChild(ok);
  actions.appendChild(cancel);
}

/* ---------- Скачивание PNG прямо из кабинета ---------- */

// рендерит сохранённый график на offscreen-canvas 1280x800 и скачивает PNG:
// белое поле, заметка снизу, пределы осей из сохранения
function downloadItemPNG(item) {
  const W = 1280, H = 800, pad = 24, lineH = 22;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;

  const swapped = !!item.swapped;
  const xLabel = swapped ? item.col2 : item.col1;
  const yLabel = swapped ? item.col1 : item.col2;
  const pts = item.rows
    .map(r => swapped ? { x: Number(r.b), y: Number(r.a) } : { x: Number(r.a), y: Number(r.b) })
    .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
    .sort((a, b) => a.x - b.x);

  // пределы из сохранения (некорректные — игнорируем, рисуем авто)
  const num = (v) => (typeof v === 'number' && Number.isFinite(v)) ? v : null;
  let x1 = num(item.lim?.x1), x2 = num(item.lim?.x2);
  let y1 = num(item.lim?.y1), y2 = num(item.lim?.y2);
  if ((x1 !== null && x2 !== null && x1 >= x2) || (y1 !== null && y2 !== null && y1 >= y2)) {
    x1 = x2 = y1 = y2 = null;
  }

  const t = chartTheme();
  const baseColor = isDark() ? '#5b8cf7' : '#2563eb';
  Chart.defaults.color = t.tick;

  // наложенные линии из сохранения — как на экране в момент сохранения
  const oDatasets = (item.overlays || []).map(o => ({
    data: o.rows
      .map(r => swapped ? { x: Number(r.b), y: Number(r.a) } : { x: Number(r.a), y: Number(r.b) })
      .filter(p => Number.isFinite(p.x) && Number.isFinite(p.y))
      .sort((a, b) => a.x - b.x),
    borderColor: o.color,
    backgroundColor: 'transparent',
    fill: false,
    tension: 0.3,
    pointRadius: 3,
    pointHoverRadius: 3,
    pointBackgroundColor: o.color,
    pointBorderColor: o.color,
    pointBorderWidth: 2,
  }));
  const hasOv = oDatasets.length > 0;

  const tmp = new Chart(cv.getContext('2d'), {
    type: 'line',
    data: {
      datasets: [{
        data: pts,
        borderColor: baseColor,
        backgroundColor: hasOv ? 'transparent' : t.fill,
        fill: !hasOv,
        tension: 0.3,
        pointRadius: 3,
        pointHoverRadius: 3,
        pointBackgroundColor: t.pointBg,
        pointBorderColor: baseColor,
        pointBorderWidth: 2,
      }, ...oDatasets]
    },
    options: {
      responsive: false,
      animation: false,
      events: [],
      layout: { padding: 20 },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: {
        x: {
          type: 'linear',
          min: x1 ?? undefined,
          max: x2 ?? undefined,
          title: { display: true, text: xLabel, color: t.title },
          grid: { color: t.grid },
          ticks: { color: t.tick }
        },
        y: {
          type: 'linear',
          min: y1 ?? undefined,
          max: y2 ?? undefined,
          title: { display: true, text: yLabel, color: t.title },
          grid: { color: t.grid },
          ticks: { color: t.tick }
        }
      }
    }
  });

  // даём Chart.js дорисовать два кадра, затем собираем PNG и уничтожаем временный график
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const ctx = cv.getContext('2d');
    const font = '15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';

    // перенос заметки на строки
    ctx.font = font;
    const note = (item.note || '').trim();
    const lines = [];
    let line = '';
    note.split(/\s+/).filter(Boolean).forEach((w) => {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > W - pad * 2 && line) { lines.push(line); line = w; }
      else line = test;
    });
    if (line) lines.push(line);

    const noteH = lines.length ? lines.length * lineH + 10 : 0;
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H + noteH;
    const octx = out.getContext('2d');
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(cv, 0, 0);
    if (lines.length) {
      octx.font = font;
      octx.fillStyle = '#3d4148';
      octx.textBaseline = 'top';
      let y = H + 6;
      lines.forEach((l) => { octx.fillText(l, pad, y); y += lineH; });
    }

    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    const safe = s => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    a.download = `graph-${safe(item.name)}-${safe(item.date)}.png`;
    a.click();

    tmp.destroy();
  }));
}

// редактирование заметки сохранённого графика прямо в плитке
function editNoteInCabinet(tile, item) {
  tile.innerHTML = '';
  tile.classList.add('cab-tile-editing');

  const ta = document.createElement('textarea');
  ta.className = 'cab-note-input';
  ta.rows = 2;
  ta.maxLength = 300;
  ta.value = item.note || '';
  ta.placeholder = 'Заметка к графику…';

  const btns = document.createElement('div');
  btns.className = 'cab-actions';

  const saveBtn = document.createElement('button');
  saveBtn.className = 'btn btn-primary btn-sm';
  saveBtn.type = 'button';
  saveBtn.textContent = 'Сохранить';
  saveBtn.addEventListener('click', () => {
    const fresh = getCharts(currentLogin());
    const it = fresh.find(c => c.id === item.id);
    if (it) it.note = ta.value.trim();
    setCharts(currentLogin(), fresh);
    renderCabinet();
  });

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'btn btn-ghost btn-sm';
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Отмена';
  cancelBtn.addEventListener('click', renderCabinet);

  btns.appendChild(saveBtn);
  btns.appendChild(cancelBtn);
  tile.appendChild(ta);
  tile.appendChild(btns);
  ta.focus();
}

function loadChartFromCabinet(item) {
  name1Input.value = item.col1;
  name2Input.value = item.col2;
  swapCheckbox.checked = !!item.swapped;
  noteInput.value = item.note || '';

  // пределы осей (в старых сохранениях их нет — оставляем авто)
  const lim = item.lim || {};
  limX1.value = lim.x1 ?? '';
  limX2.value = lim.x2 ?? '';
  limY1.value = lim.y1 ?? '';
  limY2.value = lim.y2 ?? '';
  hideLimError();

  tableBody.innerHTML = '';
  rowCounter = 0;
  item.rows.forEach(r => {
    addRow();
    const tr = tableBody.lastElementChild;
    tr.querySelector('.val-hz').value = r.a;
    tr.querySelector('.val-db').value = r.b;
  });
  if (!tableBody.rows.length) addRow();

  // восстанавливаем и наложенные линии — картинка становится как в момент сохранения
  overlays = (item.overlays || []).map(o => ({
    rows: o.rows.map(r => ({ a: r.a, b: r.b })),
    note: o.note || '',
    color: o.color
  }));

  updateAxisLabels();
  closeModals();
  buildChart();
}

btnCabinet.addEventListener('click', openCabinet);
cabClose.addEventListener('click', closeModals);
saveCabBtn.addEventListener('click', saveChartToCabinet);

// превью фиксированного размера: при изменении окна перерисовываем открытый кабинет
let cabResizeTimer = null;
window.addEventListener('resize', () => {
  if (cabModal.hidden) return;
  clearTimeout(cabResizeTimer);
  cabResizeTimer = setTimeout(renderCabinet, 150);
});

// старт: автовход по «Запомнить меня» + сброс сессии, указывающей на удалённый аккаунт
(function initSession() {
  if (!currentLogin()) {
    const rem = getRemember();
    if (rem && getUsers().some(u => u.login === rem.login)) {
      sessionStorage.setItem(SESSION_KEY, rem.login);
    } else if (rem) {
      localStorage.removeItem(REMEMBER_KEY);
    }
  }

  const login = currentLogin();
  if (login && !getUsers().some(u => u.login === login)) {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(REMEMBER_KEY);
  }
  updateAuthUI();
})();
