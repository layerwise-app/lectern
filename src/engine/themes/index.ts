import type { FontSet, Theme } from '../types';
import { almanac } from './almanac';
import { atelier } from './atelier';
import { broadside } from './broadside';
import { cutout } from './cutout';
import { observatory } from './observatory';
import { timetable } from './timetable';

/** Order of the theme list. Add a theme file here to offer it. */
export const themes: Theme[] = [timetable, almanac, observatory, broadside, atelier, cutout];

export const themeById = (id: string): Theme => themes.find((t) => t.id === id) ?? timetable;

/** Fonts a person can choose instead of the theme's own. */
export const headingFonts: Record<string, { name: string; face: string; caps?: boolean }> = {
  archivo: { name: 'Archivo', face: 'archivo-700' },
  garamond: { name: 'EB Garamond', face: 'garamond-500d' },
  martian: { name: 'Martian Mono', face: 'martian-600' },
  gothic: { name: 'League Gothic', face: 'gothic-400' },
  bodoni: { name: 'Bodoni Moda', face: 'bodoni-400' },
  bricolage: { name: 'Bricolage Grotesque', face: 'bricolage-800' },
  instrument: { name: 'Instrument Sans', face: 'instrument-600' }
};

type TextFaces = Pick<FontSet, 'text' | 'bold' | 'italic'>;

export const textFonts: Record<string, { name: string } & TextFaces> = {
  archivo: { name: 'Archivo', text: 'archivo-400', bold: 'archivo-600', italic: 'archivo-400i' },
  garamond: { name: 'EB Garamond', text: 'garamond-400', bold: 'garamond-600', italic: 'garamond-400i' },
  martian: { name: 'Martian Mono', text: 'martian-300', bold: 'martian-600', italic: 'martian-300' },
  zilla: { name: 'Zilla Slab', text: 'zilla-500', bold: 'zilla-700', italic: 'zilla-500i' },
  jost: { name: 'Jost', text: 'jost-400', bold: 'jost-600', italic: 'jost-400i' },
  bricolage: { name: 'Bricolage Grotesque', text: 'bricolage-400', bold: 'bricolage-600', italic: 'bricolage-400' },
  instrument: { name: 'Instrument Sans', text: 'instrument-400', bold: 'instrument-600', italic: 'instrument-400i' }
};
