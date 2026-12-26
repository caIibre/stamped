import { activeAt } from '../shared/lyrics.js';
import { wordsHtml, createSweep } from './sweep.js';

// Shared three-line stage: previous line on top, current line in the middle,
// next line below. Ship, Fisheye, Visual and Prism are built on this.
export function createLineStack(root, ctx, opts = {}) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);
  const chips = !!opts.chips;

  const stage = document.createElement('div');
  stage.className = `ls-stage is-hidden${opts.stageClass ? ` ${opts.stageClass}` : ''}`;
  stage.innerHTML =
    (opts.deco || '') +
    '<div class="ls-slot ls-prev"><div class="ls-line"></div></div>' +
    '<div class="ls-slot ls-now"><div class="ls-line"></div></div>' +
    '<div class="ls-slot ls-next"><div class="ls-line"></div></div>';
  root.appendChild(stage);

  const prevSlot = stage.querySelector('.ls-prev');
  const nowSlot = stage.querySelector('.ls-now');
  const nextSlot = stage.querySelector('.ls-next');
  const slots = {
    prev: { slot: prevSlot, line: prevSlot.querySelector('.ls-line') },
    now: { slot: nowSlot, line: nowSlot.querySelector('.ls-line') },
    next: { slot: nextSlot, line: nextSlot.querySelector('.ls-line') },
  };

  let cur = -2;
  let wordEls = [];
  let chipEls = [];
  let chipLayer = null;
  let onChange = opts.onChange || null;

  function buildChips() {
    if (!chips) return;
    const lineEl = slots.now.line;
    chipLayer = document.createElement('div');
    chipLayer.className = 'chip-layer';
    lineEl.appendChild(chipLayer);
    chipEls = wordEls.map(() => {
      const c = document.createElement('span');
      c.className = 'chip';
      chipLayer.appendChild(c);
      return c;
    });
  }

  function layoutChips() {
    if (!chips) return;
    for (let i = 0; i < wordEls.length; i++) {
      const w = wordEls[i];
      const c = chipEls[i];
      if (!w || !c) continue;
      const h = w.offsetHeight || 20;
      const px = Math.round(h * 0.17);
      const py = Math.round(h * 0.07);
      c.style.left = `${w.offsetLeft - px}px`;
      c.style.top = `${w.offsetTop - py}px`;
      c.style.width = `${w.offsetWidth + px * 2}px`;
      c.style.height = `${w.offsetHeight + py * 2}px`;
    }
  }

  function syncChips() {
    if (!chips) return;
    for (let i = 0; i < wordEls.length; i++) {
      const w = wordEls[i];
      const c = chipEls[i];
      if (!w || !c) continue;
      if (w.dataset.on) c.dataset.on = '1';
      else c.removeAttribute('data-on');
      if (w.dataset.done) c.dataset.done = '1';
      else c.removeAttribute('data-done');
      c.style.transform = w.style.transform || '';
    }
  }

  const api = {
    stage,
    slots,
    sweep,
    lines,
    get line() {
      return cur;
    },
    get words() {
      return wordEls;
    },
    get chips() {
      return chipEls;
    },
    layoutChips,
    syncChips,
    update(t) {
      const { line } = activeAt(lyrics, t);
      const valid = line >= 0 && !!lines[line];
      if (!valid) {
        if (cur !== -2) {
          cur = -2;
          wordEls = [];
          chipEls = [];
          chipLayer = null;
          stage.classList.add('is-hidden');
        }
        return false;
      }
      stage.classList.remove('is-hidden');
      let changed = false;
      if (line !== cur) {
        cur = line;
        changed = true;
        chipEls = [];
        chipLayer = null;
        for (const k of ['prev', 'now', 'next']) {
          const idx = k === 'prev' ? line - 1 : k === 'next' ? line + 1 : line;
          const ln = idx >= 0 && idx < lines.length ? lines[idx] : null;
          slots[k].line.innerHTML = ln ? wordsHtml(ln) : '';
          slots[k].slot.classList.toggle('is-empty', !ln);
        }
        slots.now.line.classList.remove('is-in');
        void slots.now.line.offsetWidth;
        slots.now.line.classList.add('is-in');
        wordEls = [...slots.now.line.querySelectorAll('.hw')];
        sweep.clearAll(wordEls);
        buildChips();
        if (onChange) onChange(line, api);
      }
      sweep.paint(wordEls, lines[cur], t);
      syncChips();
      return changed;
    },
    remount() {
      cur = -2;
      wordEls = [];
      chipEls = [];
      chipLayer = null;
    },
    destroy() {},
  };
  return api;
}
