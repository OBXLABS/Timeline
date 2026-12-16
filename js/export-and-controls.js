// ── Crosshair ─────────────────────────────────────────────────────────────
const crosshairLabel = document.getElementById('crosshair-label');

function hideCrosshair() {
  if (crosshairG) { crosshairG.remove(); crosshairG = null; }
  crosshairLabel.style.display = 'none';
}

wrap.addEventListener('mousemove', e => {
  if (!events.length) return;
  const rect = wrap.getBoundingClientRect();
  const svgX = e.clientX - rect.left;
  if (svgX <= LABEL_W) { hideCrosshair(); return; }

  if (crosshairG) crosshairG.remove();
  const lineX = Math.floor(svgX) + 0.5; // centre of a pixel, so the 1px line stays sharp and full-strength
  crosshairG = mk('g', { 'pointer-events': 'none', 'shape-rendering': 'crispEdges' });
  crosshairG.appendChild(mk('line', {
    x1: lineX, y1: 0, x2: lineX, y2: crosshairSvgH,
    stroke: COLORS.brandRed, 'stroke-width': 1
  }));
  if (evGRef) tlSvg.insertBefore(crosshairG, evGRef);

  const d = new Date(xToTs(svgX));
  crosshairLabel.textContent   = fmtDate(d);
  crosshairLabel.style.display = 'block';
  const lw     = crosshairLabel.offsetWidth;
  const labelX = (e.clientX + 8 + lw > rect.right) ? e.clientX - lw - 8 : e.clientX + 8;
  crosshairLabel.style.left = labelX + 'px';
  crosshairLabel.style.top  = (rect.top + AXIS_H - 47) + 'px'; // just above the year labels
});
wrap.addEventListener('mouseleave', hideCrosshair);

window.addEventListener('resize', () => { if (events.length) redraw(); });
window.addEventListener('focus',  () => { if (events.length) redraw(); });

// ── Sidebar resize handle ──────────────────────────────────────────────────
{
  const SIDEBAR_MIN_W = 180; // narrowest the menu can be dragged
  const resizer = document.getElementById('sidebar-resizer');
  const sidebar = document.getElementById('sidebar');
  let resizing = false, startX = 0, startW = 0;

  resizer.addEventListener('mousedown', e => {
    resizing = true;
    startX = e.clientX;
    startW = sidebar.offsetWidth;
    if (!sidebar._fullWidth) sidebar._fullWidth = startW; // the menu's normal width is the most it can be dragged to
    document.body.style.cursor    = 'col-resize';
    document.body.style.userSelect = 'none';
    e.preventDefault();
  });

  document.addEventListener('mousemove', e => {
    if (!resizing) return;
    // Drag can only narrow the menu (down to SIDEBAR_MIN_W), and widen it back up to its normal width — never wider.
    const w = Math.max(SIDEBAR_MIN_W, Math.min(sidebar._fullWidth, startW + e.clientX - startX));
    sidebar.style.width = w + 'px';
  });

  document.addEventListener('mouseup', () => {
    if (!resizing) return;
    resizing = false;
    document.body.style.cursor    = '';
    document.body.style.userSelect = '';
    if (events.length) redraw();
  });
}

// ── Auto-load ─────────────────────────────────────────────────────────────
(async () => {
  if (isGDocUrl(DATA_SOURCE_URL)) await loadFromGDoc(DATA_SOURCE_URL);
  else                            await loadFromGSheet(DATA_SOURCE_URL);
})();

