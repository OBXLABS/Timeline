// ── Data parsing ─────────────────────────────────────────────────────────
function pDate(v) {
  const s = String(v).trim();
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  let yr = +m[3];
  if (yr < 100) yr += yr < 50 ? 2000 : 1900;
  return new Date(yr, +m[1] - 1, +m[2]);
}

function fmtDate(d) {
  return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
}

// "Skins, IIF; AbInt" → ['Skins', 'IIF', 'AbInt'] (commas, semicolons or line breaks; blanks and repeats dropped)
const splitList  = s => [...new Set(String(s || '').split(/[,;\n]/).map(x => x.trim()).filter(Boolean))];

// Filter item for events that list no project
const NO_PROJECT = 'No project';

// Display order of the AbTeC dropdowns (same lists as the "Lists" tab of the Google Sheet).
// Names not listed here still work; they are shown after these, A–Z.
const CATEGORY_ORDER = [
  'Workshops',
  'Conferences / Residencies',
  'Exhibitions',
  'Guest Lectures / Artist Talks',
  'Productions',
  'Publications',
  'Press / Reviews',
  'Awards',
];
const PROJECT_ORDER = [
  'AbTeC',
  'Abundant Intelligences',
  'Co-Productions',
  'AbTeC Gallery',
  'Skins',
  'Indigenous Digital Media Archive',
  'IIF',
  'Skawennati',
  'Obx Labs',
];

// Old names still found in some rows → current names
const RENAMED = {
  'Symposia and Partnership Meetings': 'Symposia/Partnership Meetings',
  'Guest Lectures and Artist Talks':   'Guest Lectures / Artist Talks',
  'Guest Lectures/Artist Talks':       'Guest Lectures / Artist Talks', // older spellings without spaces
  'Conferences/Residencies':           'Conferences / Residencies',
  'Press/Reviews':                     'Press / Reviews',
  'Archive':                           'Other',
  'AbInt':                             'Abundant Intelligences',
};
const rename = s => RENAMED[s] || s;

// Sort names by a fixed order list; unlisted names go last, A–Z
const byOrder = order => (a, b) => {
  const ai = order.indexOf(a), bi = order.indexOf(b);
  if (ai === -1 && bi === -1) return a.localeCompare(b);
  if (ai === -1) return 1;
  if (bi === -1) return -1;
  return ai - bi;
};

// Read a worksheet into row objects, deduplicating repeated column names (Group_2, etc.)
function sheetToRows(ws) {
  const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  if (!raw.length) return [];
  const seen = {}, deduped = [];
  for (const h of raw[0]) {
    const key = (h !== null && h !== undefined && h !== '') ? String(h) : null;
    if (!key) { deduped.push(null); continue; }
    seen[key] = (seen[key] || 0) + 1;
    deduped.push(seen[key] > 1 ? `${key}_${seen[key]}` : key);
  }
  return raw.slice(1).map(row => {
    const obj = {};
    deduped.forEach((h, i) => { if (h) obj[h] = row[i] ?? ''; });
    return obj;
  });
}

// Detect data format by sniffing column headers of the first row.
// 'abtec' : has a Category column (main grouping) + Group (org) + Program dimensions
// 'cv'    : uses Group as the main grouping; no Category/Org/Program columns
function detectFormat(rows) {
  if (!rows.length) return 'abtec';
  const keys = Object.keys(rows[0]).map(k => k.trim().toLowerCase().replace(/[\s_]+/g, ''));
  return keys.includes('category') ? 'abtec' : 'cv';
}

