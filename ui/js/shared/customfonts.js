import { invoke, isTauri } from './bridge.js';
import { setCustomFonts, ensureCustomFont } from './catalog.js';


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


export async function registerCustomFont(entry) {
  const ok = await ensureCustomFont(entry);
  return ok ? entry : null;
}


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
