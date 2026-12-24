import { esc, activeAt, wordState } from '../shared/lyrics.js';
import { iconFor, iconSvg, iconKeyFor } from '../shared/icons.js';

/// Shared three-word teleprompter: previous, current, and next word in a line.
function createStack(root, ctx, opts = {}) {
  const lyrics = ctx.lyrics;
  const stack = document.createElement('div');
  stack.className = 'k-stack';
  stack.innerHTML = ['prev', 'now', 'next']
    .map((k) => `<div class="k-slot k-${k}"><div class="k-word"></div></div>`)
    .join('');
  root.appendChild(stack);
  if (opts.lens) {
    const lens = document.createElement('div');
    lens.className = 'k-lens';
    root.appendChild(lens);
  }
  const slots = {};
  for (const k of ['prev', 'now', 'next']) slots[k] = stack.querySelector(`.k-${k} .k-word`);
  // One flat word stream so the stack flows across line breaks.
  const all = [];
  const starts = [];
  (lyrics?.lines || []).forEach((l) => {
    starts.push(all.length);
    (l.words || []).forEach((w) => all.push(w));
  });
  let key = '';

  function fill(slot, word) {
    if (!word) {
      slot.innerHTML = '';
      slot.parentElement.classList.add('is-empty');
      return;
    }
    slot.parentElement.classList.remove('is-empty');
    slot.innerHTML = `<span class="k-text">${esc(word.text)}</span>${opts.icons ? iconFor(word.text) : ''}`;
  }

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      const nodes = lyrics?.lines || [];
      if (line < 0 || !nodes[line]) {
        if (key !== 'none') {
          key = 'none';
          stack.classList.add('is-hidden');
        }
        return;
      }
      stack.classList.remove('is-hidden');
      const k = `${line}:${word}`;
      if (k === key) return;
      key = k;
      const gi = (starts[line] ?? 0) + Math.max(0, word);
      fill(slots.prev, all[gi - 1]);
      fill(slots.now, all[gi]);
      fill(slots.next, all[gi + 1]);
      slots.now.classList.remove('land');
      void slots.now.offsetWidth;
      slots.now.classList.add('land');
    },
  };
}

export function mountShip(root, ctx) {
  return createStack(root, ctx);
}

export function mountFisheye(root, ctx) {
  return createStack(root, ctx, { lens: true });
}

export function mountVisual(root, ctx) {
  return createStack(root, ctx, { icons: true });
}

export function mountFisheyeVisual(root, ctx) {
  return createStack(root, ctx, { lens: true, icons: true });
}

/* ── Flat word stream helpers ──────────────────────────────── */

function flatWords(lyrics) {
  const all = [];
  const starts = [];
  (lyrics?.lines || []).forEach((l) => {
    starts.push(all.length);
    (l.words || []).forEach((w) => all.push(w));
  });
  return { all, starts };
}

/* ── Wall: the whole song on one rising wall ───────────────── */

