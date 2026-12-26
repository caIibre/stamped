import { invoke, on, isTauri, DISCORD_URL } from '../shared/bridge.js';
import { FONTS, FAMILY_LABELS, HIGHLIGHT_FX, styleById, avStyles, MOTIONS, setCustomFonts } from '../shared/catalog.js';
import { prepareLyrics, esc, applyVars, paletteFor, fontStackFor, loadPreview, lineAt } from '../shared/lyrics.js';
import { mountStyle } from '../styles/index.js';
import { artworkFor, DEFAULT_PALETTE, rememberArt } from '../shared/art.js';
import { paintBackdrop, LYRIC_BASE, backdropBlur } from '../shared/backdrop.js';
import { VizCanvas } from '../shared/viz.js';
import { loadCustomFonts, toFontEntry, registerCustomFont } from '../shared/customfonts.js';
import { d2Icon } from '../shared/d2icons.js';
import { analyzeArt, emptyTone, inkFor } from '../shared/tone.js';
import { wireChrome, setTip } from '../shared/chrome.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const ico = (body) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const I_CLOSE = ico('<path d="M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6"/>');
const I_CHECK = ico('<path d="M5 12.7l4.5 4.5L19 7.6"/>');
const I_PIN_OUTLINE = ico('<path d="M9.3 4.6h5.4l-.8 5 2.9 3.1v1.5H7.2v-1.5l2.9-3.1-.8-5z"/><path d="M12 14.2v5.2"/>');
const I_PIN = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8.9 3.7h6.2c.4 0 .7.4.6.8l-.9 4.7 2.8 3c.3.3.5.7.5 1.1v.8c0 .6-.5 1.1-1.1 1.1h-4.3v4.6a.7.7 0 0 1-1.4 0v-4.6H7c-.6 0-1.1-.5-1.1-1.1v-.8c0-.4.2-.8.5-1.1l2.8-3-.9-4.7c-.1-.4.2-.8.6-.8z"/></svg>';
const I_GRID = ico('<rect x="4" y="4" width="6.4" height="6.4" rx="1.9"/><rect x="13.6" y="4" width="6.4" height="6.4" rx="1.9"/><rect x="4" y="13.6" width="6.4" height="6.4" rx="1.9"/><rect x="13.6" y="13.6" width="6.4" height="6.4" rx="1.9"/>');
const I_LEFT = ico('<path d="M14.8 6 8.8 12l6 6"/>');
const I_RIGHT = ico('<path d="M9.2 6l6 6-6 6"/>');
const I_SUN = ico('<circle cx="12" cy="12" r="3.5"/><path d="M12 3.2v2.1M12 18.7v2.1M3.2 12h2.1M18.7 12h2.1M5.7 5.7l1.5 1.5M16.8 16.8l1.5 1.5M18.3 5.7l-1.5 1.5M7.2 16.8l-1.5 1.5"/>');
const I_TEXT = ico('<path d="M5 7h14M12 7v11M8.6 18h6.8"/>');
const I_FONT = ico('<path d="M5.6 18.2 10 5.8h1.2l4.4 12.4M7.3 14h6.2"/>');
const I_DROP = ico('<path d="M12 3.6c3.6 4 5.6 6.6 5.6 9.3a5.6 5.6 0 0 1-11.2 0c0-2.7 2-5.3 5.6-9.3z"/>');
const I_MOVE = ico('<path d="M12 3.8v16.4M3.8 12h16.4M9.3 6.5 12 3.8l2.7 2.7M9.3 17.5 12 20.2l2.7-2.7M6.5 9.3 3.8 12l2.7 2.7M17.5 9.3 20.2 12l-2.7 2.7"/>');
const I_MONITOR = ico('<rect x="3.6" y="4.6" width="16.8" height="11.4" rx="2.4"/><path d="M9 19.4h6M12 16v3.4"/>');
const I_STATS = ico('<path d="M6 19v-5.5M11 19V7.5M16 19v-8M20.5 19V4.8"/>');
const I_BOLT = ico('<path d="M13.2 3.4 5.8 13.2h5.1l-.7 7.4 7.9-10.2h-5.3z"/>');
const I_MIC = ico('<rect x="9.2" y="3.3" width="5.6" height="10.2" rx="2.8"/><path d="M6 11.4a6 6 0 0 0 12 0M12 17.4v3.2M9 20.6h6"/>');
const I_FRAME = ico('<rect x="3.6" y="5" width="16.8" height="14" rx="2.8"/><path d="M10.2 9.4l4.6 2.6-4.6 2.6z"/>');
const I_SPIRAL = ico('<path d="M12 12a1.4 1.4 0 1 1 1.4 1.4A3 3 0 0 1 10.4 10a4.6 4.6 0 0 1 4.6-4.6A6.2 6.2 0 0 1 21 11.6a7.8 7.8 0 0 1-7.8 7.8A9.2 9.2 0 0 1 4 10.2"/>');
const I_PHONE = ico('<rect x="7.2" y="3.2" width="9.6" height="17.6" rx="2.6"/><path d="M10.8 17.8h2.4"/>');
const FAMILY_ICONS = {
  all: d2Icon('widget-2-bold-duotone'),
  kinetic: d2Icon('bolt-duotone-rounded'),
  sing: d2Icon('mic-01-duotone-rounded'),
  scenes: d2Icon('clapperboard-duotone-rounded'),
  magnetic: d2Icon('flower-duotone-rounded'),
  native: d2Icon('smartphone-duotone-rounded'),
};
const CHECK = I_CHECK;
const TRANSITIONS = ['smooth', 'fade', 'slide', 'zoom', 'blur', 'flip', 'rise', 'none'];
const TRANSITION_CHIPS = [
  ['smooth', 'Smooth'],
  ['fade', 'Fade'],
  ['slide', 'Slide'],
  ['zoom', 'Zoom'],
  ['blur', 'Blur'],
  ['flip', 'Flip'],
  ['rise', 'Rise'],
  ['none', 'Off'],
];
function txName() {
  const v = S.settings?.transition;
  return TRANSITIONS.includes(v) ? v : 'smooth';
}
function txMs() {
  return Math.max(200, Math.min(2400, Number(S.settings?.transitionMs ?? 900) || 900));
}
const SPOTIFY = '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><mask id="sp-badge"><rect x="1" y="1" width="22" height="22" rx="6.5" fill="#fff"/><g fill="none" stroke="#000" stroke-width="2" stroke-linecap="round"><path d="M7 9.3c3.4-1 7.1-.7 10.2 1.2"/><path d="M7.7 12.5c2.8-.8 5.8-.5 8.3 1.1"/><path d="M8.4 15.5c2.2-.6 4.5-.4 6.5.9"/></g></mask></defs><rect x="1" y="1" width="22" height="22" rx="6.5" fill="currentColor" mask="url(#sp-badge)"/></svg>';
const APPLE_MUSIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><mask id="am-badge"><rect x="1" y="1" width="22" height="22" rx="6.5" fill="#fff"/><path d="M10.6 16.4V8.3l6.2-1.4v7.9" fill="none" stroke="#000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8.6" cy="16.6" r="2.1" fill="#000"/><circle cx="14.8" cy="15" r="2.1" fill="#000"/></mask></defs><rect x="1" y="1" width="22" height="22" rx="6.5" fill="currentColor" mask="url(#am-badge)"/></svg>';
const LINER = '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><mask id="ln-badge"><rect x="1" y="1" width="22" height="22" rx="6.5" fill="#fff"/><path transform="translate(5.25 6.75) scale(0.3)" d="M4 0C1.79086 0 0 1.79086 0 4V27.2081C0 30.2751 3.30951 32.201 5.97608 30.6859L13.9629 26.1478C16.6295 24.6327 19.939 26.5587 19.939 29.6256V31C19.939 33.2091 21.7298 35 23.939 35H41C43.2091 35 45 33.2091 45 31V27.5586C45 25.3494 43.2091 23.5586 41 23.5586H35.2783C33.0691 23.5586 31.2783 21.7677 31.2783 19.5586V10.0519C31.2783 6.98497 27.9688 5.05899 25.3022 6.57411L17.3153 11.1121C14.6488 12.6273 11.3393 10.7013 11.3393 7.63433V4C11.3393 1.79086 9.54843 0 7.33929 0H4Z" fill="#000"/></mask></defs><rect x="1" y="1" width="22" height="22" rx="6.5" fill="currentColor" mask="url(#ln-badge)"/></svg>';
const DISCORD = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.6 5.6A17 17 0 0 0 15.4 4.3l-.5 1a15.8 15.8 0 0 0-5.8 0l-.5-1A17 17 0 0 0 4.4 5.6 17.6 17.6 0 0 0 1.5 17.4a17.2 17.2 0 0 0 5.2 2.6l1.1-1.8a10 10 0 0 1-1.7-.8l.4-.3a12.2 12.2 0 0 0 11 0l.4.3c-.5.3-1.1.6-1.7.8l1.1 1.8a17.2 17.2 0 0 0 5.2-2.6 17.6 17.6 0 0 0-2.9-11.8zM8.8 15.2c-1 0-1.7-.9-1.7-1.9s.8-1.9 1.7-1.9 1.8.9 1.7 1.9c0 1-.8 1.9-1.7 1.9zm6.4 0c-1 0-1.7-.9-1.7-1.9s.8-1.9 1.7-1.9 1.8.9 1.7 1.9c0 1-.7 1.9-1.7 1.9z"/></svg>';

function nudgeIcon(forward) {
  return `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><g style="transform:scaleX(${forward ? 1 : -1});transform-origin:center"><path d="M16 5.4a10.6 10.6 0 1 1-10.1 7.2"/><path d="M5.6 5.8v6.8h6.8"/></g><text x="16" y="20.4" text-anchor="middle" font-size="10.5" font-weight="700" fill="currentColor" stroke="none" font-family="Figtree, sans-serif">1</text></svg>`;
}

const S = {
  platform: 'windows',
  settings: null,
  player: null,
  displays: [],
  previewData: null,
  previewAt: 0,
  demoMode: false,
  liveAt: 0,
  everLive: false,
  playerLyrics: null,
  lyricsKey: '',
  playerAt: 0,
  playerBase: 0,
  focused: true,
  panel: null,
  popover: null,
  previewMount: null,
  previewStyleId: '',
  previewKey: '',
  tiles: [],
  tileHover: null,
  tilesReady: false,
  tileEls: new Map(),
  panelKeys: {},
  playerPanelKey: '',
  art: { key: '', pendingKey: '', url: '', mime: '', coverReady: false, animated: false, vizKey: '', vizUrl: '', vizMime: '', vizReady: false, pendingVizUrl: '', vizEl: 'a', vizHold: 0 },
  installed: { spotify: false, apple: false, liner: false },
  holdT: 0,
  hudDirty: true,
  vizFrame: true,
  stats: { frames: 0, draws: 0, work: 0, fps: 0, frameMs: 0, gpu: 0, drawsSec: 0, cpu: 0, ram: 0, at: 0, lastPoll: 0, polling: false },
  motionLayer: null,
  motionLine: -1,
  filter: 'all',
  discordUrl: DISCORD_URL,
  fallbackArt: null,
  bgDirty: true,
  customFonts: [],
  fontNote: '',
  fontNoteErr: false,
  fontUrlDraft: '',
};


function playerTime(now) {
  const p = S.player;
  if (S.demoMode || !p || !p.track) return previewTime(now);


  if (p.lyricsState === 'searching') return Math.max(0, S.holdT) + (p.shiftSecs || 0) * 1000;
  let t = S.playerBase + (p.playing ? now - S.playerAt : 0);
  const dur = p.durationMs || p.track.durationMs || 0;
  if (dur > 0) t = Math.min(t, dur);
  return Math.max(0, t) + (p.shiftSecs || 0) * 1000;
}


function previewTime(now) {
  const dur = S.previewData?.durationMs || 51000;
  return Math.max(0, (now - S.previewAt) % dur);
}

function lyricsKeyOf(p) {
  if (!p || !p.lyrics || !p.track) return '';
  if (p.lyricsState !== 'word' && p.lyricsState !== 'line') return '';
  const l = p.lyrics;
  return `${p.lyricsState}|${p.track.title}|${l.wordSynced ? 'w' : 'l'}|${l.lines.length}|${l.lines[0]?.startMs ?? 0}`;
}

function usesPlayer() {
  if (S.demoMode) return false;
  const p = S.player;
  if (!p || !p.track) return false;
  if (lyricsKeyOf(p)) return true;

  return p.lyricsState === 'searching' && !!S.playerLyrics;
}

const EMPTY_LYRICS = { wordSynced: false, lines: [] };
const PREVIEW_ART = new URL('../../assets/preview.png', import.meta.url).href;


function previewLyrics() {
  return usesPlayer() ? S.playerLyrics : S.previewData;
}

function previewing() {
  return !!S.demoMode && !!S.previewData;
}


function syncAway() {
  const app = $('#app');
  if (!app) return;
  const live = !!S.player?.track && S.player.playing;
  app.classList.toggle('is-away', !S.focused && !live);
}

function refreshStageState() {
  const app = $('#app');
  if (!app) return;
  const hasTrack = !!S.player?.track && !S.demoMode;
  const hasLyrics = usesPlayer();
  const preview = previewing();

  app.classList.toggle('is-idle', !hasTrack && !preview);
  app.classList.toggle('is-preview', preview);
  const stage = $('#stage');
  stage.classList.toggle('has-track', hasTrack || preview);
  stage.classList.toggle('no-lyrics', hasTrack && !hasLyrics);
  stage.classList.toggle('has-lyrics', hasLyrics || preview);
  syncAway();
}


function paletteNow() {
  if (!S.settings) return DEFAULT_PALETTE;
  const p = S.player;
  let pal;
  if (S.demoMode || !p?.track) pal = paletteFor(S.settings, null);
  else {
    const cover = p.coverPalette || null;
    const view = cover ? { ...(p || {}), coverPalette: cover } : p;
    pal = paletteFor(S.settings, view);
  }
  if (S.settings.matchCover !== false && artTone.accent) {
    pal = { ...pal, text: artTone.text || pal.text, highlight: artTone.accent };
  }
  return pal;
}

