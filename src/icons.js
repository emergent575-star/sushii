// Small flat SVG glyphs for ingredients and UI. Drawn on a 48x48 grid, 2.5px ink outlines.
const ink = '#1C1A17';
const wrap = (body) => `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" stroke="${ink}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;

export const ING_SVG = {
  rice: wrap(`<path d="M8 32 Q24 6 40 32 Z" fill="#FFFDF6"/><path d="M6 32h36v4a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="#5C7C8A"/><path d="M18 24l2-1M26 20l2 1M23 28l2-1" stroke-width="2"/>`),
  nori: wrap(`<rect x="9" y="9" width="30" height="30" fill="#24312A"/><path d="M15 9v30M21 9v30M27 9v30M33 9v30" stroke="#3E5446" stroke-width="1.5"/>`),
  salmon: wrap(`<path d="M7 30 Q8 16 24 15 Q40 14 41 26 Q40 34 24 34 Q9 35 7 30Z" fill="#F28B5B"/><path d="M15 18 Q19 25 15 33M23 16 Q27 25 23 34M31 16 Q35 25 31 33" stroke="#FFE3D2" stroke-width="2.5"/>`),
  tuna: wrap(`<path d="M8 17h32l-3 16H11z" fill="#C9343C"/><path d="M14 22h20" stroke="#E46C70" stroke-width="2"/>`),
  egg: wrap(`<rect x="8" y="14" width="32" height="20" rx="2" fill="#F5C33B"/><path d="M8 21h32M8 27h32" stroke="#D99B1A" stroke-width="2"/>`),
  shrimp: wrap(`<path d="M36 12 Q14 10 12 28 Q12 38 22 38 Q16 30 22 24 Q28 20 38 22 Z" fill="#F28B5B"/><path d="M20 15l3 7M27 13l1 8M33 13l0 8" stroke="#FFE3D2" stroke-width="2"/><path d="M36 12l6-4M38 22l5 2"/>`),
  noodles: wrap(`<path d="M8 26h32a16 16 0 0 1-32 0z" fill="#FFFDF6"/><path d="M14 24 q3-10 6 0 q3-10 6 0 q3-10 6 0" fill="none" stroke="#E8C36A" stroke-width="3"/><path d="M8 26h32"/>`),
  broth: wrap(`<path d="M7 22h34a17 15 0 0 1-34 0z" fill="#8F2A2F"/><ellipse cx="24" cy="22" rx="17" ry="4" fill="#C9864D"/><path d="M18 14q-2-3 0-6M26 14q-2-3 0-6" fill="none" stroke-width="2"/>`),
  dough: wrap(`<path d="M10 32 Q10 16 24 14 Q38 16 38 32 Z" fill="#F1E2C4"/><path d="M24 14 Q22 22 17 30M24 14 Q26 22 31 30M24 14v17" stroke="#C9B48E" stroke-width="2"/><path d="M8 32h32" />`),
  veg: wrap(`<path d="M24 40 Q8 30 12 12 Q30 10 36 26 Q36 36 24 40Z" fill="#8DB33A"/><path d="M24 40 Q22 26 14 16" fill="none" stroke="#5E7E22" stroke-width="2"/>`),
  mochi: wrap(`<circle cx="14" cy="24" r="7" fill="#9CC34B"/><circle cx="24" cy="24" r="7" fill="#FFFDF6"/><circle cx="34" cy="24" r="7" fill="#E07A9A"/>`),
  sugar: wrap(`<path d="M12 18l12-7 12 7v14l-12 7-12-7z" fill="#FFFDF6"/><path d="M12 18l12 7 12-7M24 25v14" fill="none"/>`),
};

export const COIN_SVG = `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg"><circle cx="24" cy="24" r="19" fill="#F5C33B" stroke="${ink}" stroke-width="3"/><circle cx="24" cy="24" r="12" fill="none" stroke="#D99B1A" stroke-width="2.5"/><rect x="20" y="20" width="8" height="8" fill="${ink}" transform="rotate(45 24 24)"/></svg>`;

export const STAR_SVG = (on) => `<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" fill="${on ? '#F5C33B' : '#E2D6BC'}" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;

export const UI_SVG = {
  pause: `<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" fill="currentColor"/><rect x="14" y="5" width="4" height="14" fill="currentColor"/></svg>`,
  close: `<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="3" stroke-linecap="square"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  sound: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8q3 4 0 8" stroke="currentColor" stroke-width="2.2" fill="none"/></svg>`,
  mute: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2.2"/></svg>`,
  knife: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M3 17L17 3l3 3-9 9z" fill="currentColor"/><path d="M11 15l-4 4-2-2 4-4"/></svg>`,
  seat: `<svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="5" width="16" height="5"/><rect x="6" y="10" width="3" height="10"/><rect x="15" y="10" width="3" height="10"/></svg>`,
  pad: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="5" y="3" width="14" height="18"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>`,
  plate: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><ellipse cx="12" cy="14" rx="9" ry="5"/><path d="M7 13q5-6 10 0" fill="currentColor"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4 4h7v16H4zM13 4h7v16h-7z"/></svg>`,
  up: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3l8 9h-5v9H9v-9H4z"/></svg>`,
  hand: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><path d="M12 20c-4 0-6-3-6-6V9a1.5 1.5 0 0 1 3 0v3V5a1.5 1.5 0 0 1 3 0v6V4a1.5 1.5 0 0 1 3 0v7V6a1.5 1.5 0 0 1 3 0v8c0 3-2 6-6 6z"/></svg>`,
  coinBag: `<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="8"/></svg>`,
};