function normalizeRow(row, format = 'abtec') {
  const n = {};
  for (const k of Object.keys(row))
    n[k.trim().toLowerCase().replace(/[\s_]+/g, '')] = row[k];
  const g = (...ks) => {
    for (const k of ks) if (n[k] !== undefined && n[k] !== '') return String(n[k]).trim();
    return '';
  };

  // Year/Month/Day parts format (e.g. Timeline-JS3 style)
  let startRaw, endRaw;
  if (n['year'] !== undefined) {
    const yr  = g('year');
    if (!yr) {
      startRaw = '';  // no year → row skipped in parse()
      endRaw   = '';
    } else {
      const mo  = g('month') || '1';
      const dy  = g('day')   || '1';
      startRaw  = `${mo}/${dy}/${yr}`;
      const eyr = g('endyear');
      if (eyr) {
        const emo = g('endmonth') || '1';
        const edy = g('endday')   || '1';
        endRaw = `${emo}/${edy}/${eyr}`;
      } else {
        endRaw = '';  // treated as single-day in parse()
      }
    }
  } else {
    startRaw = g('startdate', 'start');
    endRaw   = g('enddate', 'end');
  }

  const base = {
    startRaw,
    endRaw,
    headline:    g('title', 'headline', 'name', 'event'),
    headlineUrl:       g('link'), // "Link" column: a plain URL
    headlineLinkLabel: g('headlinelinklabel'),
    description: g('text', 'description', 'desc', 'details', 'notes', 'body'),
  };

  if (format === 'abtec') {
    return { ...base,
      group:    rename(g('category')),                 // Category col = main grouping (row)
      projects: splitList(g('projects')).map(rename),  // Projects col = comma-separated list, e.g. "Skins, IIF"
      media:          g('media', 'url', 'video', 'image'), // one link: YouTube/Vimeo video, image file, or Flickr photo
      mediaCaption:   g('mediacaption', 'caption'),
      teamMembers:    g('teammembers', 'team', 'members'),
      funders:        g('funders', 'funder'),
    };
  } else {
    // CV format: Group col = category; org = institution; program = funding agency; project = funding role
    return { ...base,
      group:          g('group', 'grp', 'category'),
      org:            g('org', 'institution'),
      program:        g('program', 'prog'),
      projects:       g('project', 'proj') ? [g('project', 'proj')] : [],
      fundingGroup:   g('fundinggroup', 'funding_group'),
      categoryGroup:  g('categorygroup', 'category_group'),
      media:          g('media', 'url', 'video', 'image'), // one link: YouTube/Vimeo video, image file, or Flickr photo
      mediaCaption:   g('mediacaption', 'caption'),
      teamMembers:    g('teammembers', 'team', 'members'),
      funders:        g('funders', 'funder'),
    };
  }
}

const FORMAT_TITLES = { abtec: 'AbTeC Timeline', cv: 'CV Timeline' };

