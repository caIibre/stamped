import { applyVars } from '../shared/lyrics.js';
import {
  mountShip,
  mountFisheye,
  mountVisual,
  mountFisheyeVisual,
  mountWall,
  mountButter,
  mountSlot,
  mountSilk,
} from './kinetic.js';
import {
  mountCodestyle,
  mountCodestyleVisual,
  mountBranches,
  mountWeb,
  mountConstellation,
} from './scenes.js';
import { mountRecord } from './magnetic.js';
import { mountMagneticRose } from './rose.js';
import { mountKaraoke } from './karaoke.js';
import { mountLiner } from './liner.js';
import { mountPrism } from './prism.js';
import { mountTicker } from './ticker.js';
import { mountRipple } from './ripple.js';
import { mountZine } from './zine.js';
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
  'fisheye-visual': mountFisheyeVisual,
  wall: mountWall,
  butter: mountButter,
  'slot-machine': mountSlot,
  silk: mountSilk,
  prism: mountPrism,
  ticker: mountTicker,
  karaoke: mountKaraoke,
  liner: mountLiner,
  codestyle: mountCodestyle,
  'codestyle-visual': mountCodestyleVisual,
  branches: mountBranches,
  web: mountWeb,
  constellation: mountConstellation,
  zine: mountZine,
  record: mountRecord,
  'magnetic-rose': mountMagneticRose,
  ripple: mountRipple,
  'native-design': mountNativeDesign,
  'native-design-money': mountNativeMoney,
  'native-design-map': mountNativeMap,
  'native-design-notifications': mountNativeNotifications,
};

/// Mounts one lyric style into `root` and returns { update(t), remount? }.
export function mountStyle(id, root, ctx) {
  const fn = MOUNTS[id] || MOUNTS.visual;
  root.classList.add('style-root', `style-${id}`);
  root.innerHTML = '';
  if (ctx.base) root.style.setProperty('--base', ctx.base);
  applyVars(root, ctx.palette, ctx.fontStack, ctx.scale ?? 1);
  return fn(root, ctx) || { update() {} };
}
