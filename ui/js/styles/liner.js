import { esc, activeAt } from '../shared/lyrics.js';

const SWIPE_LEAD = 0.1;
const SWIPE_RATIO = 1.6;
const LONG_WORD_MS = 1500;
const ANCHOR = 0.42;
const Q = 24;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/// Liner: a calm scrolling column. Sung words sweep from dim to bright with a
/// soft light that runs across each word; long words carry a glow.
export function mountLiner(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const wordSynced = !!lyrics?.wordSynced;
  const cfg = ctx.styleCfg || {};
  const total = clamp(Math.round(Number(cfg.lines) || 3), 1, 7);
  const prevN = Math.floor(total / 2);
  const nextN = total - 1 - prevN;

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
    el.innerHTML = (line.words || [])
      .map((w) => {
        const long = w.endMs - w.startMs >= LONG_WORD_MS ? ' ln-long' : '';
        return `<span class="ln-w${long}"><span class="ln-t">${esc(w.text)}</span></span>`;
      })
      .join(' ');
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
  const wordQ = new Map();

  function showWindow(curLine) {
    const lo = Math.max(0, curLine - prevN);
    const hi = Math.min(els.length - 1, curLine + nextN);
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      const near = i >= lo && i <= hi;
      el.style.visibility = near ? 'visible' : 'hidden';
      if (near) el.style.transform = `translate3d(0,${tops[i].toFixed(1)}px,0)`;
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
    const gap = Math.max(14, H * 0.075);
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

  function clearWord(el) {
    if (!el) return;
    if (el.dataset.on === '1' || el.dataset.done === '1') {
      el.removeAttribute('data-on');
      el.removeAttribute('data-done');
      el.style.removeProperty('--p');
    }
  }

  function setWord(el, key, p) {
    if (!el) return;
    const q = Math.round(p * Q) / Q;
    if (wordQ.get(key) === q) return;
    wordQ.set(key, q);
    if (q <= 0) {
      clearWord(el);
    } else if (q >= 1) {
      if (el.dataset.done !== '1') {
        el.removeAttribute('data-on');
        el.dataset.done = '1';
        el.style.removeProperty('--p');
      }
    } else {
      if (el.dataset.on !== '1') {
        el.removeAttribute('data-done');
        el.dataset.on = '1';
      }
      el.style.setProperty('--p', String(q));
    }
  }

  function paintLine(i, t) {
    const line = lines[i];
    const ws = line.words || [];
    const wEls = lineWords[i] || [];
    if (!wordSynced) {
      const p = clamp((t - line.startMs) / Math.max(200, line.endMs - line.startMs), 0, 1);
      const n = ws.length || 1;
      for (let j = 0; j < wEls.length; j++) {
        const lo = j / n;
        const hi = (j + 1) / n;
        setWord(wEls[j], j, clamp((p - lo) / (hi - lo || 1), 0, 1));
      }
      return;
    }
    for (let j = 0; j < ws.length; j++) {
      const w = ws[j];
      const dur = Math.max(60, w.endMs - w.startMs);
      const lead = dur * SWIPE_LEAD;
      const raw = clamp((t - w.startMs + lead) / (dur * SWIPE_RATIO), 0, 1);
      // Ease the sweep so it lingers at both ends like a soft brush of light.
      const eased = raw * raw * (3 - 2 * raw);
      setWord(wEls[j], j, eased);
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
        const lo = prev < 0 ? line : Math.min(prev, line);
        const hi = prev < 0 ? line : Math.max(prev, line);
        cur = line;
        wordQ.clear();
        targetY = H * ANCHOR - (tops[cur] + heights[cur] / 2);
        if (prev < 0 || Math.abs(targetY - trackY) > H) trackY = targetY;
        for (let i = 0; i < els.length; i++) {
          const el = els[i];
          el.classList.toggle('is-cur', i === cur);
          el.classList.toggle('is-past', i < cur);
          el.classList.toggle('is-next', i > cur);
          if (i >= lo && i <= hi && i !== cur) {
            for (const w of lineWords[i]) clearWord(w);
          }
        }
        showWindow(cur);
        if (Math.abs(targetY - trackY) > H) trackY = targetY;
      }
      trackY += (targetY - trackY) * (1 - Math.exp(-dt * 7.5));
      if (Math.abs(targetY - trackY) < 0.05) trackY = targetY;
      track.style.transform = `translate3d(0,${trackY.toFixed(2)}px,0)`;
      paintLine(cur, t);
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
        /* ignore */
      }
    },
  };
}

export const LINER_CONSTANTS = { SWIPE_LEAD, SWIPE_RATIO, LONG_WORD_MS, ANCHOR };
