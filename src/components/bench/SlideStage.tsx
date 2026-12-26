import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FORMATS } from '~/engine/layout';
import type { Block, Deck, Picture, Scene, Slide } from '~/engine/types';
import { desk, deckOf, edit, getEditor, wave } from '~/lib/desk';
import { pictureStore } from '~/lib/pictures';
import { glide } from '~/player/player.js';
import { htmlOf, labelOf, layOf, lookOf } from './scenes';

type Rect = { x: number; y: number; w: number; h: number };

/** Finds words on a drawn slide by their place in the outline, and back. */
class Finder {
  constructor(
    readonly root: HTMLElement,
    readonly shift: number
  ) {}
  spans() {
    return [...this.root.querySelectorAll<HTMLElement>('[data-f]')].map((el) => ({ el, from: Number(el.dataset.f) + this.shift, raw: Number(el.dataset.f), len: el.textContent!.length })).filter((s) => s.raw >= 0);
  }
  private box(el: HTMLElement, a: number, b: number): DOMRect | null {
    const node = el.firstChild;
    if (!node) return null;
    const r = document.createRange();
    r.setStart(node, a);
    r.setEnd(node, b);
    return r.getBoundingClientRect();
  }
  /** Where a cursor at this place in the outline stands on the slide. */
  caret(pos: number): Rect | null {
    let best: { el: HTMLElement; at: number; d: number } | null = null;
    for (const s of this.spans()) {
      const d = pos < s.from ? s.from - pos + 0.5 : pos > s.from + s.len ? pos - s.from - s.len : 0;
      const at = Math.max(0, Math.min(s.len, pos - s.from));
      if (!best || d < best.d || (d === best.d && at > 0 && best.at === 0)) best = { el: s.el, at, d };
    }
    if (!best || best.d > 6) return null;
    const len = best.el.textContent!.length;
    if (!len) return null;
    const r = best.at < len ? this.box(best.el, best.at, best.at + 1)! : this.box(best.el, len - 1, len)!;
    return { x: best.at < len ? r.left : r.right, y: r.top, w: 0, h: r.height };
  }
  range(a: number, b: number): Rect[] {
    const out: Rect[] = [];
    for (const s of this.spans()) {
      const i = Math.max(0, a - s.from);
      const j = Math.min(s.len, b - s.from);
      if (j <= i) continue;
      const r = this.box(s.el, i, j);
      if (r) out.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
    return out;
  }
  /** The place in the outline under the pointer, and how far off it was. */
  hit(x: number, y: number): { pos: number; off: number } | null {
    let best: { s: { el: HTMLElement; from: number; len: number }; d: number; r: DOMRect; dy: number; dx: number } | null = null;
    for (const s of this.spans()) {
      const r = s.el.getBoundingClientRect();
      const dy = Math.max(0, r.top - y, y - r.bottom);
      const dx = Math.max(0, r.left - x, x - r.right);
      const d = dy * 3 + dx;
      if (!best || d < best.d) best = { s, d, r, dx, dy };
    }
    if (!best) return null;
    let pos = best.s.from + best.s.len;
    for (let k = 0; k < best.s.len; k++) {
      const r = this.box(best.s.el, k, k + 1)!;
      if (x < r.left + r.width / 2) {
        pos = best.s.from + k;
        break;
      }
    }
    return { pos, off: Math.max(best.dx, best.dy) };
  }
}

const pictureAt = (s: Slide, pos: number): Picture | null => {
  const look = (b: Block): Picture | null => {
    if (b.t === 'picture') return pos >= b.from && pos <= b.to ? b : null;
    if (b.t === 'list') for (const i of b.items) if (i.pic && pos >= i.pic.from && pos <= i.pic.to) return i.pic;
    if (b.t === 'compare') for (const side of b.sides) for (const x of side.blocks) if (look(x)) return look(x);
    return null;
  };
  for (const b of s.blocks) {
    const p = look(b);
    if (p) return p;
  }
  return null;
};

const allPictures = (s: Slide): Picture[] => {
  const out: Picture[] = [];
  const walk = (b: Block) => {
    if (b.t === 'picture') out.push(b);
    else if (b.t === 'list') b.items.forEach((i) => i.pic && out.push(i.pic));
    else if (b.t === 'compare') b.sides.forEach((x) => x.blocks.forEach(walk));
  };
  s.blocks.forEach(walk);
  return out;
};

function setFocus(p: Picture, fx: number, fy: number) {
  const { text, anchor, head } = desk.get();
  const src = text.slice(p.from, p.to);
  const tag = `{focus ${Math.round(fx * 100)}% ${Math.round(fy * 100)}%}`;
  const m = /\{\s*focus[^}]*\}/.exec(src);
  const end = src.lastIndexOf(')') + 1;
  edit([m ? { from: p.from + m.index, to: p.from + m.index + m[0].length, insert: tag } : { from: p.from + end, to: p.from + end, insert: tag }], { anchor: Math.min(anchor, p.from + end), head: Math.min(head, p.from + end) });
}

