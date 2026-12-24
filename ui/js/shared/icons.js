const ICONS = {
  hourglass: '<path d="M7 3h10v3.5L12 12l5 5.5V21H7v-3.5L12 12 7 6.5z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 6.5"/>',
  heart: '<path d="M12 20.5S4.5 16 2.6 11.6C1.1 8.2 3.4 4.8 7 4.8c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.6 0 5.9 3.4 4.4 6.8C19.5 16 12 20.5 12 20.5z"/>',
  star: '<path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/>',
  moon: '<path d="M20.5 13.2A8.6 8.6 0 1 1 10.8 3.5a7 7 0 0 0 9.7 9.7z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8L6 18M18 6l1.8-1.8"/>',
  flame: '<path d="M12 21.5c3.8 0 6.8-2.9 6.8-6.8 0-2.9-1.9-4.9-2.9-6.8-1 2.9-2.9 3.9-3.9 1.9-1-1.9 0-4.9-1-6.8-2.9 2.9-5.8 6.8-5.8 11.7 0 3.9 3 6.8 6.8 6.8z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  droplet: '<path d="M12 2.7l5 6.3a6 6 0 1 1-10 0z"/>',
  cloud: '<path d="M17.5 19a4.5 4.5 0 0 0 .6-8.96A6.2 6.2 0 0 0 6 10.2 4.5 4.5 0 0 0 6.5 19z"/>',
  phone: '<path d="M21.5 16.6v2.7a1.8 1.8 0 0 1-2 1.8 17.8 17.8 0 0 1-7.8-2.8 17.5 17.5 0 0 1-5.4-5.4A17.8 17.8 0 0 1 3.5 5a1.8 1.8 0 0 1 1.8-2h2.7a1.8 1.8 0 0 1 1.8 1.5c.1.9.4 1.8.7 2.6a1.8 1.8 0 0 1-.4 1.9L9 10.2a14 14 0 0 0 5.4 5.4l1.2-1.1a1.8 1.8 0 0 1 1.9-.4c.8.3 1.7.6 2.6.7a1.8 1.8 0 0 1 1.4 1.8z"/>',
  mic: '<rect x="9" y="2.5" width="6" height="11" rx="3"/><path d="M18.5 10.5v1.7a6.5 6.5 0 0 1-13 0v-1.7M12 18.7v2.8"/>',
  music: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.3" cy="18" r="2.8"/><circle cx="17.3" cy="16" r="2.8"/>',
  umbrella: '<path d="M21.5 12a9.5 9.5 0 0 0-19 0z"/><path d="M12 12v6.2a2 2 0 0 0 4 0"/>',
  car: '<path d="M4.5 16.5h15l-1.6-5a1.8 1.8 0 0 0-1.7-1.2H7.8a1.8 1.8 0 0 0-1.7 1.2z"/><circle cx="7.5" cy="16.5" r="1.6"/><circle cx="16.5" cy="16.5" r="1.6"/>',
  plane: '<path d="M21.5 2.5L11 13M21.5 2.5l-6.5 19-4-8.5-8.5-4z"/>',
  tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2.5 12.5V2.5h10l8.1 8.1a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  coin: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.8"/>',
  key: '<circle cx="7.5" cy="16" r="4"/><path d="M10.5 13L20.5 3M16 7.5l3 3M13 10.5l2 2"/>',
  building: '<path d="M4.5 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16.5 9h1.5a2 2 0 0 1 2 2v10M2.5 21h19M8 7h4M8 11h4M8 15h4"/>',
  home: '<path d="M3 10.2l9-7 9 7V20a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22v-9h6v9"/>',
  eye: '<path d="M2.2 12S5.8 5 12 5s9.8 7 9.8 7-3.6 7-9.8 7S2.2 12 2.2 12z"/><circle cx="12" cy="12" r="3"/>',
  flower: '<circle cx="12" cy="12" r="2.6"/><path d="M12 9.4c-1.6-4 .2-6.4 2.4-6.4 2 0 3 2.4 1.4 4.6M14.6 12c4-1.6 6.4.2 6.4 2.4 0 2-2.4 3-4.6 1.4M12 14.6c1.6 4-.2 6.4-2.4 6.4-2 0-3-2.4-1.4-4.6M9.4 12c-4 1.6-6.4-.2-6.4-2.4 0-2 2.4-3 4.6-1.4"/>',
  snow: '<path d="M12 2v20M4.2 4.2l15.6 15.6M19.8 4.2L4.2 19.8M12 6l-2.2-2M12 6l2.2-2M12 18l-2.2 2M12 18l2.2 2"/>',
  sparkle: '<path d="M12 2.8l1.9 5.5 5.5 1.9-5.5 1.9L12 17.6l-1.9-5.5-5.5-1.9 5.5-1.9z"/><path d="M19 16.5l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  pin: '<path d="M12 21.5s7-6 7-11.7A7 7 0 1 0 5 9.8c0 5.7 7 11.7 7 11.7z"/><circle cx="12" cy="9.8" r="2.4"/>',
  arrowDown: '<path d="M12 4.5v15M5.5 13l6.5 6.5L18.5 13"/>',
  arrowUp: '<path d="M12 19.5v-15M5.5 11L12 4.5 18.5 11"/>',
};

const WORD_ICONS = {
  wait: 'hourglass', minute: 'check', clock: 'clock', time: 'clock', hour: 'clock',
  city: 'building', town: 'building', home: 'home', house: 'home', stay: 'home',
  lucky: 'sparkle', gold: 'sparkle', coin: 'coin', money: 'coin', name: 'tag',
  heart: 'heart', love: 'heart', paper: 'plane', plane: 'plane', fly: 'plane',
  moon: 'moon', night: 'moon', sleep: 'moon', stars: 'star', star: 'star',
  sky: 'cloud', cloud: 'cloud', dream: 'cloud', water: 'droplet', rain: 'umbrella',
  fire: 'flame', flame: 'flame', call: 'phone', phone: 'phone', dance: 'music',
  sing: 'mic', song: 'music', music: 'music', drive: 'car', car: 'car',
  sun: 'sun', light: 'sun', eyes: 'eye', eye: 'eye', rose: 'flower', flower: 'flower',
  cold: 'snow', snow: 'snow', key: 'key', message: 'message', here: 'pin', down: 'arrowDown', up: 'arrowUp',
};

export function iconKeyFor(word) {
  const clean = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  return WORD_ICONS[clean] || null;
}

export function iconFor(word) {
  const key = iconKeyFor(word);
  if (!key) return '';
  return `<span class="wicon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${ICONS[key]}</svg></span>`;
}

export function iconSvg(name) {
  return ICONS[name] || '';
}
