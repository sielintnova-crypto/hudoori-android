// حضوري — Android build only.
// Real-time Liquid Glass optics: true backdrop refraction + chromatic lensing
// through SVG displacement filters (backdrop-filter: url(#…)). This runs on
// Chromium (Android WebView). Safari/iOS cannot execute url() filters inside
// backdrop-filter, so the iPhone build never loads this file.

const NS = 'http://www.w3.org/2000/svg';
const REDUCE_TRANS = '(prefers-reduced-transparency: reduce)';
const TARGETS = '.card, .live-card, .tabbar, .sheet';

const CAN =
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  (CSS.supports('backdrop-filter', 'url(#lgProbe)') || CSS.supports('-webkit-backdrop-filter', 'url(#lgProbe)'));

if (CAN) init();

function init() {
  document.documentElement.classList.add('lg-on');

  let defs = null;
  let seq = 0;
  const mapCache = new Map();
  const observed = new Set();
  let ro = null;
  if (window.ResizeObserver) ro = new ResizeObserver(() => schedule());

  function reduced() {
    return typeof matchMedia === 'function' && matchMedia(REDUCE_TRANS).matches;
  }

  function ensureDefs() {
    if (defs && defs.isConnected) return defs;
    const svg = document.createElementNS(NS, 'svg');
    svg.id = 'lgSvgs';
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.position = 'absolute';
    defs = document.createElementNS(NS, 'defs');
    svg.appendChild(defs);
    document.body.appendChild(svg);
    return defs;
  }

  function profileFor(el) {
    if (el.classList.contains('tabbar')) return { blur: 22, scale: 34 };
    if (el.classList.contains('sheet')) return { blur: 26, scale: 30 };
    if (el.classList.contains('live-card')) return { blur: 18, scale: 26 };
    return { blur: 18, scale: 26 };
  }

  // Signed distance to a rounded rectangle: negative inside, 0 on the border.
  function sdRound(px, py, w, h, r) {
    const qx = Math.abs(px - w / 2) - (w / 2 - r);
    const qy = Math.abs(py - h / 2) - (h / 2 - r);
    const ox = Math.max(qx, 0);
    const oy = Math.max(qy, 0);
    return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
  }

  // Displacement map: neutral gray (no shift) in the glass body, and a
  // sine-shaped inward bend in a rim band along the silhouette, so the
  // backdrop visibly refracts through the edge like a thick glass lens.
  // R = horizontal shift, G = vertical shift (feDisplacementMap convention).
  function mapUrl(w, h, radius, band) {
    const cw = Math.max(40, Math.min(192, Math.round(w / 3)));
    const ch = Math.max(40, Math.min(192, Math.round(h / 3)));
    const key = cw + 'x' + ch + 'r' + Math.round(radius) + 'b' + Math.round(band);
    const hit = mapCache.get(key);
    if (hit) return hit;

    const cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(cw, ch);
    const data = img.data;
    const sx = w / cw;
    const sy = h / ch;
    let i = 0;
    for (let y = 0; y < ch; y++) {
      const py = (y + 0.5) * sy;
      for (let x = 0; x < cw; x++, i += 4) {
        const px = (x + 0.5) * sx;
        const d = -sdRound(px, py, w, h, radius); // distance inside from the border
        let vx = 0;
        let vy = 0;
        if (d > 0 && d < band) {
          const u = d / band;
          const s = Math.sin(Math.PI * u); // 0 at border, peak mid-band, 0 at band end
          const gx = sdRound(px + 0.75, py, w, h, radius) - sdRound(px - 0.75, py, w, h, radius);
          const gy = sdRound(px, py + 0.75, w, h, radius) - sdRound(px, py - 0.75, w, h, radius);
          const gl = Math.hypot(gx, gy) || 1;
          vx = (-gx / gl) * s;
          vy = (-gy / gl) * s;
        }
        data[i] = Math.round(128 + vx * 126);
        data[i + 1] = Math.round(128 + vy * 126);
        data[i + 2] = 128;
        data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const url = cv.toDataURL('image/png');
    if (mapCache.size > 48) mapCache.delete(mapCache.keys().next().value);
    mapCache.set(key, url);
    return url;
  }

  function buildFilter(f, blur, scale, url) {
    f.innerHTML =
      `<feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="b"/>` +
      `<feImage href="${url}" x="0" y="0" width="100%" height="100%" preserveAspectRatio="none" result="map"/>` +
      `<feDisplacementMap in="b" in2="map" xChannelSelector="R" yChannelSelector="G" scale="${(scale * 1.15).toFixed(1)}" result="dr"/>` +
      `<feDisplacementMap in="b" in2="map" xChannelSelector="R" yChannelSelector="G" scale="${scale.toFixed(1)}" result="dg"/>` +
      `<feDisplacementMap in="b" in2="map" xChannelSelector="R" yChannelSelector="G" scale="${(scale * 0.85).toFixed(1)}" result="db"/>` +
      `<feColorMatrix in="dr" type="matrix" values="1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0" result="cr"/>` +
      `<feColorMatrix in="dg" type="matrix" values="0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0" result="cg"/>` +
      `<feColorMatrix in="db" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0" result="cb"/>` +
      `<feBlend in="cr" in2="cg" mode="screen" result="crg"/>` +
      `<feBlend in="crg" in2="cb" mode="screen"/>`;
  }

  function scan() {
    if (reduced()) return false;
    const d = ensureDefs();
    let changed = false;
    const els = Array.from(document.querySelectorAll(TARGETS));
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 24) continue;
      const cs = getComputedStyle(el);
      let rad = parseFloat(cs.borderTopLeftRadius) || 0;
      rad = Math.min(rad, Math.min(r.width, r.height) / 2);
      const pr = profileFor(el);
      const band = Math.max(10, Math.min(26, Math.min(r.width, r.height) * 0.12));
      const key = [Math.round(r.width), Math.round(r.height), Math.round(rad), pr.blur, pr.scale].join('-');
      if (el.dataset.lgKey === key) continue;

      if (!el.dataset.lgId) {
        const id = 'lgf' + ++seq;
        const f = document.createElementNS(NS, 'filter');
        f.id = id;
        f.setAttribute('x', '0');
        f.setAttribute('y', '0');
        f.setAttribute('width', '100%');
        f.setAttribute('height', '100%');
        f.setAttribute('color-interpolation-filters', 'sRGB');
        f.__owner = el;
        d.appendChild(f);
        el.dataset.lgId = id;
      }
      const f = document.getElementById(el.dataset.lgId);
      if (f) buildFilter(f, pr.blur, pr.scale, mapUrl(r.width, r.height, rad, band));
      const value = `url(#${el.dataset.lgId}) saturate(180%)`;
      el.style.webkitBackdropFilter = value;
      el.style.backdropFilter = value;
      el.dataset.lgKey = key;

      if (ro && !observed.has(el)) {
        observed.add(el);
        ro.observe(el);
      }
      changed = true;
    }

    for (const f of Array.from(d.children)) {
      if (!f.__owner || !f.__owner.isConnected) f.remove();
    }
    for (const el of observed) {
      if (!el.isConnected) {
        observed.delete(el);
        if (ro) ro.unobserve(el);
      }
    }
    return changed;
  }

  function clearAll() {
    const svg = document.getElementById('lgSvgs');
    if (svg) svg.remove();
    defs = null;
    for (const el of observed) if (ro) ro.unobserve(el);
    observed.clear();
    document.querySelectorAll(TARGETS).forEach((el) => {
      delete el.dataset.lgKey;
      delete el.dataset.lgId;
      el.style.webkitBackdropFilter = '';
      el.style.backdropFilter = '';
    });
  }

  let scheduled = false;
  let settleTimer = 0;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (scan()) {
        clearTimeout(settleTimer);
        settleTimer = setTimeout(schedule, 650);
      }
    });
  }

  const mo = new MutationObserver((records) => {
    for (const rec of records) {
      if (defs && rec.target instanceof Node && (rec.target === defs || defs.contains(rec.target))) continue;
      schedule();
      return;
    }
  });
  mo.observe(document.body, { childList: true, subtree: true });

  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('load', schedule);
  if (typeof matchMedia === 'function') {
    const mq = matchMedia(REDUCE_TRANS);
    if (mq.addEventListener) {
      mq.addEventListener('change', () => {
        if (reduced()) clearAll();
        else schedule();
      });
    }
  }

  window.__hudooriLiquid = { scan, clearAll };
  scan();
}
