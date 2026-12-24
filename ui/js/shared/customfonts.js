import { invoke, isTauri } from './bridge.js';
import { setCustomFonts, ensureCustomFont } from './catalog.js';

/// Maps a Rust FontOut into the shape the font picker and lyric styles use.
export function toFontEntry(f) {
  return {
    id: `custom:${f.id}`,
    rawId: f.id,
    name: f.name || 'Custom font',
    family: f.family,
    ext: f.ext,
    source: f.source || 'local',
    dataUrl: f.dataUrl || '',
    stack: `"${f.family}", "Figtree", "Segoe UI", sans-serif`,
    custom: true,
  };
}

/// Registers a font descriptor as a live FontFace and returns its entry.
export async function registerCustomFont(entry) {
  const ok = await ensureCustomFont(entry);
  return ok ? entry : null;
}

/// Loads every saved custom font from disk and registers it as a FontFace.
export async function loadCustomFonts() {
  if (!isTauri) {
    setCustomFonts([]);
    return [];
  }
  try {
    const list = await invoke('get_custom_fonts');
    const entries = (list || []).map(toFontEntry);
    await Promise.all(entries.map((e) => ensureCustomFont(e)));
    setCustomFonts(entries);
    return entries;
  } catch (err) {
    console.error('custom fonts failed', err);
    setCustomFonts([]);
    return [];
  }
}