function mixHex(a, b, t) {
  const m = (hex) => {
    const r = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!r) return null;
    const n = parseInt(r[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const ca = m(a);
  const cb = m(b);
  if (!ca || !cb) return b;
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

function updateBackground() {
  const app = $('#app');
  const pal = paletteNow();
  app.style.setProperty('--hl', pal.highlight || '#f5a68f');
  const s = S.settings || {};
  const bgEl = document.querySelector('.bg');
  const blurPct = Math.max(0, Math.min(100, Number(s.blurStrength ?? 60)));
  app.style.setProperty('--blur-amount', `${(blurPct * 0.7).toFixed(2)}px`);
  app.style.setProperty('--bg-blur', `${(blurPct * 0.30).toFixed(2)}px`);
  app.style.setProperty('--art-x', `${Number(s.artX ?? 50)}%`);
  app.style.setProperty('--art-y', `${Number(s.artY ?? 36)}%`);
  app.style.setProperty('--art-scale', String(Number(s.artSize ?? 1)));
  if (bgEl) bgEl.dataset.blurType = s.blurType || 'frosted';
  applyVizLook();
  S.bgDirty = true;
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
  let sat = 0;
  let l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    sat = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  h = (h + deg / 360 + 1) % 1;
  sat = Math.min(1, sat * satMul + 0.12);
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
  if (sat === 0) r = g = b = l;
  else {
    q2 = l < 0.5 ? l * (1 + sat) : l + sat - l * sat;
    const p2 = 2 * l - q2;
    r = hue2(p2, q2, h + 1 / 3);
    g = hue2(p2, q2, h);
    b = hue2(p2, q2, h - 1 / 3);
  }
  const to = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}


let artTone = { dominant: '', vibrant: '', accent: '', text: '' };

const artImg = $('#art-img');
const artPrev = $('#art-prev');
const artVideo = $('#viz-video-a');
const artVideoB = $('#viz-video-b');
const artGlow = $('#art-glow');
const artFrameEl = $('.art-frame');
const bg = $('.bg');
const bgCanvas = $('#bg-canvas');
const bgx = bgCanvas.getContext('2d', { alpha: false });
const BACKDROP_SIZE = { '720p': [320, 180], '1080p': [480, 270], '1440p': [640, 360] };
let BG_W = 480;
let BG_H = 270;
bgCanvas.width = BG_W;
bgCanvas.height = BG_H;

const viz = new VizCanvas($('#viz-canvas'), {
  onfirst: () => {
    if (S.art.vizReady) {
      bg?.classList.add('viz-live');
      S.bgDirty = true;
      S.hudDirty = true;
    }
  },
});

function usageLayers() {
  return S.settings?.usageMode === 'eco' ? 2 : 3;
}

function fpsTarget() {
  return Math.min(120, Math.max(24, Number(S.settings?.fps) || 60));
}

function applyBackdropSize() {
  const [w, h] = BACKDROP_SIZE[S.settings?.renderQuality] || BACKDROP_SIZE['1080p'];
  if (bgCanvas.width === w && bgCanvas.height === h) return;
  BG_W = w;
  BG_H = h;
  bgCanvas.width = w;
  bgCanvas.height = h;
  S.bgDirty = true;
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
  return S.art.vizEl === 'b' ? artVideoB : artVideo;
}

function otherViz() {
  return S.art.vizEl === 'b' ? artVideo : artVideoB;
}

function resetVizEl(v) {
  v?.classList.remove('is-on');
  stopVideo(v);
}

let artTxTimer = 0;
function playArtTransition(name, ms, hadOld) {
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
  void hadOld;
}

function clearCover() {
  clearTimeout(artTxTimer);
  S.art.url = '';
  S.art.mime = '';
  S.art.animated = false;
  S.art.coverReady = false;
  artTone = { dominant: '', vibrant: '', accent: '' };
  artImg.onload = null;
  artImg.onerror = null;
  artImg.removeAttribute('src');
  artPrev.removeAttribute('src');
  artGlow.removeAttribute('src');
  artFrameEl?.classList.remove('has-old', 'tx-run', ...TRANSITIONS.map((t) => `tx-${t}`));
  $('#stage').classList.remove('has-art');
  bg.classList.remove('art-ready');
  S.bgDirty = true;
  S.hudDirty = true;
}

function setCover(key, url, mime, animated) {
  if (key) S.art.key = key;
  if (!url) {
    clearCover();
    return;
  }
  if (url === S.art.url && S.art.coverReady) return;
  const oldUrl = S.art.coverReady ? S.art.url : '';
  S.art.url = url;
  S.art.mime = mime || '';
  S.art.animated = !!animated;
  S.art.coverReady = false;
  const showPrev = !!oldUrl && oldUrl !== url && !!artFrameEl;
  if (showPrev) {
    clearTimeout(artTxTimer);
    artFrameEl.classList.remove('has-old', 'tx-run', ...TRANSITIONS.map((t) => `tx-${t}`));
    artPrev.src = oldUrl;
    void artFrameEl.offsetWidth;
    artFrameEl.classList.add('has-old');
  }
  artImg.onload = () => {
    if (url !== S.art.url) return;
    S.art.coverReady = true;
    artTone = analyzeArt(artImg) || { dominant: '', vibrant: '', accent: '' };
    S.bgDirty = true;
    S.hudDirty = true;
    $('#stage').classList.add('has-art');
    bg.classList.add('art-ready');
    playArtTransition(txName(), txMs(), showPrev);
    updateBackground();
    refreshPalette();
  };
  artImg.onerror = () => {
    if (url === S.art.url) S.art.coverReady = false;
  };
  artImg.src = url;
}

function clearViz() {
  clearTimeout(S.art.vizHold);
  S.art.vizHold = 0;
  artVideo?.classList.remove('is-on');
  artVideoB?.classList.remove('is-on');
  S.art.vizKey = '';
  S.art.pendingVizUrl = '';
  S.art.vizUrl = '';
  S.art.vizMime = '';
  S.art.vizReady = false;
  S.art.vizEl = 'a';
  viz.clear();
  bg?.classList.remove('viz-live', 'video-live');
  S.bgDirty = true;
  S.hudDirty = true;
  // Let the clip fade out under the backdrop that fades back in, then drop it.
  setTimeout(() => {
    if (!S.art.vizReady) {
      resetVizEl(artVideo);
      resetVizEl(artVideoB);
    }
  }, 480);
  refreshStageState();
}

function syncVideoPlayback() {
  const shouldPlay = !!S.player?.playing && !document.hidden;
  const v = activeViz();
  if (S.art.vizReady && v) {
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
  S.bgDirty = true;
}

// Keep the previous clip on screen while the new track's clip check is still
// on its way (a cover arrives first, the clip answer lands a moment later).
// If the new track has no Canvas at all, the checked event clears it at once.
function fadeOldViz(key) {
  clearTimeout(S.art.vizHold);
  S.art.vizHold = setTimeout(() => {
    if (S.art.vizKey && S.art.vizKey !== key && !S.art.pendingVizUrl) clearViz();
  }, 30000);
}

// Blur and colour are baked into the 128x72 visualiser canvas (shared/viz.js).
// The decode-only videos stay 2x2 px: nothing big is ever filtered by CSS.
function applyVizLook() {
  viz.configure(S.settings);
}

window.addEventListener('resize', () => {
  applyVizLook();
  S.bgDirty = true;
});

function setViz(key, mime, url) {
  if (!key) return;
  if (!url || !/^video\//i.test(mime || '')) {
    if (S.art.vizUrl || S.art.pendingVizUrl || S.art.vizReady) clearViz();
    return;
  }
  if (url === S.art.vizUrl && S.art.vizReady) return;
  if (url === S.art.pendingVizUrl) return;
  clearTimeout(S.art.vizHold);
  S.art.vizHold = 0;
  S.art.pendingVizUrl = url;
  // Load into the idle element while the current clip keeps playing.
  const target = S.art.vizReady ? otherViz() : activeViz();
  target.classList.remove('is-on');
  target.onloadeddata = null;
  target.onerror = null;
  try {
    target.pause();
  } catch (err) {
  }
  target.onloadeddata = () => {
    if (S.art.pendingVizUrl !== url) return;
    target.onloadeddata = null;
    target.onerror = null;
    const from = S.art.vizReady && activeViz() !== target ? activeViz() : null;
    S.art.vizEl = target === artVideoB ? 'b' : 'a';
    S.art.vizKey = key;
    S.art.vizUrl = url;
    S.art.vizMime = mime || '';
    S.art.vizReady = true;
    S.art.pendingVizUrl = '';
    target.muted = true;
    try {
      target.currentTime = 0;
    } catch (err) {
    }
    if (from && from !== target) from.after(target);
    viz.configure(S.settings);
    viz.attach(target);
    target.classList.add('is-on');
    if (S.player?.playing && !document.hidden) target.play?.().catch(() => {});
    if (viz.hasFrame) bg?.classList.add('viz-live');
    S.bgDirty = true;
    S.hudDirty = true;
    if (from && from !== target) {
      setTimeout(() => {
        if (S.art.vizEl !== (from === artVideoB ? 'b' : 'a')) resetVizEl(from);
      }, 480);
    }
    refreshPalette();
    updateBackground();
    refreshStageState();
  };
  target.onerror = () => {
    if (S.art.pendingVizUrl !== url) return;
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
    S.art.pendingVizUrl = '';
  };
  target.__noCors = false;
  target.crossOrigin = 'anonymous';
  target.src = url;
  try {
    target.load?.();
  } catch (err) {
  }
  refreshStageState();
}

function syncVizFor(key, a) {
  // Preview art never owns the backdrop. The live song's clip stays on screen
  // while the style menu is showing its preview artwork.
  if (!key || key === 'preview') return;
  if (a.vizUrl) {
    setViz(key, a.vizMime || 'video/mp4', a.vizUrl);
    return;
  }
  if (!S.art.vizUrl && !S.art.pendingVizUrl && !S.art.vizReady) return;
  if (a.vizChecked) {
    if (S.art.vizKey !== key) clearViz();
  } else if (S.art.vizKey && S.art.vizKey !== key) {
    fadeOldViz(key);
  }
}

function applyArt(a) {
  if (!a) return;
  const key = a.key || '';
  S.art.pendingKey = '';
  if (key && key !== S.art.key) S.art.key = key;
  if (a.url) setCover(key, a.url, a.mime || '', !!a.animated);
  else if (Object.prototype.hasOwnProperty.call(a, 'url')) setCover(key, '', '', false);
  syncVizFor(key, a);
  refreshStageState();
  refreshPalette();
  updateBackground();
}

let artReq = 0;
async function loadArt(trackKey, track) {
  if (!trackKey) {
    artReq++;
    S.art.pendingKey = '';

    applyArt({ key: 'preview', url: PREVIEW_ART });
    return;
  }
  if (trackKey === S.art.key || trackKey === S.art.pendingKey) return;
  S.art.pendingKey = trackKey;
  const req = ++artReq;
  const a = await artworkFor(trackKey, track).catch(() => null);
  if (req !== artReq) return;
  if (S.player?.trackKey !== trackKey) return;
  if (a && (a.url || a.vizUrl)) {
    applyArt({ ...a, key: trackKey });
    return;
  }
  if (S.art.pendingKey === trackKey) S.art.pendingKey = '';
}


function videoLive() {
  const v = activeViz();
  return !!(S.art.vizReady && v && v.readyState >= 2 && v.videoWidth);
}

function backdropSource() {
  if (videoLive()) return activeViz();
  if (S.art.coverReady && artImg.naturalWidth) return artImg;
  return null;
}

function drawBackdrop(t) {
  paintBackdrop(bgx, BG_W, BG_H, t, backdropSource(), backdropBlur(S.settings, BG_W / 480), usageLayers());
}

function hudVideoPlaying() {
  const v = $('#hud-art-video');
  return !!v && !v.paused && v.readyState >= 2;
}

let hudVizCtx = null;
function drawHudViz(t) {
  const cv = $('#hud-viz');
  if (!cv) return;
  if (!hudVizCtx) hudVizCtx = cv.getContext('2d', { alpha: false });
  paintBackdrop(hudVizCtx, cv.width, cv.height, t, backdropSource(), backdropBlur(S.settings, cv.width / 480), 2);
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


const DEFAULT_STYLE_CFG = { lines: 1, prev: 0.28, cur: 1, next: 0.48, align: 'center' };

function styleCfgFor(id, map = S.settings?.styleConfigs) {
  return { ...DEFAULT_STYLE_CFG, ...((map && map[id]) || {}) };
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

function updateStyleCfg(patch) {
  if (!S.settings) return;
  const id = S.settings.previewStyle;
  const next = { ...styleCfgFor(id), ...patch };
  const all = { ...(S.settings.styleConfigs || {}), [id]: next };
  updateSettings({ styleConfigs: all });
}


let settingsSeq = 0;

function updateSettings(patch) {
  const colorKeys = ['lyricColor', 'highlightColor', 'secondaryColor'];
  const optimistic = { ...S.settings, ...patch };
  if (colorKeys.some((k) => k in patch)) optimistic.matchCover = false;
  if ('size' in patch) optimistic.size = Math.min(2, Math.max(0.6, Number(patch.size)));
  for (const k of ['ambientThickness', 'ambientGlow']) {
    if (k in patch) optimistic[k] = Math.min(1, Math.max(0.1, Number(patch[k])));
  }
  if ('ambientMix' in patch) optimistic.ambientMix = Math.min(0.85, Math.max(0.15, Number(patch.ambientMix)));
  const seq = ++settingsSeq;
  applySettings(optimistic);
  invoke('update_settings', { patch })
    .then((next) => {

      if (next && seq === settingsSeq) applySettings(next);
    })
    .catch((err) => console.error('update_settings failed', err));
}

function applySettings(next) {
  if (!next) return;
  const prev = S.settings;
  S.settings = next;
  applyBackdropSize();
  S.stats.at = 0;
  const app = $('#app');
  app.style.setProperty('--sig-font', fontStackFor(next));
  app.style.setProperty('--tx-ms', `${txMs()}ms`);
  const cfgNext = JSON.stringify(styleCfgFor(next.previewStyle, next.styleConfigs));
  const cfgPrev = prev ? JSON.stringify(styleCfgFor(prev.previewStyle, prev.styleConfigs)) : '';
  const remount =
    !prev || next.previewStyle !== S.previewStyleId || prev.font !== next.font || prev.size !== next.size || cfgNext !== cfgPrev || (prev.highlightFx || 'sweep') !== (next.highlightFx || 'sweep');
  if (remount) mountPreview();
  refreshStageState();
  refreshPalette();
  updateMeta();
  updateSelectButton();
  updatePinButton();
  updateServiceDots();
  refreshTiles();
  refreshPanels();
}

function avList() {
  return avStyles(S.platform);
}

function previewBase() {
  const w = window.innerWidth || 1040;
  const h = window.innerHeight || 740;
  const f = Math.max(0.82, Math.min(1.6, Math.min(h / 740, w / 900)));
  return `${(parseFloat(LYRIC_BASE) * f).toFixed(2)}px`;
}

let lyricsTxTimer = 0;

function playLyricsTransition(name, ms) {
  const stage = $('#preview-stage');
  const wrap = $('#lyrics');
  if (!stage || !wrap) return;
  wrap.querySelectorAll('.lyrics-ghost').forEach((n) => n.remove());
  if (name !== 'none' && stage.childElementCount) {
    const ghost = stage.cloneNode(true);
    ghost.removeAttribute('id');
    ghost.classList.add('lyrics-ghost');
    ghost.classList.remove(...TRANSITIONS.map((t) => `tx-${t}`));
    ghost.style.setProperty('--tx-ms', `${ms}ms`);
    wrap.appendChild(ghost);
    setTimeout(() => ghost.remove(), ms + 80);
  }
  stage.style.setProperty('--tx-ms', `${ms}ms`);
  stage.classList.remove(...TRANSITIONS.map((t) => `tx-${t}`));
  clearTimeout(lyricsTxTimer);
  if (name !== 'none') {
    void stage.offsetWidth;
    stage.classList.add(`tx-${name}`);
    lyricsTxTimer = setTimeout(() => stage.classList.remove(...TRANSITIONS.map((t) => `tx-${t}`)), ms + 80);
  }
}

function mountPreview(animate = false) {
  if (!S.settings) return;
  const st = avList().find((x) => x.id === S.settings.previewStyle) || avList()[0];
  S.previewStyleId = st.id;
  const stage = $('#preview-stage');
  const base = previewBase();
  const cfg = styleCfgFor(st.id);
  const key = `${st.id}|${S.lyricsKey || 'preview'}|${S.settings.font}|${S.settings.size}|${base}|${S.settings.matchCover}|${S.settings.highlightFx || 'sweep'}|${JSON.stringify(cfg)}`;
  if (animate) playLyricsTransition(txName(), txMs());
  try {
    S.previewMount?.destroy?.();
  } catch (err) {
  }
  stage.classList.remove(...[...stage.classList].filter((c) => c.startsWith('style-')));
  stage.innerHTML = '';
  const layer = document.createElement('div');
  layer.className = 'motion-layer';
  stage.appendChild(layer);
  S.motionLayer = layer;
  S.motionLine = -1;
  S.previewMount = mountStyle(st.id, layer, {
    lyrics: previewLyrics() || EMPTY_LYRICS,
    palette: paletteNow(),
    fontStack: fontStackFor(S.settings),
    scale: S.settings.size,
    base,
    styleCfg: cfg,
    highlightFx: S.settings.highlightFx || 'sweep',
    paletteNow,
    pointer: () => {
      const c = S.player?.cursor;
      if (!c) return null;
      return { x: c.x, y: c.y };
    },
  });
  S.previewKey = key;
  refreshPalette();
  refreshStageState();
}

function setPreview(id) {
  if (!S.settings) return;
  const list = avList();
  const st = list.find((x) => x.id === id) || list[0];
  if (S.settings.previewStyle === st.id) return;
  updateSettings({ previewStyle: st.id });
}

function refreshPalette() {
  if (!S.settings) return;
  const pal = paletteNow();
  const stage = $('#preview-stage');
  const app = $('#app');
  const fontStack = fontStackFor(S.settings);
  applyVars(stage, pal, fontStack, S.settings.size);
  if (S.motionLayer) applyVars(S.motionLayer, pal, fontStack, S.settings.size);
  applyStyleVars(stage, styleCfgFor(S.settings.previewStyle));
  const ink = inkFor(pal.highlight || '#f1d6a8');
  app.style.setProperty('--lyric', pal.text);
  app.style.setProperty('--hl', pal.highlight);
  app.style.setProperty('--hl-ink', ink);
  app.style.setProperty('--sub', pal.secondary || '#e6ebf5');
  const root = document.documentElement;
  root.style.setProperty('--lyric', pal.text);
  root.style.setProperty('--hl', pal.highlight);
  root.style.setProperty('--hl-ink', ink);
  root.style.setProperty('--sub', pal.secondary || '#e6ebf5');
  updateBackground();
  syncHudPreview();
  refreshTiles();
}

function updateMeta() {
  const st = styleById(S.settings.previewStyle);
  $('#meta-cat').innerHTML = FAMILY_LABELS[st.family] ? `${FAMILY_ICONS[st.family] || ''}<span>${esc(FAMILY_LABELS[st.family])}</span>` : '';
  $('#meta-title').textContent = st.name;
  $('#meta-desc').textContent = st.desc;
  const countEl = $('#style-count');
  if (countEl) countEl.textContent = String(avList().length);
}

function updateSelectButton() {
  const btn = $('#btn-select');
  if (!btn) return;
  const selected = S.settings.style === S.settings.previewStyle;
  btn.classList.toggle('is-selected', selected);
  btn.innerHTML = I_CHECK;
  const tip = selected ? 'Selected style' : 'Use this style';
  btn.setAttribute('aria-label', tip);
  setTip(btn, tip);
}

function updatePinButton() {
  const pinned = (S.settings.pinned || []).includes(S.settings.previewStyle);
  const btn = $('#btn-pin');
  if (!btn) return;
  btn.classList.toggle('is-pinned', pinned);
  btn.innerHTML = pinned ? I_PIN : I_PIN_OUTLINE;
  btn.setAttribute('aria-label', pinned ? 'Unpin style' : 'Pin style');
  setTip(btn, pinned ? 'Unpin style' : 'Pin style');
}

function cycleStyle(dir) {
  const list = avList();
  const idx = Math.max(0, list.findIndex((s) => s.id === S.settings.previewStyle));
  const next = list[(idx + dir + list.length) % list.length];
  if (S.filter !== 'all' && next.family !== S.filter) {
    S.filter = 'all';
    buildFilters();
  }
  setPreview(next.id);
}


function setDemoMode(on) {
  if (S.demoMode === on) return;
  S.demoMode = on;
  S.motionLine = -1;
  if (on) {
    S.previewAt = performance.now();
    loadArt('', null);
  } else {
    const tk = S.player?.trackKey || '';
    if (tk) loadArt(tk, S.player.track);
    else loadArt('', null);
  }
  mountPreview(true);
  refreshPalette();
  refreshPlayerPanel();
  syncVideoPlayback();
}

function syncDemoMode() {
  const live = !!S.player?.track && !!S.player.playing;
  const now = performance.now();
  if (live) {
    S.everLive = true;
    S.liveAt = now;
  }
  const want = !live && !!S.previewData && (S.demoMode || !S.everLive || now - S.liveAt >= 5000);
  if (want !== S.demoMode) setDemoMode(want);
}

function applyPlayer(p) {
  if (!p) return;
  if ((S.player?.trackKey || '') !== (p.trackKey || '')) {
    // New song: never keep the last cover's colour while the new art loads.
    artTone = emptyTone();
    clearTimeout(S.art.vizHold);
    S.art.vizHold = 0;
  }
  const prevState = S.player?.lyricsState;
  const hadTrack = !!S.player?.track;
  S.player = p;
  if (!p.track && (S.art.vizReady || S.art.vizUrl || S.art.pendingVizUrl || S.art.vizKey)) clearViz();
  S.playerAt = performance.now();
  S.playerBase = p.positionMs || 0;
  if (p.track && p.playing) S.liveAt = S.playerAt;

  if (hadTrack && !p.track) S.previewAt = performance.now();
  if (p.spotifyOpen) S.installed.spotify = true;
  if (p.appleOpen) S.installed.apple = true;
  if (p.linerOpen) S.installed.liner = true;

  if (p.lyricsState === 'searching') {
    if (prevState !== 'searching') S.holdT = p.positionMs || 0;
  } else {
    S.holdT = 0;
  }
  const hasLyrics = (p.lyricsState === 'word' || p.lyricsState === 'line') && !!lyricsKeyOf(p);
  if (hasLyrics) {
    const key = lyricsKeyOf(p);
    if (key !== S.lyricsKey) {
      S.lyricsKey = key;
      S.playerLyrics = prepareLyrics(p.lyrics);
      mountPreview(true);
    } else {
      S.playerLyrics = prepareLyrics(p.lyrics);
    }
  } else if (!p.track || p.lyricsState === 'none' || p.lyricsState === 'idle') {


    if (S.lyricsKey || S.playerLyrics) {
      S.lyricsKey = '';
      S.playerLyrics = null;
      S.motionLine = -1;
      mountPreview(true);
    }
  }
  const tk = S.demoMode ? '' : p.trackKey || '';
  if (!tk) {
    if (S.art.key !== 'preview') loadArt('', null);
  } else if (tk !== S.art.key) {
    loadArt(tk, p.track);
  }
  refreshPalette();
  refreshStageState();
  updateServiceDots();
  refreshPlayerPanel();
  syncVideoPlayback();
  syncDemoMode();
}

function applyTick(tk) {
  const p = S.player;
  if (!p || !tk || tk.trackKey !== p.trackKey) return;
  const wasPlaying = !!p.playing;
  p.positionMs = tk.positionMs;
  p.playing = tk.playing;
  if (tk.cursor) p.cursor = tk.cursor;
  if (tk.durationMs) {
    p.durationMs = tk.durationMs;
    if (p.track) p.track.durationMs = tk.durationMs;
  }
  S.playerAt = performance.now();
  S.playerBase = tk.positionMs;
  if (wasPlaying !== p.playing) {
    syncVideoPlayback();
    refreshPlayerPanel();
  }
  syncDemoMode();
}

const PROVIDER_META = {
  spotify: { name: 'Spotify', icon: SPOTIFY },
  apple: { name: 'Apple Music', icon: APPLE_MUSIC },
  liner: { name: 'Liner', icon: LINER },
};
const PROVIDER_IDS = ['auto', 'spotify', 'apple', 'liner'];

function isProviderRunning(id) {
  const p = S.player || {};
  if (id === 'spotify') return !!p.spotifyOpen || (p.source === 'spotify' && !!p.track);
  if (id === 'apple') return !!p.appleOpen || (p.source === 'apple' && !!p.track);
  if (id === 'liner') return !!p.linerOpen || (p.source === 'liner' && !!p.track);
  return false;
}

function isProviderInstalled(id) {
  return !!S.installed?.[id] || isProviderRunning(id);
}

function chosenProvider() {
  const v = S.settings?.provider || 'auto';
  return PROVIDER_IDS.includes(v) ? v : 'auto';
}

function updateServiceDots() {
  const p = S.player || {};
  const chosen = chosenProvider();
  for (const id of ['spotify', 'apple', 'liner']) {
    const el = $(`#svc-${id}`);
    if (!el) continue;
    const running = isProviderRunning(id);
    const installed = isProviderInstalled(id);
    const picked = chosen === id;
    el.classList.toggle('installed', installed);
    el.classList.toggle('on', running);
    el.classList.toggle('is-source', p.source === id && !!p.track);
    el.classList.toggle('is-picked', picked);
    el.setAttribute('aria-pressed', String(picked));
    const meta = PROVIDER_META[id];
    const status = running ? 'playing' : picked ? 'default' : installed ? 'not running' : 'not installed';
    setTip(el, `${meta.name} (${status})`);
  }
}


let installProvider = '';

function openInstallModal(id) {
  const meta = PROVIDER_META[id];
  if (!meta) return;
  installProvider = id;
  $('#install-icon').innerHTML = meta.icon;
  $('#install-title').textContent = `Install ${meta.name}`;
  $('#install-text').textContent = `Stamped did not find ${meta.name} on this PC. Install it, then check again to configure it as your player.`;
  $('#install-modal').hidden = false;
}

function closeInstallModal() {
  $('#install-modal').hidden = true;
  installProvider = '';
}

async function refreshInstalled(silent = false) {
  let inst = null;
  try {
    inst = await invoke('provider_installed');
  } catch (err) {
    console.error('provider_installed failed', err);
  }
  if (inst) S.installed = { ...S.installed, ...inst };
  updateServiceDots();
  refreshPlayerPanel();
  return inst;
}

async function checkInstallAgain() {
  const id = installProvider;
  if (!id) return;
  const meta = PROVIDER_META[id];
  $('#install-note').textContent = 'Checking…';
  await refreshInstalled();
  if (isProviderInstalled(id)) {
    closeInstallModal();
    updateSettings({ provider: id });
  } else {
    $('#install-note').textContent = `Still not found. Install ${meta.name}, open it once, then press Check again.`;
  }
}

function onProviderClick(id) {
  if (!PROVIDER_META[id]) return;
  if (!isProviderInstalled(id)) {
    openInstallModal(id);
    return;
  }
  updateSettings({ provider: chosenProvider() === id ? 'auto' : id });
}


function buildFilters() {
  const wrap = $('#style-filters');
  if (!wrap) return;
  const list = avList();
  const fams = [...new Set(list.map((s) => s.family))];
  const items = ['all', ...fams];
  if (S.filter !== 'all' && !fams.includes(S.filter)) S.filter = 'all';
  wrap.innerHTML = items
    .map((id) => {
      const label = id === 'all' ? 'All' : FAMILY_LABELS[id] || id;
      const active = id === S.filter;
      return `<button class="pk-tab ${active ? 'active' : ''}" data-family="${id}" type="button" aria-pressed="${active}">${FAMILY_ICONS[id] || I_GRID}<span>${esc(label)}</span></button>`;
    })
    .join('');
}

const TILE_BASE = 10;

function tileSample(lyrics) {
  const lines = lyrics?.lines || [];
  if (!lines.length) return 0;
  const idx = Math.min(2, Math.max(0, lines.length - 2));
  const l = lines[idx];
  const ws = l.words || [];
  let at = l.startMs + (l.endMs - l.startMs) * 0.55;
  for (const w of ws) {
    if (w.startMs <= at && at <= w.endMs) return Math.round(w.startMs + (w.endMs - w.startMs) * 0.52);
  }
  const w = ws[Math.min(ws.length - 1, Math.floor(ws.length * 0.5))];
  if (w) return Math.round(w.startMs + (w.endMs - w.startMs) * 0.52);
  return Math.round(at);
}

function pkArtUrl() {
  if (S.demoMode || !S.art.coverReady || !S.art.url) return PREVIEW_ART;
  return S.art.url;
}

function buildTiles() {
  const list = $('#style-grid');
  const pinWrap = $('#pk-pinned');
  if (!list || !pinWrap) return;
  list.innerHTML = '';
  pinWrap.innerHTML = '';
  S.tiles = [];
  S.tileHover = null;
  for (const st of avList()) {
    const card = document.createElement('article');
    card.className = 'pk-card';
    card.dataset.style = st.id;
    card.innerHTML =
      `<button class="pk-pick" type="button" data-style="${st.id}" aria-label="Preview ${esc(st.name)}" aria-pressed="false">` +
      `<span class="pk-thumb"><span class="pk-thumb-bg"></span><span class="pk-thumb-stage"></span></span>` +
      `<span class="pk-meta">` +
      `<span class="pk-info"><span class="pk-name">${esc(st.name)}</span><span class="pk-family">${FAMILY_ICONS[st.family] || ''}<span>${esc(FAMILY_LABELS[st.family] || '')}</span></span></span>` +
      `<span class="pk-radio" aria-hidden="true"><span class="pk-radio-dot"></span></span>` +
      `</span>` +
      `<span class="pk-desc">${esc(st.desc)}</span>` +
      `</button>` +
      `<button class="pk-pin" type="button" data-pin="${st.id}" aria-label="Pin ${esc(st.name)}" data-tip="Pin"><span class="pk-pin-ico"></span></button>`;
    const item = {
      id: st.id,
      card,
      pick: card.querySelector('.pk-pick'),
      pinBtn: card.querySelector('.pk-pin'),
      stage: card.querySelector('.pk-thumb-stage'),
      mount: null,
      mountKey: '',
      sampleT: 0,
      hoverStart: 0,
    };
    item.pick.addEventListener('click', () => setPreview(st.id));
    item.pick.addEventListener('dblclick', () => {
      setPreview(st.id);
      updateSettings({ style: st.id });
      closeSheet();
    });
    item.pinBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      togglePin(st.id);
    });
    card.addEventListener('pointerenter', () => {
      if (!item.mount) return;
      item.hoverStart = performance.now();
      S.tileHover = item;
    });
    card.addEventListener('pointerleave', () => {
      if (S.tileHover === item) S.tileHover = null;
      try {
        item.mount?.update?.(item.sampleT);
      } catch (err) {
        console.error(err);
      }
    });
    list.appendChild(card);
    S.tiles.push(item);
  }
  refreshTiles();
}

function togglePin(id) {
  if (!S.settings) return;
  const list = S.settings.pinned || [];
  updateSettings({ pinned: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] });
}

function tileKey(item) {
  const pal = paletteNow();
  const fx = S.settings.highlightFx || 'sweep';
  return [item.id, S.lyricsKey || 'preview', S.demoMode ? 'd' : 'l', S.settings.font, fx, pal.text, pal.highlight, JSON.stringify(styleCfgFor(item.id))].join('|');
}

function mountTile(item) {
  const lyrics = previewLyrics();
  if (!lyrics || !S.settings) return;
  try {
    item.mount?.destroy?.();
  } catch (err) {
    console.error(err);
  }
  try {
    item.mount = mountStyle(item.id, item.stage, {
      lyrics,
      palette: paletteNow(),
      fontStack: fontStackFor(S.settings),
      scale: 1,
      base: `${TILE_BASE}px`,
      styleCfg: styleCfgFor(item.id),
      highlightFx: S.settings.highlightFx || 'sweep',
    });
    item.mountKey = tileKey(item);
    item.sampleT = tileSample(lyrics);
    item.mount?.update?.(item.sampleT);
  } catch (err) {
    console.error('tile preview failed', item.id, err);
  }
}

function ensureTilePreviews() {
  if (!S.settings || !previewLyrics()) return;
  for (const item of S.tiles) {
    if (item.card.hidden) continue;
    if (!item.mount || item.mountKey !== tileKey(item)) mountTile(item);
  }
}

function refreshTiles() {
  if (!S.settings || !S.tiles.length) return;
  const pinned = S.settings.pinned || [];
  const pinWrap = $('#pk-pinned');
  const list = $('#style-grid');
  if (!pinWrap || !list) return;
  const art = pkArtUrl();
  let pinnedShown = 0;
  let anyShown = 0;
  for (const item of S.tiles) {
    const st = styleById(item.id);
    const isPinned = pinned.includes(item.id);
    const match = S.filter === 'all' || st.family === S.filter;
    const target = isPinned ? pinWrap : list;
    if (item.card.parentElement !== target) target.appendChild(item.card);
    item.card.hidden = !match;
    if (match) anyShown++;
    item.card.classList.toggle('is-pinned', isPinned);
    item.card.classList.toggle('is-preview', item.id === S.settings.previewStyle);
    item.pick.setAttribute('aria-pressed', item.id === S.settings.previewStyle ? 'true' : 'false');
    item.card.style.setProperty('--pk-art', `url("${art}")`);
    item.pinBtn.innerHTML = `<span class="pk-pin-ico">${isPinned ? I_PIN : I_PIN_OUTLINE}</span>`;
    item.pinBtn.classList.toggle('is-on', isPinned);
    item.pinBtn.setAttribute('aria-label', isPinned ? `Unpin ${st.name}` : `Pin ${st.name}`);
    item.pinBtn.dataset.tip = isPinned ? 'Unpin' : 'Pin to top';
    if (isPinned && match) pinnedShown++;
  }
  const emptyPin = $('#pk-pinned-empty');
  if (emptyPin) emptyPin.hidden = pinnedShown > 0;
  const pinLabel = $('#pk-pinned-label');
  if (pinLabel) pinLabel.hidden = pinnedShown === 0;
  const emptyAll = $('#pk-empty');
  if (emptyAll) emptyAll.hidden = anyShown > 0;
  const nowName = $('#pk-now-name');
  if (nowName) {
    const cur = styleById(S.settings.previewStyle);
    nowName.textContent = cur ? cur.name : String(S.settings.previewStyle || '');
  }
  const applyBtn = $('#pk-apply');
  if (applyBtn) applyBtn.textContent = S.settings.style === S.settings.previewStyle ? 'Current style' : 'Use this style';
  const sheet = $('#style-sheet');
  if (sheet && !sheet.hidden) ensureTilePreviews();
}


function switchHtml(key, on, extra = '') {
  return `<button class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${key}" data-toggle="${key}" ${extra}><span></span></button>`;
}

function setPanel(name) {
  S.popover = null;
  S.panel = S.panel === name ? null : name;
  syncOverlays();
}

function setPopover(name) {
  S.panel = null;
  S.popover = S.popover === name ? null : name;
  syncOverlays();
}

function closeOverlays() {
  if (!S.panel && !S.popover) return;
  S.panel = null;
  S.popover = null;
  syncOverlays();
}

function openSheet() {
  closeOverlays();
  buildFilters();
  refreshTiles();
  const sc = $('#pk-scroll');
  if (sc) sc.scrollTop = 0;
  $('#style-sheet').hidden = false;
  requestAnimationFrame(() => ensureTilePreviews());
}

function closeSheet() {
  $('#style-sheet').hidden = true;
  S.tileHover = null;
}

function syncOverlays() {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.panel === S.panel));
  for (const n of ['text', 'font', 'ambient', 'placement', 'screen', 'aesthetics', 'stats']) {
    const el = $(`#panel-${n}`);
    el.hidden = S.panel !== n;
    if (S.panel === n) renderPanel(n, true);
  }

  if (S.panel !== 'placement') {
    const hv = $('#hud-art-video');
    if (hv && !hv.paused) {
      try {
        hv.pause();
      } catch (err) {

      }
    }
  }
  $('#pop-player').hidden = S.popover !== 'player';
  $('#player-pill').classList.toggle('open', S.popover === 'player');
  $('#btn-discord').classList.toggle('open', S.popover === 'player');
  if (S.popover === 'player') renderPlayerPanel(true);
}

function renderPanel(kind, force = false) {
  if (kind === 'text') renderTextPanel();
  else if (kind === 'font') renderFontPanel(force);
  else if (kind === 'ambient') renderAmbientPanel(force);
  else if (kind === 'placement') renderPlacementPanel();
  else if (kind === 'screen') renderScreenPanel(force);
  else if (kind === 'aesthetics') renderAestheticsPanel(force);
  else if (kind === 'stats') renderStatsPanel(force);
}

function refreshPanels() {
  if (!S.settings) return;
  if (S.panel) renderPanel(S.panel);
  refreshPlayerPanel();
}

function renderTextPanel() {
  const el = $('#panel-text');
  const pct = Math.round(S.settings.size * 100);
  const motion = S.settings.textMotion || 'smooth';
  const cfg = styleCfgFor(S.settings.previewStyle);
  const stName = styleById(S.settings.previewStyle)?.name || S.settings.previewStyle;
  if (!S.panelKeys.textBuilt) {
    S.panelKeys.textBuilt = true;
    const chips = MOTIONS.map((m) => `<button class="filter-chip" data-motion="${m.id}">${esc(m.name)}</button>`).join('');
    const fxChips = HIGHLIGHT_FX.map(([id, name]) => `<button class="filter-chip" data-hlfx="${id}">${esc(name)}</button>`).join('');
    const aligns = [
      ['left', 'Left'],
      ['center', 'Center'],
      ['right', 'Right'],
    ]
      .map(([id, name]) => `<button class="filter-chip" data-style-align="${id}">${name}</button>`)
      .join('');
    el.innerHTML =
      `<div class="group-label panel-first">Text size</div>` +
      `<div class="size-row"><span class="size-a">A</span><input class="slider" data-size-slider type="range" min="60" max="200" step="1" aria-label="Text size"><span class="size-a size-a-big">A</span></div>` +
      `<div class="size-foot"><span class="size-pct"></span><button class="ghost-pill" data-act="reset-size">Reset</button></div>` +
      `<div class="divider"></div>` +
      `<div class="group-label">Line entrance</div><div class="motion-row" data-keep-open>${chips}</div>` +
      `<div class="divider"></div>` +
      `<div class="group-label">Highlight effect</div><div class="motion-row" data-keep-open>${fxChips}</div>` +
      `<div class="divider"></div>` +
      `<div class="group-label">Style lines · <span data-style-name></span></div>` +
      `<div class="slider-row"><label>Lines shown</label><input class="slider" data-style-range="lines" type="range" min="1" max="7" step="1" aria-label="Lines shown"><span class="slider-val" data-style-val="lines"></span></div>` +
      `<div class="slider-row"><label>Previous line</label><input class="slider" data-style-range="prev" type="range" min="0" max="100" step="1" aria-label="Previous line fade"><span class="slider-val" data-style-val="prev"></span></div>` +
      `<div class="slider-row"><label>Current line</label><input class="slider" data-style-range="cur" type="range" min="0" max="100" step="1" aria-label="Current line brightness"><span class="slider-val" data-style-val="cur"></span></div>` +
      `<div class="slider-row"><label>Next line</label><input class="slider" data-style-range="next" type="range" min="0" max="100" step="1" aria-label="Next line fade"><span class="slider-val" data-style-val="next"></span></div>` +
      `<div class="group-label">Text align</div><div class="motion-row" data-keep-open>${aligns}</div>` +
      `<div class="size-foot"><span class="size-pct" data-style-note></span><button class="ghost-pill" data-act="reset-style">Reset style</button></div>` +
      `<p class="panel-note">Saved per style. Previous and next lines keep the album colour at a dimmer shade.</p>`;
  }
  const slider = el.querySelector('[data-size-slider]');
  slider.value = String(pct);
  slider.style.setProperty('--fill', `${((pct - 60) / 140) * 100}%`);
  el.querySelector('.size-pct').textContent = `${pct}%`;
  for (const chip of el.querySelectorAll('[data-motion]')) {
    chip.classList.toggle('active', chip.dataset.motion === motion);
  }
  const hlFx = S.settings.highlightFx || 'sweep';
  for (const chip of el.querySelectorAll('[data-hlfx]')) {
    chip.classList.toggle('active', chip.dataset.hlfx === hlFx);
  }
  el.querySelector('[data-style-name]').textContent = stName;
  const values = { lines: [cfg.lines, 1, 7, String(cfg.lines)], prev: [Math.round(cfg.prev * 100), 0, 100, `${Math.round(cfg.prev * 100)}%`], cur: [Math.round(cfg.cur * 100), 0, 100, `${Math.round(cfg.cur * 100)}%`], next: [Math.round(cfg.next * 100), 0, 100, `${Math.round(cfg.next * 100)}%`] };
  for (const s of el.querySelectorAll('[data-style-range]')) {
    const k = s.dataset.styleRange;
    const [v, lo, hi, label] = values[k];
    s.value = String(v);
    s.style.setProperty('--fill', `${((v - lo) / (hi - lo)) * 100}%`);
    el.querySelector(`[data-style-val="${k}"]`).textContent = label;
  }
  for (const chip of el.querySelectorAll('[data-style-align]')) {
    chip.classList.toggle('active', chip.dataset.styleAlign === cfg.align);
  }
  el.querySelector('[data-style-note]').textContent = `${stName} · ${cfg.lines} line${cfg.lines === 1 ? '' : 's'}`;
}

function renderFontPanel(force) {
  const el = $('#panel-font');
  const fontKey = S.settings.font;
  const customKey = S.customFonts.map((f) => f.id).join(',');
  const key = `${fontKey}|${customKey}`;
  if (!force && S.panelKeys.font === key) return;
  S.panelKeys.font = key;
  const builtin = FONTS.map(
    (f) => `<button class="font-row ${f.id === fontKey ? 'active' : ''}" data-font="${f.id}" style='font-family: ${f.stack}'><span>${esc(f.name)}</span>${f.id === fontKey ? CHECK : ''}</button>`,
  ).join('');
  const custom = S.customFonts
    .map(
      (f) =>
        `<div class="font-item"><button class="font-row ${f.id === fontKey ? 'active' : ''}" data-font="${f.id}" style='font-family: ${f.stack}'><span>${esc(f.name)}</span>${f.id === fontKey ? CHECK : ''}</button><button class="font-del" data-font-del="${f.id}" aria-label="Remove ${esc(f.name)}" data-tip="Remove font">&times;</button></div>`,
    )
    .join('');
  const noteClass = S.fontNoteErr ? 'font-note err' : 'font-note';
  el.innerHTML =
    `<div class="group-label panel-first">Font</div><div class="font-list" data-keep-open>${custom}${builtin}</div>` +
    `<div class="font-add" data-keep-open>` +
    `<div class="font-actions"><button class="ghost-pill" data-act="font-file">Import font file</button><span class="font-note">.ttf &middot; .otf &middot; .woff2</span></div>` +
    `<div class="font-url-row"><input class="font-url" id="font-url" type="text" placeholder="Paste a direct .ttf or .otf link" spellcheck="false" autocomplete="off" value="${esc(S.fontUrlDraft)}"><button class="ghost-pill" data-act="font-url">Add link</button></div>` +
    `<p class="${noteClass}" id="font-note">${esc(S.fontNote)}</p>` +
    `</div>`;
}

function setFontNote(text, err = false) {
  S.fontNote = text || '';
  S.fontNoteErr = !!err;
  const el = $('#font-note');
  if (el) {
    el.textContent = S.fontNote;
    el.className = S.fontNoteErr ? 'font-note err' : 'font-note';
  }
}

function readFileDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error || new Error('Could not read the file.'));
    r.readAsDataURL(blob);
  });
}

