/*
 * Draws scenes as HTML and moves between them. The app, shared links, and the
 * exported HTML file all run this one file, so it has no imports.
 */

/** @param {unknown} s */
export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const LINK = /^(?:https?:\/\/|mailto:)[^\s<>"'`\\]+$/i;
const COLOR = /^#[0-9a-f]{3,8}$/i;
/** @param {string | undefined} c */
const col = (c) => (c && COLOR.test(c) ? c : 'none');
/** @param {number} v */
const px = (v) => `${Math.round(v * 100) / 100}px`;

/** @param {string} hex */
const isPale = (hex) => {
  const n = parseInt(col(hex).slice(1, 7), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 140;
};

/**
 * A picture whose treatment is still being made: its tones, in the theme's 2 colors.
 * @param {any} it
 * @param {string} url
 * @param {boolean} contain
 */
function plainHtml(it, url, contain) {
  const flip = contain && isPale(it.treat.dark);
  const blend = flip ? 'filter:grayscale(1) invert(1);mix-blend-mode:screen' : 'filter:grayscale(1);mix-blend-mode:multiply';
  const img = `<img alt="${esc(it.alt)}" src="${esc(url)}" draggable="false" style="object-fit:${contain ? 'contain' : 'cover'};object-position:${it.fx * 100}% ${it.fy * 100}%;${blend}">`;
  // The dark ink replaces black; for drawings the page itself is the paper.
  return contain || it.treat.kind === 'mono' ? img : `${img}<b style="background:${col(it.treat.dark)};mix-blend-mode:lighten"></b>`;
}

/**
 * One slide as markup. Every value from a deck is escaped or checked here.
 * @param {import('../engine/types').Scene} scene
 * @param {{ pic: (item: any) => string | undefined, plain?: (item: any) => { url: string, key: string, toned: boolean } | undefined, links?: boolean, label?: string }} o
 */
export function sceneHtml(scene, o) {
  let out = `<div class="lx-scene" role="group" aria-roledescription="slide" aria-label="${esc(o.label ?? 'Slide')}" style="width:${scene.w}px;height:${scene.h}px;background:${col(scene.bg)}">`;
  scene.items.forEach((it, n) => {
    if (it.t === 'rect') {
      out += `<div class="lx-b" data-n="${n}" style="left:${px(it.x)};top:${px(it.y)};width:${px(it.w)};height:${px(it.h)};background:${col(it.fill)}"></div>`;
    } else if (it.t === 'path') {
      out += `<svg class="lx-b" aria-hidden="true" data-n="${n}" style="left:${px(it.x)};top:${px(it.y)};width:${px(Math.max(1, it.w))};height:${px(Math.max(1, it.h))}"><path d="${esc(it.d.replace(/[^MLHVACZmlhvacz0-9 .,-]/g, ''))}" fill="${col(it.fill)}" stroke="${col(it.stroke)}" stroke-width="${Number(it.sw ?? 0)}" ${it.dash ? `stroke-dasharray="${esc(it.dash)}"` : ''}/></svg>`;
    } else if (it.t === 'image') {
      const url = o.pic(it);
      const clip = it.clip ? `clip-path:polygon(${it.clip.map((p) => `${(p[0] * 100).toFixed(2)}% ${(p[1] * 100).toFixed(2)}%`).join(',')});` : '';
      const wait = url ? undefined : o.plain?.(it);
      const contain = it.fit === 'contain';
      out += `<div class="lx-b lx-i" data-n="${n}" data-ref="${esc(it.ref)}"${wait ? ` data-wait="${esc(wait.key)}"` : ''} style="left:${px(it.x)};top:${px(it.y)};width:${px(it.w)};height:${px(it.h)};${clip}${url || contain || wait?.toned ? '' : wait ? `isolation:isolate;background:${it.treat.kind === 'mono' ? '#fff' : col(it.treat.light)};` : `background:${col(it.treat.dark)}33;`}">`;
      const ready = url ?? (wait?.toned ? wait.url : undefined);
      out += ready
        ? `<img alt="${esc(it.alt)}" src="${esc(ready)}" draggable="false" style="object-fit:${it.fit === 'contain' ? 'contain' : 'cover'};object-position:${it.fx * 100}% ${it.fy * 100}%">`
        : wait
          ? plainHtml(it, wait.url, contain)
          : `<span class="lx-sr">${esc(it.alt)}</span>`;
      if (it.shade && it.shade.alpha > 0) out += `<i style="background:${col(it.shade.color)};opacity:${Number(it.shade.alpha)}"></i>`;
      out += '</div>';
    } else {
      const first = it.lines.find((l) => l.runs.length)?.runs[0];
      const face = first?.face ?? 'instrument-400';
      const color = first?.color ?? '#000000';
      const aria = it.role === 'title' ? ' role="heading" aria-level="2"' : it.role === 'furniture' ? ' aria-hidden="true"' : '';
      out += `<div class="lx-t lx-${it.role}"${aria} data-n="${n}" style="font-size:${px(it.size)};line-height:${px(it.size)};letter-spacing:${it.track.toFixed(4)}em;color:${col(color)};font-family:'${esc(face)}',sans-serif">`;
      it.lines.forEach((l) => {
        out += `<div class="lx-l" style="left:${px(l.x)};top:${px(l.y - it.size * 0.8)}">`;
        l.runs.forEach((r) => {
          const st = (r.face !== face ? `font-family:'${esc(r.face)}',sans-serif;` : '') + (r.color !== color ? `color:${col(r.color)};` : '');
          const attrs = `data-f="${Number(r.from)}"${st ? ` style="${st}"` : ''}`;
          out +=
            r.href && LINK.test(r.href)
              ? o.links
                ? `<a ${attrs} href="${esc(r.href)}" target="_blank" rel="noopener noreferrer nofollow">${esc(r.text)}</a>`
                : `<u ${attrs}>${esc(r.text)}</u>`
              : `<span ${attrs}>${esc(r.text)}</span>`;
        });
        out += '</div>';
      });
      out += '</div>';
    }
  });
  return out + '</div>';
}

/** Rules every host of a scene needs. */
export const sceneCss = `
.lx-stage{position:relative;overflow:hidden}
.lx-scene{position:absolute;left:0;top:0;overflow:hidden;transform-origin:0 0;contain:strict;font-kerning:normal;font-synthesis:none;text-align:left;font-weight:400;font-style:normal;text-transform:none;-webkit-font-smoothing:antialiased}
.lx-scene>*{position:absolute}
.lx-scene svg{overflow:visible;display:block}
.lx-scene .lx-t{left:0;top:0;width:0;height:0}
.lx-l{position:absolute;white-space:pre;width:max-content}
.lx-l a,.lx-l u{color:inherit;text-decoration:underline;text-decoration-thickness:.06em;text-underline-offset:.16em}
.lx-i{overflow:hidden}
.lx-i img{position:absolute;inset:0;width:100%;height:100%;max-width:none;display:block}
.lx-i i,.lx-i b{position:absolute;inset:0}
.lx-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.lx-fly{position:absolute;left:0;top:0;white-space:pre;transform-origin:0 0;will-change:transform,opacity;pointer-events:none;font-kerning:normal}
`;

const COMMON = new Set(
  'about after again also always because been before being between both could does each even every from have here into just like made make many more most much must only other over same should some such than that their them then there these they thing this those through under very want were what when where which while will with without would your'.split(
    ' '
  )
);

/** @param {string} s */
const keyOf = (s) => {
  const t = s.toLowerCase().replace(/^[^\p{L}\p{N}$€£+-]+|[^\p{L}\p{N}%+]+$/gu, '');
  if (/\d/.test(t)) return t.length > 1 || /^\d$/.test(t) ? t : '';
  return t.length >= 4 && !COMMON.has(t) ? t : '';
};

/** The roles whose words carry a slide. */
const BIG = ['lx-title', 'lx-figure'];

/**
 * Words, numbers, and pictures that 2 slides share, largest first.
 * @param {HTMLElement} a
 * @param {HTMLElement} b
 */
function shared(a, b) {
  /** @param {HTMLElement} root */
  const words = (root) => {
    /** @type {Map<string, { el: HTMLElement, size: number, big: boolean, line: string }>} */
    const m = new Map();
    root.querySelectorAll('.lx-t:not(.lx-furniture):not(.lx-code)').forEach((t) => {
      const size = parseFloat(/** @type {HTMLElement} */ (t).style.fontSize);
      const big = BIG.some((c) => t.classList.contains(c));
      const line = (t.textContent ?? '').trim().toLowerCase();
      t.querySelectorAll('[data-f]').forEach((el) => {
        const k = keyOf(el.textContent ?? '');
        const old = m.get(k);
        if (k && (!old || old.size < size)) m.set(k, { el: /** @type {HTMLElement} */ (el), size, big, line });
      });
    });
    return m;
  };
  const wa = words(a);
  const wb = words(b);
  const pairs = [];
  for (const [k, x] of wa) {
    const y = wb.get(k);
    // A word both slides only mention in passing stays where it is. It
    // travels when 1 of them sets it large, or when the whole text is the same.
    if (y && (x.big || y.big || x.line === y.line)) pairs.push({ from: x, to: y });
  }
  pairs.sort((p, q) => q.from.size + q.to.size - p.from.size - p.to.size);
  const pics = [];
  const seen = new Set();
  for (const x of /** @type {NodeListOf<HTMLElement>} */ (a.querySelectorAll('.lx-i'))) {
    const ref = x.dataset.ref ?? '';
    const y = [...b.querySelectorAll('.lx-i')].find((e) => /** @type {HTMLElement} */ (e).dataset.ref === ref);
    if (y && !seen.has(ref)) pics.push({ from: x, to: /** @type {HTMLElement} */ (y) });
    seen.add(ref);
  }
  return { words: pairs.slice(0, 16), pics: pics.slice(0, 4) };
}

/**
 * Moves from one drawn slide to the next. Returns a handle that can finish at once.
 * @param {HTMLElement} stage scaled box that holds both scenes
 * @param {HTMLElement} a
 * @param {HTMLElement} b
 * @param {{ kind: string, ms: number, ease: string, glide: number }} motion
 * @param {number} dir
 * @param {number} scale
 */
export function glide(stage, a, b, motion, dir, scale) {
  /** @type {Animation[]} */
  const runs = [];
  /** @type {HTMLElement[]} */
  const temps = [];
  /** @type {HTMLElement[]} */
  const hidden = [];
  const { ms, ease } = motion;
  const box = stage.getBoundingClientRect();
  /** @param {Element} el */
  const at = (el) => {
    const r = el.getBoundingClientRect();
    return { x: (r.left - box.left) / scale, y: (r.top - box.top) / scale, w: r.width / scale, h: r.height / scale };
  };
  const common = shared(a, b);

  // Read every place first, then write, so the browser lays out only once.
  const moves = common.words.map((p) => {
    const sa = getComputedStyle(p.from.el);
    const sb = getComputedStyle(p.to.el);
    return { p, ra: at(p.from.el), rb: at(p.to.el), same: sa.fontFamily === sb.fontFamily && sa.color === sb.color, sa: { f: sa.fontFamily, c: sa.color, l: sa.letterSpacing }, sb: { f: sb.fontFamily, c: sb.color, l: sb.letterSpacing } };
  });
  const picMoves = common.pics.map((p) => ({ p, ra: at(p.from), rb: at(p.to) }));

  const layer = document.createElement('div');
  layer.style.cssText = `position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:hidden`;
  layer.setAttribute('aria-hidden', 'true');
  temps.push(layer);

  const slow = { duration: motion.glide, easing: 'cubic-bezier(.45,.05,.15,1)', fill: /** @type {const} */ ('both') };
  for (const { p, ra, rb } of picMoves) {
    const flat = document.createElement('div');
    const src = p.to.cloneNode(true);
    flat.appendChild(src);
    /** @type {HTMLElement} */ (src).style.cssText += ';left:0;top:0;width:100%;height:100%';
    flat.style.cssText = `position:absolute;will-change:transform,width,height;contain:strict;left:0;top:0;width:${rb.w}px;height:${rb.h}px`;
    const shade = /** @type {HTMLElement | null} */ (flat.querySelector('i'));
    layer.appendChild(flat);
    hidden.push(p.from, p.to);
    runs.push(
      flat.animate(
        [
          { transform: `translate(${ra.x}px,${ra.y}px)`, width: `${ra.w}px`, height: `${ra.h}px` },
          { transform: `translate(${rb.x}px,${rb.y}px)`, width: `${rb.w}px`, height: `${rb.h}px` }
        ],
        slow
      )
    );
    if (shade) runs.push(shade.animate([{ opacity: 0 }, { opacity: shade.style.opacity }], slow));
  }
  for (const m of moves) {
    const { p, ra, rb } = m;
    /** @param {'from' | 'to'} side */
    const make = (side) => {
      const s = document.createElement('span');
      s.className = 'lx-fly';
      s.textContent = p[side].el.textContent;
      const st = side === 'from' ? m.sa : m.sb;
      s.style.cssText = `font-family:${st.f};color:${st.c};letter-spacing:${st.l};font-size:${p[side].size}px;line-height:${p[side].size}px`;
      layer.appendChild(s);
      return s;
    };
    hidden.push(p.from.el, p.to.el);
    const k = p.from.size / p.to.size;
    // Inline boxes are as tall as the font, so tops line up with line height 1.
    const end = `translate(${rb.x}px,${rb.y + (rb.h - p.to.size) / 2}px)`;
    const start = `translate(${ra.x}px,${ra.y + (ra.h - p.from.size) / 2}px)`;
    const to = make('to');
    runs.push(to.animate([{ transform: `${start} scale(${k})` }, { transform: `${end} scale(1)` }], slow));
    if (!m.same) {
      const from = make('from');
      runs.push(from.animate([{ transform: `${start} scale(1)` }, { transform: `${end} scale(${1 / k})` }], slow));
      runs.push(from.animate([{ opacity: 1 }, { opacity: 0, offset: 0.55 }, { opacity: 0 }], slow));
      runs.push(to.animate([{ opacity: 0 }, { opacity: 1, offset: 0.55 }, { opacity: 1 }], slow));
    }
  }
  for (const el of hidden) el.style.visibility = 'hidden';
  stage.appendChild(layer);

  const o = { duration: ms, easing: ease, fill: /** @type {const} */ ('both') };
  const W = 100 * dir;
  a.style.zIndex = '0';
  b.style.zIndex = '1';
  layer.style.zIndex = '2';
  const base = `scale(1)`;
  switch (motion.kind) {
    case 'push':
      runs.push(a.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-W}%)` }], o), b.animate([{ transform: `translateX(${W}%)` }, { transform: 'translateX(0)' }], o));
      break;
    case 'roll':
      runs.push(a.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-W * 0.4}%)` }], o), b.animate([{ transform: `translateY(${W}%)` }, { transform: 'translateY(0)' }], o));
      break;
    case 'scan':
      runs.push(b.animate([{ clipPath: dir > 0 ? 'inset(0 100% 0 0)' : 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], o));
      break;
    case 'curtain':
      runs.push(b.animate([{ clipPath: 'inset(50% 0 50% 0)' }, { clipPath: 'inset(0 0 0 0)' }], o), a.animate([{ transform: base }, { transform: 'scale(1.03)' }], o));
      break;
    case 'pieces': {
      runs.push(b.animate([{ opacity: 0 }, { opacity: 1 }], { ...o, duration: 160, easing: 'linear' }));
      const parts = /** @type {HTMLElement[]} */ ([...b.children]).filter((e) => !hidden.includes(e));
      const step = Math.min(34, 260 / Math.max(1, parts.length));
      if (parts.length <= 60)
        parts.forEach((el, i) => {
          const side = i % 3;
          const off = side === 0 ? `translate(${-W * 0.9}px,0)` : side === 1 ? `translate(0,90px)` : `translate(${W * 0.9}px,0)`;
          runs.push(el.animate([{ transform: off, opacity: 0 }, { opacity: 1, offset: 0.4 }, { transform: 'translate(0,0)', opacity: 1 }], { ...o, delay: i * step }));
        });
      break;
    }
    default:
      runs.push(b.animate([{ opacity: 0 }, { opacity: 1 }], o));
  }

  let over = false;
  const finish = () => {
    if (over) return;
    over = true;
    for (const r of runs) r.cancel();
    for (const t of temps) t.remove();
    for (const el of hidden) el.style.visibility = '';
    a.remove();
    b.style.zIndex = '';
  };
  const done = Promise.all(runs.map((r) => r.finished.catch(() => undefined))).then(finish);
  return { finish, done, count: moves.length + picMoves.length };
}