function parse(rows) {
  VIEW_MODE = 'sections';
  accordionState.clear(); // reset on every data reload to avoid stale open/closed state from previous dataset
  _visEvsDirty  = true;  // new dataset — invalidate visEvs cache
  _tickCacheKey = '';    // new date range — invalidate tick cache
  const format = detectFormat(rows);
  const titleEl = document.getElementById('sidebar-title-text');
  const mobileTitleEl = document.getElementById('mobile-title');
  const t = FORMAT_TITLES[format] ?? 'Timeline';
  if (titleEl) titleEl.textContent = t;
  if (mobileTitleEl) mobileTitleEl.textContent = t;

  const parsed = rows.map((r, i) => {
    const nr    = normalizeRow(r, format);
    const start = pDate(nr.startRaw);
    if (!start) return null;
    let end = pDate(nr.endRaw) || start;
    if (end < start) end = start;
    return {
      id: i, start, end,
      startTs: start.getTime(), endTs: end.getTime(),
      headline:    nr.headline    || '(Untitled)',
      headlineUrl:       nr.headlineUrl       || '',
      headlineLinkLabel: nr.headlineLinkLabel || '',
      description: nr.description || '',
      group:       nr.group       || 'Uncategorized', // rows with an empty Category cell
      org:         nr.org         || '',
      program:      nr.program      || '',
      fundingGroup:  nr.fundingGroup  || '',
      categoryGroup: nr.categoryGroup || '',
      projects:     nr.projects     || [],
      media:          nr.media          || '',
      mediaCaption:   nr.mediaCaption   || '',
      teamMembers:    nr.teamMembers    || '',
      funders:        nr.funders        || '',
      themes:        Array.isArray(r.themes)        ? r.themes        : [],
      concepts:      Array.isArray(r.concepts)      ? r.concepts      : [],
      collaborators: Array.isArray(r.collaborators) ? r.collaborators : [],
    };
  }).filter(Boolean);

  if (!parsed.length) {
    alert('No valid events found.\n\nSupported column formats:\n  • start date, end date, headline, description, project, group\n  • Year, Month, Day, End Year, End Month, End Day, headline, text, Group');
    return;
  }

  events = parsed;

  const GROUP_ORDER = format === 'cv' ? [
    'Employment', 'Honors', 'Education',
    'Creative Works', 'Books/Chapters', 'Journal Articles',
    'Keynotes', 'Conference Presentations', 'Invited Publications', 'Invited Lectures',
    'Policy Papers', 'Op-Ed', "Artist's Books", 'Poetry',
    'Solo Exhibitions', 'Group Exhibitions',
    'Film Screenings', 'Commissions', 'Curatorial', 'Visiting Artist', 'Productions',
    'Residencies', 'Residency Organizer',
    'Documentaries', 'Websites',
    'Press Coverage', 'Academic Reviews', 'Symposia Organized',
    'Funding (PI)', 'Funding (Co-I)', 'Funding (Internal)',
    'Courses Taught',
    'Postdoc', 'PhD', 'Masters', 'Grad Certificate', 'Undergraduate',
    'Service',
  ] : CATEGORY_ORDER;
  groups = [...new Set(events.map(e => e.group))].sort(byOrder(GROUP_ORDER));
  // Only show org/program/project filters when they are distinct from category
  const hasOrgDim = events.some(e => e.org && e.org !== e.group);
  orgs     = hasOrgDim ? [...new Set(events.map(e => e.org).filter(Boolean))].sort() : [];
  programs = [...new Set(events.map(e => e.program).filter(Boolean))].sort();
  projects = [...new Set(events.flatMap(e => e.projects))].sort(byOrder(PROJECT_ORDER));
  if (projects.length && events.some(e => !e.projects.length)) projects.push(NO_PROJECT);
  groups.forEach((g, i) => groupColor[g] = PALETTE[i % PALETTE.length]);
  // Build category sub-groups (CV only — e.g. Supervision parent)
  let catSubGroups = null;
  if (format === 'cv') {
    const CG_ORDER = ['Art', 'Dissemination', 'Supervision'];
    const byCatGroup = new Map();
    const ungroupedCats = [];
    for (const g of groups) {
      const cg = events.find(e => e.group === g)?.categoryGroup || '';
      if (cg) {
        if (!byCatGroup.has(cg)) byCatGroup.set(cg, []);
        byCatGroup.get(cg).push(g);
      } else {
        ungroupedCats.push(g);
      }
    }
    if (byCatGroup.size) {
      catSubGroups = CG_ORDER
        .filter(cg => byCatGroup.has(cg))
        .map(cg => ({ label: cg, items: byCatGroup.get(cg) }));
      if (ungroupedCats.length) catSubGroups.push({ label: 'Other', items: ungroupedCats });
    }
  }
  categoryGroups = [{ title: 'Category', items: groups, subGroups: catSubGroups }]; // seam for multi-document grouping
  dimLabels = format === 'cv'
    ? { orgs: 'Institution', programs: 'Funding Agency', projects: 'Role' }
    : { orgs: 'Group',       programs: 'Program',        projects: 'Projects' };
  // Build program sub-groups for CV (Tri-council, Concordia, then ungrouped)
  if (format === 'cv') {
    const FG_ORDER = ['Tri-council', 'Concordia'];
    const byGroup  = new Map();
    const ungrouped = [];
    for (const prog of programs) {
      const fg = events.find(e => e.program === prog)?.fundingGroup || '';
      if (fg) {
        if (!byGroup.has(fg)) byGroup.set(fg, []);
        byGroup.get(fg).push(prog);
      } else {
        ungrouped.push(prog);
      }
    }
    programGroups = FG_ORDER
      .filter(fg => byGroup.has(fg))
      .map(fg => ({ label: fg, items: byGroup.get(fg) }));
    if (ungrouped.length) programGroups.push({ label: 'Other', items: ungrouped });
  } else {
    programGroups = [];
  }
  groupVis   = new Set(groups);
  orgVis     = new Set(orgs);
  programVis = new Set(programs);
  projVis    = new Set(projects);

  // ── Build theme data (enriched CV only) ──────────────────────────────
  hasEnrichedData = events.some(e => e.themes.length > 0);
  themeRows = []; themeColor = {}; themeVis = new Set();
  if (hasEnrichedData) {
    const freq = {};
    for (const ev of events) for (const t of ev.themes) freq[t] = (freq[t] || 0) + 1;
    themeRows = Object.keys(freq).sort((a, b) => freq[b] - freq[a]);
    themeRows.forEach((t, i) => { themeColor[t] = PALETTE[i % PALETTE.length]; });
    themeVis = new Set(themeRows);
  }

  minTs    = Math.min(...events.map(e => e.startTs));
  maxTs    = Math.max(...events.map(e => e.endTs));
  const earliestYear = new Date(minTs).getFullYear();
  AXIS_START = new Date(earliestYear, 0, 1).getTime();

  // Minimum effective width for lane stacking: at least 8px wide at fit-all scale,
  // so point events that would visually overlap get assigned to separate lanes.
  const W0 = Math.max(wrap.clientWidth, 1200);
  const fitAllScale = (W0 - LABEL_W - 20) / Math.max(maxTs - minTs, 86400000);
  const minEffMs = Math.max(86400000, 8 / fitAllScale);

  laneMinEffMs = minEffMs;
  computeLanes(minEffMs);
  if (hasEnrichedData) computeThemeLanes(minEffMs);
  buildFilters();
  fitSidebarToLabels([...groups, ...projects, ...orgs, ...programs]);
  startView();
}