async function reloadCustomFonts() {
  S.customFonts = await loadCustomFonts();
}

function mockFontEntry(name, ext, dataUrl) {
  const id = 'm' + Date.now().toString(36) + Math.floor(Math.random() * 999).toString(36);
  return toFontEntry({ id, name, family: `Stamped Mock ${id}`, ext, source: 'local', dataUrl });
}

async function addFontFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const name = file.name.replace(/\.[^.]+$/, '');
  if (!['ttf', 'otf', 'woff', 'woff2'].includes(ext)) {
    setFontNote('Use a .ttf, .otf, .woff or .woff2 font file.', true);
    return;
  }
  setFontNote(`Adding ${name}…`);
  try {
    if (isTauri) {
      const dataUrl = await readFileDataUrl(file);
      const out = await invoke('save_custom_font', { name, ext, dataUrl });
      await reloadCustomFonts();
      setFontNote(`Added ${out.name}.`);
      updateSettings({ font: `custom:${out.id}` });
    } else {
      const dataUrl = await readFileDataUrl(file);
      const entry = mockFontEntry(name, ext, dataUrl);
      const ok = await registerCustomFont(entry);
      if (!ok) throw new Error('That file could not be loaded as a font.');
      S.customFonts = [...S.customFonts, entry];
      setCustomFonts(S.customFonts);
      setFontNote(`Added ${entry.name}.`);
      updateSettings({ font: entry.id });
    }
    renderFontPanel(true);
  } catch (err) {
    setFontNote(String(err?.message || err || 'Could not add that font.'), true);
  }
}

