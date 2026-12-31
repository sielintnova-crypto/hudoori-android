import { t, setLang, getLang, months, monthsShort, weekdaysShort, weekdaysLong, fmtDateLong, fmtDur } from './i18n.js';
import { loadStore, saveStore, defaultStore, serializeBackup, parseBackup, loadNotifState, saveNotifState, clearStore } from './store.js';
import { pad2, parseHM, fmtHM, dateKey, keyToDate, makeKey, daysInMonth, analyzeDay, monthSummary, sixMonth } from './calc.js';
import { buildMonthlyReportPdf } from './pdf.js';

let store = loadStore();
setLang(store.settings.lang);

const ui = {
  view: 'home',
  cal: null,
  rep: null,
  sheetKey: null,
  installEvt: null,
  busy: false,
};
{
  const d = new Date();
  ui.cal = { y: d.getFullYear(), m: d.getMonth() + 1 };
  ui.rep = { y: d.getFullYear(), m: d.getMonth() + 1 };
}

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const isRtl = () => getLang() === 'ar';
const prevCh = () => (isRtl() ? '›' : '‹');
const nextCh = () => (isRtl() ? '‹' : '›');

function hms(sec) {
  const s = Math.max(0, Math.floor(sec));
  return Math.floor(s / 3600) + ':' + pad2(Math.floor((s % 3600) / 60)) + ':' + pad2(s % 60);
}

const svg = (p, sw = 2.2) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;

const I = {
  logo: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/>', 2),
  home: svg('<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V9.5"/><path d="M9.5 21v-6h5v6"/>', 1.9),
  cal: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>', 1.9),
  report: svg('<path d="M3.5 20.5h17"/><path d="M7.5 20.5v-6.5"/><path d="M12 20.5V5.5"/><path d="M16.5 20.5v-9.5"/>', 2.1),
  settings: svg('<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h6M14 17h6"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="12" cy="17" r="2"/>', 1.9),
  check: svg('<path d="M4.5 12.5l5 5L19.5 6.5"/>', 2.6),
  out: svg('<path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>', 2.2),
  edit: svg('<path d="M12 20h9"/><path d="M16.6 3.6a2.1 2.1 0 0 1 3 3L7 19.2 3 20l.8-4Z"/>', 2),
  pdf: svg('<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 21h16"/>', 2.2),
  import: svg('<path d="M12 3v12"/><path d="m8 11 4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>', 2.2),
  share: svg('<path d="M12 16V4"/><path d="m8 8 4-4 4 4"/><path d="M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>', 2.2),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 2),
  arrow: svg('<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>', 2.2),
  trash: svg('<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6.5 7l1 13a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1l1-13"/>', 2),
  mail: svg('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>', 1.9),
  chat: svg('<path d="M21 12a8 8 0 0 1-8 8H4l2.5-3A8 8 0 1 1 21 12Z"/><path d="M8.5 11h7M8.5 14h4"/>', 1.9),
};

function toast(msg, ms = 2600) {
  const root = $('#toastRoot');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 250);
  }, ms);
}

