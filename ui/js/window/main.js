import { invoke, on, isTauri, DISCORD_URL } from '../shared/bridge.js';
import { FONTS, FAMILY_LABELS, styleById, avStyles, MOTIONS, setCustomFonts } from '../shared/catalog.js';
import { prepareLyrics, esc, applyVars, paletteFor, fontStackFor, loadPreview, lineAt } from '../shared/lyrics.js';
import { mountStyle } from '../styles/index.js';
import { artworkFor, DEFAULT_PALETTE } from '../shared/art.js';
import { paintBackdrop, LYRIC_BASE } from '../shared/backdrop.js';
import { loadCustomFonts, toFontEntry, registerCustomFont } from '../shared/customfonts.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.8l4.4 4.4L19 6.8"/></svg>';
const TACK = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9.3 3.2h5.4v.9l-.7 4.2 3.1 3.1v1.5h-4.4v6.3l-.7 1.9-.7-1.9v-6.3H6.2v-1.5l3.1-3.1-.7-4.2z"/></svg>';
const TACK_OUTLINE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M9.4 3.6h5.2M10.1 3.6l-.5 4.6-3 3.3v1.3h10.8v-1.3l-3-3.3-.5-4.6M12 12.8v6.4M12 19.2l-.9 1.6-.9-1.6"/></svg>';
const SPOTIFY = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#1ed760"/><path d="M6.5 9.2c3.8-1.1 7.9-.8 11.2 1.1M7.3 12.4c3.1-.9 6.5-.6 9.3 1M8 15.4c2.5-.7 5.2-.5 7.5.9" fill="none" stroke="#07130c" stroke-width="1.9" stroke-linecap="round"/></svg>';
const APPLE_MUSIC = '<svg viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" rx="6.5" fill="#fb2c46"/><path d="M10.6 16.4V8.3l6.2-1.4v7.9" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8.6" cy="16.6" r="2" fill="#fff"/><circle cx="14.8" cy="15" r="2" fill="#fff"/></svg>';
const LINER = '<svg viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#0d0d10"/><rect x="1" y="1" width="510" height="510" rx="111" fill="none" stroke="#fff" stroke-opacity="0.08" stroke-width="2"/><path transform="translate(112 144) scale(6.4)" d="M4 0C1.79086 0 0 1.79086 0 4V27.2081C0 30.2751 3.30951 32.201 5.97608 30.6859L13.9629 26.1478C16.6295 24.6327 19.939 26.5587 19.939 29.6256V31C19.939 33.2091 21.7298 35 23.939 35H41C43.2091 35 45 33.2091 45 31V27.5586C45 25.3494 43.2091 23.5586 41 23.5586H35.2783C33.0691 23.5586 31.2783 21.7677 31.2783 19.5586V10.0519C31.2783 6.98497 27.9688 5.05899 25.3022 6.57411L17.3153 11.1121C14.6488 12.6273 11.3393 10.7013 11.3393 7.63433V4C11.3393 1.79086 9.54843 0 7.33929 0H4Z" fill="#ffffff"/></svg>';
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
  art: { key: '', url: '', mime: '', image: '', palette: null, ready: false, animated: false, video: false },
  hudDirty: true,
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

/* ── Time helpers ──────────────────────────────────────────── */

function playerTime(now) {
  const p = S.player;
  if (!p || !p.track) return previewTime(now);
  let t = S.playerBase + (p.playing ? now - S.playerAt : 0);
  const dur = p.durationMs || p.track.durationMs || 0;
  if (dur > 0) t = Math.min(t, dur);
  return Math.max(0, t) + (p.shiftSecs || 0) * 1000;
}

/// Loops the built-in preview song from its first line whenever it starts.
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
  return !!lyricsKeyOf(S.player);
}

const EMPTY_LYRICS = { wordSynced: false, lines: [] };
const PREVIEW_ART = new URL('../../assets/preview.png', import.meta.url).href;

/// Lyrics for the stage: the playing song when it has synced lyrics, otherwise
/// the built-in preview song so every style can be tried without music.
function previewLyrics() {
  return usesPlayer() ? S.playerLyrics : S.previewData;
}

function previewing() {
  return !S.player?.track && !!S.previewData;
}

/// Pause ambient CSS motion while the window sits unfocused in preview mode.
function syncAway() {
  const app = $('#app');
  if (!app) return;
  const live = !!S.player?.track && S.player.playing;
  app.classList.toggle('is-away', !S.focused && !live);
}

