import { esc, activeAt, wordState } from '../shared/lyrics.js';
import { iconFor } from '../shared/icons.js';

const NS = 'http://www.w3.org/2000/svg';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── Codestyle ─────────────────────────────────────────────── */

function mountCode(root, ctx, withIcons) {
  const lyrics = ctx.lyrics;
  const box = document.createElement('div');
  box.className = 'cs';
  root.appendChild(box);
  let key = '';

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      if (line < 0) {
        if (key) {
          key = '';
          box.innerHTML = '';
        }
        return;
      }
      const ln = lyrics.lines[line];
      const ws = ln.words || [];
      const idx = Math.max(0, word);
      const w = ws[idx];
      let pct = 1;
      if (w && word >= 0 && t < w.endMs) {
        pct = Math.max(0, Math.min(1, (t - w.startMs) / Math.max(80, w.endMs - w.startMs)));
      }
      const step = Math.round(pct * 10);
      const k = `${line}:${idx}:${step}`;
      if (k === key) return;
      key = k;

      const prev = line > 0 ? lyrics.lines[line - 1] : null;
      const shown = w ? w.text.slice(0, Math.max(1, Math.ceil(w.text.length * pct))) : '';
      const past = ws
        .slice(0, idx)
        .map((x) => `<span class="cs-w past">${esc(x.text)}</span>${withIcons ? iconFor(x.text) : ''}`)
        .join(' ');
      const now = w ? `<span class="cs-w now">${esc(shown)}</span>${withIcons ? iconFor(w.text) : ''}` : '';
      const rest = ws
        .slice(idx + 1)
        .map((x) => `<span class="cs-ghost">${esc(x.text)}</span>${withIcons ? iconFor(x.text) : ''}`)
        .join(' ');
      const prevRow = prev
        ? `<div class="cs-row cs-prev"><span class="cs-ln">${String(line).padStart(2, '0')}</span><span class="cs-code"><span class="cs-kw">lyric</span><span class="cs-op"> = </span><span class="cs-q">"</span><span class="cs-old">${esc(prev.text)}</span><span class="cs-q">"</span></span></div>`
        : '';
      box.innerHTML = `${prevRow}
        <div class="cs-row cs-cur">
          <span class="cs-ln">${String(line + 1).padStart(2, '0')}</span>
          <span class="cs-code"><span class="cs-kw">lyric</span><span class="cs-op"> = </span><span class="cs-q">"</span>${past ? `${past} ` : ''}${now}${rest ? ` ${rest}` : ''}<span class="cs-cursor"></span><span class="cs-q">"</span><span class="cs-punc">;</span></span>
        </div>`;
    },
  };
}

export function mountCodestyle(root, ctx) {
  return mountCode(root, ctx, false);
}

export function mountCodestyleVisual(root, ctx) {
  return mountCode(root, ctx, true);
}

/* ── Branches ──────────────────────────────────────────────── */

export function mountBranches(root, ctx) {
  root.classList.add('is-svg');
  const lyrics = ctx.lyrics;
  let built = -2;
  let cur = null;

  function build(i) {
    const ws = lyrics.lines[i].words || [];
    const n = ws.length || 1;
    const sd = i * 53;
    const cy = 236 + Math.sin(sd) * 16;
    const d = `M 46 ${(cy + 74).toFixed(1)} C 250 ${(cy - 96 + Math.sin(sd + 1) * 28).toFixed(1)}, 430 ${(cy + 120).toFixed(1)}, 622 ${(cy + 14).toFixed(1)} S 870 ${(cy - 82 + Math.cos(sd) * 22).toFixed(1)}, 954 ${(cy + 46).toFixed(1)}`;

    const probe = document.createElementNS(NS, 'svg');
    probe.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden';
    const tmp = document.createElementNS(NS, 'path');
    tmp.setAttribute('d', d);
    probe.appendChild(tmp);
    root.appendChild(probe);
    const len = tmp.getTotalLength() || 900;
    const pts = [];
    for (let j = 0; j < n; j++) pts.push(tmp.getPointAtLength(len * ((j + 0.5) / n)));
    root.removeChild(probe);

    const p0 = pts[0];
    const fork = `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} C ${(p0.x + 60).toFixed(1)} ${(p0.y - 76).toFixed(1)}, ${(p0.x + 140).toFixed(1)} ${(p0.y - 22).toFixed(1)}, ${(p0.x + 178).toFixed(1)} ${(p0.y - 102).toFixed(1)}`;
    const nodes = ws
      .map((w, j) => {
        const p = pts[j];
        const ty = p.y + (j % 2 === 1 ? 56 : -38);
        return `<circle class="br-dot" data-j="${j}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="5.5"/>
                <text class="br-txt" data-j="${j}" x="${p.x.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle">${esc(w.text)}</text>`;
      })
      .join('');

    root.innerHTML = `<svg viewBox="0 0 1000 460" preserveAspectRatio="xMidYMid meet">
      <path class="br-fork" d="${fork}"/>
      <circle class="br-fork-dot" cx="${(p0.x + 178).toFixed(1)}" cy="${(p0.y - 102).toFixed(1)}" r="5"/>
      <path class="br-path" d="${d}"/>
      <path class="br-progress" d="${d}" style="stroke-dasharray:${len.toFixed(1)};stroke-dashoffset:${len.toFixed(1)}"/>
      ${nodes}
    </svg>`;
    cur = {
      ws,
      len,
      dash: -1,
      progress: root.querySelector('.br-progress'),
      dots: [...root.querySelectorAll('.br-dot')],
      txts: [...root.querySelectorAll('.br-txt')],
    };
  }

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      if (line < 0) {
        if (built !== -1) {
          built = -1;
          cur = null;
          root.innerHTML = '';
        }
        return;
      }
      if (line !== built) {
        built = line;
        build(line);
      }
      if (!cur) return;
      const idx = Math.max(0, word);
      const w = cur.ws[idx];
      let p = 0;
      if (w && word >= 0) p = Math.max(0, Math.min(1, (t - w.startMs) / Math.max(80, w.endMs - w.startMs)));
      const frac = (idx + p) / cur.ws.length;
      const off = Math.round(cur.len * (1 - frac));
      if (Math.abs(off - cur.dash) > 1) {
        cur.dash = off;
        cur.progress.style.strokeDashoffset = String(off);
      }
      for (let j = 0; j < cur.ws.length; j++) {
        const st = wordState(cur.ws[j], j, word, t);
        const dot = cur.dots[j];
        if (dot.dataset.st === st) continue;
        dot.dataset.st = st;
        cur.txts[j].dataset.st = st;
        dot.setAttribute('class', `br-dot ${st}`);
        dot.setAttribute('r', st === 'now' ? '11' : st === 'past' ? '7.5' : '5.5');
        cur.txts[j].setAttribute('class', `br-txt ${st}`);
      }
    },
  };
}