function downloadBlob(blob, filename) {
  // Android APK: hand the file to the native side (saves into Downloads).
  if (window.HudooriAndroid && window.HudooriAndroid.saveBase64) {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const b64 = String(fr.result || '').split(',')[1] || '';
        const res = window.HudooriAndroid.saveBase64(filename, blob.type || 'application/octet-stream', b64);
        if (res !== 'ok') toast('Save failed: ' + res, 5000);
      } catch (e) {
        console.error('native save failed', e);
      }
    };
    fr.onerror = () => toast('Save failed', 4000);
    fr.readAsDataURL(blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function applyLang() {
  const lang = getLang();
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = t('docTitle');
}

function dayInfo(key, now = new Date()) {
  return analyzeDay(key, store.days[key], store.settings, now, store.installedAt);
}

function badge(status) {
  if (!status || status === 'empty') return '';
  const cap = status[0].toUpperCase() + status.slice(1);
  return `<span class="badge st-${status}">${t('st' + cap)}</span>`;
}

// ---------- Tab bar ----------

function renderTabbar() {
  const tabs = [
    ['home', I.home, t('tabHome')],
    ['calendar', I.cal, t('tabCalendar')],
    ['report', I.report, t('tabReport')],
    ['settings', I.settings, t('tabSettings')],
  ];
  $('#tabbar').innerHTML = tabs
    .map(([id, ic, label]) => `<button class="tab ${ui.view === id ? 'on' : ''}" data-tab="${id}">${ic}<span>${label}</span></button>`)
    .join('');
  $$('#tabbar .tab').forEach((b) =>
    b.addEventListener('click', () => {
      if (ui.view === b.dataset.tab) return;
      ui.view = b.dataset.tab;
      renderTabbar();
      renderView();
      window.scrollTo(0, 0);
    }),
  );
}

function goTab(id) {
  ui.view = id;
  renderTabbar();
  renderView();
  window.scrollTo(0, 0);
}

function renderApp() {
  applyLang();
  renderTabbar();
  renderView();
}

function renderView() {
  if (ui.view === 'home') renderHome();
  else if (ui.view === 'calendar') renderCalendar();
  else if (ui.view === 'report') renderReport();
  else renderSettings();
}

// ---------- Home ----------

function renderHome() {
  const now = new Date();
  const key = dateKey(now);
  const rec = store.days[key];
  const info = dayInfo(key, now);
  const s = store.settings;
  const ms = monthSummary(now.getFullYear(), now.getMonth() + 1, store, now);

  let main = '';
  if (info.live) {
    main = `
      <div class="live-card">
        <div class="live-top"><span class="live-pulse"></span>${t('liveTitle')}</div>
        <div class="live-time" id="liveDur">0:00:00</div>
        <div class="progress"><i id="liveBar" style="width:0%"></i></div>
        <div class="live-meta">
          <span>${t('checkedInAt')}: <b>${esc(rec.in)}</b></span>
          ${badge(info.arrival)}
          ${info.type === 'holiday' ? `<span class="x2">${t('holidayWorkNote')}</span>` : ''}
        </div>
        <div class="live-extra" id="liveExtra"></div>
      </div>
      <button class="btn-main btn-out" id="btnAtt">${I.out}<span>${t('btnCheckOut')}</span></button>
      <p class="hint center">${t('hintCheckOut')}</p>`;
  } else if (info.hasIn && info.hasOut) {
    main = `
      <div class="card done-card">
        <div class="done-head"><span class="done-title">${t('todaySummary')}</span>${badge(info.status)}</div>
        <div class="stats three">
          <div class="stat"><b>${fmtDur(info.workedMin)}</b><span>${t('mWorked')}</span></div>
          <div class="stat ${info.overtimeMin ? 'pos' : ''}"><b>${info.overtimeMin ? '+' + fmtDur(info.overtimeMin) : '0'}</b><span>${t('mOvertime')}</span></div>
          <div class="stat ${info.lateMin ? 'neg' : ''}"><b>${info.lateMin ? fmtDur(info.lateMin) : '0'}</b><span>${t('mLate')}</span></div>
          ${info.earlyMin ? `<div class="stat neg"><b>${fmtDur(info.earlyMin)}</b><span>${t('mEarly')}</span></div>` : ''}
        </div>
        <div class="done-meta">
          <span>${t('fieldIn')}: <b>${esc(rec.in)}</b></span>
          <span>${t('fieldOut')}: <b>${esc(rec.out)}</b></span>
        </div>
        <button class="btn btn-outline btn-sm" id="btnEditToday">${I.edit} ${t('editToday')}</button>
      </div>`;
  } else {
    main = `
      ${info.type === 'holiday' ? `<div class="note-banner">${t('holidayTodayNote')}</div>` : ''}
      ${info.type === 'leave' ? `<div class="note-banner neutral">${badge('leave')}</div>` : ''}
      <button class="btn-main btn-in" id="btnAtt">${I.check}<span>${t('btnCheckIn')}</span></button>
      <p class="hint center">${t('hintCheckIn')}</p>`;
  }

  const monthLabel = `${months()[now.getMonth()]} ${now.getFullYear()}`;

  $('#view').innerHTML = `
    <div class="home-top">
      <div class="brand"><span class="brand-logo">${I.logo}</span><span>${t('appName')}</span></div>
      <span class="sched-chip">${I.clock}<span dir="ltr">${esc(s.workStart)} – ${esc(s.workEnd)}</span></span>
    </div>
    <div class="clock-wrap">
      <div class="clock-date">${fmtDateLong(now)}</div>
      <div class="clock-time" id="clockNow">${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}</div>
    </div>
    ${main}
    <section class="card m-card">
      <div class="card-head">
        <h3>${t('monthSoFar')} <small class="muted">· ${monthLabel}</small></h3>
        <button class="link" id="btnGoReport">${t('viewReport')}<span class="flip">${I.arrow}</span></button>
      </div>
      <div class="stats three">
        <div class="stat"><b>${ms.workedDays}</b><span>${t('mDays')}</span></div>
        <div class="stat"><b>${fmtDur(ms.workedMin + ms.liveWorkedMin)}</b><span>${t('mHours')}</span></div>
        <div class="stat ${ms.overtimeMin ? 'pos' : ''}"><b>${ms.overtimeMin ? '+' + fmtDur(ms.overtimeMin) : '0'}</b><span>${t('mOvertime')}</span></div>
      </div>
    </section>`;

  const btnAtt = $('#btnAtt');
  if (btnAtt) btnAtt.addEventListener('click', toggleAttendance);
  const btnEdit = $('#btnEditToday');
  if (btnEdit) btnEdit.addEventListener('click', () => openSheet(dateKey(new Date())));
  const btnRep = $('#btnGoReport');
  if (btnRep)
    btnRep.addEventListener('click', () => {
      const d = new Date();
      ui.rep = { y: d.getFullYear(), m: d.getMonth() + 1 };
      goTab('report');
    });

  updateLiveUI();
}

function toggleAttendance() {
  const now = new Date();
  const key = dateKey(now);
  const rec = { ...(store.days[key] || {}) };
  if (!rec.in) {
    rec.in = fmtHM(now.getHours() * 60 + now.getMinutes());
    delete rec.out;
  } else if (!rec.out) {
    rec.out = fmtHM(now.getHours() * 60 + now.getMinutes());
  } else {
    return;
  }
  store.days[key] = rec;
  saveStore(store);
  renderView();
  checkNotifications(now);
}

function updateLiveUI() {
  const el = $('#liveDur');
  if (!el) return;
  const now = new Date();
  const key = dateKey(now);
  const rec = store.days[key];
  if (!rec || !rec.in || rec.out) return;
  const s = store.settings;
  const inMin = parseHM(rec.in);
  if (inMin == null) return;
  const start = parseHM(s.workStart) ?? 480;
  const end = parseHM(s.workEnd) ?? 960;
  const daily = Math.max(1, end - start);
  let nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  if (nowMin < inMin) nowMin += 1440;
  const sec = Math.max(0, (nowMin - inMin) * 60);
  el.textContent = hms(sec);
  const bar = $('#liveBar');
  if (bar) bar.style.width = Math.min(100, ((sec / 60) / daily) * 100) + '%';
  const extra = $('#liveExtra');
  if (extra) {
    const rem = end - nowMin;
    if (rem > 0) {
      extra.textContent = `${t('remainingToday')}: ${hms(rem * 60)}`;
      extra.classList.remove('pos');
    } else {
      extra.textContent = `${t('overtimeSoFar')}: +${hms(-rem * 60)}`;
      extra.classList.add('pos');
    }
  }
}

// ---------- Calendar ----------

function renderCalendar() {
  const { y, m } = ui.cal;
  const now = new Date();
  const todayKey = dateKey(now);
  const dim = daysInMonth(y, m);
  const firstWd = keyToDate(makeKey(y, m, 1)).getDay();

  let cells = '';
  for (let i = 0; i < firstWd; i++) cells += '<span class="cell blank"></span>';
  for (let d = 1; d <= dim; d++) {
    const key = makeKey(y, m, d);
    const info = dayInfo(key, now);
    const cls = ['onTime', 'grace', 'late', 'absent', 'holiday', 'holidayWorked', 'leave', 'leaveWorked', 'pending', 'future', 'na'].includes(info.status)
      ? info.status
      : 'empty';
    cells += `<button class="cell st-${cls} ${key === todayKey ? 'today' : ''}" data-key="${key}" aria-label="${key}">
      <span class="dn">${d}</span><span class="st-bar"></span>
      ${info.assumedOut ? '<i class="mk-auto">!</i>' : ''}${info.live ? '<i class="mk-live"></i>' : ''}
    </button>`;
  }

  const legendStatuses = ['onTime', 'grace', 'late', 'absent', 'holidayWorked', 'holiday', 'leave'];
  const legend = legendStatuses
    .map((st) => `<span class="lg"><i class="dot st-${st}"></i>${t('st' + st[0].toUpperCase() + st.slice(1))}</span>`)
    .join('');

  $('#view').innerHTML = `
    <div class="page-head">
      <h2>${t('tabCalendar')}</h2>
      <button class="btn btn-outline btn-sm" id="calToday">${t('btnToday')}</button>
    </div>
    <div class="card cal-card">
      <div class="month-nav">
        <button class="nav-btn" id="calPrev" aria-label="${t('prevMonth')}">${prevCh()}</button>
        <b class="month-title">${months()[m - 1]} ${y}</b>
        <button class="nav-btn" id="calNext" aria-label="${t('nextMonth')}">${nextCh()}</button>
      </div>
      <div class="cal-grid">
        ${weekdaysShort().map((w) => `<span class="cal-wd">${w}</span>`).join('')}
        ${cells}
      </div>
    </div>
    <div class="card legend-card"><div class="legend">${legend}</div></div>
    <p class="hint center">${t('calHint')}</p>`;

  $('#calPrev').addEventListener('click', () => shiftMonth('cal', -1));
  $('#calNext').addEventListener('click', () => shiftMonth('cal', 1));
  $('#calToday').addEventListener('click', () => {
    const d = new Date();
    ui.cal = { y: d.getFullYear(), m: d.getMonth() + 1 };
    renderView();
  });
  $$('#view .cell[data-key]').forEach((c) => c.addEventListener('click', () => openSheet(c.dataset.key)));
}

function shiftMonth(which, delta) {
  const cur = ui[which];
  let m = cur.m + delta;
  let y = cur.y;
  if (m < 1) {
    m = 12;
    y--;
  } else if (m > 12) {
    m = 1;
    y++;
  }
  ui[which] = { y, m };
  renderView();
}

// ---------- Day sheet ----------

function openSheet(key) {
  ui.sheetKey = key;
  const now = new Date();
  const rec = store.days[key];
  const info = analyzeDay(key, rec, store.settings, now, store.installedAt);
  const date = keyToDate(key);

  let stats = '';
  if (info.hasIn) {
    stats = `
      <div class="sh-stats">
        <div><b>${fmtHM(info.inMin)}</b><span>${t('fieldIn')}</span></div>
        <div><b>${info.hasOut && !info.live ? fmtHM(info.outMin % 1440) : '—'}</b><span>${t('fieldOut')}</span></div>
        <div><b>${fmtDur(info.workedMin)}</b><span>${t('workedLabel')}</span></div>
        ${info.overtimeMin > 0 ? `<div class="pos"><b>+${fmtDur(info.overtimeMin)}</b><span>${t('mOvertime')}</span></div>` : ''}
        ${info.lateMin > 0 ? `<div class="neg"><b>${fmtDur(info.lateMin)}</b><span>${t('mLate')}</span></div>` : ''}
        ${info.earlyMin > 0 ? `<div class="neg"><b>${fmtDur(info.earlyMin)}</b><span>${t('mEarly')}</span></div>` : ''}
      </div>`;
    if (info.live) stats += `<div class="note info">${t('liveNote')}</div>`;
    if (info.assumedOut) stats += `<div class="note warn">${t('autoNote')}</div>`;
    if (info.note) stats += `<div class="note">${esc(info.note)}</div>`;
  } else {
    stats = `<div class="note">${t('noRecord')}</div>`;
  }

  const badgeHtml = `${badge(info.status)}${info.live ? `<span class="badge st-live">${t('stLive')}</span>` : ''}`;

  $('#sheetRoot').innerHTML = `
    <div class="backdrop" id="sheetBackdrop">
      <div class="sheet" role="dialog" aria-modal="true">
        <div class="grab"></div>
        <div class="sh-head">
          <div>
            <div class="sh-date">${fmtDateLong(date)}</div>
            <div class="sh-badges">${badgeHtml}</div>
          </div>
          <button class="icon-btn" id="shClose" aria-label="${t('btnCancel')}">✕</button>
        </div>
        ${stats}
        <form id="dayForm" class="sh-form" novalidate>
          <label class="fld"><span>${t('dayType')}</span>
            <select name="type">
              <option value="">${t('typeDefault')}</option>
              <option value="holiday" ${rec?.type === 'holiday' ? 'selected' : ''}>${t('typeHoliday')}</option>
              <option value="leave" ${rec?.type === 'leave' ? 'selected' : ''}>${t('typeLeave')}</option>
            </select>
          </label>
          <div class="row2">
            <label class="fld"><span>${t('fieldIn')}</span><input type="time" name="in" value="${esc(rec?.in || '')}"></label>
            <label class="fld"><span>${t('fieldOut')}</span><input type="time" name="out" value="${esc(rec?.out || '')}"></label>
          </div>
          <label class="fld"><span>${t('fieldNote')}</span><input type="text" name="note" maxlength="120" value="${esc(rec?.note || '')}"></label>
          <div class="sh-actions">
            <button type="submit" class="btn btn-primary">${t('btnSave')}</button>
            ${rec ? `<button type="button" class="btn btn-danger-ghost" id="btnClearDay">${t('btnClearDay')}</button>` : ''}
          </div>
        </form>
      </div>
    </div>`;

  const backdrop = $('#sheetBackdrop');
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeSheet();
  });
  $('#shClose').addEventListener('click', closeSheet);
  const form = $('#dayForm');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const type = String(fd.get('type') || '');
    const inV = String(fd.get('in') || '').trim();
    const outV = String(fd.get('out') || '').trim();
    const note = String(fd.get('note') || '').trim();
    if (outV && !inV) {
      toast(t('errNeedIn'));
      return;
    }
    const nrec = {};
    if (type === 'holiday' || type === 'leave') nrec.type = type;
    if (inV) nrec.in = inV;
    if (outV) nrec.out = outV;
    if (note) nrec.note = note;
    if (Object.keys(nrec).length === 0) delete store.days[key];
    else store.days[key] = nrec;
    saveStore(store);
    closeSheet();
    toast(t('savedToast'));
    renderView();
  });
  const btnClear = $('#btnClearDay');
  if (btnClear) {
    btnClear.addEventListener('click', () => {
      delete store.days[key];
      saveStore(store);
      closeSheet();
      toast(t('clearedDay'));
      renderView();
    });
  }
}

