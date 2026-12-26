

export const FAMILY_LABELS = {
  kinetic: 'Kinetic',
  scenes: 'Scenes',
  magnetic: 'Dot',
  native: 'Phone',
  sing: 'Sing',
};

export const STYLES = [
  { id: 'ship', name: 'Ship', family: 'kinetic', desc: 'Words land one at a time on a slow drifting wall.' },
  { id: 'fisheye', name: 'Fisheye', family: 'kinetic', desc: 'Three words at a time, bulging through a round lens.' },
  { id: 'visual', name: 'Visual', family: 'kinetic', desc: 'Sung words light up behind frosted chips.' },
  { id: 'wall', name: 'Wall', family: 'kinetic', desc: 'The whole song on one wall that keeps rising.' },
  { id: 'butter', name: 'Butter', family: 'kinetic', desc: 'Short phrases that slide in and out under a passing light.' },
  { id: 'slot-machine', name: 'Slot Machine', family: 'kinetic', desc: 'Three words at a time, dropped in like slot reels.' },
  { id: 'silk', name: 'Silk', family: 'kinetic', desc: 'Words sharpen into focus in place as they arrive.' },
  { id: 'prism', name: 'Prism', family: 'kinetic', desc: 'One word at a time, split into drifting rainbow copies.' },
  { id: 'karaoke', name: 'Karaoke', family: 'sing', desc: 'A rolling sing-along column with dots for long breaks.' },
  { id: 'liner', name: 'Liner', family: 'sing', desc: 'A calm column. Each word fills with light as it is sung.' },
  { id: 'codestyle', name: 'Codestyle', family: 'scenes', desc: 'The line as a lyric assignment row, with a caret.' },
  { id: 'branches', name: 'Branches', family: 'scenes', desc: 'A vertical song rail with a node for every line.' },
  { id: 'constellation', name: 'Constellation', family: 'scenes', desc: 'Stars above the words, joined one word at a time.' },
  { id: 'record', name: 'Record', family: 'magnetic', desc: 'A slow turning vinyl beside a three-line lyric block.' },
  { id: 'magnetic-rose', name: 'Magnetic Rose', family: 'magnetic', desc: 'A dot-matrix rose swaying beside the words.' },
  { id: 'ripple', name: 'Ripple', family: 'magnetic', desc: 'A quiet pool of dots under the words. Every line sends a ripple.' },
  { id: 'native-design', name: 'Native Design', family: 'native', desc: 'The song as a Messages thread, one bubble per line.' },
  { id: 'native-design-money', name: 'Native Design Money', family: 'native', desc: 'Each line arrives as Apple Cash and Wallet cards.', macOnly: true },
  { id: 'native-design-map', name: 'Native Design Map', family: 'native', desc: 'A walk across the map, one pin per line.', macOnly: true },
  { id: 'native-design-notifications', name: 'Native Design Notifications', family: 'native', desc: 'Lines arrive as Lock Screen notifications.', macOnly: true },
];

export const HIGHLIGHT_FX = [
  ['sweep', 'Sweep'],
  ['glow', 'Glow'],
  ['classic', 'Classic'],
  ['soft', 'Soft'],
];

export const FONTS = [
  { id: 'geist', name: 'Geist', stack: '"Geist", "Figtree", "Segoe UI", sans-serif' },
  { id: 'poppins', name: 'Poppins', stack: '"Poppins", "Figtree", "Segoe UI", sans-serif' },
  { id: 'figtree', name: 'Figtree', stack: '"Figtree", "Segoe UI", sans-serif' },
  { id: 'space-grotesk', name: 'Space Grotesk', stack: '"Space Grotesk", "Figtree", sans-serif' },
  { id: 'dm-sans', name: 'DM Sans', stack: '"DM Sans", "Figtree", sans-serif' },
  { id: 'sf-pro', name: 'SF Pro', stack: '"SF Pro Display", "SF Pro", "Segoe UI Variable Display", "Segoe UI", "Figtree", sans-serif' },
  { id: 'sf-rounded', name: 'SF Rounded', stack: '"SF Pro Rounded", "Nunito", "Segoe UI", sans-serif' },
  { id: 'new-york', name: 'New York', stack: '"New York", "Source Serif 4", Georgia, serif' },
  { id: 'helvetica-neue', name: 'Helvetica Neue', stack: '"Helvetica Neue", "Helvetica", "Arial", "Figtree", sans-serif' },
  { id: 'avenir-next', name: 'Avenir Next', stack: '"Avenir Next", "Avenir", "Figtree", "Segoe UI", sans-serif' },
  { id: 'futura', name: 'Futura', stack: '"Futura", "Jost", "Century Gothic", sans-serif' },
  { id: 'didot', name: 'Didot', stack: '"Didot", "Bodoni Moda", "Bodoni MT", Georgia, serif' },
  { id: 'playfair', name: 'Playfair Display', stack: '"Playfair Display", Georgia, serif' },
  { id: 'bebas-neue', name: 'Bebas Neue', stack: '"Bebas Neue", "Jost", "Arial Narrow", sans-serif' },
  { id: 'jetbrains-mono', name: 'JetBrains Mono', stack: '"JetBrains Mono", "Cascadia Code", Consolas, monospace' },
  { id: 'nunito', name: 'Nunito', stack: '"Nunito", "Figtree", "Segoe UI", sans-serif' },
  { id: 'jost', name: 'Jost', stack: '"Jost", "Futura", "Century Gothic", sans-serif' },
  { id: 'bodoni-moda', name: 'Bodoni Moda', stack: '"Bodoni Moda", "Didot", Georgia, serif' },
  { id: 'source-serif', name: 'Source Serif 4', stack: '"Source Serif 4", Georgia, serif' },
];


export const CUSTOM_FONTS = [];

export function setCustomFonts(list) {
  CUSTOM_FONTS.length = 0;
  if (Array.isArray(list)) CUSTOM_FONTS.push(...list);
}

const REGISTERED_FAMILIES = new Set();

export async function ensureCustomFont(entry) {
  if (!entry) return false;
  if (entry.registered || REGISTERED_FAMILIES.has(entry.family)) {
    entry.registered = true;
    return true;
  }
  if (!entry.dataUrl || typeof FontFace !== 'function') return false;
  try {
    const face = new FontFace(entry.family, `url("${entry.dataUrl}")`);
    await face.load();
    document.fonts.add(face);
    REGISTERED_FAMILIES.add(entry.family);
    entry.registered = true;
    return true;
  } catch (err) {
    console.error('custom font load failed', entry.name, err);
    return false;
  }
}

export const MOTIONS = [
  { id: 'smooth', name: 'Smooth' },
  { id: 'glide', name: 'Glide' },
  { id: 'pop', name: 'Pop' },
  { id: 'fade', name: 'Fade' },
  { id: 'off', name: 'Off' },
];

export const NATIVE_FONT = '"SF Pro Display", "SF Pro Text", "Segoe UI Variable Display", "Figtree", "Segoe UI", sans-serif';

export function styleById(id) {
  return STYLES.find((s) => s.id === id) || STYLES[0];
}

export function avStyles(platform) {
  return STYLES.filter((s) => platform === 'macos' || !s.macOnly);
}

export function fontById(id) {
  return FONTS.find((f) => f.id === id) || CUSTOM_FONTS.find((f) => f.id === id) || FONTS[0];
}
