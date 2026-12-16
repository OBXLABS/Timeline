// ── Lane stacking ─────────────────────────────────────────────────────────
// Overlapping events in a category are stacked in lanes
function computeLanes() {
  rowHeights = {};
  lanesTop   = {};
  for (const g of groups) {
    const gEvs = events.filter(e => e.group === g && isEventVisible(e)).sort((a, b) => a.startTs - b.startTs);
    const laneEnds = []; // effective end ts of last event placed in each lane
    for (const ev of gEvs) {
      const effEnd = Math.max(ev.endTs, ev.startTs + laneMinEffMs);
      let placed = false;
      for (let i = 0; i < laneEnds.length; i++) {
        if (ev.startTs >= laneEnds[i]) {
          ev.lane = i;
          laneEnds[i] = effEnd;
          placed = true;
          break;
        }
      }
      if (!placed) {
        ev.lane = laneEnds.length;
        laneEnds.push(effEnd);
      }
    }
    const lanesH  = laneEnds.length * LANE_H - LANE_GAP;
    const labelH  = wrapLabel(g, LABEL_CHARS).length * LABEL_LINE_H; // a long name can need more room than the events
    rowHeights[g] = Math.max(lanesH, labelH) + LANE_PAD * 2;
    lanesTop[g]   = (rowHeights[g] - lanesH) / 2;
  }
}

// ── Coordinate helpers ────────────────────────────────────────────────────
const tsToX = ts => LABEL_W + (ts - minTs) * scale + panX;
const xToTs = x  => minTs + (x - LABEL_W - panX) / scale;

// ── Fit view ─────────────────────────────────────────────────────────────
// End of the timeline: Jan 1 two years after the later of today / the last event's end
function axisEndTs() {
  return new Date(new Date(Math.max(Date.now(), maxTs)).getFullYear() + 2, 0, 1).getTime();
}

// Opening view
const START_ZOOM = 1.2;
function startView() {
  LABEL_W = computeLabelW();
  const W     = wrap.clientWidth;
  const range = Math.max(axisEndTs() - AXIS_START, 86400000);
  scale = (W - LABEL_W - 20) / range * START_ZOOM;
  doToday();
}

function fitAll() {
  const W     = wrap.clientWidth;
  const range = Math.max(axisEndTs() - AXIS_START, 86400000);
  scale = (W - LABEL_W - 20) / range;
  panX  = -(AXIS_START - minTs) * scale;
  redraw();
}

// ── SVG helpers ───────────────────────────────────────────────────────────
const mk = (tag, a = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
  return e;
};
const svgTxt = (x, y, s, a = {}) => {
  const t = mk('text', { x, y, 'font-family': 'Mulish, system-ui, sans-serif', ...a });
  t.textContent = s; return t;
};

// Word-wrap text into lines of at most maxChars; truncates last line with … if overflow
function wrapLabel(text, maxChars, maxLines = 3) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (test.length > maxChars && line) { lines.push(line); line = word; }
    else line = test;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*$/, '') + '…';
  }
  return lines;
}

// Render a vertically centred multi-line SVG text label using tspan elements
function svgWrappedLabel(x, cy, text, maxChars, attrs = {}, lineH = LABEL_LINE_H) {
  const lines = wrapLabel(text, maxChars);
  const totalH = lines.length * lineH;
  const t = mk('text', { x, y: cy - totalH / 2 + lineH * 0.8, 'font-family': 'Mulish, system-ui, sans-serif', ...attrs });
  lines.forEach((line, i) => {
    const ts = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
    ts.setAttribute('x', x);
    if (i > 0) ts.setAttribute('dy', lineH);
    ts.textContent = line;
    t.appendChild(ts);
  });
  return t;
}

// ── Time axis ─────────────────────────────────────────────────────────────
const TICK_W   = 2; // width of each tick
const TICK_GAP = 2; // minimum empty space between two ticks
function tickMonthStep(pxPerShortMonth) {
  const need = TICK_W + TICK_GAP;
  for (const step of [1, 3, 6]) if (pxPerShortMonth * step >= need) return step;
  return 12;
}

