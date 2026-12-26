import { contrast, mix } from './color';
import { circle, type Box, type Ctx, displayStyle, line, n1, path, put, rect, type Set } from './context';
import { parseNumber } from './parse';
import { plain, setText, span, type SetText, type TextStyle } from './text';
import type { Block, ChartKind, Item } from './types';

type Table = Extract<Block, { t: 'table' }>;

export type ChartData = {
  labels: string[];
  series: { name: string; values: number[]; raw: string[] }[];
};

export function chartData(b: Table): ChartData {
  const cols = b.head.map((_, i) => i).filter((i) => i > 0 && b.numeric[i]);
  return {
    labels: b.rows.map((r) => plain(r[0] ?? [])),
    series: cols.map((c) => ({
      name: plain(b.head[c]!),
      values: b.rows.map((r) => parseNumber(plain(r[c]!)) ?? 0),
      raw: b.rows.map((r) => plain(r[c]!).trim())
    }))
  };
}

const style = (c: Ctx, size: number, o: Partial<TextStyle> = {}): TextStyle => ({
  face: c.f.text,
  size,
  lh: 1.18,
  color: c.pal.ink,
  on: c.pal.bg,
  role: 'chart',
  whole: true,
  ...o
});

/** Tones for parts of a whole, or for several series. */
export function tones(c: Ctx, n: number): string[] {
  const { ink, bg, accent } = c.pal;
  const lead = contrast(accent, bg) >= 1.25 ? accent : ink;
  if (n === 1) return [lead];
  const out = [lead];
  for (let i = 1; i < n; i++) out.push(mix(ink, bg, ((i - 1) / Math.max(1, n - 1)) * 0.82));
  return out;
}

function hatch(w: number, h: number, gap: number): string {
  let d = `M0 0H${n1(w)}V${n1(h)}H0Z`;
  for (let k = gap; k < w + h; k += gap) {
    const x1 = Math.min(k, w);
    const y1 = k - x1;
    const y2 = Math.min(k, h);
    const x2 = k - y2;
    if (y1 <= h && x2 <= w) d += `M${n1(x1)} ${n1(y1)}L${n1(x2)} ${n1(y2)}`;
  }
  return d;
}

/** One bar in the theme's own manner. `up` bars grow from the bottom. */
function bar(c: Ctx, x: number, y: number, w: number, h: number, up: boolean, tone: string, lead: boolean, end: 'far' | 'near'): Item[] {
  const { ink, bg } = c.pal;
  w = Math.max(w, 1);
  h = Math.max(h, 1);
  switch (c.th.chart) {
    case 'engraved':
      return [path(x, y, w, h, hatch(w, h, lead ? 7 : 14), { stroke: lead ? c.pal.accent : ink, sw: lead ? 2.5 : 1.6, chart: true })];
    case 'instrument': {
      const r = Math.min(up ? w : h, 26) / 2;
      if (up) {
        const cx = x + w / 2;
        const ty = end === 'far' ? y : y + h;
        return [line(cx, y, cx, y + h, tone, 3, true), circle(cx, ty, r, { fill: lead ? tone : bg, stroke: tone, sw: 3, chart: true })];
      }
      const cy = y + h / 2;
      const tx = end === 'far' ? x + w : x;
      return [line(x, cy, x + w, cy, tone, 3, true), circle(tx, cy, r, { fill: lead ? tone : bg, stroke: tone, sw: 3, chart: true })];
    }
    case 'hairline':
      return up
        ? [rect(x + w / 2 - (lead ? 5 : 1.5), y, lead ? 10 : 3, h, lead ? c.pal.accent : ink, true)]
        : [rect(x, y + h / 2 - (lead ? 5 : 1.5), w, lead ? 10 : 3, lead ? c.pal.accent : ink, true)];
    case 'units': {
      const across = up ? w : h;
      const size = Math.min(across, 88);
      const items: Item[] = [];
      const len = up ? h : w;
      const pitch = size + 6;
      for (let at = 0; at < len; at += pitch) {
        const part = Math.min(size, len - at);
        if (part < 1) break;
        if (up) items.push(rect(x + (w - size) / 2, y + h - at - part, size, part, tone, true));
        else items.push(rect(x + at, y + (h - size) / 2, part, size, tone, true));
      }
      return items;
    }
    default:
      return [rect(x, y, w, h, tone, true)];
  }
}

