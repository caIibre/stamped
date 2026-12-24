import { esc, activeAt, applyWordStates } from '../shared/lyrics.js';
import { iconFor, iconSvg, iconKeyFor } from '../shared/icons.js';

function wordsHtml(line) {
  const ws = line.words?.length ? line.words : [{ text: line.text, startMs: line.startMs, endMs: line.endMs }];
  return ws.map((w, j) => `<span class="w bw" data-j="${j}">${esc(w.text)}</span>`).join(' ');
}

/* ── Native Design: Messages thread ────────────────────────── */

export function mountNativeDesign(root, ctx) {
  const lyrics = ctx.lyrics;
  const thread = document.createElement('div');
  thread.className = 'nd-thread';
  root.appendChild(thread);
  let built = -2;

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      if (line < 0) {
        if (built !== -1) {
          built = -1;
          thread.innerHTML = '';
        }
        return;
      }
      if (line !== built) {
        built = line;
        const first = Math.max(0, line - 4);
        const parts = [];
        for (let i = first; i <= line; i++) {
          const row = Math.floor(i / 3);
          const side = row % 2 === 0 ? 'right' : 'left';
          const endsGroup = i === line || i + 1 >= lyrics.lines.length || Math.floor((i + 1) / 3) !== row;
          parts.push(
            `<div class="nd-row ${side} ${i === line ? 'is-new' : ''}"><div class="nd-bubble ${side} ${endsGroup ? 'tail' : ''}" data-i="${i}">${wordsHtml(lyrics.lines[i])}</div></div>`,
          );
        }
        thread.innerHTML = parts.join('');
      }
      const cur = thread.querySelector(`.nd-bubble[data-i="${line}"]`);
      if (cur) applyWordStates(cur, lyrics.lines[line], word, t);
    },
  };
}

/* ── Native Design Money: payments for every line ──────────── */

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function mountNativeMoney(root, ctx) {
  const lyrics = ctx.lyrics;
  const stack = document.createElement('div');
  stack.className = 'ndm-stack';
  root.appendChild(stack);
  let built = -2;

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      if (line < 0) {
        if (built !== -1) {
          built = -1;
          stack.innerHTML = '';
        }
        return;
      }
      if (line !== built) {
        built = line;
        const ln = lyrics.lines[line];
        const h = hash(ln.text);
        const cents = ((h % 90) + 10).toString().padStart(2, '0');
        const dollars = 4 + (h % 46);
        const minute = 10 + (h % 48);
        const behind = [];
        for (let k = 2; k >= 1; k--) {
          if (line - k >= 0) {
            behind.push(
              `<div class="ndm-card behind b${k}"><div class="ndm-behind-line">${esc(lyrics.lines[line - k].text)}</div></div>`,
            );
          }
        }
        stack.innerHTML = `${behind.join('')}
          <div class="ndm-card front">
            <div class="ndm-top">
              <span class="ndm-app">${iconSvg('arrowUp')}</span>
              <div class="ndm-meta"><div class="ndm-label">Apple Cash</div><div class="ndm-sub">Sent to The Lantern Club</div></div>
              <div class="ndm-amount">$${dollars}.${cents}</div>
            </div>
            <div class="ndm-line" data-i="${line}">${wordsHtml(ln)}</div>
            <div class="ndm-foot"><span>Completed</span><span>Today 9:${String(minute).padStart(2, '0')} PM</span></div>
          </div>`;
      }
      const cur = stack.querySelector('.ndm-line');
      if (cur) applyWordStates(cur, lyrics.lines[line], word, t);
    },
  };
}

/* ── Native Design Map ─────────────────────────────────────── */

