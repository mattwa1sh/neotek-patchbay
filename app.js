// Patchbay label editor.
let data = null;
let selected = 0;          // index of selected panel (pair of rows)
let onDisk = true;         // false when the local server isn't reachable
let saveTimer = null;
const printQueue = {};     // rowId -> copies

const $ = sel => document.querySelector(sel);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}
const uid = p => p + Math.random().toString(36).slice(2, 8);
const S = () => data.settings;
const GROUP_COLORS = ['#e0a030', '#3a8fd0', '#50a860', '#c05080', '#8060c0', '#40a0a0', '#c06030', '#7a8a20'];

// ---------- load / save ----------
async function load() {
  try {
    const r = await fetch('/api/data');
    if (!r.ok) throw new Error(r.status);
    data = await r.json();
  } catch {
    onDisk = false;
    const cached = localStorage.getItem('patchbay');
    data = cached ? JSON.parse(cached) : await (await fetch('data/patchbay.json')).json();
  }
  normalize();
  for (const r of data.rows) printQueue[r.id] = r.print === false ? 0 : 1;
  renderAll();
  status(onDisk ? 'Saved' : 'Server not running — changes kept in this browser only', !onDisk);
}

function normalize() {
  const n = data.bay.jacksPerRow;
  for (const r of data.rows) {
    r.jacks = r.jacks || [];
    while (r.jacks.length < n) r.jacks.push('');
    r.jacks.length = n;
    r.groups = r.groups || [];
    r.title = r.title || '';
  }
  data.gear = data.gear || [];
}

function status(msg, warn = false) {
  const el = $('#status');
  el.textContent = msg;
  el.className = warn ? 'warn' : '';
}

function save() {
  localStorage.setItem('patchbay', JSON.stringify(data));
  if (!onDisk) return;
  status('Saving…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      const r = await fetch('/api/data', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data, (k, v) => k.startsWith('_') ? undefined : v) });
      if (!r.ok) throw new Error(r.status);
      status('Saved');
    } catch (e) {
      status('Save failed: ' + e.message, true);
    }
  }, 500);
}

// change() = data changed, redraw previews only (keeps input focus)
// rebuild() = structure changed, redraw editors too
function change() { save(); drawBay(); drawPages(); drawGearUsage(); }
function rebuild() { save(); renderAll(); }

// ---------- tabs ----------
document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab === 'print') drawPages();
}));

function renderAll() {
  drawBay(); drawRowEditor(); drawGear(); drawPrintControls(); drawPages(); drawSettings();
}

// ---------- bay ----------
// A panel is two rows: top (even index) and bottom (odd index).
const panelCount = () => Math.ceil(data.rows.length / 2);

function drawBay() {
  const bay = $('#bay');
  bay.innerHTML = '';
  for (let p = 0; p < panelCount(); p++) {
    const panel = h('div', { class: 'bay-panel' + (p === selected ? ' sel' : ''), onclick: () => { selected = p; drawBay(); drawRowEditor(); } },
      h('div', { class: 'rowname' }, `Panel ${p + 1}`));
    for (const row of data.rows.slice(p * 2, p * 2 + 2)) {
      const el = h('div', { class: 'bay-row' + (printQueue[row.id] ? '' : ' noprint') });
      el.insertAdjacentHTML('beforeend', renderBayRow(row, S()));
      panel.append(el);
    }
    bay.append(panel);
  }
}

function newRow(i) {
  const n = data.bay.jacksPerRow;
  return { id: uid('r'), name: `Row ${i}`, title: '', jacks: Array.from({ length: n }, (_, k) => String(k + 1)), groups: [], print: true, notes: '' };
}

$('#add-row').addEventListener('click', () => {
  if (data.rows.length % 2) data.rows.push(newRow(data.rows.length + 1));
  data.rows.push(newRow(data.rows.length + 1), newRow(data.rows.length + 2));
  data.rows.forEach(r => { if (!(r.id in printQueue)) printQueue[r.id] = 1; });
  selected = panelCount() - 1;
  rebuild();
});