/** Sizes the slide the server drew before the app itself has loaded. */
const FIT = `(function(){var s=document.currentScript.previousElementSibling,p=s.parentElement,w=s.offsetWidth,h=s.offsetHeight,k=Math.min(p.clientWidth/w,p.clientHeight/h);s.style.transform='scale('+k+')';s.style.left=(p.clientWidth-w*k)/2+'px';s.style.top=(p.clientHeight-h*k)/2+'px'})()`;

/** The slide being written: words can be changed right on it. */
export function SlideStage({ deck, text, first }: { deck: Deck; text: string; first?: string }) {
  const area = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const index = Math.min(desk.use((d) => d.slide), deck.slides.length - 1);
  const anchor = desk.use((d) => d.anchor);
  const head = desk.use((d) => d.head);
  const focused = desk.use((d) => d.focused);
  const trying = desk.use((d) => d.trying);
  const old = wave.use((w) => (w.old && w.at < 0 ? w.old : null));
  const version = pictureStore.use((p) => p.version);

  const slide = deck.slides[index]!;
  const meta = old ?? deck.meta;
  const laid = layOf(text, slide, meta, deck.slides.length);
  const scene: Scene = trying && trying.slide === index ? trying.options[trying.at]! : laid.scenes[0]!;
  const shift = laid.over ? 0 : slide.from - (trying ? slide.from : laid.at);
  const html = htmlOf(scene, labelOf(slide, deck.slides.length));
  const f = FORMATS[meta.format];
  const scale = size.w ? Math.min(size.w / f.w, size.h / f.h) : 0;
  const w = f.w * scale;
  const h = f.h * scale;

  useLayoutEffect(() => {
    const el = area.current!;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  const now = useRef<{ html: string; el: HTMLElement | null; slide: number; key: string; run: ReturnType<typeof glide> | null; shift: number }>({ html: '', el: null, slide: -1, key: '', run: null, shift: 0 });
  const [drawnAt, setDrawnAt] = useState(0);
  now.current.shift = shift;

  useLayoutEffect(() => {
    const n = now.current;
    const el = host.current;
    if (!el || !scale || n.html === html) return;
    n.run?.finish();
    n.run = null;
    const t = document.createElement('template');
    t.innerHTML = html;
    const next = t.content.firstElementChild as HTMLElement;
    const prev = n.el;
    const key = `${scene.setting}|${lookOf(meta)}`;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // The same words in another setting travel there; typing is instant.
    if (prev && n.slide === index && n.key !== key && !still && document.visibilityState === 'visible') {
      el.appendChild(next);
      n.run = glide(el, prev, next, { kind: 'dissolve', ms: 170, ease: 'linear', glide: 280 }, 1, scale);
      void n.run.done.then(() => setDrawnAt((v) => v + 1));
    } else {
      // A picture that is already on screen moves over, so it never blinks.
      if (prev)
        for (const img of next.querySelectorAll('img')) {
          const was = [...prev.querySelectorAll('img')].find((i) => i.getAttribute('src') === img.getAttribute('src'));
          if (was) {
            was.style.cssText = img.style.cssText;
            was.alt = img.alt;
            img.replaceWith(was);
          }
        }
      el.replaceChildren(next);
    }
    n.el = next;
    n.html = html;
    n.slide = index;
    n.key = key;
    setDrawnAt((v) => v + 1);
  }, [html, scale, index, scene.setting, meta]);

  // The cursor and the selection, mirrored from the outline.
  const [marks, setMarks] = useState<{ caret: Rect | null; sel: Rect[] }>({ caret: null, sel: [] });
  useLayoutEffect(() => {
    const el = now.current.el;
    const base = host.current?.getBoundingClientRect();
    if (!el || !base || !focused || !scale) return setMarks({ caret: null, sel: [] });
    const fnd = new Finder(el, now.current.shift);
    const rel = (r: Rect): Rect => ({ x: r.x - base.left, y: r.y - base.top, w: r.w, h: r.h });
    const sel = anchor === head ? [] : fnd.range(Math.min(anchor, head), Math.max(anchor, head)).map(rel);
    const c = fnd.caret(head);
    setMarks({ caret: c && !sel.length ? rel(c) : null, sel });
  }, [anchor, head, focused, drawnAt, scale, shift]);

  const drag = useRef<number | null>(null);
  const find = () => new Finder(now.current.el!, now.current.shift);
  const down = (e: PointerEvent) => {
    if (!now.current.el || e.button !== 0 || laid.over) {
      if (laid.over) getEditor()?.focus();
      return;
    }
    if ((e.target as HTMLElement).closest('[data-focus-point]')) return;
    e.preventDefault();
    const hit = find().hit(e.clientX, e.clientY);
    const pic = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.classList.contains('lx-i') && host.current!.contains(x)) as HTMLElement | undefined;
    if (pic && (!hit || hit.off > 4)) {
      const p = allPictures(slide).find((x) => x.ref === pic.dataset.ref);
      if (p) edit([], { anchor: p.from + 2 }, { focus: true });
      return;
    }
    if (!hit) {
      edit([], { anchor: slide.from + (/\S/.exec(text.slice(slide.from, slide.to))?.index ?? 0) }, { focus: true });
      return;
    }
    if (e.detail === 2) {
      const l = text.lastIndexOf('\n', hit.pos - 1) + 1;
      const word = /[\p{L}\p{N}’'-]/u;
      let a = hit.pos;
      let b = hit.pos;
      while (a > l && word.test(text[a - 1]!)) a--;
      while (b < text.length && word.test(text[b]!)) b++;
      edit([], { anchor: a, head: b }, { focus: true });
      return;
    }
    const from = e.shiftKey ? desk.get().anchor : hit.pos;
    drag.current = from;
    e.currentTarget.setPointerCapture(e.pointerId);
    edit([], { anchor: from, head: hit.pos }, { focus: true });
  };
  const move = (e: PointerEvent) => {
    if (drag.current === null || !now.current.el) return;
    const hit = find().hit(e.clientX, e.clientY);
    if (hit && hit.pos !== desk.get().head) edit([], { anchor: drag.current, head: hit.pos });
  };

  const pic = !laid.over && focused ? pictureAt(slide, head) : null;

  return (
    <div ref={area} className='absolute inset-0'>
      {!size.w && first && (
        <div className='absolute inset-0' suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `<div style="position:absolute;transform-origin:0 0;width:${f.w}px;height:${f.h}px">${first}</div><script>${FIT}</script>` }} />
      )}
      <div className='absolute' style={{ left: `calc(50% - ${w / 2}px)`, top: `calc(50% - ${h / 2}px)`, width: w, height: h, visibility: w ? undefined : 'hidden' }}>
        <div className='crop' aria-hidden='true' />
        <div className='absolute inset-0 cursor-text touch-manipulation overflow-hidden select-none' data-stage='' onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
          <div ref={host} className='absolute left-0 top-0 origin-top-left' style={{ width: f.w, height: f.h, transform: `scale(${scale || 1})` }} />
          {pic && <FocusPoint key={`${pic.ref}${pic.from}`} picture={pic} host={host} scale={scale} version={version + drawnAt} />}
          {marks.sel.map((r, i) => (
            <i key={i} className='slide-sel' style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />
          ))}
          {marks.caret && !pic && <i key={`${head}-${text.length}`} className='slide-caret' style={{ left: marks.caret.x - 1.5, top: marks.caret.y, height: marks.caret.h }} />}
        </div>
      </div>
    </div>
  );
}

