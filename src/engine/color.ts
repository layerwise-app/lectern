type RGB = [number, number, number];

export function parseHex(hex: string): RGB {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.replace(/./g, '$&$&');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const isHex = (v: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);

const hex = (c: RGB) =>
  '#' +
  c
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0')
    )
    .join('');

const lin = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

export function luminance(color: string): number {
  const [r, g, b] = parseHex(color);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a);
  const y = parseHex(b);
  return hex([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * t) as RGB);
}

const cache = new Map<string, string>();

/** The closest shade of `fg` that reaches `ratio` against `bg`. */
export function readable(fg: string, bg: string, ratio = 4.5): string {
  const key = fg + bg + ratio;
  const hit = cache.get(key);
  if (hit) return hit;
  let out = fg;
  if (contrast(fg, bg) < ratio) {
    const pole =
      contrast('#000000', bg) > contrast('#ffffff', bg) ? '#000000' : '#ffffff';
    out = pole;
    for (let t = 0.04; t < 1; t += 0.04) {
      const c = mix(fg, pole, t);
      if (contrast(c, bg) >= ratio) {
        out = c;
        break;
      }
    }
  }
  cache.set(key, out);
  return out;
}
