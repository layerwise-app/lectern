import { defaultKeymap, history, historyKeymap, redo } from '@codemirror/commands';
import { Annotation, EditorSelection, EditorState, type Extension, type Range, StateEffect, StateField, Transaction } from '@codemirror/state';
import { Decoration, type DecorationSet, drawSelection, EditorView, gutter, GutterMarker, keymap, placeholder, ViewPlugin, type ViewUpdate, WidgetType } from '@codemirror/view';
import { layoutCached } from '~/engine/layout';
import { frontMatter, parseDeck, SEPARATOR } from '~/engine/parse';
import { addSlide, commit, desk, direct, goTo, moveSlide, slideAt } from '~/lib/desk';
import { inlineFrom, outlineFrom } from '~/lib/importers';
import { pictureStore } from '~/lib/pictures';
import { settingName } from './names';

const Direct = Annotation.define<boolean>();
/** Text that came from another tab or device. */
export const Remote = Annotation.define<boolean>();
/** Draws the margin again, for example when a picture's size is known. */
export const redraw = StateEffect.define<null>();

direct.spec = ({ undo }) => ({ annotations: [Direct.of(true), ...(undo ? [] : [Transaction.addToHistory.of(false)])], userEvent: 'input.button' });

const headEnd = (s: EditorState) => frontMatter(s.doc.sliceString(0, 1200)).end;

/* ---- Looks ---- */

class Nothing extends WidgetType {
  toDOM() {
    return document.createElement('div');
  }
}
class Dots extends WidgetType {
  toDOM() {
    const s = document.createElement('span');
    s.className = 'o-dim';
    s.textContent = '…';
    return s;
  }
}
const short = Decoration.replace({ widget: new Dots() });
const hidden = Decoration.replace({ widget: new Nothing(), block: true });

/** The settings on top of the file are changed by the bar, not by hand. */
const front = StateField.define<DecorationSet>({
  create: (s) => fold(s),
  update: (d, tr) => (tr.docChanged ? fold(tr.state) : d),
  provide: (f) => [EditorView.decorations.from(f), EditorView.atomicRanges.of((v) => v.state.field(f))]
});
const fold = (s: EditorState) => {
  const end = headEnd(s);
  return end > 1 ? Decoration.set(hidden.range(0, end - 1)) : Decoration.none;
};

const line = (cls: string) => Decoration.line({ class: cls });
const mark = (cls: string) => Decoration.mark({ class: cls });
const L = { title: line('o-title'), break: line('o-break'), note: line('o-note'), order: line('o-order'), code: line('o-code') };
const M = { dim: mark('o-dim'), b: mark('o-b'), i: mark('o-i') };

