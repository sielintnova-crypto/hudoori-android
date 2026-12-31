export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function parseHM(str) {
  if (typeof str !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(str.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

export function fmtHM(totalMin) {
  const m = ((Math.round(totalMin) % 1440) + 1440) % 1440;
  return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
}

export function dateKey(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

export function keyToDate(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function makeKey(y, m, d) {
  return y + '-' + pad2(m) + '-' + pad2(d);
}

export function daysInMonth(y, m) {
  return new Date(y, m, 0).getDate();
}

function scheduleOf(s) {
  const start = parseHM(s.workStart) ?? 480;
  const end = parseHM(s.workEnd) ?? 960;
  return {
    start,
    end,
    daily: Math.max(1, end - start),
    grace: Math.max(0, Number(s.grace) || 0),
    workDays: Array.isArray(s.workDays) ? s.workDays : [0, 1, 2, 3, 4],
  };
}

// Statuses:
// onTime | grace | late | absent | pending | future | na
// holiday | holidayWorked | leave | leaveWorked
export function analyzeDay(key, rec, settings, now = new Date(), installedAt = null) {
  const todayKey = dateKey(now);
  const date = keyToDate(key);
  const wd = date.getDay();
  const { start, end, daily, grace, workDays } = scheduleOf(settings);

  const type =
    rec?.type === 'holiday' || rec?.type === 'leave'
      ? rec.type
      : workDays.includes(wd)
        ? 'workday'
        : 'holiday';

  const inMin = parseHM(rec?.in);
  let outMin = parseHM(rec?.out);
  const isToday = key === todayKey;
  const isPast = key < todayKey;
  let live = false;
  let assumedOut = false;
  let crossedMidnight = false;

  if (inMin != null && outMin == null) {
    if (isToday) {
      live = true;
      let nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
      if (nowMin < inMin) {
        nowMin += 1440;
        crossedMidnight = true;
      }
      outMin = nowMin;
    } else if (isPast) {
      assumedOut = true;
      outMin = end > inMin ? end : inMin;
    }
  } else if (inMin != null && outMin != null && outMin < inMin) {
    outMin += 1440;
    crossedMidnight = true;
  }

  const hasIn = inMin != null;
  const hasOut = outMin != null;
  const workedMin = hasIn && hasOut ? Math.max(0, outMin - inMin) : 0;

  let lateMin = 0;
  let earlyMin = 0;
  let overtimeMin = 0;
  let holidayWorkedMin = 0;
  let arrival = null;
  let status = 'empty';

  if (type === 'workday') {
    if (hasIn) {
      if (inMin <= start) arrival = 'onTime';
      else if (inMin <= start + grace) arrival = 'grace';
      else {
        arrival = 'late';
        lateMin = inMin - start;
      }
      if (outMin > end) overtimeMin = outMin - end;
      if (!live && outMin < end) earlyMin = end - outMin;
      status = arrival;
    } else if (isToday) {
      status = 'pending';
    } else if (isPast) {
      status = installedAt && key < installedAt ? 'na' : 'absent';
    } else {
      status = 'future';
    }
  } else if (type === 'holiday') {
    if (hasIn && hasOut) {
      holidayWorkedMin = workedMin;
      status = 'holidayWorked';
    } else {
      status = 'holiday';
    }
  } else {
    status = hasIn && hasOut ? 'leaveWorked' : 'leave';
  }

  return {
    key,
    type,
    date,
    wd,
    isToday,
    isPast,
    isWorkday: type === 'workday',
    hasIn,
    hasOut,
    live,
    assumedOut,
    crossedMidnight,
    inMin,
    outMin,
    workedMin,
    lateMin,
    earlyMin,
    overtimeMin,
    holidayWorkedMin,
    arrival,
    status,
    start,
    end,
    daily,
    grace,
    note: rec?.note || '',
  };
}

export function monthSummary(year, month, store, now = new Date()) {
  const s = store.settings;
  const dim = daysInMonth(year, month);
  const days = [];
  for (let d = 1; d <= dim; d++) {
    const key = makeKey(year, month, d);
    days.push(analyzeDay(key, store.days?.[key], s, now, store.installedAt));
  }

  let scheduledWorkdays = 0;
  let workedDays = 0;
  let absentDays = 0;
  let lateCount = 0;
  let lateMin = 0;
  let earlyMin = 0;
  let overtimeMin = 0;
  let holidayWorkedMin = 0;
  let workedMin = 0;
  let liveWorkedMin = 0;
  let liveDay = null;
  let hasAssumed = false;

  for (const day of days) {
    if (day.type === 'workday') scheduledWorkdays++;
    if (day.status === 'absent') absentDays++;
    if (day.assumedOut) hasAssumed = true;
    lateMin += day.lateMin;
    if (day.lateMin > 0) lateCount++;
    if (day.live) {
      liveDay = day;
      liveWorkedMin += day.workedMin;
      continue;
    }
    earlyMin += day.earlyMin;
    overtimeMin += day.overtimeMin;
    holidayWorkedMin += day.holidayWorkedMin;
    if (day.type === 'workday' && day.arrival && day.hasOut) {
      workedDays++;
      workedMin += day.workedMin;
    } else if (day.status === 'holidayWorked') {
      workedMin += day.workedMin;
    }
  }

  return {
    year,
    month,
    days,
    scheduledWorkdays,
    workedDays,
    absentDays,
    lateCount,
    lateMin,
    earlyMin,
    overtimeMin,
    holidayWorkedMin,
    workedMin,
    liveWorkedMin,
    liveDay,
    hasAssumed,
  };
}

export function sixMonth(store, now = new Date()) {
  const out = [];
  const curY = now.getFullYear();
  const curM = now.getMonth() + 1;
  for (let i = 5; i >= 0; i--) {
    let y = curY;
    let m = curM - i;
    while (m <= 0) {
      m += 12;
      y -= 1;
    }
    const sum = monthSummary(y, m, store, now);
    out.push({
      year: y,
      month: m,
      hours: Math.round((sum.workedMin / 60) * 10) / 10,
      current: i === 0,
    });
  }
  return out;
}
