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

const $ = (id) => document.getElementById(id);
const store = {
  load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } },
  save(v) { localStorage.setItem(KEY, JSON.stringify(v)); },
};
let cfg = store.load();
let selected = new Set(cfg.cycles && cfg.cycles.length ? cfg.cycles : CYCLES.map((c) => c[0]));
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

/* ---------------- run form ---------------- */
function initRun() {
  $('url').value = cfg.url || '';
  $('username').value = cfg.username || '';
  renderChips();
  $('allBtn').onclick = () => { selected = new Set(CYCLES.map((c) => c[0])); renderChips(); };
  $('noneBtn').onclick = () => { selected = new Set(); renderChips(); };
  $('runBtn').onclick = startRun;
  $('againBtn').onclick = () => show('run');
  $('settingsBtn').onclick = () => { initSetup(); show('setup'); };
  $('backBtn').onclick = () => { stopPolling(); show('run'); };
}

function renderChips() {
  $('cycles').innerHTML = CYCLES.map(
    ([id, ar]) => `<button class="chip ${selected.has(id) ? 'on' : ''}" data-id="${id}">${ar}</button>`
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
  if (!selected.size) { $('runErr').textContent = 'اختار سايكل واحد على الأقل'; return; }

  cfg = { ...cfg, url, username, cycles: [...selected] };
  store.save(cfg);

  $('runBtn').disabled = true;
  try {
    await api(`/repos/${cfg.repo}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ref: 'main',
        inputs: { base_url: url, cycles: [...selected].join(','), username, password },
      }),
    });
    $('password').value = '';
    dispatchedAt = Date.now();
    currentRun = null;
    cfg = { ...cfg, pending: { at: dispatchedAt, runId: null } };
    store.save(cfg);
    show('progress');
    $('runState').textContent = 'في الطابور…';
    $('barFill').style.width = '8%';
    $('runLink').href = `https://github.com/${cfg.repo}/actions/workflows/${WORKFLOW}`;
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
      const list = await api(`/repos/${cfg.repo}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=10`);
      const mine = (list.workflow_runs || []).find((r) => new Date(r.created_at).getTime() >= dispatchedAt - 90000);
      if (!mine) { $('runState').textContent = 'مستني GitHub يبدأ الرن…'; return; }
      currentRun = mine;
      cfg = { ...cfg, pending: { ...(cfg.pending || {}), runId: mine.id } };
      store.save(cfg);
      $('runLink').href = mine.html_url;
    } else {
      currentRun = await api(`/repos/${cfg.repo}/actions/runs/${currentRun.id}`);
    }
    const secs = Math.round((Date.now() - dispatchedAt) / 1000);
    $('elapsed').textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    $('runMeta').textContent = `الرن #${currentRun.run_number} · ${currentRun.status === 'queued' ? 'في الطابور' : currentRun.status === 'in_progress' ? 'بيشتغل' : 'خلص'}`;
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

async function loadResults(run) {
  show('results');
  $('reportLink').href = run.html_url;
  $('summary').textContent = 'بجيب النتيجة…';
  $('results').innerHTML = '';
  let data = null;
  for (let i = 0; i < 6 && !data; i++) {
    try {
      const file = await api(`/repos/${cfg.repo}/contents/results/latest.json?ref=main&t=${Date.now()}`);
      const text = decodeURIComponent(escape(atob(file.content.replace(/\n/g, ''))));
      const parsed = JSON.parse(text);
      if (!parsed.runId || String(parsed.runId) === String(run.id)) data = parsed;
    } catch (e) { /* retry */ }
    if (!data) await new Promise((r) => setTimeout(r, 4000));
  }

  delete cfg.pending;
  store.save(cfg);
  if (!data || !data.cycles || !data.cycles.length) {
    $('summary').textContent = (data && data.error) ? data.error : run.conclusion === 'success' ? 'الرن خلص بس مفيش نتيجة مسجلة.' : 'الرن وقف قبل ما يخلص — افتح الرن على GitHub تشوف السبب.';
    return;
  }

  const t = data.totals || { pass: 0, fail: 0, checks: 0 };
  $('summary').textContent = `${data.cycles.length} دورة · ${t.checks || 0} تحقق · ${t.pass || 0} نجح · ${t.fail || 0} فشل`;
  const badge = (s) => (s === 'سليمة' ? 'pass' : s === 'متعطلة' ? 'blocked' : 'fail');
  $('results').innerHTML = `<table class="res"><thead><tr><th>الدورة</th><th>الحالة</th><th>فشل</th></tr></thead><tbody>${
    data.cycles.map((c) => `<tr>
      <td>${c.ar}${c.reasons && c.reasons.length ? `<ul class="reasons">${c.reasons.slice(0, 2).map((r) => `<li>${String(r).slice(0, 140)}</li>`).join('')}</ul>` : ''}</td>
      <td><span class="badge ${badge(c.status)}">${c.status}</span></td>
      <td class="nowrap">${c.fail}${c.total ? `<span class="muted small"> / ${c.total}</span>` : ''}</td>
    </tr>`).join('')}</tbody></table>`;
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
  $('runLink').href = `https://github.com/${cfg.repo}/actions/workflows/${WORKFLOW}`;
  pollTimer = setInterval(poll, 5000);
  poll();
  return true;
}

if (!cfg.token) { initSetup(); show('setup'); }
else if (!resumeIfRunning()) { initRun(); show('run'); }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