function legend(c: Ctx, names: string[], colors: string[], w: number, size: number): Set | null {
  const items: Item[] = [];
  let x = 0;
  let y = 0;
  const row = size * 1.5;
  for (let i = 0; i < names.length; i++) {
    const t = setText(span(names[i]!), w - size * 1.1, style(c, size, { whole: false }));
    if (!t) return null;
    const need = t.w + size * 2;
    if (x && x + need > w) {
      x = 0;
      y += row;
    }
    items.push(rect(x, y + size * 0.02, size * 0.66, size * 0.66, colors[i]!, true));
    items.push(put(t, x + size * 1.02, y));
    x += need;
    if (t.lines.length > 1) y += t.h - size * 0.9;
  }
  return { items, h: y + row * 0.8, size };
}

const ordinary = (v: number[]) => v.length > 0;

export function chartForm(c: Ctx, b: Table, box: Box, size: number, kind: ChartKind): Set | null {
  const data = chartData(b);
  if (!data.series.length || !data.labels.length) return null;
  size = Math.min(size, 34);
  const name = data.series[0]!.name;
  if (data.series.length === 1 && name) {
    // Say what is being counted, above the chart.
    const t = setText(span(name), box.w, style(c, Math.max(24, size * 0.9), { color: c.pal.soft, whole: false }));
    if (!t) return null;
    const pad = t.h + size * 0.9;
    const s = drawChart(c, data, { ...box, h: box.h - pad }, size, kind);
    return s && { ...s, h: s.h + pad, items: [t, ...s.items.map((i) => put(i, 0, pad))] };
  }
  return drawChart(c, data, box, size, kind);
}

function drawChart(c: Ctx, data: ChartData, box: Box, size: number, kind: ChartKind): Set | null {
  if (kind === 'share') return share(c, data, box, size);
  if (kind === 'line') return lineChart(c, data, box, size);
  if (kind === 'dots') return dots(c, data, box, size);
  return bars(c, data, box, size);
}

function scale(data: ChartData) {
  const all = data.series.flatMap((s) => s.values);
  const hi = Math.max(0, ...all);
  const lo = Math.min(0, ...all);
  return { hi: hi === lo ? hi + 1 : hi, lo };
}