async function addFontFromUrl() {
  const input = $('#font-url');
  const url = (input?.value || S.fontUrlDraft || '').trim();
  if (!url) {
    setFontNote('Paste a direct link that ends in .ttf, .otf, .woff or .woff2.', true);
    return;
  }
  setFontNote('Downloading the font…');
  try {
    if (isTauri) {
      const out = await invoke('import_font_url', { url });
      S.fontUrlDraft = '';
      await reloadCustomFonts();
      setFontNote(`Added ${out.name}.`);
      updateSettings({ font: `custom:${out.id}` });
    } else {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`The link returned HTTP ${res.status}.`);
      const blob = await res.blob();
      const dataUrl = await readFileDataUrl(blob);
      const pathName = decodeURIComponent(url.split(/[?#]/)[0].split('/').pop() || 'Custom font');
      const name = pathName.replace(/\.[^.]+$/, '') || 'Custom font';
      const ext = (pathName.split('.').pop() || 'ttf').toLowerCase();
      const entry = mockFontEntry(name, ext, dataUrl);
      const ok = await registerCustomFont(entry);
      if (!ok) throw new Error('That link is not a font this app can read.');
      S.customFonts = [...S.customFonts, entry];
      setCustomFonts(S.customFonts);
      S.fontUrlDraft = '';
      setFontNote(`Added ${entry.name}.`);
      updateSettings({ font: entry.id });
    }
    renderFontPanel(true);
  } catch (err) {
    setFontNote(String(err?.message || err || 'Could not add that font.'), true);
  }
}

async function removeCustomFont(id) {
  try {
    if (isTauri) {
      await invoke('delete_custom_font', { id: id.replace(/^custom:/, '') });
      await reloadCustomFonts();
    } else {
      S.customFonts = S.customFonts.filter((f) => f.id !== id);
      setCustomFonts(S.customFonts);
    }
    if (S.settings?.font === id) updateSettings({ font: 'sf-pro' });
    renderFontPanel(true);
  } catch (err) {
    setFontNote(String(err?.message || err || 'Could not remove that font.'), true);
  }
}

function renderAmbientPanel(force) {
  const el = $('#panel-ambient');
  const s = S.settings;
  if (!force && S.panelKeys.ambient === 'built') {
    updateAmbientPanel(el);
    return;
  }
  S.panelKeys.ambient = 'built';
  el.innerHTML = `
    <div class="row-toggle"><div><div class="row-title">Lumen</div><div class="row-sub">A rim of light on the wallpaper edges, coloured by the album. It sits behind every app on your desktop, and rests when nothing plays.</div></div>${switchHtml('ambient', s.ambient !== false)}</div>
    <div class="seg-row"><span class="seg-label">Gradient</span><div class="seg"><button class="seg-btn" data-ambient-gradient="1">Two colours</button><button class="seg-btn" data-ambient-gradient="0">One colour</button></div></div>
    <div class="seg-row"><span class="seg-label">Animation</span><div class="seg"><button class="seg-btn" data-ambient-pulse="1">Music sync</button><button class="seg-btn" data-ambient-pulse="0">Still</button></div></div>
    <div class="divider"></div>
    <div class="row-toggle"><div><div class="row-title">Override album colour</div><div class="row-sub">Pick the light colours by hand instead of following the cover.</div></div>${switchHtml('ambientOverride', !!s.ambientOverride)}</div>
    <div class="amb-colors" id="amb-colors">
      <div class="color-row"><span>Primary <em id="amb-pct-p"></em></span><label class="well"><input type="color" data-ambient-color="ambientPrimary" aria-label="Primary light colour"><span class="well-dot" id="amb-well-p"></span></label></div>
      <div class="color-row"><span>Secondary <em id="amb-pct-s"></em></span><label class="well"><input type="color" data-ambient-color="ambientSecondary" aria-label="Secondary light colour"><span class="well-dot" id="amb-well-s"></span></label></div>
      <div class="slider-row"><label>Mix</label><input class="slider" type="range" min="15" max="85" step="1" data-range="ambientMix" aria-label="Primary and secondary mix"><span class="slider-val" data-val="ambientMix"></span></div>
    </div>
    <div class="divider"></div>
    <div class="group-label">Glow</div>
    <div class="slider-row"><label>Thickness</label><input class="slider" type="range" min="20" max="100" step="1" data-range="ambientThickness" aria-label="Glow thickness"><span class="slider-val" data-val="ambientThickness"></span></div>
    <div class="slider-row"><label>Softness</label><input class="slider" type="range" min="10" max="100" step="1" data-range="ambientGlow" aria-label="Glow softness"><span class="slider-val" data-val="ambientGlow"></span></div>
    <p class="panel-note">Colours follow the album cover, or your own palette when overridden. Music sync pulses the light on every lyric word. Lumen is painted on your desktop wallpaper, so it stays behind every app window and keeps working while Stamped sits in the tray.</p>
  `;
  updateAmbientPanel(el);
}

function updateAmbientPanel(el) {
  const s = S.settings;
  for (const k of ['ambient', 'ambientPulse', 'ambientOverride']) {
    const sw = el.querySelector(`[data-toggle="${k}"]`);
    if (!sw) continue;
    const on = k === 'ambientPulse' ? s.ambientPulse !== false : !!s[k];
    sw.classList.toggle('on', on);
    sw.setAttribute('aria-checked', String(on));
  }
  const gradient = s.ambientGradient !== false;
  const pulse = s.ambientPulse !== false;
  for (const btn of el.querySelectorAll('[data-ambient-gradient]')) {
    btn.classList.toggle('active', (btn.dataset.ambientGradient === '1') === gradient);
  }
  for (const btn of el.querySelectorAll('[data-ambient-pulse]')) {
    btn.classList.toggle('active', (btn.dataset.ambientPulse === '1') === pulse);
  }
  const colors = el.querySelector('#amb-colors');
  if (colors) colors.classList.toggle('is-off', !s.ambientOverride);

  const pal = paletteNow();
  const cover = S.player?.coverPalette;
  const album1 = pal.highlight || '#f1d6a8';
  const sec = cover?.secondary && cover.secondary.toLowerCase() !== '#ffffff' ? cover.secondary : null;
  const album2 = sec ? shiftHue(sec, 18, 1, 1) : shiftHue(album1, 46, 1.05, 0.98);
  const shown = {
    ambientPrimary: s.ambientOverride ? s.ambientPrimary || '#f1d6a8' : album1,
    ambientSecondary: s.ambientOverride ? s.ambientSecondary || '#7aa8ff' : album2,
  };
  for (const input of el.querySelectorAll('[data-ambient-color]')) {
    const k = input.dataset.ambientColor;
    input.value = shown[k];
    const dot = el.querySelector(k === 'ambientPrimary' ? '#amb-well-p' : '#amb-well-s');
    if (dot) dot.style.background = shown[k];
  }
  const mix = Math.round(Math.min(0.85, Math.max(0.15, s.ambientMix ?? 0.6)) * 100);
  const pctP = el.querySelector('#amb-pct-p');
  const pctS = el.querySelector('#amb-pct-s');
  if (pctP) pctP.textContent = gradient ? `${mix}%` : '100%';
  if (pctS) pctS.textContent = gradient ? `${100 - mix}%` : 'Off';
  const mixSlider = el.querySelector('[data-range="ambientMix"]');
  if (mixSlider) {
    mixSlider.value = String(mix);
    mixSlider.style.setProperty('--fill', `${((mix - 15) / 70) * 100}%`);
    const v = el.querySelector('[data-val="ambientMix"]');
    if (v) v.textContent = `${mix}/${100 - mix}`;
  }
  for (const k of ['ambientThickness', 'ambientGlow']) {
    const slider = el.querySelector(`[data-range="${k}"]`);
    if (!slider) continue;
    const pct = Math.round((s[k] ?? 0.5) * 100);
    slider.value = String(pct);
    slider.style.setProperty('--fill', `${((pct - 10) / 90) * 100}%`);
    const v = el.querySelector(`[data-val="${k}"]`);
    if (v) v.textContent = `${pct}%`;
  }
}

function effectiveDisplays() {
  const showOn = S.settings.showOn;
  return S.displays.map((d, i) => ({ ...d, enabled: showOn ? showOn.includes(d.key) : i === 0 }));
}

function syncScreenControls(el) {
  const s = S.settings || {};
  for (const sw of el.querySelectorAll('[data-toggle]')) {
    const k = sw.dataset.toggle;
    const on = !!s[k];
    sw.classList.toggle('on', on);
    sw.setAttribute('aria-checked', String(on));
  }
}


function hudArtSrc() {

  return S.art?.url || PREVIEW_ART;
}


function syncHudPreview(el = $('#panel-placement')) {
  const s = S.settings || {};
  const stage = el?.querySelector('#hud-stage');
  if (!stage) return;
  stage.style.setProperty('--hud-clock-x', `${Number(s.clockX ?? 50)}%`);
  stage.style.setProperty('--hud-clock-y', `${Number(s.clockY ?? 5)}%`);
  stage.style.setProperty('--hud-art-x', `${Number(s.artX ?? 50)}%`);
  stage.style.setProperty('--hud-art-y', `${Number(s.artY ?? 36)}%`);
  stage.style.setProperty('--hud-art-scale', String(Number(s.artSize ?? 1)));
  stage.style.setProperty('--hud-lyric-x', `${Number(s.lyricX ?? 50)}%`);
  stage.style.setProperty('--hud-lyric-y', `${Number(s.lyricY ?? 60.5)}%`);
  stage.style.setProperty('--hud-mark-x', `${Number(s.markX ?? 92)}%`);
  stage.style.setProperty('--hud-mark-y', `${Number(s.markY ?? 5)}%`);
  stage.classList.toggle('hud-noclock', s.showClock === false);
  const pal = paletteNow();
  stage.style.setProperty('--hud-hl-c', pal.highlight || '#f1d6a8');
  stage.style.setProperty('--hud-font', fontStackFor(s));

  const artBox = el.querySelector('#hud-art');
  artBox?.classList.remove('is-video');
  const src = hudArtSrc();
  if (S.hudSrc !== src) {
    S.hudSrc = src;
    const ai = el.querySelector('#hud-art-img');
    if (ai) {
      if (src) ai.src = src;
      else ai.removeAttribute('src');
    }
  }
  S.hudDirty = true;
  const clockEl = el.querySelector('#hud-clock');
  if (clockEl) {
    const d = new Date();
    const hh = d.getHours() % 12 || 12;
    const mm = String(d.getMinutes()).padStart(2, '0');
    clockEl.textContent = `${hh}:${mm}  ${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`;
  }
  const lyricEl = el.querySelector('#hud-lyric');
  if (lyricEl) {
    const lines = (previewLyrics() || EMPTY_LYRICS).lines || [];
    const line = lines.find((l) => (l.words || []).length);
    const text = line ? line.words.map((w) => w.text).join(' ') : 'Your lyrics show here';
    lyricEl.textContent = text.length > 42 ? `${text.slice(0, 40).trimEnd()}…` : text;
  }
  const ranges = {
    blurStrength: [Math.round(Number(s.blurStrength ?? 60)), 0, 100, `${Math.round(Number(s.blurStrength ?? 60))}%`],
    transitionMs: [Math.round(Number(s.transitionMs ?? 900)), 200, 2400, `${(Math.round(Number(s.transitionMs ?? 900)) / 1000).toFixed(2)}s`],
  };
  for (const input of el.querySelectorAll('[data-placement-range]')) {
    const k = input.dataset.placementRange;
    const [v, lo, hi, label] = ranges[k] || [0, 0, 100, ''];
    input.value = String(v);
    input.style.setProperty('--fill', `${((v - lo) / (hi - lo || 1)) * 100}%`);
    const out = el.querySelector(`[data-placement-val="${k}"]`);
    if (out) out.textContent = label;
  }
  const type = s.blurType || 'gaussian';
  for (const chip of el.querySelectorAll('[data-blur-type]')) {
    chip.classList.toggle('active', chip.dataset.blurType === type);
  }
  const tx = txName();
  for (const chip of el.querySelectorAll('[data-transition]')) {
    chip.classList.toggle('active', chip.dataset.transition === tx);
  }
  const clockSwitch = el.querySelector('[data-toggle="showClock"]');
  if (clockSwitch) {
    const on = s.showClock !== false;
    clockSwitch.classList.toggle('on', on);
    clockSwitch.setAttribute('aria-checked', String(on));
  }
}

function syncPlacementControls(el) {
  syncScreenControls(el);
  syncHudPreview(el);
}

function renderPlacementPanel() {
  const el = $('#panel-placement');
  if (!S.panelKeys.placementBuilt) {
    S.panelKeys.placementBuilt = true;
    S.hudSrc = null;
    const blurTypes = [
      ['gaussian', 'Gaussian'],
      ['soft', 'Soft'],
      ['frosted', 'Frosted'],
      ['dreamy', 'Dreamy'],
      ['none', 'None'],
    ]
      .map(([id, name]) => `<button class="filter-chip" data-blur-type="${id}">${name}</button>`)
      .join('');
    const txChips = TRANSITION_CHIPS.map(([id, name]) => `<button class="filter-chip" data-transition="${id}">${name}</button>`).join('');
    el.innerHTML = `
      <div class="group-label panel-first">HUD layout</div>
      <div class="hud-stage" id="hud-stage" data-keep-open>
        <div class="hud-bg"><canvas id="hud-viz" width="160" height="90"></canvas></div>
        <div class="hud-shade"></div>
        <div class="hud-clock" id="hud-clock" data-hud-drag="clock" data-tip="Drag to move the clock"></div>
        <div class="hud-art" id="hud-art" data-hud-drag="art" data-tip="Drag to move the album art">
          <img id="hud-art-img" alt="" draggable="false">
          <video id="hud-art-video" muted loop playsinline></video>
          <span class="hud-ring"></span>
          <span class="hud-handle" id="hud-handle" data-hud-drag="size" data-tip="Drag to resize"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 15.5l7-7M8.6 9.6v.1M15.4 14.4v.1"/></svg></span>
        </div>
        <div class="hud-lyric" id="hud-lyric" data-hud-drag="lyric" data-tip="Drag to move the lyrics"></div>
        <div class="hud-mark" id="hud-mark" data-hud-drag="mark" data-tip="Drag to move the watermark">
          <svg viewBox="0 0 32 32" fill="none"><rect x="2.5" y="2.5" width="27" height="27" rx="9" stroke="currentColor" stroke-width="2.2"/><path d="M10.4 11.2c1.3-.9 3-1.4 5-1.4 3.2 0 5.6 1.5 5.9 4.4.2 2.4-1.3 3.7-3.6 4.2l-3.1.7c-.9.2-1.4.5-1.4 1 0 .7.7 1.1 1.9 1.1 1.5 0 2.8-.5 3.9-1.5l1.6 2.1c-1.6 1.4-3.6 2.1-5.9 2.1-3.4 0-5.8-1.6-6-4.4-.2-2.4 1.3-3.7 3.7-4.2l3.1-.7c.9-.2 1.3-.5 1.3-1 0-.6-.6-1-1.7-1-1.2 0-2.3.4-3.2 1.1z" fill="currentColor"/></svg>
          <span>Stamped</span>
        </div>
      </div>
      <p class="panel-note hud-hint">Drag the clock, album art, lyrics or watermark to place them. Drag the corner dot to resize the art. Scroll on the preview to change blur, or on the art to resize.</p>
      <div class="row-toggle"><div><div class="row-title">Show clock and date</div><div class="row-sub">On the wallpaper and lock screen.</div></div>${switchHtml('showClock', S.settings?.showClock !== false)}</div>
      <div class="group-label">Backdrop blur</div>
      <div class="motion-row" data-keep-open>${blurTypes}</div>
      <div class="slider-row"><label>Blur strength</label><input class="slider" data-placement-range="blurStrength" type="range" min="0" max="100" step="1" aria-label="Blur strength"><span class="slider-val" data-placement-val="blurStrength"></span></div>
      <div class="group-label">Song change transition</div>
      <div class="motion-row" data-keep-open>${txChips}</div>
      <div class="slider-row"><label>Transition speed</label><input class="slider" data-placement-range="transitionMs" type="range" min="200" max="2400" step="50" aria-label="Transition speed"><span class="slider-val" data-placement-val="transitionMs"></span></div>
      <p class="panel-note">Applies to the album cover and lyrics when the song changes.</p>
      <div class="aes-foot"><button class="ghost-pill" data-act="reset-placement">Reset layout</button></div>
    `;
  }
  syncPlacementControls(el);
}

const FPS_CHIPS = [[30, '30'], [60, '60'], [120, '120']];
const QUALITY_CHIPS = [['720p', '720p'], ['1080p', '1080p'], ['1440p', '1440p']];
const USAGE_CHIPS = [['eco', 'Low usage'], ['balanced', 'Balanced'], ['ultra', 'Ultra']];

function renderStatsPanel(force = false) {
  const el = $('#panel-stats');
  if (!el) return;
  if (!S.panelKeys.statsBuilt) {
    S.panelKeys.statsBuilt = true;
    const chips = (attr, list) => list.map(([id, name]) => `<button class="filter-chip" ${attr}="${id}">${name}</button>`).join('');
    el.innerHTML = `
      <div class="group-label panel-first">Live usage</div>
      <div class="stats-grid" data-keep-open>
        <div class="stat-card"><span class="stat-num" data-stat="fps">–</span><span class="stat-label">FPS</span></div>
        <div class="stat-card"><span class="stat-num" data-stat="frame">–</span><span class="stat-label">Frame ms</span></div>
        <div class="stat-card"><span class="stat-num" data-stat="gpu">–</span><span class="stat-label">GPU load</span></div>
        <div class="stat-card"><span class="stat-num" data-stat="draws">–</span><span class="stat-label">Draws/s</span></div>
        <div class="stat-card"><span class="stat-num" data-stat="cpu">–</span><span class="stat-label">CPU</span></div>
        <div class="stat-card"><span class="stat-num" data-stat="ram">–</span><span class="stat-label">RAM</span></div>
      </div>
      <div class="group-label">Frame rate</div>
      <div class="motion-row" data-keep-open>${chips('data-fps', FPS_CHIPS)}</div>
      <div class="slider-row"><label>FPS limit</label><input class="slider" data-stats-range="fps" type="range" min="24" max="120" step="1" aria-label="FPS limit"><span class="slider-val" data-stats-val="fps"></span></div>
      <div class="group-label">Render quality</div>
      <div class="motion-row" data-keep-open>${chips('data-quality', QUALITY_CHIPS)}</div>
      <div class="group-label">Usage mode</div>
      <div class="motion-row" data-keep-open>${chips('data-usage', USAGE_CHIPS)}</div>
      <p class="panel-note">Low usage draws 2 backdrop layers and skips extra backdrop redraws. Render quality sets the wallpaper and backdrop resolution. Frame rate is the animation target.</p>
    `;
  }
  syncStatsControls(el);
  S.stats.at = 0;
  updateStatsTiles();
  void force;
}

function syncStatsControls(el) {
  const s = S.settings || {};
  const fps = Math.round(Number(s.fps) || 60);
  for (const c of el.querySelectorAll('[data-fps]')) c.classList.toggle('active', Number(c.dataset.fps) === fps);
  for (const c of el.querySelectorAll('[data-quality]')) c.classList.toggle('active', c.dataset.quality === (s.renderQuality || '1080p'));
  for (const c of el.querySelectorAll('[data-usage]')) c.classList.toggle('active', c.dataset.usage === (s.usageMode || 'eco'));
  const r = el.querySelector('[data-stats-range="fps"]');
  if (r) {
    r.value = String(fps);
    r.style.setProperty('--fill', `${((fps - 24) / 96) * 100}%`);
    const v = el.querySelector('[data-stats-val="fps"]');
    if (v) v.textContent = `${fps} fps`;
  }
}

function updateStatsTiles() {
  const el = $('#panel-stats');
  if (!el) return;
  const st = S.stats;
  const set = (k, text) => {
    const n = el.querySelector(`[data-stat="${k}"]`);
    if (n) n.textContent = text;
  };
  set('fps', st.fps ? `${Math.round(st.fps)}` : '–');
  set('frame', st.frameMs ? st.frameMs.toFixed(1) : '–');
  set('gpu', st.fps ? `${Math.min(100, Math.round(st.gpu))}%` : '–');
  set('draws', st.fps ? `${Math.round(st.drawsSec)}` : '–');
  set('cpu', st.cpu ? `${st.cpu.toFixed(1)}%` : '–');
  set('ram', st.ram ? `${Math.round(st.ram)} MB` : '–');
}

function measureStats(now) {
  const st = S.stats;
  if (S.panel !== 'stats') return;
  if (!st.at) {
    st.at = now;
    st.frames = 0;
    st.draws = 0;
    st.work = 0;
    return;
  }
  const dt = now - st.at;
  if (dt < 250) return;
  const fpsNow = (st.frames * 1000) / dt;
  st.fps = fpsNow;
  st.frameMs = fpsNow > 0 ? 1000 / fpsNow : 0;
  const budget = st.frames * (1000 / fpsTarget());
  st.gpu = budget > 0 ? Math.min(100, (st.work / budget) * 100) : 0;
  st.drawsSec = (st.draws * 1000) / dt;
  st.at = now;
  st.frames = 0;
  st.draws = 0;
  st.work = 0;
  if (now - st.lastPoll > 900 && !st.polling) {
    st.lastPoll = now;
    st.polling = true;
    invoke('perf_stats')
      .then((r) => {
        if (r) {
          st.cpu = Number(r.cpu) || 0;
          st.ram = Number(r.ramMb) || 0;
        }
      })
      .catch(() => {})
      .finally(() => {
        st.polling = false;
      });
  }
  updateStatsTiles();
}

function renderScreenPanel(force) {
  const el = $('#panel-screen');
  const s = S.settings;
  const mac = S.platform === 'macos';
  const displays = effectiveDisplays();
  const key = JSON.stringify({
    platform: S.platform,
    showLyrics: s.showLyrics,
    showWhenUnlocked: s.showWhenUnlocked,
    keepAwake: s.keepAwake,
    wallpaper: s.wallpaper,
    displays: displays.map((d) => [d.key, d.name, d.enabled]),
  });
  if (!force && S.panelKeys.screen === key) {
    syncScreenControls(el);
    return;
  }
  S.panelKeys.screen = key;
  const rows = displays
    .map(
      (d) =>
        `<div class="display-row"><span class="display-name">${esc(d.name)}</span><button class="switch ${d.enabled ? 'on' : ''}" role="switch" aria-checked="${d.enabled}" aria-label="${esc(d.name)}" data-display="${esc(d.key)}"><span></span></button></div>`,
    )
    .join('');
  const firstRow = mac
    ? `<div class="row-toggle"><div><div class="row-title">Show lyrics while unlocked</div><div class="row-sub">Off keeps them to the lock screen.</div></div>${switchHtml('showWhenUnlocked', s.showWhenUnlocked !== false)}</div>`
    : `<div class="row-toggle"><div><div class="row-title">Show lyrics</div><div class="row-sub">While Spotify, Liner or Apple Music is playing.</div></div>${switchHtml('showLyrics', s.showLyrics)}</div>`;
  el.innerHTML = `
    <div class="row-toggle"><div><div class="row-title">Album art wallpaper</div><div class="row-sub">Flowing cover colours, framed art and lyrics on your desktop. Also sets the lock screen.</div></div>${switchHtml('wallpaper', s.wallpaper !== false)}</div>
    ${firstRow}
    <div class="row-toggle"><div><div class="row-title">Keep the screen awake</div><div class="row-sub">While music is playing.</div></div>${switchHtml('keepAwake', s.keepAwake)}</div>
    <div class="divider"></div>
    <div class="group-label">Show on</div>
    ${rows}
  `;
  syncScreenControls(el);
}

function renderAestheticsPanel(force) {
  const el = $('#panel-aesthetics');
  const s = S.settings;
  if (!S.panelKeys.aesthetics) {
    S.panelKeys.aesthetics = true;
    el.innerHTML = `
      <div class="row-toggle"><div><div class="row-title">Match the album cover</div><div class="row-sub">Lyric colours follow the dominant colour of the art.</div></div><button class="switch" role="switch" aria-label="Match the album cover" data-toggle="matchCover"><span></span></button></div>
      <div class="divider"></div>
      <div class="color-row"><span>Lyric text</span><label class="well"><input type="color" data-color="lyricColor" aria-label="Lyric text colour"><span class="well-dot"></span></label></div>
      <div class="color-row"><span>Highlight</span><label class="well"><input type="color" data-color="highlightColor" aria-label="Highlight colour"><span class="well-dot"></span></label></div>
      <div class="color-row"><span>Secondary text</span><label class="well"><input type="color" data-color="secondaryColor" aria-label="Secondary text colour"><span class="well-dot"></span></label></div>
      <div class="color-row"><span>Clock text</span><label class="well"><input type="color" data-color="clockColor" aria-label="Clock colour"><span class="well-dot"></span></label></div>
      <div class="aes-foot"><button class="ghost-pill" data-act="reset-colors">Reset colors</button></div>
      <p class="panel-note">The phone-screen styles always use Apple's own colors.</p>
    `;
  }
  el.querySelector('[data-toggle="matchCover"]').classList.toggle('on', !!s.matchCover);
  el.querySelector('[data-toggle="matchCover"]').setAttribute('aria-checked', String(!!s.matchCover));
  const pal = paletteNow();
  for (const row of el.querySelectorAll('[data-color]')) {
    const k = row.dataset.color;
    row.value = s[k];
    const dot = row.parentElement.querySelector('.well-dot');
    const isText = s.matchCover && pal && k !== 'clockColor';
    dot.style.background = isText ? pal[k === 'lyricColor' ? 'text' : k === 'highlightColor' ? 'highlight' : 'secondary'] : s[k] || '#ffffff';
  }
  void force;
}

function checkRow(ok, title, sub = '', pending = false) {
  return `<div class="check-row ${ok ? 'ok' : pending ? 'pending' : ''}"><span class="check-dot">${ok ? CHECK : ''}</span><div><div class="check-title">${esc(title)}</div>${sub ? `<div class="check-sub">${esc(sub)}</div>` : ''}</div></div>`;
}

function renderPlayerPanel(force = false) {
  const el = $('#pop-player');
  if (el.hidden && !force) return;
  const p = S.player || {};
  const chosen = chosenProvider();
  const activeSrc = p.source === 'apple' || p.source === 'liner' || p.source === 'spotify' ? p.source : '';

  const shownSrc = chosen !== 'auto' ? chosen : activeSrc;
  const meta = shownSrc ? PROVIDER_META[shownSrc] : null;
  const name = meta ? meta.name : 'Auto';
  const open = shownSrc ? isProviderRunning(shownSrc) : !!(p.spotifyOpen || p.appleOpen || p.linerOpen);
  const icon = meta ? meta.icon : d2Icon('music-note-2-bold-duotone');
  const track = p.track;
  const lyr = p.lyricsState || 'idle';
  const shift = Number(p.shiftSecs) || 0;
  const customSync = !!S.settings?.customSyncEnabled;
  const preview = previewing();
  const instKey = ['spotify', 'apple', 'liner'].map((id) => (isProviderInstalled(id) ? 1 : 0)).join('');
  const key = JSON.stringify([S.platform, chosen, shownSrc, open, p.playing, track?.title, track?.artist, lyr, shift, customSync, preview, instKey]);
  if (!force && key === S.playerPanelKey) return;
  S.playerPanelKey = key;

  const checks = [];
  if (track) {
    if (shownSrc) checks.push(checkRow(isProviderRunning(shownSrc) || track.source === shownSrc, `${name} is open`));
    if (S.platform === 'macos' && shownSrc) checks.push(checkRow(open || !!track, "Stamped can read what's playing"));
    checks.push(checkRow(true, `Playing “${track.title}”`, track.artist));
    if (lyr === 'word') checks.push(checkRow(true, 'Lyrics found, timed by word'));
    else if (lyr === 'line') checks.push(checkRow(true, 'Lyrics found, timed line by line'));
    else if (lyr === 'searching') checks.push(checkRow(false, 'Looking for lyrics…', '', true));
    else checks.push(checkRow(false, 'No synced lyrics for this song', 'The words still show line by line on their own timing.'));
  } else {
    if (shownSrc) checks.push(checkRow(isProviderRunning(shownSrc), `${name} is open`));
    if (S.platform === 'macos' && shownSrc) checks.push(checkRow(open, "Stamped can read what's playing"));
    checks.push(checkRow(false, 'Nothing playing right now'));
    if (preview) checks.push(checkRow(true, 'Style preview', 'Playing the sample song “The One That Got Away” so every style can be tried.'));
  }

  let statusText = 'Not open';
  let statusOn = false;
  if (track && (lyr === 'word' || lyr === 'line')) {
    statusText = 'Synced';
    statusOn = true;
  } else if (track && lyr === 'searching') {
    statusText = 'Looking for lyrics';
  } else if (preview) {
    statusText = 'Preview';
    statusOn = true;
  } else if (track) {
    statusText = 'No lyrics yet';
  } else if (chosen !== 'auto' && !isProviderInstalled(chosen)) {
    statusText = 'Not installed';
  } else if (open) {
    statusText = 'Waiting for music';
  }

  const provButtons = PROVIDER_IDS.map((id) => {
    const m = id === 'auto' ? null : PROVIDER_META[id];
    const inst = id === 'auto' || isProviderInstalled(id);
    const label = m ? m.name : 'Auto';
    const ic = m ? m.icon : d2Icon('music-note-2-bold-duotone');
    const tip = id === 'auto' ? 'Auto (use whichever player is playing)' : inst ? `${label} (use this player)` : `${label} (not installed)`;
    return `<button class="pp-prov ${chosen === id ? 'active' : ''} ${inst ? '' : 'missing'}" data-provider-pick="${id}" type="button" data-tip="${esc(tip)}">${ic}<span>${label}</span></button>`;
  }).join('');

  const abs = Math.abs(shift).toFixed(1);
  const shiftLabel = shift === 0 ? 'Lyrics on their own timing' : `Lyrics ${abs} s ${shift > 0 ? 'ahead' : 'behind'}`;
  el.innerHTML = `
    <div class="pp-head">
      <div class="pp-icon ${shownSrc || 'auto'}">${icon}</div>
      <div><div class="pp-name">${name}</div><div class="pp-status"><span class="dot-status ${statusOn ? 'on' : ''}"></span>${statusText}</div></div>
    </div>
    <div class="group-label pp-prov-label">Player</div>
    <div class="pp-prov-row">${provButtons}</div>
    <p class="pp-prov-note">${chosen === 'auto' ? 'Follows whichever player is playing.' : `Uses ${PROVIDER_META[chosen].name}. Click it again for Auto.`}</p>
    <div class="pp-checks">${checks.join('')}</div>
    <div class="nudge-card">
      <div class="nudge-row">
        <button class="nudge-btn" data-act="nudge" data-delta="-1" aria-label="Lyrics 0.1 seconds earlier">${nudgeIcon(false)}</button>
        <div class="nudge-mid"><div class="nudge-val">${Number(shift.toFixed(1))} s</div><div class="nudge-sub">${shiftLabel}</div></div>
        <button class="nudge-btn" data-act="nudge" data-delta="1" aria-label="Lyrics 0.1 seconds later">${nudgeIcon(true)}</button>
      </div>
      <div class="nudge-note">${customSync ? 'Stays on for every song.' : 'Resets with the next song.'}</div>
    </div>
    <div class="row-toggle" style="margin-top:6px"><div><div class="row-title">Custom sync</div><div class="row-sub">Keeps your timing for every song.</div></div>${switchHtml('customSyncEnabled', customSync)}</div>
    <div class="divider pad"></div>
    <div class="dc-card">
      <div class="dc-title" style="margin-top:0">Stamped community</div>
      <p class="dc-sub">Style ideas, early builds and bug reports. Free, no license keys.</p>
      <button class="dc-btn" data-act="join-discord">${DISCORD}<span>Open Discord</span></button>
    </div>
    ${S.platform === 'macos' ? `<div class="divider pad"></div><button class="ghost-pill" data-act="permission">Ask for permission again</button>` : ''}
  `;
}

function refreshPlayerPanel() {
  if (S.popover === 'player') renderPlayerPanel();
}


function wireUi() {

  const tabIcons = {
    ambient: I_SUN,
    text: I_TEXT,
    font: I_FONT,
    aesthetics: I_DROP,
    placement: I_MOVE,
    screen: I_MONITOR,
    stats: I_STATS,
  };
  for (const tab of $$('.tab')) tab.innerHTML = tabIcons[tab.dataset.panel] || '';
  const prevBtn = $('#prev-style');
  if (prevBtn) prevBtn.innerHTML = I_LEFT;
  const nextBtn = $('#next-style');
  if (nextBtn) nextBtn.innerHTML = I_RIGHT;
  const sheetBtn = $('#sheet-close');
  if (sheetBtn) sheetBtn.innerHTML = I_CLOSE;

  for (const btn of $$('.svc[data-provider]')) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onProviderClick(btn.dataset.provider);
    });
  }
  $('#install-cancel').addEventListener('click', () => closeInstallModal());
  $('#install-scrim').addEventListener('click', () => closeInstallModal());
  $('#install-download').addEventListener('click', () => {
    if (!installProvider) return;
    const meta = PROVIDER_META[installProvider];
    invoke('open_provider_install', { provider: installProvider }).catch(console.error);
    $('#install-note').textContent = `Opened the ${meta.name} download page in your browser. Install it, open it once, then press Check again.`;
  });
  $('#install-check').addEventListener('click', () => {
    checkInstallAgain().catch(console.error);
  });
  $('#btn-close').addEventListener('click', () => invoke('win_hide'));
  $('#btn-min').addEventListener('click', () => invoke('win_minimize'));
  $('#btn-max').addEventListener('click', () => invoke('win_toggle_maximize'));
  $('#tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) setPanel(tab.dataset.panel);
  });
  $('#player-pill').addEventListener('click', (e) => {
    if (e.target.closest('.svc')) return;
    setPopover('player');
  });
  $('#btn-discord').addEventListener('click', () => setPopover('player'));

  $('#prev-style').addEventListener('click', () => cycleStyle(-1));
  $('#next-style').addEventListener('click', () => cycleStyle(1));
  $('#btn-select').addEventListener('click', () => {
    if (S.settings.style !== S.settings.previewStyle) updateSettings({ style: S.settings.previewStyle });
  });
  $('#btn-pin').addEventListener('click', () => {
    const id = S.settings.previewStyle;
    const list = S.settings.pinned || [];
    updateSettings({ pinned: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] });
  });

  $('#btn-styles').addEventListener('click', () => openSheet());
  const applyBtn = $('#pk-apply');
  if (applyBtn) {
    applyBtn.addEventListener('click', () => {
      if (S.settings.style !== S.settings.previewStyle) updateSettings({ style: S.settings.previewStyle });
      closeSheet();
    });
  }
  $('#sheet-close').addEventListener('click', () => closeSheet());
  $('#sheet-scrim').addEventListener('click', () => closeSheet());

  $('#style-filters').addEventListener('click', (e) => {
    const chip = e.target.closest('.pk-tab');
    if (!chip) return;
    S.filter = chip.dataset.family;
    buildFilters();
    refreshTiles();
  });

  $('#panel-text').addEventListener('input', (e) => {
    const styleRange = e.target.closest('[data-style-range]');
    if (styleRange) {
      const k = styleRange.dataset.styleRange;
      const raw = Number(styleRange.value);
      updateStyleCfg({ [k]: k === 'lines' ? Math.round(raw) : raw / 100 });
      return;
    }
    if (e.target.matches('.slider')) updateSettings({ size: Number(e.target.value) / 100 });
  });
  $('#panel-text').addEventListener('click', (e) => {
    const fx = e.target.closest('[data-hlfx]');
    if (fx) {
      updateSettings({ highlightFx: fx.dataset.hlfx });
      return;
    }
    const chip = e.target.closest('[data-motion]');
    if (chip) {
      updateSettings({ textMotion: chip.dataset.motion });
      return;
    }
    const align = e.target.closest('[data-style-align]');
    if (align) {
      updateStyleCfg({ align: align.dataset.styleAlign });
      return;
    }
    if (e.target.closest('[data-act="reset-style"]')) updateStyleCfg({ ...DEFAULT_STYLE_CFG });
    if (e.target.closest('[data-act="reset-size"]')) updateSettings({ size: 1 });
  });

  $('#panel-font').addEventListener('click', (e) => {
    const del = e.target.closest('[data-font-del]');
    if (del) {
      removeCustomFont(del.dataset.fontDel);
      return;
    }
    const row = e.target.closest('.font-row');
    if (row) {
      updateSettings({ font: row.dataset.font });
      return;
    }
    const act = e.target.closest('[data-act]');
    if (act?.dataset.act === 'font-file') $('#font-file').click();
    else if (act?.dataset.act === 'font-url') addFontFromUrl();
  });
  $('#panel-font').addEventListener('input', (e) => {
    if (e.target.id === 'font-url') S.fontUrlDraft = e.target.value;
  });
  $('#panel-font').addEventListener('keydown', (e) => {
    if (e.target.id === 'font-url' && e.key === 'Enter') {
      e.preventDefault();
      addFontFromUrl();
    }
  });
  $('#font-file').addEventListener('change', async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    for (const f of files) await addFontFile(f);
  });

  $('#panel-ambient').addEventListener('click', (e) => {
    const segG = e.target.closest('[data-ambient-gradient]');
    if (segG) {
      updateSettings({ ambientGradient: segG.dataset.ambientGradient === '1' });
      return;
    }
    const segP = e.target.closest('[data-ambient-pulse]');
    if (segP) {
      updateSettings({ ambientPulse: segP.dataset.ambientPulse === '1' });
      return;
    }
    const sw = e.target.closest('[data-toggle]');
    if (sw) {
      const k = sw.dataset.toggle;
      updateSettings({ [k]: !S.settings[k] });
    }
  });
  $('#panel-ambient').addEventListener('input', (e) => {
    if (e.target.dataset.ambientColor) {
      const k = e.target.dataset.ambientColor;
      updateSettings({ ambientOverride: true, [k]: e.target.value });
      return;
    }
    const k = e.target.dataset.range;
    if (k) updateSettings({ [k]: Math.round(Number(e.target.value)) / 100 });
  });

  $('#panel-screen').addEventListener('click', (e) => {
    const sw = e.target.closest('[data-toggle]');
    if (sw) {
      const k = sw.dataset.toggle;
      updateSettings({ [k]: !S.settings[k] });
      return;
    }
    const row = e.target.closest('[data-display]');
    if (row) {
      const key = row.dataset.display;
      const cur = effectiveDisplays().filter((d) => d.enabled).map((d) => d.key);
      const next = cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key];
      updateSettings({ showOn: next });
    }
  });

  $('#panel-placement').addEventListener('click', (e) => {
    const blur = e.target.closest('[data-blur-type]');
    if (blur) {
      updateSettings({ blurType: blur.dataset.blurType });
      return;
    }
    const tx = e.target.closest('[data-transition]');
    if (tx) {
      updateSettings({ transition: tx.dataset.transition });
      return;
    }
    if (e.target.closest('[data-act="reset-placement"]')) {
      updateSettings({ clockX: 50, clockY: 5, showClock: true, artX: 50, artY: 36, artSize: 1, lyricX: 50, lyricY: 60.5, markX: 92, markY: 5, blurStrength: 60, blurType: 'frosted', transition: 'smooth', transitionMs: 900 });
      return;
    }
    if (e.target.closest('[data-toggle="showClock"]')) {
      updateSettings({ showClock: S.settings.showClock === false });
    }
  });
  $('#panel-placement').addEventListener('input', (e) => {
    const range = e.target.closest('[data-placement-range]');
    if (!range) return;
    const k = range.dataset.placementRange;
    const raw = Number(range.value);
    if (k === 'artSize') updateSettings({ artSize: raw / 100 });
    else updateSettings({ [k]: raw });
  });

  $('#panel-aesthetics').addEventListener('click', (e) => {
    if (e.target.closest('[data-toggle="matchCover"]')) {
      updateSettings({ matchCover: !S.settings.matchCover });
    } else if (e.target.closest('[data-act="reset-colors"]')) {
      updateSettings({ lyricColor: '#f3ead8', highlightColor: '#f1d6a8', secondaryColor: '#e6ebf5', clockColor: '#ffffff', matchCover: false });
    }
  });
  $('#panel-aesthetics').addEventListener('input', (e) => {
    const k = e.target.dataset.color;
    if (k) updateSettings({ [k]: e.target.value });
  });

  $('#panel-stats').addEventListener('click', (e) => {
    const f = e.target.closest('[data-fps]');
    if (f) {
      updateSettings({ fps: Number(f.dataset.fps) });
      return;
    }
    const q = e.target.closest('[data-quality]');
    if (q) {
      updateSettings({ renderQuality: q.dataset.quality });
      return;
    }
    const u = e.target.closest('[data-usage]');
    if (u) {
      updateSettings({ usageMode: u.dataset.usage });
      return;
    }
  });
  $('#panel-stats').addEventListener('input', (e) => {
    const r = e.target.closest('[data-stats-range="fps"]');
    if (r) updateSettings({ fps: Number(r.value) });
  });

  $('#pop-player').addEventListener('click', (e) => {
    const pick = e.target.closest('[data-provider-pick]');
    if (pick) {
      const id = pick.dataset.providerPick;
      if (id !== 'auto' && !isProviderInstalled(id)) {
        openInstallModal(id);
        return;
      }
      updateSettings({ provider: id });
      return;
    }
    const sw = e.target.closest('[data-toggle="customSyncEnabled"]');
    if (sw) {
      updateSettings({ customSyncEnabled: !S.settings.customSyncEnabled });
      return;
    }
    const nudge = e.target.closest('[data-act="nudge"]');
    if (nudge) {
      invoke('nudge_shift', { delta: Number(nudge.dataset.delta) }).catch(console.error);
      return;
    }
    if (e.target.closest('[data-act="permission"]')) invoke('refresh_player');
    if (e.target.closest('[data-act="join-discord"]')) invoke('open_discord').catch(console.error);
  });

  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!S.panel && !S.popover) return;
      if (e.target.closest('[data-keep-open], .tab, #player-pill, #btn-discord, #install-modal')) return;
      closeOverlays();
    },
    true,
  );

  window.addEventListener('focus', () => {
    S.focused = true;
    syncAway();
    syncVideoPlayback();
    S.bgDirty = true;
    if (slowMode) scheduleFrame(0);
  });
  window.addEventListener('blur', () => {
    S.focused = false;
    syncAway();
    syncVideoPlayback();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      lastBg = 0;
      lastRender = 0;
      syncVideoPlayback();
      scheduleFrame(0);
    } else {
      syncVideoPlayback();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea')) return;
    if (e.key === 'Escape') {
      if (!$('#install-modal').hidden) closeInstallModal();
      else if (!$('#style-sheet').hidden) closeSheet();
      else closeOverlays();
    } else if (e.key === 'ArrowLeft') {
      cycleStyle(-1);
    } else if (e.key === 'ArrowRight') {
      cycleStyle(1);
    }
  });

  let rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      if (S.settings) mountPreview();
    }, 120);
  });
}


