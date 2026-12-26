import { invoke, on } from '../shared/bridge.js';
import { prepareLyrics, applyVars, paletteFor, fontStackFor, lineAt } from '../shared/lyrics.js';
import { CUSTOM_FONTS } from '../shared/catalog.js';
import { mountStyle } from '../styles/index.js';
import { artworkFor, DEFAULT_PALETTE, rememberArt } from '../shared/art.js';
import { loadCustomFonts } from '../shared/customfonts.js';
import { paintBackdrop, LYRIC_BASE, backdropBlur } from '../shared/backdrop.js';
import { VizCanvas } from '../shared/viz.js';
import { analyzeArt, emptyTone } from '../shared/tone.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const wall = $('wall');
const bg = $('bg');
const bgCanvas = $('bg-canvas');
const bgx = bgCanvas.getContext('2d', { alpha: false });
const artImg = $('art-img');
const artPrev = $('art-prev');
const artVideo = $('viz-video-a');
const artVideoB = $('viz-video-b');
const artGlow = $('art-glow');
const artFrameEl = document.querySelector('.art-frame');
const clockTime = $('clock-time');
const clockDate = $('clock-date');
const host = $('host');
const lumenEl = $('lumen');

const viz = new VizCanvas($('viz-canvas'), {
  onfirst: () => {
    if (vizReady) {
      bg.classList.add('viz-live');
      bgDirty = true;
      snapshotSig = '';
      snapDue = true;
      if (!isLive) scheduleWall(0);
    }
  },
});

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
let artTone = emptyTone();
let artKey = '';
let artPending = '';
let artUrl = '';
let artMime = '';
let artReady = false;
let vizKey = '';
let vizUrl = '';
let vizMime = '';
let vizReady = false;
let vizEl = 'a';
let pendingVizUrl = '';
let vizHoldTimer = 0;
const TRANSITIONS = ['smooth', 'fade', 'slide', 'zoom', 'blur', 'flip', 'rise', 'none'];

function txName() {
  const v = settings?.transition;
  return TRANSITIONS.includes(v) ? v : 'smooth';
}

function txMs() {
  return Math.max(200, Math.min(2400, Number(settings?.transitionMs ?? 900) || 900));
}
let bgDirty = true;
let lastBgDraw = 0;
let lastFrameAt = 0;


function paletteNow() {
  if (!settings) return DEFAULT_PALETTE;
  const p = player;
  let pal;
  if (!p?.track) pal = paletteFor(settings, null);
  else {
    const cover = p?.coverPalette || null;
    const view = cover ? { ...(p || {}), coverPalette: cover } : p;
    pal = paletteFor(settings, view);
  }
  if (settings.matchCover !== false && artTone.accent) {
    pal = { ...pal, text: artTone.text || pal.text, highlight: artTone.accent };
  }
  return pal;
}

const DEFAULT_STYLE_CFG = { lines: 1, prev: 0.28, cur: 1, next: 0.48, align: 'center' };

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
  // Whole device pixels: an even width plus an integer left/top keeps the
  // lyric block and its centred lines on the pixel grid, so glyphs stay sharp.
  const vw = window.innerWidth || 1920;
  const vh = window.innerHeight || 1080;
  const lyricW = 2 * Math.round(vw * 0.47);
  root.style.setProperty('--lyric-w', `${lyricW}px`);
  root.style.setProperty('--lyric-x', `${Math.round((vw * (s.lyricX ?? 50)) / 100)}px`);
  root.style.setProperty('--lyric-y', `${Math.round((vh * (s.lyricY ?? 60.5)) / 100)}px`);
  root.style.setProperty('--mark-x', `${s.markX ?? 92}%`);
  root.style.setProperty('--mark-y', `${s.markY ?? 5}%`);
  root.style.setProperty('--clock-color', s.clockColor || '#ffffff');
  wall.dataset.blurType = s.blurType || 'frosted';
  const blurPct = Math.max(0, Math.min(100, Number(s.blurStrength ?? 60)));
  wall.style.setProperty('--bg-blur', `${(blurPct * 0.30).toFixed(2)}px`);
  bg.dataset.blurType = s.blurType || 'frosted';
  wall.classList.toggle('clock-hidden', s.showClock === false);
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
  applyVizLook();
  applyLumen();
  applyStyleVars(host, styleCfgFor(settings?.style || 'liner'));
  if (mount) applyVars(host, palette, fontStackFor(settings), settings.size ?? 1);
}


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
  const dt = lumenLastAt ? Math.min(0.1, (now - lumenLastAt) / 1000) : 0.033;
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