/* ── Web ───────────────────────────────────────────────────── */

export function mountWeb(root, ctx) {
  root.classList.add('is-svg');
  const lyrics = ctx.lyrics;
  let built = -2;
  let cur = null;
  const CX = 500;
  const CY = 232;
  const RX = 305;
  const RY = 144;

  function build(i) {
    const ws = lyrics.lines[i].words || [];
    const n = ws.length || 1;
    const rot = (((i * 47) % 360) * Math.PI) / 180;
    const spokes = 12;
    let lines = '';
    for (const lv of [0.2, 0.36, 0.54, 0.72, 0.9]) {
      const pts = [];
      for (let k = 0; k < spokes; k++) {
        const a = rot + (k / spokes) * Math.PI * 2;
        pts.push([CX + Math.cos(a) * RX * lv, CY + Math.sin(a) * RY * lv]);
      }
      let dd = '';
      for (let k = 0; k < spokes; k++) {
        const a = pts[k];
        const b = pts[(k + 1) % spokes];
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const sx = CX + (mx - CX) * 0.9;
        const sy = CY + (my - CY) * 0.9;
        if (k === 0) dd += `M ${a[0].toFixed(1)} ${a[1].toFixed(1)} `;
        dd += `Q ${sx.toFixed(1)} ${sy.toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)} `;
      }
      lines += `<path class="web-ring" d="${dd}Z"/>`;
    }
    for (let k = 0; k < spokes; k++) {
      const a = rot + (k / spokes) * Math.PI * 2;
      lines += `<line class="web-spoke" x1="${CX}" y1="${CY}" x2="${(CX + Math.cos(a) * RX).toFixed(1)}" y2="${(CY + Math.sin(a) * RY).toFixed(1)}"/>`;
    }

    const start = -Math.PI / 2 + rot * 0.35;
    const items = ws.map((w, j) => {
      const a = start + (j / n) * Math.PI * 2;
      const ex = CX + Math.cos(a) * RX;
      const ey = CY + Math.sin(a) * RY;
      const tx = CX + Math.cos(a) * (RX + 24);
      const ty = CY + Math.sin(a) * (RY + 28) + 10;
      const anchor = Math.cos(a) > 0.3 ? 'start' : Math.cos(a) < -0.3 ? 'end' : 'middle';
      return { w, ex, ey, tx, ty, anchor };
    });

    const strands = items
      .map(
        (it, j) =>
          `<line class="web-strand" data-j="${j}" x1="${CX}" y1="${CY}" x2="${it.ex.toFixed(1)}" y2="${it.ey.toFixed(1)}"/>`,
      )
      .join('');
    const knots = items
      .map((it, j) => `<circle class="web-knot" data-j="${j}" cx="${it.ex.toFixed(1)}" cy="${it.ey.toFixed(1)}" r="4.5"/>`)
      .join('');
    const texts = items
      .map(
        (it, j) =>
          `<text class="web-txt" data-j="${j}" x="${it.tx.toFixed(1)}" y="${it.ty.toFixed(1)}" text-anchor="${it.anchor}">${esc(it.w.text)}</text>`,
      )
      .join('');

    root.innerHTML = `<svg viewBox="0 0 1000 460" preserveAspectRatio="xMidYMid meet">
      <g class="web-lines">${lines}</g>
      <g class="web-silk">${strands}</g>
      <g class="web-knots">${knots}</g>
      <g class="web-words">${texts}</g>
    </svg>`;
    cur = {
      ws,
      strands: [...root.querySelectorAll('.web-strand')],
      knots: [...root.querySelectorAll('.web-knot')],
      txts: [...root.querySelectorAll('.web-txt')],
    };
  }

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      if (line < 0) {
        if (built !== -1) {
          built = -1;
          cur = null;
          root.innerHTML = '';
        }
        return;
      }
      if (line !== built) {
        built = line;
        build(line);
      }
      if (!cur) return;
      for (let j = 0; j < cur.ws.length; j++) {
        const st = wordState(cur.ws[j], j, word, t);
        const strand = cur.strands[j];
        if (strand.dataset.st === st) continue;
        strand.dataset.st = st;
        cur.knots[j].dataset.st = st;
        cur.txts[j].dataset.st = st;
        strand.setAttribute('class', `web-strand ${st}`);
        cur.knots[j].setAttribute('class', `web-knot ${st}`);
        cur.knots[j].setAttribute('r', st === 'now' ? '9' : '4.5');
        cur.txts[j].setAttribute('class', `web-txt ${st}`);
      }
    },
  };
}