export function mountWall(root, ctx) {
  const lyrics = ctx.lyrics;
  const view = document.createElement('div');
  view.className = 'k-wall';
  const tilt = document.createElement('div');
  tilt.className = 'k-wall-tilt';
  const inner = document.createElement('div');
  inner.className = 'k-wall-inner';
  tilt.appendChild(inner);
  view.appendChild(tilt);
  root.appendChild(view);

  const lines = lyrics?.lines || [];
  const lineEls = [];
  lines.forEach((line, li) => {
    const el = document.createElement('div');
    el.className = 'k-wall-line';
    el.dataset.i = String(li);
    el.innerHTML = (line.words || [])
      .map((w, wi) => {
        const letters = [...w.text]
          .map((ch, ci) => `<span class="wl" style="--i:${ci}">${esc(ch)}</span>`)
          .join('');
        return `<span class="ww" data-j="${wi}">${letters}</span>`;
      })
      .join(' ');
    inner.appendChild(el);
    lineEls.push(el);
  });

  let curLine = -2;
  let curWord = -2;
  let built = false;

  function place(li, animate) {
    const el = lineEls[li];
    if (!el) return;
    const h = view.clientHeight || 330;
    const target = h * 0.5;
    const mid = el.offsetTop + el.offsetHeight / 2;
    inner.style.transition = animate ? '' : 'none';
    inner.style.transform = `translateY(${Math.round(target - mid)}px)`;
    if (!animate) {
      void inner.offsetWidth;
      inner.style.transition = '';
    }
  }

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      if (line < 0 || !lines[line]) {
        if (built !== false) {
          built = false;
          view.classList.add('is-hidden');
          curLine = -2;
        }
        return;
      }
      if (!built) {
        built = true;
        view.classList.remove('is-hidden');
        place(line, false);
      }
      if (line !== curLine) {
        lineEls.forEach((el, i) => {
          el.classList.toggle('is-active', i === line);
          el.classList.toggle('is-past', i < line);
          el.classList.toggle('is-next', i > line);
        });
        const prevEl = lineEls[curLine];
        if (prevEl) prevEl.querySelectorAll('.ww.now').forEach((n) => n.classList.remove('now'));
        curLine = line;
        curWord = -2;
        place(line, true);
      }
      if (word !== curWord) {
        curWord = word;
        const el = lineEls[line];
        const ws = lines[line].words || [];
        el.querySelectorAll('.ww').forEach((n) => {
          const j = Number(n.dataset.j);
          const st = wordState(ws[j], j, word, t);
          n.classList.remove('past', 'now', 'next');
          if (st === 'now') {
            n.classList.remove('now');
            void n.offsetWidth;
            n.classList.add('now');
          } else {
            n.classList.add(st);
          }
        });
      }
    },
  };
}

/* ── Butter: short phrases glide in and out ────────────────── */

export function mountButter(root, ctx) {
  const { all, starts } = flatWords(ctx.lyrics);
  const stage = document.createElement('div');
  stage.className = 'k-but';
  const light = document.createElement('div');
  light.className = 'k-but-light';
  stage.appendChild(light);
  root.appendChild(stage);

  const PHRASE = 3;
  const phrases = [];
  for (let i = 0; i < all.length; i += PHRASE) phrases.push({ from: i, words: all.slice(i, i + PHRASE) });

  let curPhrase = -2;
  let curGi = -2;
  let curEl = null;
  let oldEl = null;

  function buildPhrase(p) {
    const el = document.createElement('div');
    el.className = 'k-but-phrase';
    el.innerHTML = p.words
      .map((w, k) => `<span class="k-but-word" data-g="${p.from + k}"><span class="k-but-icon">${iconFor(w.text)}</span><span class="k-text">${esc(w.text)}</span></span>`)
      .join('');
    return el;
  }

  function paint(gi, restartWord) {
    if (!curEl) return;
    curEl.querySelectorAll('.k-but-word').forEach((el) => {
      const g = Number(el.dataset.g);
      el.classList.remove('past', 'now', 'next');
      if (g < gi) el.classList.add('past');
      else if (g === gi) {
        el.classList.add('now');
        if (restartWord) {
          el.classList.remove('now');
          void el.offsetWidth;
          el.classList.add('now');
        }
      } else el.classList.add('next');
    });
  }

  return {
    update(t) {
      const { line, word } = activeAt(ctx.lyrics, t);
      if (line < 0 || !all.length) {
        stage.classList.add('is-hidden');
        curPhrase = -2;
        return;
      }
      stage.classList.remove('is-hidden');
      const gi = (starts[line] ?? 0) + Math.max(0, word);
      const pi = Math.min(phrases.length - 1, Math.floor(gi / PHRASE));
      if (pi !== curPhrase) {
        const dir = curPhrase < -1 ? 0 : pi > curPhrase ? 1 : -1;
        if (oldEl) oldEl.remove();
        oldEl = curEl;
        if (oldEl) {
          oldEl.classList.remove('is-current');
          oldEl.classList.add('is-leaving', dir >= 0 ? 'to-left' : 'to-right');
          const dead = oldEl;
          setTimeout(() => {
            if (dead !== curEl) dead.remove();
          }, 620);
        }
        curEl = buildPhrase(phrases[pi]);
        curEl.classList.add('is-current');
        if (dir > 0) curEl.classList.add('from-right');
        else if (dir < 0) curEl.classList.add('from-left');
        curPhrase = pi;
        curGi = -2;
        stage.appendChild(curEl);
        if (dir !== 0) {
          void curEl.offsetWidth;
          curEl.classList.remove('from-right', 'from-left');
        }
      }
      if (gi !== curGi) {
        curGi = gi;
        paint(gi, true);
        light.classList.remove('sweep');
        void light.offsetWidth;
        light.classList.add('sweep');
      }
    },
  };
}

