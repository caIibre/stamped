import { esc, activeAt } from '../shared/lyrics.js';

const ANCHOR = 0.26;
const DIM_ALPHA = 0.3;
const EDGE_FADE = 0.1;
const BLUR_PER_LINE = 1.2;
const MAX_BLUR = 4;
const BREAK_MIN_MS = 7000;
const BREAK_HOLD_MS = 60;
/// Letters that light up together in the highlight sweep.
const PAIR = 2;
/// Highlight steps per group; lower is lighter on the CPU, higher is finer.
const Q = 32;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function lettersFor(word) {
  let html = '';
  for (const ch of [...word.text]) {
    html += `<span class="kr-c">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`;
  }
  return html;
}

/// Karaoke: the active line sits low, words ahead float blurred above and
/// below, and the sung letters light up two at a time. The highlight then
/// glides to the next line.
export function mountKaraoke(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const wordSynced = !!lyrics?.wordSynced;

  const stage = document.createElement('div');
  stage.className = 'kr-stage is-hidden';
  const viewport = document.createElement('div');
  viewport.className = 'kr-viewport';
  const track = document.createElement('div');
  track.className = 'kr-track';
  viewport.appendChild(track);
  const dots = document.createElement('div');
  dots.className = 'kr-dots';
  dots.innerHTML = '<span></span><span></span><span></span>';
  stage.append(viewport, dots);
  root.appendChild(stage);

  const els = [];
  const charBase = [];
  const wordNodes = [];
  let totalChars = 0;
  lines.forEach((line) => {
    const el = document.createElement('div');
    el.className = 'kr-line';
    el.innerHTML = (line.words || []).map((w) => `<span class="kr-w">${lettersFor(w)}</span>`).join(' ');
    track.appendChild(el);
    const words = [];
    let off = 0;
    for (const wEl of el.children) {
      const chars = [];
      for (const c of wEl.children) chars.push(c);
      words.push({ el: wEl, chars, off });
      off += chars.length;
    }
    charBase.push(totalChars);
    totalChars += off;
    wordNodes.push(words);
    els.push(el);
  });
  // Last painted highlight step for every letter (-1 = needs a repaint).
  const lastQ = new Float32Array(totalChars).fill(-1);

  let W = 0;
  let H = 0;
  let tops = [];
  let heights = [];
  let cur = -2;
  let trackY = 0;
  let targetY = 0;
  let lastT = -1;
  let visible = false;
  let dirty = true;
  let warm = 0;
  let breakKey = '';
  let ro = null;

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
    heights = els.map((el) => el.offsetHeight || 64);
    const gap = Math.max(10, H * 0.055);
    let y = 0;
    tops = heights.map((h) => {
      const top = y;
      y += h + gap;
      return top;
    });
    // Keep the current line anchored after a resize or a late font load.
    if (cur >= 0 && els[cur]) {
      for (let i = 0; i < els.length; i++) {
        if (Math.abs(i - cur) <= 3) setLineStyles(i);
        else els[i].style.visibility = 'hidden';
      }
      targetY = H * ANCHOR - (tops[cur] + heights[cur] / 2);
      trackY = targetY;
    }
  }

  function show(on) {
    if (visible === on) return;
    visible = on;
    stage.classList.toggle('is-hidden', !on);
  }

  function setLineStyles(i) {
    const el = els[i];
    if (!el) return;
    const d = i - cur;
    const dist = Math.abs(d);
    const alpha = d < 0 ? DIM_ALPHA : d === 0 ? 1 : Math.max(DIM_ALPHA, 0.62 - Math.max(0, dist - 1) * 0.12);
    const blur = dist === 0 ? 0 : Math.min(MAX_BLUR, dist * BLUR_PER_LINE);
    const scale = dist === 0 ? 1 : Math.max(0.9, 1 - dist * 0.028);
    el.style.opacity = alpha === 1 ? '' : String(alpha);
    el.style.filter = blur ? `blur(${blur.toFixed(1)}px)` : '';
    el.style.transform = `translate3d(0,${tops[i].toFixed(1)}px,0) scale(${scale.toFixed(3)})`;
    el.style.visibility = 'visible';
  }

  function clearLine(i) {
    const words = wordNodes[i];
    if (!words) return;
    const base = charBase[i];
    let k = 0;
    for (const w of words) {
      w.el.classList.remove('is-break');
      for (const c of w.chars) {
        c.style.removeProperty('--p');
        c.style.transform = '';
        lastQ[base + k] = -1;
        k++;
      }
    }
  }

  function paintChar(el, idx, lp) {
    const q = Math.round(lp * Q) / Q;
    if (lastQ[idx] === q) return;
    lastQ[idx] = q;
    el.style.setProperty('--p', String(q));
    if (q > 0 && q < 1) {
      const fl = Math.sin(Math.PI * q) * 0.14;
      el.style.transform = fl > 0.012 ? `translate3d(0,${(-fl).toFixed(3)}em,0)` : '';
    } else {
      el.style.transform = '';
    }
  }

  function sweepLine(li, t) {
    const line = lines[li];
    const ws = line.words || [];
    const words = wordNodes[li];
    const base = charBase[li];
    if (!wordSynced) {
      // Line-synced fallback: sweep the whole line in pairs instead of per word.
      const p = clamp((t - line.startMs) / Math.max(200, line.endMs - line.startMs), 0, 1);
      let groups = 0;
      for (const w of words) groups += Math.ceil(w.chars.length / PAIR);
      if (!groups) return;
      let gi = 0;
      for (const w of words) {
        const n = w.chars.length;
        for (let c = 0; c < n; c += PAIR) {
          const lp = clamp(p * groups - gi, 0, 1);
          const end = Math.min(n, c + PAIR);
          for (let k = c; k < end; k++) paintChar(w.chars[k], base + w.off + k, lp);
          gi++;
        }
      }
      return;
    }
    for (let j = 0; j < ws.length; j++) {
      const w = ws[j];
      const wEl = words[j];
      if (!wEl) continue;
      const n = wEl.chars.length;
      if (!n) continue;
      const dur = Math.max(60, w.endMs - w.startMs);
      const raw = clamp((t - w.startMs) / dur, 0, 1);
      const groups = Math.ceil(n / PAIR);
      const step = raw * (groups + 0.5);
      for (let g = 0; g < groups; g++) {
        const lp = clamp(step - g, 0, 1);
        const end = Math.min(n, g * PAIR + PAIR);
        for (let k = g * PAIR; k < end; k++) paintChar(wEl.chars[k], base + wEl.off + k, lp);
      }
    }
  }

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      warm++;
      // Fonts can load after mount and change line heights.
      if (warm === 24 || warm === 80) dirty = true;
      measure();
      const { line } = activeAt(lyrics, t);
      const dt = lastT < 0 ? 0.016 : clamp((t - lastT) / 1000, 0, 0.1);
      lastT = t;
      if (line < 0 || !lines[line]) {
        show(false);
        cur = -2;
        return;
      }
      show(true);

      if (line !== cur) {
        const prev = cur;
        if (prev >= 0) {
          clearLine(prev);
          els[prev]?.classList.add('done');
          for (let i = prev; i > line; i--) clearLine(i);
        }
        cur = line;
        clearLine(cur);
        for (let i = 0; i < els.length; i++) {
          const el = els[i];
          el.classList.toggle('is-cur', i === cur);
          el.classList.toggle('is-past', i < cur);
          el.classList.toggle('is-next', i > cur);
          if (Math.abs(i - cur) <= 3) setLineStyles(i);
          else el.style.visibility = 'hidden';
        }
        targetY = H * ANCHOR - (tops[cur] + heights[cur] / 2);
        if (prev < 0 || Math.abs(trackY - targetY) > H) trackY = targetY;
      }

      // Exponential ease of the vertical track: a smooth glide to the next line.
      trackY += (targetY - trackY) * (1 - Math.exp(-dt * 7.5));
      if (Math.abs(targetY - trackY) < 0.05) trackY = targetY;
      track.style.transform = `translate3d(0,${trackY.toFixed(2)}px,0)`;

      // Long instrumental break: show three breathing dots, dim the last line.
      const nextLine = lines[cur + 1];
      let inBreak = false;
      if (nextLine && nextLine.startMs - lines[cur].endMs >= BREAK_MIN_MS) {
        inBreak = t >= lines[cur].endMs + BREAK_HOLD_MS && t < nextLine.startMs - 260;
      }
      const bk = inBreak ? `${cur}` : '';
      if (bk !== breakKey) {
        breakKey = bk;
        dots.classList.toggle('on', inBreak);
        stage.classList.toggle('is-break', inBreak);
      }

      sweepLine(cur, t);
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

export const KARAOKE_CONSTANTS = { ANCHOR, DIM_ALPHA, EDGE_FADE, BLUR_PER_LINE, MAX_BLUR, BREAK_MIN_MS, PAIR };
