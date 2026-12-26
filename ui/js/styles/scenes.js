import { esc, activeAt } from '../shared/lyrics.js';
import { wordsHtml, createSweep } from './sweep.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------------------
// Codestyle: the line as a quiet code editor row. No typing, no glow.
// ---------------------------------------------------------------------------
export function mountCodestyle(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);
  const box = document.createElement('div');
  box.className = 'cs is-hidden';
  root.appendChild(box);
  const num = (i) => String(i + 1).padStart(2, '0');
  let built = -2;
  let wordEls = [];

  function row(i, kind) {
    const ln = lines[i];
    if (!ln) return '';
    if (kind === 'cur') {
      return (
        `<div class="cs-row cs-cur"><span class="cs-ln">${num(i)}</span>` +
        `<span class="cs-code"><span class="cs-kw">lyric</span><span class="cs-op"> = </span><span class="cs-q">"</span>${wordsHtml(ln)}<span class="cs-caret" aria-hidden="true"></span><span class="cs-q">"</span><span class="cs-op">;</span></span></div>`
      );
    }
    return (
      `<div class="cs-row cs-${kind}"><span class="cs-ln">${num(i)}</span>` +
      `<span class="cs-code"><span class="cs-kw">lyric</span><span class="cs-op"> = </span><span class="cs-q">"</span><span class="cs-old">${esc(ln.text || '')}</span><span class="cs-q">"</span><span class="cs-op">;</span></span></div>`
    );
  }

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      const { line } = activeAt(lyrics, t);
      if (line < 0 || !lines[line]) {
        box.classList.add('is-hidden');
        built = -2;
        wordEls = [];
        return;
      }
      box.classList.remove('is-hidden');
      if (line !== built) {
        built = line;
        box.innerHTML = row(line - 1, 'prev') + row(line, 'cur') + row(line + 1, 'next');
        wordEls = [...box.querySelectorAll('.cs-cur .hw')];
        sweep.clearAll(wordEls);
      }
      sweep.paint(wordEls, lines[line], t);
    },
    remount() {
      built = -2;
      wordEls = [];
    },
    destroy() {},
  };
}

