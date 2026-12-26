import { loadPreview } from './lyrics.js';

const T = window.__TAURI__;
export const isTauri = !!(T && T.core && typeof T.core.invoke === 'function');

const params = new URLSearchParams(location.search);
const mockPlatform = params.get('platform') === 'macos' ? 'macos' : 'windows';

export const DISCORD_URL = 'https://discord.gg/dyhF7492h2';

const BASE_SETTINGS = {
  style: 'liner',
  previewStyle: 'liner',
  pinned: ['liner'],
  highlightFx: 'sweep',
  font: 'sf-pro',
  size: 0.8,
  lyricColor: '#f3ead8',
  highlightColor: '#c9b5ba',
  secondaryColor: '#e6ebf5',
  matchCover: true,
  keepAwake: true,
  showLyrics: true,
  wallpaper: true,
  showWhenUnlocked: true,
  customSyncEnabled: false,
  provider: 'auto',
  showOn: null,
  ambient: true,
  ambientPulse: true,
  ambientThickness: 0.55,
  ambientGlow: 0.65,
  textMotion: 'smooth',
  ambientGradient: true,
  ambientOverride: false,
  ambientPrimary: '#f5a68f',
  ambientSecondary: '#7aa8ff',
  ambientMix: 0.6,
  ambientDisplays: null,
  blurStrength: 60,
  blurType: 'frosted',
  transition: 'smooth',
  transitionMs: 900,
  fps: 60,
  renderQuality: '1080p',
  usageMode: 'eco',
};

let mock = null;

function emitMock(event, payload) {
  for (const cb of mock.listeners[event] || []) {
    try {
      cb(payload);
    } catch (err) {
      console.error(err);
    }
  }
}

function mockDisplayState() {
  const showOn = mock.settings.showOn;
  return mock.displays.map((d, i) => ({ ...d, enabled: showOn ? showOn.includes(d.key) : i === 0 }));
}

function mockPlayerState() {
  const duration = mock.durationMs;
  const elapsed = performance.now() - mock.started;
  const loops = Math.floor(elapsed / duration);
  if (loops !== mock.loops) {
    mock.loops = loops;
    if (!mock.settings.customSyncEnabled) mock.shift = 0;
  }
  const positionMs = elapsed % duration;
  return {
    spotifyOpen: true,
    appleOpen: false,
    linerOpen: false,
    source: 'spotify',
    playing: true,
    track: { title: mock.title, artist: mock.artist, album: mock.album, durationMs: duration },
    positionMs,
    durationMs: duration,
    lyrics: mock.lyrics,
    lyricsState: mock.lyrics.wordSynced ? 'word' : 'line',
    shiftSecs: mock.shift,
    coverPalette: mock.palette,
    cursor: mock.cursor,
    trackKey: `demo|${loops}`,
    demo: true,
  };
}

function mockTick() {
  if (!mock) return;
  const ps = mockPlayerState();
  emitMock('player:tick', { positionMs: ps.positionMs, playing: true, durationMs: ps.durationMs, trackKey: ps.trackKey });
  emitMock('player:state', ps);
}

function applyMockPatch(patch) {
  const s = mock.settings;
  const before = JSON.stringify(s);
  if (typeof patch.style === 'string') s.style = patch.style;
  if (typeof patch.previewStyle === 'string') s.previewStyle = patch.previewStyle;
  if (Array.isArray(patch.pinned)) s.pinned = [...new Set(patch.pinned)];
  if (typeof patch.highlightFx === 'string' && ['sweep', 'glow', 'classic', 'soft'].includes(patch.highlightFx)) s.highlightFx = patch.highlightFx;
  if (typeof patch.font === 'string') s.font = patch.font;
  if (typeof patch.size === 'number') s.size = Math.min(2, Math.max(0.6, patch.size));
  for (const key of ['lyricColor', 'highlightColor', 'secondaryColor']) {
    if (typeof patch[key] === 'string' && /^#[0-9a-f]{6}$/i.test(patch[key])) {
      s[key] = patch[key].toLowerCase();
      s.matchCover = false;
    }
  }
  for (const key of ['matchCover', 'keepAwake', 'showLyrics', 'wallpaper', 'showWhenUnlocked', 'customSyncEnabled', 'ambient', 'ambientPulse']) {
    if (typeof patch[key] === 'boolean') s[key] = patch[key];
  }
  if (typeof patch.ambientThickness === 'number') s.ambientThickness = Math.min(1, Math.max(0.2, patch.ambientThickness));
  if (typeof patch.ambientGlow === 'number') s.ambientGlow = Math.min(1, Math.max(0.1, patch.ambientGlow));
  if (typeof patch.textMotion === 'string') s.textMotion = patch.textMotion;
  if (typeof patch.ambientGradient === 'boolean') s.ambientGradient = patch.ambientGradient;
  if (typeof patch.ambientOverride === 'boolean') s.ambientOverride = patch.ambientOverride;
  if (typeof patch.ambientPrimary === 'string') s.ambientPrimary = patch.ambientPrimary.toLowerCase();
  if (typeof patch.ambientSecondary === 'string') s.ambientSecondary = patch.ambientSecondary.toLowerCase();
  if (typeof patch.ambientMix === 'number') s.ambientMix = Math.min(0.85, Math.max(0.15, patch.ambientMix));
  if (typeof patch.provider === 'string' && ['auto', 'spotify', 'apple', 'liner'].includes(patch.provider)) s.provider = patch.provider;
  if ('ambientDisplays' in patch) s.ambientDisplays = patch.ambientDisplays;
  if (Array.isArray(patch.showOn)) s.showOn = [...patch.showOn];
  return before !== JSON.stringify(s);
}

