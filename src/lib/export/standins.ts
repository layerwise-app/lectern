import type { FaceId, Line } from '~/engine/types';
import widths from './standins.json';

/**
 * PowerPoint files cannot carry fonts, and programs such as Quick Look print
 * every font they miss in Times, whatever the file says about its kind. So the
 * file names a font of the same kind that every Mac and Windows computer has,
 * and the type is fitted to that font's own widths.
 */
export type Standin = { font: string; kind: 'sans' | 'serif' | 'mono'; panose: string; pitchFamily: number; bold: boolean; italic: boolean };

const KINDS: [RegExp, Pick<Standin, 'font' | 'kind' | 'panose' | 'pitchFamily'>][] = [
  [/^(?:martian|dmmono)/, { font: 'Courier New', kind: 'mono', panose: '02070309020205020404', pitchFamily: 49 }],
  [/^(?:garamond|zilla)/, { font: 'Georgia', kind: 'serif', panose: '02040502050405020303', pitchFamily: 18 }],
  [/^bodoni/, { font: 'Times New Roman', kind: 'serif', panose: '02020603050405020304', pitchFamily: 18 }],
  [/^gothic/, { font: 'Impact', kind: 'sans', panose: '020B0806030902050204', pitchFamily: 34 }]
];
const SANS = { font: 'Arial', kind: 'sans', panose: '020B0604020202020204', pitchFamily: 34 } as const;

export function standin(id: FaceId): Standin {
  const kind = KINDS.find(([re]) => re.test(id))?.[1] ?? SANS;
  const weight = Number(/-(\d+)/.exec(id)?.[1] ?? 400);
  return { ...kind, bold: weight >= 600 && kind.font !== 'Impact', italic: id.endsWith('i') };
}

/** What a font tag says about each stand-in, for programs that do read it. */
export const standinKinds = [...KINDS.map(([, k]) => k), SANS];

const tables = new Map<string, Map<string, number>>();
function table(name: string): Map<string, number> {
  let t = tables.get(name);
  if (!t) {
    const raw = (widths as Record<string, { chars: string; adv: number[] }>)[name]!;
    t = new Map([...raw.chars].map((c, i) => [c, raw.adv[i]!]));
    tables.set(name, t);
  }
  return t;
}

/** Width of a set line in its stand-in, at 1 px, with 1 em of `track` between letters. */
export function standinWidth(line: Line, track: number): number {
  let w = 0;
  for (const r of line.runs) {
    const s = standin(r.face);
    const t = table(s.font + (s.bold ? ' bold' : s.italic ? ' italic' : ''));
    for (const c of r.text) w += (t.get(c) ?? (c.codePointAt(0)! > 0x2e7f ? 1050 : 700)) / 1000 + track;
  }
  return w;
}

/**
 * The size at which lines keep their measure. Some programs leave out letter
 * spacing, so lines that are set tight have to fit without it as well.
 */
export function fitStandin(lines: Line[], size: number, track: number, room: number): number {
  const need = Math.max(...lines.map((l) => standinWidth(l, Math.max(0, track)))) * size;
  return need <= room ? size : Math.floor(((size * room) / need) * 20) / 20;
}