function closeSheet() {
  ui.sheetKey = null;
  $('#sheetRoot').innerHTML = '';
}

// ---------- Report ----------

function barsHtml(items, valFn, fmt, cls) {
  const vals = items.map(valFn);
  const max = Math.max(...vals, 1);
  return (
    `<div class="bars ${cls}">` +
    items
      .map((it, i) => {
        const v = vals[i];
        const h = Math.round((v / max) * 100);
        return `<div class="bcol ${it.current ? 'cur' : ''}">
          <span class="bv">${v > 0 ? fmt(v) : ''}</span>
          <div class="btrack"><div class="bbar" style="height:${v > 0 ? Math.max(3, h) : 0}%"></div></div>
          <span class="bl">${monthsShort()[it.month - 1]}</span>
        </div>`;
      })
      .join('') +
    '</div>'
  );
}

function canShareFiles() {
  try {
    return !!(navigator.canShare && navigator.share);
  } catch {
    return false;
  }
}

function summaryLines(y, m) {
  const sum = monthSummary(y, m, store, new Date());
  const s = store.settings;
  const lines = [];
  if (s.name) lines.push(`${t('fName')}: ${s.name}`);
  if (s.jobTitle) lines.push(`${t('fJob')}: ${s.jobTitle}`);
  lines.push(`${t('daysWorked')}: ${sum.workedDays}/${sum.scheduledWorkdays}`);
  lines.push(`${t('totalHours')}: ${fmtDur(sum.workedMin)}`);
  lines.push(`${t('totalOvertime')}: ${fmtDur(sum.overtimeMin)}`);
  lines.push(`${t('lateTimes')}: ${sum.lateCount}${sum.lateMin ? ' (' + fmtDur(sum.lateMin) + ')' : ''}`);
  lines.push(`${t('absentDaysLabel')}: ${sum.absentDays}`);
  if (sum.holidayWorkedMin > 0) lines.push(`${t('holidayWorkedLabel')}: ${fmtDur(sum.holidayWorkedMin)}`);
  return lines;
}

