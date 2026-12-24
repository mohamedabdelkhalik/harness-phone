'use strict';

const CYCLES = [
  ['reception','الاستقبال'],['doctor','الطبيب'],['lab','المعمل'],['pharmacy','الصيدلي'],
  ['stores','أمين المخزن'],['purchases','المشتريات'],['treasury','الخزينة'],
  ['suppliers-banks','الموردون والبنوك'],['journals','القيود والتقارير المالية'],['hr','الموارد البشرية'],
  ['maintenance','الصيانة'],['laundry','المغسلة'],['management','الإدارة العليا'],
];
const API = 'https://api.github.com';
const WORKFLOW = 'cycles.yml';
const KEY = 'harnessKira.v1';
const MENU_KEY = 'harnessKira.menu.v1';

const $ = (id) => document.getElementById(id);
const store = {
  load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } },
  save(v) { localStorage.setItem(KEY, JSON.stringify(v)); },
};
let cfg = store.load();
let selected = new Set(cfg.cycles && cfg.cycles.length ? cfg.cycles : CYCLES.map((c) => c[0]));
let mode = cfg.mode === 'screens' ? 'screens' : cfg.mode === 'write' ? 'write' : 'cycles';
let picked = Array.isArray(cfg.picked) ? cfg.picked.slice() : [];
let menu = null;
let menuLoading = null;
let pollTimer = null;
let dispatchedAt = 0;
let currentRun = null;

function show(which) {
  ['setup', 'run', 'progress', 'results'].forEach((s) => $('screen-' + s).classList.toggle('hidden', s !== which));
}

function headers() {
  return {
    Authorization: 'Bearer ' + (cfg.token || ''),
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function api(path, opts = {}) {
  const res = await fetch(API + path, { ...opts, headers: { ...headers(), ...(opts.headers || {}) } });
  if (res.status === 204) return null;
  if (!res.ok) {
    let msg = 'HTTP ' + res.status;
    try { msg = (await res.json()).message || msg; } catch {}
    const e = new Error(msg); e.status = res.status; throw e;
  }
  return res.json();
}

function errText(e) {
  if (e.status === 401) return 'التوكن غلط أو انتهى — اعمل توكن جديد من الإعدادات.';
  if (e.status === 403) return 'التوكن مالوش صلاحية كفاية (محتاج Actions: Read and write على المستودع).';
  if (e.status === 404) return 'مش لاقي المستودع أو الـworkflow — اتأكد من اسم المستودع وصلاحيات التوكن.';
  return 'خطأ: ' + e.message;
}

/* ---------------- setup ---------------- */
function initSetup() {
  $('repo').value = cfg.repo || 'mohamedabdelkhalik/harness-kira-system';
  $('saveSetup').onclick = () => {
    const token = $('token').value.trim();
    const repo = $('repo').value.trim();
    if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) { $('setupErr').textContent = 'اسم المستودع لازم يكون owner/repo'; return; }
    if (token.length < 20) { $('setupErr').textContent = 'التوكن قصير — انسخه كامل'; return; }
    cfg = { ...cfg, token, repo };
    store.save(cfg);
    $('token').value = '';
    $('setupErr').textContent = '';
    initRun();
    show('run');
  };
}

/* ---------------- mode ---------------- */
function setMode(next) {
  mode = next === 'screens' ? 'screens' : next === 'write' ? 'write' : 'cycles';
  cfg = { ...cfg, mode };
  store.save(cfg);
  $('cyclesPanel').classList.toggle('hidden', mode !== 'cycles');
  $('screensPanel').classList.toggle('hidden', mode !== 'screens');
  $('writePanel').classList.toggle('hidden', mode !== 'write');
  $('modeSwitch').querySelectorAll('.mode').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  if (mode === 'screens') ensureMenu();
}

/* ---------------- menu map ---------------- */
async function ensureMenu() {
  if (menu) { renderHits(); return menu; }
  const cached = localStorage.getItem(MENU_KEY);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length) {
        menu = parsed;
        $('menuHint').textContent = menu.length + ' شاشة في خريطة القائمة.';
        renderHits(); renderPicked(); return menu;
      }
    } catch {}
  }
  if (menuLoading) return menuLoading;
  $('menuHint').textContent = 'بنزّل خريطة القائمة من المستودع…';
  menuLoading = (async () => {
    try {
      const file = await api('/repos/' + cfg.repo + '/contents/harness/menu.json?ref=main&t=' + Date.now());
      const text = decodeURIComponent(escape(atob(file.content.replace(/\n/g, ''))));
      const raw = JSON.parse(text);
      menu = raw
        .filter((m) => m && m.routePath)
        .map((m) => ({ code: m.code, nameAr: m.nameAr || m.nameEn || '', routePath: toRoute(m.routePath) }));
      localStorage.setItem(MENU_KEY, JSON.stringify(menu));
      $('menuHint').textContent = menu.length + ' شاشة في خريطة القائمة — محفوظة على التليفون.';
    } catch (e) {
      $('menuHint').textContent = 'مش قادر أنزّل خريطة القائمة: ' + errText(e) + ' — تقدر تلصق المسارات تحت على طول.';
    } finally {
      menuLoading = null;
    }
    renderHits();
    renderPicked();
    return menu;
  })();
  return menuLoading;
}

