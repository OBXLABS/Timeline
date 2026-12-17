// ── Layout constants ─────────────────────────────────────────────────────
let LABEL_W     = 150;  // category column width
function computeLabelW() {
  if (window.innerWidth < 480) return 90;
  if (window.innerWidth < 768) return 110;
  return 150;
}
let AXIS_H     = 59;    // height of the top & bottom time axes without their 1px line; from --axis-h in styles.css (see redraw)
let AXIS_START;         // Jan 1 of the earliest event's year; set in parse()
const BAR_H    = 28;    // event bar height
const LABEL_CHARS  = 17; // category names wrap after this many letters…
const LABEL_LINE_H = 14; // …into lines this high
const LANE_GAP = 8;     // between two lanes
const LANE_H   = BAR_H + LANE_GAP;
const LANE_PAD = 10;    // above the first & below the last lane of a row
const NS       = 'http://www.w3.org/2000/svg';

// Event colours, given to the categories in order
const PALETTE = [
  '#0B3FAC','#F47D20','#FBB03B','#FD1901',
  '#00AEEF','#EC288F','#22C55E','#673091',
  '#D9D9D9','#D9D9D9','#D9D9D9','#D9D9D9'
];

// ── State ────────────────────────────────────────────────────────────────
let events    = [];
let groups    = [];
let orgs      = [];
let programs  = [];
let projects  = [];
let groupColor = {};
let groupVis  = new Set();
let orgVis    = new Set();
let programVis = new Set();
let projVis   = new Set();
let categoryGroups = [];          // [{ title, items, subGroups }] — category filter sections
let accordionState = new Map();   // section title → open?
let dimLabels = { orgs: 'Group', programs: 'Program', projects: 'Projects' };
let programGroups = [];           // [{ label, items }] — sub-groups within Funding Agency (CV only)
const hasFineMouse = () => window.matchMedia('(pointer: fine)').matches; // mouse or trackpad
let minTs, maxTs;
let laneMinEffMs = 86400000; // min effective event width used for lane stacking; set in parse()
let rowHeights = {};   // group -> row height in px
let lanesTop   = {};   // group -> space above its first lane
let groupY     = {};   // group -> row's Y offset (updated each redraw)
let scale      = 1e-8;   // pixels per millisecond
let panX       = 0;
let dragging   = false;
let dragStartX, dragStartPan, dragStartY, dragStartScrollTop;
let crosshairG = null, evGRef = null, crosshairSvgH = 0;

// ── Render caches ─────────────────────────────────────────────────────────
let _rafPending  = false; // at most one redraw per animation frame
let _visEvsDirty = true;  // true → recompute _visEvsCache on next redraw
let _visEvsCache = [];    // events.filter(isEventVisible)

// ── DOM refs ─────────────────────────────────────────────────────────────
const wrap     = document.getElementById('tl-wrap');
const tlSvg    = document.getElementById('tl-svg');
const hdrSvg   = document.getElementById('hdr-svg');
const emptyEl  = document.getElementById('empty');
const filDiv   = document.getElementById('filters');
const cntEl    = Object.assign(document.createElement('div'), { id: 'event-count' });
const tooltip  = document.getElementById('tooltip');

// ── Event hover box ───────────────────────────────────────────────────────
let _hideTimer = null;
function _cancelHide() { if (_hideTimer) { clearTimeout(_hideTimer); _hideTimer = null; } }
function hideTooltip()   { _hideTimer = setTimeout(() => { tooltip.style.display = 'none'; _hideTimer = null; }, 180); }

// Shrink the hover box to its longest line of text (CSS alone leaves it at max-width as soon as text wraps).
function fitTooltipWidth() {
  tooltip.style.width = ''; // back to the CSS width (up to max-width) before measuring
  const walker = document.createTreeWalker(tooltip, NodeFilter.SHOW_TEXT);
  const range  = document.createRange();
  let left = Infinity, right = -Infinity;
  while (walker.nextNode()) {
    if (!walker.currentNode.textContent.trim()) continue;
    range.selectNodeContents(walker.currentNode);
    for (const r of range.getClientRects()) { left = Math.min(left, r.left); right = Math.max(right, r.right); }
  }
  if (right <= left) return;
  const cs    = getComputedStyle(tooltip);
  const extra = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((s, k) => s + parseFloat(cs[k]), 0);
  tooltip.style.width = Math.ceil(right - left + extra) + 'px';
}

function showTooltip(ev, x, y, color) {
  _cancelHide();
  document.getElementById('tt-headline').textContent = ev.headline;
  document.getElementById('tt-headline').style.color = color || ''; // same colour as the event's bar
  document.getElementById('tt-desc').innerHTML       = linkify(ev.description || '');
  const dateStr = ev.end > ev.start
    ? `${fmtDate(ev.start)} – ${fmtDate(ev.end)}`
    : fmtDate(ev.start);
  document.getElementById('tt-date').textContent = dateStr;
  tooltip.style.display = 'block';
  fitTooltipWidth();
  const tw = tooltip.offsetWidth;
  const th = tooltip.offsetHeight;
  tooltip.style.left = (x + 14 + tw > window.innerWidth ? x - tw - 10 : x + 14) + 'px';
  tooltip.style.top  = (y + 14 + th > window.innerHeight ? y - th - 6  : y + 14) + 'px';
}

tooltip.addEventListener('mouseenter', _cancelHide);
tooltip.addEventListener('mouseleave', hideTooltip);
