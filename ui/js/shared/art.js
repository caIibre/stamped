import { invoke } from './bridge.js';

export const DEFAULT_PALETTE = { text: '#f3ead8', highlight: '#f1d6a8', secondary: '#e6ebf5' };

const artCache = new Map();
const pending = new Map();

function normalize(trackKey, a) {
  return {
    key: trackKey,
    url: a.url || a.dataUrl || '',
    mime: a.mime || '',
    animated: !!a.animated,
    vizUrl: a.vizUrl || a.visualiserUrl || '',
    vizMime: a.vizMime || a.visualiserMime || '',
    vizChecked: a.vizChecked != null ? !!a.vizChecked : !!a.visualiserChecked,
    palette: a.palette || null,
  };
}

// Store a finished artwork record (cover plus the visualiser answer).
// Cover-only records are not cached: the clip check always lands later.
export function rememberArt(trackKey, a) {
  if (!trackKey || !a) return;
  const art = normalize(trackKey, a);
  if (!art.vizChecked && !art.vizUrl) return;
  artCache.delete(trackKey);
  artCache.set(trackKey, art);
  while (artCache.size > 4) {
    const oldest = artCache.keys().next().value;
    if (oldest === trackKey) break;
    artCache.delete(oldest);
  }
}

export async function artworkFor(trackKey, track) {
  if (!trackKey) return null;
  if (artCache.has(trackKey)) return artCache.get(trackKey);
  if (pending.has(trackKey)) return pending.get(trackKey);
  const job = (async () => {
    let art = null;
    try {
      const a = await invoke('get_artwork');
      if (a && a.key === trackKey) art = normalize(trackKey, a);
    } catch (err) {
      console.error('get_artwork failed', err);
    }
    pending.delete(trackKey);
    if (!art || (!art.url && !art.vizUrl)) return null;
    if (art.url) rememberArt(trackKey, art);
    return art;
  })();
  pending.set(trackKey, job);
  return job;
}
