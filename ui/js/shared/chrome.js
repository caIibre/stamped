import { invoke, isTauri } from './bridge.js';

let tipEl = null;
let tipTarget = null;
let tipTimer = 0;
let ctxEl = null;
let dragPress = null;

const DRAG_BLOCK = 'button, a, input, textarea, select, label, [data-nodrag], .panel, .pop, .sheet, .picker, .modal, .tabs, .tr, .icon-pill, .wdot, .svc, #ctx, #tip';

export function setTip(el, text) {
  if (!el) return;
  el.removeAttribute('title');
  if (text) el.dataset.tip = text;
  else delete el.dataset.tip;
  if (tipTarget === el && tipEl && tipEl.classList.contains('show')) showTip(el);
}

export function migrateTitles(root = document) {
  for (const el of root.querySelectorAll('[title]')) {
    const t = el.getAttribute('title');
    el.removeAttribute('title');
    if (t && !el.dataset.tip) el.dataset.tip = t;
  }
}

function ensureTip() {
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.id = 'tip';
    tipEl.setAttribute('role', 'tooltip');
    document.body.appendChild(tipEl);
  }
  return tipEl;
}

export function hideTip() {
  clearTimeout(tipTimer);
  tipTarget = null;
  if (tipEl) tipEl.classList.remove('show');
}

function showTip(el) {
  if (!el || !el.isConnected) return;
  const text = el.dataset.tip || '';
  if (!text) {
    hideTip();
    return;
  }
  const t = ensureTip();
  t.textContent = text;
  t.classList.add('show');
  const r = el.getBoundingClientRect();
  const tw = t.offsetWidth;
  const th = t.offsetHeight;
  let x = r.left + r.width / 2 - tw / 2;
  let y = r.bottom + 10;
  if (y + th > window.innerHeight - 8) y = r.top - th - 10;
  x = Math.max(8, Math.min(window.innerWidth - tw - 8, x));
  y = Math.max(8, Math.min(window.innerHeight - th - 8, y));
  t.style.left = `${Math.round(x)}px`;
  t.style.top = `${Math.round(y)}px`;
}

function scheduleTip(el) {
  clearTimeout(tipTimer);
  tipTarget = el;
  tipTimer = setTimeout(() => {
    if (tipTarget === el) showTip(el);
  }, 200);
}

function onOver(e) {
  const el = e.target instanceof Element ? e.target.closest('[data-tip]') : null;
  if (el === tipTarget) return;
  if (!el) {
    hideTip();
    return;
  }
  scheduleTip(el);
}

function ensureCtx() {
  if (!ctxEl) {
    ctxEl = document.createElement('div');
    ctxEl.id = 'ctx';
    ctxEl.setAttribute('role', 'menu');
    document.body.appendChild(ctxEl);
  }
  return ctxEl;
}

export function hideCtx() {
  if (ctxEl) ctxEl.classList.remove('show');
}

function isEditable(el) {
  if (!el) return null;
  if (el.tagName === 'TEXTAREA') return el;
  if (el.tagName === 'INPUT') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    return ['color', 'range', 'checkbox', 'file', 'radio', 'button'].includes(type) ? null : el;
  }
  return el.isContentEditable ? el.closest('[contenteditable="true"]') || el : null;
}

function artImageAt(x, y) {
  const wrap = document.querySelector('.art-wrap');
  const img = document.querySelector('#art-img');
  if (!img || !img.getAttribute('src')) return null;
  if (wrap) {
    const cs = getComputedStyle(wrap);
    if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return null;
  }
  const r = img.getBoundingClientRect();
  if (r.width < 8 || r.height < 8) return null;
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom ? img : null;
}

async function imageToPng(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  return await new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
}

async function copyImage(img) {
  try {
    const blob = await imageToPng(img);
    if (!blob) return;
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return;
    }
  } catch (err) {
    console.error('copy image failed', err);
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (err) {
    document.execCommand('copy');
  }
}

