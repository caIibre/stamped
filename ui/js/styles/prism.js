import { esc, activeAt } from '../shared/lyrics.js';

/// Prism: one word at a time, split through glass into drifting colour ghosts.
export function mountPrism(root, ctx) {
  const lyrics = ctx.lyrics;
  const stage = document.createElement('div');
  stage.className = 'pr-stage';
  stage.innerHTML = `
    <div class="pr-side pr-prev"></div>
    <div class="pr-now">
      <div class="pr-glow"></div>
      <div class="pr-layer pr-y"></div>
      <div class="pr-layer pr-c"></div>
      <div class="pr-layer pr-m"></div>
      <div class="pr-layer pr-base"></div>
      <div class="pr-beam"></div>
    </div>
    <div class="pr-side pr-next"></div>`;
  root.appendChild(stage);
  const prevEl = stage.querySelector('.pr-prev');
  const nextEl = stage.querySelector('.pr-next');
  const yEl = stage.querySelector('.pr-y');
  const cEl = stage.querySelector('.pr-c');
  const mEl = stage.querySelector('.pr-m');
  const baseEl = stage.querySelector('.pr-base');
  const beamEl = stage.querySelector('.pr-beam');

  let key = '';
  let burst = 0;
  let lastT = -1;

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      const dt = lastT < 0 ? 0.016 : Math.min(0.1, (t - lastT) / 1000);
      lastT = t;
      const { line, word } = activeAt(lyrics, t);
      const hl = els => els;
      if (line < 0 || !lyrics.lines[line]) {
        stage.classList.add('is-hidden');
        return;
      }
      stage.classList.remove('is-hidden');
      const ln = lyrics.lines[line];
      const ws = ln.words || [];
      const wi = Math.max(0, word);
      const w = ws[wi] || { text: ln.text || '', startMs: ln.startMs, endMs: ln.endMs };
      const k = `${line}:${wi}`;
      if (k !== key) {
        key = k;
        burst = 1;
        prevEl.textContent = ws[wi - 1]?.text || (line > 0 ? lyrics.lines[line - 1].text : '');
        nextEl.textContent = ws[wi + 1]?.text || lyrics.lines[line + 1]?.text || '';
        const txt = w.text;
        baseEl.textContent = txt;
        yEl.textContent = txt;
        cEl.textContent = txt;
        mEl.textContent = txt;
        baseEl.classList.remove('land');
        void baseEl.offsetWidth;
        baseEl.classList.add('land');
      }
      burst *= Math.exp(-dt * 6.5);
      const drift = Math.sin(t * 0.0011) * 7;
      const drift2 = Math.cos(t * 0.0017) * 5;
      const b = burst;
      yEl.style.transform = `translate3d(${(-14 - 46 * b + drift * 0.6).toFixed(2)}px, ${(-10 - 34 * b + drift2).toFixed(2)}px, 0) skewX(${(-2 + 5 * b).toFixed(2)}deg)`;
      cEl.style.transform = `translate3d(${(14 + 46 * b - drift * 0.6).toFixed(2)}px, ${(10 + 34 * b - drift2).toFixed(2)}px, 0) skewX(${(2 - 5 * b).toFixed(2)}deg)`;
      mEl.style.transform = `translate3d(${(drift * 0.35).toFixed(2)}px, ${(-drift2 * 0.35).toFixed(2)}px, 0) scale(${(1 + 0.05 * b).toFixed(3)})`;
      baseEl.style.transform = `scale(${(1 - 0.045 * b).toFixed(3)})`;
      beamEl.style.transform = `rotate(${(t * 0.02) % 360}deg)`;
      void hl;
    },
  };
}