/**
 * A place that shows 1 slide at a time and moves to others.
 * @param {HTMLElement} root element that the slide should fill
 * @param {{ w: number, h: number, html: (i: number) => string, motion: any, reduced?: boolean }} o
 */
export function createStage(root, o) {
  const stage = document.createElement('div');
  stage.className = 'lx-stage';
  const inner = document.createElement('div');
  inner.style.cssText = `position:absolute;left:0;top:0;width:${o.w}px;height:${o.h}px;transform-origin:0 0`;
  stage.appendChild(inner);
  root.appendChild(stage);
  let scale = 1;
  const fit = () => {
    const w = root.clientWidth;
    const h = root.clientHeight;
    scale = Math.min(w / o.w, h / o.h) || 1;
    stage.style.width = `${o.w * scale}px`;
    stage.style.height = `${o.h * scale}px`;
    stage.style.position = 'absolute';
    stage.style.left = `${(w - o.w * scale) / 2}px`;
    stage.style.top = `${(h - o.h * scale) / 2}px`;
    inner.style.transform = `scale(${scale})`;
  };
  const ro = new ResizeObserver(fit);
  ro.observe(root);
  fit();
  /** @type {HTMLElement | null} */
  let el = null;
  let index = -1;
  /** @type {{ finish: () => void, done: Promise<void>, count: number } | null} */
  let run = null;
  /** @param {number} i */
  const draw = (i) => {
    const t = document.createElement('template');
    t.innerHTML = o.html(i);
    return /** @type {HTMLElement} */ (t.content.firstElementChild);
  };
  return {
    stage,
    inner,
    get index() {
      return index;
    },
    get scale() {
      return scale;
    },
    /** @param {number} i @param {{ instant?: boolean }} [p] */
    go(i, p = {}) {
      run?.finish();
      run = null;
      const next = draw(i);
      const prev = el;
      const dir = i >= index ? 1 : -1;
      inner.appendChild(next);
      if (prev && i !== index && !p.instant && !o.reduced) {
        run = glide(inner, prev, next, o.motion, dir, scale);
      } else prev?.remove();
      el = next;
      index = i;
      return run ? run.done : Promise.resolve();
    },
    /** Draws the current slide again, for example when a picture arrives. */
    refresh() {
      if (run || index < 0) return;
      const next = draw(index);
      el?.replaceWith(next);
      el = next;
    },
    /** @param {any} motion */
    set(motion) {
      Object.assign(o, motion);
    },
    destroy() {
      run?.finish();
      ro.disconnect();
      stage.remove();
    }
  };
}
