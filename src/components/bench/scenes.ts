import { themeById } from '~/engine/themes';
import { context, layoutCached } from '~/engine/layout';
import type { DeckMeta, Pictures, Scene, Slide } from '~/engine/types';
import { slideName } from '~/lib/clock';
import { pictureStore, pictureUrl, plainPicture } from '~/lib/pictures';
import { sceneHtml } from '~/player/player.js';

const drawn = new WeakMap<Scene, { key: string; html: string }>();

/** Markup of a scene, kept until 1 of its pictures changes. */
export function htmlOf(scene: Scene, label: string, small = false, links = false): string {
  const key = `${label}|${small}|${links}|${scene.items.map((i) => (i.t === 'image' ? (pictureUrl(i, small) ?? `-${plainPicture(i, small)?.url ?? ''}`) : '')).join('')}`;
  const hit = drawn.get(scene);
  if (hit?.key === key) return hit.html;
  const html = sceneHtml(scene, { pic: (i) => pictureUrl(i, small), plain: (i) => plainPicture(i, small), label, links });
  drawn.set(scene, { key, html });
  return html;
}

export const labelOf = (s: Slide, count: number) => `Slide ${s.index + 1} of ${count}: ${slideName(s)}`;

export const layOf = (text: string, s: Slide, meta: DeckMeta, count: number) => layoutCached(text, s, meta, count, pictureStore.get().infos);

/** The fonts a look needs, loaded before it is shown. */
export async function fontsFor(meta: DeckMeta, ms = 1500): Promise<void> {
  if (typeof document === 'undefined') return;
  const f = context(meta, 0, 1, {} as Pictures).f;
  const all = Promise.all([...new Set(Object.values(f))].map((id) => document.fonts.load(`40px '${id}'`).catch(() => [])));
  await Promise.race([all, new Promise((r) => setTimeout(r, ms))]);
}

export { lookOf } from '~/lib/desk';
export const motionOf = (m: DeckMeta) => themeById(m.theme).motion;