function refreshStageState() {
  const app = $('#app');
  if (!app) return;
  const hasTrack = !!S.player?.track;
  const hasLyrics = usesPlayer();
  const preview = previewing();
  // No music: show the preview sleeve and its sample lyrics on the real stage.
  app.classList.toggle('is-idle', !hasTrack && !preview);
  app.classList.toggle('is-preview', preview);
  const stage = $('#stage');
  stage.classList.toggle('has-track', hasTrack || preview);
  stage.classList.toggle('no-lyrics', hasTrack && !hasLyrics);
  stage.classList.toggle('has-lyrics', hasLyrics || preview);
  syncAway();
}

/* ── Palette & background ──────────────────────────────────── */

function paletteNow() {
  if (!S.settings) return DEFAULT_PALETTE;
  const p = S.player;
  // No track: the preview uses your own colours, navy and cream by default.
  if (!p?.track) return paletteFor(S.settings, null);
  const cover = p.coverPalette || null;
  const view = cover ? { ...(p || {}), coverPalette: cover } : p;
  return paletteFor(S.settings, view);
}

let colorCanvas = null;
let colorCtx = null;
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
  app.style.setProperty('--art-x', `${Number(s.artX ?? 50)}%`);
  app.style.setProperty('--art-y', `${Number(s.artY ?? 36)}%`);
  app.style.setProperty('--art-scale', String(Number(s.artSize ?? 1)));
  if (bgEl) bgEl.dataset.blurType = s.blurType || 'gaussian';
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

/* ── Artwork ───────────────────────────────────────────────── */

const artImg = $('#art-img');
const artVideo = $('#art-video');
const artGlow = $('#art-glow');
const bg = $('.bg');
const bgAnim = $('#bg-anim');
const bgVideo = $('#bg-video');
const bgCanvas = $('#bg-canvas');
const bgx = bgCanvas.getContext('2d', { alpha: false });
const BG_W = 320;
const BG_H = 180;
bgCanvas.width = BG_W;
bgCanvas.height = BG_H;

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

function setArtEl(url, animated = false, mime = '') {
  const app = $('#app');
  const frame = document.querySelector('.art-frame');
  const wrap = document.querySelector('.art-wrap');
  const isVideo = /^video\//i.test(mime || '');
  if (!url) {
    artImg.removeAttribute('src');
    artGlow.removeAttribute('src');
    bgAnim.removeAttribute('src');
    stopVideo(artVideo);
    stopVideo(bgVideo);
    frame?.classList.remove('is-video');
    wrap?.classList.remove('is-video');
    S.art.ready = false;
    S.art.animated = false;
    $('#stage').classList.remove('has-art');
    bg.classList.remove('art-ready', 'anim-ready');
    app.classList.remove('anim-art', 'video-art');
    return;
  }
  if (isVideo) {
    // Spotify Canvas: the centre card plays the video and the tiny low-res
    // backdrop canvas samples its frames. No second full-screen video and no
    // full-screen blur filter, so a Canvas track costs a fraction of the GPU.
    bgAnim.removeAttribute('src');
    frame?.classList.add('is-video');
    wrap?.classList.add('is-video');
    app.classList.add('video-art');
    app.classList.remove('anim-art');
    S.art.animated = true;
    artVideo.onloadeddata = () => {
      if (url !== S.art.url) return;
      artVideo.play?.().catch(() => {});
      S.art.ready = true;
      S.bgDirty = true;
      S.hudDirty = true;
      $('#stage').classList.add('has-art');
      bg.classList.add('art-ready');
      bg.classList.remove('anim-ready');
      refreshStageState();
    };
    artVideo.src = url;
    return;
  }
  frame?.classList.remove('is-video');
  wrap?.classList.remove('is-video');
  app.classList.remove('video-art');
  stopVideo(artVideo);
  artVideo.onloadeddata = null;
  bgAnim.onload = () => {
    if (url !== S.art.url || !S.art.animated) return;
    bg.classList.add('anim-ready');
    if (animated) app.classList.add('anim-art');
    S.bgDirty = true;
  };
  if (animated) {
    bgAnim.src = url;
    S.art.animated = true;
  } else {
    bgAnim.removeAttribute('src');
    bg.classList.remove('anim-ready');
    app.classList.remove('anim-art');
    S.art.animated = false;
  }
  artImg.onload = () => {
    S.art.ready = true;
    S.bgDirty = true;
    S.hudDirty = true;
    $('#stage').classList.add('has-art');
    bg.classList.add('art-ready');
  };
  artImg.src = url;
  artGlow.src = url;
}