// Widen the sidebar (desktop only) so every filter name — e.g. "Symposia/Partnership Meetings" — shows in full
// instead of being cut off with "…". It builds hidden copies of real filter rows (same checkbox, colour dot,
// font and scrollbar as the visible ones), measures how much text is cut off, and widens by that much.
// Runs twice: once at page open using the known dropdown names, so the menu is already the right width while
// the data is loading, and again after loading in case the sheet has a name not in those lists.
// Never narrows the menu, never goes past 520px (the resize handle's limit).
function fitSidebarToLabels(names) {
  if (window.matchMedia('(hover: none), (max-width: 1024px)').matches) return; // mobile: fixed-width slide-out panel
  const sidebar = document.getElementById('sidebar');
  const probe = document.createElement('div');
  probe.style.cssText = 'visibility:hidden;height:0;overflow:hidden';
  for (const name of names) {
    const lbl = document.createElement('label');
    lbl.className = 'filter-label';
    const cb  = document.createElement('input'); cb.type = 'checkbox';
    const dot = document.createElement('span');  dot.className = 'filter-dot';
    const txt = document.createElement('span');  txt.textContent = name;
    txt.style.flex = '1 1 0'; // fill the row, so its width = the space a name gets
    lbl.append(cb, dot, txt);
    probe.appendChild(lbl);
  }
  const prevOverflow = filDiv.style.overflowY;
  filDiv.style.overflowY = 'scroll';     // include the scrollbar the full filter list will have
  filDiv.appendChild(probe);
  // Exact (sub-pixel) text width vs the space available; negative = room to spare.
  const SPARE = 4; // keep at least 4px of room after the longest name
  let shortBy = -Infinity;
  const range = document.createRange();
  for (const txt of probe.querySelectorAll('span:last-child')) {
    range.selectNodeContents(txt);
    shortBy = Math.max(shortBy, range.getBoundingClientRect().width - txt.getBoundingClientRect().width);
  }
  probe.remove();
  filDiv.style.overflowY = prevOverflow;
  if (shortBy + SPARE <= 0) return; // everything already fits with room to spare
  sidebar.style.width = Math.min(520, Math.ceil(sidebar.getBoundingClientRect().width + shortBy + SPARE)) + 'px';
  sidebar._fullWidth = sidebar.offsetWidth; // new normal width = the most the drag handle allows
  if (events.length) redraw(); // timeline already drawn → redraw at the new width
}

