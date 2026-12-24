import { esc, activeAt } from '../shared/lyrics.js';
import { ROSE_ROWS } from './roseDots.js';

/* Shared pointer tracker (client coordinates), used by preview and tiles. */
const mouse = { x: 0, y: 0 };
window.addEventListener('pointermove', (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
});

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

/// Magnetic Rose: a white dot-matrix rose swaying on its stem, with the line
/// stacked over it like a poster. The word being sung takes the highlight.
export function mountMagneticRose(root, ctx) {
  const canvas = document.createElement('canvas');
  canvas.className = 'rose-canvas';
  root.appendChild(canvas);
  const g = canvas.getContext('2d');

  const overlay = document.createElement('div');
  overlay.className = 'rose-lines';
  overlay.innerHTML = `
    <div class="rose-slot rose-prev"></div>
    <div class="rose-slot rose-now"></div>
    <div class="rose-slot rose-next"></div>`;
  root.appendChild(overlay);
  const prevEl = overlay.querySelector('.rose-prev');
  const nowEl = overlay.querySelector('.rose-now');
  const nextEl = overlay.querySelector('.rose-next');

  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const palette = ctx.palette || { text: '#f4efe8', highlight: '#f2a195' };

  let W = 0;
  let H = 0;
  let dpr = 1;
  let dots = [];
  let cx = 0;
  let cy = 0;
  let pivot = { x: 0, y: 0 };
  let reach = 60;
  let roseS = 1;
  let key = '';
  let wordKey = '';

  function layout() {
    const rect = root.getBoundingClientRect();
    const nw = Math.max(1, Math.round(rect.width));
    const nh = Math.max(1, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (nw === W && nh === H && dots.length) return;
    W = nw;
    H = nh;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const mask = roseMask();
    roseS = Math.min((W * 0.72) / mask.W, (H * 0.94) / mask.H);
    const bottom = H * 0.995;
    cx = W / 2;
    cy = bottom - (mask.H - 70) * roseS;
    pivot = { x: cx, y: bottom };
    reach = Math.min(W, H) * 0.42;
    const cs = getComputedStyle(root);
    const basePx = (parseFloat(cs.getPropertyValue('--base')) || 16) * (parseFloat(cs.getPropertyValue('--scale')) || 1);
    overlay.style.fontSize = `${Math.max(8, Math.min(2.5 * basePx, H * 0.2)).toFixed(2)}px`;
    const all = [
      ...mask.petals.map(([mx, my]) => ({ mx, my, kind: 0 })),
      ...mask.stem.map(([mx, my]) => ({ mx, my, kind: 1 })),
    ];
    dots = all.map((d) => {
      const hx = cx + (d.mx - mask.W / 2) * roseS;
      const hy = bottom - (mask.H - d.my) * roseS;
      return { hx, hy, x: hx, y: hy, kind: d.kind };
    });
    void cy;
  }

  function lineHtml(line) {
    return (line?.words || [])
      .map(
        (w, j) =>
          `<span class="rose-w" data-j="${j}"><span class="rose-t">${esc(w.text)}</span></span>`,
      )
      .join(' ');
  }

  return {
    update(tMs) {
      const tMs2 = Number.isFinite(tMs) ? tMs : 0;
      layout();
      const t = tMs2 / 1000;
      const { line, word } = activeAt(lyrics, tMs2);
      const on = line >= 0 && !!lines[line];
      overlay.classList.toggle('is-hidden', !on);
      if (!on) key = '';
      if (on) {
        const k = String(line);
        if (k !== key) {
          key = k;
          prevEl.innerHTML = line > 0 ? lineHtml(lines[line - 1]) : '';
          nowEl.innerHTML = lineHtml(lines[line]);
          nextEl.innerHTML = lines[line + 1] ? lineHtml(lines[line + 1]) : '';
          nextEl.classList.toggle('is-empty', !lines[line + 1]);
          nowEl.classList.remove('rise');
          void nowEl.offsetWidth;
          nowEl.classList.add('rise');
          wordKey = '';
        }
        const ws = lines[line].words || [];
        const wi = Math.max(0, word);
        const wk = `${line}:${wi}`;
        if (wk !== wordKey) {
          wordKey = wk;
          nowEl.querySelectorAll('.rose-w').forEach((el, j) => {
            el.classList.toggle('is-past', j < wi);
            el.classList.toggle('is-next', j > wi);
            el.classList.toggle('is-now', j === wi);
          });
          prevEl.querySelectorAll('.rose-w').forEach((el) => el.classList.add('is-past'));
          nextEl.querySelectorAll('.rose-w').forEach((el) => el.classList.add('is-next'));
        }
        void ws;
      }

      g.clearRect(0, 0, W, H);
      const ang = Math.sin(t * 0.5) * 0.035 + Math.sin(t * 0.21 + 1.3) * 0.016;
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const dx = -40 * Math.sin(t * 0.31);
      const dy = -18 * Math.cos(t * 0.27);
      const ptr = typeof ctx.pointer === 'function' ? ctx.pointer() : null;
      const r = Math.max(0.38, Math.min(2.3, roseS * 0.34));
      const ease = 0.14;
      const nowX = cx + dx;
      const nowY = cy + dy;
      g.fillStyle = palette.text;
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        const px = d.hx - pivot.x;
        const py = d.hy - pivot.y;
        let tx = pivot.x + px * ca - py * sa + dx * (0.35 + 0.65 * (1 - (d.hy - pivot.y) / H));
        let ty = pivot.y + px * sa + py * ca + dy * (0.35 + 0.65 * (1 - (d.hy - pivot.y) / H));
        if (ptr && d.kind === 0) {
          const ox = d.x - ptr.x;
          const oy = d.y - ptr.y;
          const dist = Math.hypot(ox, oy) || 1;
          if (dist < reach) {
            const push = (1 - dist / reach) * reach * 0.35;
            tx += (ox / dist) * push;
            ty += (oy / dist) * push;
          }
        }
        d.x += (tx - d.x) * ease;
        d.y += (ty - d.y) * ease;
        g.globalAlpha = d.kind === 0 ? 0.96 : 0.82;
        g.beginPath();
        g.arc(d.x, d.y, d.kind === 0 ? r : r * 0.9, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      void nowX;
      void nowY;
    },
    remount() {
      W = 0;
      dots = [];
      key = '';
    },
  };
}
