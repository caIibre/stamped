// Stamped style catalog. Every style runs on Windows and macOS except the
// three Apple-only Native Design scenes.
export const FAMILY_LABELS = {
  kinetic: 'Kinetic type',
  scenes: 'Motion scenes',
  magnetic: 'Dot art',
  native: 'Phone screens',
  sing: 'Sing-along',
};

export const STYLES = [
  { id: 'ship', name: 'Ship', family: 'kinetic', desc: 'Words land one at a time on a slow drifting wall.', tile: 'linear-gradient(135deg,#0d2b4e 0%,#1e5a7a 55%,#f3a07a 100%)' },
  { id: 'fisheye', name: 'Fisheye', family: 'kinetic', desc: 'Three words at a time, bulging through a round lens.', tile: 'linear-gradient(135deg,#2b1245 0%,#7a2b7d 55%,#f08a8a 100%)' },
  { id: 'visual', name: 'Visual', family: 'kinetic', desc: 'One word at a time, with a small icon beside it.', tile: 'linear-gradient(135deg,#1d1440 0%,#4a2f7a 55%,#f3b7a8 100%)' },
  { id: 'fisheye-visual', name: 'Fisheye Visual', family: 'kinetic', desc: 'The fisheye stack, with icons beside matching words.', tile: 'linear-gradient(135deg,#301021 0%,#8a2f4b 55%,#f6b39a 100%)' },
  { id: 'wall', name: 'Wall', family: 'kinetic', desc: 'The whole song on one wall that keeps rising.', tile: 'linear-gradient(135deg,#123a63 0%,#4a6fa0 55%,#e7a27f 100%)' },
  { id: 'butter', name: 'Butter', family: 'kinetic', desc: 'Short phrases that slide in and out under a passing light.', tile: 'linear-gradient(135deg,#3a1240 0%,#a53a70 55%,#f3a18e 100%)' },
  { id: 'slot-machine', name: 'Slot Machine', family: 'kinetic', desc: 'Three words at a time, dropped in like slot reels.', tile: 'linear-gradient(135deg,#0f2e2a 0%,#2b7a5e 55%,#c8dc8e 100%)' },
  { id: 'silk', name: 'Silk', family: 'kinetic', desc: 'Words sharpen into focus in place as they arrive.', tile: 'linear-gradient(135deg,#141c44 0%,#3f4f92 55%,#b9c2ef 100%)' },
  { id: 'prism', name: 'Prism', family: 'kinetic', desc: 'One word at a time, split into drifting rainbow copies.', tile: 'linear-gradient(135deg,#160f33 0%,#5b2a86 45%,#f25f8b 75%,#ffd27a 100%)' },
  { id: 'ticker', name: 'Ticker', family: 'kinetic', desc: 'The line rolls along a news ticker at the bottom.', tile: 'linear-gradient(135deg,#101010 0%,#26262b 55%,#f2c14e 100%)' },
  { id: 'karaoke', name: 'Karaoke', family: 'sing', desc: 'Two letters light up at a time, then the line glides on.', tile: 'linear-gradient(135deg,#131a2e 0%,#2c3f6b 50%,#ffd9c2 100%)' },
  { id: 'liner', name: 'Liner', family: 'sing', desc: 'A calm column. Each word fills with light as it is sung.', tile: 'linear-gradient(135deg,#0d1016 0%,#2a3140 55%,#e8ecf5 100%)' },
  { id: 'codestyle', name: 'Codestyle', family: 'scenes', desc: 'The line typed out as code, with a blinking cursor.', tile: 'linear-gradient(135deg,#0b1f1c 0%,#155e52 55%,#e7c66b 100%)' },
  { id: 'codestyle-visual', name: 'Codestyle Visual', family: 'scenes', desc: 'Codestyle, with icons beside the words.', tile: 'linear-gradient(135deg,#10201a 0%,#2f6b3c 55%,#b9d47a 100%)' },
  { id: 'branches', name: 'Branches', family: 'scenes', desc: 'A line draws itself and lights a node for every word.', tile: 'linear-gradient(135deg,#0f2420 0%,#2f6f5f 55%,#9fd3b8 100%)' },
  { id: 'web', name: 'Web', family: 'scenes', desc: 'Each line spun into a web, one strand per word.', tile: 'linear-gradient(135deg,#131a3d 0%,#3a3f8f 55%,#c2b6ef 100%)' },
  { id: 'constellation', name: 'Constellation', family: 'scenes', desc: 'Each line drawn as stars, joined one word at a time.', tile: 'linear-gradient(135deg,#0a1026 0%,#262a6e 55%,#8f8fe6 100%)' },
  { id: 'zine', name: 'Zine', family: 'scenes', desc: 'Cut-out letters and tilted stickers on paper.', tile: 'linear-gradient(135deg,#f1e7d3 0%,#e0c9a6 50%,#8c3b2e 100%)' },
  { id: 'record', name: 'Record', family: 'magnetic', desc: 'A spinning disc of dots that snaps into the words.', tile: 'linear-gradient(135deg,#161335 0%,#3f2f7a 55%,#b98ad6 100%)' },
  { id: 'magnetic-rose', name: 'Magnetic Rose', family: 'magnetic', desc: 'A dot-matrix rose swaying behind the current line.', tile: 'linear-gradient(135deg,#2a1424 0%,#7a3552 55%,#e7a07c 100%)' },
  { id: 'ripple', name: 'Ripple', family: 'magnetic', desc: 'A pool of dots. Each word sends a ripple outward.', tile: 'linear-gradient(135deg,#0c1f2e 0%,#1e5f7a 55%,#9be3e0 100%)' },
  { id: 'native-design', name: 'Native Design', family: 'native', desc: 'The song as a Messages thread, one bubble per line.', tile: 'linear-gradient(135deg,#3a2a5c 0%,#6d4c9e 55%,#f2a25c 100%)' },
  { id: 'native-design-money', name: 'Native Design Money', family: 'native', desc: 'Each line arrives as Apple Cash and Wallet cards.', macOnly: true, tile: 'linear-gradient(135deg,#0f2a1c 0%,#1e6b45 55%,#c6e78f 100%)' },
  { id: 'native-design-map', name: 'Native Design Map', family: 'native', desc: 'A walk across the map, one pin per line.', macOnly: true, tile: 'linear-gradient(135deg,#233b2e 0%,#4f7b5a 55%,#e8c79a 100%)' },
  { id: 'native-design-notifications', name: 'Native Design Notifications', family: 'native', desc: 'Lines arrive as Lock Screen notifications.', macOnly: true, tile: 'linear-gradient(135deg,#3a1626 0%,#8a3652 55%,#f3b18a 100%)' },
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

/* Fonts the user imported themselves (local file or direct link). */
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