/* ── Constellation ─────────────────────────────────────────── */

export function mountConstellation(root, ctx) {
  root.classList.add('is-svg');
  const lyrics = ctx.lyrics;
  let built = -2;
  let cur = null;

  function build(i) {
    const ws = lyrics.lines[i].words || [];
    const n = ws.length || 1;
    const rand = rng(i * 977 + 13);
    let stars = '';
    for (let k = 0; k < 74; k++) {
      const x = 24 + rand() * 952;
      const y = 16 + rand() * 428;
      const r = 0.7 + rand() * 1.7;
      stars += `<circle class="co-star" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" opacity="${(0.12 + rand() * 0.5).toFixed(2)}"/>`;
    }
    const pts = ws.map((_, j) => ({
      x: n === 1 ? 500 : 108 + (j * 784) / (n - 1),
      y: 230 + Math.sin(j * 1.7 + i * 1.3) * 60 + Math.cos(j * 2.9 + i * 0.7) * 24,
    }));
    let links = '';
    for (let j = 0; j < n - 1; j++) {
      links += `<line class="co-link" data-j="${j}" x1="${pts[j].x.toFixed(1)}" y1="${pts[j].y.toFixed(1)}" x2="${pts[j + 1].x.toFixed(1)}" y2="${pts[j + 1].y.toFixed(1)}"/>`;
    }
    const nodes = pts
      .map(
        (p, j) => `<g class="co-node" data-j="${j}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">
          <circle class="co-halo" r="19"/><circle class="co-core" r="5.5"/>
          <path class="co-flare" d="M -23 0 H 23 M 0 -23 V 23"/>
        </g>`,
      )
      .join('');
    const labels = pts
      .map(
        (p, j) =>
          `<text class="co-txt" data-j="${j}" x="${p.x.toFixed(1)}" y="${(p.y + 54).toFixed(1)}" text-anchor="middle">${esc(ws[j].text)}</text>`,
      )
      .join('');
    root.innerHTML = `<svg viewBox="0 0 1000 460" preserveAspectRatio="xMidYMid meet">
      <ellipse cx="500" cy="230" rx="470" ry="200" fill="var(--hl)" opacity=".035"/>
      <ellipse cx="500" cy="230" rx="300" ry="130" fill="var(--hl)" opacity=".045"/>
      <g class="co-stars">${stars}</g>
      <g class="co-links">${links}</g>
      <g class="co-nodes">${nodes}</g>
      <g class="co-labels">${labels}</g>
    </svg>`;
    cur = {
      ws,
      links: [...root.querySelectorAll('.co-link')],
      nodes: [...root.querySelectorAll('.co-node')],
      txts: [...root.querySelectorAll('.co-txt')],
    };
  }

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      if (line < 0) {
        if (built !== -1) {
          built = -1;
          cur = null;
          root.innerHTML = '';
        }
        return;
      }
      if (line !== built) {
        built = line;
        build(line);
      }
      if (!cur) return;
      for (let j = 0; j < cur.ws.length; j++) {
        const st = wordState(cur.ws[j], j, word, t);
        const node = cur.nodes[j];
        if (node.dataset.st === st) continue;
        node.dataset.st = st;
        cur.txts[j].dataset.st = st;
        node.setAttribute('class', `co-node ${st}`);
        cur.nodes[j].querySelector('.co-core').setAttribute('r', st === 'now' ? '8.5' : st === 'past' ? '6.5' : '4.5');
        cur.txts[j].setAttribute('class', `co-txt ${st}`);
      }
      for (let j = 0; j < cur.links.length; j++) {
        const lit = wordState(cur.ws[j + 1], j + 1, word, t) !== 'next';
        const cls = `co-link ${lit ? 'lit' : 'dim'}`;
        if (cur.links[j].dataset.cls !== cls) {
          cur.links[j].dataset.cls = cls;
          cur.links[j].setAttribute('class', cls);
        }
      }
    },
  };
}
