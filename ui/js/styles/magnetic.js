import { activeAt } from '../shared/lyrics.js';
import { ROSE_ROWS } from './roseDots.js';

/* Shared pointer tracker (client coordinates), used by preview and tiles. */
const mouse = { x: 0, y: 0 };
window.addEventListener('pointermove', (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
});

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededOrder(n, seed) {
  const arr = Array.from({ length: n }, (_, i) => i);
  let s = seed || 1;
  for (let i = n - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/* Parse the rose mask once: petal dots are 'o', stem and leaves are 'l'. */
let ROSE_MASK = null;
function roseMask() {
  if (ROSE_MASK) return ROSE_MASK;
  const petals = [];
  const stem = [];
  const H = ROSE_ROWS.length;
  let W = 0;
  ROSE_ROWS.forEach((row) => (W = Math.max(W, row.length)));
  ROSE_ROWS.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === 'o') petals.push([x + 0.5, y + 0.5]);
      else if (ch === 'l') stem.push([x + 0.5, y + 0.5]);
    }
  });
  ROSE_MASK = { W, H, petals, stem };
  return ROSE_MASK;
}

function makeWordSampler() {
  const c = document.createElement('canvas');
  const g = c.getContext('2d', { willReadFrequently: true });
  return function sample(text, fontPx, fontStack, widthLimit, cx, cy) {
    g.font = `800 ${fontPx}px ${fontStack}`;
    let fs = fontPx;
    let m = g.measureText(text);
    if (m.width > widthLimit && m.width > 0) {
      fs = Math.max(10, Math.floor((fontPx * widthLimit) / m.width));
      g.font = `800 ${fs}px ${fontStack}`;
      m = g.measureText(text);
    }
    const pad = Math.ceil(fs * 0.35);
    const w = Math.ceil(m.width) + pad * 2;
    const h = Math.ceil(fs * 1.25) + pad * 2;
    if (c.width < w) c.width = w;
    if (c.height < h) c.height = h;
    g.clearRect(0, 0, c.width, c.height);
    g.font = `800 ${fs}px ${fontStack}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillText(text, c.width / 2, c.height / 2);
    const img = g.getImageData(0, 0, c.width, c.height);
    const data = img.data;
    const step = Math.max(1.9, fs * 0.085);
    const pts = [];
    const left = cx - w / 2;
    const top = cy - h / 2;
    for (let y = pad * 0.6; y < c.height - pad * 0.4; y += step) {
      const rowOff = Math.round(y) * c.width * 4;
      for (let x = pad * 0.6; x < c.width - pad * 0.4; x += step) {
        for (const ox of [0, step * 0.5]) {
          for (const oy of [0, step * 0.5]) {
            const px = Math.min(c.width - 1, Math.round(x + ox));
            const py = Math.min(c.height - 1, Math.round(y + oy));
            if (data[(py * c.width + px) * 4 + 3] > 128) {
              pts.push([left + px, top + py]);
              break;
            }
          }
        }
      }
    }
    return pts.slice(0, 520);
  };
}

/* ── Record: a slowly spinning record of tiny dots ─────────── */

function recordDots(h, w) {
  const dots = [];
  const R = Math.min(h * 0.44, w * 0.2);
  const squash = 0.9;
  // Centre label: a dense little cluster.
  for (let ring = 0; ring < 3; ring++) {
    const rr = (0.05 + ring * 0.045) * R;
    const n = Math.round((2 * Math.PI * rr) / (R * 0.075));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      dots.push({ ux: Math.cos(a) * rr, uy: Math.sin(a) * rr * squash, ring: ring + 1, rMul: 0.8 });
    }
  }
  // Grooves.
  const rings = 11;
  for (let ring = 0; ring < rings; ring++) {
    const rr = (0.3 + (ring / (rings - 1)) * 0.68) * R;
    const gapEvery = ring % 2 === 0 ? 5 : 7;
    const n = Math.round((2 * Math.PI * rr) / (R * 0.052));
    for (let i = 0; i < n; i++) {
      if (i % gapEvery === 0) continue;
      const a = (i / n) * Math.PI * 2;
      dots.push({ ux: Math.cos(a) * rr, uy: Math.sin(a) * rr * squash, ring: ring + 1, rMul: 1 });
    }
  }
  return { dots, cx: w / 2, cy: h / 2, R };
}

function createMagnetic(root, ctx, mode) {
  const canvas = document.createElement('canvas');
  canvas.className = 'mag-canvas';
  root.appendChild(canvas);
  const g = canvas.getContext('2d');
  const lyrics = ctx.lyrics;
  const palette = ctx.palette || { text: '#f4efe8', highlight: '#f2a195' };
  const fontStack = ctx.fontStack || '"Figtree", sans-serif';
  const sampleWord = makeWordSampler();

  let W = 0;
  let H = 0;
  let dpr = 1;
  let dots = [];
  let petals = [];
  let cx = 0;
  let cy = 0;
  let roseS = 1;
  let recR = 100;
  let pivot = { x: 0, y: 0 };
  let wordFont = 40;

  // Current word state.
  let formKey = '';
  let targets = [];
  let slotMap = new Map(); // dot index -> target index
  let formAlpha = 0;

  function layout() {
    const rect = root.getBoundingClientRect();
    const nw = Math.max(1, Math.round(rect.width));
    const nh = Math.max(1, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (nw === W && nh === H) return;
    W = nw;
    H = nh;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (mode === 'rose') {
      const mask = roseMask();
      roseS = Math.min((W * 0.66) / mask.W, (H * 0.92) / mask.H);
      const bottom = H * 0.985;
      cx = W / 2;
      cy = bottom - (mask.H - 70) * roseS;
      pivot = { x: cx, y: bottom };
      wordFont = Math.max(14, Math.min(W * 0.115, H * 0.21));
      const all = [
        ...mask.petals.map(([mx, my]) => ({ mx, my, kind: 0 })),
        ...mask.stem.map(([mx, my]) => ({ mx, my, kind: 1 })),
      ];
      dots = all.map((d) => {
        const hx = cx + (d.mx - mask.W / 2) * roseS;
        const hy = bottom - (mask.H - d.my) * roseS;
        return { hx, hy, x: hx, y: hy, kind: d.kind, rMul: d.kind === 0 ? 1 : 0.92 };
      });
      petals = dots.map((d, i) => (d.kind === 0 ? i : -1)).filter((i) => i >= 0);
    } else {
      const rec = recordDots(H, W);
      recR = rec.R;
      cx = rec.cx;
      cy = rec.cy;
      wordFont = Math.max(14, Math.min(W * 0.15, H * 0.26));
      dots = rec.dots.map((d) => ({ ...d, hx: cx + d.ux, hy: cy + d.uy, x: cx + d.ux, y: cy + d.uy, kind: 0 }));
      petals = dots.map((_, i) => i);
    }
    slotMap = new Map();
    formKey = '';
  }

  function localPointer() {
    if (typeof ctx.pointer === 'function') {
      const p = ctx.pointer();
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return p;
      return null;
    }
    const rect = root.getBoundingClientRect();
    if (mouse.x < rect.left || mouse.x > rect.right || mouse.y < rect.top || mouse.y > rect.bottom) return null;
    return { x: mouse.x - rect.left, y: mouse.y - rect.top };
  }

  function setWord(text, key) {
    if (key === formKey) return;
    formKey = key;
    slotMap = new Map();
    targets = [];
    if (!text) return;
    const limit = W * (mode === 'rose' ? 0.74 : 0.72);
    const pts = sampleWord(text, wordFont, fontStack, limit, mode === 'rose' ? cx : cx, mode === 'rose' ? cy : cy);
    targets = pts;
    const order = seededOrder(petals.length, hashStr(text));
    const n = Math.min(pts.length, petals.length);
    for (let i = 0; i < n; i++) slotMap.set(petals[order[i]], i);
  }

  function draw(tMs) {
    layout();
    if (!W || !H) return;
    const t = tMs / 1000;
    const { line, word } = activeAt(lyrics, tMs);
    let text = '';
    let key = '';
    if (line >= 0 && lyrics.lines[line]) {
      const ws = lyrics.lines[line].words || [];
      const w = ws[word];
      if (w && tMs <= w.endMs + 80) {
        text = w.text.replace(/[^\p{L}\p{N}'’-]/gu, '');
        key = `${line}:${word}:${text}`;
      }
    }
    setWord(text, key);
    formAlpha += ((key ? 1 : 0) - formAlpha) * 0.2;

    g.clearRect(0, 0, W, H);
    const ptr = localPointer();
    const repelR = Math.min(W, H) * 0.17;
    const ease = 0.15;
    const lyricCol = palette.text;
    const hlCol = palette.highlight;

    // Home transform: slow spin for Record, gentle sway on the stem for Rose.
    let ca = 1;
    let sa = 0;
    let px = 0;
    let py = 0;
    if (mode === 'record') {
      const ang = t * 0.2;
      ca = Math.cos(ang);
      sa = Math.sin(ang);
    } else {
      const ang = Math.sin(t * 0.55) * 0.042 + Math.sin(t * 0.23 + 1.3) * 0.018;
      ca = Math.cos(ang);
      sa = Math.sin(ang);
      px = pivot.x;
      py = pivot.y;
    }

    // Target positions for the word are in screen space already.
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      const slot = slotMap.get(i);
      let tx;
      let ty;
      if (mode === 'record') {
        tx = cx + (d.ux * ca - d.uy * sa);
        ty = cy + (d.ux * sa + d.uy * ca);
      } else {
        const dx = d.hx - px;
        const dy = d.hy - py;
        tx = px + dx * ca - dy * sa;
        ty = py + dx * sa + dy * ca;
      }
      if (ptr) {
        const ox = d.x - ptr.x;
        const oy = d.y - ptr.y;
        const dist = Math.hypot(ox, oy) || 1;
        if (dist < repelR) {
          const push = (1 - dist / repelR) * repelR * (slot != null ? 0.3 : 0.92);
          tx += (ox / dist) * push;
          ty += (oy / dist) * push;
        }
      }
      if (slot != null && targets[slot]) {
        tx = targets[slot][0];
        ty = targets[slot][1];
      }
      d.x += (tx - d.x) * ease;
      d.y += (ty - d.y) * ease;
    }

    const baseR = Math.max(0.55, mode === 'rose' ? roseS * 0.37 : recR * 0.0105);

    // Pass 1: non-word dots. Petals/record dots in text colour, stem in highlight.
    for (let pass = 0; pass < 2; pass++) {
      g.fillStyle = pass === 0 ? lyricCol : hlCol;
      for (let i = 0; i < dots.length; i++) {
        if (slotMap.has(i)) continue;
        const d = dots[i];
        if ((pass === 1) !== (mode === 'rose' && d.kind === 1)) continue;
        const r = baseR * d.rMul;
        g.globalAlpha = pass === 1 ? 0.88 : 0.82;
        g.beginPath();
        g.arc(d.x, d.y, r, 0, Math.PI * 2);
        g.fill();
      }
    }
    // Pass 2: dots snapped into the word.
    if (slotMap.size) {
      g.globalAlpha = 0.35 + 0.65 * formAlpha;
      g.fillStyle = hlCol;
      const wr = baseR * 1.5;
      for (const i of slotMap.keys()) {
        const d = dots[i];
        g.beginPath();
        g.arc(d.x, d.y, wr, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  return {
    update(tMs) {
      draw(Number.isFinite(tMs) ? tMs : 0);
    },
  };
}

export function mountRecord(root, ctx) {
  return createMagnetic(root, ctx, 'record');
}

export function mountMagneticRose(root, ctx) {
  return createMagnetic(root, ctx, 'rose');
}