function renderReport() {
  const { y, m } = ui.rep;
  const now = new Date();
  const sum = monthSummary(y, m, store, now);
  const six = sixMonth(store, now);
  const label = `${months()[m - 1]} ${y}`;

  $('#view').innerHTML = `
    <div class="page-head"><h2>${t('tabReport')}</h2></div>
    <div class="month-nav card bare">
      <button class="nav-btn" id="repPrev" aria-label="${t('prevMonth')}">${prevCh()}</button>
      <b class="month-title">${label}</b>
      <button class="nav-btn" id="repNext" aria-label="${t('nextMonth')}">${nextCh()}</button>
    </div>
    <section class="card">
      <div class="card-head"><h3>${t('attendanceSummary')}</h3></div>
      <div class="stats three">
        <div class="stat"><b>${sum.workedDays} / ${sum.scheduledWorkdays}</b><span>${t('daysWorked')}</span></div>
        <div class="stat"><b>${fmtDur(sum.workedMin)}</b><span>${t('totalHours')}</span></div>
        <div class="stat ${sum.overtimeMin ? 'pos' : ''}"><b>${sum.overtimeMin ? '+' + fmtDur(sum.overtimeMin) : '0'}</b><span>${t('totalOvertime')}</span></div>
        <div class="stat ${sum.lateCount ? 'neg' : ''}"><b>${sum.lateCount}</b><span>${t('lateTimes')}${sum.lateMin ? ' · ' + fmtDur(sum.lateMin) : ''}</span></div>
        <div class="stat ${sum.absentDays ? 'neg' : ''}"><b>${sum.absentDays}</b><span>${t('absentDaysLabel')}</span></div>
        <div class="stat"><b>${sum.holidayWorkedMin ? fmtDur(sum.holidayWorkedMin) : '0'}</b><span>${t('holidayWorkedLabel')}</span></div>
      </div>
    </section>
    <section class="card">
      <div class="card-head"><h3>${t('sixMonths')}</h3></div>
      <div class="chart-title">${t('chartHours')}</div>
      ${barsHtml(six, (it) => Math.round(it.hours * 10) / 10, (v) => String(v), 'hours-chart')}
    </section>
    <div class="report-actions">
      <button class="btn btn-primary btn-lg" id="btnPdf">${I.pdf} ${t('exportPdf')}</button>
      ${canShareFiles() ? `<button class="btn btn-outline btn-lg" id="btnShare">${I.share} ${t('sharePdf')}</button>` : ''}
      <button class="btn btn-outline btn-lg" id="btnEmail">${I.mail} ${t('btnEmail')}</button>
      <button class="btn btn-outline btn-lg" id="btnText">${I.chat} ${t('btnText')}</button>
    </div>`;

  $('#repPrev').addEventListener('click', () => shiftMonth('rep', -1));
  $('#repNext').addEventListener('click', () => shiftMonth('rep', 1));
  $('#btnPdf').addEventListener('click', () => exportPdf(false));
  const btnShare = $('#btnShare');
  if (btnShare) btnShare.addEventListener('click', () => exportPdf(true));
  $('#btnEmail').addEventListener('click', () => sendReportEmail());
  $('#btnText').addEventListener('click', () => shareSummaryText());
}

