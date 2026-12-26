import { applyVars } from '../shared/lyrics.js';
import { mountShip, mountFisheye, mountVisual, mountWall, mountButter, mountSlot, mountSilk } from './kinetic.js';
import { mountCodestyle, mountBranches, mountConstellation } from './scenes.js';
import { mountRecord } from './magnetic.js';
import { mountMagneticRose } from './rose.js';
import { mountKaraoke } from './karaoke.js';
import { mountLiner } from './liner.js';
import { mountPrism } from './prism.js';
import { mountRipple } from './ripple.js';
import {
  mountNativeDesign,
  mountNativeMoney,
  mountNativeMap,
  mountNativeNotifications,
} from './native.js';

const MOUNTS = {
  ship: mountShip,
  fisheye: mountFisheye,
  visual: mountVisual,
  wall: mountWall,
  butter: mountButter,
  'slot-machine': mountSlot,
  silk: mountSilk,
  prism: mountPrism,
  karaoke: mountKaraoke,
  liner: mountLiner,
  codestyle: mountCodestyle,
  branches: mountBranches,
  constellation: mountConstellation,
  record: mountRecord,
  'magnetic-rose': mountMagneticRose,
  ripple: mountRipple,
  'native-design': mountNativeDesign,
  'native-design-money': mountNativeMoney,
  'native-design-map': mountNativeMap,
  'native-design-notifications': mountNativeNotifications,
};

export function mountStyle(id, root, ctx) {
  const fn = MOUNTS[id] || MOUNTS.liner;
  root.classList.add('style-root', `style-${MOUNTS[id] ? id : 'liner'}`);
  root.dataset.hlfx = ctx.highlightFx || 'sweep';
  const scfg = ctx.styleCfg || {};
  const lineCount = Math.max(1, Math.min(7, Math.round(Number(scfg.lines) || 1)));
  root.dataset.lines = String(lineCount);
  root.dataset.align = scfg.align || 'center';
  root.innerHTML = '';
  if (ctx.base) root.style.setProperty('--base', ctx.base);
  applyVars(root, ctx.palette, ctx.fontStack, ctx.scale ?? 1);
  return fn(root, ctx) || { update() {} };
}