let lastBg = 0;
let lastHudViz = 0;
let lastTick = 0;
let lastRender = 0;
let lastFocusCheck = 0;
let uiFrame = 0;
let rafId = 0;
let slowId = 0;
let slowMode = false;

function scheduleFrame(delay) {
  cancelAnimationFrame(rafId);
  clearTimeout(slowId);
  if (delay) {
    slowId = setTimeout(() => {
      rafId = requestAnimationFrame(frame);
    }, delay);
  } else {
    rafId = requestAnimationFrame(frame);
  }
}

function frame(now) {
  if (document.hidden || !S.settings) {
    slowMode = true;
    scheduleFrame(600);
    return;
  }
  if (now - lastFocusCheck > 500) {
    lastFocusCheck = now;
    const f = document.hasFocus();
    if (f !== S.focused) {
      S.focused = f;
      syncAway();
      syncVideoPlayback();
      S.bgDirty = true;
      if (f && slowMode) scheduleFrame(0);
    }
  }
  syncDemoMode();
  const live = !!S.player?.track && S.player.playing;
  const full = S.focused || live;
  const gap = 1000 / fpsTarget();
  if (full && lastRender && now - lastRender < gap - 1.5) {
    scheduleFrame(0);
    return;
  }
  const workStart = performance.now();
  lastRender = now;
  slowMode = !full;
  uiFrame++;
  lastTick = now;
  if (full || S.bgDirty) {
    if (!videoLive() && (!lastBg || now - lastBg >= 66 || S.bgDirty)) {
      lastBg = now;
      drawBackdrop(now / 1000);
      S.stats.draws++;
    }
    S.bgDirty = false;
  }
  if (S.panel === 'placement' && (full || S.hudDirty)) {
    lastHudViz = now;
    S.hudDirty = false;
    drawHudViz(now / 1000);
  }
  const lyricsNow = previewLyrics();
  if (full && S.previewMount && lyricsNow) {
    try {
      const t = playerTime(now);
      S.previewMount.update(t);
      const li = lineAt(lyricsNow, t);
      if (li !== S.motionLine) {
        S.motionLine = li;
        if (li >= 0 && S.motionLayer) playMotion(S.motionLayer, S.settings.textMotion || 'smooth');
      }
    } catch (err) {
      console.error('preview update failed', err);
    }
  } else if (full && S.motionLine !== -1) {
    S.motionLine = -1;
  }

  if (full && !$('#style-sheet').hidden && S.tileHover) {
    const item = S.tileHover;
    const dur = S.previewData?.durationMs || 51000;
    try {
      item.mount?.update?.((item.sampleT + (now - item.hoverStart) * 0.9) % dur);
    } catch (err) {
      console.error('tile update failed', err);
    }
  }
  if (full) {
    S.stats.frames++;
    S.stats.work += performance.now() - workStart;
  }
  measureStats(now);
  scheduleFrame(full ? 0 : 900);
}


