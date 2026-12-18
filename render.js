// Strip renderer. Everything is in inches; font sizes are in points.
// The same function draws the on-screen bay and the printed sheets,
// so what you see in the editor is what comes out of the printer.

const PT = 1 / 72;
const _canvas = document.createElement('canvas').getContext('2d');

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Width of a string in inches at a given point size.
function textWidth(str, sizePt, font) {
  _canvas.font = `${sizePt * 10}px ${font}`;
  return _canvas.measureText(str).width / 10 * PT;
}

function jackX(s, i) { return s.firstJack + (i - 1) * s.pitch; }

// A text element that squeezes itself if it would overflow maxW.
function textEl(str, x, y, sizePt, font, maxW, extra = '') {
  if (!str) return { svg: '', w: 0 };
  let w = textWidth(str, sizePt, font);
  let fit = '';
  if (w > maxW) { fit = ` textLength="${maxW.toFixed(4)}" lengthAdjust="spacingAndGlyphs"`; w = maxW; }
  return {
    svg: `<text x="${x.toFixed(4)}" y="${y.toFixed(4)}" font-size="${(sizePt * PT).toFixed(4)}" text-anchor="middle"${fit}${extra}>${esc(str)}</text>`,
    w,
  };
}

// Returns SVG markup for one strip with its top-left at (0,0).
// opts: { outline, jackTicks, fill, ink }
function renderStrip(row, s, opts = {}) {
  const L = s.stripLength, H = s.stripHeight;
  const ink = opts.ink || '#111';
  const font = s.font;
  const n = row.jacks.length;
  const hasTitles = !!(row.title && row.title.trim()) || row.groups.some(g => g.title && g.title.trim());
  const tSize = s.titleSize, lSize = s.labelSize;
  const titleY = H * 0.43;
  const labelY = hasTitles ? H * 0.86 : H / 2 + lSize * PT * 0.36;
  const lw = 0.006; // line weight
  const out = [];

  if (opts.fill) out.push(`<rect width="${L}" height="${H}" rx="${s.cornerRadius}" fill="${opts.fill}"/>`);

  out.push(`<g fill="${ink}" font-family="${esc(font)}">`);

  const inMult = new Set();
  const groups = [...row.groups].sort((a, b) => a.start - b.start);

  // Row label: centered over the jacks that aren't in a section.
  if (row.title) {
    const free = [];
    for (let i = 1; i <= n; i++) if (!groups.some(g => i >= g.start && i <= g.end)) free.push(i);
    const a = free.length ? free[0] : 1, b = free.length ? free[free.length - 1] : n;
    const x0 = jackX(s, a) - s.pitch / 2, x1 = jackX(s, b) + s.pitch / 2;
    out.push(textEl(row.title, (x0 + x1) / 2, titleY, tSize, font, (x1 - x0) - 0.04).svg);
  }

  const divider = x => out.push(`<line x1="${x}" y1="${H * 0.12}" x2="${x}" y2="${H * 0.9}" stroke="${ink}" stroke-width="${lw}"/>`);
  const drawn = new Set();

  groups.forEach(g => {
    const a = Math.max(1, g.start), b = Math.min(n, g.end);
    if (b < a) return;
    const x0 = jackX(s, a) - s.pitch / 2, x1 = jackX(s, b) + s.pitch / 2;
    const cx = (x0 + x1) / 2;

    if (g.title) out.push(textEl(g.title, cx, titleY, tSize, font, (x1 - x0) - 0.04).svg);

    if (s.dividers) {
      if (a > 1 && !drawn.has(a)) { divider(x0); drawn.add(a); }
      if (b < n && !drawn.has(b + 1)) { divider(x1); drawn.add(b + 1); }
    }

    if (g.kind === 'mult') {
      for (let i = a; i <= b; i++) inMult.add(i);
      const yb = H * 0.56, yt = H * 0.92;
      out.push(`<line x1="${jackX(s, a)}" y1="${yb}" x2="${jackX(s, b)}" y2="${yb}" stroke="${ink}" stroke-width="${lw}"/>`);
      for (let i = a; i <= b; i++) {
        out.push(`<line x1="${jackX(s, i)}" y1="${yb}" x2="${jackX(s, i)}" y2="${yt}" stroke="${ink}" stroke-width="${lw}"/>`);
      }
    }

    if (g.kind === 'pairs') {
      for (let i = a; i + 1 <= b; i += 2) {
        const wa = textWidth(row.jacks[i - 1] || '', lSize, font);
        const wb = textWidth(row.jacks[i] || '', lSize, font);
        const xa = jackX(s, i) + wa / 2 + 0.025, xb = jackX(s, i + 1) - wb / 2 - 0.025;
        const y = labelY - lSize * PT * 0.34;
        if (xb > xa) out.push(`<line x1="${xa}" y1="${y}" x2="${xb}" y2="${y}" stroke="${ink}" stroke-width="${lw}"/>`);
      }
    }
  });

  for (let i = 1; i <= n; i++) {
    if (inMult.has(i)) continue;
    out.push(textEl(row.jacks[i - 1] || '', jackX(s, i), labelY, lSize, font, s.pitch * 0.94).svg);
  }
  out.push('</g>');

  if (opts.jackTicks) {
    for (let i = 1; i <= n; i++) {
      const x = jackX(s, i);
      out.push(`<line x1="${x}" y1="${H - 0.025}" x2="${x}" y2="${H}" stroke="#999" stroke-width="0.004"/>`);
    }
  }
  if (opts.outline) {
    out.push(`<rect x="0" y="0" width="${L}" height="${H}" rx="${s.cornerRadius}" fill="none" stroke="#888" stroke-width="0.004"/>`);
  }
  return out.join('');
}

