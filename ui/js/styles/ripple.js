import { esc, activeAt } from '../shared/lyrics.js';

/// Ripple: a calm pool of dots. Every word drops a stone in the water, sends a
/// ring outward, and the word lands centre stage.
export function mountRipple(root, ctx) {
  const lyrics = ctx.lyrics;
  const palette = ctx.palette || { text: '#f4efe8', highlight: '#9be3e0' };

  const canvas = document.createElement('canvas');
  canvas.className = 'rp-canvas';
  root.appendChild(canvas);
  const g = canvas.getContext('2d');

  const nowEl = document.createElement('div');
  nowEl.className = 'rp-now';
  const lineEl = document.createElement('div');
  lineEl.className = 'rp-line';
  root.append(nowEl, lineEl);

  let W = 0;
  let H = 0;
  let dpr = 1;
  let cx = 0;
  let cy = 0;
  let dots = [];
  let rings = [];
  let key = '';
  let lineKey = '';
  let lastWord = '';
  let lastLine = -2;

  function buildDots() {
    const R = Math.min(W * 0.46, H * 0.92);
    cx = W / 2;
    cy = H / 2;
    dots = [];
    const ringCount = 5;
    for (let r = 0; r < ringCount; r++) {
      const rr = R * (0.26 + r * 0.185);
      const n = Math.round((2 * Math.PI * rr) / (R * 0.058));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        dots.push({ r0: rr, a, x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr, ring: r });
      }
    }
  }

  function layout() {
    const rect = root.getBoundingClientRect();
    const nw = Math.max(1, Math.round(rect.width));
    const nh = Math.max(1, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (nw === W && nh === H && dots.length) return;
    W = nw;
    H = nh;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildDots();
  }

  function drop(strength) {
    rings.push({ t0: performance.now(), strength });
    if (rings.length > 5) rings.shift();
  }

  function draw(now, t) {
    g.clearRect(0, 0, W, H);
    const R = Math.min(W * 0.46, H * 0.92);
    const speed = R * 1.15;
    const live = [];
    for (const ring of rings) {
      const age = Math.max(0, (now - ring.t0) / 1000);
      if (age > 1.25) continue;
      const rr = Math.max(0.01, age * speed * (0.8 + 0.3 * ring.strength));
      const fade = Math.max(0, 1 - age / 1.25);
      live.push({ rr, fade, strength: ring.strength });
      g.beginPath();
      g.arc(cx, cy, rr, 0, Math.PI * 2);
      g.strokeStyle = palette.highlight;
      g.globalAlpha = 0.24 * fade * ring.strength;
      g.lineWidth = 1.6 + 1.4 * fade;
      g.stroke();
    }
    for (let pass = 0; pass < 2; pass++) {
      g.fillStyle = pass === 0 ? palette.text : palette.highlight;
      for (const d of dots) {
        if ((d.ring % 2 === 0) !== (pass === 0)) continue;
        let push = 0;
        let bright = 0;
        for (const l of live) {
          const diff = d.r0 - l.rr;
          const w = Math.exp(-(diff * diff) / (2 * Math.pow(R * 0.045, 2)));
          push += w * l.fade * l.strength;
          bright += w * l.fade * l.strength;
        }
        const wob = Math.sin(t * 0.0011 + d.a * 5 + d.ring) * R * 0.006;
        const rr = d.r0 + wob + push * R * 0.035;
        const x = cx + Math.cos(d.a) * rr;
        const y = cy + Math.sin(d.a) * rr;
        g.globalAlpha = 0.22 + 0.5 * bright + (pass === 1 ? 0.08 : 0);
        g.beginPath();
        g.arc(x, y, Math.max(0.1, 1.3 + bright * 1.8), 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  }

  return {
    update(tMs) {
      const t = Number.isFinite(tMs) ? tMs : 0;
      layout();
      const now = performance.now();
      const { line, word } = activeAt(lyrics, t);
      if (line < 0 || !lyrics.lines[line]) {
        root.classList.add('is-hidden');
        key = '';
        return;
      }
      root.classList.remove('is-hidden');
      const ln = lyrics.lines[line];
      const ws = ln.words || [];
      const wi = Math.max(0, word);
      const w = ws[wi] || { text: ln.text };
      const k = `${line}:${wi}`;
      if (k !== key) {
        key = k;
        nowEl.textContent = w.text;
        nowEl.classList.remove('drop');
        void nowEl.offsetWidth;
        nowEl.classList.add('drop');
        if (line !== lastLine) {
          lastLine = line;
          lineKey = '';
        }
        drop(1);
      }
      if (lineKey !== `${line}:${word}`) {
        lineKey = `${line}:${word}`;
        lineEl.innerHTML = ws
          .map((x, j) => `<span class="rp-w ${j < wi ? 'past' : j === wi ? 'now' : 'next'}">${esc(x.text)}</span>`)
          .join(' ');
      }
      void lastWord;
      draw(now, t);
    },
    remount() {
      W = 0;
      dots = [];
      rings = [];
      key = '';
      lastLine = -2;
    },
  };
}