function wireHudEditor() {
  const panel = $('#panel-placement');
  let drag = null;
  let pending = null;
  let wheelT = 0;

  const flush = () => {
    if (!pending) return;
    const patch = pending;
    pending = null;
    updateSettings(patch);
  };


  const queue = (patch) => {
    pending = { ...(pending || {}), ...patch };
  };
  const queueWheel = (patch) => {
    queue(patch);
    clearTimeout(wheelT);
    wheelT = setTimeout(() => {
      wheelT = 0;
      flush();
    }, 140);
  };

  panel.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('[data-hud-drag]');
    if (!handle || e.button !== 0) return;
    const stage = panel.querySelector('#hud-stage');
    if (!stage) return;
    const kind = handle.dataset.hudDrag;
    const sr = stage.getBoundingClientRect();
    const px = e.clientX - sr.left;
    const py = e.clientY - sr.top;
    drag = { kind, stage, sr, pointerId: e.pointerId, moved: false };
    if (kind === 'clock') {
      const r = handle.getBoundingClientRect();
      drag.dx = e.clientX - r.left;
      drag.dy = e.clientY - r.top;
      drag.hw = r.width;
      handle.classList.add('is-dragging');
    } else if (kind === 'art') {
      const r = handle.getBoundingClientRect();
      drag.cx = r.left + r.width / 2 - sr.left;
      drag.cy = r.top + r.height / 2 - sr.top;
      drag.ox = px - drag.cx;
      drag.oy = py - drag.cy;
      handle.classList.add('is-dragging');
    } else if (kind === 'size') {
      const r = handle.closest('.hud-art').getBoundingClientRect();
      drag.cx = r.left + r.width / 2 - sr.left;
      drag.cy = r.top + r.height / 2 - sr.top;
      handle.closest('.hud-art')?.classList.add('is-dragging');
    } else {

      const r = handle.getBoundingClientRect();
      drag.ox = px - (r.left + r.width / 2 - sr.left);
      drag.oy = py - (r.top - sr.top);
      handle.classList.add('is-dragging');
    }
    try {
      handle.setPointerCapture(e.pointerId);
    } catch (err) {

    }
    stage.classList.add('is-dragging');
    e.preventDefault();
  });

  panel.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const { stage, sr } = drag;
    const W = sr.width;
    const H = sr.height;
    if (W < 8 || H < 8) return;
    const px = e.clientX - sr.left;
    const py = e.clientY - sr.top;
    if (drag.kind === 'clock') {
      const x = Math.max(0, Math.min(100, ((px - drag.dx + drag.hw / 2) / W) * 100));
      const y = Math.max(0, Math.min(100, ((py - drag.dy) / H) * 100));
      stage.style.setProperty('--hud-clock-x', `${x}%`);
      stage.style.setProperty('--hud-clock-y', `${y}%`);
      queue({ clockX: +x.toFixed(1), clockY: +y.toFixed(1) });
    } else if (drag.kind === 'art') {
      const x = Math.max(0, Math.min(100, ((px - drag.ox) / W) * 100));
      const y = Math.max(0, Math.min(100, ((py - drag.oy) / H) * 100));
      stage.style.setProperty('--hud-art-x', `${x}%`);
      stage.style.setProperty('--hud-art-y', `${y}%`);
      queue({ artX: +x.toFixed(1), artY: +y.toFixed(1) });
    } else if (drag.kind === 'size') {
      const half = Math.max(Math.abs(px - drag.cx), Math.abs(py - drag.cy));
      const size = Math.max(0.5, Math.min(1.6, (half * 2) / (0.43 * H)));
      stage.style.setProperty('--hud-art-scale', String(size));
      queue({ artSize: +size.toFixed(3) });
    } else {
      const x = Math.max(0, Math.min(100, ((px - drag.ox) / W) * 100));
      const y = Math.max(0, Math.min(100, ((py - drag.oy) / H) * 100));
      const key = drag.kind === 'lyric' ? 'lyric' : 'mark';
      stage.style.setProperty(`--hud-${key}-x`, `${x}%`);
      stage.style.setProperty(`--hud-${key}-y`, `${y}%`);
      queue(key === 'lyric' ? { lyricX: +x.toFixed(1), lyricY: +y.toFixed(1) } : { markX: +x.toFixed(1), markY: +y.toFixed(1) });
    }
    drag.moved = true;
  });

  const end = (e) => {
    if (!drag) return;
    if (e && e.pointerId !== undefined && e.pointerId !== drag.pointerId) return;
    const { stage } = drag;
    stage.classList.remove('is-dragging');
    stage.querySelectorAll('.is-dragging').forEach((n) => n.classList.remove('is-dragging'));
    drag = null;
    if (wheelT) {
      clearTimeout(wheelT);
      wheelT = 0;
    }
    flush();
  };
  panel.addEventListener('pointerup', end);
  panel.addEventListener('pointercancel', end);
  panel.addEventListener('lostpointercapture', end, true);


  panel.addEventListener(
    'wheel',
    (e) => {
      const stage = e.target.closest('#hud-stage');
      if (!stage) return;
      const dir = e.deltaY < 0 ? 1 : -1;
      if (e.target.closest('#hud-art, #hud-handle')) {
        const cur = Number(S.settings?.artSize ?? 1);
        const next = Math.max(0.5, Math.min(1.6, cur + dir * 0.03));
        if (next !== cur) {
          stage.style.setProperty('--hud-art-scale', String(next));
          queueWheel({ artSize: +next.toFixed(3) });
        }
      } else {
        const cur = Number(S.settings?.blurStrength ?? 60);
        const next = Math.max(0, Math.min(100, cur + dir * 3));
        if (next !== cur) queueWheel({ blurStrength: next });
      }
      e.preventDefault();
    },
    { passive: false },
  );
}

