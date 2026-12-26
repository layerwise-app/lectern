import type { Pictures } from '~/engine/types';
import library from '~/samples/harbor-library.md?raw';
import knots from '~/samples/knots.md?raw';
import infos from '~/samples/pictures.json';
import trains from '~/samples/slower-trains.md?raw';

/** Decks that every new browser starts with. The first one is open on the landing page. */
export const samples: { id: string; text: string; folder: string }[] = [
  { id: 'sample-trains', text: trains, folder: '' },
  { id: 'sample-library', text: library, folder: '' },
  { id: 'sample-knots', text: knots, folder: '' }
];

/** Pictures that ship with Lectern. */
export const samplePictures = infos as unknown as Pictures;

export const sampleById = (id: string) => samples.find((s) => s.id === id);