function updateClock() {
  const d = new Date();
  const h = d.getHours() % 12 || 12;
  const m = String(d.getMinutes()).padStart(2, '0');
  const time = `${h}:${m}`;
  if (clockTime.textContent === time) return;
  clockTime.textContent = time;
  clockDate.textContent = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function clockNow(now) {
  if (!player || !player.track) return 0;
  let t = playerBase + (playing ? now - playerAt : 0);
  const dur = player.durationMs || player.track.durationMs || 0;
  if (dur > 0) t = player.demo ? t % dur : Math.min(t, dur);
  return Math.max(0, t);
}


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

  }
}


function stopVideo(v) {
  if (!v) return;
  v.onloadeddata = null;
  v.onerror = null;
  try {
    v.pause();
  } catch (err) {
  }
  v.removeAttribute('src');
  try {
    v.load?.();
  } catch (err) {
  }
}

function activeViz() {
  return vizEl === 'b' ? artVideoB : artVideo;
}

function otherViz() {
  return vizEl === 'b' ? artVideo : artVideoB;
}

function resetVizEl(v) {
  v?.classList.remove('is-on');
  stopVideo(v);
}

let artTxTimer = 0;
function playArtTransition(name, ms) {
  if (!artFrameEl) return;
  artFrameEl.style.setProperty('--tx-ms', `${ms}ms`);
  artFrameEl.classList.remove(...TRANSITIONS.map((t) => `tx-${t}`), 'tx-run');
  clearTimeout(artTxTimer);
  if (name === 'none') {
    artFrameEl.classList.remove('has-old');
    artPrev.removeAttribute('src');
    return;
  }
  void artFrameEl.offsetWidth;
  artFrameEl.classList.add(`tx-${name}`, 'tx-run');
  artTxTimer = setTimeout(() => {
    artFrameEl.classList.remove(`tx-${name}`, 'tx-run', 'has-old');
    artPrev.removeAttribute('src');
  }, ms + 80);
}

function clearCover() {
  clearTimeout(artTxTimer);
  artUrl = '';
  artMime = '';
  artReady = false;
  artImg.removeAttribute('src');
  artPrev.removeAttribute('src');
  artGlow.removeAttribute('src');
  artFrameEl?.classList.remove('has-old', 'tx-run', ...TRANSITIONS.map((t) => `tx-${t}`));
  wall.classList.remove('art-ready');
  bg.classList.remove('art-ready');
  artTone = emptyTone();
  bgDirty = true;
  snapshotSig = '';
}

function clearViz() {
  clearTimeout(vizHoldTimer);
  vizHoldTimer = 0;
  artVideo?.classList.remove('is-on');
  artVideoB?.classList.remove('is-on');
  vizKey = '';
  vizUrl = '';
  vizMime = '';
  vizReady = false;
  vizEl = 'a';
  pendingVizUrl = '';
  viz.clear();
  wall.classList.remove('video-art');
  artFrameEl?.classList.remove('is-video');
  bg.classList.remove('viz-live', 'video-live');
  bgDirty = true;
  // Let the clip fade out under the backdrop that fades back in, then drop it.
  setTimeout(() => {
    if (!vizReady) {
      resetVizEl(artVideo);
      resetVizEl(artVideoB);
    }
  }, 480);
  refreshWallState();
}

function syncWallVideo() {
  const shouldPlay = playing && !document.hidden;
  const v = activeViz();
  if (vizReady && v) {
    if (shouldPlay) {
      v.muted = true;
      if (v.paused) v.play?.().catch(() => {});
    } else if (!v.paused) {
      try {
        v.pause();
      } catch (err) {
      }
    }
  }
}

