import { esc } from '../shared/lyrics.js';

// Shared word highlight engine. Every style uses these numbers, so the sweep
// behaves the same in the app, the wallpaper and the style previews.
export const SWIPE_LEAD = 0.1;
export const SWIPE_RATIO = 1.6;
export const LONG_WORD_MS = 1500;
const Q = 24;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const escAttr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function lineWords(line) {
  if (!line) return [];
  if (line.words && line.words.length) return line.words;
  if (!line.text) return [];
  return [{ text: line.text, startMs: line.startMs, endMs: line.endMs }];
}

// Markup for one line. `opts.static` builds plain done-coloured words (used for
// neighbour lines), `opts.textOnly` returns the raw text.
export function wordsHtml(line, opts = {}) {
  const ws = lineWords(line);
  if (opts.textOnly) return esc(line?.text || '');
  const extra = opts.wordClass ? ` ${opts.wordClass}` : '';
  return ws
    .map((w, j) => {
      const long = w.endMs - w.startMs >= LONG_WORD_MS ? ' hw-long' : '';
      const cls = opts.static ? ' hw-static' : extra;
      return `<span class="hw${long}${cls}" data-j="${j}" data-t="${escAttr(w.text)}"><span class="hw-t">${esc(w.text)}</span></span>`;
    })
    .join(opts.sep ?? ' ');
}

export function wordProgress(w, line, j, t, wordSynced) {
  if (!w) return 0;
  if (!wordSynced) {
    const ws = line?.words || [];
    const n = ws.length || 1;
    const lp = clamp((t - line.startMs) / Math.max(200, line.endMs - line.startMs), 0, 1);
    const lo = j / n;
    const hi = (j + 1) / n;
    return clamp((lp - lo) / (hi - lo || 1), 0, 1);
  }
  const dur = Math.max(60, w.endMs - w.startMs);
  const raw = clamp((t - w.startMs + dur * SWIPE_LEAD) / (dur * SWIPE_RATIO), 0, 1);
  return raw * raw * (3 - 2 * raw);
}

export function createSweep(lyrics, opts = {}) {
  const wordSynced = opts.wordSynced ?? !!lyrics?.wordSynced;
  const qv = opts.q || Q;
  const cache = new WeakMap();

  function set(el, p) {
    if (!el) return;
    const q = Math.round(p * qv) / qv;
    if (cache.get(el) === q) return;
    cache.set(el, q);
    if (q <= 0) {
      el.removeAttribute('data-on');
      el.removeAttribute('data-done');
      el.style.removeProperty('--p');
    } else if (q >= 1) {
      el.removeAttribute('data-on');
      el.dataset.done = '1';
      el.style.removeProperty('--p');
    } else {
      el.removeAttribute('data-done');
      el.dataset.on = '1';
      el.style.setProperty('--p', String(q));
    }
  }

  function clear(el) {
    if (!el) return;
    cache.delete(el);
    el.removeAttribute('data-on');
    el.removeAttribute('data-done');
    el.style.removeProperty('--p');
  }

  function clearAll(els) {
    for (let i = 0; i < (els?.length || 0); i++) clear(els[i]);
  }

  // Paint an array of word elements (or every .hw inside a container) for `line`.
  function paint(target, line, t) {
    const els = target instanceof Element ? target.querySelectorAll('.hw') : target || [];
    const ws = line?.words || [];
    for (let j = 0; j < els.length; j++) {
      const el = els[j];
      if (el.classList.contains('hw-static')) continue;
      const w = ws[j];
      if (!w) {
        clear(el);
        continue;
      }
      set(el, wordProgress(w, line, j, t, wordSynced));
    }
  }

  return { paint, clear, clearAll, set, wordSynced };
}
