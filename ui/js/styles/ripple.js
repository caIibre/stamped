import { activeAt } from '../shared/lyrics.js';
import { wordsHtml, createSweep } from './sweep.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Ripple: a quiet pool of dots under the words. Every line sends one soft
// ripple through the pool; every word nudges it a little.
export function mountRipple(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);
  const paletteNow = () => (typeof ctx.paletteNow === 'function' ? ctx.paletteNow() : ctx.palette) || { text: '#f4efe8', highlight: '#f2a195' };

  const canvas = document.createElement('canvas');
  canvas.className = 'rp-canvas';
  const copy = document.createElement('div');
  copy.className = 'rp-copy is-hidden';
  copy.innerHTML =
    '<div class="ls-slot rp-prev"><div class="ls-line"></div></div>' +
    '<div class="ls-slot rp-now"><div class="ls-line"></div></div>' +
    '<div class="ls-slot rp-next"><div class="ls-line"></div></div>';
  root.append(canvas, copy);
  const g = canvas.getContext('2d');
  const slots = {
    prev: { slot: copy.querySelector('.rp-prev'), line: copy.querySelector('.rp-prev .ls-line') },
    now: { slot: copy.querySelector('.rp-now'), line: copy.querySelector('.rp-now .ls-line') },
    next: { slot: copy.querySelector('.rp-next'), line: copy.querySelector('.rp-next .ls-line') },
  };

  let W = 0;
  let H = 0;
  let dpr = 1;
  let dots = [];
  let ripples = [];
  let cur = -2;
  let curWord = -2;
  let wordEls = [];
  let last = 0;
  let wasOn = false;
  let ro = null;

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
    const step = clamp(W / 52, 7.5, 15);
    const top = H * 0.58;
    const bottom = H * 1.0;
    dots = [];
    let row = 0;
    for (let y = top; y <= bottom; y += step) {
      const cols = Math.ceil(W / step) + 2;
      for (let c = 0; c < cols; c++) {
        const x = (c - 0.5) * step + (row % 2 ? step * 0.5 : 0);
        const k = ((c * 13 + row * 7) % 11) / 11;
        dots.push({
          x,
          y,
          r: clamp(step * (0.11 + k * 0.06), 0.7, 1.9),
          a: 0.1 + (1 - k) * 0.2,
          ph: k * 6.283 + row * 0.6,
          kind: (c + row) % 5 === 0 ? 1 : 0,
        });
      }
      row++;
    }
  }

  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(() => {
      W = 0;
    });
    ro.observe(root);
  }

  return {
    update(tMs) {
      const tMs2 = Number.isFinite(tMs) ? tMs : 0;
      layout();
      const now = tMs2 / 1000;
      const dt = last ? clamp((tMs2 - last) / 1000, 0, 0.1) : 0.016;
      last = tMs2;
      const { line, word } = activeAt(lyrics, tMs2);
      const on = line >= 0 && !!lines[line];

      if (!on) {
        copy.classList.add('is-hidden');
        cur = -2;
        curWord = -2;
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
        curWord = -2;
        ripples.push({ x: W * 0.5, y: H * 0.68, t0: now, amp: H * 0.034 });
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
      if (word !== curWord && word >= 0) {
        curWord = word;
        ripples.push({ x: W * 0.5, y: H * 0.68, t0: now, amp: H * 0.014 });
      }
      if (ripples.length > 5) ripples.splice(0, ripples.length - 5);
      sweep.paint(wordEls, lines[cur], tMs2);

      g.clearRect(0, 0, W, H);
      const palette = paletteNow();
      const flow = Math.min(dt * 60, 2);
      for (const rp of ripples) {
        const age = now - rp.t0;
        if (age < 0 || age > 2.4) continue;
        const rad = age * W * 0.52;
        const decay = Math.exp(-age * 2.1) * rp.amp;
        const width = Math.max(14, W * 0.035);
        for (let i = 0; i < dots.length; i++) {
          const d = dots[i];
          const dist = Math.hypot(d.x - rp.x, d.y - rp.y);
          const q = (dist - rad) / width;
          if (q < -2.6 || q > 2.6) continue;
          const band = Math.exp(-q * q);
          d.dy = (d.dy || 0) + band * decay * Math.sin(q * 2.4) * flow * 0.5;
          d.dx = (d.dx || 0) + band * decay * 0.3 * Math.cos(q * 2.4) * flow * 0.5;
        }
      }
      ripples = ripples.filter((rp) => now - rp.t0 <= 2.4);

      let lastKind = -1;
      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        d.dy = (d.dy || 0) * Math.exp(-dt * 5);
        d.dx = (d.dx || 0) * Math.exp(-dt * 5);
        const bob = Math.sin(now * 0.8 + d.ph) * (H * 0.006);
        const grow = 1 + Math.min(0.55, Math.abs(d.dy) * 0.06);
        if (d.kind !== lastKind) {
          g.fillStyle = d.kind ? palette.highlight || palette.text : palette.text;
          lastKind = d.kind;
        }
        g.globalAlpha = d.a;
        g.beginPath();
        g.arc(d.x + (d.dx || 0), d.y + bob + (d.dy || 0), d.r * grow, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
    },
    remount() {
      W = 0;
      dots = [];
      ripples = [];
      cur = -2;
      curWord = -2;
      wordEls = [];
    },
    destroy() {
      try {
        ro?.disconnect();
      } catch (err) {}
    },
  };
}