// ── Markdown Export ───────────────────────────────────────────────────────
document.getElementById('btn-export-md').addEventListener('click', () => {
  if (!events.length) return;

  const title  = document.getElementById('sidebar-title-text').textContent;
  const visEvs = getVisibleEvents();

  // Bucket by category, preserving display order
  const byGroup = {};
  for (const e of visEvs) {
    (byGroup[e.group] ??= []).push(e);
  }

  const exportDate = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const rangeStart = fmtDate(visEvs[0].start);
  const rangeEnd   = fmtDate(visEvs[visEvs.length - 1].end);
  const lines = [`# ${title}`, '', `*${rangeStart} – ${rangeEnd} · ${visEvs.length} events · exported ${exportDate}*`, ''];

  const visGroups = groups.filter(g => byGroup[g]);
  for (let si = 0; si < visGroups.length; si++) {
    const g    = visGroups[si];
    const evs  = byGroup[g];
    const sNum = si + 1;
    lines.push(`## ${g} (${evs.length})`, '');
    for (let ei = 0; ei < evs.length; ei++) {
      const e       = evs[ei];
      const dateStr = e.end > e.start ? `${fmtDate(e.start)} – ${fmtDate(e.end)}` : fmtDate(e.start);
      lines.push(`- **${sNum}.${ei + 1}** **${dateStr}** — ${e.headline}`);
    }
    lines.push('');
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
  const a    = document.createElement('a');
  a.href     = URL.createObjectURL(blob);
  const y1md = visEvs[0].start.getFullYear();
  const y2md = visEvs[visEvs.length - 1].end.getFullYear();
  a.download = `AbTeC-Timeline-List-${y1md}-${y2md}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
});

// ── PDF Export ────────────────────────────────────────────────────────────
const exportModalBg = document.getElementById('export-modal-bg');

document.getElementById('btn-export').addEventListener('click', () => {
  if (!events.length) return;
  document.getElementById('export-y1').value = new Date(minTs).getFullYear();
  document.getElementById('export-y2').value = new Date(maxTs).getFullYear();
  exportModalBg.classList.add('open');
});

document.querySelectorAll('.year-box').forEach(box => {
  const input = box.querySelector('input');
  box.querySelector('.year-up')  .addEventListener('click', () => input.stepUp());
  box.querySelector('.year-down').addEventListener('click', () => input.stepDown());
});

document.getElementById('export-cancel').addEventListener('click', () => {
  exportModalBg.classList.remove('open');
});
exportModalBg.addEventListener('click', e => {
  if (e.target === exportModalBg) exportModalBg.classList.remove('open');
});

document.getElementById('export-go').addEventListener('click', () => {
  const y1 = parseInt(document.getElementById('export-y1').value, 10);
  const y2 = parseInt(document.getElementById('export-y2').value, 10);
  if (!y1 || !y2 || y2 < y1) { alert('Please enter a valid year range.'); return; }
  exportModalBg.classList.remove('open');
  const win = window.open('', '_blank');
  if (!win) { alert('Please allow pop-ups for this page to export PDF.'); return; }
  win.document.write(`<!DOCTYPE html><html><head>
  <meta charset="UTF-8">
  <title>AbTeC-Timeline-Visual-${y1}-${y2}</title>
  <link href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <style>
    @page { size: 11in 8.5in; margin: 0.75in; }
    body  { margin: 0; background: ${COLORS.lightGray}; }
    svg   { display: block; width: 100%; height: auto; }
    #print-btn {
      position: fixed; top: 20px; right: 20px; height: 25px; padding: 0 14px;
      background: ${COLORS.lightGray}; color: ${COLORS.darkGray}; border: 1px solid ${COLORS.midGray}; border-radius: 28px;
      font: 700 12px Mulish, system-ui, sans-serif; cursor: pointer;
    }
    #print-btn:hover { background: ${COLORS.brandRed}; border-color: ${COLORS.brandRed}; color: ${COLORS.lightGray}; }
    @media print { #print-btn { display: none; } }
  </style>
</head><body>
  <button id="print-btn" onclick="window.print()">Print / Save as PDF</button>
  ${buildExportSVG(y1, y2)}
  <script>
    window.onload = function() { document.fonts.ready.then(function() { window.print(); }); }; // wait for Mulish so the PDF isn't printed in a fallback font
    window.onafterprint = function() { window.close(); };
  <\/script>
</body></html>`);
  win.document.close();
});

// The PDF is drawn by the same functions as the screen (rendering.js), zoomed to the chosen years
function buildExportSVG(y1, y2) {
  const W       = 1100;
  const startTs = new Date(y1, 0, 1).getTime();
  const endTs   = new Date(y2 + 1, 0, 1).getTime();
  const svg     = mk('svg', { xmlns: NS });
  const part    = y => svg.appendChild(mk('g', { transform: `translate(0 ${y})` }));
  const line    = y => svg.appendChild(mk('rect', { x: 0, y, width: W, height: 1, fill: COLORS.midGray }));

  const screen = { LABEL_W, AXIS_H, scale, panX, searchQuery };
  LABEL_W     = 150;
  AXIS_H      = 59;
  scale       = (W - LABEL_W) / (endTs - startTs);
  panX        = -(startTs - minTs) * scale;
  searchQuery = ''; // don't fade the events that don't match the search

  // Logo followed by TIMELINE, in a bar as high as the time axis
  const logo   = document.getElementById('sidebar-logo');
  const logoH  = 30, logoW = logoH * logo.naturalWidth / logo.naturalHeight;
  const titleH = AXIS_H;
  const logoY  = (titleH - logoH) / 2;

  const visEvs    = events.filter(isEventVisible);
  const visGroups = visibleGroups(visEvs);
  const H         = layoutRows(visGroups);
  const rowsY     = titleH + 1 + AXIS_H + 1;
  const totalH    = rowsY + H + 1 + AXIS_H + 1;

  svg.setAttribute('viewBox', `0 0 ${W} ${totalH}`);
  svg.appendChild(mk('rect', { x: 0, y: 0, width: W, height: totalH, fill: COLORS.lightGray }));
  svg.appendChild(mk('image', { href: logo.src, x: 12, y: logoY, width: logoW, height: logoH }));
  svg.appendChild(svgTxt(12 + logoW + 8, logoY + logoH, 'TIMELINE', { // standing on the logo's bottom edge
    fill: COLORS.brandRed, 'font-size': 12, 'font-weight': '700', 'letter-spacing': '0.02em'
  }));
  line(titleH);
  drawTopAxis(part(titleH + 1), W, startTs, endTs);
  line(rowsY - 1);
  drawRows(part(rowsY), W, H, visGroups, visEvs);
  line(rowsY + H);
  drawBottomAxis(part(rowsY + H + 1), W, startTs, endTs);
  line(totalH - 1);

  ({ LABEL_W, AXIS_H, scale, panX, searchQuery } = screen);
  return new XMLSerializer().serializeToString(svg);
}
