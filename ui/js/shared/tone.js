// Album art colour analysis shared by the main window and the wallpaper.
// Picks the most-used colour (true dominant). Falls back to a vivid colour only
// when the dominant is too dull or too dark to read, and to a neutral light
// accent when the art has no real colour at all.

export function hexOfRgb(r, g, b) {
  const to = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

export function rgbToHsl(r, g, b) {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn;
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}

export function hslToHex(h, s, l) {
  const hue2 = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let r = l;
  let g = l;
  let b = l;
  if (s > 0) {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p2 = 2 * l - q;
    r = hue2(p2, q, h + 1 / 3);
    g = hue2(p2, q, h);
    b = hue2(p2, q, h - 1 / 3);
  }
  return hexOfRgb(r * 255, g * 255, b * 255);
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const EMPTY = { dominant: '', vibrant: '', accent: '', text: '' };

export function emptyTone() {
  return { ...EMPTY };
}

// data: RGBA pixels (Uint8ClampedArray or plain array).
export function toneFromPixels(data) {
  const N = 32 * 32 * 32;
  const cnt = new Float64Array(N);
  const sumR = new Float64Array(N);
  const sumG = new Float64Array(N);
  const sumB = new Float64Array(N);
  let total = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 200) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const l = (Math.max(r, g, b) + Math.min(r, g, b)) / 510;
    if (l < 0.05 || l > 0.965) continue;
    const idx = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    cnt[idx]++;
    sumR[idx] += r;
    sumG[idx] += g;
    sumB[idx] += b;
    total++;
  }
  if (total < 8) return null;
  const buckets = [];
  let dom = null;
  for (let i = 0; i < N; i++) {
    const c = cnt[i];
    if (!c) continue;
    const r = sumR[i] / c;
    const g = sumG[i] / c;
    const b = sumB[i] / c;
    const hsl = rgbToHsl(r / 255, g / 255, b / 255);
    const item = { r, g, b, h: hsl[0], s: hsl[1], l: hsl[2], count: c };
    buckets.push(item);
    if (!dom || c > dom.count) dom = item;
  }
  let vib = null;
  let best = 0;
  const need = Math.max(6, total * 0.004);
  for (const c of buckets) {
    if (c.count < need || c.s < 0.32 || c.l < 0.20 || c.l > 0.86) continue;
    const score = c.s * (0.45 + 0.55 * Math.sqrt(c.count / dom.count));
    if (score > best) {
      best = score;
      vib = c;
    }
  }
  const domUsable = dom.s >= 0.12 && dom.l >= 0.12 && dom.l <= 0.92;
  let accent;
  if (domUsable) {
    accent = hslToHex(dom.h, clamp(dom.s * 1.25 + 0.12, 0.42, 0.95), clamp(dom.l, 0.56, 0.72));
  } else if (vib) {
    accent = hslToHex(vib.h, clamp(vib.s * 1.25 + 0.12, 0.42, 0.95), clamp(vib.l, 0.56, 0.72));
  } else {
    // Neutral / near-black art: lift the dominant to a soft light grey.
    accent = hslToHex(dom.h, 0.04, 0.86);
  }
  const text = hslToHex(dom.h, clamp(dom.s * 0.5, 0.03, 0.20), 0.94);
  return {
    dominant: hexOfRgb(dom.r, dom.g, dom.b),
    vibrant: vib ? hexOfRgb(vib.r, vib.g, vib.b) : '',
    accent,
    text,
  };
}

let toneCanvas = null;

export function analyzeArt(img) {
  try {
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    const k = Math.min(1, 96 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k));
    const h = Math.max(1, Math.round(img.naturalHeight * k));
    if (!toneCanvas) toneCanvas = document.createElement('canvas');
    toneCanvas.width = w;
    toneCanvas.height = h;
    const ctx = toneCanvas.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return toneFromPixels(ctx.getImageData(0, 0, w, h).data);
  } catch (err) {
    return null;
  }
}

export function inkFor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#f1d6a8';
  const n = parseInt(m[1], 16);
  const r0 = ((n >> 16) & 255) / 255;
  const g0 = ((n >> 8) & 255) / 255;
  const b0 = (n & 255) / 255;
  const [h, s, l0] = rgbToHsl(r0, g0, b0);
  let sat = s;
  let l = l0;
  if (sat < 0.08) {
    sat = 0.04;
    l = 0.86;
  } else {
    l = Math.min(0.8, Math.max(0.69, l));
    sat = Math.min(0.9, Math.max(0.45, sat * 1.25 + 0.24));
  }
  return hslToHex(h, sat, l);
}