function bars(c: Ctx, data: ChartData, box: Box, size: number): Set | null {
  const n = data.labels.length;
  const many = data.series.length;
  const { hi, lo } = scale(data);
  const colors = many === 1 ? [] : tones(c, many);
  const best = many === 1 ? data.series[0]!.values.indexOf(Math.max(...data.series[0]!.values)) : -1;
  const lead = contrast(c.pal.accent, c.pal.bg) >= 1.25 ? c.pal.accent : c.pal.ink;
  const base = c.th.chart === 'solid' || c.th.chart === 'units' || c.th.chart === 'block' ? mix(c.pal.ink, c.pal.bg, c.th.chart === 'block' ? 0.28 : 0) : c.pal.ink;
  const items: Item[] = [];
  let top = 0;
  if (many > 1) {
    const l = legend(c, data.series.map((s) => s.name), colors, box.w, size);
    if (!l) return null;
    items.push(...l.items);
    top = l.h + size * 0.9;
  }
  const h = box.h - top;
  const tone = (s: number, i: number) => (many > 1 ? colors[s]! : i === best ? lead : base);

  // Upright bars need room for their labels; otherwise the chart lies down.
  const slot = box.w / n;
  const wantsUp = c.th.chart !== 'instrument' && c.th.chart !== 'block' && n <= 10 && box.w > h * 0.9;
  if (wantsUp) {
    const labels = data.labels.map((l) => setText(span(l), slot * 0.92, style(c, size, { align: 'center', maxLines: 3 })));
    const barW = Math.min(slot * (many > 1 ? 0.8 : 0.62), c.th.chart === 'units' ? 88 : 190) / many;
    const big = c.th.chart === 'hairline' && many === 1;
    const values = data.series.map((s) => s.raw.map((v) => setText(span(v), Math.max(barW, slot * 0.9) / 1, big ? displayStyle(c, Math.min(size * 1.7, 58), { align: 'center', role: 'chart', maxLines: 1 }) : style(c, size, { face: c.f.bold, align: 'center', maxLines: 1 }))));
    const wide = many > 1 && values.flat().some((v) => !v || v.lines[0]!.w > barW * 0.98);
    if (labels.every(Boolean) && values.flat().every(Boolean) && !wide) {
      const labH = Math.max(...labels.map((l) => l!.h)) + size * 0.7;
      const valH = Math.max(...values.flat().map((v) => v!.h)) + size * 0.35;
      const plot = h - labH - valH - (lo < 0 ? valH : 0);
      if (plot < 150) return null;
      const y0 = top + valH + (plot * hi) / (hi - lo);
      for (let i = 0; i < n; i++) {
        const mid = slot * i + slot / 2;
        data.series.forEach((s, k) => {
          const v = s.values[i]!;
          const len = (Math.abs(v) / (hi - lo)) * plot;
          const x = mid - (barW * many) / 2 + barW * k;
          const y = v >= 0 ? y0 - len : y0;
          items.push(...bar(c, x + (many > 1 ? 2 : 0), y, barW - (many > 1 ? 4 : 0), len, true, tone(k, i), i === best, v >= 0 ? 'far' : 'near'));
          const t = values[k]![i]!;
          const vw = Math.max(barW, slot * 0.9);
          items.push(put(t, x + barW / 2 - vw / 2, v >= 0 ? y - valH + (valH - size * 0.35 - t.h) + size * 0.24 : y + len + size * 0.35));
        });
        items.push(put(labels[i]!, slot * i + slot * 0.04, box.h - labH + size * 0.7));
      }
      items.push(rect(0, y0 - (c.th.rule.thin > 2 ? 1.5 : 0.75), box.w, Math.max(1.5, c.th.rule.thin * 0.8), c.pal.ink, true));
      return { items, h: box.h, size };
    }
  }

  const row = h / n;
  const maxLab = box.w * 0.38;
  const labels = data.labels.map((l) => setText(span(l), maxLab, style(c, size, { maxLines: 3, whole: size > 24 })));
  if (!labels.every(Boolean)) return null;
  const labW = Math.max(...labels.map((l) => l!.w)) + size * 0.8;
  const values = data.series.map((s) => s.raw.map((v) => setText(span(v), 1e4, style(c, size, { face: c.f.bold }))!));
  const valW = Math.max(...values.flat().map((v) => v.w)) + size * 1.1;
  const plot = box.w - labW - valW;
  if (plot < 180) return null;
  const lineH = Math.max(...labels.map((l) => l!.h));
  const thick = Math.min(row * (c.th.chart === 'block' ? 0.88 : 0.62), 120) / many;
  if (row < lineH + 8 || thick < (many > 1 ? size * 0.9 : 12)) return null;
  const used = Math.min(row, Math.max(150, lineH + 24));
  const x0 = labW + (plot * -lo) / (hi - lo);
  const y00 = top + (h - used * n) / 2;
  if (c.th.chart === 'instrument') {
    for (let g = 0; g <= 10; g++) {
      const gx = labW + (plot * g) / 10;
      items.push(rect(gx, y00, g % 5 ? 1 : 2, used * n, mix(c.pal.bg, c.pal.ink, g % 5 ? 0.18 : 0.4), true));
    }
  }
  for (let i = 0; i < n; i++) {
    const y = y00 + used * i;
    items.push(put(labels[i]!, 0, y + (used - labels[i]!.h) / 2 + size * 0.1));
    data.series.forEach((s, k) => {
      const v = s.values[i]!;
      const len = (Math.abs(v) / (hi - lo)) * plot;
      const by = y + (used - thick * many) / 2 + thick * k;
      const bx = v >= 0 ? x0 : x0 - len;
      items.push(...bar(c, bx, by + (many > 1 ? 2 : 0), len, thick - (many > 1 ? 4 : 0), false, tone(k, i), i === best, v >= 0 ? 'far' : 'near'));
      const t = values[k]![i]!;
      items.push(put(t, Math.max(x0, bx + len) + size * (c.th.chart === 'instrument' ? 0.85 : 0.5), by + (thick - t.h) / 2 + size * 0.1));
    });
  }
  if (c.th.chart !== 'block') items.push(rect(x0 - 1.5, y00, Math.max(1.5, c.th.rule.thin * 0.8), used * n, c.pal.ink, true));
  return { items, h: box.h, size };
}