function applyArt(a) {
  const url = a?.url || '';
  const key = a?.key || '';
  const mime = a?.mime || '';
  if (key === S.art.key && url === S.art.url) {
    refreshStageState();
    return;
  }
  const isVideo = /^video\//i.test(mime);
  // Keep the still cover as a poster so the HUD preview has an image for Canvas videos.
  const image = isVideo ? (S.art.key === key ? S.art.image || '' : '') : url;
  S.art = { key, url, mime, image, palette: null, ready: false, animated: !!a?.animated && !!url, video: isVideo && !!url };
  setArtEl(url, S.art.animated, mime);
  refreshStageState();
  refreshPalette();
  updateBackground();
}

let artReq = 0;
async function loadArt(trackKey, track) {
  const req = ++artReq;
  if (!trackKey) {
    // Nothing playing: the built-in navy sleeve stands in for a song cover.
    applyArt({ key: 'preview', url: PREVIEW_ART });
    return;
  }
  S.art.key = trackKey;
  const a = await artworkFor(trackKey, track).catch(() => null);
  if (req !== artReq) return;
  // No cover for this track: keep the gradient instead of a fake sleeve.
  applyArt(a && a.url ? { key: trackKey, url: a.url, mime: a.mime || '', animated: !!a.animated } : { key: trackKey, url: '' });
}

/// A live Canvas frame when the cover animates as video, else the still cover
/// (which also covers the preview sleeve).
function backdropSource() {
  if (S.art.video && S.art.ready && artVideo.readyState >= 2 && artVideo.videoWidth) return artVideo;
  if (!S.art.video && !S.art.animated && S.art.ready && artImg.naturalWidth) return artImg;
  return null;
}

function drawBackdrop(t) {
  paintBackdrop(bgx, BG_W, BG_H, t, backdropSource());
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
  paintBackdrop(hudVizCtx, cv.width, cv.height, t, backdropSource());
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
    /* older engines: skip */
  }
}

/* ── Style customisation helpers ───────────────────────────── */

const DEFAULT_STYLE_CFG = { lines: 3, prev: 0.28, cur: 1, next: 0.48, align: 'left' };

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

/* ── Settings ──────────────────────────────────────────────── */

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
      // Ignore responses from older calls so fast drags never jump back to a stale value.
      if (next && seq === settingsSeq) applySettings(next);
    })
    .catch((err) => console.error('update_settings failed', err));
}

function applySettings(next) {
  if (!next) return;
  const prev = S.settings;
  S.settings = next;
  $('#app').style.setProperty('--sig-font', fontStackFor(next));
  const cfgNext = JSON.stringify(styleCfgFor(next.previewStyle, next.styleConfigs));
  const cfgPrev = prev ? JSON.stringify(styleCfgFor(prev.previewStyle, prev.styleConfigs)) : '';
  const remount =
    !prev || next.previewStyle !== S.previewStyleId || prev.font !== next.font || prev.size !== next.size || cfgNext !== cfgPrev;
  if (remount) mountPreview();
  refreshStageState();
  refreshPalette();
  updateMeta();
  updateSelectButton();
  updatePinButton();
  refreshTiles();
  refreshPanels();
}

function avList() {
  return avStyles(S.platform);
}

function previewBase() {
  return LYRIC_BASE;
}

