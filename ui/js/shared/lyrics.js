import { fontById } from './catalog.js';

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/// Fills in word timings for line-synced lyrics so every style can work word by word.
export function prepareLyrics(raw) {
  if (!raw || !Array.isArray(raw.lines)) return { wordSynced: false, lines: [] };
  const lines = raw.lines.map((line) => {
    const startMs = Number(line.startMs) || 0;
    const endMs = Math.max(startMs + 200, Number(line.endMs) || startMs + 2500);
    const text = line.text || (line.words || []).map((w) => w.text).join(' ');
    let words = Array.isArray(line.words) ? line.words.map((w) => ({ text: w.text, startMs: Number(w.startMs), endMs: Number(w.endMs) })) : [];
    if (!words.length && text.trim()) {
      const parts = text.trim().split(/\s+/);
      const weights = parts.map((p) => p.replace(/[^a-z0-9]/gi, '').length + 2);
      const total = weights.reduce((a, b) => a + b, 0) || 1;
      const span = endMs - startMs;
      let t = startMs;
      words = parts.map((p, j) => {
        const dur = Math.max(90, Math.round((span * weights[j]) / total));
        const w = { text: p, startMs: t, endMs: Math.min(endMs, t + dur - 15) };
        t += dur;
        return w;
      });
      words[words.length - 1].endMs = Math.max(words[words.length - 1].endMs, endMs);
    }
    return { text, startMs, endMs, words };
  });
  return { wordSynced: !!raw.wordSynced, lines };
}

/// Returns the line that is currently being shown and the last word that started.
export function activeAt(lyrics, t) {
  const lines = lyrics?.lines || [];
  let line = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startMs <= t) line = i;
    else break;
  }
  if (line < 0) return { line: -1, word: -1 };
  const ws = lines[line].words || [];
  let word = -1;
  for (let j = 0; j < ws.length; j++) {
    if (ws[j].startMs <= t) word = j;
    else break;
  }
  return { line, word };
}

/// 'past' | 'now' | 'next' for word j when `word` is the latest started word.
export function wordState(w, j, word, t) {
  if (j < word) return 'past';
  if (j === word) return t <= w.endMs + 140 ? 'now' : 'past';
  return 'next';
}

export function wordSpansHtml(line, iconFn) {
  if (!line?.words?.length) return esc(line?.text || '');
  return line.words
    .map((w, j) => `<span class="w" data-j="${j}"><span class="wt">${esc(w.text)}</span>${iconFn ? iconFn(w.text) : ''}</span>`)
    .join(' ');
}

export function applyWordStates(root, line, word, t) {
  const ws = line?.words || [];
  root.querySelectorAll('.w[data-j]').forEach((el) => {
    const j = Number(el.dataset.j);
    const st = wordState(ws[j], j, word, t);
    el.classList.toggle('past', st === 'past');
    el.classList.toggle('now', st === 'now');
    el.classList.toggle('next', st === 'next');
  });
}

export function paletteFor(settings, player) {
  // The cover's dominant colour drives the text wherever artwork is known.
  if (settings?.matchCover !== false && player?.coverPalette) return player.coverPalette;
  return {
    text: settings?.lyricColor || '#f3ead8',
    highlight: settings?.highlightColor || '#f1d6a8',
    secondary: settings?.secondaryColor || '#e6ebf5',
  };
}

/// Minimum horizontal gap between the active word's start and the playhead.
/// The player clock is smoothed in Rust; this keeps the highlight crisp.
export function lineAt(lyrics, t) {
  const lines = lyrics?.lines || [];
  let line = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startMs <= t) line = i;
    else break;
  }
  return line;
}

export function fontStackFor(settings) {
  return fontById(settings?.font || 'sf-pro').stack;
}

export function applyVars(el, palette, fontStack, scale) {
  el.style.setProperty('--lyric', palette.text);
  el.style.setProperty('--hl', palette.highlight);
  el.style.setProperty('--sub', palette.secondary);
  if (fontStack) el.style.setProperty('--font', fontStack);
  if (scale != null) el.style.setProperty('--scale', String(scale));
}

let previewPromise = null;
/// Loads the built-in preview song ("Blue Hour"): navy sleeve plus sample lyrics
/// used by the style tiles and by the stage whenever no music is playing.
export function loadPreview() {
  if (!previewPromise) {
    previewPromise = fetch(new URL('../../assets/preview.json', import.meta.url))
      .then((r) => r.json())
      .then((d) => prepareLyrics(d))
      .then((lyrics) => ({ ...lyrics, durationMs: Math.max(...lyrics.lines.map((l) => l.endMs)) + 700 }));
  }
  return previewPromise;
}

export function ticker(fn) {
  const loop = (now) => {
    try {
      fn(now);
    } catch (err) {
      console.error(err);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
