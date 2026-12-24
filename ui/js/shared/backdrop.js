/// Paints the soft album-colour backdrop (the flowing visual) into any 2D
/// context. The app window, the HUD preview, the wallpaper and the lock-screen
/// snapshot all call this one function, so they look exactly the same.
export function paintBackdrop(ctx, W, H, t, src) {
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#081120';
  ctx.fillRect(0, 0, W, H);
  if (!src) return;
  const iw = src.videoWidth || src.naturalWidth;
  const ih = src.videoHeight || src.naturalHeight;
  if (!iw || !ih) return;
  for (let i = 0; i < 3; i++) {
    // Calm backdrop: a slow, small sway around a fixed pose (no spinning).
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
    // Cover-crop the frame into the square layer.
    const s = Math.max(side / iw, side / ih);
    const sw = side / s;
    const sh = side / s;
    ctx.drawImage(src, (iw - sw) / 2, (ih - sh) / 2, sw, sh, -side / 2, -side / 2, side, side);
    ctx.restore();
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

/// The lyric base for both the app preview and the wallpaper, in px.
/// At the default size (0.68) this gives the same 16px root as the app preview.
export const LYRIC_BASE = '23.53px';
