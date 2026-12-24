import { esc, activeAt } from '../shared/lyrics.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/// Ticker: the line rolls across a broadcast strip at the foot of the stage,
/// read aloud word by word, with a live badge and a running progress rule.
export function mountTicker(root, ctx) {
  const lyrics = ctx.lyrics;
  const lines = lyrics?.lines || [];
  const wordSynced = !!lyrics?.wordSynced;

  const stage = document.createElement('div');
  stage.className = 'tk-stage';
  stage.innerHTML = `
    <div class="tk-top">
      <span class="tk-badge"><span class="tk-rec"></span>STAMPED</span>
      <span class="tk-count"></span>
    </div>
    <div class="tk-strip">
      <div class="tk-row"></div>
    </div>
    <div class="tk-rule"><span class="tk-fill"></span></div>`;
  root.appendChild(stage);
  const row = stage.querySelector('.tk-row');
  const count = stage.querySelector('.tk-count');
  const fill = stage.querySelector('.tk-fill');

  let key = '';
  let words = [];
  let centers = [];
  let half = 0;
  let scrollX = 0;
  let targetX = 0;
  let snapped = false;
  let W = 0;
  let lastT = -1;
  let fillKey = '';

  function build(lineIdx) {
    const ws = lines[lineIdx]?.words || [];
    row.innerHTML = ws
      .map((w, j) => `<span class="tk-w" data-j="${j}">${esc(w.text)}<i class="tk-p"></i></span>`)
      .join('<span class="tk-sep">/</span>');
    stage.classList.remove('tk-in');
    void stage.offsetWidth;
    stage.classList.add('tk-in');
    words = [...row.querySelectorAll('.tk-w')];
    const rowRect = row.getBoundingClientRect();
    centers = words.map((el) => {
      const r = el.getBoundingClientRect();
      return r.left - rowRect.left + r.width / 2;
    });
    half = rowRect.width / 2;
    snapped = false;
  }

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      const dt = lastT < 0 ? 0.016 : clamp((t - lastT) / 1000, 0, 0.1);
      lastT = t;
      const { line, word } = activeAt(lyrics, t);
      if (line < 0 || !lines[line]) {
        stage.classList.add('is-hidden');
        key = '';
        return;
      }
      stage.classList.remove('is-hidden');
      const k = `${line}`;
      if (k !== key) {
        key = k;
        build(line);
        count.textContent = `${String(line + 1).padStart(2, '0')} / ${String(lines.length).padStart(2, '0')}`;
      }
      if (!words.length) return;
      const ln = lines[line];
      const ws = ln.words || [];
      const wi = clamp(Math.max(0, word), 0, words.length - 1);
      const w = ws[wi];

      // Where the active word should sit, and how far the strip has played.
      let p = 0;
      if (w) {
        if (!wordSynced) {
          const lp = clamp((t - ln.startMs) / Math.max(200, ln.endMs - ln.startMs), 0, 1);
          const lo = wi / ws.length;
          const hi = (wi + 1) / ws.length;
          p = clamp((lp - lo) / (hi - lo || 1), 0, 1);
        } else {
          p = clamp((t - w.startMs) / Math.max(60, w.endMs - w.startMs), 0, 1);
        }
      }
      const strip = row.parentElement.getBoundingClientRect();
      const sw = strip.width || root.clientWidth || 640;
      const anchor = sw * 0.34;
      targetX = anchor - centers[wi] + half;
      if (!snapped) {
        snapped = true;
        scrollX = targetX;
      }

      for (let j = 0; j < words.length; j++) {
        const el = words[j];
        const st = j < wi ? 'past' : j === wi ? 'now' : 'next';
        if (el.dataset.st !== st) el.dataset.st = st;
        if (j === wi) {
          const q = Math.round(p * 20) / 20;
          const fk = `${line}:${wi}:${q}`;
          if (fk !== fillKey) {
            fillKey = fk;
            el.style.setProperty('--p', String(q));
          }
        } else if (el.style.getPropertyValue('--p')) {
          el.style.removeProperty('--p');
        }
      }
      scrollX += (targetX - scrollX) * (1 - Math.exp(-dt * 11));
      row.style.transform = `translate3d(${scrollX.toFixed(2)}px,0,0)`;

      const lineP = clamp((t - ln.startMs) / Math.max(200, ln.endMs - ln.startMs), 0, 1);
      fill.style.transform = `scaleX(${lineP.toFixed(3)})`;
      void W;
    },
    remount() {
      key = '';
      snapped = false;
      lastT = -1;
    },
  };
}