function norm(s) { return String(s || '').replace(/[\s#/_-]/g, '').toLowerCase(); }

/* المسار دايماً يبدأ بشرطة واحدة: /SupplierAccounts/openBalance */
function toRoute(p) {
  const s = String(p || '').replace(/^#/, '');
  return s.startsWith('/') ? s : '/' + s;
}

function findMenu(route) {
  if (!menu) return null;
  const target = '#' + String(route).replace(/^#?/, '');
  return menu.find((m) => '#' + m.routePath === target) || null;
}

function renderHits() {
  const q = ($('screenSearch').value || '').trim();
  const box = $('screenHits');
  if (!menu) { box.innerHTML = ''; return; }
  if (!q) { box.innerHTML = '<p class="picked-empty">اكتب حرفين من اسم الشاشة</p>'; return; }
  const nq = norm(q);
  const hits = menu.filter((m) => norm(m.nameAr).includes(nq)).slice(0, 20);
  if (!hits.length) { box.innerHTML = '<p class="picked-empty">مفيش شاشة بالاسم ده</p>'; return; }
  box.innerHTML = hits.map((m) => {
    const route = toRoute(m.routePath);
    const on = picked.includes(route);
    return '<button class="chip hit ' + (on ? 'on' : '') + '" data-route="' + route + '">' + m.nameAr + ' <small>' + route + '</small></button>';
  }).join('');
}

function renderPicked() {
  $('pickedCount').textContent = String(picked.length);
  if (!picked.length) { $('picked').innerHTML = '<p class="picked-empty">مفيش شاشات مختارة لسه</p>'; return; }
  $('picked').innerHTML = picked.map((route) => {
    const m = findMenu(route);
    const name = m ? m.nameAr : route;
    return '<button class="chip on pick" data-route="' + route + '">' + name + ' ✕</button>';
  }).join('');
}

function routesFromInputs() {
  const lines = ($('routesText').value || '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
  return [...new Set([...picked, ...lines])];
}

/* ---------------- run form ---------------- */
function initRun() {
  $('url').value = cfg.url || '';
  $('username').value = cfg.username || '';
  $('routesText').value = cfg.routesText || '';
  renderChips();
  renderPicked();
  $('allBtn').onclick = () => { selected = new Set(CYCLES.map((c) => c[0])); renderChips(); };
  $('noneBtn').onclick = () => { selected = new Set(); renderChips(); };
  $('clearPicked').onclick = () => { picked = []; cfg = { ...cfg, picked }; store.save(cfg); renderHits(); renderPicked(); };
  $('screenSearch').oninput = renderHits;
  $('screenHits').onclick = (ev) => {
    const el = ev.target.closest('.chip');
    if (!el || !el.dataset.route) return;
    const route = el.dataset.route;
    if (picked.includes(route)) picked = picked.filter((r) => r !== route);
    else picked.push(route);
    cfg = { ...cfg, picked };
    store.save(cfg);
    renderHits(); renderPicked();
  };
  $('picked').onclick = (ev) => {
    const el = ev.target.closest('.chip');
    if (!el || !el.dataset.route) return;
    picked = picked.filter((r) => r !== el.dataset.route);
    cfg = { ...cfg, picked };
    store.save(cfg);
    renderHits(); renderPicked();
  };
  $('modeSwitch').querySelectorAll('.mode').forEach((b) => { b.onclick = () => setMode(b.dataset.mode); });
  $('runBtn').onclick = startRun;
  $('againBtn').onclick = () => show('run');
  $('settingsBtn').onclick = () => { initSetup(); show('setup'); };
  $('backBtn').onclick = () => { stopPolling(); show('run'); };
  setMode(mode);
  loadAutoCard();
}

function renderChips() {
  $('cycles').innerHTML = CYCLES.map(
    ([id, ar]) => '<button class="chip ' + (selected.has(id) ? 'on' : '') + '" data-id="' + id + '">' + ar + '</button>'
  ).join('');
  $('cycles').querySelectorAll('.chip').forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.id;
      if (selected.has(id)) selected.delete(id); else selected.add(id);
      renderChips();
    };
  });
}

async function startRun() {
  $('runErr').textContent = '';
  const url = $('url').value.trim().replace(/\/+$/, '');
  const username = $('username').value.trim();
  const password = $('password').value;
  if (!/^https?:\/\/.+/i.test(url)) { $('runErr').textContent = 'اكتب لينك الموقع كامل (https://…)'; return; }
  if (!username || !password) { $('runErr').textContent = 'اكتب اسم المستخدم وكلمة المرور'; return; }

  const routes = mode === 'screens' ? routesFromInputs() : [];
  if (mode === 'cycles' && !selected.size) { $('runErr').textContent = 'اختار سايكل واحد على الأقل'; return; }
  if (mode === 'screens' && !routes.length) { $('runErr').textContent = 'اختار شاشة أو اكتب مسار واحد على الأقل'; return; }
  if (mode === 'write' && !$('writeConfirm').checked) { $('runErr').textContent = 'علّم إنك فاهم إن الوضع ده بيكتب بيانات حقيقية'; return; }

  cfg = { ...cfg, url, username, cycles: [...selected], mode, picked, routesText: $('routesText').value };
  store.save(cfg);

  const inputs = mode === 'screens'
    ? { base_url: url, cycles: 'none', routes: routes.join('\n'), write: '', username, password }
    : mode === 'write'
    ? { base_url: url, cycles: 'none', routes: '', write: '1', username, password }
    : { base_url: url, cycles: [...selected].join(','), routes: '', write: '', username, password };

  $('runBtn').disabled = true;
  try {
    await api('/repos/' + cfg.repo + '/actions/workflows/' + WORKFLOW + '/dispatches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: 'main', inputs }),
    });
    $('password').value = '';
    dispatchedAt = Date.now();
    currentRun = null;
    cfg = { ...cfg, pending: { at: dispatchedAt, runId: null, mode } };
    store.save(cfg);
    show('progress');
    $('runState').textContent = 'في الطابور…';
    $('barFill').style.width = '8%';
    $('runLink').href = 'https://github.com/' + cfg.repo + '/actions/workflows/' + WORKFLOW;
    pollTimer = setInterval(poll, 5000);
    poll();
  } catch (e) {
    $('runErr').textContent = errText(e);
  } finally {
    $('runBtn').disabled = false;
  }
}

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
}

async function poll() {
  try {
    if (!currentRun) {
      const list = await api('/repos/' + cfg.repo + '/actions/workflows/' + WORKFLOW + '/runs?event=workflow_dispatch&per_page=10');
      const mine = (list.workflow_runs || []).find((r) => new Date(r.created_at).getTime() >= dispatchedAt - 90000);
      if (!mine) { $('runState').textContent = 'مستني GitHub يبدأ الرن…'; return; }
      currentRun = mine;
      cfg = { ...cfg, pending: { ...(cfg.pending || {}), runId: mine.id } };
      store.save(cfg);
      $('runLink').href = mine.html_url;
    } else {
      currentRun = await api('/repos/' + cfg.repo + '/actions/runs/' + currentRun.id);
    }
    const secs = Math.round((Date.now() - dispatchedAt) / 1000);
    $('elapsed').textContent = Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
    $('runMeta').textContent = 'الرن #' + currentRun.run_number + ' · ' + (currentRun.status === 'queued' ? 'في الطابور' : currentRun.status === 'in_progress' ? 'بيشتغل' : 'خلص');
    $('runState').textContent = currentRun.status === 'completed' ? 'خلص الرن' : 'بيشتغل…';
    $('barFill').style.width = currentRun.status === 'completed' ? '100%' : currentRun.status === 'in_progress' ? '55%' : '15%';

    if (currentRun.status === 'completed') {
      stopPolling();
      await loadResults(currentRun);
    }
  } catch (e) {
    stopPolling();
    $('runState').textContent = errText(e);
  }
}

const badgeOf = (s) => (s === 'سليمة' ? 'pass' : s === 'متعطلة' ? 'blocked' : 'fail');

function renderCycleTable(data) {
  $('results').innerHTML = '<table class="res"><thead><tr><th>الدورة</th><th>الحالة</th><th>فشل</th></tr></thead><tbody>' +
    data.cycles.map((c) => '<tr><td>' + c.ar +
      (c.reasons && c.reasons.length ? '<ul class="reasons">' + c.reasons.slice(0, 2).map((r) => '<li>' + String(r).slice(0, 140) + '</li>').join('') + '</ul>' : '') +
      '</td><td><span class="badge ' + badgeOf(c.status) + '">' + c.status + '</span></td>' +
      '<td class="nowrap">' + c.fail + (c.total ? '<span class="muted small"> / ' + c.total + '</span>' : '') + '</td></tr>').join('') +
    '</tbody></table>';
}

function renderScreenTable(data) {
  $('screenResults').innerHTML = '<table class="res"><thead><tr><th>الشاشة</th><th>الحالة</th><th>السبب</th></tr></thead><tbody>' +
    data.screens.map((s) => '<tr><td>' + (s.nameAr || s.route) +
      '<div class="muted small" dir="ltr">' + (s.route || '') + '</div>' +
      (s.reasons && s.reasons.length ? '<ul class="reasons">' + s.reasons.slice(0, 2).map((r) => '<li>' + String(r).slice(0, 140) + '</li>').join('') + '</ul>' : '') +
      '</td><td><span class="badge ' + badgeOf(s.status) + '">' + s.status + '</span></td>' +
      '<td class="small">' + String((s.reasons && s.reasons.length ? s.reasons[0] : (s.fail ? 'فشل' : 'مطابق للأساس')).slice(0, 160)) + '</td></tr>').join('') +
    '</tbody></table>';
}

function renderWriteTable(data) {
  const badge = (s) => (s === 'عدّت' ? 'pass' : s === 'متعطلة' ? 'blocked' : 'fail');
  $('screenResults').innerHTML = '<table class="res"><thead><tr><th>الخطوة</th><th>النتيجة</th><th>التفاصيل</th></tr></thead><tbody>' +
    data.steps.map((s) => '<tr><td>' + s.step + '</td><td><span class="badge ' + badge(s.status) + '">' + s.status + '</span></td>' +
      '<td class="small">' + String(s.detail || '').slice(0, 180) + '</td></tr>').join('') +
    '</tbody></table>' +
    (data.cleanup && data.cleanup.length
      ? '<p class="muted small">قائمة التنظيف (' + data.tag + '): ' + data.cleanup.join('، ') + '</p>'
      : '<p class="muted small">مفيش سجلات اتكتبت.</p>');
}

async function renderDiff() {
  try {
    const file = await api('/repos/' + cfg.repo + '/contents/results/diff.json?ref=main&t=' + Date.now());
    const text = decodeURIComponent(escape(atob(file.content.replace(/\n/g, ''))));
    const d = JSON.parse(text);
    const rows = (arr) => arr.slice(0, 12).map((x) => '<li>' + x.what + (x.from ? ': ' + x.from + ' ← ' + x.to : '') + '</li>').join('');
    const box = document.createElement('div');
    box.className = 'card';
    box.style.marginTop = '12px';
    box.innerHTML = '<h2 style="font-size:15px;margin:0 0 8px">مقارنة بالرن اللي قبله</h2>' +
      (!d.hasPrevious
        ? '<p class="muted small">مفيش رن سابق — دي أول نتيجة محفوظة.</p>'
        : (d.improved.length ? '<p class="small"><b>اتصلح:</b></p><ul class="reasons">' + rows(d.improved) + '</ul>' : '') +
          (d.regressed.length ? '<p class="small"><b>اتكسر:</b></p><ul class="reasons">' + rows(d.regressed) + '</ul>' : '') +
          (d.added.length ? '<p class="small"><b>جديد:</b></p><ul class="reasons">' + rows(d.added) + '</ul>' : '') +
          '<p class="muted small">بدون تغيير: ' + d.unchanged + '</p>');
    $('screenResults').appendChild(box);
  } catch (e) { /* مفيش مقارنة محفوظة */ }
}


/* ---------------- كروت نتائج الرن: تقارير / صلاحيات / أخطاء وأداء ---------------- */
const REPORT_AR = {
  SupplierDebtReport: 'مديونية الموردين',
  PurchaseSupplierBalancesReport: 'أرصدة الموردين',
  CurrentStockBalanceReport: 'أرصدة المخزون الحالية',
  TrialBalance: 'ميزان المراجعة',
  SupplierStatementReport: 'كشف حساب مورد',
  SupplierAgingReport: 'أعمار ديون الموردين',
  BankBalancesReport: 'أرصدة البنوك',
};

async function resultFile(name) {
  const file = await api('/repos/' + cfg.repo + '/contents/results/' + name + '?ref=main&t=' + Date.now());
  return JSON.parse(decodeURIComponent(escape(atob(file.content.replace(/\n/g, '')))));
}

function addRunCard(title, html) {
  const box = document.createElement('div');
  box.className = 'card';
  box.style.marginTop = '12px';
  box.innerHTML = '<h2 style="font-size:15px;margin:0 0 8px">' + title + '</h2>' + html;
  $('screenResults').appendChild(box);
}

async function renderRunCards() {
  try {
    const d = await resultFile('reports.json');
    const list = d.reports || [];
    const bad = list.filter((r) => r.verdict !== 'سليم');
    const t = d.totals || {};
    addRunCard('التقارير بالأرقام',
      '<p class="small">عدد التقارير ' + list.length + ' · سليم ' + (t.pass || 0) + ' · فشل ' + (t.fail || 0) + ' · تحذير ' + (t.warn || 0) + '</p>' +
      (bad.length
        ? '<ul class="reasons">' + bad.slice(0, 8).map((r) => '<li>' + (REPORT_AR[r.report] || r.nameAr || r.report) + ' — ' + (r.verdict || '') + '</li>').join('') + '</ul>'
        : '<p class="muted small">كل التقارير سليمة.</p>'));
  } catch (e) { /* مفيش ملف تقارير */ }

  try {
    const d = await resultFile('permissions.json');
    const list = d.screens || [];
    const bad = list.filter((x) => x.verdict !== 'سليم');
    const t = d.totals || {};
    addRunCard('صلاحيات الحساب',
      (d.roles && d.roles.length ? '<p class="small">الدور: ' + d.roles.join(' · ') + '</p>' : '') +
      '<p class="small">عدد الشاشات ' + list.length + ' · سليمة ' + (t.pass || 0) + ' · فشل ' + (t.fail || 0) + '</p>' +
      (bad.length
        ? '<ul class="reasons">' + bad.slice(0, 8).map((x) => '<li>' + x.nameAr + ' — ' + (x.note || x.verdict) + '</li>').join('') + '</ul>'
        : '<p class="muted small">كل شاشات القائمة بتفتح.</p>'));
  } catch (e) { /* مفيش ملف صلاحيات */ }

  try {
    const d = await resultFile('console.json');
    const list = d.screens || [];
    const withErr = list.filter((x) => (x.consoleErrors && x.consoleErrors.length) || (x.pageErrors && x.pageErrors.length));
    const slow = (d.slowest || []).slice(0, 3);
    addRunCard('الأخطاء والأداء',
      '<p class="small">عدد الشاشات ' + (d.sample || list.length) + ' · متوسط التحميل ' + (d.avgMs || 0) + 'ms · فيها أخطاء ' + withErr.length + '</p>' +
      (withErr.length
        ? '<ul class="reasons">' + withErr.slice(0, 5).map((x) => '<li>' + x.nameAr + ' — ' + String((x.consoleErrors || [])[0] || (x.pageErrors || [])[0] || '').slice(0, 60) + '</li>').join('') + '</ul>'
        : '<p class="muted small">مفيش أخطاء جافاسكريبت في الشاشات اللي اتفحصت.</p>') +
      (slow.length ? '<p class="small"><b>أبطأ 3:</b></p><ul class="reasons">' + slow.map((x) => '<li>' + x.nameAr + ' — ' + x.ms + 'ms</li>').join('') + '</ul>' : ''));
  } catch (e) { /* مفيش ملف أداء */ }
}

async function loadResults(run) {
  show('results');
  $('reportLink').href = run.html_url;
  $('summary').textContent = 'بجيب النتيجة…';
  $('results').innerHTML = '';
  $('screenResults').innerHTML = '';
  renderDiff();
  renderRunCards();
  let data = null;
  for (let i = 0; i < 6 && !data; i++) {
    try {
      const file = await api('/repos/' + cfg.repo + '/contents/results/latest.json?ref=main&t=' + Date.now());
      const text = decodeURIComponent(escape(atob(file.content.replace(/\n/g, ''))));
      const parsed = JSON.parse(text);
      if (!parsed.runId || String(parsed.runId) === String(run.id)) data = parsed;
    } catch (e) { /* retry */ }
    if (!data) await new Promise((r) => setTimeout(r, 4000));
  }

  delete cfg.pending;
  store.save(cfg);

  const screens = data && Array.isArray(data.screens) && data.screens.length ? data.screens : null;
  const cycles = data && Array.isArray(data.cycles) && data.cycles.length ? data.cycles : null;

  if (!screens && !cycles) {
    $('summary').textContent = (data && data.error) ? data.error : run.conclusion === 'success' ? 'الرن خلص بس مفيش نتيجة مسجلة.' : 'الرن وقف قبل ما يخلص — افتح الرن على GitHub تشوف السبب.';
    return;
  }

  const t = (data && data.totals) || { pass: 0, fail: 0, checks: 0 };
  if (data && data.mode === 'write' && Array.isArray(data.steps)) {
    $('summary').textContent = data.steps.length + ' خطوة · ' + (t.pass || 0) + ' عدّت · ' + (t.fail || 0) + ' فشل · ' + (t.blocked || 0) + ' متعطلة';
    renderWriteTable(data);
    return;
  }
  if (screens) {
    $('summary').textContent = screens.length + ' شاشة · ' + (t.checks || 0) + ' تحقق · ' + (t.pass || 0) + ' نجح · ' + (t.fail || 0) + ' فشل';
    renderScreenTable(data);
    return;
  }
  $('summary').textContent = cycles.length + ' دورة · ' + (t.checks || 0) + ' تحقق · ' + (t.pass || 0) + ' نجح · ' + (t.fail || 0) + ' فشل';
  renderCycleTable(data);
}

/* ---------------- آخر رن تلقائي ---------------- */
async function loadAutoCard() {
  const box = $('autoCard');
  if (!box) return;
  try {
    const file = await api('/repos/' + cfg.repo + '/contents/results/last-auto.json?ref=main&t=' + Date.now());
    const text = decodeURIComponent(escape(atob(file.content.replace(/\n/g, ''))));
    const d = JSON.parse(text);
    const t = d.totals || {};
    const when = d.finishedAt ? new Date(d.finishedAt).toLocaleString('ar-EG') : '';
    const bad = (d.cycles || []).filter((c) => c.status !== 'سليمة').slice(0, 3)
      .map((c) => '<li>' + c.ar + ' — ' + c.status + '</li>').join('');
    box.className = 'card';
    box.innerHTML = '<h2 style="font-size:15px;margin:0 0 6px">آخر رن تلقائي</h2>' +
      '<p class="muted small">' + when + ' · ' + (d.cycles ? d.cycles.length + ' دورة' : '') + ' · ' + (t.pass || 0) + ' نجح · ' + (t.fail || 0) + ' فشل</p>' +
      (bad ? '<ul class="reasons">' + bad + '</ul>' : '<p class="small">كل السايكلات سليمة.</p>') +
      '<p class="muted small">ده رن مجدول (قراءة فقط) — مش بيكتب أي بيانات.</p>';
  } catch (e) { box.classList.add('hidden'); }
}

/* ---------------- boot ---------------- */
function resumeIfRunning() {
  const p = cfg.pending;
  if (!p || !p.at || Date.now() - p.at > 3 * 60 * 60 * 1000) return false;
  initRun();
  show('progress');
  dispatchedAt = p.at;
  currentRun = p.runId ? { id: p.runId } : null;
  $('runState').textContent = 'بكمل متابعة الرن…';
  $('runLink').href = 'https://github.com/' + cfg.repo + '/actions/workflows/' + WORKFLOW;
  pollTimer = setInterval(poll, 5000);
  poll();
  return true;
}

if (!cfg.token) { initSetup(); show('setup'); }
else if (!resumeIfRunning()) { initRun(); show('run'); }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