function setCover(key, url, mime, animated) {
  if (key) artKey = key;
  if (!url) {
    clearCover();
    return;
  }
  if (url === artUrl && artReady) return;
  const oldUrl = artReady ? artUrl : '';
  artUrl = url;
  artMime = mime || '';
  artReady = false;
  const showPrev = !!oldUrl && oldUrl !== url && !!artFrameEl;
  if (showPrev) {
    clearTimeout(artTxTimer);
    artFrameEl.classList.remove('has-old', 'tx-run', ...TRANSITIONS.map((t) => `tx-${t}`));
    artPrev.src = oldUrl;
    void artFrameEl.offsetWidth;
    artFrameEl.classList.add('has-old');
  }
  const probe = new Image();
  probe.onload = () => {
    if (url !== artUrl) return;
    artImg.onload = () => {
      if (url !== artUrl) return;
      bgDirty = true;
      if (!isLive) scheduleWall(0);
    };
    artImg.src = url;
    artReady = true;
    artTone = analyzeArt(probe) || emptyTone();
    bgDirty = true;
    wall.classList.add('art-ready');
    bg.classList.add('art-ready');
    snapshotSig = '';
    snapDue = true;
    playArtTransition(txName(), txMs());
    refreshWallState();
    applyPalette();
    if (!isLive) scheduleWall(0);
  };
  probe.onerror = () => {
    if (url === artUrl) {
      artUrl = '';
      artReady = false;
    }
  };
  probe.src = url;
  void animated;
}

// Keep the previous clip on screen while the new track's clip check is still
// on its way. A checked event with no clip clears it at once.
function fadeOldViz(key) {
  clearTimeout(vizHoldTimer);
  vizHoldTimer = setTimeout(() => {
    if (vizKey && vizKey !== key && !pendingVizUrl) clearViz();
  }, 30000);
}

// Blur and colour are baked into the 128x72 visualiser canvas (shared/viz.js).
// The decode-only videos stay 2x2 px: nothing big is ever filtered by CSS.
function applyVizLook() {
  viz.configure(settings);
}

window.addEventListener('resize', () => {
  applyVizLook();
  bgDirty = true;
});

function setViz(key, mime, url) {
  if (!key) return;
  if (!url || !/^video\//i.test(mime || '')) {
    if (vizUrl || pendingVizUrl || vizReady) clearViz();
    return;
  }
  if (url === vizUrl && vizReady) return;
  if (url === pendingVizUrl) return;
  clearTimeout(vizHoldTimer);
  vizHoldTimer = 0;
  pendingVizUrl = url;
  // Load into the idle element while the current clip keeps playing.
  const target = vizReady ? otherViz() : activeViz();
  target.classList.remove('is-on');
  target.onloadeddata = null;
  target.onerror = null;
  try {
    target.pause();
  } catch (err) {
  }
  target.onloadeddata = () => {
    if (pendingVizUrl !== url) return;
    target.onloadeddata = null;
    target.onerror = null;
    const from = vizReady && activeViz() !== target ? activeViz() : null;
    vizEl = target === artVideoB ? 'b' : 'a';
    vizKey = key;
    vizUrl = url;
    vizMime = mime || '';
    vizReady = true;
    pendingVizUrl = '';
    target.muted = true;
    try {
      target.currentTime = 0;
    } catch (err) {
    }
    // Blur and colour live in the canvas renderer; the canvas keeps the last
    // frame as a short crossfade so the clip switch never flashes.
    if (from && from !== target) from.after(target);
    viz.configure(settings);
    viz.attach(target);
    target.classList.add('is-on');
    if (playing && !document.hidden) target.play?.().catch(() => {});
    if (viz.hasFrame) bg.classList.add('viz-live');
    bgDirty = true;
    if (from && from !== target) {
      setTimeout(() => {
        if (vizEl !== (from === artVideoB ? 'b' : 'a')) resetVizEl(from);
      }, 480);
    }
    snapshotSig = '';
    snapDue = true;
    refreshWallState();
    applyPalette();
    if (!isLive) scheduleWall(0);
  };
  target.onerror = () => {
    if (pendingVizUrl !== url) return;
    // A public CDN that drops its CORS header still plays, just without the
    // colour grade and the lock screen snapshot.
    if (target.hasAttribute('crossorigin')) {
      target.removeAttribute('crossorigin');
      target.__noCors = true;
      target.src = url;
      try {
        target.load?.();
      } catch (err) {
      }
      return;
    }
    pendingVizUrl = '';
  };
  target.__noCors = false;
  target.crossOrigin = 'anonymous';
  target.src = url;
  try {
    target.load?.();
  } catch (err) {
  }
  refreshWallState();
}