// Bay view: strip plus the row of jack holes under it, on a dark panel.
function renderBayRow(row, s) {
  const H = s.stripHeight, padX = 0.15, holeGap = 0.24, holeR = 0.085;
  const W = s.stripLength + padX * 2, totalH = H + holeGap + holeR + 0.06;
  const holes = row.jacks.map((_, i) => {
    const x = padX + jackX(s, i + 1);
    return `<circle cx="${x}" cy="${H + holeGap}" r="${holeR}" fill="#050505" stroke="#8a8a80" stroke-width="0.02"/>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${totalH}" xmlns="http://www.w3.org/2000/svg">
    <g class="strip-svg" transform="translate(${padX},0.02)">${renderStrip(row, s, { fill: '#ece5cc' })}</g>
    ${holes}</svg>`;
}

// Lay strips out on letter pages, rotated so they run the long way.
// items: array of rows (repeated for copies). Returns array of SVG strings.
function renderPages(items, s) {
  const p = s.page, H = s.stripHeight, L = s.stripLength;
  const perPage = Math.max(1, Math.floor((p.width - 2 * p.marginX + p.gap) / (H + p.gap)));
  const slots = [...Array(Math.max(0, p.skipSlots | 0)).fill(null), ...items];
  const pages = [];
  for (let k = 0; k < slots.length; k += perPage) {
    const parts = [];
    slots.slice(k, k + perPage).forEach((row, j) => {
      if (!row) return;
      const x = p.marginX + p.nudgeX + j * (H + p.gap);
      const y = p.marginY + p.nudgeY;
      // rotate 90°: strip's top edge faces right, text reads top-to-bottom
      parts.push(`<g transform="translate(${(x + H).toFixed(4)},${y.toFixed(4)}) rotate(90)">${renderStrip(row, s, { outline: p.outline, jackTicks: p.jackTicks })}</g>`);
    });
    if (p.scaleBar) {
      const y = p.height - 0.12, x = p.width - p.marginX - 1;
      parts.push(`<g stroke="#999" stroke-width="0.006"><line x1="${x}" y1="${y}" x2="${x + 1}" y2="${y}"/><line x1="${x}" y1="${y - 0.04}" x2="${x}" y2="${y}"/><line x1="${x + 1}" y1="${y - 0.04}" x2="${x + 1}" y2="${y}"/></g><text x="${x - 0.04}" y="${y + 0.02}" font-size="${6 * PT}" text-anchor="end" fill="#999" font-family="Helvetica, Arial, sans-serif">1 in</text>`);
    }
    pages.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${p.width}in" height="${p.height}in" viewBox="0 0 ${p.width} ${p.height}">${parts.join('')}</svg>`);
  }
  return { pages, perPage };
}