function drawRowEditor() {
  const ed = $('#row-editor');
  ed.innerHTML = '';
  if (!data.rows.length) { ed.append(h('p', { class: 'hint' }, 'No panels yet.')); return; }
  selected = Math.min(selected, panelCount() - 1);
  const rows = data.rows.slice(selected * 2, selected * 2 + 2);

  ed.append(h('div', { class: 'ed-head' },
    h('h2', {}, `Panel ${selected + 1}`),
    h('button', { disabled: selected === 0, onclick: () => { selected--; drawBay(); drawRowEditor(); } }, '←'),
    h('button', { disabled: selected === panelCount() - 1, onclick: () => { selected++; drawBay(); drawRowEditor(); } }, '→'),
  ));
  rows.forEach((row, k) => ed.append(rowBlock(row, k === 0 ? 'Top' : 'Bottom')));
}

function rowBlock(row, which) {
  const n = data.bay.jacksPerRow;
  const block = h('div', { class: 'row-block' });
  block.append(h('div', { class: 'row-label' },
    h('span', { class: 'which' }, which),
    h('input', { class: 'label-input', value: row.title || '', placeholder: 'Label (e.g. MICROPHONE INPUTS)', oninput: e => { row.title = e.target.value; change(); } }),
  ));
  const grid = h('div', { class: 'jack-grid', style: `grid-template-columns: repeat(${n}, 1fr)` });
  row.jacks.forEach((label, i) => grid.append(h('label', { class: 'jack' }, String(i + 1),
    h('input', { value: label, oninput: e => { row.jacks[i] = e.target.value; change(); } }))));
  block.append(grid);
  block.append(sectionsEditor(row));
  return block;
}

// Optional: split a row into several labeled sections (e.g. 1–14 / 15–28).
function sectionsEditor(row) {
  const n = data.bay.jacksPerRow;
  const det = h('details', { class: 'sections', open: row._open || false, ontoggle: e => { row._open = e.target.open; } },
    h('summary', {}, row.groups.length
      ? `Sections: ${row.groups.map(g => `${g.title || '(blank)'} ${g.start}–${g.end}`).join(' · ')}`
      : 'Split into sections…'));
  row.groups.forEach((g, gi) => {
    const num = key => h('input', { type: 'number', min: 1, max: n, value: g[key], onchange: e => { g[key] = clamp(+e.target.value, 1, n); rebuild(); } });
    det.append(h('div', { class: 'sec' },
      num('start'), '–', num('end'),
      h('input', { class: 'title', value: g.title, placeholder: 'section label', oninput: e => { g.title = e.target.value; change(); } }),
      select(['normal', 'pairs', 'mult'], g.kind || 'normal', v => { g.kind = v; change(); }),
      select(['', ...data.gear.map(x => x.id)], g.gear || '', v => { g.gear = v || undefined; rebuild(); },
        id => id ? (data.gear.find(x => x.id === id)?.name || id) : 'gear…'),
      h('button', { class: 'danger', onclick: () => { row.groups.splice(gi, 1); rebuild(); } }, '×'),
    ));
  });
  det.append(h('button', { onclick: () => {
    const last = Math.max(0, ...row.groups.map(g => g.end));
    row.groups.push({ start: Math.min(n, last + 1), end: n, title: '', kind: 'normal' });
    row._open = true; rebuild();
  } }, '+ section'));
  return det;
}

function select(options, value, onchange, labelOf = x => x) {
  return h('select', { onchange: e => onchange(e.target.value) },
    options.map(o => h('option', { value: o, selected: o === value }, labelOf(o))));
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v || a));

// ---------- gear ----------
function gearUsage(id) {
  const out = [];
  data.rows.forEach(r => r.groups.forEach(g => {
    if (g.gear === id) out.push(`${r.name} ${g.start}–${g.end} (${g.io || 'in'})`);
  }));
  return out;
}