function clearArt() {
  artKey = '';
  artPending = '';
  clearCover();
  clearViz();
  snapshotSig = '';
  bgDirty = true;
  refreshWallState();
  applyPalette();
}

let artReq = 0;
async function ensureArt() {
  const key = player?.trackKey || '';
  if (!key) {
    if (artKey) clearArt();
    return;
  }
  if (key === artKey || key === artPending) return;
  artPending = key;
  const req = ++artReq;
  const a = await artworkFor(key, player.track).catch(() => null);
  if (req !== artReq || artPending !== key) return;
  if (player?.trackKey !== key) return;
  if (a && (a.url || a.vizUrl)) {
    artPending = '';
    setCover(key, a.url || '', a.mime || '', !!a.animated);
    if (a.vizUrl) setViz(key, a.vizMime || '', a.vizUrl);
    else if (a.vizChecked) {
      if (vizKey && vizKey !== key && !pendingVizUrl) clearViz();
    } else if (vizKey && vizKey !== key && !pendingVizUrl) fadeOldViz(key);
  }

}


const BACKDROP_SIZE = { '720p': [320, 180], '1080p': [480, 270], '1440p': [640, 360] };
const SNAP_SIZE = { '720p': [1280, 720], '1080p': [1920, 1080], '1440p': [2560, 1440] };
let BG_W = 480;
let BG_H = 270;
bgCanvas.width = BG_W;
bgCanvas.height = BG_H;
let wallVizFrame = true;

function usageLayers() {
  return settings?.usageMode === 'eco' ? 2 : 3;
}

function fpsTarget() {
  return Math.min(120, Math.max(24, Number(settings?.fps) || 60));
}

function applyWallBackdropSize() {
  const [w, h] = BACKDROP_SIZE[settings?.renderQuality] || BACKDROP_SIZE['1080p'];
  if (bgCanvas.width === w && bgCanvas.height === h) return;
  BG_W = w;
  BG_H = h;
  bgCanvas.width = w;
  bgCanvas.height = h;
  bgDirty = true;
}

function videoLive() {
  return !!(vizReady && viz.hasFrame);
}

function backdropSource() {
  if (artReady && artImg.naturalWidth) return artImg;
  return null;
}

function drawBackdrop(t) {
  paintBackdrop(bgx, BG_W, BG_H, t, backdropSource(), backdropBlur(settings, BG_W / 480), usageLayers());
}


function baseFor() {
  return parseFloat(LYRIC_BASE);
}

function pointer() {
  const c = player?.cursor;
  if (!c) return null;
  return { x: c.x - (window.screenX || 0), y: c.y - (window.screenY || 0) };
}

let lyricTxTimer = 0;

function playLyricTx(name, ms) {
  if (!host) return;
  document.querySelectorAll('.lyrics-ghost').forEach((n) => n.remove());
  if (name !== 'none' && host.childElementCount) {
    const ghost = host.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.classList.add('lyrics-ghost');
    ghost.classList.remove(...TRANSITIONS.map((t) => `tx-${t}`));
    ghost.style.setProperty('--tx-ms', `${ms}ms`);
    host.parentElement?.appendChild(ghost);
    setTimeout(() => ghost.remove(), ms + 80);
  }
  host.style.setProperty('--tx-ms', `${ms}ms`);
  host.classList.remove(...TRANSITIONS.map((t) => `tx-${t}`));
  clearTimeout(lyricTxTimer);
  if (name !== 'none') {
    void host.offsetWidth;
    host.classList.add(`tx-${name}`);
    lyricTxTimer = setTimeout(() => host.classList.remove(...TRANSITIONS.map((t) => `tx-${t}`)), ms + 80);
  }
}

