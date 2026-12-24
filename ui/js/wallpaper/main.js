import { invoke, on } from '../shared/bridge.js';
import { prepareLyrics, applyVars, paletteFor, fontStackFor, lineAt } from '../shared/lyrics.js';
import { fontById, CUSTOM_FONTS } from '../shared/catalog.js';
import { mountStyle } from '../styles/index.js';
import { artworkFor, DEFAULT_PALETTE } from '../shared/art.js';
import { loadCustomFonts } from '../shared/customfonts.js';
import { paintBackdrop, LYRIC_BASE } from '../shared/backdrop.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const wall = $('wall');
const bg = $('bg');
const bgAnim = $('bg-anim');
const bgVideo = $('bg-video');
const bgCanvas = $('bg-canvas');
const bgx = bgCanvas.getContext('2d', { alpha: false });
const artImg = $('art-img');
const artVideo = $('art-video');
const artGlow = $('art-glow');
const clockTime = $('clock-time');
const clockDate = $('clock-date');
const host = $('host');
const lumenEl = $('lumen');

// The reversed-S mark from the app signature, drawn on the snapshot too.
const S_MARK_PATH =
  'M10.4 11.2c1.3-.9 3-1.4 5-1.4 3.2 0 5.6 1.5 5.9 4.4.2 2.4-1.3 3.7-3.6 4.2l-3.1.7c-.9.2-1.4.5-1.4 1 0 .7.7 1.1 1.9 1.1 1.5 0 2.8-.5 3.9-1.5l1.6 2.1c-1.6 1.4-3.6 2.1-5.9 2.1-3.4 0-5.8-1.6-6-4.4-.2-2.4 1.3-3.7 3.7-4.2l3.1-.7c.9-.2 1.3-.5 1.3-1 0-.6-.6-1-1.7-1-1.2 0-2.3.4-3.2 1.1z';

let settings = null;
let player = null;
let playerAt = performance.now();
let playerBase = 0;
let playing = false;
let lyrics = null;
let lyricsKey = '';
let mount = null;
let mountKey = '';
let motionLayer = null;
let motionLine = -1;
let styleId = '';
let palette = DEFAULT_PALETTE;
let artKey = '';
let artUrl = '';
let artMime = '';
let artReady = false;
let artAnimated = false;
let artVideoActive = false;
let artMedia = null;
let bgDirty = true;
let lastBgDraw = 0;

/* ── Palette ───────────────────────────────────────────────── */

function paletteNow() {
  if (!settings) return DEFAULT_PALETTE;
  const p = player;
  const cover = p?.coverPalette || null;
  const view = cover ? { ...(p || {}), coverPalette: cover } : p;
  return paletteFor(settings, view);
}

const DEFAULT_STYLE_CFG = { lines: 3, prev: 0.28, cur: 1, next: 0.48, align: 'left' };

function styleCfgFor(id) {
  return { ...DEFAULT_STYLE_CFG, ...(settings?.styleConfigs?.[id] || {}) };
}

function applyStyleVars(el, cfg) {
  if (!el) return;
  el.style.setProperty('--line-prev-op', String(cfg.prev));
  el.style.setProperty('--line-cur-op', String(cfg.cur));
  el.style.setProperty('--line-next-op', String(cfg.next));
  el.style.setProperty('--line-align', cfg.align || 'left');
  el.style.setProperty('--line-justify', cfg.align === 'center' ? 'center' : cfg.align === 'right' ? 'flex-end' : 'flex-start');
  el.style.setProperty('--line-prev-mix', `${Math.round(22 + cfg.prev * 40)}%`);
  el.style.setProperty('--line-next-mix', `${Math.round(44 + cfg.next * 44)}%`);
}

function applyPlacement() {
  const s = settings || {};
  root.style.setProperty('--clock-x', `${s.clockX ?? 50}%`);
  root.style.setProperty('--clock-y', `${s.clockY ?? 5}%`);
  root.style.setProperty('--art-x', `${s.artX ?? 50}%`);
  root.style.setProperty('--art-y', `${s.artY ?? 36}%`);
  root.style.setProperty('--art-scale', String(s.artSize ?? 1));
  root.style.setProperty('--lyric-x', `${s.lyricX ?? 50}%`);
  root.style.setProperty('--lyric-y', `${s.lyricY ?? 60.5}%`);
  root.style.setProperty('--mark-x', `${s.markX ?? 92}%`);
  root.style.setProperty('--mark-y', `${s.markY ?? 5}%`);
  root.style.setProperty('--clock-color', s.clockColor || '#ffffff');
  const blurPct = Math.max(0, Math.min(100, Number(s.blurStrength ?? 60)));
  root.style.setProperty('--blur-amount', `${(blurPct * 0.7).toFixed(2)}px`);
  wall.dataset.blurType = s.blurType || 'gaussian';
  wall.classList.toggle('clock-hidden', s.showClock === false);
  bg.dataset.blurType = s.blurType || 'gaussian';
}

