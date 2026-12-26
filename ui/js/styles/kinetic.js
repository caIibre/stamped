import { esc, activeAt, wordState } from '../shared/lyrics.js';
import { wordsHtml, lineWords, createSweep, wordProgress } from './sweep.js';
import { createLineStack } from './stack.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------------------
// Ship: three lines on a receding stage, current line lifted in depth.
// ---------------------------------------------------------------------------
export function mountShip(root, ctx) {
  const stack = createLineStack(root, ctx, {});
  return {
    update(t) {
      stack.update(t);
    },
    remount() {
      stack.remount();
    },
    destroy() {},
  };
}

// ---------------------------------------------------------------------------
// Visual: the same stack with a frosted chip behind every sung word.
// ---------------------------------------------------------------------------
export function mountVisual(root, ctx) {
  const stack = createLineStack(root, ctx, { chips: true });
  let dirty = true;
  let warm = 0;
  let ro = null;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(() => {
      dirty = true;
    });
    ro.observe(root);
  }
  return {
    update(t) {
      warm++;
      if (warm === 24 || warm === 80) dirty = true;
      const changed = stack.update(t);
      if (changed || dirty) {
        dirty = false;
        stack.layoutChips();
        stack.syncChips();
      }
    },
    remount() {
      dirty = true;
      stack.remount();
    },
    destroy() {
      try {
        ro?.disconnect();
      } catch (err) {}
    },
  };
}

// ---------------------------------------------------------------------------
// Fisheye: the current line bends along a barrel lens, word by word.
// ---------------------------------------------------------------------------
function mountFisheyeBase(root, ctx, withChips) {
  const stack = createLineStack(root, ctx, {
    chips: withChips,
    deco: '<div class="fish-lens" aria-hidden="true"></div>',
  });
  let dirty = true;
  let warm = 0;
  let ro = null;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(() => {
      dirty = true;
    });
    ro.observe(root);
  }

  function curve() {
    const lineEl = stack.slots.now.line;
    const words = stack.words;
    for (const w of words) w.style.transform = '';
    if (withChips) stack.layoutChips();
    if (!words.length) return;
    const lr = lineEl.getBoundingClientRect();
    if (lr.width < 4) return;
    const rows = new Map();
    for (const w of words) {
      const r = w.getBoundingClientRect();
      const key = Math.round(r.top / 4);
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push({ w, r });
    }
    for (const row of rows.values()) {
      let left = Infinity;
      let right = -Infinity;
      for (const x of row) {
        left = Math.min(left, x.r.left);
        right = Math.max(right, x.r.right);
      }
      const cx = (left + right) / 2;
      const half = Math.max(1, (right - left) / 2);
      for (const x of row) {
        const u = clamp(((x.r.left + x.r.right) / 2 - cx) / half, -1, 1);
        const deg = u * 32;
        const z = (1 - u * u) * 34 - 16;
        x.w.style.transform = `perspective(760px) rotateY(${deg.toFixed(2)}deg) translateZ(${z.toFixed(1)}px)`;
      }
    }
    stack.syncChips();
  }

  return {
    update(t) {
      warm++;
      if (warm === 24 || warm === 80) dirty = true;
      const changed = stack.update(t);
      if (changed || dirty) {
        dirty = false;
        curve();
      }
    },
    remount() {
      dirty = true;
      stack.remount();
    },
    destroy() {
      try {
        ro?.disconnect();
      } catch (err) {}
    },
  };
}

export function mountFisheye(root, ctx) {
  return mountFisheyeBase(root, ctx, false);
}

// ---------------------------------------------------------------------------
// Wall: the full song on a calm vertical roll, current line in focus.
// ---------------------------------------------------------------------------
export function mountWall(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);
  const view = document.createElement('div');
  view.className = 'wall-view is-hidden';
  const inner = document.createElement('div');
  inner.className = 'wall-inner';
  view.appendChild(inner);
  root.appendChild(view);

  const els = lines.map((line) => {
    const el = document.createElement('div');
    el.className = 'wall-line';
    el.innerHTML = wordsHtml(line);
    inner.appendChild(el);
    return el;
  });
  const wordEls = els.map((el) => [...el.querySelectorAll('.hw')]);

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
    heights = els.map((el) => el.offsetHeight || 48);
    let y = 0;
    tops = heights.map((h) => {
      const top = y;
      y += h;
      return top;
    });
    if (cur >= 0 && els[cur]) {
      targetY = H * 0.5 - (tops[cur] + heights[cur] / 2);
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
        view.classList.add('is-hidden');
        cur = -2;
        return;
      }
      view.classList.remove('is-hidden');
      if (line !== cur) {
        const prev = cur;
        cur = line;
        for (let i = 0; i < els.length; i++) {
          els[i].classList.toggle('is-cur', i === cur);
          els[i].classList.toggle('is-past', i < cur);
          els[i].classList.toggle('is-next', i > cur);
        }
        targetY = H * 0.5 - (tops[cur] + heights[cur] / 2);
        if (prev < 0 || Math.abs(targetY - trackY) > H) trackY = targetY;
        if (prev >= 0) sweep.clearAll(wordEls[prev]);
      }
      trackY += (targetY - trackY) * (1 - Math.exp(-dt * 7));
      if (Math.abs(targetY - trackY) < 0.05) trackY = targetY;
      inner.style.transform = `translate3d(0,${trackY.toFixed(2)}px,0)`;
      sweep.paint(wordEls[cur], lines[cur], t);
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

// ---------------------------------------------------------------------------
// Butter: short phrases (three words) melt in, soft supers.
// ---------------------------------------------------------------------------
const PHRASE = 3;

