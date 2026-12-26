import { activeAt } from '../shared/lyrics.js';
import { wordsHtml, createSweep } from './sweep.js';
import { ROSE_ROWS } from './roseDots.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

let ROSE_MASK = null;
function roseMask() {
  if (ROSE_MASK) return ROSE_MASK;
  const petals = [];
  const stem = [];
  const HGT = ROSE_ROWS.length;
  let WID = 0;
  ROSE_ROWS.forEach((row) => (WID = Math.max(WID, row.length)));
  ROSE_ROWS.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === 'o') petals.push([x + 0.5, y + 0.5]);
      else if (ch === 'l') stem.push([x + 0.5, y + 0.5]);
    }
  });
  ROSE_MASK = { W: WID, H: HGT, petals, stem };
  return ROSE_MASK;
}

// Magnetic Rose: the dot rose sways on the right, the lyric column sits on the
// left and uses the shared sweep. Petals lean away from the cursor.
export function mountMagneticRose(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);
  const paletteNow = () => (typeof ctx.paletteNow === 'function' ? ctx.paletteNow() : ctx.palette) || { text: '#f4efe8', highlight: '#f2a195' };

  const canvas = document.createElement('canvas');
  canvas.className = 'rose-canvas';
  root.appendChild(canvas);
  const g = canvas.getContext('2d');

  const copy = document.createElement('div');
  copy.className = 'rose-copy is-hidden';
  copy.innerHTML =
    '<div class="rose-slot rose-prev"><div class="rose-line"></div></div>' +
    '<div class="rose-slot rose-now"><div class="rose-line"></div></div>' +
    '<div class="rose-slot rose-next"><div class="rose-line"></div></div>';
  root.appendChild(copy);
  const slots = {
    prev: { slot: copy.querySelector('.rose-prev'), line: copy.querySelector('.rose-prev .rose-line') },
    now: { slot: copy.querySelector('.rose-now'), line: copy.querySelector('.rose-now .rose-line') },
    next: { slot: copy.querySelector('.rose-next'), line: copy.querySelector('.rose-next .rose-line') },
  };

  let W = 0;
  let H = 0;
  let dpr = 1;
  let dots = [];
  let cx = 0;
  let pivot = { x: 0, y: 0 };
  let reach = 60;
  let roseS = 1;
  let cur = -2;
  let wordEls = [];
  let wasOn = false;

  function layout() {
    const rect = root.getBoundingClientRect();
    const nw = Math.max(1, Math.round(rect.width));
    const nh = Math.max(1, Math.round(rect.height));
    const ndpr = Math.min(2, window.devicePixelRatio || 1);
    if (nw === W && nh === H && dots.length && ndpr === dpr) return;
    W = nw;
    H = nh;
    dpr = ndpr;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const mask = roseMask();
    roseS = Math.min((W * 0.36) / mask.W, (H * 0.84) / mask.H);
    const bottom = H * 1.02;
    cx = W * 0.74;
    pivot = { x: cx, y: bottom };
    reach = Math.min(W, H) * 0.34;
    const all = [
      ...mask.petals.map(([mx, my]) => ({ mx, my, kind: 0 })),
      ...mask.stem.map(([mx, my]) => ({ mx, my, kind: 1 })),
    ];
    dots = all.map((d) => {
      const hx = cx + (d.mx - mask.W / 2) * roseS;
      const hy = bottom - (mask.H - d.my) * roseS;
      return { hx, hy, x: hx, y: hy, kind: d.kind };
    });
  }

  return {
    update(tMs) {
      const tMs2 = Number.isFinite(tMs) ? tMs : 0;
      layout();
      const t = tMs2 / 1000;
      const { line } = activeAt(lyrics, tMs2);
      const on = line >= 0 && !!lines[line];

      if (!on) {
        copy.classList.add('is-hidden');
        cur = -2;
        wordEls = [];
        if (wasOn) {
          g.clearRect(0, 0, W, H);
          wasOn = false;
        }
        return;
      }
      wasOn = true;
      copy.classList.remove('is-hidden');
      if (line !== cur) {
        cur = line;
        for (const k of ['prev', 'now', 'next']) {
          const idx = k === 'prev' ? line - 1 : k === 'next' ? line + 1 : line;
          const ln = idx >= 0 && idx < lines.length ? lines[idx] : null;
          slots[k].line.innerHTML = ln ? wordsHtml(ln, k === 'now' ? {} : { static: true }) : '';
          slots[k].slot.classList.toggle('is-empty', !ln);
        }
        slots.now.line.classList.remove('is-in');
        void slots.now.line.offsetWidth;
        slots.now.line.classList.add('is-in');
        wordEls = [...slots.now.line.querySelectorAll('.hw')];
        sweep.clearAll(wordEls);
      }
      sweep.paint(wordEls, lines[cur], tMs2);

      g.clearRect(0, 0, W, H);
      const ang = Math.sin(t * 0.42) * 0.028 + Math.sin(t * 0.19 + 1.3) * 0.012;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const dx = -14 * Math.sin(t * 0.29);
      const dy = -7 * Math.cos(t * 0.24);
      const ptr = typeof ctx.pointer === 'function' ? ctx.pointer() : null;
      const palette = paletteNow();
      const r = clamp(roseS * 0.3, 0.42, 2.1);
      const ease = 0.14;
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const px = d.hx - pivot.x;
        const py = d.hy - pivot.y;
        const lift = 0.35 + 0.65 * (1 - (d.hy - pivot.y) / H);
        let tx = pivot.x + px * ca - py * sa + dx * lift;
        let ty = pivot.y + px * sa + py * ca + dy * lift;
        if (ptr && d.kind === 0) {
          const ox = d.x - ptr.x;
          const oy = d.y - ptr.y;
          const dist = Math.hypot(ox, oy) || 1;
          if (dist < reach) {
            const push = (1 - dist / reach) * reach * 0.3;
            tx += (ox / dist) * push;
            ty += (oy / dist) * push;
          }
        }
        d.x += (tx - d.x) * ease;
        d.y += (ty - d.y) * ease;
        g.fillStyle = d.kind === 0 ? palette.text : palette.highlight || palette.text;
        g.globalAlpha = d.kind === 0 ? 0.9 : 0.72;
        g.beginPath();
        g.arc(d.x, d.y, d.kind === 0 ? r : r * 0.92, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    },
    remount() {
      W = 0;
      dots = [];
      cur = -2;
      wordEls = [];
    },
    destroy() {},
  };
}