async function init() {
  wireChrome();
  wireUi();
  wireHudEditor();
  S.focused = document.hasFocus();
  S.previewAt = performance.now();
  S.previewData = await loadPreview().catch((err) => {
    console.error('preview lyrics failed', err);
    return null;
  });
  await on('settings:changed', (next) => applySettings(next));
  await on('player:state', (p) => applyPlayer(p));
  await on('player:tick', (tk) => applyTick(tk));
  await on('artwork:changed', (a) => {
    if (!a || !a.key) return;
    const art = {
      key: a.key,
      url: a.dataUrl || a.url || '',
      mime: a.mime || '',
      animated: !!a.animated,
      vizUrl: a.visualiserUrl || '',
      vizMime: a.visualiserMime || '',
      vizChecked: !!a.visualiserChecked,
    };
    rememberArt(a.key, art);
    if (!S.player?.track || a.key !== S.player.trackKey) return;
    if (S.demoMode) {
      // Menu open: keep the preview cover and lyrics, but let the live
      // visualiser backdrop follow the song like the wallpaper does.
      syncVizFor(a.key, art);
      return;
    }
    applyArt(art);
  });
  const boot = await invoke('get_boot_state');
  S.platform = boot.platform || 'windows';
  S.displays = boot.displays || [];
  S.discordUrl = boot.discordUrl || DISCORD_URL;
  S.installed = { ...S.installed, ...(boot.installed || {}) };
  S.customFonts = await loadCustomFonts();
  document.body.dataset.platform = S.platform;

  const tabLabels = {
    ambient: 'Lumen',
    text: 'Text',
    font: 'Font',
    aesthetics: 'Colours',
    placement: 'Placements',
    screen: S.platform === 'macos' ? 'Lock Screen' : 'Screen',
  };
  for (const tab of $$('.tab')) {
    const label = tabLabels[tab.dataset.panel] || tab.dataset.panel;
    tab.setAttribute('aria-label', label);
    setTip(tab, label);
  }
  if (boot.settings?.font?.startsWith('custom:') && !S.customFonts.some((f) => f.id === boot.settings.font)) {
    boot.settings.font = 'sf-pro';
    invoke('update_settings', { patch: { font: 'sf-pro' } }).catch((err) => console.error(err));
  }
  applySettings(boot.settings);
  buildFilters();
  buildTiles();
  applyPlayer(boot.player);
  refreshTiles();
  updateSelectButton();
  updatePinButton();
  scheduleFrame(0);
  document.body.classList.add('ready');
}

init().catch((err) => console.error('init failed', err));
