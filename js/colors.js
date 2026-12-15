// ── Shared color palette ────────────────────────────────────────────────
// Note: this is separate from the PALETTE array in config.js, 
// which is the per-category event-color rotation, not repeated UI chrome.
const COLORS = {
  lightGray: '#F5F5F5',
  midGray:   '#D9D9D9',
  darkGray:  '#6E6E6E',
  indigo:    '#6366f1',
  red:       '#FD1901',
  brandRed:  '#CF0501', // same as --color-brand-red in styles.css (side-menu drag line, hover line)
};

// Colour for text written on top of an event bar: light grey on dark bars, dark grey on light ones.
// Brightness runs from 0 (black) to 1 (white); raise the limit to give more bars light text.
const DARK_BAR_LIMIT = 0.3;
function textColorOn(barColor) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(barColor || '');
  if (!m) return COLORS.darkGray;
  const [r, g, b] = m.slice(1).map(h => {
    const v = parseInt(h, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < DARK_BAR_LIMIT ? COLORS.lightGray : COLORS.darkGray;
}