function applyPalette() {
  palette = paletteNow();
  root.style.setProperty('--lyric', palette.text);
  root.style.setProperty('--hl', palette.highlight || '#f1d6a8');
  root.style.setProperty('--glow', palette.highlight || '#f1d6a8');
  root.style.setProperty('--sub', palette.secondary || '#e6ebf5');
  root.style.setProperty('--mark', palette.highlight || '#f1d6a8');
  root.style.setProperty('--wall-font', fontStackFor(settings || {}));
  applyPlacement();
  applyLumen();
  applyStyleVars(host, styleCfgFor(settings?.style || 'karaoke'));
  if (mount) applyVars(host, palette, fontStackFor(settings), settings.size ?? 1);
}

/* ── Lumen: edge glow drawn on the wallpaper, never over apps ──────────── */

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

function applyLumen() {
  if (!lumenEl) return;
  const s = settings || {};
  const pal = palette;
  const cover = player?.coverPalette;
  const album1 = pal.highlight || '#f1d6a8';
  // Two-tone: highlight plus a neighbour hue, nudged by any real secondary.
  const sec = cover?.secondary && cover.secondary.toLowerCase() !== '#ffffff' ? cover.secondary : null;
  const album2 = sec ? shiftHue(sec, 18, 1, 1) : shiftHue(album1, 46, 1.05, 0.98);
  const override = !!s.ambientOverride;
  const gradient = s.ambientGradient !== false;
  const c1 = override ? s.ambientPrimary || '#f1d6a8' : album1;
  const c2 = !gradient ? c1 : override ? s.ambientSecondary || '#7aa8ff' : album2;
  const mix = Math.min(0.85, Math.max(0.15, s.ambientMix ?? 0.6));
  lumenEl.style.setProperty('--lumen-c1', c1);
  lumenEl.style.setProperty('--lumen-c2', c2);
  lumenEl.style.setProperty('--lumen-mix', `${Math.round(mix * 100)}%`);
  lumenEl.style.setProperty('--lumen-t', String(s.ambientThickness ?? 0.55));
  lumenEl.style.setProperty('--lumen-g', String(s.ambientGlow ?? 0.65));
}

let lumenWords = [];
let lumenLastWord = -1;
let lumenPulse = 0;
let lumenLastAt = 0;
let lumenLastQ = -1;

function buildLumenWords() {
  const raw = player?.lyrics;
  const starts = [];
  if (raw && (player.lyricsState === 'word' || player.lyricsState === 'line')) {
    for (const line of raw.lines || []) {
      for (const w of line.words || []) {
        if (Number.isFinite(w.startMs)) starts.push(w.startMs);
      }
    }
  }
  starts.sort((a, b) => a - b);
  lumenWords = starts;
  lumenLastWord = -1;
}

function wordIndexAt(list, t) {
  let lo = 0;
  let hi = list.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] <= t) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return idx;
}

function resetLumenPulse() {
  lumenPulse = 0;
  lumenLastWord = -1;
  if (lumenLastQ !== 0) {
    lumenLastQ = 0;
    lumenEl?.style.setProperty('--lumen-pulse', '0');
  }
}

function updateLumenPulse(now, tt) {
  if (!lumenEl) return;
  const dt = lumenLastAt ? Math.min(0.1, (now - lumenLastAt) / 1000) : 0.016;
  lumenLastAt = now;
  const on = settings?.ambient !== false && settings?.ambientPulse !== false && lumenWords.length > 0 && playing;
  if (on) {
    const idx = wordIndexAt(lumenWords, tt);
    if (idx !== lumenLastWord) {
      if (idx > lumenLastWord && idx >= 0) lumenPulse = 1;
      lumenLastWord = idx;
    }
  } else {
    lumenLastWord = -1;
  }
  lumenPulse *= Math.exp(-dt * 4.2);
  if (lumenPulse < 0.01) lumenPulse = 0;
  const q = Math.round(lumenPulse * 20) / 20;
  if (q !== lumenLastQ) {
    lumenLastQ = q;
    lumenEl.style.setProperty('--lumen-pulse', String(q));
  }
}

/* ── Clock ─────────────────────────────────────────────────── */