/** The part of a picture that must stay in view, however it is cut. */
function FocusPoint({ picture, host, scale, version }: { picture: Picture; host: React.RefObject<HTMLDivElement | null>; scale: number; version: number }) {
  const [at, setAt] = useState({ x: picture.fx, y: picture.fy });
  const [box, setBox] = useState<CSSProperties | null>(null);
  const find = () => [...(host.current?.querySelectorAll<HTMLElement>('.lx-i') ?? [])].find((e) => e.dataset.ref === picture.ref);
  useEffect(() => {
    const el = find();
    const base = host.current?.getBoundingClientRect();
    if (!el || !base) return setBox(null);
    const r = el.getBoundingClientRect();
    setBox({ left: r.left - base.left, top: r.top - base.top, width: r.width, height: r.height });
  }, [scale, version]);
  useEffect(() => setAt({ x: picture.fx, y: picture.fy }), [picture.fx, picture.fy]);
  if (!box) return null;
  const show = (x: number, y: number) => {
    setAt({ x, y });
    const img = find()?.querySelector('img');
    if (img) img.style.objectPosition = `${x * 100}% ${y * 100}%`;
  };
  const place = (e: PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.parentElement!.getBoundingClientRect();
    show(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)));
  };
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[e.key];
    if (!step) return;
    e.preventDefault();
    setFocus(picture, Math.max(0, Math.min(1, at.x + step[0]!)), Math.max(0, Math.min(1, at.y + step[1]!)));
  };
  return (
    <div data-focus-point='' className='absolute border-2 border-accent' style={box}>
      <button
        type='button'
        aria-label={`Focus point, ${Math.round(at.x * 100)}% across, ${Math.round(at.y * 100)}% down. Arrow keys move it.`}
        className='absolute size-11 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full active:cursor-grabbing'
        style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
        onKeyDown={key}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && place(e)}
        onPointerUp={() => setFocus(picture, at.x, at.y)}
      >
        <span className='absolute inset-2.5 rounded-full border-2 border-white bg-accent shadow-[0_0_0_1px_#161615]' />
      </button>
    </div>
  );
}