/// Real Apple Maps landmark list from Verci 2.1, arranged so line two of the
/// demo song lands on Marina Bay, Singapore as on the site.
const PLACES = [
  'Shibuya Crossing, Tokyo',
  'Marina Bay, Singapore',
  'Golden Gate Bridge, San Francisco',
  'Times Square, New York',
  'Pacific Coast Highway, Big Sur',
  'Santa Monica Pier, California',
  'Hollywood Sign, Los Angeles',
  'Piccadilly Circus, London',
  'Apple Park, Cupertino',
  'Brooklyn Bridge, New York',
  'Bondi Beach, Sydney',
  'The Strip, Las Vegas',
  'Sydney Opera House, Sydney',
  'Tower Bridge, London',
  'Central Park, New York',
  'Sagrada Família, Barcelona',
  'Victoria Harbour, Hong Kong',
  'Statue of Liberty, New York',
  'Venice Beach, Los Angeles',
  'Space Needle, Seattle',
  'Eiffel Tower, Paris',
  'Arc de Triomphe, Paris',
  'Christ the Redeemer, Rio de Janeiro',
  'Burj Khalifa, Dubai',
  'Lombard Street, San Francisco',
  'Brandenburg Gate, Berlin',
  'Griffith Observatory, Los Angeles',
  'Copacabana, Rio de Janeiro',
  'Millennium Park, Chicago',
  'Mulholland Drive, Los Angeles',
  'Ocean Drive, Miami Beach',
  'Malibu Pier, California',
  'Waikīkī Beach, Honolulu',
  'Yosemite Valley, California',
  'Grand Canyon, Arizona',
  'Ibiza Town, Spain',
  'Bourbon Street, New Orleans',
  'Madison Square Garden, New York',
  'Wembley Stadium, London',
  'Red Rocks Amphitheatre, Colorado',
  'Hollywood Bowl, Los Angeles',
  'Alamo Square, San Francisco',
  'Notting Hill, London',
  'Abbey Road, London',
];

function pinIconFor(line) {
  let key = 'pin';
  for (const w of line.words || []) {
    const k = iconKeyFor(w.text);
    if (k) key = k;
  }
  return key;
}

function mapSvg(i) {
  const ox = (i * 37) % 60 - 30;
  const oy = (i * 23) % 30 - 15;
  return `<svg viewBox="0 0 400 190" preserveAspectRatio="xMidYMid slice">
    <rect width="400" height="190" fill="#3e5b4b"/>
    <g transform="translate(${ox} ${oy})">
      <rect x="-60" y="-40" width="520" height="270" fill="#40604e"/>
      <path d="M-40 30 C 70 10, 130 60, 210 46 S 350 10, 460 34 L 460 -40 L -40 -40 Z" fill="#4b6d55"/>
      <path d="M-40 120 C 60 96, 150 140, 250 120 S 390 84, 460 110 L 460 250 L -40 250 Z" fill="#365648"/>
      <path d="M250 -20 C 290 40, 230 80, 280 130 S 350 180, 330 230" stroke="#2b4d80" stroke-width="30" fill="none" stroke-linecap="round"/>
      <path d="M250 -20 C 290 40, 230 80, 280 130 S 350 180, 330 230" stroke="#3a63a0" stroke-width="18" fill="none" stroke-linecap="round" opacity=".55"/>
      <g stroke="#93a09b" stroke-width="3.4" fill="none" opacity=".85" stroke-linecap="round">
        <path d="M-40 84 L 460 62"/><path d="M-20 158 C 120 140, 260 168, 430 146"/>
        <path d="M58 -30 C 80 40, 50 110, 88 220"/><path d="M168 -30 C 150 50, 190 90, 172 220"/>
        <path d="M362 -30 C 372 50, 350 120, 384 220"/>
      </g>
      <g stroke="#c9b170" stroke-width="5" fill="none" opacity=".9" stroke-linecap="round">
        <path d="M-30 112 C 100 92, 220 122, 440 88"/>
        <path d="M112 -30 C 100 40, 140 120, 118 220"/>
      </g>
      <g fill="#2c463a" opacity=".85">
        <rect x="14" y="26" width="34" height="22" rx="3"/><rect x="200" y="80" width="26" height="18" rx="3"/>
        <rect x="296" y="150" width="38" height="22" rx="3"/><rect x="110" y="130" width="30" height="18" rx="3"/>
        <rect x="300" y="8" width="30" height="18" rx="3"/><rect x="30" y="150" width="24" height="18" rx="3"/>
      </g>
      <g fill="#587a62" opacity=".9">
        <circle cx="198" cy="34" r="18"/><circle cx="222" cy="48" r="12"/>
        <circle cx="74" cy="190" r="22"/><circle cx="352" cy="172" r="16"/>
      </g>
      <g fill="rgba(255,255,255,.5)" font-family="Figtree, sans-serif" font-size="6.4" font-weight="600">
        <text x="176" y="88">Market St</text><text x="292" y="138">Embarcadero</text><text x="36" y="62">Presidio</text>
      </g>
    </g>
    <rect width="400" height="190" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="2"/>
  </svg>`;
}

