import { activeAt } from '../shared/lyrics.js';
import { wordsHtml, createSweep } from './sweep.js';

const ANCHOR = 0.5;
const BREAK_MIN_MS = 3200;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Karaoke: a centred sing-along column. The current line sits big in the middle
// with the shared sweep, neighbours roll above and below. Short dots mark long
// instrumental breaks.
export function mountKaraoke(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);
  const cfg = ctx.styleCfg || {};
  const total = clamp(Math.round(Number(cfg.lines) || 1), 1, 7);
  const prevN = Math.floor(total / 2);
  const nextN = total - 1 - prevN;

  const viewport = document.createElement('div');
  viewport.className = 'kr-viewport is-hidden';
  const dots = document.createElement('div');
  dots.className = 'kr-break';
  dots.innerHTML = '<span></span><span></span><span></span>';
  const track = document.createElement('div');
  track.className = 'kr-track';
  viewport.append(dots, track);
  root.appendChild(viewport);

  const els = [];
  const lineWords = [];
  lines.forEach((line) => {
    const el = document.createElement('div');
    el.className = 'kr-line';
    el.innerHTML = wordsHtml(line);
    track.appendChild(el);
    els.push(el);
    lineWords.push([...el.children]);
  });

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
      const near = i >= lo && i <= hi;
      els[i].style.visibility = near ? 'visible' : 'hidden';
      if (near) els[i].style.top = `${tops[i].toFixed(1)}px`;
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
    H = Math.max(1, Math.round(rect.height));
    heights = els.map((el) => el.offsetHeight || 60);
    const gap = Math.max(14, H * 0.08);
    let y = 0;
    tops = heights.map((h) => {
      const top = y;
      y += h + gap;
      return top;
    });
    if (cur >= 0 && els[cur]) {
      showWindow(cur);
      targetY = H * ANCHOR - (tops[cur] + heights[cur] / 2);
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
        targetY = H * ANCHOR - (tops[cur] + heights[cur] / 2);
        if (prev < 0 || Math.abs(targetY - trackY) > H) trackY = targetY;
        for (let i = 0; i < els.length; i++) {
          els[i].classList.toggle('is-cur', i === cur);
          els[i].classList.toggle('is-past', i < cur);
          els[i].classList.toggle('is-next', i > cur);
        }
        const gapBefore = cur > 0 ? lines[cur].startMs - lines[cur - 1].endMs : 0;
        dots.classList.toggle('is-on', gapBefore >= BREAK_MIN_MS);
        showWindow(cur);
        if (Math.abs(targetY - trackY) > H) trackY = targetY;
      }
      trackY += (targetY - trackY) * (1 - Math.exp(-dt * 7.5));
      if (Math.abs(targetY - trackY) < 0.05) trackY = targetY;
      track.style.transform = `translate3d(0,${trackY.toFixed(2)}px,0)`;
      sweep.paint(lineWords[cur], lines[cur], t);
    },
    remount() {
      tops = [];
      cur = -2;
      lastT = -1;
      dirty = true;
    },
    destroy() {
      try {
        ro?.disconnect();
      } catch (err) {}
    },
  };
}