function drawGear() {
  const list = $('#gear-list');
  list.innerHTML = '';
  const q = ($('#gear-filter').value || '').toLowerCase();
  const tbl = h('table', { class: 'gear-table' }, h('tr', {},
    ['Name', 'Label text', 'Category', 'Inputs (comma)', 'Outputs (comma)', 'Location', 'Notes', 'On the bay', ''].map(t => h('th', {}, t))));
  data.gear
    .filter(g => !q || JSON.stringify(g).toLowerCase().includes(q))
    .forEach(g => {
      const txt = (key, ph = '') => h('input', { value: g[key] || '', placeholder: ph, oninput: e => { g[key] = e.target.value; save(); } });
      const ports = key => h('input', { value: (g[key] || []).join(', '), placeholder: 'L, R', onchange: e => { g[key] = e.target.value.split(',').map(x => x.trim()).filter(Boolean); save(); } });
      tbl.append(h('tr', {},
        h('td', {}, txt('name')), h('td', {}, txt('short', 'as printed')), h('td', {}, txt('category')),
        h('td', {}, ports('ins')), h('td', {}, ports('outs')), h('td', {}, txt('location', 'rack / slot')),
        h('td', {}, h('textarea', { oninput: e => { g.notes = e.target.value; save(); } }, g.notes || '')),
        h('td', { class: 'used', 'data-gear': g.id }, gearUsage(g.id).join('\n') || '—'),
        h('td', {}, h('button', { class: 'danger', onclick: () => {
          if (!confirm(`Delete "${g.name}"?`)) return;
          data.gear.splice(data.gear.indexOf(g), 1);
          data.rows.forEach(r => r.groups.forEach(x => { if (x.gear === g.id) delete x.gear; }));
          rebuild();
        } }, '×')),
      ));
    });
  list.append(tbl);
}
function drawGearUsage() {
  document.querySelectorAll('.gear-table .used').forEach(td => { td.textContent = gearUsage(td.dataset.gear).join('\n') || '—'; td.style.whiteSpace = 'pre-line'; });
}
$('#gear-filter').addEventListener('input', drawGear);
$('#add-gear').addEventListener('click', () => {
  data.gear.unshift({ id: uid('g'), name: 'New gear', short: '', category: '', ins: [], outs: [], location: '', notes: '' });
  rebuild();
});

// ---------- print ----------
function drawPrintControls() {
  const c = $('#print-controls');
  c.innerHTML = '';
  const p = S().page;
  c.append(h('h2', {}, 'Print'));
  c.append(h('p', { class: 'hint' }, 'Print at 100% / “Actual size” with no scaling, on 8.5×11 full-sheet label paper. Check the 1-inch bar at the bottom with a ruler before cutting.'));
  c.append(h('div', { class: 'bar' },
    h('button', { onclick: () => window.print() }, 'Print / Save PDF'),
    h('button', { onclick: downloadSVGs }, 'Download SVG'),
  ));
  c.append(h('h3', {}, 'Strips to print (copies)'));
  c.append(h('div', { class: 'bar' },
    h('button', { onclick: () => { data.rows.forEach(r => printQueue[r.id] = 1); drawPrintControls(); change(); } }, 'All'),
    h('button', { onclick: () => { data.rows.forEach(r => printQueue[r.id] = 0); drawPrintControls(); change(); } }, 'None'),
  ));
  const ul = h('ul', { class: 'queue' });
  data.rows.forEach(r => ul.append(h('li', {},
    h('input', { type: 'number', min: 0, max: 40, value: printQueue[r.id] ?? 0, oninput: e => { printQueue[r.id] = Math.max(0, +e.target.value | 0); drawPages(); drawBay(); } }),
    h('span', { class: 'n', title: r.name }, r.name),
  )));
  c.append(ul);
  c.append(h('h3', {}, 'Sheet'));
  const opt = (label, key, type = 'number', step = 0.01) => h('div', {},
    h('label', {}, type === 'checkbox'
      ? [h('input', { type, checked: !!p[key], onchange: e => { p[key] = e.target.checked; change(); } }), ' ', label]
      : [label, ' ', h('input', { type, step, value: p[key], oninput: e => { p[key] = +e.target.value; change(); } })]));
  c.append(
    opt('Skip first slots (partly used sheet)', 'skipSlots', 'number', 1),
    opt('Cut outline', 'outline', 'checkbox'),
    opt('Jack tick marks', 'jackTicks', 'checkbox'),
    opt('1-inch check bar', 'scaleBar', 'checkbox'),
    opt('Nudge X (in)', 'nudgeX'), opt('Nudge Y (in)', 'nudgeY'),
  );
  c.append(h('p', { class: 'hint', id: 'print-summary' }));
}

