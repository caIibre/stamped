import { invoke, on } from '../shared/bridge.js';
import { paletteFor } from '../shared/lyrics.js';

const root = document.documentElement;

let settings = null;
let player = null;
let playerAt = performance.now();
let playerBase = 0;
let playing = false;
let lyricsKey = '';
let wordStarts = [];
let lastWord = -1;
let pulse = 0;
let lastFrame = performance.now();

function shiftHue(hex, deg, satMul = 1, lightMul = 1) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  let r = ((n >> 16) & 255) / 255;
  let g = ((n >> 8) & 255) / 255;
  let b = (n & 255) / 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  let l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  h = (h + deg / 360 + 1) % 1;
  s = Math.min(1, s * satMul + 0.12);
  l = Math.min(0.92, Math.max(0.1, l * lightMul));
  const hue2 = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let q2;
  if (s === 0) r = g = b = l;
  else {
    q2 = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p2 = 2 * l - q2;
    r = hue2(p2, q2, h + 1 / 3);
    g = hue2(p2, q2, h);
    b = hue2(p2, q2, h - 1 / 3);
  }
  const to = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function paletteNow() {
  if (!settings) return { text: '#f3ead8', highlight: '#f1d6a8', secondary: '#e6ebf5' };
  const p = player;
  const cover = p?.coverPalette || null;
  const view = cover ? { ...(p || {}), coverPalette: cover } : p;
  return paletteFor(settings, view) || { text: '#f3ead8', highlight: '#f1d6a8', secondary: '#e6ebf5' };
}

function applyLook() {
  if (!settings) return;
  const pal = paletteNow();
  const cover = player?.coverPalette;
  const album1 = pal.highlight || '#f1d6a8';
  // Two-tone like Lumn: highlight + a neighbour hue, nudged by any real secondary.
  const sec = cover?.secondary && cover.secondary.toLowerCase() !== '#ffffff' ? cover.secondary : null;
  const album2 = sec ? shiftHue(sec, 18, 1, 1) : shiftHue(album1, 46, 1.05, 0.98);
  const override = !!settings.ambientOverride;
  const gradient = settings.ambientGradient !== false;
  const c1 = override ? settings.ambientPrimary || '#f1d6a8' : album1;
  const c2 = !gradient ? c1 : override ? settings.ambientSecondary || '#7aa8ff' : album2;
  const mix = Math.min(0.85, Math.max(0.15, settings.ambientMix ?? 0.6));
  root.style.setProperty('--c1', c1);
  root.style.setProperty('--c2', c2);
  root.style.setProperty('--mix', `${Math.round(mix * 100)}%`);
  root.style.setProperty('--t', String(settings.ambientThickness ?? 0.55));
  root.style.setProperty('--g', String(settings.ambientGlow ?? 0.65));
}

function clockNow(now) {
  if (!player || !player.track) return 0;
  let t = playerBase + (playing ? now - playerAt : 0);
  const dur = player.durationMs || player.track.durationMs || 0;
  if (dur > 0) t = player.demo ? t % dur : Math.min(t, dur);
  return Math.max(0, t);
}

function buildHits(raw) {
  const starts = [];
  for (const line of raw?.lines || []) {
    for (const w of line.words || []) {
      if (Number.isFinite(w.startMs)) starts.push(w.startMs);
    }
  }
  starts.sort((a, b) => a - b);
  return starts;
}

function applySettings(next) {
  if (!next) return;
  settings = { ...next };
  applyLook();
}

function applyPlayer(p) {
  if (!p) return;
  player = p;
  playerAt = performance.now();
  playerBase = p.positionMs || 0;
  playing = !!p.playing;
  const raw = p.lyrics;
  const ok = raw && p.track && (p.lyricsState === 'word' || p.lyricsState === 'line');
  const lk = ok ? `${p.track.title}|${raw.lines.length}|${raw.lines[0]?.startMs ?? 0}` : '';
  if (lk !== lyricsKey) {
    lyricsKey = lk;
    wordStarts = ok ? buildHits(raw) : [];
    lastWord = -1;
  }
  applyLook();
}

function applyTick(tk) {
  if (!tk || !player || tk.trackKey !== player.trackKey) return;
  playerBase = tk.positionMs || 0;
  playing = !!tk.playing;
  playerAt = performance.now();
  if (tk.durationMs) {
    player.durationMs = tk.durationMs;
    if (player.track) player.track.durationMs = tk.durationMs;
  }
}

function wordIndexAt(t) {
  let lo = 0;
  let hi = wordStarts.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (wordStarts[mid] <= t) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return idx;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (!settings) return;
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  if (settings.ambientPulse !== false && wordStarts.length) {
    const t = clockNow(now) + (player?.shiftSecs || 0) * 1000;
    const idx = wordIndexAt(t);
    if (idx !== lastWord) {
      if (idx > lastWord && idx >= 0) pulse = 1;
      lastWord = idx;
    }
  } else {
    pulse = 0;
    lastWord = -1;
  }
  pulse *= Math.exp(-dt * 4.2);
  if (pulse < 0.004) pulse = 0;
  const q = Math.round(pulse * 50) / 50;
  if (q !== frame.q) {
    frame.q = q;
    root.style.setProperty('--pulse', String(q));
  }
}

async function init() {
  await on('settings:changed', (next) => applySettings(next));
  await on('player:state', (p) => applyPlayer(p));
  await on('player:tick', (tk) => applyTick(tk));
  const boot = await invoke('get_boot_state');
  applySettings(boot.settings);
  applyPlayer(boot.player);
  requestAnimationFrame(frame);
}

init().catch((err) => console.error('ambient init failed', err));