function sendReportEmail() {
  const { y, m } = ui.rep;
  const email = (store.settings.reportEmail || '').trim();
  if (!email) {
    toast(t('emailNotSet'));
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    toast(t('emailInvalid'));
    return;
  }
  const label = `${months()[m - 1]} ${y}`;
  const subject = t('mailSubject', { month: label });
  const body = summaryLines(y, m).join('\n');
  window.location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

async function shareSummaryText() {
  const { y, m } = ui.rep;
  const label = `${months()[m - 1]} ${y}`;
  const title = t('mailSubject', { month: label });
  const text = `${title}\n${summaryLines(y, m).join('\n')}`;
  try {
    if (navigator.share) {
      await navigator.share({ title, text });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast(t('textCopied'));
  } catch {
    toast(text, 6000);
  }
}

async function exportPdf(share) {
  if (ui.busy) return;
  const { y, m } = ui.rep;
  const pdfBtn = $('#btnPdf');
  const shareBtn = $('#btnShare');
  const btns = [pdfBtn, shareBtn].filter(Boolean);
  const prev = btns.map((b) => b.innerHTML);
  ui.busy = true;
  btns.forEach((b) => (b.disabled = true));
  if (pdfBtn) pdfBtn.innerHTML = t('pdfWorking');
  try {
    const blob = await buildMonthlyReportPdf({ y, m, store });
    const name = `hudoori-report-${y}-${pad2(m)}.pdf`;
    let handled = false;
    if (share && navigator.canShare && navigator.share) {
      try {
        const file = new File([blob], name, { type: 'application/pdf' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: t('shareTitle') });
          handled = true;
        }
      } catch (e) {
        if (e && e.name === 'AbortError') handled = true;
      }
    }
    if (!handled) {
      downloadBlob(blob, name);
      toast(t('pdfDone'));
    }
  } catch (e) {
    console.error('PDF error', e);
    toast(t('pdfFailed'));
  } finally {
    ui.busy = false;
    btns.forEach((b, i) => {
      b.disabled = false;
      b.innerHTML = prev[i];
    });
  }
}

// ---------- Settings ----------

function notifStatus() {
  const cfg = store.settings.notif;
  if (!('Notification' in window)) return { cls: 'off', text: t('notifUnsupported') };
  let p = 'default';
  try {
    p = Notification.permission;
  } catch {
    return { cls: 'off', text: t('notifUnsupported') };
  }
  if (p === 'denied') return { cls: 'denied', text: t('notifDenied') };
  if (p === 'granted' && cfg.enabled) return { cls: 'on', text: t('notifOn') };
  return { cls: 'off', text: t('notifOff') };
}

function renderSettings() {
  const s = store.settings;
  const cfg = s.notif;
  const ns = notifStatus();

  $('#view').innerHTML = `
    <div class="page-head"><h2>${t('tabSettings')}</h2></div>

    <section class="card">
      <h3 class="sec-title">${t('secPersonal')}</h3>
      <label class="fld"><span>${t('fName')}</span><input id="setName" type="text" autocomplete="name" value="${esc(s.name)}"></label>
      <label class="fld"><span>${t('fJob')}</span><input id="setJob" type="text" value="${esc(s.jobTitle)}"></label>
      <label class="fld"><span>${t('fEmail')}</span><input id="setEmail" type="email" inputmode="email" autocomplete="email" dir="ltr" placeholder="name@example.com" value="${esc(s.reportEmail || '')}"></label>
    </section>

    <section class="card">
      <h3 class="sec-title">${t('secSchedule')}</h3>
      <div class="row2">
        <label class="fld"><span>${t('fStart')}</span><input id="setStart" type="time" value="${esc(s.workStart)}"></label>
        <label class="fld"><span>${t('fEnd')}</span><input id="setEnd" type="time" value="${esc(s.workEnd)}"></label>
      </div>
      <label class="fld"><span>${t('fGrace')}</span><input id="setGrace" type="number" inputmode="numeric" min="0" max="180" step="1" value="${+s.grace || 0}"><small>${t('graceHint')}</small></label>
      <div class="fld"><span>${t('fWorkDays')}</span>
        <div class="wd-row">
          ${weekdaysShort()
            .map(
              (w, i) =>
                `<label class="wd-chip"><input type="checkbox" data-wd="${i}" ${s.workDays.includes(i) ? 'checked' : ''}><span>${w}</span></label>`,
            )
            .join('')}
        </div>
      </div>
    </section>

    <section class="card">
      <h3 class="sec-title">${t('secGeneral')}</h3>
      <label class="fld"><span>${t('fLang')}</span>
        <select id="setLang">
          <option value="ar" ${s.lang === 'ar' ? 'selected' : ''}>العربية</option>
          <option value="en" ${s.lang === 'en' ? 'selected' : ''}>English</option>
          <option value="ru" ${s.lang === 'ru' ? 'selected' : ''}>Русский</option>
        </select>
      </label>
    </section>

    <section class="card">
      <h3 class="sec-title">${t('secNotif')}</h3>
      <div class="frow">
        <div><b>${t('fNotifEnable')}</b><br><small class="nstat ${ns.cls}">${ns.text}</small></div>
        <button class="btn btn-sm ${cfg.enabled ? 'btn-outline' : 'btn-primary'}" id="notifBtn">${cfg.enabled ? t('btnDisable') : t('btnEnable')}</button>
      </div>
      <label class="frow check"><span>${t('notifPre')}</span><input type="checkbox" id="nPre" ${cfg.preStart ? 'checked' : ''}></label>
      <label class="fld slim"><span>${t('notifPreMin')}</span><input id="nPreMin" type="number" inputmode="numeric" min="1" max="180" value="${+cfg.preStartMin || 15}"></label>
      <label class="frow check"><span>${t('notifGrace')}</span><input type="checkbox" id="nGrace" ${cfg.endGrace ? 'checked' : ''}></label>
      <label class="frow check"><span>${t('notifForgot')}</span><input type="checkbox" id="nForgot" ${cfg.forgotOut ? 'checked' : ''}></label>
      <label class="fld slim"><span>${t('notifForgotMin')}</span><input id="nForgotMin" type="number" inputmode="numeric" min="5" max="300" value="${+cfg.forgotMin || 30}"></label>
      <p class="hint">${t('notifIosHint')}</p>
    </section>

    <section class="card">
      <h3 class="sec-title">${t('secData')}</h3>
      <div class="stack">
        <button class="btn btn-outline" id="btnExport">${I.pdf} ${t('exportJson')}</button>
        <button class="btn btn-outline" id="btnImport">${I.import} ${t('importJson')}</button>
        <input type="file" id="fileImport" accept=".json,application/json" hidden>
        <button class="btn btn-danger-ghost" id="btnReset">${I.trash} ${t('resetData')}</button>
      </div>
    </section>

    <section class="card about">
      <h3 class="sec-title">${t('secAbout')}</h3>
      <p>${t('aboutP1')}</p>
      <p>${t('aboutP2')}</p>
      <p class="hint">${t('installIos')}</p>
      <p class="hint">${t('installAndroid')}</p>
      ${ui.installEvt ? `<button class="btn btn-primary" id="btnInstall">${t('installBtn')}</button>` : ''}
      <p class="ver">${t('versionLabel')} 1.0.0</p>
    </section>`;

  bindSettings();
}

function bindSettings() {
  const s = store.settings;
  const on = (id, ev, fn) => {
    const el = $('#' + id);
    if (el) el.addEventListener(ev, () => fn(el));
  };

  on('setName', 'input', (el) => {
    s.name = el.value;
    saveStore(store);
  });
  on('setJob', 'input', (el) => {
    s.jobTitle = el.value;
    saveStore(store);
  });
  on('setEmail', 'input', (el) => {
    s.reportEmail = el.value.trim();
    saveStore(store);
  });

  const timeChange = (id, key) =>
    on(id, 'change', (el) => {
      const start = key === 'workStart' ? el.value : s.workStart;
      const end = key === 'workEnd' ? el.value : s.workEnd;
      if ((parseHM(start) ?? 0) >= (parseHM(end) ?? 1440)) {
        toast(t('errSchedule'));
        el.value = s[key];
        return;
      }
      s[key] = el.value;
      saveStore(store);
    });
  timeChange('setStart', 'workStart');
  timeChange('setEnd', 'workEnd');

  on('setGrace', 'change', (el) => {
    s.grace = Math.min(180, Math.max(0, Math.round(Number(el.value) || 0)));
    el.value = s.grace;
    saveStore(store);
  });

  $$('.wd-chip input').forEach((cb) =>
    cb.addEventListener('change', () => {
      s.workDays = $$('.wd-chip input')
        .filter((c) => c.checked)
        .map((c) => Number(c.dataset.wd))
        .sort((a, b) => a - b);
      saveStore(store);
    }),
  );

  on('setLang', 'change', (el) => {
    s.lang = el.value;
    setLang(s.lang);
    saveStore(store);
    renderApp();
  });

  on('notifBtn', 'click', () => toggleNotifications());
  on('nPre', 'change', (el) => {
    s.notif.preStart = el.checked;
    saveStore(store);
  });
  on('nPreMin', 'change', (el) => {
    s.notif.preStartMin = Math.min(180, Math.max(1, Math.round(Number(el.value) || 15)));
    el.value = s.notif.preStartMin;
    saveStore(store);
  });
  on('nGrace', 'change', (el) => {
    s.notif.endGrace = el.checked;
    saveStore(store);
  });
  on('nForgot', 'change', (el) => {
    s.notif.forgotOut = el.checked;
    saveStore(store);
  });
  on('nForgotMin', 'change', (el) => {
    s.notif.forgotMin = Math.min(300, Math.max(5, Math.round(Number(el.value) || 30)));
    el.value = s.notif.forgotMin;
    saveStore(store);
  });

  on('btnExport', 'click', () => {
    const blob = new Blob([serializeBackup(store)], { type: 'application/json' });
    downloadBlob(blob, `hudoori-backup-${dateKey(new Date())}.json`);
    toast(t('exportOk'));
  });
  on('btnImport', 'click', () => $('#fileImport').click());
  on('fileImport', 'change', async (el) => {
    const f = el.files && el.files[0];
    el.value = '';
    if (!f) return;
    try {
      const text = await f.text();
      const parsed = parseBackup(text);
      if (!confirm(t('importConfirm'))) return;
      store = parsed;
      setLang(store.settings.lang);
      saveStore(store);
      renderApp();
      toast(t('importOk'));
    } catch {
      toast(t('importInvalid'));
    }
  });
  on('btnReset', 'click', () => {
    if (!confirm(t('resetConfirm'))) return;
    store = defaultStore();
    setLang('ar');
    clearStore();
    saveStore(store);
    renderApp();
    toast(t('resetOk'));
  });
  on('btnInstall', 'click', async () => {
    if (!ui.installEvt) return;
    try {
      ui.installEvt.prompt();
      await ui.installEvt.userChoice;
    } catch {
      // ignore
    }
    ui.installEvt = null;
    renderView();
  });
}

async function toggleNotifications() {
  const cfg = store.settings.notif;
  if (cfg.enabled) {
    cfg.enabled = false;
    saveStore(store);
    renderView();
    return;
  }
  if (!('Notification' in window)) {
    toast(t('notifUnsupported'));
    return;
  }
  let perm = 'default';
  try {
    perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
  } catch {
    try {
      perm = Notification.permission;
    } catch {
      perm = 'denied';
    }
  }
  if (perm === 'granted') {
    cfg.enabled = true;
    saveStore(store);
    toast(t('notifGranted'));
    sysNotify(t('appName'), t('notifOn'));
  } else {
    cfg.enabled = false;
    saveStore(store);
    toast(perm === 'denied' ? t('notifDenied') : t('notifOff'));
  }
  renderView();
}

async function sysNotify(title, body) {
  const opts = { body, icon: './icons/icon-1024.png', tag: 'hudoori-' + Date.now() };
  try {
    const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
    if (reg && reg.showNotification) {
      await reg.showNotification(title, opts);
      return;
    }
  } catch {
    // fall through to the Notification constructor
  }
  try {
    new Notification(title, opts);
  } catch {
    // iOS exposes notifications only through the service worker
  }
}

function notify(title, body) {
  toast(`${title} — ${body}`, 6500);
  if ('Notification' in window && Notification.permission === 'granted') sysNotify(title, body);
}

function checkNotifications(now) {
  const s = store.settings;
  const cfg = s.notif;
  if (!cfg.enabled) return;
  const key = dateKey(now);
  const rec = store.days[key] || {};
  const info = analyzeDay(key, rec, s, now, store.installedAt);
  let fired = loadNotifState();
  if (fired.d !== key) fired = { d: key, t: [] };

  const nowMin = now.getHours() * 60 + now.getMinutes();
  const start = parseHM(s.workStart) ?? 480;
  const end = parseHM(s.workEnd) ?? 960;
  const grace = Math.max(0, Number(s.grace) || 0);
  const hasIn = !!rec.in;
  const hasOut = !!rec.out;

  const fire = (type, title, body) => {
    if (fired.t.includes(type)) return;
    fired.t.push(type);
    saveNotifState(fired);
    notify(title, body);
  };

  if (info.type === 'workday' && !hasIn) {
    if (cfg.preStart) {
      const at = start - Math.max(0, Number(cfg.preStartMin) || 0);
      if (nowMin >= at && nowMin < start) fire('pre', t('nPreTitle'), t('nPreBody', { m: start - nowMin }));
    }
    if (cfg.endGrace) {
      const gEnd = start + grace;
      const at = Math.max(start, gEnd - 5);
      if (nowMin >= at && nowMin < gEnd) fire('grace', t('nGraceTitle'), t('nGraceBody', { m: gEnd - nowMin }));
    }
  }
  if (cfg.forgotOut && hasIn && !hasOut) {
    const at = end + Math.max(0, Number(cfg.forgotMin) || 0);
    if (nowMin >= at) fire('forgot', t('nForgotTitle'), t('nForgotBody'));
  }
}

// ---------- Ticker / init ----------

let lastDayKey = dateKey(new Date());
let lastNotifAt = 0;

function tick() {
  const now = new Date();
  const ck = $('#clockNow');
  if (ck) ck.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;
  updateLiveUI();
  const k = dateKey(now);
  if (k !== lastDayKey) {
    lastDayKey = k;
    if (!ui.sheetKey) renderView();
  }
  if (now.getTime() - lastNotifAt > 8000) {
    lastNotifAt = now.getTime();
    checkNotifications(now);
  }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  ui.installEvt = e;
  if (ui.view === 'settings') renderView();
});

