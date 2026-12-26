import { activeAt } from '../shared/lyrics.js';
import { wordsHtml, createSweep } from './sweep.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));


export function mountLiner(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);
  const cfg = ctx.styleCfg || {};
  const total = clamp(Math.round(Number(cfg.lines) || 1), 1, 7);
  const prevN = Math.floor(total / 2);
  const nextN = total - 1 - prevN;
  const ANCHOR = total === 1 ? 0.5 : 0.42;

  const viewport = document.createElement('div');
  viewport.className = 'ln-viewport is-hidden';
  const track = document.createElement('div');
  track.className = 'ln-track';
  viewport.appendChild(track);
  root.appendChild(viewport);

  const els = [];
  const lineWords = [];
  lines.forEach((line) => {
    const el = document.createElement('div');
    el.className = 'ln-line';
    el.innerHTML = wordsHtml(line);
    track.appendChild(el);
    els.push(el);
    lineWords.push([...el.children]);
  });

  let W = 0;
  let H = 0;
  let tops = [];
  let heights = [];
  let cur = -2;
  let trackY = 0;
  let targetY = 0;
  let lastT = -1;
  let dirty = true;
  let warm = 0;
  let ro = null;

  function showWindow(curLine) {
    const lo = Math.max(0, curLine - prevN);
    const hi = Math.min(els.length - 1, curLine + nextN);
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      const near = i >= lo && i <= hi;
      el.style.visibility = near ? 'visible' : 'hidden';
      if (near) el.style.transform = `translate3d(0,${Math.round(tops[i])}px,0)`;
    }
  }

  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(() => {
      dirty = true;
    });
    ro.observe(root);
  }

  function measure() {
    if (!ro) dirty = true;
    if (!dirty && tops.length) return;
    dirty = false;
    const rect = root.getBoundingClientRect();
    W = Math.max(1, Math.round(rect.width));
    H = Math.max(1, Math.round(rect.height));
    heights = els.map((el) => el.offsetHeight || 56);
    const gap = Math.round(Math.max(14, H * 0.075));
    let y = 0;
    tops = heights.map((h) => {
      const top = y;
      y += h + gap;
      return top;
    });
    if (cur >= 0 && els[cur]) {
      showWindow(cur);
      targetY = Math.round(H * ANCHOR - (tops[cur] + heights[cur] / 2));
      trackY = targetY;
    }
  }

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      warm++;
      if (warm === 24 || warm === 80) dirty = true;
      measure();
      const { line } = activeAt(lyrics, t);
      const dt = lastT < 0 ? 0.016 : clamp((t - lastT) / 1000, 0, 0.1);
      lastT = t;
      if (line < 0 || !lines[line]) {
        viewport.classList.add('is-hidden');
        cur = -2;
        return;
      }
      viewport.classList.remove('is-hidden');
      if (line !== cur) {
        const prev = cur;
        cur = line;
        targetY = Math.round(H * ANCHOR - (tops[cur] + heights[cur] / 2));
        if (prev < 0 || Math.abs(targetY - trackY) > H) trackY = targetY;
        for (let i = 0; i < els.length; i++) {
          const el = els[i];
          el.classList.toggle('is-cur', i === cur);
          el.classList.toggle('is-past', i < cur);
          el.classList.toggle('is-next', i > cur);
        }
        showWindow(cur);
        if (Math.abs(targetY - trackY) > H) trackY = targetY;
      }
      trackY += (targetY - trackY) * (1 - Math.exp(-dt * 7.5));
      if (Math.abs(targetY - trackY) < 0.05) trackY = targetY;
      // Whole pixels only: a fractional vertical offset resamples every glyph
      // and makes the lyrics look soft while they scroll.
      track.style.transform = `translate3d(0,${Math.round(trackY)}px,0)`;
      sweep.paint(lineWords[cur], lines[cur], t);
    },
    remount() {
      W = 0;
      tops = [];
      cur = -2;
      lastT = -1;
      dirty = true;
    },
    destroy() {
      try {
        ro?.disconnect();
      } catch (err) {

      }
    },
  };
}
