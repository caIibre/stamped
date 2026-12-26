import { activeAt } from '../shared/lyrics.js';
import { wordsHtml, createSweep } from './sweep.js';

// Record: a slow turning vinyl beside a three-line lyric block.
export function mountRecord(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);

  const stage = document.createElement('div');
  stage.className = 'rec-stage is-hidden';
  stage.innerHTML =
    '<div class="rec-disc" aria-hidden="true"><div class="rec-sheen"></div><div class="rec-label"><span></span></div><i class="rec-hole"></i></div>' +
    '<div class="rec-copy">' +
    '<div class="rec-slot rec-prev"><div class="rec-line"></div></div>' +
    '<div class="rec-slot rec-now"><div class="rec-line"></div></div>' +
    '<div class="rec-slot rec-next"><div class="rec-line"></div></div>' +
    '</div>';
  root.appendChild(stage);

  const slots = {
    prev: { slot: stage.querySelector('.rec-prev'), line: stage.querySelector('.rec-prev .rec-line') },
    now: { slot: stage.querySelector('.rec-now'), line: stage.querySelector('.rec-now .rec-line') },
    next: { slot: stage.querySelector('.rec-next'), line: stage.querySelector('.rec-next .rec-line') },
  };

  let cur = -2;
  let wordEls = [];

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      const { line } = activeAt(lyrics, t);
      if (line < 0 || !lines[line]) {
        stage.classList.add('is-hidden');
        cur = -2;
        wordEls = [];
        return;
      }
      stage.classList.remove('is-hidden');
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
      sweep.paint(wordEls, lines[cur], t);
    },
    remount() {
      cur = -2;
      wordEls = [];
    },
    destroy() {},
  };
}