// At page open: size the menu for the known dropdown names (fonts first, so the text is measured in its real font).
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() =>
  fitSidebarToLabels([...CATEGORY_ORDER, ...PROJECT_ORDER, NO_PROJECT]));

// ── Filter UI ─────────────────────────────────────────────────────────────

// Re-run after any filter change: re-stack lanes for the visible events, then redraw.
function applyFilters() {
  _visEvsDirty = true;
  computeLanes(laneMinEffMs);
  redraw();
}

// ── Filter UI helpers ──────────────────────────────────────────────────────

// Creates checkbox labels for `items` and appends them to `container`.
// Shared by all filter layout renderers. Each section filters on its own (see isEventVisible).
function makeFilterItems(container, items, vis, colorFn) {
  for (const item of items) {
    const lbl = document.createElement('label');
    lbl.className = 'filter-label';
    const cb  = document.createElement('input');
    cb.type = 'checkbox'; cb.checked = vis.has(item);
    cb.addEventListener('change', () => {
      if (cb.checked) vis.add(item); else vis.delete(item);
      lbl.classList.add('just-clicked'); // show the real state right away; hover preview resumes after the mouse leaves
      refreshAllNone();
      applyFilters();
    });
    const txt = document.createElement('span');
    txt.textContent = item;
    if (colorFn) {                       // no colorFn → no dot (Projects)
      const dot = document.createElement('span');
      dot.className = 'filter-dot';
      dot.style.background = colorFn(item);
      lbl.append(cb, dot, txt);
    } else {
      lbl.append(cb, txt);
    }
    lbl.addEventListener('mouseleave', () => lbl.classList.remove('just-clicked'));
    container.appendChild(lbl);
  }
}

// Returns a .filter-all-none div with All + None buttons for a filter section.
function makeAllNoneButtons(items, vis) {
  const wrap = document.createElement('div');
  wrap.className = 'filter-all-none';
  const btnAll = document.createElement('button');
  btnAll.textContent = 'All';
  btnAll.addEventListener('click', e => {
    e.stopPropagation();
    items.forEach(i => vis.add(i));
    buildFilters(); applyFilters();
  });
  const btnNone = document.createElement('button');
  btnNone.textContent = 'None';
  btnNone.addEventListener('click', e => {
    e.stopPropagation();
    items.forEach(i => vis.delete(i));
    buildFilters(); applyFilters();
  });
  wrap.append(btnAll, btnNone);
  // Highlight "All" when every item in the section is ticked, "None" when none are.
  wrap._update = () => {
    btnAll.classList.toggle('active',  items.length > 0 && items.every(i => vis.has(i)));
    btnNone.classList.toggle('active', items.length > 0 && items.every(i => !vis.has(i)));
  };
  wrap._update();
  return wrap;
}

// Re-check every section's All/None highlight (after a single checkbox changes).
function refreshAllNone() {
  filDiv.querySelectorAll('.filter-all-none').forEach(w => w._update && w._update());
}

// ── Layout renderers ───────────────────────────────────────────────────────