export function mountButter(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);

  const phrases = [];
  lines.forEach((line, li) => {
    const ws = line.words || [];
    for (let j = 0; j < ws.length; j += PHRASE) {
      const items = [];
      for (let k = j; k < Math.min(ws.length, j + PHRASE); k++) items.push({ w: ws[k], j: k });
      phrases.push({ line: li, firstJ: j, items });
    }
  });

  const stage = document.createElement('div');
  stage.className = 'but-stage is-hidden';
  stage.innerHTML =
    '<div class="but-slot but-prev"></div>' +
    '<div class="but-slot but-now"></div>' +
    '<div class="but-slot but-next"></div>';
  root.appendChild(stage);
  const prevEl = stage.querySelector('.but-prev');
  const nowEl = stage.querySelector('.but-now');
  const nextEl = stage.querySelector('.but-next');

  let curIdx = -2;
  let nowEls = [];

  function phraseLine(ph) {
    return { words: ph.items.map((x) => x.w) };
  }

  function findPhrase(line, word) {
    let idx = -1;
    for (let i = 0; i < phrases.length; i++) {
      const p = phrases[i];
      if (p.line < line) idx = i;
      else if (p.line === line) {
        if (p.firstJ <= Math.max(0, word)) idx = i;
      } else break;
    }
    return idx;
  }

  function show(idx) {
    curIdx = idx;
    prevEl.innerHTML = idx > 0 ? wordsHtml(phraseLine(phrases[idx - 1]), { static: true }) : '';
    nowEl.innerHTML = wordsHtml(phraseLine(phrases[idx]));
    nextEl.innerHTML = idx < phrases.length - 1 ? wordsHtml(phraseLine(phrases[idx + 1]), { static: true }) : '';
    nowEl.classList.remove('is-in');
    void nowEl.offsetWidth;
    nowEl.classList.add('is-in');
    nowEls = [...nowEl.querySelectorAll('.hw')];
    sweep.clearAll(nowEls);
  }

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      const { line, word } = activeAt(lyrics, t);
      if (line < 0 || !lines[line] || !phrases.length) {
        stage.classList.add('is-hidden');
        curIdx = -2;
        return;
      }
      stage.classList.remove('is-hidden');
      const idx = Math.max(0, findPhrase(line, word));
      if (idx !== curIdx) show(idx);
      const ph = phrases[curIdx];
      for (let k = 0; k < nowEls.length; k++) {
        const item = ph.items[k];
        if (!item) continue;
        sweep.set(nowEls[k], wordProgress(item.w, lines[ph.line], item.j, t, sweep.wordSynced));
      }
    },
    remount() {
      curIdx = -2;
      nowEls = [];
    },
    destroy() {},
  };
}

// ---------------------------------------------------------------------------
// Slot Machine: three clean reels, no icons. Middle reel carries the sweep.
// ---------------------------------------------------------------------------
export function mountSlot(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);

  const all = [];
  lines.forEach((line) => {
    for (const w of lineWords(line)) all.push(w);
  });

  const stage = document.createElement('div');
  stage.className = 'slot-stage is-hidden';
  const strip = `<span class="hw slot-item"><span class="hw-t"></span></span>`.repeat(all.length);
  let html = '';
  for (let c = 0; c < 3; c++) {
    html += `<div class="slot-reel ${c === 1 ? 'slot-mid' : 'slot-side'}"><div class="slot-win"><div class="slot-strip">${strip}</div></div></div>`;
  }
  stage.innerHTML = html;
  root.appendChild(stage);
  const strips = [...stage.querySelectorAll('.slot-strip')];
  const items = strips.map((s) => [...s.querySelectorAll('.slot-item')]);
  items.forEach((col, c) => {
    col.forEach((el, i) => {
      el.querySelector('.hw-t').textContent = all[i]?.text || '';
    });
  });

  const rowH = [0, 0, 0];
  let curGi = -2;
  let curLine = -1;
  let painted = null;
  let dirty = true;
  let warm = 0;

  function place(gi) {
    for (let c = 0; c < 3; c++) {
      const k = clamp(gi - 1 + c, 0, Math.max(0, all.length - 1));
      strips[c].style.transform = `translate3d(0,${(-k * rowH[c]).toFixed(1)}px,0)`;
    }
  }

  function measure() {
    if (!dirty && rowH[0]) return;
    dirty = false;
    for (let c = 0; c < 3; c++) rowH[c] = items[c][0]?.offsetHeight || 0;
    if (curGi >= 0) place(curGi);
  }

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      warm++;
      if (warm === 24 || warm === 80) dirty = true;
      measure();
      const { line, word } = activeAt(lyrics, t);
      if (line < 0 || !lines[line]) {
        stage.classList.add('is-hidden');
        curGi = -2;
        if (painted) {
          sweep.clear(painted);
          painted = null;
        }
        return;
      }
      stage.classList.remove('is-hidden');
      let gi = 0;
      for (let i = 0; i < line; i++) gi += lineWords(lines[i]).length;
      gi += Math.max(0, Math.min(lineWords(lines[line]).length - 1, word));
      if (gi !== curGi) {
        if (painted) sweep.clear(painted);
        curGi = gi;
        place(gi);
      }
      const mid = items[1][gi];
      if (mid) {
        painted = mid;
        const w = lineWords(lines[line])[Math.max(0, word)];
        sweep.set(mid, wordProgress(w, lines[line], Math.max(0, word), t, sweep.wordSynced));
      }
      curLine = line;
    },
    remount() {
      curGi = -2;
      curLine = -1;
      dirty = true;
    },
    destroy() {},
  };
}

// ---------------------------------------------------------------------------
// Silk (kept as it was)
// ---------------------------------------------------------------------------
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
