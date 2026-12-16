// Chunky square-cornered icons, ink stroke on transparent.
const S = (body, vb = 24) => `<svg viewBox="0 0 ${vb} ${vb}" fill="none" stroke="#2a1f2d" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;

export const ICONS = {
  grid: S('<rect x="3.5" y="3.5" width="7" height="7" rx="1"/><rect x="13.5" y="3.5" width="7" height="7" rx="1"/><rect x="3.5" y="13.5" width="7" height="7" rx="1"/><rect x="13.5" y="13.5" width="7" height="7" rx="1" fill="#2a1f2d"/>'),
  bag: S('<path d="M4.5 8.5h15l-1.2 11.5H5.7z" fill="#fff6ec"/><path d="M8.5 8.5V7a3.5 3.5 0 0 1 7 0v1.5"/>'),
  gear: S('<path d="M12 2.8l2 2.4 3-.6.9 3 2.8 1.3-1 2.9 1 2.9-2.8 1.3-.9 3-3-.6-2 2.4-2-2.4-3 .6-.9-3-2.8-1.3 1-2.9-1-2.9 2.8-1.3.9-3 3 .6z" fill="#fff6ec"/><rect x="9.2" y="9.2" width="5.6" height="5.6" rx="1"/>'),
  pause: S('<rect x="6" y="5" width="4" height="14" rx="1" fill="#2a1f2d"/><rect x="14" y="5" width="4" height="14" rx="1" fill="#2a1f2d"/>'),
  close: S('<path d="M6 6l12 12M18 6L6 18" stroke-width="3.2"/>'),
  play: S('<path d="M7 4.5v15l12-7.5z" fill="#2a1f2d"/>'),
  home: S('<path d="M3.5 11L12 4l8.5 7"/><path d="M6 9.5V20h12V9.5" fill="#fff6ec"/><rect x="10" y="14" width="4" height="6"/>'),
  retry: S('<path d="M19 12a7 7 0 1 1-2.1-5"/><path d="M18 3.5v4.5h-4.5"/>'),
  next: S('<path d="M5 12h13M13 6l6 6-6 6" stroke-width="3"/>'),
  shield: S('<path d="M12 3l7.5 3v6c0 4.5-3.3 7.6-7.5 9-4.2-1.4-7.5-4.5-7.5-9V6z" fill="#fff6ec"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'),
  magnet: S('<path d="M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0z" fill="#fff6ec"/><path d="M5 8h4M15 8h4"/>'),
  paw: S('<rect x="7" y="12" width="10" height="8" rx="3" fill="#2a1f2d"/><rect x="3.5" y="8" width="3.6" height="4.4" rx="1.6" fill="#2a1f2d"/><rect x="8" y="4" width="3.4" height="4.6" rx="1.6" fill="#2a1f2d"/><rect x="12.6" y="4" width="3.4" height="4.6" rx="1.6" fill="#2a1f2d"/><rect x="16.9" y="8" width="3.6" height="4.4" rx="1.6" fill="#2a1f2d"/>', 24),
  sound: S('<path d="M4 9.5h4l5-4v13l-5-4H4z" fill="#fff6ec"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>'),
  heart: S('<path d="M12 20s-8-4.8-8-10.5A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.5C20 15.2 12 20 12 20z" fill="#ff7aa8"/>'),
  lock: S('<rect x="5" y="10.5" width="14" height="10" rx="1.5" fill="#fff6ec"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
};

// filled sprites used inside chips and stars
export const COIN = `<svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="3" fill="#ffd23f" stroke="#2a1f2d" stroke-width="2.6"/><rect x="8.5" y="8.5" width="7" height="7" rx="1" fill="none" stroke="#e8a92a" stroke-width="2.4"/></svg>`;
export const STAR = (on = true) => `<svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.2l-5.8 3.2 1.2-6.5L2.6 9.4l6.5-.8z" fill="${on ? '#ffd23f' : '#ffe9d6'}" stroke="#2a1f2d" stroke-width="2.2" stroke-linejoin="round"/></svg>`;
export const FLAG = `<svg viewBox="0 0 24 24"><path d="M5 21V3" stroke="#2a1f2d" stroke-width="2.8" stroke-linecap="round"/><path d="M6 4h13v9H6z" fill="#fff" stroke="#2a1f2d" stroke-width="2.4" stroke-linejoin="round"/><path d="M6 4h4.3v4.5H6zM14.6 4h4.4v4.5h-4.4zM10.3 8.5h4.3V13h-4.3z" fill="#2a1f2d"/></svg>`;

export function hydrateIcons(root = document) {
  root.querySelectorAll('[data-ico]').forEach((el) => { if (!el.firstChild) el.innerHTML = ICONS[el.dataset.ico] || ''; });
  root.querySelectorAll('.coin-ico').forEach((el) => { if (!el.firstChild) el.innerHTML = COIN; });
  root.querySelectorAll('.star-ico').forEach((el) => { if (!el.firstChild) el.innerHTML = STAR(true); });
  root.querySelectorAll('.flag-ico').forEach((el) => { if (!el.firstChild) el.innerHTML = FLAG; });
}
