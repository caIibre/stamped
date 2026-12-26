export function backdropBlur(settings, scale = 1) {
  const s = settings || {};
  const pct = Math.max(0, Math.min(100, Number(s.blurStrength ?? 60)));
  if (pct <= 0 || s.blurType === 'none') return 'none';
  const k = Math.max(0.1, Number(scale) || 1);
  // Small factor on purpose: at 1080p the backdrop should read as frosted but
  // the clip behind it must still be recognisable.
  const b = pct * 0.075 * k;
  switch (s.blurType) {
    case 'soft':
      return `blur(${(b * 1.45).toFixed(2)}px) saturate(1.04) brightness(0.86) contrast(0.96)`;
    case 'frosted':
      return `blur(${(b * 1.15).toFixed(2)}px) saturate(1.55) brightness(0.95) contrast(1.08)`;
    case 'dreamy':
      return `blur(${(b * 1.9).toFixed(2)}px) saturate(1.65) hue-rotate(10deg) brightness(0.98)`;
    default:
      return `blur(${b.toFixed(2)}px) saturate(1.18) brightness(0.93)`;
  }
}


export function paintBackdrop(ctx, W, H, t, src, filter = 'none', layers = 3) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.globalFilter = 'none';
  ctx.fillStyle = '#081120';
  ctx.fillRect(0, 0, W, H);
  if (!src) return;
  const iw = src.videoWidth || src.naturalWidth;
  const ih = src.videoHeight || src.naturalHeight;
  if (!iw || !ih) return;
  const hasFilter = !!filter && filter !== 'none';
  const isVideo = src.tagName === 'VIDEO';
  if (isVideo) {
    // One full-bleed frame, slightly overscanned so the blur has room to spill.
    // Rotating or stacking video frames turns the clip into mush.
    const sc = Math.max(W / iw, H / ih) * 1.18;
    const dw = iw * sc;
    const dh = ih * sc;
    ctx.save();
    ctx.filter = hasFilter ? filter : 'none';
    ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
    ctx.restore();
    ctx.filter = 'none';
    return;
  }
  const count = Math.max(1, Math.min(3, layers | 0));
  for (let i = 0; i < count; i++) {

    const ang = i * 2.1 + Math.sin(t * 0.05 + i * 1.7) * 0.16;
    const sc = (i === 0 ? 2.0 : 1.7) + Math.sin(t * 0.045 + i * 2.3) * 0.05;
    const ox = Math.sin(t * 0.04 + i * 1.9) * W * 0.05;
    const oy = Math.cos(t * 0.035 + i * 2.4) * H * 0.06;
    const side = Math.max(W, H) * sc;
    ctx.save();
    ctx.translate(W / 2 + ox, H / 2 + oy);
    ctx.rotate(ang);
    ctx.globalAlpha = i === 0 ? 0.82 : i === 1 ? 0.5 : 0.42;
    ctx.globalCompositeOperation = i === 0 ? 'source-over' : i === 1 ? 'screen' : 'lighter';
    if (i === 1) ctx.rotate(0.35);
    if (i === 2) ctx.rotate(-0.5);
    ctx.filter = hasFilter ? filter : 'none';

    const s = Math.max(side / iw, side / ih);
    const sw = side / s;
    const sh = side / s;
    ctx.drawImage(src, (iw - sw) / 2, (ih - sh) / 2, sw, sh, -side / 2, -side / 2, side, side);
    ctx.restore();
  }
  if (hasFilter) ctx.filter = 'none';
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}


export const LYRIC_BASE = '23.53px';

// Filter for the small visualiser proxy canvas (240x135). The blur radius is
// scaled down by how many screen pixels each canvas pixel covers, so after CSS
// stretches the canvas to fullscreen the softness matches the blur setting.
export function vizProxyFilter(settings, screenPerCanvasPx = 1) {
  const s = settings || {};
  const pct = Math.max(0, Math.min(100, Number(s.blurStrength ?? 60)));
  const type = s.blurType || 'frosted';
  const k = Math.max(1, Number(screenPerCanvasPx) || 1);
  if (pct <= 0 || type === 'none') return 'blur(0.6px) saturate(1.05) brightness(0.9)';
  const screen = pct * 0.32;
  let radius;
  let rest;
  switch (type) {
    case 'soft':
      radius = (screen * 1.45) / k;
      rest = 'saturate(1.04) brightness(0.86) contrast(0.96)';
      break;
    case 'dreamy':
      radius = (screen * 1.9) / k;
      rest = 'saturate(1.65) hue-rotate(10deg) brightness(0.98)';
      break;
    default:
      radius = (screen * 1.15) / k;
      rest = 'saturate(1.55) brightness(0.95) contrast(1.08)';
  }
  return `blur(${Math.max(0.5, radius).toFixed(2)}px) ${rest}`;
}