function ensureMount(force = false, animate = false) {
  styleId = settings?.style || 'liner';
  const base = baseFor();
  const cfg = styleCfgFor(styleId);
  const key = `${styleId}|${lyricsKey}|${base}|${settings?.font}|${settings?.size}|${settings?.highlightFx || 'sweep'}|${JSON.stringify(cfg)}`;
  if (!force && key === mountKey && mount) return;
  mountKey = key;
  if (animate) playLyricTx(txName(), txMs());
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
    highlightFx: settings?.highlightFx || 'sweep',
    paletteNow,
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
      .then(() => {
        customFontPending = false;
        if (settings && settings.font === fontId) {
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
      ? JSON.stringify([v.blurStrength, v.blurType, v.clockX, v.clockY, v.showClock, v.artX, v.artY, v.artSize, v.lyricX, v.lyricY, v.markX, v.markY, v.clockColor])
      : '';
  const prevLook = lookOf(settings);
  const prevQuality = settings?.renderQuality;
  settings = { ...next };
  applyWallBackdropSize();
  bgDirty = true;
  applyVizLook();
  if (prevQuality !== settings.renderQuality) {
    snapshotSig = '';
    snapDue = true;
  }
  root.style.setProperty('--tx-ms', `${txMs()}ms`);
  applyPlacement();
  if (prevStyle !== settings.style || prevLook !== lookOf(settings)) {
    snapshotSig = '';
    snapDue = true;
    if (!isLive) scheduleWall(0);
  }
  applyPalette();
  ensureMount();
  refreshWallState();
}

function applyPlayer(p) {
  if (!p) return;
  if ((player?.trackKey || '') !== (p.trackKey || '')) {
    // New song: never keep the last cover's colour while the new art loads.
    artTone = emptyTone();
    clearTimeout(vizHoldTimer);
    vizHoldTimer = 0;
  }
  player = p;
  playerAt = performance.now();
  playerBase = p.positionMs || 0;
  playing = !!p.playing;
  const raw = p.lyrics;
  const stateOk = (p.lyricsState === 'word' || p.lyricsState === 'line') && raw && p.track;
  if (stateOk) {
    const lk = `${p.trackKey}|${p.track.title}|${raw.wordSynced ? 'w' : 'l'}|${raw.lines.length}|${raw.lines[0]?.startMs ?? 0}`;
    if (lk !== lyricsKey) {
      lyricsKey = lk;
      lyrics = prepareLyrics(raw);
      snapshotSig = '';
      buildLumenWords();
      applyPalette();
      ensureMount(false, true);
    } else {
      lyrics = prepareLyrics(raw);
    }
  } else if (!p.track || p.lyricsState === 'none' || p.lyricsState === 'idle') {


    if (lyricsKey) {
      lyricsKey = '';
      lyrics = null;
      snapshotSig = '';
      buildLumenWords();
      applyPalette();
      ensureMount();
    }
  }
  if (!playing) resetLumenPulse();
  syncWallVideo();
  ensureArt();
  applyPalette();
  refreshWallState();
  bgDirty = true;
  if (!isLive) scheduleWall(0);
}

function applyTick(tk) {
  if (!tk || !player || tk.trackKey !== player.trackKey) return;
  const wasPlaying = playing;
  const moved = Math.abs((tk.positionMs || 0) - playerBase) > 400;
  playerBase = tk.positionMs || 0;
  playing = !!tk.playing;
  playerAt = performance.now();
  if (tk.cursor) player.cursor = tk.cursor;
  if (tk.durationMs) {
    player.durationMs = tk.durationMs;
    if (player.track) player.track.durationMs = tk.durationMs;
  }
  if (!playing) {
    resetLumenPulse();
    if (moved || wasPlaying) bgDirty = true;
  }
  syncWallVideo();
  if (!isLive && (moved || wasPlaying !== playing)) scheduleWall(0);
}


function drawSnapshotCanvas(src) {
    const snap = drawSnapshotCanvas.c || (drawSnapshotCanvas.c = document.createElement('canvas'));
  const [W, H] = SNAP_SIZE[settings?.renderQuality] || SNAP_SIZE['1080p'];
  if (snap.width !== W) snap.width = W;
  if (snap.height !== H) snap.height = H;
  const c = snap.getContext('2d');
  c.filter = 'none';

  c.globalAlpha = 1;
  c.fillStyle = '#081120';
  c.fillRect(0, 0, W, H);
  if (!src) return '';
  const base = drawSnapshotCanvas.base || (drawSnapshotCanvas.base = document.createElement('canvas'));
  base.width = 480;
  base.height = 270;
  const bctx = base.getContext('2d', { alpha: false });

  paintBackdrop(bctx, 480, 270, 1.5, src === 'viz' ? null : src, backdropBlur(settings), 3);
  if (src === 'viz') {
    // The 128x72 visualiser canvas already holds the blurred, graded frame.
    bctx.imageSmoothingEnabled = true;
    bctx.imageSmoothingQuality = 'high';
    bctx.drawImage(viz.canvas, 0, 0, 480, 270);
  }
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(base, 0, 0, W, H);

  const vig = c.createRadialGradient(W / 2, H * 0.46, H * 0.42, W / 2, H * 0.46, W * 0.78);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.3)');
  c.fillStyle = vig;
  c.fillRect(0, 0, W, H);
  return snap.toDataURL('image/jpeg', 0.9);
}

function snapshotSource() {
  // Same backdrop as on screen: the blurred visualiser frame when a clip is
  // live, otherwise the blurred cover art.
  if (vizReady && viz.hasFrame && !viz.tainted) return 'viz';
  if (artReady && artImg.naturalWidth) return artImg;
  return null;
}

function maybeSnapshot() {
  if (!settings || settings.wallpaper === false) {
    snapDue = false;
    return;
  }
  const src = snapshotSource();
  if (!src) {
    snapDue = false;
    return;
  }
  const pal = palette || DEFAULT_PALETTE;


  const sig = `${artKey}|${artUrl ? 1 : 0}|${artReady ? 1 : 0}|${src === 'viz' ? `v|${vizKey}|${viz.hasFrame ? 1 : 0}` : 'c'}|${settings.renderQuality || '1080p'}|${JSON.stringify([
    settings.blurStrength ?? 60,
    settings.blurType || 'gaussian',
  ])}|${pal.highlight || ''}|${pal.secondary || ''}`;
  if (sig === snapshotSig) {
    snapDue = false;
    return;
  }
  const now = performance.now();
  const wait = Math.max(0, 1200 - (now - lastSnapAt));
  if (snapBusy || wait > 0) {
    snapDue = true;
    return;
  }
  snapDue = false;
  snapshotSig = sig;
  lastSnapAt = now;
  snapBusy = true;
  let url = '';
  try {
    url = drawSnapshotCanvas(src);
  } catch (err) {
    console.error('snapshot draw failed', err);
  }
  if (!url) {
    snapBusy = false;
    snapshotSig = '';
    return;
  }
  invoke('push_snapshot', { png: url })
    .catch((err) => {
      console.error('push_snapshot failed', err);
      snapshotSig = '';
    })
    .finally(() => {
      snapBusy = false;
    });
}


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


function isLiveNow() {
  return !!(player?.track && playing);
}

let lastWallRender = 0;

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
    if (!live) resetLumenPulse();
    lastWallRender = 0;
  }
  if (live) {
    const gap = 1000 / fpsTarget();
    if (lastWallRender && now - lastWallRender < gap - 1.5) {
      scheduleWall(0);
      return;
    }
    lastWallRender = now;
  }
  const t = clockNow(now);
  const tt = t + (player?.shiftSecs || 0) * 1000;
  if (live) {
    const elapsed = lastFrameAt ? now - lastFrameAt : 16;
    lastFrameAt = now;
    if (!videoLive() && (!lastBgDraw || now - lastBgDraw >= 66)) {
      lastBgDraw = now;
      drawBackdrop(now / 1000);
    }
    bgDirty = false;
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
    lastLine = li;
    void elapsed;
  } else if (bgDirty) {
    bgDirty = false;
    lastBgDraw = now;
    lastFrameAt = now;
    if (!videoLive()) drawBackdrop(now / 1000);

    if (mount && lyrics && lyrics.lines.length) {
      try {
        mount.update(tt);
      } catch (err) {
        console.error('style update failed', err);
      }
    }
  }
  if (snapDue) maybeSnapshot();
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
    if (player?.trackKey && a.key !== player.trackKey) return;
    rememberArt(a.key, a);
    artPending = '';
    setCover(a.key, a.dataUrl || a.url || '', a.mime || '', !!a.animated);
    if (a.visualiserUrl) setViz(a.key, a.visualiserMime || 'video/mp4', a.visualiserUrl);
    else if (a.visualiserChecked && vizKey && vizKey !== a.key && !pendingVizUrl) clearViz();
    else if (!a.visualiserChecked && vizKey && vizKey !== a.key && !pendingVizUrl) fadeOldViz(a.key);
    if (!isLive) scheduleWall(0);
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
  applyPlacement();
  ensureMount(true);
  snapshotSig = '';
  snapDue = true;
  scheduleWall(0);
});

init().catch((err) => console.error('wallpaper init failed', err));
