// Draws the rope diagrams of "Knots worth knowing" as SVG.
// Usage: node scripts/draw-knots.mjs
// A strand is a list of points. Where strands cross, `over` says which pass is
// on top, in the order the crossings appear along the first strand.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const INK = '#000000';
const ROPE = '#ffffff';
const END = '#ff3b30'; // Recolored to the theme's accent.

function spline(points, step = 4) {
  const p = [points[0], ...points, points.at(-1)];
  const out = [];
  const marks = [];
  for (let i = 1; i < p.length - 2; i++) {
    const [a, b, c, d] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
    const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      if (k === 0) marks.push(out.length);
      out.push([f(0), f(1)]);
    }
  }
  marks.push(out.length);
  out.push(points.at(-1));
  return Object.assign(out, { marks });
}

const cross = (a, b, c, d) => {
  const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
  if (!den) return null;
  const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
  const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
  return t >= 0 && t < 1 && u >= 0 && u < 1;
};

function draw(name, { w = 640, h = 480, strands, over = '', post, front = [] }) {
  const S = strands.map((s) => ({ width: 34, color: ROPE, ...s, line: spline(s.points) }));
  const hits = [];
  S.forEach((s, si) => {
    for (let i = 0; i < s.line.length - 1; i++)
      for (let sj = si; sj < S.length; sj++) {
        const o = S[sj];
        for (let j = sj === si ? i + 8 : 0; j < o.line.length - 1; j++)
          if (cross(s.line[i], s.line[i + 1], o.line[j], o.line[j + 1])) hits.push({ a: [si, i], b: [sj, j] });
      }
  });
  const d = (pts) => pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('');
  // The fill of a patch runs past its outline, so no seam shows.
  const longer = (q) => {
    const go = (a, b) => [a[0] + (a[0] - b[0]) * 0.5, a[1] + (a[1] - b[1]) * 0.5];
    return q.length > 2 ? [go(q[0], q[1]), ...q, go(q.at(-1), q.at(-2))] : q;
  };
  const stroke = (pts, s, cap) =>
    `<path d="${d(pts)}" fill="none" stroke="${INK}" stroke-width="${s.width}" stroke-linecap="${cap}" stroke-linejoin="round"/>` +
     `<path d="${d(cap === 'butt' && s.line ? longer(pts) : pts)}" fill="none" stroke="${s.color}" stroke-width="${s.width - 11}" stroke-linecap="${cap}" stroke-linejoin="round"/>`;
  let out = '';
  const tip = (s) => {
    if (!s.end) return '';
    const n = s.line.length;
    const part = s.line.slice(n - 13);
    return `<path d="${d(part)}" fill="none" stroke="${END}" stroke-width="${s.width - 11}" stroke-linecap="round"/>`;
  };
  for (const s of S) out += stroke(s.line, s, 'round') + tip(s);
  if (post) {
    out += stroke(post.points, post, 'butt');
    // Only the turns in front of the post are drawn again over it.
    for (const [a, b] of front) out += stroke(S[0].line.slice(S[0].line.marks[a], S[0].line.marks[b] + 1), S[0], 'butt') + (b === S[0].line.marks.length - 1 ? tip(S[0]) : '');
  }
  const patch = ([si, i], other) => {
    const s = S[si];
    const reach = Math.ceil((other.width * 0.5 + 9) / 4);
    return stroke(s.line.slice(Math.max(0, i - reach), i + reach + 1), s, 'butt') + (i > s.line.length - 16 ? tip(s) : '');
  };
  hits.forEach((x, k) => {
    const top = (over[k] ?? (k % 2 ? 'b' : 'a')) === 'a' ? x.a : x.b;
    const low = top === x.a ? x.b : x.a;
    out += patch(top, { ...S[low[0]], at: S[low[0]].line[low[1]] });
  });
  writeFileSync(`public/drawings/${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${out}</svg>\n`);
  return { name, w, h, hits: hits.length };
}

mkdirSync('public/drawings', { recursive: true });
const post = { points: [[320, -20], [320, 500]], width: 112, color: ROPE };
const eight = [[-20, 262], [90, 258], [210, 236], [330, 160], [440, 100], [540, 130], [566, 220], [500, 296], [380, 292], [270, 220], [180, 128], [96, 122], [52, 200], [74, 322], [180, 398], [330, 392], [430, 330], [510, 236], [660, 200]];
const bowline = [[322, -20], [320, 80], [326, 160], [372, 228], [392, 282], [320, 312], [230, 290], [194, 226], [236, 170], [322, 152], [420, 160], [478, 216], [500, 320], [452, 420], [330, 448], [246, 396], [258, 300], [272, 220], [268, 110], [320, 52], [376, 104], [384, 190], [352, 286], [352, 372]];
const clove = [[660, 316], [520, 316], [400, 318], [240, 326], [196, 356], [250, 386], [390, 396], [440, 366], [400, 306], [240, 190], [196, 150], [250, 114], [390, 104], [442, 136], [400, 186], [250, 236], [140, 262], [-20, 270]];
const list = [
  draw('knot-bight', { strands: [{ points: [[180, 500], [182, 330], [200, 180], [320, 96], [440, 180], [458, 330], [460, 500]] }] }),
  draw('knot-loop', { strands: [{ points: [[90, 500], [180, 380], [330, 280], [430, 170], [320, 80], [210, 170], [310, 280], [460, 380], [550, 500]] }], over: 'b' }),
  draw('knot-end', { strands: [{ points: [[-20, 330], [130, 330], [260, 250], [390, 190], [540, 210]], end: true }] }),
  draw('eight-1', { strands: [{ points: [...eight.slice(0, 9), [270, 240], [200, 150]], end: true }], over: 'b' }),
  draw('eight-2', { strands: [{ points: eight.slice(0, 15), end: true }], over: 'ba' }),
  draw('eight-3', { strands: [{ points: eight, end: true }], over: 'baba' }),
  draw('bowline-1', { strands: [{ points: [...bowline.slice(0, 12), [520, 330], [560, 500]] }], over: 'b' }),
  draw('bowline-2', { strands: [{ points: [...bowline.slice(0, 18), [262, 80]], end: true }], over: 'bab' }),
  draw('bowline-3', { strands: [{ points: bowline, end: true }], over: 'abbaabb' }),
  draw('clove-1', { strands: [{ points: [...clove.slice(0, 9), [250, 214], [180, 170], [90, 150]], end: true }], post, front: [[2, 3], [8, 10]], over: 'b' }),
  draw('clove-2', { strands: [{ points: [...clove.slice(0, 14), [540, 170]], end: true }], post, front: [[2, 3], [8, 9]], over: 'b' }),
  draw('clove-3', { strands: [{ points: clove, end: true }], post, front: [[2, 3], [8, 9], [14, 15]], over: 'ba' })
];
const infoFile = 'src/samples/pictures.json';
const info = JSON.parse(readFileSync(infoFile, 'utf8'));
for (const x of list) {
  info[x.name] = { w: x.w, h: x.h, lum: '', drawing: true };
  console.log(x.name, x.hits, 'crossings');
}
writeFileSync(infoFile, JSON.stringify(info, null, 1) + '\n');