function mountPreview() {
  if (!S.settings) return;
  const st = avList().find((x) => x.id === S.settings.previewStyle) || avList()[0];
  S.previewStyleId = st.id;
  const stage = $('#preview-stage');
  const base = previewBase();
  const cfg = styleCfgFor(st.id);
  const key = `${st.id}|${S.lyricsKey || 'preview'}|${S.settings.font}|${S.settings.size}|${base}|${S.settings.matchCover}|${JSON.stringify(cfg)}`;
  try {
    S.previewMount?.destroy?.();
  } catch (err) {
    /* ignore */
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
  applyVars(stage, pal, fontStackFor(S.settings), S.settings.size);
  applyStyleVars(stage, styleCfgFor(S.settings.previewStyle));
  app.style.setProperty('--lyric', pal.text);
  app.style.setProperty('--hl', pal.highlight);
  app.style.setProperty('--sub', pal.secondary || '#e6ebf5');
  const root = document.documentElement;
  root.style.setProperty('--lyric', pal.text);
  root.style.setProperty('--hl', pal.highlight);
  root.style.setProperty('--sub', pal.secondary || '#e6ebf5');
  updateBackground();
  syncHudPreview();
}

function updateMeta() {
  const st = styleById(S.settings.previewStyle);
  $('#meta-cat').textContent = FAMILY_LABELS[st.family] || '';
  $('#meta-title').textContent = st.name;
  $('#meta-desc').textContent = st.desc;
  $('#style-count').textContent = String(avList().length);
}

function updateSelectButton() {
  const btn = $('#btn-select');
  const selected = S.settings.style === S.settings.previewStyle;
  btn.classList.toggle('is-selected', selected);
  btn.innerHTML = selected ? `${CHECK}<span>Selected</span>` : '<span>Use this style</span>';
}

function updatePinButton() {
  const pinned = (S.settings.pinned || []).includes(S.settings.previewStyle);
  const btn = $('#btn-pin');
  btn.classList.toggle('is-pinned', pinned);
  btn.innerHTML = pinned ? TACK : TACK_OUTLINE;
  btn.setAttribute('aria-label', pinned ? 'Unpin style' : 'Pin style');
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

/* ── Player ────────────────────────────────────────────────── */

function applyPlayer(p) {
  if (!p) return;
  const hadTrack = !!S.player?.track;
  S.player = p;
  S.playerAt = performance.now();
  S.playerBase = p.positionMs || 0;
  // A song just ended or was closed: the preview restarts from its first line.
  if (hadTrack && !p.track) S.previewAt = performance.now();
  const key = lyricsKeyOf(p);
  if (key !== S.lyricsKey) {
    S.lyricsKey = key;
    S.playerLyrics = key ? prepareLyrics(p.lyrics) : null;
    mountPreview();
  }
  const tk = p.trackKey || '';
  if (!tk) {
    if (S.art.key !== 'preview') loadArt('', null);
    refreshPalette();
  } else if (tk !== S.art.key) {
    loadArt(tk, p.track);
  } else {
    refreshPalette();
  }
  refreshStageState();
  updateServiceDots();
  refreshPlayerPanel();
}

function applyTick(tk) {
  const p = S.player;
  if (!p || !tk || tk.trackKey !== p.trackKey) return;
  p.positionMs = tk.positionMs;
  p.playing = tk.playing;
  if (tk.cursor) p.cursor = tk.cursor;
  if (tk.durationMs) {
    p.durationMs = tk.durationMs;
    if (p.track) p.track.durationMs = tk.durationMs;
  }
  S.playerAt = performance.now();
  S.playerBase = tk.positionMs;
}

function updateServiceDots() {
  const p = S.player || {};
  $('#svc-spotify').classList.toggle('on', !!p.spotifyOpen || p.source === 'spotify');
  $('#svc-apple').classList.toggle('on', !!p.appleOpen || p.source === 'apple');
  const liner = $('#svc-liner');
  if (liner) {
    liner.classList.toggle('on', !!p.linerOpen || p.source === 'liner');
    liner.classList.toggle('is-source', p.source === 'liner' && !!p.track);
  }
  $('#svc-spotify').classList.toggle('is-source', p.source === 'spotify' && !!p.track);
  $('#svc-apple').classList.toggle('is-source', p.source === 'apple' && !!p.track);
}

/* ── Style tiles & filters ─────────────────────────────────── */

function buildFilters() {
  const wrap = $('#style-filters');
  const list = avList();
  const fams = [...new Set(list.map((s) => s.family))];
  const items = [['all', 'All'], ...fams.map((f) => [f, FAMILY_LABELS[f] || f])];
  if (S.filter !== 'all' && !fams.includes(S.filter)) S.filter = 'all';
  wrap.innerHTML = items
    .map(([id, label]) => `<button class="filter-chip ${id === S.filter ? 'active' : ''}" data-family="${id}">${esc(label)}</button>`)
    .join('');
}

const TILE_BASE = 12.5;

/// A moment in the preview song where a line is in full swing, with lines before
/// and after it for context. Every tile preview is drawn at this frame.
function tileSample(lyrics) {
  const lines = lyrics?.lines || [];
  if (!lines.length) return 0;
  const idx = Math.min(2, Math.max(0, lines.length - 2));
  const l = lines[idx];
  return Math.round(l.startMs + (l.endMs - l.startMs) * 0.5);
}

function buildTiles() {
  const grid = $('#style-grid');
  grid.innerHTML = '';
  S.tiles = [];
  S.tileHover = null;
  S.tilesReady = false;
  S.tileEls.clear();
  avList().forEach((st) => {
    const tile = document.createElement('button');
    tile.className = 'tile';
    tile.dataset.style = st.id;
    tile.style.background = st.tile;
    tile.innerHTML = `<div class="tile-stage"></div><div class="tile-shade"></div><span class="tile-name">${esc(st.name)}</span><span class="tile-pin" hidden>${TACK}</span>`;
    grid.appendChild(tile);
    const item = {
      id: st.id,
      tile,
      stage: tile.querySelector('.tile-stage'),
      mount: null,
      sampleT: 0,
      hoverStart: 0,
      palette: { text: '#f8f2e6', highlight: '#f1d6a8', secondary: '#ffffff' },
    };
    tile.addEventListener('pointerenter', () => {
      if (!item.mount) return;
      item.hoverStart = performance.now();
      S.tileHover = item;
    });
    tile.addEventListener('pointerleave', () => {
      if (S.tileHover === item) S.tileHover = null;
      try {
        item.mount?.update?.(item.sampleT);
      } catch (err) {
        /* ignore */
      }
    });
    S.tiles.push(item);
    S.tileEls.set(st.id, tile);
  });
  refreshTiles();
}

/// Builds the static style previews the first time the sheet opens. Only the
/// hovered tile animates, so 24 previews cost the same as one.
function ensureTilePreviews() {
  if (S.tilesReady || !S.previewData) return;
  S.tilesReady = true;
  const sampleT = tileSample(S.previewData);
  const fontStack = fontStackFor({ font: 'sf-pro' });
  for (const item of S.tiles) {
    item.sampleT = sampleT;
    try {
      item.mount = mountStyle(item.id, item.stage, {
        lyrics: S.previewData,
        palette: item.palette,
        fontStack,
        scale: 1,
        base: `${TILE_BASE}px`,
      });
      item.mount?.update?.(sampleT);
    } catch (err) {
      console.error('tile preview failed', item.id, err);
    }
  }
}

function refreshTiles() {
  if (!S.settings) return;
  const pinned = S.settings.pinned || [];
  for (const [id, tile] of S.tileEls) {
    const st = styleById(id);
    tile.hidden = S.filter !== 'all' && st.family !== S.filter;
    tile.querySelector('.tile-pin').hidden = !pinned.includes(id);
    tile.classList.toggle('is-preview', id === S.settings.previewStyle);
  }
}

/* ── Overlays ──────────────────────────────────────────────── */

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
  refreshTiles();
  $('#style-sheet').hidden = false;
  requestAnimationFrame(() => ensureTilePreviews());
}

function closeSheet() {
  $('#style-sheet').hidden = true;
}

function syncOverlays() {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.panel === S.panel));
  for (const n of ['text', 'font', 'ambient', 'placement', 'screen', 'aesthetics']) {
    const el = $(`#panel-${n}`);
    el.hidden = S.panel !== n;
    if (S.panel === n) renderPanel(n, true);
  }
  // The placement preview only plays its Canvas video while the panel is open.
  if (S.panel !== 'placement') {
    const hv = $('#hud-art-video');
    if (hv && !hv.paused) {
      try {
        hv.pause();
      } catch (err) {
        /* ignore */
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
        `<div class="font-item"><button class="font-row ${f.id === fontKey ? 'active' : ''}" data-font="${f.id}" style='font-family: ${f.stack}'><span>${esc(f.name)}</span>${f.id === fontKey ? CHECK : ''}</button><button class="font-del" data-font-del="${f.id}" aria-label="Remove ${esc(f.name)}" title="Remove font">&times;</button></div>`,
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
  // Live colours: the album palette when following the cover, else the picked ones.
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

/* ── HUD placement preview (Placements tab) ────────────────── */

function hudArtSrc() {
  if (!S.art || !S.art.key) return PREVIEW_ART;
  if (S.art.video) return S.art.image || '';
  return S.art.url || PREVIEW_ART;
}

/// Keeps the drag-in preview in sync with the settings, art and palette.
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
  // Album art: the animated Canvas video when there is one, else the still cover.
  const artBox = el.querySelector('#hud-art');
  const isVid = !!S.art.video && !!S.art.url;
  artBox?.classList.toggle('is-video', isVid);
  const vid = el.querySelector('#hud-art-video');
  if (vid) {
    if (isVid) {
      if (vid.dataset.src !== S.art.url) {
        vid.dataset.src = S.art.url;
        vid.src = S.art.url;
      }
      vid.muted = true;
      if (vid.paused) vid.play?.().catch(() => {});
    } else if (vid.dataset.src) {
      try {
        vid.pause();
      } catch (err) {
        /* ignore */
      }
      vid.removeAttribute('src');
      vid.dataset.src = '';
      vid.load?.();
    }
  }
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
    el.innerHTML = `
      <div class="group-label panel-first">HUD layout</div>
      <div class="hud-stage" id="hud-stage" data-keep-open>
        <div class="hud-bg"><canvas id="hud-viz" width="160" height="90"></canvas></div>
        <div class="hud-shade"></div>
        <div class="hud-clock" id="hud-clock" data-hud-drag="clock" title="Drag to move the clock"></div>
        <div class="hud-art" id="hud-art" data-hud-drag="art" title="Drag to move the album art">
          <img id="hud-art-img" alt="" draggable="false">
          <video id="hud-art-video" muted loop playsinline></video>
          <span class="hud-ring"></span>
          <span class="hud-handle" id="hud-handle" data-hud-drag="size" title="Drag to resize"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 15.5l7-7M8.6 9.6v.1M15.4 14.4v.1"/></svg></span>
        </div>
        <div class="hud-lyric" id="hud-lyric" data-hud-drag="lyric" title="Drag to move the lyrics"></div>
        <div class="hud-mark" id="hud-mark" data-hud-drag="mark" title="Drag to move the watermark">
          <svg viewBox="0 0 32 32" fill="none"><rect x="2.5" y="2.5" width="27" height="27" rx="9" stroke="currentColor" stroke-width="2.2"/><path d="M10.4 11.2c1.3-.9 3-1.4 5-1.4 3.2 0 5.6 1.5 5.9 4.4.2 2.4-1.3 3.7-3.6 4.2l-3.1.7c-.9.2-1.4.5-1.4 1 0 .7.7 1.1 1.9 1.1 1.5 0 2.8-.5 3.9-1.5l1.6 2.1c-1.6 1.4-3.6 2.1-5.9 2.1-3.4 0-5.8-1.6-6-4.4-.2-2.4 1.3-3.7 3.7-4.2l3.1-.7c.9-.2 1.3-.5 1.3-1 0-.6-.6-1-1.7-1-1.2 0-2.3.4-3.2 1.1z" fill="currentColor"/></svg>
          <span>Stamped</span>
        </div>
      </div>
      <p class="panel-note hud-hint">Drag the clock, album art, lyrics or watermark to place them. Drag the corner dot to resize the art. Scroll on the preview to change blur, or on the art to resize.</p>
      <div class="row-toggle"><div><div class="row-title">Show clock and date</div><div class="row-sub">On the wallpaper and lock screen.</div></div>${switchHtml('showClock', S.settings?.showClock !== false)}</div>
      <div class="group-label">Backdrop blur</div>
      <div class="motion-row" data-keep-open>${blurTypes}</div>
      <div class="slider-row"><label>Blur strength</label><input class="slider" data-placement-range="blurStrength" type="range" min="0" max="100" step="1" aria-label="Blur strength"><span class="slider-val" data-placement-val="blurStrength"></span></div>
      <div class="aes-foot"><button class="ghost-pill" data-act="reset-placement">Reset layout</button></div>
    `;
  }
  syncPlacementControls(el);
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
  const src =
    p.source === 'apple' || p.source === 'liner'
      ? p.source
      : p.linerOpen && !p.spotifyOpen && !p.appleOpen
        ? 'liner'
        : p.appleOpen && !p.spotifyOpen
          ? 'apple'
          : 'spotify';
  const name = src === 'apple' ? 'Apple Music' : src === 'liner' ? 'Liner' : 'Spotify';
  const open = src === 'apple' ? !!p.appleOpen : src === 'liner' ? !!p.linerOpen || p.source === 'liner' : !!p.spotifyOpen;
  const icon = src === 'apple' ? APPLE_MUSIC : src === 'liner' ? LINER : SPOTIFY;
  const track = p.track;
  const lyr = p.lyricsState || 'idle';
  const shift = Number(p.shiftSecs) || 0;
  const customSync = !!S.settings?.customSyncEnabled;
  const preview = previewing();
  const key = JSON.stringify([S.platform, src, open, p.playing, track?.title, track?.artist, lyr, shift, customSync, preview]);
  if (!force && key === S.playerPanelKey) return;
  S.playerPanelKey = key;

  const checks = [];
  if (track) {
    checks.push(checkRow(open, `${name} is open`));
    if (S.platform === 'macos') checks.push(checkRow(open, "Stamped can read what's playing"));
    checks.push(checkRow(true, `Playing “${track.title}”`, track.artist));
    if (lyr === 'word') checks.push(checkRow(true, 'Lyrics found, timed by word'));
    else if (lyr === 'line') checks.push(checkRow(true, 'Lyrics found, timed line by line'));
    else if (lyr === 'searching') checks.push(checkRow(false, 'Looking for lyrics…', '', true));
    else checks.push(checkRow(false, 'No synced lyrics for this song', 'The words still show line by line on their own timing.'));
  } else {
    checks.push(checkRow(open, `${name} is open`));
    if (S.platform === 'macos') checks.push(checkRow(open, "Stamped can read what's playing"));
    checks.push(checkRow(false, 'Nothing playing right now'));
    if (preview) checks.push(checkRow(true, 'Style preview', 'Playing the sample song “Blue Hour” so every style can be tried.'));
  }

  let statusText = 'Not open';
  let statusOn = false;
  if (track && (lyr === 'word' || lyr === 'line')) {
    statusText = 'Synced';
    statusOn = true;
  } else if (preview) {
    statusText = 'Preview';
    statusOn = true;
  } else if (open) {
    statusText = track ? 'No lyrics yet' : 'Waiting for music';
    statusOn = !!track;
  }

  const abs = Math.abs(shift).toFixed(1);
  const shiftLabel = shift === 0 ? 'Lyrics on their own timing' : `Lyrics ${abs} s ${shift > 0 ? 'ahead' : 'behind'}`;
  el.innerHTML = `
    <div class="pp-head">
      <div class="pp-icon ${src}">${icon}</div>
      <div><div class="pp-name">${name}</div><div class="pp-status"><span class="dot-status ${statusOn ? 'on' : ''}"></span>${statusText}</div></div>
    </div>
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

/* ── Events ────────────────────────────────────────────────── */

function wireUi() {
  $('#btn-close').addEventListener('click', () => invoke('win_hide'));
  $('#btn-min').addEventListener('click', () => invoke('win_minimize'));
  $('#btn-max').addEventListener('click', () => invoke('win_toggle_maximize'));
  $('#topbar').addEventListener('dblclick', (e) => {
    if (!e.target.closest('button')) invoke('win_toggle_maximize');
  });
  $('#stage').addEventListener('dblclick', (e) => {
    if (!e.target.closest('button')) invoke('win_toggle_maximize');
  });

  $('#tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (tab) setPanel(tab.dataset.panel);
  });
  $('#player-pill').addEventListener('click', () => setPopover('player'));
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
  $('#sheet-close').addEventListener('click', () => closeSheet());
  $('#sheet-scrim').addEventListener('click', () => closeSheet());

  $('#style-filters').addEventListener('click', (e) => {
    const chip = e.target.closest('.filter-chip');
    if (!chip) return;
    S.filter = chip.dataset.family;
    buildFilters();
    refreshTiles();
  });
  $('#style-grid').addEventListener('click', (e) => {
    const tile = e.target.closest('.tile');
    if (!tile) return;
    setPreview(tile.dataset.style);
    closeSheet();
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
    if (e.target.closest('[data-act="reset-placement"]')) {
      updateSettings({ clockX: 50, clockY: 5, showClock: true, artX: 50, artY: 36, artSize: 1, lyricX: 50, lyricY: 60.5, markX: 92, markY: 5, blurStrength: 60, blurType: 'gaussian' });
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

  $('#pop-player').addEventListener('click', (e) => {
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
      if (e.target.closest('[data-keep-open], .tab, #player-pill, #btn-discord')) return;
      closeOverlays();
    },
    true,
  );

  window.addEventListener('focus', () => {
    S.focused = true;
    syncAway();
    if (slowMode) scheduleFrame(0);
  });
  window.addEventListener('blur', () => {
    S.focused = false;
    syncAway();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      lastBg = 0;
      scheduleFrame(0);
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea')) return;
    if (e.key === 'Escape') {
      if (!$('#style-sheet').hidden) closeSheet();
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

/* ── Frame loop ────────────────────────────────────────────── */

let lastBg = 0;
let lastHudViz = 0;
let lastTick = 0;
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
  uiFrame++;
  // Focus events are not always delivered (for example a window that never
  // took the foreground at launch), so re-check focus twice a second.
  if (now - lastFocusCheck > 500) {
    lastFocusCheck = now;
    const f = document.hasFocus();
    if (f !== S.focused) {
      S.focused = f;
      syncAway();
      if (f && slowMode) scheduleFrame(0);
    }
  }
  // Real music animates at full rate while visible. The sample preview only
  // runs at full rate while the window has focus; when it sits unfocused in
  // the background it drops to a slow cadence so CPU and GPU stay near zero.
  const live = !!S.player?.track && S.player.playing;
  const full = S.focused || live;
  slowMode = !full;
  // Real playback animates at 60 fps. The sample preview is a style demo, so
  // 30 fps is plenty and halves its CPU and GPU cost while you look at it.
  if (full && !live && now - lastTick < 28) {
    scheduleFrame(0);
    return;
  }
  lastTick = now;
  // While unfocused in preview, nothing animates: the backdrop only redraws
  // when the state actually changes, so an idle app costs almost no GPU.
  // A Canvas video samples frames at ~8 fps; a still cover drifts at ~5 fps.
  const vidBg = S.art.video && S.art.ready && artVideo.readyState >= 2 && artVideo.videoWidth > 0;
  if (S.bgDirty || (full && (!S.art.animated || vidBg) && now - lastBg > (vidBg ? 120 : 180))) {
    lastBg = now;
    S.bgDirty = false;
    drawBackdrop(now / 1000);
  }
  // Placement preview visualiser: redrawn only while that panel is open.
  if (S.panel === 'placement' && (S.hudDirty || (full && now - lastHudViz > (hudVideoPlaying() ? 120 : 600)))) {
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
  // Only the hovered style tile animates while the sheet is open.
  if (full && !$('#style-sheet').hidden && S.tileHover && uiFrame % 2 === 0) {
    const item = S.tileHover;
    const dur = S.previewData?.durationMs || 51000;
    try {
      item.mount?.update?.((item.sampleT + (now - item.hoverStart) * 0.9) % dur);
    } catch (err) {
      console.error('tile update failed', err);
    }
  }
  scheduleFrame(full ? 0 : 900);
}

/* ── Drag-to-place HUD editor (Placements tab) ─────────────── */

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
  // Drags update only the preview CSS while moving and save once on release;
  // wheel bursts are saved 140 ms after the last notch.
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
      // lyric or watermark: keep the grabbed spot under the pointer.
      const r = handle.getBoundingClientRect();
      drag.ox = px - (r.left + r.width / 2 - sr.left);
      drag.oy = py - (r.top - sr.top);
      handle.classList.add('is-dragging');
    }
    try {
      handle.setPointerCapture(e.pointerId);
    } catch (err) {
      /* no capture: drag still works inside the panel */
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

  // Wheel on the preview: blur on the backdrop, size on the album art.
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
    if (!S.player?.track || a.key !== S.player.trackKey) return;
    S.art.key = a.key;
    applyArt({ key: a.key, url: a.dataUrl || a.url || '', mime: a.mime || '', palette: null, animated: !!a.animated });
  });
  const boot = await invoke('get_boot_state');
  S.platform = boot.platform || 'windows';
  S.displays = boot.displays || [];
  S.discordUrl = boot.discordUrl || DISCORD_URL;
  S.customFonts = await loadCustomFonts();
  document.body.dataset.platform = S.platform;
  $('#tab-screen').textContent = S.platform === 'macos' ? 'Lock Screen' : 'Screen';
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