function buildCtxItems(target, artImg, selText) {
  const items = [];
  const field = isEditable(target);
  if (field) {
    items.push({ label: 'Cut', run: () => { field.focus(); document.execCommand('cut'); } });
    items.push({ label: 'Copy', run: () => { field.focus(); document.execCommand('copy'); } });
    items.push({ label: 'Paste', run: () => { field.focus(); document.execCommand('paste'); } });
    items.push({ sep: true });
    items.push({ label: 'Select all', run: () => { field.focus(); if (field.select) field.select(); else document.execCommand('selectAll'); } });
  } else {
    if (selText) items.push({ label: 'Copy', run: () => copyText(selText) });
    if (artImg) items.push({ label: 'Copy image', run: () => copyImage(artImg) });
  }
  if (items.length) items.push({ sep: true });
  items.push({ label: 'Hide Stamped', run: () => invoke('win_hide') });
  return items;
}

function openCtx(x, y, items) {
  hideTip();
  const el = ensureCtx();
  el.innerHTML = '';
  for (const it of items) {
    if (it.sep) {
      const s = document.createElement('div');
      s.className = 'ctx-sep';
      el.appendChild(s);
      continue;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ctx-item';
    b.setAttribute('role', 'menuitem');
    b.textContent = it.label;
    b.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      hideCtx();
      try {
        await it.run();
      } catch (err) {
        console.error(err);
      }
    });
    el.appendChild(b);
  }
  el.classList.add('show');
  const r = el.getBoundingClientRect();
  const px = Math.max(8, Math.min(window.innerWidth - r.width - 8, x));
  const py = Math.max(8, Math.min(window.innerHeight - r.height - 8, y));
  el.style.left = `${Math.round(px)}px`;
  el.style.top = `${Math.round(py)}px`;
}

function onContextMenu(e) {
  e.preventDefault();
  e.stopPropagation();
  hideTip();
  const target = e.target instanceof Element ? e.target : null;
  let artImg = null;
  if (target && target.id === 'art-img') artImg = target;
  else if (!(target && target.closest('.panel, .pop, .sheet, .picker, .modal'))) artImg = artImageAt(e.clientX, e.clientY);
  const sel = window.getSelection();
  const selText = sel && !sel.isCollapsed ? sel.toString().trim() : '';
  openCtx(e.clientX, e.clientY, buildCtxItems(target, artImg, selText));
}

async function startResize(dir) {
  try {
    const api = window.__TAURI__ && window.__TAURI__.window;
    const win = api && api.getCurrentWindow && api.getCurrentWindow();
    if (win && win.startResizeDragging) {
      await win.startResizeDragging(dir);
      return;
    }
  } catch (err) {
    console.error('resize api failed', err);
  }
  try {
    await invoke('plugin:window|start_resize_dragging', { label: 'main', value: dir });
  } catch (err) {
    console.error('resize command failed', err);
  }
}

function onPointerDown(e) {
  const t = e.target instanceof Element ? e.target : null;
  if (t && t.closest('#ctx')) return;
  hideCtx();
  hideTip();
  if (e.button !== 0) return;
  if (!t || t.closest(DRAG_BLOCK)) {
    dragPress = null;
    return;
  }
  const now = performance.now();
  const dbl = dragPress && now - dragPress.t < 420 && Math.abs(e.clientX - dragPress.x) < 6 && Math.abs(e.clientY - dragPress.y) < 6;
  dragPress = dbl ? null : { t: now, x: e.clientX, y: e.clientY };
  if (dbl) {
    invoke('win_toggle_maximize');
    return;
  }
  if (isTauri) invoke('win_start_drag');
}

function wireResize() {
  const wrap = document.getElementById('win-resize');
  if (!wrap) return;
  wrap.addEventListener('pointerdown', (e) => {
    const h = e.target instanceof Element ? e.target.closest('[data-resize]') : null;
    if (!h || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    hideTip();
    hideCtx();
    startResize(h.dataset.resize);
  });
}

export function wireChrome() {
  migrateTitles();
  wireResize();
  document.addEventListener('mouseover', onOver);
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('contextmenu', onContextMenu, true);
  document.addEventListener('scroll', () => { hideTip(); hideCtx(); }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hideCtx();
      hideTip();
    }
  });
  window.addEventListener('blur', () => { hideTip(); hideCtx(); });
  window.addEventListener('resize', () => { hideTip(); hideCtx(); });
  window.addEventListener('wheel', () => hideTip(), { passive: true });
}