async function mockBoot() {
  if (mock) return mock;
  const lyrics = await loadPreview();
  const demoFile = await fetch(new URL('../../assets/preview.json', import.meta.url)).then((r) => r.json());
  mock = {
    settings: structuredClone(BASE_SETTINGS),
    listeners: {},
    displays:
      mockPlatform === 'macos'
        ? [
            { key: 'DISPLAY1', name: 'Built-in Retina Display', width: 3024, height: 1964, x: 0, y: 0, scale: 2, primary: true },
            { key: 'DISPLAY2', name: 'LG FULL HD', width: 1920, height: 1080, x: 3024, y: 0, scale: 1, primary: false },
          ]
        : [
            { key: 'DISPLAY1', name: 'Built-in Display', width: 2560, height: 1440, x: 0, y: 0, scale: 1.5, primary: true },
            { key: 'DISPLAY2', name: 'LG FULL HD', width: 1920, height: 1080, x: 2560, y: 0, scale: 1, primary: false },
          ],
    lyrics,
    title: demoFile.title,
    artist: demoFile.artist,
    album: demoFile.album,
    durationMs: lyrics.durationMs,
    started: performance.now(),
    loops: 0,
    shift: 0,
    cursor: null,
    palette: { text: '#f3ead8', highlight: '#c9b5ba', secondary: '#e6ebf5' },
    installed: { spotify: true, apple: true, liner: true },
  };
  const qStyle = params.get('style');
  if (qStyle) {
    mock.settings.style = qStyle;
    mock.settings.previewStyle = qStyle;
  }
  window.addEventListener('mousemove', (e) => {
    if (mock) mock.cursor = { x: e.clientX, y: e.clientY };
  });
  setInterval(mockTick, 120);
  return mock;
}

async function invokeMock(cmd, args = {}) {
  const m = await mockBoot();
  switch (cmd) {
    case 'get_boot_state':
      return {
        settings: { ...m.settings },
        platform: mockPlatform,
        displays: mockDisplayState(),
        player: mockPlayerState(),
        installed: { ...m.installed },
        version: '2.2',
        demo: true,
        discordUrl: DISCORD_URL,
      };
    case 'update_settings': {
      const changed = applyMockPatch(args.patch || {});
      const next = { ...m.settings };
      if (changed) emitMock('settings:changed', next);
      return next;
    }
    case 'nudge_shift': {
      const stepped = Math.min(15, Math.max(-15, m.shift + (Number(args.delta) || 0) * 0.1));
      m.shift = Math.round(stepped * 10) / 10;
      const ps = mockPlayerState();
      emitMock('player:state', ps);
      return ps;
    }
    case 'refresh_player':
      m.started = performance.now();
      return null;
    case 'get_player_state':
      return mockPlayerState();
    case 'list_displays':
      return mockDisplayState();
    case 'get_artwork':
      return { key: `demo|${m.loops}`, dataUrl: new URL('../../assets/preview.png', import.meta.url).href, mime: 'image/png' };
    case 'provider_installed':
      return { ...m.installed };
    case 'open_provider_install':
      return true;
    case 'perf_stats':
      return { cpu: 0, ramMb: 0, cores: 4 };
    case 'push_snapshot':
      return true;
    case 'open_discord':
      return null;
    case 'get_overlay_geometry':
      return { x: 0, y: 0 };
    default:
      return null;
  }
}

export async function invoke(cmd, args) {
  if (isTauri) return T.core.invoke(cmd, args);
  return invokeMock(cmd, args);
}

export async function on(event, cb) {
  if (isTauri) {
    const unlisten = await T.event.listen(event, (e) => cb(e.payload));
    return unlisten;
  }
  const m = await mockBoot();
  (m.listeners[event] ||= []).push(cb);
  return () => {
    m.listeners[event] = (m.listeners[event] || []).filter((fn) => fn !== cb);
  };
}
