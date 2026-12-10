// ── Shared color palette ────────────────────────────────────────────────
// Every color re-used across the JS files (timeline canvas, PDF export,
// status messages, etc). Each color appears once, named for what it looks
// like; change a value here and it updates everywhere it is used.
// Note: this is separate from the PALETTE array in config.js, which is
// the per-category event-color rotation, not repeated UI chrome.
// The page's CSS colors live in the :root block at the top of styles.css;
// lightGray, midGray, darkGray and red below match --color-light-gray, --color-border, --color-text and --color-red.
const COLORS = {
  lightGray: '#F5F5F5',  // lightest: canvas, header & label-panel backgrounds, row backgrounds
  midGray:   '#D9D9D9',  // medium: timeline ticks, lines between categories, dividers, crosshair
  darkGray:  '#6E6E6E',  // dark: all letters (event labels, category labels, axis dates)
  indigo:    '#6366f1',  // links in the Storybox, PDF print button
  red:       '#FD1901',  // today marker (same red as the title & sidebar drag handle)
};