// ---------------------------------------------------------------------------
// Branches: a vertical song rail. One node per line, rail fills as it plays.
// ---------------------------------------------------------------------------
export function mountBranches(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);
  const cfg = ctx.styleCfg || {};
  const total = clamp(Math.round(Number(cfg.lines) || 1), 1, 7);
  const prevN = Math.floor(total / 2);
  const nextN = total - 1 - prevN;
  const ANCHOR = total === 1 ? 0.5 : 0.42;

  const wrap = document.createElement('div');
  wrap.className = 'br-wrap is-hidden';
  const rail = document.createElement('div');
  rail.className = 'br-rail';
  const fill = document.createElement('span');
  fill.className = 'br-fill';
  rail.appendChild(fill);
  const track = document.createElement('div');
  track.className = 'br-track';
  wrap.append(rail, track);
  root.appendChild(wrap);

  const rows = [];
  const rowWords = [];
  lines.forEach((line) => {
    const row = document.createElement('div');
    row.className = 'br-row';
    row.innerHTML = `<span class="br-dot"></span><span class="br-text">${wordsHtml(line)}</span>`;
    track.appendChild(row);
    rows.push(row);
    rowWords.push([...row.querySelectorAll('.hw')]);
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
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(() => {
      dirty = true;
    });
    ro.observe(root);
  }

  function showWindow(curLine) {
    const lo = Math.max(0, curLine - prevN);
    const hi = Math.min(rows.length - 1, curLine + nextN);
    for (let i = 0; i < rows.length; i++) {
      const near = i >= lo && i <= hi;
      rows[i].style.visibility = near ? 'visible' : 'hidden';
    }
  }

  function measure() {
    if (!ro) dirty = true;
    if (!dirty && tops.length) return;
    dirty = false;
    const rect = root.getBoundingClientRect();
    H = Math.max(1, Math.round(rect.height));
    heights = rows.map((r) => r.offsetHeight || 52);
    const gap = Math.max(8, H * 0.035);
    let y = 0;
    tops = heights.map((h) => {
      const top = y;
      y += h + gap;
      return top;
    });
    rows.forEach((r, i) => {
      r.style.top = `${tops[i].toFixed(1)}px`;
    });
    if (cur >= 0 && rows[cur]) {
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
        wrap.classList.add('is-hidden');
        cur = -2;
        return;
      }
      wrap.classList.remove('is-hidden');
      if (line !== cur) {
        const prev = cur;
        cur = line;
        for (let i = 0; i < rows.length; i++) {
          rows[i].classList.toggle('is-cur', i === cur);
          rows[i].classList.toggle('is-past', i < cur);
          rows[i].classList.toggle('is-next', i > cur);
        }
        targetY = H * ANCHOR - (tops[cur] + heights[cur] / 2);
        if (prev < 0 || Math.abs(targetY - trackY) > H) trackY = targetY;
        showWindow(cur);
        if (prev >= 0) sweep.clearAll(rowWords[prev]);
      }
      trackY += (targetY - trackY) * (1 - Math.exp(-dt * 7.5));
      if (Math.abs(targetY - trackY) < 0.05) trackY = targetY;
      track.style.transform = `translate3d(0,${trackY.toFixed(2)}px,0)`;
      const ln = lines[cur];
      const lp = clamp((t - ln.startMs) / Math.max(200, ln.endMs - ln.startMs), 0, 1);
      const hFill = clamp(tops[cur] + trackY + heights[cur] * lp, 0, H);
      fill.style.height = `${hFill.toFixed(1)}px`;
      sweep.paint(rowWords[cur], ln, t);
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
// Constellation: stars sit above the words of the current line and join up.
// ---------------------------------------------------------------------------
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function mountConstellation(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const sweep = createSweep(lyrics);
  const stage = document.createElement('div');
  stage.className = 'co-stage is-hidden';

  const rnd = seeded(20260311);
  let sky = '';
  for (let i = 0; i < 72; i++) {
    const x = (rnd() * 1000).toFixed(1);
    const y = (rnd() * 360).toFixed(1);
    const r = (0.5 + rnd() * 1.3).toFixed(2);
    const o = (0.1 + rnd() * 0.32).toFixed(2);
    sky += `<circle cx="${x}" cy="${y}" r="${r}" opacity="${o}"/>`;
  }
  stage.innerHTML =
    `<svg class="co-sky" viewBox="0 0 1000 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${sky}</svg>` +
    '<svg class="co-lines" aria-hidden="true"></svg>' +
    '<div class="co-copy">' +
    '<div class="co-slot co-prev"><div class="co-line"></div></div>' +
    '<div class="co-slot co-now"><div class="co-line"></div></div>' +
    '<div class="co-slot co-next"><div class="co-line"></div></div>' +
    '</div>';
  root.appendChild(stage);
  const svg = stage.querySelector('.co-lines');
  const slots = {
    prev: stage.querySelector('.co-prev .co-line'),
    now: stage.querySelector('.co-now .co-line'),
    next: stage.querySelector('.co-next .co-line'),
    prevSlot: stage.querySelector('.co-prev'),
    nextSlot: stage.querySelector('.co-next'),
  };

  let cur = -2;
  let wordEls = [];
  let dirty = true;
  let warm = 0;
  let lastSig = '';
  let ro = null;
  if (typeof ResizeObserver === 'function') {
    ro = new ResizeObserver(() => {
      dirty = true;
    });
    ro.observe(root);
  }

  function drawStars() {
    const sr = stage.getBoundingClientRect();
    const W = sr.width;
    const H = sr.height;
    if (W < 4 || H < 4) return;
    svg.setAttribute('viewBox', `0 0 ${W.toFixed(1)} ${H.toFixed(1)}`);
    if (!wordEls.length) {
      svg.innerHTML = '';
      return;
    }
    const unit = parseFloat(getComputedStyle(slots.now).fontSize) || 24;
    const pts = wordEls.map((w) => {
      const r = w.getBoundingClientRect();
      return { x: r.left - sr.left + r.width / 2, y: r.top - sr.top - unit * 0.4 };
    });
    let g = '';
    if (pts.length > 1) {
      g += `<polyline class="co-path" points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="none"/>`;
      let last = -1;
      for (let i = 0; i < wordEls.length; i++) {
        if (wordEls[i].dataset.on || wordEls[i].dataset.done) last = i;
      }
      if (last > 0) {
        g += `<polyline class="co-path-lit" points="${pts
          .slice(0, last + 1)
          .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
          .join(' ')}" fill="none"/>`;
      }
    }
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const w = wordEls[i];
      const st = w.dataset.on ? 'on' : w.dataset.done ? 'done' : 'next';
      if (st === 'on') {
        g += `<circle class="co-halo" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(unit * 0.25).toFixed(1)}"/>`;
      }
      g += `<circle class="co-star is-${st}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(unit * (st === 'on' ? 0.092 : 0.064)).toFixed(2)}"/>`;
    }
    svg.innerHTML = g;
  }

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      warm++;
      if (warm === 24 || warm === 80) dirty = true;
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
          slots[k].innerHTML = ln ? wordsHtml(ln) : '';
        }
        slots.prevSlot.classList.toggle('is-empty', line <= 0);
        slots.nextSlot.classList.toggle('is-empty', line >= lines.length - 1);
        slots.now.classList.remove('is-in');
        void slots.now.offsetWidth;
        slots.now.classList.add('is-in');
        wordEls = [...slots.now.querySelectorAll('.hw')];
        sweep.clearAll(wordEls);
        dirty = true;
      }
      sweep.paint(wordEls, lines[cur], t);
      const sig = wordEls.map((w) => (w.dataset.on ? 'o' : w.dataset.done ? 'd' : '.')).join('');
      if (dirty || sig !== lastSig) {
        dirty = false;
        lastSig = sig;
        drawStars();
      }
    },
    remount() {
      cur = -2;
      wordEls = [];
      lastSig = '';
      dirty = true;
    },
    destroy() {
      try {
        ro?.disconnect();
      } catch (err) {}
    },
  };
}