function queuedItems() {
  const items = [];
  for (const r of data.rows) for (let k = 0; k < (printQueue[r.id] || 0); k++) items.push(r);
  return items;
}

function drawPages() {
  const el = $('#pages');
  if (!el) return;
  const { pages, perPage } = renderPages(queuedItems(), S());
  el.innerHTML = pages.map(svg => `<div class="page">${svg.replace(/width="8.5in" height="11in"/, 'width="408" height="528"')}</div>`).join('')
    || '<p class="hint">Nothing selected to print.</p>';
  const sum = $('#print-summary');
  if (sum) sum.textContent = `${perPage} strips fit on a sheet · ${pages.length} sheet${pages.length === 1 ? '' : 's'}`;
}

function downloadSVGs() {
  const { pages } = renderPages(queuedItems(), S());
  pages.forEach((svg, i) => download(`patchbay-labels-${i + 1}.svg`, svg, 'image/svg+xml'));
}

function download(name, text, type) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}

// ---------- settings ----------
const SETTINGS = [
  ['Strip', null],
  ['Jack spacing (center to center, in)', 'pitch', 'Measure across many jacks and divide — e.g. jack 1 to jack 28 ÷ 27.'],
  ['Strip length (in)', 'stripLength', 'Length of the label window.'],
  ['Strip height (in)', 'stripHeight', ''],
  ['First jack center from strip end (in)', 'firstJack', 'Shift all labels left/right on the strip.'],
  ['Corner radius (in)', 'cornerRadius', 'Half the height = fully rounded ends.'],
  ['Type', null],
  ['Title size (pt)', 'titleSize', ''],
  ['Jack label size (pt)', 'labelSize', ''],
  ['Font', 'font', 'Any installed font. Narrow fonts fit more text.', 'text'],
  ['Section dividers', 'dividers', 'Vertical line between sections.', 'checkbox'],
];
function drawSettings() {
  const el = $('#settings');
  el.innerHTML = '';
  const s = S();
  const grid = h('div', { class: 'settings-grid' });
  for (const [label, key, help, type = 'number'] of SETTINGS) {
    if (!key) { grid.append(h('h3', {}, label)); continue; }
    const input = type === 'checkbox'
      ? h('input', { type, checked: !!s[key], onchange: e => { s[key] = e.target.checked; change(); } })
      : h('input', { type, step: 0.001, value: s[key], style: type === 'text' ? 'width:100%' : '', oninput: e => { s[key] = type === 'number' ? +e.target.value : e.target.value; change(); } });
    grid.append(h('label', {}, label), input, h('span', { class: 'help' }, help));
  }
  grid.append(h('h3', {}, 'Bay'));
  grid.append(h('label', {}, 'Jacks per row'),
    h('input', { type: 'number', value: data.bay.jacksPerRow, onchange: e => { data.bay.jacksPerRow = clamp(+e.target.value | 0, 1, 96); normalize(); rebuild(); } }),
    h('span', { class: 'help' }, ''));
  el.append(h('h2', {}, 'Settings'), grid);
}

// ---------- import / export ----------
$('#download').addEventListener('click', () => download('patchbay.json', JSON.stringify(data, null, 2) + '\n', 'application/json'));
$('#import').addEventListener('change', async e => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const obj = JSON.parse(await f.text());
    if (!obj.rows || !obj.settings) throw new Error('not a patchbay file');
    if (!confirm('Replace everything with the imported file? (The server keeps a backup of the current one.)')) return;
    data = obj; normalize(); selected = 0;
    for (const r of data.rows) printQueue[r.id] = r.print === false ? 0 : 1;
    rebuild();
  } catch (err) { alert('Import failed: ' + err.message); }
  e.target.value = '';
});

load();
