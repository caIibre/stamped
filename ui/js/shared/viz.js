// Small-canvas visualiser renderer.
//
// A tiny hidden <video> (2x2 px, decode only) feeds a 128x72 <canvas> that CSS
// stretches to the screen. Each decoded frame is drawImage'd down a short
// chain of smaller canvases (64x36 -> 32x18 -> 16x9 -> 8x5) and back up: a box
// blur that costs a few hundred microseconds and never touches the compositor.
// The colour grade is done in the same canvas with blend modes (overlay,
// soft-light, black fill), so pixels never leave the GPU: no getImageData, no
// putImageData, no CSS blur, no ctx.filter, no full-screen convolution.
// The lock screen snapshot reads this canvas directly.

export const VIZ_W = 128;
export const VIZ_H = 72;
const SW = 256;
const SH = 144;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d', { alpha: false });
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'medium';
  return { c, x, w, h };
}

// Colour grade as canvas blend operations:
//   overlay - draw the blurred frame over itself; lifts contrast and saturation
//   tint    - soft warm light for the dreamy look
//   darken  - black fill at an alpha, multiplies brightness
function gradeStyle(settings) {
  const s = settings || {};
  const pct = Math.max(0, Math.min(100, Number(s.blurStrength ?? 60)));
  const type = s.blurType || 'frosted';
  if (pct <= 0 || type === 'none') return { overlay: 0, tint: 0, darken: 0 };
  if (type === 'soft') return { overlay: 0.08, tint: 0, darken: 0.14 };
  if (type === 'dreamy') return { overlay: 0.42, tint: 0.14, darken: 0.02 };
  return { overlay: 0.34, tint: 0, darken: 0.05 };
}

function sameGrade(a, b) {
  return a.overlay === b.overlay && a.tint === b.tint && a.darken === b.darken;
}

// Blur depth: how many halvings of the 64x36 base the chain ends at.
// 1 = 64x36, 2 = 32x18, 3 = 16x9, 4 = 8x5. Picked so the softness on screen
// matches the blur strength and type the user picked for the backdrop.
function blurLevel(settings) {
  const s = settings || {};
  const pct = Math.max(0, Math.min(100, Number(s.blurStrength ?? 60)));
  const type = s.blurType || 'frosted';
  if (pct <= 0 || type === 'none') return 1;
  const w = window.innerWidth || 1920;
  const h = window.innerHeight || 1080;
  const perPx = Math.max(w / VIZ_W, h / VIZ_H);
  const k = type === 'soft' ? 1.45 : type === 'dreamy' ? 1.9 : 1.15;
  const rCanvas = (pct * 0.32 * k) / perPx;
  const lvl = Math.round(Math.log2(Math.max(1, rCanvas) * 1.9));
  return Math.max(1, Math.min(4, lvl));
}