// Touch-point glow: a soft specular highlight follows the finger on glass controls
const GLOW_SEL = '.btn, .btn-main, .icon-btn, .nav-btn, .tab, .cell, .wd-chip span';
document.addEventListener(
  'pointerdown',
  (e) => {
    const el = e.target instanceof Element ? e.target.closest(GLOW_SEL) : null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    el.style.setProperty('--tx', Math.round(((e.clientX - r.left) / r.width) * 100) + '%');
    el.style.setProperty('--ty', Math.round(((e.clientY - r.top) / r.height) * 100) + '%');
    el.classList.add('pressed');
    const clear = () => el.classList.remove('pressed');
    el.addEventListener('pointerup', clear, { once: true });
    el.addEventListener('pointercancel', clear, { once: true });
  },
  { passive: true },
);

// Floating capsule condenses slightly while content scrolls beneath it
window.addEventListener(
  'scroll',
  () => {
    const tb = $('#tabbar');
    if (tb) tb.classList.toggle('compact', window.scrollY > 24);
  },
  { passive: true },
);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (!ui.sheetKey) {
    lastDayKey = dateKey(new Date());
    renderView();
  }
  checkNotifications(new Date());
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('SW registration failed', err));
  });
}

applyLang();
renderTabbar();
renderView();
setInterval(tick, 1000);
tick();
