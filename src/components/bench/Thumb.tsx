import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FORMATS } from '~/engine/layout';
import type { DeckMeta, Slide } from '~/engine/types';
import { wave } from '~/lib/desk';
import { pictureStore } from '~/lib/pictures';
import { htmlOf, labelOf, layOf, lookOf } from './scenes';

let watcher: IntersectionObserver | null = null;
const near = new WeakMap<Element, (v: boolean) => void>();
const watch = (el: Element, fn: (v: boolean) => void) => {
  watcher ??= new IntersectionObserver((es) => es.forEach((e) => near.get(e.target)?.(e.isIntersecting)), { rootMargin: '300px 500px' });
  near.set(el, fn);
  watcher.observe(el);
  return () => {
    watcher!.unobserve(el);
    near.delete(el);
  };
};

type Props = {
  text: string;
  slide: Slide;
  meta: DeckMeta;
  count: number;
  width: number;
  /** Slides in the first screen are drawn at once; the rest when they are near. */
  eager?: boolean;
  /** Follows the wave when the deck's look changes. */
  waves?: boolean;
};

const same = (a: Props, b: Props) => a.width === b.width && a.count === b.count && a.eager === b.eager && lookOf(a.meta) === lookOf(b.meta) && a.meta.title === b.meta.title && a.slide.index === b.slide.index && a.text.slice(a.slide.from, a.slide.to) === b.text.slice(b.slide.from, b.slide.to);

/** 1 slide, small. */
export const Thumb = memo(function Thumb({ text, slide, meta, count, width, eager, waves }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(!!eager);
  const old = wave.use((w) => (waves && w.old && slide.index > w.at ? w.old : null));
  const running = wave.use((w) => !!w.old);
  pictureStore.use((p) => p.version);
  useEffect(() => (box.current && !eager ? watch(box.current, setSeen) : undefined), [eager]);
  const use = old ?? meta;
  const f = FORMATS[meta.format];
  const height = (width * f.h) / f.w;
  const scene = seen ? layOf(text, slide, use, count).scenes[0]! : null;
  const html = scene ? htmlOf(scene, labelOf(slide, count), true) : '';
  const scale = scene ? Math.min(width / scene.w, height / scene.h) : 1;
  const host = useRef<HTMLDivElement>(null);
  const shown = useRef('');
  const look = lookOf(use);
  const lastLook = useRef(look);

  useLayoutEffect(() => {
    const el = host.current;
    if (!el || shown.current === html) return;
    const turned = running && lastLook.current !== look && el.firstElementChild && html;
    lastLook.current = look;
    shown.current = html;
    const next = document.createElement('div');
    next.innerHTML = html;
    next.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px;overflow:hidden`;
    const s = next.firstElementChild as HTMLElement | null;
    if (s && scene) s.style.transform = `translate(${(width - scene.w * scale) / 2}px,${(height - scene.h * scale) / 2}px) scale(${scale})`;
    if (turned && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const gone = [...el.children];
      next.className = 'wipe';
      next.addEventListener('animationend', () => gone.forEach((g) => g.remove()), { once: true });
      el.appendChild(next);
    } else el.replaceChildren(next);
  }, [html, width, height, scale, scene, look, running]);

  // The server draws the first slides, so the page is whole before any script.
  const [first] = useState(() => (eager && scene ? html : ''));
  return (
    <div ref={box} className='relative overflow-hidden bg-card' style={{ width, height }}>
      <div ref={host} className='absolute inset-0' suppressHydrationWarning {...(first ? { dangerouslySetInnerHTML: { __html: `<div style="transform:scale(${scale});transform-origin:0 0">${first}</div>` } } : {})} />
    </div>
  );
}, same);