export class VizCanvas {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    canvas.width = VIZ_W;
    canvas.height = VIZ_H;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.ctx.imageSmoothingEnabled = true;
    this.onfirst = opts.onfirst || null;
    this.scratch = makeCanvas(SW, SH);
    this.levels = [makeCanvas(64, 36), makeCanvas(32, 18), makeCanvas(16, 9), makeCanvas(8, 5)];
    this.prev = makeCanvas(VIZ_W, VIZ_H);
    this.hasPrev = false;
    this.prevAt = 0;
    this.video = null;
    this.drawing = null;
    this.hasFrame = false;
    this.tainted = false;
    this.grade = gradeStyle(null);
    this.level = 1;
    this.running = false;
    this.mode = '';
    this.rvfc = 0;
    this.raf = 0;
    this._rvVideo = null;
    this._tick = this._tick.bind(this);
  }

  configure(settings) {
    const next = gradeStyle(settings);
    const lvl = blurLevel(settings);
    const changed = lvl !== this.level || !sameGrade(next, this.grade);
    this.grade = next;
    this.level = lvl;
    if (changed && this.hasFrame && this.video) this._paint(this.video);
  }

  // Start drawing frames from `video`. The last frame on the canvas is kept as
  // a short crossfade so a clip switch never flashes.
  attach(video) {
    this._stop();
    if (this.hasFrame) {
      try {
        this.prev.x.drawImage(this.canvas, 0, 0);
        this.hasPrev = true;
        this.prevAt = performance.now();
      } catch (err) {
        this.hasPrev = false;
      }
    }
    this.video = video;
    this.tainted = !!video.__noCors;
    this.drawing = null;
    this.running = true;
    this._schedule();
    this._paint(video);
  }

  clear() {
    this._stop();
    this.video = null;
    this.drawing = null;
    this.hasFrame = false;
    this.hasPrev = false;
    this.tainted = false;
  }

  _stop() {
    this.running = false;
    if (this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    if (this.rvfc) {
      const v = this._rvVideo;
      if (v && typeof v.cancelVideoFrameCallback === 'function') {
        try {
          v.cancelVideoFrameCallback(this.rvfc);
        } catch (err) {
        }
      }
      this.rvfc = 0;
    }
    this._rvVideo = null;
  }

  _schedule() {
    const v = this.video;
    if (!this.running || !v) return;
    if (typeof v.requestVideoFrameCallback === 'function') {
      this.mode = 'rvfc';
      this._rvVideo = v;
      this.rvfc = v.requestVideoFrameCallback(this._tick);
    } else {
      this.mode = 'raf';
      this.raf = requestAnimationFrame(this._tick);
    }
  }

  _tick() {
    if (!this.running) return;
    this.rvfc = 0;
    this.raf = 0;
    const v = this.video;
    if (v) {
      if (this.mode === 'rvfc' || !v.paused) this._paint(v);
    }
    this._schedule();
  }

  _paint(video) {
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return false;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const target = VIZ_W / VIZ_H;
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;
    if (vw / vh > target) {
      sw = vh * target;
      sx = (vw - sw) / 2;
    } else {
      sh = vw / target;
      sy = (vh - sh) / 2;
    }
    const ctx = this.ctx;
    try {
      this.scratch.x.drawImage(video, sx, sy, sw, sh, 0, 0, SW, SH);
      const lv = this.levels;
      const k = Math.max(1, Math.min(lv.length, this.level));
      lv[0].x.drawImage(this.scratch.c, 0, 0, lv[0].w, lv[0].h);
      for (let i = 1; i < k; i++) lv[i].x.drawImage(lv[i - 1].c, 0, 0, lv[i].w, lv[i].h);
      for (let i = k - 1; i > 0; i--) lv[i - 1].x.drawImage(lv[i].c, 0, 0, lv[i - 1].w, lv[i - 1].h);
      const src = lv[0].c;
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.drawImage(src, 0, 0, VIZ_W, VIZ_H);
      const g = this.grade;
      if (g.overlay > 0) {
        ctx.globalCompositeOperation = 'overlay';
        ctx.globalAlpha = g.overlay;
        ctx.drawImage(src, 0, 0, VIZ_W, VIZ_H);
      }
      if (g.tint > 0) {
        ctx.globalCompositeOperation = 'soft-light';
        ctx.globalAlpha = g.tint;
        ctx.fillStyle = 'rgb(255, 150, 205)';
        ctx.fillRect(0, 0, VIZ_W, VIZ_H);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      if (g.darken > 0) {
        ctx.fillStyle = `rgba(0, 0, 0, ${g.darken})`;
        ctx.fillRect(0, 0, VIZ_W, VIZ_H);
      }
    } catch (err) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      return false;
    }
    if (this.hasPrev) {
      const t = (performance.now() - this.prevAt) / 420;
      if (t < 1) {
        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.drawImage(this.prev.c, 0, 0);
        ctx.globalAlpha = 1;
      } else {
        this.hasPrev = false;
      }
    }
    this.hasFrame = true;
    if (this.drawing !== video) {
      this.drawing = video;
      try {
        if (this.onfirst) this.onfirst(video);
      } catch (err) {
      }
    }
    return true;
  }
}
