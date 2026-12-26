import { useEffect, useRef } from 'react';
import { commit, desk, setEditor, setScroll } from '~/lib/desk';
import { saveSoon, setLoader, setRemote } from '~/lib/open';
import { pictureStore } from '~/lib/pictures';
import type { OutlineEvents } from './outline-editor';

/** The manuscript side. Until the editor has loaded, the text itself is shown. */
export function Outline({ events, first }: { events: OutlineEvents; first: string }) {
  const host = useRef<HTMLDivElement>(null);
  const on = useRef(events);
  on.current = events;
  useEffect(() => {
    let gone = false;
    let end = () => undefined as void;
    void (async () => {
      const [{ outlineExtensions, Remote, redraw }, { EditorState, Transaction }, { EditorView }] = await Promise.all([import('./outline-editor'), import('@codemirror/state'), import('@codemirror/view')]);
      if (gone || !host.current) return;
      const extensions = [
        outlineExtensions({
          try: (s) => on.current.try(s),
          keep: () => on.current.keep(),
          drop: () => on.current.drop(),
          present: () => on.current.present(),
          notes: (t) => on.current.notes(t),
          files: (f) => on.current.files(f)
        }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged && !u.transactions.some((t) => t.annotation(Remote))) saveSoon();
        })
      ];
      const fresh = (doc: string, at: number) => EditorState.create({ doc, selection: { anchor: Math.min(at, doc.length) }, extensions });
      host.current.replaceChildren();
      const view = new EditorView({ state: fresh(desk.get().text, desk.get().anchor), parent: host.current });
      setEditor(view);
      setScroll((pos) => view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 44 }) }));
      setLoader((text, at) => {
        view.setState(fresh(text, at));
        view.scrollDOM.scrollTop = 0;
      });
      setRemote((c) => view.dispatch({ changes: c, annotations: [Remote.of(true), Transaction.addToHistory.of(false)] }));
      const off = pictureStore.subscribe(() => view.dispatch({ effects: redraw.of(null) }));
      end = () => {
        off();
        setEditor(null);
        setScroll(null);
        setLoader(null);
        setRemote(null);
        view.destroy();
        commit({ focused: false });
      };
    })();
    return () => {
      gone = true;
      end();
    };
  }, []);
  return (
    <div ref={host} className='manuscript h-full min-h-0 overflow-hidden' suppressHydrationWarning>
      <pre className='h-full overflow-hidden py-5 pr-7 pl-[5.75rem] font-mono text-[0.875rem] leading-[1.65] whitespace-pre-wrap'>{first}</pre>
    </div>
  );
}