function dress(view: EditorView): DecorationSet {
  const out: Range<Decoration>[] = [];
  const doc = view.state.doc;
  const start = headEnd(view.state);
  let fence = '';
  let notes = false;
  const seen = (from: number, to: number) => view.visibleRanges.some((r) => from <= r.to && to >= r.from);
  for (let n = doc.lineAt(Math.min(start, doc.length)).number; n <= doc.lines; n++) {
    const l = doc.line(n);
    const t = l.text;
    const shown = seen(l.from, l.to);
    const add = (d: Decoration) => shown && out.push(d.range(l.from));
    const dim = (a: number, b: number, d = M.dim) => shown && b > a && out.push(d.range(l.from + a, l.from + b));
    if (fence) {
      add(L.code);
      if (t.startsWith(fence)) fence = '';
      continue;
    }
    const f = /^(```+|~~~+)/.exec(t);
    if (f && !notes) {
      fence = f[1]!;
      add(L.code);
      dim(0, t.length);
      continue;
    }
    if (SEPARATOR.test(t)) {
      notes = false;
      add(L.break);
      continue;
    }
    if (/^notes:?\s*$/i.test(t)) {
      notes = true;
      add(L.note);
      dim(0, t.length);
      continue;
    }
    if (notes) {
      add(L.note);
      continue;
    }
    if (/^\[(?:layout|time|chart|table)\b[^\]]*\]\s*$/i.test(t)) {
      add(L.order);
      continue;
    }
    if (!shown) continue;
    const h = /^#{1,6}\s+/.exec(t);
    if (h) {
      if (h[0].trim().length < 3) add(L.title);
      dim(0, h[0].length);
    } else {
      const b = /^(\s*(?:[-*+]|\d{1,3}[.)])|>)\s/.exec(t);
      if (b) dim(0, b[0].length);
    }
    for (const m of t.matchAll(/(\*\*|__)(\S(?:.*?\S)?)\1/g)) {
      dim(m.index, m.index + 2);
      dim(m.index + 2, m.index + m[0].length - 2, M.b);
      dim(m.index + m[0].length - 2, m.index + m[0].length);
    }
    for (const m of t.matchAll(/(?<![*\w])\*([^*\s](?:[^*]*[^*\s])?)\*(?![*\w])/g)) dim(m.index, m.index + m[0].length, M.i);
    for (const m of t.matchAll(/(!?\[)([^\]]*)(\]\([^)]*\)(?:\{[^}]*\})?)/g)) {
      dim(m.index, m.index + m[1]!.length);
      dim(m.index + m[1]!.length + m[2]!.length, m.index + m[0].length);
    }
    // The name of a picture from a file is a long code; its first letters do.
    for (const m of t.matchAll(/pic:[0-9a-f]{4}([0-9a-f]{28})/g)) if (shown) out.push(short.range(l.from + m.index + 8, l.from + m.index + 36));
    for (const m of t.matchAll(/\|/g)) dim(m.index, m.index + 1);
  }
  return Decoration.set(out, true);
}

const only = (d: DecorationSet) => d.update({ filter: (_a, _b, v) => v === short });

const dressing = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    codes: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = dress(view);
      this.codes = only(this.decorations);
    }
    update(u: ViewUpdate) {
      if (!u.docChanged && !u.viewportChanged) return;
      this.decorations = dress(u.view);
      this.codes = only(this.decorations);
    }
  },
  {
    decorations: (p) => p.decorations,
    provide: (p) => EditorView.atomicRanges.of((v) => v.plugin(p)?.codes ?? Decoration.none)
  }
);

/* ---- The margin: slide numbers and the setting each slide got ---- */

class SlideMark extends GutterMarker {
  constructor(
    readonly n: number,
    readonly name: string,
    readonly here: boolean,
    readonly over: boolean
  ) {
    super();
  }
  override eq(o: SlideMark) {
    return o.n === this.n && o.name === this.name && o.here === this.here && o.over === this.over;
  }
  override toDOM() {
    const el = document.createElement('div');
    el.className = 'mark-no';
    if (this.here) el.dataset.here = '';
    if (this.over) el.dataset.over = '';
    el.appendChild(document.createTextNode(String(this.n)));
    const s = document.createElement('small');
    s.textContent = this.name;
    el.appendChild(s);
    el.title = this.over ? `Slide ${this.n} holds too much for 1 slide` : `Slide ${this.n}`;
    return el;
  }
}

const margin = gutter({
  class: 'cm-margin',
  renderEmptyElements: false,
  lineMarker(view, l) {
    const text = desk.get().text.length === view.state.doc.length ? desk.get().text : view.state.doc.toString();
    const deck = parseDeck(text);
    const k = slideAt(deck, l.from);
    const s = deck.slides[k]!;
    const head = /\S/.exec(text.slice(s.from, s.to));
    const at = head ? s.from + head.index : s.from;
    if (l.from !== view.state.doc.lineAt(Math.min(at, view.state.doc.length)).from) return null;
    const laid = layoutCached(text, s, deck.meta, deck.slides.length, pictureStore.get().infos);
    return new SlideMark(k + 1, laid.over ? `runs to ${laid.scenes.length}` : settingName(laid.scenes[0]!.setting), slideAt(deck, view.state.selection.main.head) === k, laid.over);
  },
  lineMarkerChange: (u) => u.docChanged || u.selectionSet || u.transactions.some((t) => t.effects.some((e) => e.is(redraw))),
  domEventHandlers: {
    mousedown(view, l) {
      goTo(slideAt(parseDeck(view.state.doc.toString()), l.from), true);
      return true;
    }
  }
});

/* ---- Keys ---- */

const wrap = (m: string) => (view: EditorView) => {
  const n = m.length;
  view.dispatch(
    view.state.changeByRange((r) => {
      const s = view.state;
      if (s.sliceDoc(r.from - n, r.from) === m && s.sliceDoc(r.to, r.to + n) === m)
        return {
          changes: [
            { from: r.from - n, to: r.from },
            { from: r.to, to: r.to + n }
          ],
          range: EditorSelection.range(r.from - n, r.to - n)
        };
      return {
        changes: [
          { from: r.from, insert: m },
          { from: r.to, insert: m }
        ],
        range: EditorSelection.range(r.from + n, r.to + n)
      };
    })
  );
  return true;
};

/** Return carries a list on; a second Return ends it. */
const carry = (view: EditorView) => {
  const r = view.state.selection.main;
  if (!r.empty) return false;
  const l = view.state.doc.lineAt(r.head);
  const m = /^(\s*)(?:([-*+])|(\d{1,3})([.)]))(\s+)/.exec(l.text);
  if (!m || r.head < l.from + m[0].length) return false;
  if (!l.text.slice(m[0].length).trim()) {
    view.dispatch({ changes: { from: l.from, to: l.to }, userEvent: 'input' });
    return true;
  }
  const insert = `\n${m[1]}${m[2] ?? Number(m[3]) + 1 + m[4]!}${m[5]}`;
  view.dispatch({ changes: { from: r.head, insert }, selection: { anchor: r.head + insert.length }, userEvent: 'input', scrollIntoView: true });
  return true;
};

export type OutlineEvents = {
  try: (step: 1 | -1) => void;
  keep: () => boolean;
  drop: () => boolean;
  present: () => void;
  notes: (outline: string) => void;
  files: (files: File[]) => void;
};

/**
 * The editor guesses the height of lines it has not drawn yet. After a long
 * paste into a short deck the guess can put the pane far below the text, so
 * it looks again once the real heights are known.
 */
const stayOnText = EditorView.updateListener.of((u) => {
  if (!u.docChanged || Math.abs(u.state.doc.length - u.startState.doc.length) < 400) return;
  const { view } = u;
  let calm = 0;
  let frames = 30;
  const look = () => {
    if (!view.dom.isConnected) return;
    const box = view.scrollDOM;
    if (box.scrollTop + box.clientHeight > view.contentDOM.offsetHeight + 4 && box.scrollTop > 0) {
      box.scrollTop = Math.max(0, view.contentDOM.offsetHeight - box.clientHeight);
      view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: 'nearest', yMargin: 44 }) });
      calm = 0;
    } else calm++;
    if (calm < 5 && --frames) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});

/** Escape lets the next Tab leave the outline, as the shortcut list says. */
let leaving = false;

export function outlineExtensions(on: OutlineEvents): Extension[] {
  return [
    history({ newGroupDelay: 450 }),
    drawSelection(),
    EditorView.lineWrapping,
    stayOnText,
    front,
    dressing,
    margin,
    placeholder('# Start with a title'),
    EditorState.changeFilter.of((tr) => (tr.annotation(Direct) || tr.annotation(Remote) || !headEnd(tr.startState) ? true : [0, headEnd(tr.startState) - 1])),
    EditorState.transactionFilter.of((tr) => {
      const sel = tr.selection ?? (tr.docChanged ? tr.newSelection : null);
      if (!sel) return tr;
      const end = frontMatter(tr.newDoc.sliceString(0, 1200)).end;
      if (!end || (sel.main.from >= end && sel.main.to >= end)) return tr;
      return [tr, { selection: EditorSelection.single(Math.max(end, sel.main.anchor), Math.max(end, sel.main.head)), sequential: true }];
    }),
    EditorView.contentAttributes.of({ 'aria-label': 'Outline', spellcheck: 'true', autocapitalize: 'sentences', autocorrect: 'on' }),
    keymap.of([
      { key: 'Tab', run: () => !leaving && (on.try(1), true), shift: () => !leaving && (on.try(-1), true) },
      { key: 'Enter', run: (v) => on.keep() || carry(v) },
      { key: 'Escape', run: () => (on.drop() ? true : ((leaving = true), true)) },
      { key: 'Mod-Enter', run: () => (addSlide(), true) },
      { key: 'Mod-Shift-Enter', run: () => (on.present(), true) },
      { key: 'Mod-b', run: wrap('**') },
      { key: 'Mod-i', run: wrap('*') },
      { key: 'Mod-Alt-ArrowUp', run: () => (goTo(desk.get().slide - 1), true), shift: () => (moveSlide(desk.get().slide, desk.get().slide - 1), true) },
      { key: 'Mod-Alt-ArrowDown', run: () => (goTo(desk.get().slide + 1), true), shift: () => (moveSlide(desk.get().slide, desk.get().slide + 1), true) },
      { key: 'Mod-Shift-z', run: redo },
      ...historyKeymap,
      ...defaultKeymap
    ]),
    EditorView.domEventHandlers({
      paste(e, view) {
        const data = e.clipboardData;
        if (!data) return false;
        const files = [...data.files].filter((f) => f.type.startsWith('image/'));
        const text = data.getData('text/plain');
        const html = data.getData('text/html');
        if (files.length && !text) {
          e.preventDefault();
          on.files(files);
          return true;
        }
        const lines = text.split(/\n/).filter((l) => l.trim()).length;
        const cut = /^-{3,}\s*$/m.test(text);
        if (lines >= 6 && !cut) {
          const outline = outlineFrom({ html, text });
          if (/^-{3,}\s*$/m.test(outline)) {
            e.preventDefault();
            on.notes(outline);
            return true;
          }
        }
        if (html && !cut) {
          const insert = lines > 1 ? outlineFrom({ html, text }).trim() : inlineFrom(html);
          if (!insert) return false;
          e.preventDefault();
          const r = view.state.selection.main;
          view.dispatch({ changes: { from: r.from, to: r.to, insert }, selection: { anchor: r.from + insert.length }, userEvent: 'input.paste', scrollIntoView: true });
          return true;
        }
        return false;
      },
      drop(e, view) {
        const files = [...(e.dataTransfer?.files ?? [])].filter((f) => f.type.startsWith('image/'));
        if (!files.length) return false;
        e.preventDefault();
        const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
        if (pos !== null) view.dispatch({ selection: { anchor: pos } });
        on.files(files);
        return true;
      },
      blur() {
        leaving = false;
        return false;
      }
    }),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) leaving = false;
      if (!u.docChanged && !u.selectionSet && !u.focusChanged) return;
      const text = u.docChanged ? u.state.doc.toString() : desk.get().text;
      const { anchor, head } = u.state.selection.main;
      const slide = slideAt(parseDeck(text), head);
      const t = desk.get().trying;
      commit({ text, anchor, head, slide, focused: u.view.hasFocus, ...(t && (u.docChanged || t.slide !== slide) ? { trying: null } : {}) });
    })
  ];
}