function lineChart(c: Ctx, data: ChartData, box: Box, size: number): Set | null {
  const n = data.labels.length;
  if (n < 2 || !ordinary(data.series[0]!.values)) return null;
  const all = data.series.flatMap((s) => s.values);
  let hi = Math.max(...all);
  let lo = Math.min(...all);
  if (lo > 0 && lo < hi * 0.45) lo = 0;
  else if (lo !== 0) lo -= (hi - lo) * 0.25;
  if (hi === lo) hi = lo + 1;
  const many = data.series.length > 1;
  const colors = tones(c, data.series.length);
  if (!many && c.th.chart !== 'units' && c.th.chart !== 'solid') colors[0] = c.pal.accent;
  if (!many && c.th.chart === 'solid') colors[0] = c.pal.ink;
  const big = !many;
  const items: Item[] = [];
  const names = many ? data.series.map((s) => setText(span(s.name), box.w * 0.24, style(c, size, { face: c.f.bold, whole: size > 24 }))) : [];
  if (names.some((x) => !x)) return null;
  const valueStyle = big ? displayStyle(c, Math.min(size * 1.9, 64), { role: 'chart', align: 'left' }) : style(c, size, { face: c.f.bold });
  const ends = data.series.map((s) => setText(span(s.raw[n - 1]!), 1e4, valueStyle)!);
  const starts = data.series.map((s) => setText(span(s.raw[0]!), 1e4, big ? style(c, size, { face: c.f.bold }) : valueStyle)!);
  const right = Math.max(...ends.map((t, i) => t.w + (many ? names[i]!.w + size * 0.6 : 0))) + size * 0.9;
  const left = Math.max(...starts.map((t) => t.w)) + size * 0.8;
  const labs = data.labels.map((l) => setText(span(l), 1e4, style(c, size, { color: c.pal.ink }))!);
  const plotW = box.w - left - right;
  if (plotW < 260) return null;
  const labH = size * 1.9;
  const topPad = size * (many ? 1.1 : 1.6);
  const plotH = box.h - labH - topPad;
  if (plotH < 160) return null;
  const X = (i: number) => left + (plotW * i) / (n - 1);
  const Y = (v: number) => topPad + plotH * (1 - (v - lo) / (hi - lo));
  const baseY = topPad + plotH;
  const st = c.th.chart;

  if (st === 'instrument') {
    for (let g = 0; g <= 8; g++) items.push(rect(left, topPad + (plotH * g) / 8, plotW, g % 4 ? 1 : 2, mix(c.pal.bg, c.pal.ink, g % 4 ? 0.16 : 0.34), true));
    for (let i = 0; i < n; i++) items.push(rect(X(i), topPad, 1, plotH, mix(c.pal.bg, c.pal.ink, 0.16), true));
  }
  // Axis labels keep a clear space; the first and last always show.
  let lastRight = -1e9;
  const lastLeft = Math.min(box.w - labs[n - 1]!.w, X(n - 1) - labs[n - 1]!.w / 2);
  labs.forEach((t, i) => {
    let x = X(i) - t.w / 2;
    x = Math.max(0, Math.min(box.w - t.w, x));
    const last = i === n - 1;
    if (last || i === 0 || (x > lastRight + size * 0.7 && x + t.w < lastLeft - size * 0.7)) {
      if (x > lastRight + size * 0.4) {
        items.push(put(t, x, baseY + size * 0.75));
        lastRight = x + t.w;
        items.push(rect(X(i) - 1, baseY, 2, size * 0.35, c.pal.ink, true));
      }
    }
  });
  items.push(rect(left, baseY - 1, plotW, Math.max(1.5, c.th.rule.thin * 0.8), c.pal.ink, true));

  const order = data.series.map((_, i) => i).sort((a, b) => data.series[a]!.values[n - 1]! - data.series[b]!.values[n - 1]!);
  let floor = baseY + size * 0.4;
  let floorL = baseY + size * 0.4;
  for (const k of order.reverse().reverse()) {
    const s = data.series[k]!;
    const pts = s.values.map((v, i) => [X(i), Y(v)] as const);
    const minY = Math.min(...pts.map((p) => p[1]));
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${n1(p[0] - left)} ${n1(p[1] - minY)}`).join('');
    const maxY = Math.max(...pts.map((p) => p[1]));
    if (!many && (st === 'block' || st === 'units'))
      items.push(path(left, minY, plotW, baseY - minY, `${d}L${n1(plotW)} ${n1(baseY - minY)}L0 ${n1(baseY - minY)}Z`, { fill: st === 'block' ? mix(c.pal.bg, c.pal.ink, 0.28) : c.pal.panel, chart: true }));
    const sw = { solid: 12, engraved: 3, instrument: 3, block: 18, hairline: 2.5, units: 10 }[st];
    items.push(path(left, minY, plotW, maxY - minY, d, { stroke: colors[k]!, sw: many ? Math.min(sw, 9) : sw, chart: true }));
    pts.forEach((p, i) => {
      if (st === 'engraved' || st === 'instrument') items.push(circle(p[0], p[1], 7, { fill: c.pal.bg, stroke: colors[k]!, sw: 3, chart: true }));
      else if (st === 'units') items.push(rect(p[0] - 12, p[1] - 12, 24, 24, c.pal.ink, true));
      else if (i === n - 1) items.push(circle(p[0], p[1], st === 'hairline' ? 9 : 16, { fill: colors[k]!, chart: true }));
    });
    const e = ends[k]!;
    const nameH = many ? Math.max(e.h, names[k]!.h) : e.h;
    let ey = Math.min(pts[n - 1]![1] - e.h / 2 + e.size * 0.12, floor - nameH);
    ey = Math.max(0, ey);
    floor = ey - 4;
    items.push(put(e, X(n - 1) + size * 0.9, ey));
    if (many) items.push(put(names[k]!, X(n - 1) + size * 1.5 + e.w, ey));
    const a = starts[k]!;
    const ay = Math.max(0, Math.min(pts[0]![1] - a.h / 2 + size * 0.12, floorL - a.h));
    floorL = ay - 4;
    items.push(put(a, left - size * 0.8 - a.w, ay));
  }
  if (!many) {
    // The high point gets its number too, unless an end already is the high point.
    const v = data.series[0]!.values;
    const peak = v.indexOf(Math.max(...v));
    if (peak > 0 && peak < n - 1) {
      const t = setText(span(data.series[0]!.raw[peak]!), 1e4, style(c, size, { face: c.f.bold }))!;
      const x = Math.max(left + size * 0.4, Math.min(X(peak) - t.w / 2, X(n - 1) - t.w));
      const y = Y(v[peak]!) - t.h - size * 0.5;
      if (y > -size * 0.6) items.push(put(t, x, y));
    }
  }
  if (floor < -size * 0.5 || floorL < -size * 0.5) return null;
  return { items, h: box.h, size };
}

function share(c: Ctx, data: ChartData, box: Box, size: number): Set | null {
  const s = data.series[0]!;
  const vals = s.values.map((v) => Math.max(0, v));
  const total = vals.reduce((a, v) => a + v, 0);
  const n = vals.length;
  if (!total || n > 8) return null;
  const colors = tones(c, n);
  const items: Item[] = [];
  const st = c.th.chart;
  const wide = box.w > box.h * 1.25;

  const key = (w: number, h: number): Set | null => {
    // Value and name of every part, one per row.
    const rows: Item[] = [];
    const vs = s.raw.map((r) => setText(span(r), 1e4, displayStyle(c, Math.min(size * 1.7, 58), { role: 'chart', align: 'left' }))!);
    const vw = Math.max(...vs.map((v) => v.w)) + size * 2;
    const ls = data.labels.map((l) => setText(span(l), w - vw, style(c, size, { whole: size > 24 })));
    if (w - vw < 120 || ls.some((l) => !l)) return null;
    let y = 0;
    ls.forEach((l, i) => {
      const rh = Math.max(vs[i]!.h, l!.h) + size * 0.75;
      rows.push(rect(0, y + size * 0.1, size * 0.8, size * 0.8, colors[i]!, true));
      rows.push(put(vs[i]!, size * 1.3, y));
      rows.push(put(l!, vw, y + Math.max(0, (vs[i]!.size * 0.7 - size * 0.7) / 2)));
      y += rh;
    });
    y -= size * 0.75;
    return y <= h ? { items: rows, h: y, size } : null;
  };

  if (st === 'engraved' || st === 'units' || st === 'instrument') {
    const d = Math.min(wide ? box.h : box.h * 0.5, wide ? box.w * 0.46 : box.w, 760);
    const gap = size * 2.4;
    const k = wide ? key(box.w - d - gap, box.h) : key(box.w, box.h - d - gap);
    if (!k || d < 200) return null;
    if (st === 'units') {
      const cell = d / 10;
      let at = 0;
      let part = 0;
      let left = Math.round((vals[0]! / total) * 100);
      for (; at < 100; at++) {
        while (left <= 0 && part < n - 1) {
          part++;
          left = Math.round((vals.slice(0, part + 1).reduce((a, v) => a + v, 0) / total) * 100) - at;
        }
        items.push(rect((at % 10) * cell, Math.floor(at / 10) * cell, cell - 6, cell - 6, colors[part]!, true));
        left--;
      }
    } else {
      const r = d / 2;
      const inner = st === 'instrument' ? r * 0.72 : 0;
      let a = -Math.PI / 2;
      vals.forEach((v, i) => {
        const da = Math.min((v / total) * Math.PI * 2, Math.PI * 1.9999);
        if (da <= 0) return;
        const p = (ang: number, rad: number) => `${n1(r + rad * Math.cos(ang))} ${n1(r + rad * Math.sin(ang))}`;
        const big = da > Math.PI ? 1 : 0;
        const shape = inner
          ? `M${p(a, r)}A${n1(r)} ${n1(r)} 0 ${big} 1 ${p(a + da, r)}L${p(a + da, inner)}A${n1(inner)} ${n1(inner)} 0 ${big} 0 ${p(a, inner)}Z`
          : `M${n1(r)} ${n1(r)}L${p(a, r)}A${n1(r)} ${n1(r)} 0 ${big} 1 ${p(a + da, r)}Z`;
        items.push(path(0, 0, d, d, shape, { fill: colors[i]!, stroke: c.pal.bg, sw: 5, chart: true }));
        a += da;
      });
      if (!inner) items.push(circle(r, r, r - 1, { stroke: c.pal.ink, sw: 2, chart: true }));
    }
    const dx = wide ? d + gap : 0;
    const dy = wide ? Math.max(0, (d - k.h) / 2) : d + gap;
    k.items.forEach((i) => items.push(put(i, dx, dy)));
    return { items, h: wide ? Math.max(d, k.h) : d + gap + k.h, size };
  }

  // A divided bar with the parts named underneath, aligned to a grid.
  const cols = wide ? n : Math.min(n, 2);
  const slot = box.w / cols;
  const cells = data.labels.map((l, i) => {
    const v = setText(span(s.raw[i]!), slot * 0.92, displayStyle(c, Math.min(size * (st === 'block' ? 3.6 : 2.3), 120, slot * 0.4), { role: 'chart', align: 'left', maxLines: 1 }));
    const t = setText(span(l), slot * 0.88, style(c, size, { whole: size > 24 }));
    return v && t ? { v, t, h: v.h + size * 0.5 + t.h } : null;
  });
  if (cells.some((x) => !x)) return null;
  const rowsN = Math.ceil(n / cols);
  const cellH = Math.max(...cells.map((x) => x!.h));
  const under = rowsN * (cellH + size * 1.3);
  const barH = Math.min(box.h - under - size, st === 'hairline' ? 26 : 300);
  if (barH < 24) return null;
  let x = 0;
  vals.forEach((v, i) => {
    const w = (v / total) * box.w;
    if (w > 0) items.push(rect(x, 0, Math.max(1, w - (i < n - 1 ? (st === 'hairline' ? 3 : 6) : 0)), barH, colors[i]!, true));
    x += w;
  });
  cells.forEach((cell, i) => {
    const cx = (i % cols) * slot;
    const cy = barH + size * 1.2 + Math.floor(i / cols) * (cellH + size * 1.3);
    items.push(rect(cx, cy, Math.min(slot * 0.3, 90), Math.max(8, c.th.rule.thick * 0.6), colors[i]!, true));
    items.push(put(cell!.v, cx, cy + size * 0.8));
    items.push(put(cell!.t, cx, cy + size * 0.8 + cell!.v.h + size * 0.35));
  });
  const h = barH + size * 1.2 + rowsN * (cellH + size * 1.3) - size * 0.2;
  return h <= box.h + 1 ? { items, h, size } : null;
}

function dots(c: Ctx, data: ChartData, box: Box, size: number): Set | null {
  const n = data.labels.length;
  const many = data.series.length;
  const { hi, lo } = scale(data);
  const colors = tones(c, many);
  if (many === 1) colors[0] = contrast(c.pal.accent, c.pal.bg) > 1.8 ? c.pal.accent : c.pal.ink;
  const items: Item[] = [];
  let top = 0;
  if (many > 1) {
    const l = legend(c, data.series.map((s) => s.name), colors, box.w, size);
    if (!l) return null;
    items.push(...l.items);
    top = l.h + size * 0.8;
  }
  const labels = data.labels.map((l) => setText(span(l), box.w * 0.36, style(c, size, { maxLines: 3, whole: size > 24 })));
  if (labels.some((l) => !l)) return null;
  const vals: SetText[] = data.labels.map((_, i) => setText(span(data.series.map((s) => s.raw[i]).join(' – ')), 1e4, style(c, size, { face: c.f.bold }))!);
  const labW = Math.max(...labels.map((l) => l!.w)) + size;
  const valW = Math.max(...vals.map((v) => v.w)) + size;
  const plot = box.w - labW - valW;
  const row = Math.min((box.h - top) / n, 130);
  if (plot < 180 || row < Math.max(...labels.map((l) => l!.h)) + 8) return null;
  const y0 = top + (box.h - top - row * n) / 2;
  const r = Math.min(18, row * 0.26);
  const X = (v: number) => labW + r + ((v - lo) / (hi - lo)) * (plot - r * 2);
  for (let i = 0; i < n; i++) {
    const cy = y0 + row * i + row / 2;
    items.push(put(labels[i]!, 0, cy - labels[i]!.h / 2 + size * 0.12));
    items.push(line(labW, cy, labW + plot, cy, mix(c.pal.bg, c.pal.ink, 0.35), 2, true, c.th.chart === 'engraved' ? '2 8' : undefined));
    const xs = data.series.map((s) => X(s.values[i]!));
    if (many > 1) items.push(line(Math.min(...xs), cy, Math.max(...xs), cy, c.pal.ink, 6, true));
    xs.forEach((x, k) => {
      if (c.th.chart === 'units') items.push(rect(x - r, cy - r, r * 2, r * 2, colors[k]!, true));
      else items.push(circle(x, cy, r, { fill: c.th.chart === 'engraved' && k ? c.pal.bg : colors[k]!, stroke: c.pal.ink, sw: 2, chart: true }));
    });
    items.push(put(vals[i]!, labW + plot + size, cy - vals[i]!.h / 2 + size * 0.12));
  }
  return { items, h: box.h, size };
}