// fromBottom=false → top axis, ticks stand on its lower edge; fromBottom=true → bottom axis, ticks hang from its upper edge
// Ticks run from January of the startTs year up to (not including) endTs
function drawMonthAxis(svgEl, W, axisH, fromBottom, cpId, startTs = AXIS_START, endTs = axisEndTs()) {
  const defs  = mk('defs');
  const cp    = mk('clipPath', { id: cpId });
  cp.appendChild(mk('rect', { x: LABEL_W, y: 0, width: W - LABEL_W, height: axisH }));
  defs.appendChild(cp);
  svgEl.appendChild(defs);

  // Pixels per (average) month — drives month label verbosity
  const ppm = scale * 30.44 * 86400000;
  const monthFmt = ppm > 80 ? 'long' : ppm > 30 ? 'short' : null;

  // Pixels per year — drives year label density
  const ppy = scale * 365.25 * 86400000;
  const yearStep = ppy >= 40 ? 1 : ppy >= 20 ? 2 : ppy >= 8 ? 5 : 10;

  const g = mk('g', { 'clip-path': `url(#${cpId})` });
  let d = new Date(new Date(startTs).getFullYear(), 0, 1);
  const tickStep = tickMonthStep(scale * 28 * 86400000);

  while (d.getTime() < endTs) {
    const x      = tsToX(d.getTime());
    const mo     = d.getMonth();
    const isJan   = mo === 0;
    const isJuly  = mo === 6;
    const isQuart = mo === 3 || mo === 9; // Apr / Oct

    const tickLen = isJan ? 18 : isJuly ? 12 : isQuart ? 8 : 5;
    const drawTick = mo % tickStep === 0; // skipped when zoomed out too far to keep the 2px gap

    if (x >= LABEL_W - 1 && x <= W + 1) {
      const onDivider = Math.abs(x - LABEL_W) < 2; // tick would merge with the category | timeline divider; keep its label only
      const tickY = fromBottom ? 0 : axisH - tickLen;
      const textY = fromBottom ? tickLen + 11 : axisH - tickLen - 4;
      if (!onDivider && drawTick) g.appendChild(mk('line', { x1: x, y1: tickY, x2: x, y2: tickY + tickLen, stroke: COLORS.midGray, 'stroke-width': TICK_W }));
      if (isJan && d.getFullYear() % yearStep === 0) {
        g.appendChild(svgTxt(x + 3, textY, String(d.getFullYear()), { fill: COLORS.darkGray, 'font-size': 10, 'font-weight': '600' }));
      } else if (monthFmt) {
        g.appendChild(svgTxt(x + 3, textY, d.toLocaleString('en-US', { month: monthFmt }), { fill: COLORS.darkGray, 'font-size': 10, 'font-weight': '500' }));
      }
    }
    d.setMonth(d.getMonth() + 1);
  }
  svgEl.appendChild(g);
}

// ── Event bar helper ─────────────────────────────────────────────────────
function drawEventBar(evG, ev, barTop, color, W, rowEvs) {
  const x1    = tsToX(ev.startTs);
  const x2    = tsToX(ev.endTs);
  const barW  = Math.max(x2 - x1, 6);

  const g    = mk('g');
  g.setAttribute('data-ev-id', ev.id);
  g.classList.add('event-bar-g');
  g.style.cursor = 'pointer';
  if (searchQuery && !searchMatchSet.has(ev.id)) {
    g.setAttribute('opacity', '0.15');
  }
  evG.appendChild(g);
  const rect = mk('rect', { x: x1, y: barTop, width: barW, height: BAR_H, fill: color, rx: 4, opacity: 0.82 });
  g.appendChild(rect);

  if (barW > 22) {
    const lx    = Math.max(x1 + 6, LABEL_W + 2);
    const avail = barW - (lx - x1) - 6;
    const maxCh = Math.max(0, Math.floor(avail / 7));
    if (maxCh > 1) {
      const label  = ev.headline.length > maxCh ? ev.headline.slice(0, maxCh - 1) + '…' : ev.headline;
      const textY  = barTop + BAR_H / 2 + 4;
      const inkClr = textColorOn(color); // light grey on dark bars, dark grey on light ones
      const textEl = svgTxt(lx, textY, label, {
        fill: inkClr, 'font-size': 11, 'font-weight': '500'
      });
      g.appendChild(textEl);
      const textW = label.length * 7; // estimate: 7px per letter
      g.appendChild(mk('line', {
        x1: lx, y1: textY + 2, x2: lx + textW, y2: textY + 2,
        stroke: inkClr, 'stroke-width': 2,
        style: 'pointer-events:none'
      }));
    }
  } else {
    const lx = x1 + barW + 5;
    if (lx < W - 10) {
      let maxRight = W - 4;
      for (const e2 of rowEvs) {
        if (e2 === ev || e2.group !== ev.group || (e2.lane || 0) !== (ev.lane || 0)) continue;
        if (e2.startTs <= ev.startTs) continue;
        const e2x = tsToX(e2.startTs);
        if (e2x < maxRight) maxRight = e2x - 4;
      }
      const avail  = maxRight - lx;
      const maxCh  = Math.max(0, Math.floor(avail / 7));
      if (maxCh > 2) {
        const label  = ev.headline.length > maxCh ? ev.headline.slice(0, maxCh - 1) + '…' : ev.headline;
        const textY  = barTop + BAR_H / 2 + 4;
        const textEl = svgTxt(lx, textY, label, {
          fill: COLORS.darkGray, 'font-size': 11, 'font-weight': '500'
        });
        g.appendChild(textEl);
        const textW = label.length * 7; // estimate: 7px per letter
        g.appendChild(mk('line', {
          x1: lx, y1: textY + 2, x2: lx + textW, y2: textY + 2,
          stroke: color, 'stroke-width': 2,
          style: 'pointer-events:none'
        }));
      }
    }
  }
}

