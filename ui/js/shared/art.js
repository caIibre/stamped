import { invoke, isTauri } from './bridge.js';

export const DEFAULT_PALETTE = { text: '#f3ead8', highlight: '#f1d6a8', secondary: '#e6ebf5' };

const artCache = new Map();
const pending = new Map();

/// Cover art for a playing track, fetched from Rust once per track key.
/// The palette that comes with the player state is used directly, so nothing
/// here decodes images or samples pixels.
export async function artworkFor(trackKey, track) {
  if (!trackKey) return null;
  if (artCache.has(trackKey)) return artCache.get(trackKey);
  if (pending.has(trackKey)) return pending.get(trackKey);
  const job = (async () => {
    let art = null;
    if (isTauri) {
      try {
        const a = await invoke('get_artwork');
        if (a && a.key === trackKey) {
          art = { key: trackKey, url: a.dataUrl, dataUrl: a.dataUrl, mime: a.mime, animated: !!a.animated, palette: null };
        }
      } catch (err) {
        console.error('get_artwork failed', err);
      }
    }
    pending.delete(trackKey);
    if (!art) return null;
    artCache.set(trackKey, art);
    return art;
  })();
  pending.set(trackKey, job);
  return job;
}
