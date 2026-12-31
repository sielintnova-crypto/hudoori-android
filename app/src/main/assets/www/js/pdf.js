import { t, getLang, months, weekdaysLong, fmtDur } from './i18n.js';
import { monthSummary, dateKey, fmtHM, pad2 } from './calc.js';

const PW = 794;
const PH = 1123;
const SCALE = 2.5;
const RX = PW - 36;
const LX = 36;
const CW = PW - LX - 36;

const STC = {
  onTime: '#15803d',
  grace: '#b45309',
  late: '#b91c1c',
  absent: '#991b1b',
  holiday: '#64748b',
  holidayWorked: '#6d28d9',
  leave: '#1d4ed8',
  leaveWorked: '#1d4ed8',
  pending: '#64748b',
};

const FONT = (w, s) =>
  `${w} ${s}px system-ui, -apple-system, 'Segoe UI', Tahoma, 'Noto Sans Arabic', 'Noto Kufi Arabic', Arial, sans-serif`;

function clockDur(min) {
  const m = Math.max(0, Math.round(min));
  return Math.floor(m / 60) + ':' + pad2(m % 60);
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
  return s + '…';
}

function statusText(info) {
  if (info.live) return { text: t('stLive'), color: '#0f766e' };
  const map = {
    onTime: 'stOnTime',
    grace: 'stGrace',
    late: 'stLate',
    absent: 'stAbsent',
    holiday: 'stHoliday',
    holidayWorked: 'stHolidayWorked',
    leave: 'stLeave',
    leaveWorked: 'stLeaveWorked',
    pending: 'stPending',
  };
  const key = map[info.status];
  if (!key) return { text: '—', color: '#94a3b8' };
  return { text: t(key), color: STC[info.status] || '#334155' };
}

function drawReportCanvas({ y, m, store }) {
  const s = store.settings;
  const now = new Date();
  const sum = monthSummary(y, m, store, now);
  const rtl = getLang() === 'ar';

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(PW * SCALE);
  canvas.height = Math.round(PH * SCALE);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(SCALE, SCALE);
  ctx.textBaseline = 'middle';
  ctx.direction = rtl ? 'rtl' : 'ltr';

  // ---- Header band ----
  const grad = ctx.createLinearGradient(0, 0, PW, 78);
  grad.addColorStop(0, '#0f766e');
  grad.addColorStop(1, '#047857');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, PW, 78);
  ctx.fillStyle = 'rgba(255,255,255,.06)';
  ctx.beginPath();
  ctx.arc(90, 0, 70, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(PW - 40, 90, 46, 0, Math.PI * 2);
  ctx.fill();

  // logo (clock) on the right
  const cx = RX - 20;
  const cy = 39;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(cx, cy, 12.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - 7.5);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx - 6, cy + 3.5);
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = FONT(800, 22);
  ctx.fillText(t('appName'), RX - 44, 32);
  ctx.font = FONT(500, 10.5);
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  ctx.fillText(t('pdfTitle'), RX - 44, 56);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = FONT(700, 17);
  ctx.fillText(`${months()[m - 1]} ${y}`, LX, 39);

  // ---- Info row ----
  ctx.fillStyle = '#0f172a';
  ctx.font = FONT(700, 13);
  ctx.textAlign = 'right';
  const name = (s.name || '').trim();
  if (name) ctx.fillText(fit(ctx, name, 380), RX, 97);
  const job = (s.jobTitle || '').trim();
  if (job) {
    ctx.font = FONT(500, 10.5);
    ctx.fillStyle = '#64748b';
    ctx.fillText(fit(ctx, job, 380), RX, 112);
  }
  ctx.textAlign = 'left';
  ctx.font = FONT(500, 9.5);
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`${t('pdfIssued')}: ${dateKey(now)}`, LX, 97);

  // ---- Section title ----
  ctx.textAlign = 'right';
  ctx.font = FONT(700, 12.5);
  ctx.fillStyle = '#0f766e';
  ctx.fillText(t('pdfSchedule'), RX, 131);
  ctx.textAlign = 'left';
  ctx.font = FONT(500, 9);
  ctx.fillStyle = '#64748b';
  ctx.fillText(
    `${t('pdfDays')}: ${sum.workedDays}/${sum.scheduledWorkdays}  ·  ${t('pdfHours')}: ${fmtDur(sum.workedMin)}  ·  ${t('pdfOvertime')}: ${fmtDur(sum.overtimeMin)}`,
    LX,
    131,
  );

  // ---- Table ----
  const cols = [
    { k: 'date', w: 150, label: t('colDate') },
    { k: 'in', w: 74, label: t('colIn') },
    { k: 'out', w: 74, label: t('colOut') },
    { k: 'worked', w: 80, label: t('colWorked') },
    { k: 'status', w: 138, label: t('colStatus') },
    { k: 'overtime', w: 100, label: t('colOvertime') },
    { k: 'late', w: 106, label: t('colLate') },
  ];
  let x = RX;
  for (const c of cols) {
    c.right = x;
    c.left = x - c.w;
    c.cx = x - c.w / 2;
    x = c.left;
  }

  const headTop = 140;
  const headH = 26;
  rr(ctx, LX, headTop, CW, headH, 6);
  ctx.fillStyle = '#0f766e';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = FONT(700, 9.5);
  ctx.textAlign = 'center';
  for (const c of cols) ctx.fillText(c.label, c.cx, headTop + headH / 2 + 0.5);

  const rowsTop = headTop + headH;
  const rowH = Math.min(28, (992 - rowsTop) / sum.days.length);
  const wdLong = weekdaysLong();

  sum.days.forEach((day, i) => {
    const top = rowsTop + i * rowH;
    const mid = top + rowH / 2;

    if (day.status === 'absent') {
      ctx.fillStyle = '#fef2f2';
      ctx.fillRect(LX, top, CW, rowH);
    } else if (day.type === 'holiday' && !day.hasIn) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(LX, top, CW, rowH);
    }
    ctx.strokeStyle = '#e8eef2';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(LX, top + rowH);
    ctx.lineTo(RX, top + rowH);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = FONT(500, 9.5);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(`${wdLong[day.wd]} ${day.date.getDate()}`, cols[0].cx, mid);

    const dash = '—';
    ctx.font = FONT(500, 9.5);
    ctx.fillStyle = '#334155';
    ctx.fillText(day.hasIn ? fmtHM(day.inMin) : dash, cols[1].cx, mid);
    ctx.fillText(day.hasOut && !day.live ? fmtHM(day.outMin % 1440) : dash, cols[2].cx, mid);
    ctx.fillText(day.hasIn && day.hasOut ? clockDur(day.workedMin) : dash, cols[3].cx, mid);

    const st = statusText(day);
    ctx.font = FONT(700, 9.5);
    ctx.fillStyle = st.color;
    ctx.fillText(fit(ctx, st.text, cols[4].w - 8), cols[4].cx, mid);

    ctx.font = FONT(600, 9.5);
    ctx.fillStyle = day.overtimeMin > 0 ? '#15803d' : '#94a3b8';
    ctx.fillText(day.overtimeMin > 0 ? '+' + clockDur(day.overtimeMin) : dash, cols[5].cx, mid);

    ctx.fillStyle = day.lateMin > 0 || day.earlyMin > 0 ? '#b91c1c' : '#94a3b8';
    ctx.fillText(
      day.lateMin > 0 ? clockDur(day.lateMin) : day.earlyMin > 0 ? '−' + clockDur(day.earlyMin) : dash,
      cols[6].cx,
      mid,
    );
  });

  // ---- Notes ----
  const notes = [];
  if (sum.hasAssumed) notes.push(t('pdfNoteAuto'));
  if (sum.liveDay) notes.push(t('pdfNoteLive'));
  if (notes.length) {
    ctx.textAlign = 'right';
    ctx.font = FONT(500, 8.5);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(notes.join('   '), RX, 1010);
  }

  // ---- Signatures ----
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(RX - 130, 1048);
  ctx.lineTo(RX, 1048);
  ctx.moveTo(LX, 1048);
  ctx.lineTo(LX + 130, 1048);
  ctx.stroke();
  ctx.font = FONT(500, 9.5);
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'center';
  ctx.fillText(t('sigEmployee'), RX - 65, 1061);
  ctx.fillText(t('sigManager'), LX + 65, 1061);

  // ---- Footer ----
  ctx.textAlign = 'center';
  ctx.font = FONT(500, 8.5);
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(t('pdfFooter'), PW / 2, 1104);

  return canvas;
}