// ── Event visibility ──────────────────────────────────────────────────────
function isEventVisible(e) {
  // Each filter section works on its own; an event must pass all of them.
  if (!groupVis.has(e.group)) return false;                                    // Category
  if (projects.length) {                                                       // Projects: any listed project checked
    const tags = e.projects.length ? e.projects : [NO_PROJECT];
    if (!tags.some(p => projVis.has(p))) return false;
  }
  if (orgs.length     && e.org     && !orgVis.has(e.org))         return false; // CV data only
  if (programs.length && e.program && !programVis.has(e.program)) return false; // CV data only
  return true;
}

// Category rows to draw: checked AND still holding at least one visible event
// (so filtering by project doesn't leave empty rows behind).
function visibleGroups(visEvs) {
  const withEvents = new Set(visEvs.map(e => e.group));
  return groups.filter(g => groupVis.has(g) && withEvents.has(g));
}

// ── Timeline parts (shared by the screen and the PDF export) ──────────────
const rowH = g => rowHeights[g];

// Give each category row its Y position; returns the total height
function layoutRows(visGroups) {
  groupY = {};
  let H = 0;
  for (const g of visGroups) { groupY[g] = H; H += rowH(g); }
  return H;
}

// Thin strip between the category column and the timeline
const columnDivider = h => mk('rect', { x: LABEL_W, y: 0, width: 0.5, height: h, fill: COLORS.midGray });

function drawTopAxis(svgEl, W, startTs, endTs) {
  svgEl.appendChild(svgTxt(12, AXIS_H / 2 + 4, 'CATEGORY', {
    fill: COLORS.darkGray, 'font-size': 11, 'font-weight': '800' // same as the menu's filter titles
  }));
  drawMonthAxis(svgEl, W, AXIS_H, false, 'cpHdr', startTs, endTs);
  svgEl.appendChild(columnDivider(AXIS_H));
}

function drawBottomAxis(svgEl, W, startTs, endTs) {
  drawMonthAxis(svgEl, W, AXIS_H, true, 'cpBtm', startTs, endTs);
  svgEl.appendChild(columnDivider(AXIS_H));
}

