import { dateKey } from './calc.js';

const KEY = 'hudoori.v1';
const NOTIF_KEY = 'hudoori.notif';

export function defaultSettings() {
  return {
    name: '',
    jobTitle: '',
    reportEmail: '',
    workStart: '08:00',
    workEnd: '16:00',
    grace: 15,
    workDays: [0, 1, 2, 3, 4],
    lang: 'ar',
    notif: {
      enabled: false,
      preStart: true,
      preStartMin: 15,
      endGrace: true,
      forgotOut: true,
      forgotMin: 30,
    },
  };
}

export function defaultStore() {
  return {
    version: 1,
    installedAt: dateKey(new Date()),
    settings: defaultSettings(),
    days: {},
  };
}

function normalize(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('bad');
  const d = defaultSettings();
  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const settings = {
    ...d,
    ...s,
    reportEmail: typeof s.reportEmail === 'string' ? s.reportEmail.trim() : '',
    grace: Math.max(0, Number(s.grace ?? d.grace) || 0),
    workDays: Array.isArray(s.workDays) ? s.workDays.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6) : d.workDays,
    lang: ['ar', 'en', 'ru'].includes(s.lang) ? s.lang : 'ar',
    notif: { ...d.notif, ...(s.notif && typeof s.notif === 'object' ? s.notif : {}) },
  };
  // drop salary fields from backups created by older versions
  delete settings.salary;
  delete settings.currency;
  if (typeof settings.workStart !== 'string') settings.workStart = d.workStart;
  if (typeof settings.workEnd !== 'string') settings.workEnd = d.workEnd;
  const days = {};
  if (raw.days && typeof raw.days === 'object') {
    for (const [k, v] of Object.entries(raw.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== 'object') continue;
      const rec = {};
      if (typeof v.in === 'string') rec.in = v.in;
      if (typeof v.out === 'string') rec.out = v.out;
      if (v.type === 'holiday' || v.type === 'leave') rec.type = v.type;
      if (typeof v.note === 'string' && v.note) rec.note = v.note;
      if (Object.keys(rec).length) days[k] = rec;
    }
  }
  return {
    version: 1,
    installedAt: typeof raw.installedAt === 'string' ? raw.installedAt : dateKey(new Date()),
    settings,
    days,
  };
}

export function loadStore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultStore();
    return normalize(JSON.parse(raw));
  } catch {
    return defaultStore();
  }
}

export function saveStore(store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // storage full or unavailable
  }
}

export function serializeBackup(store) {
  return JSON.stringify(
    { app: 'hudoori', version: 1, exportedAt: new Date().toISOString(), data: store },
    null,
    2,
  );
}

export function parseBackup(text) {
  const obj = JSON.parse(text);
  if (!obj || typeof obj !== 'object') throw new Error('bad');
  const data = obj.app === 'hudoori' ? obj.data : obj;
  if (!data || typeof data !== 'object' || !data.settings || !data.days) throw new Error('bad');
  return normalize(data);
}

export function loadNotifState() {
  try {
    return JSON.parse(localStorage.getItem(NOTIF_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

export function saveNotifState(state) {
  try {
    localStorage.setItem(NOTIF_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function clearStore() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}
