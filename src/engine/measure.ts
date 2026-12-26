import raw from './metrics.json';
import type { FaceId } from './types';

type RawFace = {
  name: string;
  asc: number;
  desc: number;
  cap: number;
  xh: number;
  chars: string;
  adv: number[];
  kern: Record<string, (string | number)[]>;
};

export type Face = {
  id: FaceId;
  /** Family name a person would see in another program. */
  name: string;
  asc: number;
  desc: number;
  cap: number;
  xh: number;
  adv: Map<string, number>;
  kern: Map<string, number>;
};

const faces = new Map<FaceId, Face>();

export const faceIds = Object.keys(raw);

export function face(id: FaceId): Face {
  let f = faces.get(id);
  if (!f) {
    const r = (raw as unknown as Record<string, RawFace>)[id];
    if (!r) throw new Error(`Unknown font face: ${id}`);
    const adv = new Map<string, number>();
    [...r.chars].forEach((c, i) => adv.set(c, r.adv[i]!));
    const kern = new Map<string, number>();
    for (const [a, list] of Object.entries(r.kern)) {
      for (let i = 0; i < list.length; i += 2) {
        for (const b of list[i + 1] as string) kern.set(a + b, list[i] as number);
      }
    }
    f = {
      id,
      name: r.name,
      asc: r.asc / 1000,
      desc: r.desc / 1000,
      cap: r.cap / 1000,
      xh: r.xh / 1000,
      adv,
      kern
    };
    faces.set(id, f);
  }
  return f;
}

const isWide = (c: string) => {
  const p = c.codePointAt(0)!;
  return (
    (p >= 0x1100 && p <= 0x115f) ||
    (p >= 0x2e80 && p <= 0xa4cf) ||
    (p >= 0xac00 && p <= 0xd7a3) ||
    (p >= 0xf900 && p <= 0xfaff) ||
    (p >= 0xfe30 && p <= 0xfe6f) ||
    (p >= 0xff00 && p <= 0xff60) ||
    p >= 0x1f000
  );
};
export { isWide };

/** Advance of one character, in thousandths of an em. */
export function advance(f: Face, c: string): number {
  const a = f.adv.get(c);
  if (a !== undefined) return a;
  if (/\p{M}|\u200d|\ufe0f/u.test(c)) return 0;
  // A fallback font draws it; allow for the widest likely shape.
  return isWide(c) ? 1050 : 760;
}

const cache = new Map<string, number>();

/** Width in em, kerning included. */
export function widthEm(text: string, id: FaceId): number {
  const key = id + '\n' + text;
  let w = cache.get(key);
  if (w === undefined) {
    const f = face(id);
    let sum = 0;
    let prev = '';
    for (const c of text) {
      sum += advance(f, c);
      if (prev) sum += f.kern.get(prev + c) ?? 0;
      prev = c;
    }
    w = sum / 1000;
    if (cache.size > 60000) cache.clear();
    cache.set(key, w);
  }
  return w;
}

export const covers = (id: FaceId, text: string) => {
  const f = face(id);
  for (const c of text) if (!f.adv.has(c)) return false;
  return true;
};