export function mountNativeMap(root, ctx) {
  const lyrics = ctx.lyrics;
  const wrap = document.createElement('div');
  wrap.className = 'ndmap';
  root.appendChild(wrap);
  let built = -2;
  let pinKey = '';
  let pinIcon = null;

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      if (line < 0) {
        if (built !== -1) {
          built = -1;
          wrap.innerHTML = '';
        }
        return;
      }
      if (line !== built) {
        built = line;
        pinKey = '';
        // The map card holds the previous line; the current line types out
        // word by word in a blue bubble beneath it, as in the real app.
        const cardLine = Math.max(0, line - 1);
        const card = lyrics.lines[cardLine];
        const px = 30 + ((cardLine * 29 + 17) % 44);
        const py = 24 + ((cardLine * 17 + 9) % 30);
        const bubble = line > 0
          ? `<div class="ndmap-bubbles"><div class="nd-row right is-new"><div class="nd-bubble right ndmap-bubble" data-i="${line}">${wordsHtml(lyrics.lines[line])}</div></div></div>`
          : '';
        wrap.innerHTML = `<div class="ndmap-card">
            <div class="ndmap-map">${mapSvg(cardLine)}<div class="ndmap-pin" style="left:${px}%;top:${py}%"><span class="ndmap-pin-glyph"></span></div><div class="ndmap-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/></svg>Maps</div></div>
            <div class="ndmap-info">
              <div class="ndmap-text">${wordsHtml(card)}</div>
              <div class="ndmap-place"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15.4 12 21 12 21z"/><circle cx="12" cy="10" r="2.2"/></svg><span>${esc(PLACES[cardLine % PLACES.length])}</span></div>
            </div>
          </div>
          ${bubble}`;
        pinIcon = wrap.querySelector('.ndmap-pin-glyph');
        const cardLines = wrap.querySelectorAll('.ndmap-text .bw');
        cardLines.forEach((el) => el.classList.remove('next'));
      }
      const cur = wrap.querySelector('.ndmap-bubble');
      if (cur) {
        applyWordStates(cur, lyrics.lines[line], word, t);
        cur.querySelectorAll('.bw.next').forEach((el) => el.classList.add('ghost'));
        cur.querySelectorAll('.bw:not(.next)').forEach((el) => el.classList.remove('ghost'));
      }
      const cardLine = Math.max(0, line - 1);
      const key = pinIconFor(lyrics.lines[cardLine]);
      if (pinIcon && key !== pinKey) {
        pinKey = key;
        pinIcon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${iconSvg(key)}</svg>`;
      }
    },
  };
}

/* ── Native Design Notifications ───────────────────────────── */

export function mountNativeNotifications(root, ctx) {
  const lyrics = ctx.lyrics;
  const wrap = document.createElement('div');
  wrap.className = 'ndn';
  root.appendChild(wrap);
  let built = -2;

  function card(i, old) {
    const ln = lyrics.lines[i];
    return `<div class="ndn-card ${old ? 'old' : 'cur'}" data-i="${i}">
        <div class="ndn-head">
          <span class="ndn-app"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 18V5.5l11-2V16"/><circle cx="6.3" cy="18" r="2.8"/><circle cx="17.3" cy="16" r="2.8"/></svg></span>
          <span class="ndn-appname">Music</span>
          <span class="ndn-time">${old ? '9:38 PM' : 'now'}</span>
        </div>
        <div class="ndn-text">${wordsHtml(ln)}</div>
      </div>`;
  }

  return {
    update(t) {
      const { line, word } = activeAt(lyrics, t);
      if (line < 0) {
        if (built !== -1) {
          built = -1;
          wrap.innerHTML = '';
        }
        return;
      }
      if (line !== built) {
        built = line;
        const olds = [];
        for (let k = 2; k >= 1; k--) {
          if (line - k >= 0) olds.push(`<div class="ndn-old-slot s${k}">${card(line - k, true)}</div>`);
        }
        wrap.innerHTML = `<div class="ndn-clock">9:41</div>
          <div class="ndn-date">Monday, December 23</div>
          <div class="ndn-stack">${olds.join('')}${card(line, false)}</div>`;
      }
      const cur = wrap.querySelector('.ndn-card.cur .ndn-text');
      if (cur) applyWordStates(cur, lyrics.lines[line], word, t);
    },
  };
}