function canvasToJpeg(canvas, quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) return reject(new Error('canvas blob failed'));
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      'image/jpeg',
      quality,
    );
  });
}

function enc(s) {
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 0xff;
  return a;
}

// Minimal PDF writer: one full-page JPEG image per page.
export function buildPdf(pages) {
  const pageW = 595.28;
  const pageH = 841.89;
  const chunks = [];
  let len = 0;
  const push = (d) => {
    const u = typeof d === 'string' ? enc(d) : d;
    chunks.push(u);
    len += u.length;
  };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const nObjs = 2 + pages.length * 3;
  const offs = new Array(nObjs + 1).fill(0);
  const startObj = (id) => {
    offs[id] = len;
    push(id + ' 0 obj\n');
  };
  const endObj = () => push('\nendobj\n');

  startObj(1);
  push('<< /Type /Catalog /Pages 2 0 R >>');
  endObj();

  const kids = pages.map((_, i) => 3 + i * 3 + ' 0 R').join(' ');
  startObj(2);
  push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  endObj();

  pages.forEach((p, i) => {
    const pid = 3 + i * 3;
    const iid = pid + 1;
    const cid = pid + 2;
    const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;

    startObj(pid);
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im0 ${iid} 0 R >> >> /Contents ${cid} 0 R >>`,
    );
    endObj();

    startObj(iid);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.data.length} >>\nstream\n`,
    );
    push(p.data);
    push('\nendstream');
    endObj();

    startObj(cid);
    push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    endObj();
  });

  const xrefPos = len;
  let xref = `xref\n0 ${nObjs + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= nObjs; i++) xref += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  push(xref);
  push(`trailer\n<< /Size ${nObjs + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const out = new Uint8Array(len);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

export async function buildMonthlyReportPdf({ y, m, store }) {
  const canvas = drawReportCanvas({ y, m, store });
  const jpeg = await canvasToJpeg(canvas);
  const bytes = buildPdf([{ data: jpeg, w: canvas.width, h: canvas.height }]);
  return new Blob([bytes], { type: 'application/pdf' });
}