function updateClock() {
  const d = new Date();
  const h = d.getHours() % 12 || 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  const time = `${h}:${m}`;
  if (clockTime.textContent === time) return;
  clockTime.textContent = time;
  clockDate.textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  // The lock screen snapshot carries the clock, so refresh it once a minute.
  if (settings) {
    snapDue = true;
    if (!isLive) scheduleWall(0);
  }
}

function clockNow(now) {
  if (!player || !player.track) return 0;
  let t = playerBase + (playing ? now - playerAt : 0);
  const dur = player.durationMs || player.track.durationMs || 0;
  if (dur > 0) t = player.demo ? t % dur : Math.min(t, dur);
  return Math.max(0, t);
}

/* ── Text motion ───────────────────────────────────────────── */

function playMotion(el, preset) {
  if (!el || typeof el.animate !== 'function' || !preset || preset === 'off') return;
  const ease = 'cubic-bezier(0.16, 0.84, 0.3, 1)';
  let frames;
  let duration = 560;
  let easing = ease;
  if (preset === 'glide') {
    frames = [
      { opacity: 0, transform: 'translate3d(2.6vw, 0, 0)' },
      { opacity: 1, transform: 'translate3d(0, 0, 0)' },
    ];
  } else if (preset === 'pop') {
    frames = [
      { opacity: 0, transform: 'translate3d(0, 1.1vh, 0) scale(0.9)' },
      { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
    ];
    easing = 'cubic-bezier(0.2, 1.25, 0.3, 1)';
    duration = 520;
  } else if (preset === 'fade') {
    frames = [{ opacity: 0 }, { opacity: 1 }];
    duration = 650;
  } else {
    frames = [
      { opacity: 0, transform: 'translate3d(0, 1.5vh, 0) scale(0.985)' },
      { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
    ];
  }
  try {
    el.animate(frames, { duration, easing });
  } catch (err) {
    /* older engines: skip */
  }
}

/* ── Artwork ───────────────────────────────────────────────── */

function stopVideo(v) {
  if (!v) return;
  try {
    v.pause();
  } catch (err) {
    /* ignore */
  }
  v.removeAttribute('src');
  v.load?.();
}

function setArt(a) {
  artKey = a?.key || '';
  artReady = false;
  artUrl = a?.url || '';
  artMime = a?.mime || '';
  artAnimated = !!a?.animated && !!artUrl;
  artVideoActive = /^video\//i.test(artMime);
  artMedia = null;
  wall.classList.remove('video-art');
  document.querySelector('.art-frame')?.classList.remove('is-video');
  artVideo.onloadeddata = null;
  bgVideo.onloadeddata = null;
  if (!artUrl) {
    artImg.removeAttribute('src');
    artGlow.removeAttribute('src');
    bgAnim.removeAttribute('src');
    stopVideo(artVideo);
    stopVideo(bgVideo);
    wall.classList.remove('art-ready', 'anim-art');
    bg.classList.remove('art-ready', 'anim-ready');
    refreshWallState();
    applyPalette();
    return;
  }
  const url = artUrl;
  if (artVideoActive) {
    // One video only: the card plays it, and the low-res backdrop canvas samples
    // its frames (no second full-screen video and no full-screen blur filter).
    bgAnim.removeAttribute('src');
    wall.classList.add('video-art');
    document.querySelector('.art-frame')?.classList.add('is-video');
    artVideo.onloadeddata = () => {
      if (url !== artUrl) return;
      if (playing) artVideo.play?.().catch(() => {});
      artMedia = artVideo;
      artReady = true;
      bgDirty = true;
      wall.classList.add('art-ready');
      wall.classList.remove('anim-art');
      bg.classList.add('art-ready');
      bg.classList.remove('anim-ready');
      motionLine = -1;
      snapshotSig = '';
      refreshWallState();
    };
    artVideo.src = url;
    refreshWallState();
    applyPalette();
    return;
  }
  stopVideo(artVideo);
  stopVideo(bgVideo);
  const probe = new Image();
  probe.onload = () => {
    if (url !== artUrl) return;
    artImg.src = url;
    artGlow.src = url;
    artMedia = artImg;
    artReady = true;
    bgDirty = true;
    const anim = artAnimated;
    if (anim) bgAnim.src = url;
    else bgAnim.removeAttribute('src');
    wall.classList.add('art-ready');
    wall.classList.toggle('anim-art', anim);
    bg.classList.add('art-ready');
    bg.classList.toggle('anim-ready', anim);
    motionLine = -1;
    snapshotSig = '';
  };
  probe.onerror = () => {
    if (url === artUrl) artUrl = '';
  };
  probe.src = url;
  refreshWallState();
  applyPalette();
}

let artReq = 0;
async function ensureArt() {
  const key = player?.trackKey || '';
  if (key === artKey) return;
  const req = ++artReq;
  if (!key) {
    setArt(null);
    return;
  }
  const a = await artworkFor(key, player.track).catch(() => null);
  if (req !== artReq) return;
  artKey = key;
  setArt(a ? { key, url: a.url, mime: a.mime || '', animated: !!a.animated } : null);
}

/* ── Flowing album-colour backdrop (static covers) ─────────── */

// Drawn tiny and pre-blurred: the browser's smooth upscale turns it into a
// soft gradient for almost no GPU cost (no full-screen blur filter needed).
const BG_W = 320;
const BG_H = 180;
bgCanvas.width = BG_W;
bgCanvas.height = BG_H;

function drawBackdrop(t) {
  // Same draw as the app window, so both backdrops match.
  let src = null;
  if (artVideoActive) {
    if (artVideo.readyState >= 2 && artVideo.videoWidth) src = artVideo;
  } else if (!artAnimated && artReady && artImg.naturalWidth) {
    src = artImg;
  }
  paintBackdrop(bgx, BG_W, BG_H, t, src);
}

/* ── Lyric style mounting ──────────────────────────────────── */

function baseFor() {
  // Same lyric base as the app preview, so text is the same size on both.
  return parseFloat(LYRIC_BASE);
}

function pointer() {
  const c = player?.cursor;
  if (!c) return null;
  return { x: c.x - (window.screenX || 0), y: c.y - (window.screenY || 0) };
}

function ensureMount(force = false) {
  styleId = settings?.style || 'karaoke';
  const base = baseFor();
  const cfg = styleCfgFor(styleId);
  const key = `${styleId}|${lyricsKey}|${base}|${settings?.font}|${settings?.size}|${JSON.stringify(cfg)}`;
  if (!force && key === mountKey && mount) return;
  mountKey = key;
  mount = null;
  bgDirty = true;
  motionLayer = null;
  motionLine = -1;
  host.innerHTML = '';
  host.className = 'host';
  host.style.removeProperty('--base');
  [...host.classList].forEach((c) => c.startsWith('style-') && host.classList.remove(c));
  if (!lyrics || !lyrics.lines.length) {
    applyVars(host, palette, fontStackFor(settings || {}), settings?.size ?? 1);
    return;
  }
  motionLayer = document.createElement('div');
  motionLayer.className = 'motion-layer';
  host.appendChild(motionLayer);
  mount = mountStyle(styleId, motionLayer, {
    lyrics,
    palette,
    fontStack: fontStackFor(settings || {}),
    scale: settings?.size ?? 1,
    base: `${base}px`,
    pointer,
    styleCfg: cfg,
  });
  if (motionLayer) {
    applyVars(motionLayer, palette, fontStackFor(settings || {}), settings?.size ?? 1);
    applyStyleVars(motionLayer, cfg);
  }
  applyStyleVars(host, cfg);
}

function refreshWallState() {
  const hasTrack = !!player?.track;
  const hasLyrics = hasTrack && !!lyrics && lyrics.lines.length > 0;
  wall.classList.toggle('has-track', hasTrack);
  wall.classList.toggle('has-lyrics', hasLyrics);
  wall.classList.toggle('lumen-on', hasTrack && settings?.ambient !== false);
}

/* ── State updates ─────────────────────────────────────────── */

let snapDue = false;
let snapshotSig = '';
let lastSnapAt = 0;
let snapBusy = false;

let customFontPending = false;

function applySettings(next) {
  if (!next) return;
  const fontId = next.font || '';
  if (fontId.startsWith('custom:') && !CUSTOM_FONTS.some((f) => f.id === fontId) && !customFontPending) {
    customFontPending = true;
    loadCustomFonts()
      .then((list) => {
        customFontPending = false;
        if (settings && settings.font === fontId && list.some((f) => f.id === fontId)) {
          snapshotSig = '';
          ensureMount();
          refreshWallState();
        }
      })
      .catch(() => {
        customFontPending = false;
      });
  }
  const prevStyle = settings?.style;
  const lookOf = (v) =>
    v
      ? JSON.stringify([
          v.blurStrength,
          v.blurType,
          v.clockX,
          v.clockY,
          v.showClock,
          v.artX,
          v.artY,
          v.artSize,
          v.lyricX,
          v.lyricY,
          v.markX,
          v.markY,
          v.clockColor,
        ])
      : '';
  const prevLook = lookOf(settings);
  settings = { ...next };
  if (prevStyle !== settings.style || prevLook !== lookOf(settings)) {
    snapshotSig = '';
    snapDue = true;
  }
  applyPalette();
  ensureMount();
  refreshWallState();
}

function applyPlayer(p) {
  if (!p) return;
  player = p;
  playerAt = performance.now();
  playerBase = p.positionMs || 0;
  playing = !!p.playing;
  const raw = p.lyrics;
  const stateOk = (p.lyricsState === 'word' || p.lyricsState === 'line') && raw && p.track;
  const lk = stateOk ? `${p.track.title}|${raw.wordSynced ? 'w' : 'l'}|${raw.lines.length}|${raw.lines[0]?.startMs ?? 0}` : '';
  if (lk !== lyricsKey) {
    lyricsKey = lk;
    lyrics = stateOk ? prepareLyrics(raw) : null;
    snapshotSig = '';
    buildLumenWords();
    // Refresh the palette first so the new style mounts with the cover colours.
    applyPalette();
    ensureMount();
  } else if (lyrics && stateOk) {
    lyrics = prepareLyrics(raw);
  }
  if (!playing) {
    resetLumenPulse();
    artVideo.pause?.();
  } else if (artVideoActive && artVideo.src && artVideo.readyState >= 2 && artVideo.paused) {
    artVideo.play?.().catch(() => {});
  }
  ensureArt();
  applyPalette();
  refreshWallState();
}

function applyTick(tk) {
  if (!tk || !player || tk.trackKey !== player.trackKey) return;
  const moved = Math.abs((tk.positionMs || 0) - playerBase) > 400;
  playerBase = tk.positionMs || 0;
  playing = !!tk.playing;
  playerAt = performance.now();
  if (tk.cursor) player.cursor = tk.cursor;
  if (tk.durationMs) {
    player.durationMs = tk.durationMs;
    if (player.track) player.track.durationMs = tk.durationMs;
  }
  // Paused seek: refresh the still frame so the shown line stays in sync.
  if (!playing && moved) bgDirty = true;
  if (!playing) {
    resetLumenPulse();
    artVideo.pause?.();
  } else if (artVideoActive && artVideo.src && artVideo.readyState >= 2 && artVideo.paused) {
    artVideo.play?.().catch(() => {});
    bgDirty = true;
  }
}

/* ── Snapshot for lock screen + static desktop ─────────────── */

function hexA(hex, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return `rgba(255,255,255,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function rr(c, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

function drawCover(c, img, x, y, w, h) {
  const iw = img.videoWidth || img.naturalWidth;
  const ih = img.videoHeight || img.naturalHeight;
  if (!iw || !ih) return;
  const s = Math.max(w / iw, h / ih);
  const sw = w / s;
  const sh = h / s;
  c.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

function wrapWords(c, words, maxW) {
  const rows = [];
  let cur = [];
  let w = 0;
  const sp = c.measureText(' ').width;
  for (const word of words) {
    const ww = c.measureText(word.text).width;
    if (cur.length && w + sp + ww > maxW) {
      rows.push({ words: cur, width: w });
      cur = [];
      w = 0;
    }
    w += (cur.length ? sp : 0) + ww;
    cur.push({ ...word, w: ww });
  }
  if (cur.length) rows.push({ words: cur, width: w });
  return rows;
}

function lowBlurCanvas(img, w, h, blurPx, t) {
  const low = lowBlurCanvas.c || (lowBlurCanvas.c = document.createElement('canvas'));
  low.width = w;
  low.height = h;
  const l = low.getContext('2d');
  l.filter = 'none';
  l.globalAlpha = 1;
  l.fillStyle = '#08080c';
  l.fillRect(0, 0, w, h);
  for (let i = 0; i < 3; i++) {
    const ang = i * 2.1 + Math.sin(t * 0.05 + i * 1.7) * 0.16;
    const sc = (i === 0 ? 2.0 : 1.7) + Math.sin(t * 0.045 + i * 2.3) * 0.05;
    const ox = Math.sin(t * 0.04 + i * 1.9) * w * 0.05;
    const oy = Math.cos(t * 0.035 + i * 2.4) * h * 0.06;
    const side = Math.max(w, h) * sc;
    l.save();
    l.translate(w / 2 + ox, h / 2 + oy);
    l.rotate(ang);
    l.globalAlpha = i === 0 ? 1 : i === 1 ? 0.68 : 0.58;
    const hue = i === 0 ? '' : i === 1 ? ' hue-rotate(-18deg)' : ' hue-rotate(22deg)';
    l.filter = `blur(${blurPx}px) saturate(1.55) brightness(0.7) contrast(1.06)${hue}`;
    l.drawImage(img, -side / 2, -side / 2, side, side);
    l.restore();
  }
  l.filter = 'none';
  l.globalAlpha = 1;
  return low;
}

function drawSnapshotCanvas(t) {
  const snap = drawSnapshotCanvas.c || (drawSnapshotCanvas.c = document.createElement('canvas'));
  const W = 1920;
  const H = 1080;
  if (snap.width !== W) snap.width = W;
  if (snap.height !== H) snap.height = H;
  const c = snap.getContext('2d');
  const pal = palette;
  c.filter = 'none';
  c.globalAlpha = 1;
  c.fillStyle = '#08080c';
  c.fillRect(0, 0, W, H);

  const src = artMedia || artImg;
  const hasArt = artReady && !!src && (src.videoWidth || src.naturalWidth) > 0;
  // Same backdrop painter as the app and the live wallpaper.
  const base = drawSnapshotCanvas.base || (drawSnapshotCanvas.base = document.createElement('canvas'));
  base.width = 320;
  base.height = 180;
  paintBackdrop(base.getContext('2d', { alpha: false }), 320, 180, t, hasArt ? src : null);
  c.imageSmoothingEnabled = true;
  c.drawImage(base, 0, 0, W, H);

  // Wash + shade over the backdrop.
  const wash = c.createRadialGradient(W * 0.18, H * 0.06, 40, W * 0.18, H * 0.06, W * 0.7);
  wash.addColorStop(0, hexA(pal.highlight, artAnimated ? 0.14 : 0.36));
  wash.addColorStop(0.7, 'rgba(0,0,0,0)');
  c.fillStyle = wash;
  c.fillRect(0, 0, W, H);
  const shade = c.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, artAnimated ? 'rgba(5,5,9,0.36)' : 'rgba(5,5,9,0.34)');
  shade.addColorStop(0.22, 'rgba(5,5,9,0.08)');
  shade.addColorStop(0.46, 'rgba(5,5,9,0.06)');
  shade.addColorStop(0.62, 'rgba(5,5,9,0.3)');
  shade.addColorStop(0.78, 'rgba(5,5,9,0.62)');
  shade.addColorStop(1, 'rgba(4,4,8,0.9)');
  c.fillStyle = shade;
  c.fillRect(0, 0, W, H);
  const vig = c.createRadialGradient(W / 2, H * 0.38, H * 0.36, W / 2, H * 0.38, W * 0.74);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.4)');
  c.fillStyle = vig;
  c.fillRect(0, 0, W, H);

  // Clock + date at the top, lock-screen style.
  const clock = clockTime.textContent || '';
  const date = clockDate.textContent || '';
  if ((clock || date) && settings?.showClock !== false) {
    c.font = '700 52px "Figtree", "Segoe UI", sans-serif';
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    const ct = c.measureText(clock).width;
    const gap = 28;
    c.font = '800 52px "Figtree", "Segoe UI", sans-serif';
    const dd = c.measureText(date).width;
    const clockCx = (W * (Number(settings?.clockX ?? 50))) / 100;
    const clockY = (H * (Number(settings?.clockY ?? 5))) / 100 + 42;
    let x = clockCx - (ct + gap + dd) / 2;
    c.save();
    c.font = '700 52px "Figtree", "Segoe UI", sans-serif';
    c.lineWidth = 2.2;
    const clockCol = settings?.clockColor || '#ffffff';
    c.strokeStyle = clockCol;
    c.shadowColor = 'rgba(0,0,0,0.42)';
    c.shadowBlur = 16;
    c.strokeText(clock, x, clockY);
    c.restore();
    x += ct + gap;
    c.font = '800 52px "Figtree", "Segoe UI", sans-serif';
    c.fillStyle = clockCol;
    c.shadowColor = 'rgba(0,0,0,0.42)';
    c.shadowBlur = 16;
    c.fillText(date, x, clockY);
    c.shadowColor = 'transparent';
    c.shadowBlur = 0;
  }

  // Album art card: static covers and Canvas videos (GIF art fills the screen).
  if (hasArt && (!artAnimated || artVideoActive)) {
    const box = Math.round(466 * Math.max(0.5, Math.min(1.6, Number(settings?.artSize ?? 1))));
    const bx = (W * Number(settings?.artX ?? 50)) / 100 - box / 2;
    const by = (H * Number(settings?.artY ?? 36)) / 100 - box / 2;
    // Bloom from a tiny blurred thumbnail, scaled up: cheap and soft.
    const bloom = drawSnapshotCanvas.bloom || (drawSnapshotCanvas.bloom = document.createElement('canvas'));
    bloom.width = 40;
    bloom.height = 40;
    const bl = bloom.getContext('2d');
    bl.globalAlpha = 1;
    bl.filter = 'none';
    bl.drawImage(src, 0, 0, 40, 40);
    c.save();
    c.globalAlpha = 0.5;
    c.imageSmoothingEnabled = true;
    rr(c, bx - 34, by - 34, box + 68, box + 68, 62);
    c.clip();
    c.drawImage(bloom, bx - 34, by - 34, box + 68, box + 68);
    c.restore();
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.55)';
    c.shadowBlur = 60;
    c.shadowOffsetY = 24;
    rr(c, bx, by, box, box, 34);
    c.fillStyle = '#101016';
    c.fill();
    c.restore();
    c.save();
    rr(c, bx, by, box, box, 34);
    c.clip();
    drawCover(c, src, bx, by, box, box);
    c.restore();
    c.save();
    rr(c, bx + 1, by + 1, box - 2, box - 2, 33);
    c.strokeStyle = 'rgba(255,255,255,0.16)';
    c.lineWidth = 2;
    c.stroke();
    c.restore();
  }

  // Lyrics.
  if (lyrics && lyrics.lines.length) {
    const fontStack = fontById(settings?.font || 'sf-pro').stack;
    const li = lineAt(lyrics, t);
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    if (li >= 0 && lyrics.lines[li]) {
      const line = lyrics.lines[li];
      const ws = line.words || [];
      let wi = -1;
      for (let j = 0; j < ws.length; j++) if (ws[j].startMs <= t) wi = j;
      const fs = 60;
      c.font = `800 ${fs}px ${fontStack}`;
      c.shadowColor = 'rgba(0,0,0,0.55)';
      c.shadowBlur = 24;
      c.shadowOffsetY = 4;
      const crawlX = (W * Math.max(0, Math.min(100, Number(settings?.lyricX ?? 50)))) / 100;
      const crawlY = (H * Math.max(0, Math.min(100, Number(settings?.lyricY ?? 60.5)))) / 100;
      const rows = wrapWords(c, ws, 1560);
      const rowH = fs * 1.24;
      const total = rows.length * rowH;
      let y = Math.max(crawlY + 37, crawlY + 113 - (total - rowH) / 2);
      for (const row of rows) {
        let x = crawlX - row.width / 2;
        for (const w of row.words) {
          const j = ws.indexOf(w);
          const done = j < wi;
          const now = j === wi;
          c.fillStyle = now ? pal.highlight : done ? pal.text : hexA(pal.text, 0.56);
          c.fillText(w.text, x, y);
          x += w.w + c.measureText(' ').width;
        }
        y += rowH;
      }
      const next = lyrics.lines[li + 1];
      if (next) {
        c.font = `700 ${Math.round(fs * 0.7)}px ${fontStack}`;
        c.fillStyle = hexA(pal.text, 0.4);
        const nrows = wrapWords(c, next.words || [], 1400);
        let ny = y + 12;
        for (const row of nrows.slice(0, 1)) {
          c.fillText(row.words.map((w) => w.text).join(' '), crawlX - row.width / 2, ny);
          ny += rowH * 0.8;
        }
      }
      c.shadowColor = 'transparent';
      c.shadowBlur = 0;
    }
  }
  // Stamped watermark, placed by markX/markY (same mark as the app signature).
  if (player?.track) {
    const wf = fontStackFor(settings || {});
    const mx = (W * Math.max(0, Math.min(100, Number(settings?.markX ?? 92)))) / 100;
    const my = (H * Math.max(0, Math.min(100, Number(settings?.markY ?? 5)))) / 100;
    const size = 42;
    const gap = 16;
    c.save();
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.font = `800 46px ${wf}`;
    const tw = c.measureText('Stamped').width;
    const sx = mx - (size + gap + tw) / 2;
    const baseY = my + 44;
    c.shadowColor = 'rgba(0,0,0,0.5)';
    c.shadowBlur = 20;
    c.shadowOffsetY = 2;
    c.fillStyle = hexA(pal.highlight || pal.text || '#f3ead8', 0.92);
    c.fillText('Stamped', sx + size + gap, baseY);
    c.translate(sx, baseY - size + 8);
    c.scale(size / 32, size / 32);
    c.strokeStyle = c.fillStyle;
    c.lineWidth = 2.2;
    c.beginPath();
    c.roundRect(2.5, 2.5, 27, 27, 9);
    c.stroke();
    c.fill(new Path2D(S_MARK_PATH));
    c.restore();
  }
  // JPEG keeps the lock-screen refresh cheap (about 10x smaller than PNG).
  return snap.toDataURL('image/jpeg', 0.86);
}

function maybeSnapshot(t) {
  if (!settings || settings.wallpaper === false) return;
  const li = lyrics ? lineAt(lyrics, t) : -1;
  const sig = `${artUrl ? artKey : 'noart'}|${lyricsKey}|${li}|${player?.track?.title || ''}|${clockTime.textContent}`;
  if (sig === snapshotSig) {
    snapDue = false;
    return;
  }
  const now = performance.now();
  const wait = Math.max(0, 1400 - (now - lastSnapAt));
  if (snapBusy || wait > 0) {
    snapDue = true;
    return;
  }
  snapDue = false;
  snapshotSig = sig;
  lastSnapAt = now;
  snapBusy = true;
  const url = drawSnapshotCanvas(t);
  invoke('push_snapshot', { png: url })
    .catch((err) => console.error('push_snapshot failed', err))
    .finally(() => {
      snapBusy = false;
    });
}

/* ── Frame loop ────────────────────────────────────────────── */

let lastLine = -2;
let wallRaf = 0;
let wallSlow = 0;
let isLive = false;

function scheduleWall(delay) {
  cancelAnimationFrame(wallRaf);
  clearTimeout(wallSlow);
  if (delay) {
    wallSlow = setTimeout(() => {
      wallRaf = requestAnimationFrame(frame);
    }, delay);
  } else {
    wallRaf = requestAnimationFrame(frame);
  }
}

/// Live lyric motion needs 60 fps; a quiet desktop only gets a slow heartbeat
/// (clock, lock-screen snapshot), so the idle wallpaper costs almost nothing.
function isLiveNow() {
  return !!(player?.track && playing && mount && lyrics && lyrics.lines.length);
}

function frame(now) {
  if (document.hidden || !settings) {
    scheduleWall(900);
    return;
  }
  const live = isLiveNow();
  if (live !== isLive) {
    isLive = live;
    wall.classList.toggle('is-live', live);
    bgDirty = true;
    snapDue = true;
    if (!live) resetLumenPulse();
  }
  const t = clockNow(now);
  const tt = t + (player?.shiftSecs || 0) * 1000;
  if (live) {
    // Backdrop redraws every frame (60 fps) at the same 320x180 size as the app.
    lastBgDraw = now;
    bgDirty = false;
    drawBackdrop(now / 1000);
    updateLumenPulse(now, tt);
    if (mount) {
      try {
        mount.update(tt);
      } catch (err) {
        console.error('style update failed', err);
      }
    }
    const li = lyrics ? lineAt(lyrics, tt) : -1;
    if (li !== motionLine) {
      motionLine = li;
      if (li >= 0 && motionLayer) playMotion(motionLayer, settings.textMotion || 'smooth');
    }
    if (li !== lastLine) {
      lastLine = li;
      snapDue = true;
    }
  } else if (bgDirty) {
    // Static idle wallpaper: draw the backdrop once, then rest.
    bgDirty = false;
    lastBgDraw = now;
    drawBackdrop(now / 1000);
    // Paused song: still show the current lyric line, not a blank stage.
    if (mount && lyrics && lyrics.lines.length) {
      try {
        mount.update(tt);
      } catch (err) {
        console.error('style update failed', err);
      }
    }
  }
  if (snapDue) maybeSnapshot(tt);
  scheduleWall(live ? 0 : 900);
}

async function init() {
  updateClock();
  setInterval(updateClock, 10000);
  await on('settings:changed', (next) => applySettings(next));
  await on('player:state', (p) => applyPlayer(p));
  await on('player:tick', (tk) => applyTick(tk));
  await on('artwork:changed', (a) => {
    if (!a || !a.key) return;
    if (player && a.key !== player.trackKey) return;
    artKey = a.key;
    setArt({ key: a.key, url: a.dataUrl || a.url || '', mime: a.mime || '', animated: !!a.animated });
  });
  await loadCustomFonts().catch(() => {});
  const boot = await invoke('get_boot_state');
  applySettings(boot.settings);
  applyPlayer(boot.player);
  refreshWallState();
  snapDue = true;
  scheduleWall(0);
}

window.addEventListener('resize', () => {
  if (!settings) return;
  ensureMount(true);
  snapshotSig = '';
  snapDue = true;
});

init().catch((err) => console.error('wallpaper init failed', err));
