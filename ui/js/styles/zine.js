import { esc, activeAt } from '../shared/lyrics.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ROTS = [-2.6, 1.8, -1.2, 2.9, -0.8, 2.2, -2.1, 1.1];

/// Zine: cut-out words on paper chips. The word being sung gets a highlighter
/// swipe dragged across it.
export function mountZine(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const wordSynced = !!lyrics?.wordSynced;

  const stage = document.createElement('div');
  stage.className = 'zn-stage';
  stage.innerHTML = `<div class="zn-prev"></div><div class="zn-cur"></div><div class="zn-next"></div>`;
  root.appendChild(stage);
  const prevEl = stage.querySelector('.zn-prev');
  const curEl = stage.querySelector('.zn-cur');
  const nextEl = stage.querySelector('.zn-next');

  let key = '';
  let wordEls = [];
  let lastP = -1;
  let lastT = -1;

  function lineHtml(line, offset) {
    return (line?.words || [])
      .map(
        (w, j) =>
          `<span class="zn-w" style="--rot:${ROTS[(j + offset) % ROTS.length]}deg" data-j="${j}"><i class="zn-mark"></i><span class="zn-t">${esc(w.text)}</span></span>`,
      )
      .join(' ');
  }

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      lastT = t;
      const { line, word } = activeAt(lyrics, t);
      if (line < 0 || !lines[line]) {
        stage.classList.add('is-hidden');
        key = '';
        return;
      }
      stage.classList.remove('is-hidden');
      const ln = lines[line];
      const ws = ln.words || [];
      const wi = clamp(Math.max(0, word), 0, Math.max(0, ws.length - 1));
      const k = `${line}:${wi}`;
      if (k !== key) {
        key = k;
        if (curEl.dataset.line !== String(line)) {
          curEl.dataset.line = String(line);
          prevEl.innerHTML = line > 0 ? lineHtml(lines[line - 1], line - 1) : '';
          curEl.innerHTML = lineHtml(ln, line);
          nextEl.innerHTML = lines[line + 1] ? lineHtml(lines[line + 1], line + 1) : '';
          curEl.classList.remove('zn-in');
          void curEl.offsetWidth;
          curEl.classList.add('zn-in');
        }
        wordEls = [...curEl.querySelectorAll('.zn-w')];
        lastP = -1;
        wordEls.forEach((el, j) => {
          el.classList.toggle('is-past', j < wi);
          el.classList.toggle('is-now', j === wi);
        });
      }
      const w = ws[wi];
      let p = 0;
      if (w) {
        if (!wordSynced) {
          const lp = clamp((t - ln.startMs) / Math.max(200, ln.endMs - ln.startMs), 0, 1);
          const lo = wi / ws.length;
          const hi = (wi + 1) / ws.length;
          p = clamp((lp - lo) / (hi - lo || 1), 0, 1);
        } else {
          p = clamp((t - w.startMs) / Math.max(60, w.endMs - w.startMs), 0, 1);
          // Small lead so the swipe starts right as the word lands.
          p = clamp(p * 1.08, 0, 1);
        }
      }
      const q = Math.round(p * 24) / 24;
      if (q !== lastP) {
        lastP = q;
        const el = wordEls[wi];
        if (el) el.style.setProperty('--p', String(q));
      }
      void lastT;
    },
    remount() {
      key = '';
      lastP = -1;
    },
  };
}