/* ── Slot Machine: three reels and a changing icon ─────────── */

const SLOT_FALLBACK = ['music', 'heart', 'star', 'flame', 'moon', 'droplet', 'sparkle', 'clock', 'cloud', 'pin'];
const ROW_EM = 1.16;

export function mountSlot(root, ctx) {
  const { all, starts } = flatWords(ctx.lyrics);
  const wrap = document.createElement('div');
  wrap.className = 'k-slot';
  wrap.innerHTML = `
    <div class="k-slot-icon"><span></span></div>
    <div class="k-slot-reels">
      ${[0, 1, 2].map((c) => `<div class="k-slot-win" data-c="${c}"><div class="k-slot-strip">${all.map((w) => `<div class="k-slot-item">${esc(w.text)}</div>`).join('')}</div></div>`).join('')}
    </div>`;
  root.appendChild(wrap);
  const iconBox = wrap.querySelector('.k-slot-icon');
  const iconHost = iconBox.querySelector('span');
  const cols = [...wrap.querySelectorAll('.k-slot-strip')];

  let curGi = -2;
  let curKey = '';

  return {
    update(t) {
      const { line, word } = activeAt(ctx.lyrics, t);
      if (line < 0 || !all.length) {
        wrap.classList.add('is-hidden');
        curGi = -2;
        return;
      }
      wrap.classList.remove('is-hidden');
      const gi = (starts[line] ?? 0) + Math.max(0, word);
      if (gi !== curGi) {
        curGi = gi;
        cols.forEach((strip, c) => {
          const k = gi - 1 + c;
          const rowH = strip.querySelector('.k-slot-item')?.offsetHeight || 0;
          strip.style.transform = `translateY(${-k * rowH}px)`;
          strip.parentElement.classList.toggle('is-now', c === 1);
        });
        const w = all[gi];
        const key = (w && iconKeyFor(w.text)) || SLOT_FALLBACK[gi % SLOT_FALLBACK.length];
        if (key !== curKey) {
          curKey = key;
          iconHost.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${iconSvg(key)}</svg>`;
          iconBox.classList.remove('pop');
          void iconBox.offsetWidth;
          iconBox.classList.add('pop');
        }
      }
    },
  };
}

/* ── Silk: words come into focus where they stand ──────────── */

export function mountSilk(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const wrap = document.createElement('div');
  wrap.className = 'k-silk';
  root.appendChild(wrap);

  function buildLine(li) {
    const el = document.createElement('div');
    el.className = 'k-silk-line';
    el.dataset.i = String(li);
    el.innerHTML = (lines[li].words || [])
      .map((w, j) => `<span class="k-silk-word" data-j="${j}">${esc(w.text)}</span>`)
      .join(' ');
    return el;
  }

  let curLine = -2;
  let curWord = -2;
  let curEl = null;
  let prevEl = null;

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      if (line < 0 || !lines[line]) {
        wrap.classList.add('is-hidden');
        curLine = -2;
        return;
      }
      wrap.classList.remove('is-hidden');
      if (line !== curLine) {
        if (prevEl) prevEl.remove();
        if (curEl) {
          curEl.classList.remove('is-current');
          curEl.classList.add('is-prev');
          prevEl = curEl;
        }
        curEl = buildLine(line);
        curEl.classList.add('is-current');
        wrap.appendChild(curEl);
        curLine = line;
        curWord = -2;
      }
      if (word !== curWord && curEl) {
        curWord = word;
        const ws = lines[line].words || [];
        curEl.querySelectorAll('.k-silk-word').forEach((el) => {
          const j = Number(el.dataset.j);
          const st = wordState(ws[j], j, word, t);
          el.classList.remove('past', 'now', 'next');
          el.classList.add(st);
        });
      }
    },
  };
}