function buildFiltersAccordion() {
  const panelTitle = document.createElement('div');
  panelTitle.className = 'filter-panel-title';
  panelTitle.textContent = 'Filter';
  panelTitle.appendChild(cntEl);
  filDiv.appendChild(panelTitle);

  // Creates one collapsible accordion section and appends it to filDiv.
  const addSection = (title, items, vis, colorFn, subGroups = null) => {
    if (!accordionState.has(title)) accordionState.set(title, true);
    const isOpen = accordionState.get(title);

    const sec = document.createElement('div');
    sec.className = 'accordion-section';

    const hdr = document.createElement('div');
    hdr.className = 'accordion-header';
    const arrow = document.createElement('span');
    arrow.className = 'accordion-arrow' + (isOpen ? ' open' : '');
    arrow.textContent = '▶';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = title;
    const allNone = makeAllNoneButtons(items, vis);
    hdr.append(arrow, titleSpan, allNone);

    const body = document.createElement('div');
    body.className = 'accordion-body' + (isOpen ? '' : ' collapsed');
    if (subGroups && subGroups.length) {
      for (const sg of subGroups) {
        if (sg.label) {
          const sgKey = title + '/' + sg.label;
          if (!accordionState.has(sgKey)) accordionState.set(sgKey, true);
          const sgOpen = accordionState.get(sgKey);

          const sgSec = document.createElement('div');
          sgSec.className = 'accordion-subgroup';

          const sgHdr = document.createElement('div');
          sgHdr.className = 'accordion-subgroup-header';
          const sgArrow = document.createElement('span');
          sgArrow.className = 'accordion-arrow' + (sgOpen ? ' open' : '');
          sgArrow.textContent = '▶';
          const sgTitle = document.createElement('span');
          sgTitle.textContent = sg.label;
          sgHdr.append(sgArrow, sgTitle);

          const sgBody = document.createElement('div');
          sgBody.className = 'accordion-body' + (sgOpen ? '' : ' collapsed');
          makeFilterItems(sgBody, sg.items, vis, colorFn);

          sgHdr.addEventListener('click', () => {
            const open = !accordionState.get(sgKey);
            accordionState.set(sgKey, open);
            sgArrow.classList.toggle('open', open);
            sgBody.classList.toggle('collapsed', !open);
          });

          sgSec.append(sgHdr, sgBody);
          body.appendChild(sgSec);
        } else {
          makeFilterItems(body, sg.items, vis, colorFn);
        }
      }
    } else {
      makeFilterItems(body, items, vis, colorFn);
    }

    hdr.addEventListener('click', e => {
      if (e.target.closest('.filter-all-none')) return;
      const open = !accordionState.get(title);
      accordionState.set(title, open);
      arrow.classList.toggle('open', open);
      body.classList.toggle('collapsed', !open);
    });

    sec.append(hdr, body);
    filDiv.appendChild(sec);
  };

  if (orgs.length)     addSection(dimLabels.orgs,     orgs,     orgVis,     () => COLORS.darkGray);
  if (programs.length) addSection(dimLabels.programs, programs, programVis, () => COLORS.darkGray, programGroups.length ? programGroups : null);
  if (projects.length) addSection(dimLabels.projects, projects, projVis,    null); // Projects: no colour dot
  for (const grp of categoryGroups) {
    addSection(grp.title, grp.items, groupVis, g => groupColor[g], grp.subGroups || null);
  }
}

// PLANNED: alternative filter layouts (chips-bar, doc-toggles, tabs) — implement here when needed

function buildFiltersThemes() {
  const panelTitle = document.createElement('div');
  panelTitle.className = 'filter-panel-title';
  panelTitle.textContent = 'Themes';
  panelTitle.appendChild(cntEl);
  filDiv.appendChild(panelTitle);

  const allNone = makeAllNoneButtons(themeRows, themeVis);
  filDiv.appendChild(allNone);

  const body = document.createElement('div');
  makeFilterItems(body, themeRows, themeVis, t => themeColor[t]);
  filDiv.appendChild(body);
}

function buildFilters() {
  _visEvsDirty = true; // filter state changed — invalidate visEvs cache
  filDiv.innerHTML = '';

  // View mode toggle (only when enriched data is loaded)
  if (hasEnrichedData) {
    const tog = document.createElement('div');
    tog.className = 'view-mode-toggle';
    ['sections', 'themes'].forEach(mode => {
      const btn = document.createElement('button');
      btn.className = 'view-mode-btn' + (VIEW_MODE === mode ? ' active' : '');
      btn.textContent = mode.charAt(0).toUpperCase() + mode.slice(1);
      btn.addEventListener('click', () => {
        if (VIEW_MODE === mode) return;
        VIEW_MODE = mode;
        buildFilters(); redraw();
      });
      tog.appendChild(btn);
    });
    filDiv.appendChild(tog);
  }

  if (VIEW_MODE === 'themes' && hasEnrichedData) buildFiltersThemes();
  else                                           buildFiltersAccordion();
}