// Rows, today marker, events and category column. Returns the group that holds the events.
function drawRows(svgEl, W, H, visGroups, visEvs) {
  // ── Defs (clip paths) ────────────────────────────────────────────────
  const defs = mk('defs');
  const cpEvent = mk('clipPath', { id: 'cpE' });
  cpEvent.appendChild(mk('rect', { x: LABEL_W, y: 0, width: W - LABEL_W, height: H }));
  defs.append(cpEvent);
  svgEl.appendChild(defs);

  // ── Background ────────────────────────────────────────────────────────
  svgEl.appendChild(mk('rect', { x: 0, y: 0, width: W, height: H, fill: COLORS.lightGray }));

  // Thin strip along the bottom of each row
  const rowDivider = (g, x, width) => mk('rect', { x, y: groupY[g] + rowH(g) - 0.25, width, height: 0.25, fill: COLORS.midGray });
  visGroups.forEach(g => svgEl.appendChild(rowDivider(g, LABEL_W, W - LABEL_W)));

  // ── Today marker (underneath the events) ──────────────────────────────
  const todayX = tsToX(Date.now());
  if (todayX >= LABEL_W && todayX <= W) {
    const todayG = mk('g', { 'clip-path': 'url(#cpE)' });
    // Vertical line
    todayG.appendChild(mk('line', {
      x1: todayX, y1: 0, x2: todayX, y2: H,
      stroke: COLORS.midGray, 'stroke-width': 2, 'stroke-dasharray': '4 3'
    }));
    // Triangle at top (pointing down into timeline)
    const ta = 6;
    todayG.appendChild(mk('polygon', {
      points: `${todayX - ta},0 ${todayX + ta},0 ${todayX},${ta * 1.6}`,
      fill: COLORS.midGray
    }));
    // Triangle at bottom (pointing up)
    todayG.appendChild(mk('polygon', {
      points: `${todayX - ta},${H} ${todayX + ta},${H} ${todayX},${H - ta * 1.6}`,
      fill: COLORS.midGray
    }));
    svgEl.appendChild(todayG);
  }

  // ── Events (clipped) ──────────────────────────────────────────────────
  const evG = mk('g', { 'clip-path': 'url(#cpE)' });
  svgEl.appendChild(evG);
  for (const ev of visEvs) {
    const barTop = groupY[ev.group] + lanesTop[ev.group] + (ev.lane || 0) * LANE_H;
    drawEventBar(evG, ev, barTop, groupColor[ev.group], W, visEvs);
  }

  // ── Label column (always on top) ──────────────────────────────────────
  const lblG = mk('g');
  lblG.appendChild(mk('rect', { x: 0, y: 0, width: LABEL_W, height: H, fill: COLORS.lightGray }));
  lblG.appendChild(columnDivider(H));
  visGroups.forEach(g => {
    lblG.appendChild(rowDivider(g, 0, LABEL_W));
    lblG.appendChild(svgWrappedLabel(12, groupY[g] + rowH(g) / 2, g, LABEL_CHARS, { fill: COLORS.darkGray, 'font-size': 11, 'font-weight': '600' })); // same as the menu's filter items
  });
  svgEl.appendChild(lblG);

  return evG;
}

// ── Main render ───────────────────────────────────────────────────────────
function redraw() {
  if (!events.length) return;
  LABEL_W = computeLabelW();
  const W = wrap.clientWidth;
  AXIS_H  = document.getElementById('tl-header').clientHeight;

  if (_visEvsDirty) { _visEvsCache = events.filter(isEventVisible); _visEvsDirty = false; }
  const visEvs    = _visEvsCache;
  const visGroups = visibleGroups(visEvs);
  const H         = layoutRows(visGroups);
  cntEl.textContent = `${visEvs.length} of ${events.length} event${events.length !== 1 ? 's' : ''}`;

  hdrSvg.setAttribute('width', W);
  hdrSvg.setAttribute('height', AXIS_H);
  hdrSvg.innerHTML = '';
  drawTopAxis(hdrSvg, W);

  const btmSvg = document.getElementById('btm-svg');
  btmSvg.setAttribute('width', W);
  btmSvg.setAttribute('height', AXIS_H);
  btmSvg.innerHTML = '';
  drawBottomAxis(btmSvg, W);

  tlSvg.setAttribute('width',  W);
  tlSvg.setAttribute('height', H);
  tlSvg.style.display = 'block';
  emptyEl.style.display = 'none';
  tlSvg.innerHTML = '';
  const evG = drawRows(tlSvg, W, H, visGroups, visEvs);

  evGRef        = evG;
  crosshairSvgH = H;
  crosshairG    = null; // re-created on every mousemove

  // One set of listeners for all events
  evG.addEventListener('click', e => {
    const g = e.target.closest('.event-bar-g');
    if (!g) return;
    e.stopPropagation(); hideTooltip();
    const ev = events.find(ev => ev.id === +g.dataset.evId);
    if (ev) openDrawer(ev);
  });
  evG.addEventListener('mouseover', e => {
    if (!hasFineMouse()) return;
    const g = e.target.closest('.event-bar-g');
    if (!g || g.contains(e.relatedTarget)) return; // not entering g
    const ev = events.find(ev => ev.id === +g.dataset.evId);
    if (ev) showTooltip(ev, e.clientX, e.clientY, g.querySelector('rect').getAttribute('fill'));
  });
  evG.addEventListener('mouseout', e => {
    if (!hasFineMouse()) return;
    const g = e.target.closest('.event-bar-g');
    if (!g || g.contains(e.relatedTarget)) return; // not leaving g
    hideTooltip();
  });
}
