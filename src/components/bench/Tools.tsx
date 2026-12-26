import { useEffect, useState } from 'react';
import { Choice } from '~/components/ui/choice';
import { Menu, MenuItem, MenuRule } from '~/components/ui/menu';
import { apply, parseDeck, parseTime, setDirective } from '~/engine/parse';
import { splitText } from '~/engine/layout';
import type { ChartKind, Deck } from '~/engine/types';
import { clock, planned } from '~/lib/clock';
import { addBlocks, addSlide, deleteSlide, desk, duplicateSlide, edit, goTo, moveSlide, startOf } from '~/lib/desk';
import { limits } from '~/lib/limits';
import { pictureStore } from '~/lib/pictures';
import { settingName } from './names';
import { layOf } from './scenes';

const tool = 'inline-flex min-h-8 items-center gap-1.5 px-2 text-sm font-semibold hover:bg-foreground/8 max-sm:min-h-10';

/** Starting points for each kind of block; the first words are selected. */
const BLOCKS: { name: string; about: string; md: string; pick: string }[] = [
  { name: 'List', about: 'Points, set as columns when they are even', md: '- First point\n- Second point\n- Third point', pick: 'First point' },
  { name: 'Number', about: 'A figure and what it counts', md: '42% of the people you asked', pick: '42% of the people you asked' },
  { name: 'Chart', about: 'A small table, drawn', md: '| Year | Visits |\n| --- | --- |\n| 2023 | 120 |\n| 2024 | 180 |\n| 2025 | 240 |', pick: 'Year' },
  { name: 'Table', about: 'Rows and columns, not drawn', md: '[table]\n| Name | Role |\n| --- | --- |\n| Ada | Lead |\n| Ben | Design |', pick: 'Name' },
  { name: 'Quote', about: 'Someone’s words and their name', md: '> What they said\n\n— Who said it', pick: 'What they said' },
  { name: 'Timeline', about: 'Dates and what happened', md: '- 2023: First idea\n- 2024: First version\n- 2025: Open to everyone', pick: 'First idea' },
  { name: 'Steps', about: 'In order, numbered', md: '1. First step\n2. Second step\n3. Third step', pick: 'First step' },
  { name: 'Comparison', about: '2 sides, next to each other', md: '### Before\n\n- How it was\n\n### After\n\n- How it is', pick: 'Before' },
  { name: 'Code', about: 'With the lines that matter marked', md: '```js {2}\nconst train = next(platform);\nawait train.stop();\nboard(train);\n```', pick: 'const train = next(platform);' }
];

export function Tools({ deck, text, onPicture, onTry, big }: { deck: Deck; text: string; onPicture: () => void; onTry: () => void; big?: boolean }) {
  const at = Math.min(
    desk.use((d) => d.slide),
    deck.slides.length - 1
  );
  const trying = desk.use((d) => d.trying);
  pictureStore.use((p) => p.version);
  const s = deck.slides[at]!;
  const laid = layOf(text, s, deck.meta, deck.slides.length);
  const scene = trying?.slide === at ? trying.options[trying.at]! : laid.scenes[0]!;
  const n = deck.slides.length;
  const pin = () => edit(setDirective(text, s, 'layout', s.pin ? null : scene.setting));
  void big;
  return (
    <div className='flex min-h-11 items-center gap-1 px-4 max-sm:no-bar max-sm:overflow-x-auto max-sm:px-2 sm:flex-wrap'>
      <span className='flex items-center max-sm:order-first'>
        <button type='button' aria-label='Slide before' disabled={at === 0} onClick={() => goTo(at - 1)} className={`${tool} disabled:opacity-35`}>
          ←
        </button>
        <span className='min-w-14 text-center font-mono text-xs whitespace-nowrap'>
          {at + 1} / {n}
        </span>
        <button type='button' aria-label='Slide after' disabled={at === n - 1} onClick={() => goTo(at + 1)} className={`${tool} disabled:opacity-35`}>
          →
        </button>
      </span>
      {!laid.over && (
        <span className='flex items-center border-l pl-1'>
          <button type='button' onClick={onTry} className={tool} title='Other settings of the same words'>
            <span className='max-w-44 truncate'>{settingName(scene.setting)}</span>
            <span className='key font-normal text-muted-foreground max-sm:hidden'>Tab</span>
          </button>
          <button type='button' onClick={pin} aria-pressed={!!s.pin} className={`${tool} ${s.pin ? 'text-accent' : 'font-normal text-muted-foreground'}`} title={s.pin ? 'This setting stays when the words change' : 'Keep this setting when the words change'}>
            {s.pin ? 'Pinned' : 'Pin'}
          </button>
        </span>
      )}
      <ChartKinds deck={deck} text={text} at={at} />
      <span className='flex items-center sm:ml-auto'>
        <Time deck={deck} text={text} at={at} />
        <Menu trigger={<button type='button' className={tool}>Insert</button>} className='w-72'>
          <MenuItem onSelect={() => addSlide()} keys='⌘ Return'>
            Slide
          </MenuItem>
          <MenuItem onSelect={onPicture} about='JPEG, PNG, WebP, or SVG up to 10 MB'>
            Picture
          </MenuItem>
          <MenuRule />
          {BLOCKS.map((b) => (
            <MenuItem key={b.name} about={b.about} onSelect={() => setTimeout(() => addBlocks(b.md, [b.md.indexOf(b.pick), b.md.indexOf(b.pick) + b.pick.length]))}>
              {b.name}
            </MenuItem>
          ))}
        </Menu>
        <Menu trigger={<button type='button' className={tool}>Slide</button>}>
          <MenuItem onSelect={() => moveSlide(at, at - 1)} disabled={at === 0}>
            Move up
          </MenuItem>
          <MenuItem onSelect={() => moveSlide(at, at + 1)} disabled={at === n - 1}>
            Move down
          </MenuItem>
          <MenuItem onSelect={() => duplicateSlide(at)}>Duplicate</MenuItem>
          <MenuRule />
          <MenuItem onSelect={() => deleteSlide(at)} disabled={n === 1} danger>
            Delete
          </MenuItem>
        </Menu>
      </span>
    </div>
  );
}

function ChartKinds({ deck, text, at }: { deck: Deck; text: string; at: number }) {
  const s = deck.slides[at]!;
  const table = s.blocks.find((b) => b.t === 'table');
  if (!table || table.t !== 'table' || !table.numeric.some(Boolean)) return null;
  return (
    <span className='border-l pl-3 sm:ml-2'>
      <Choice<ChartKind | 'table'> label='How the table is drawn' value={table.chart ?? 'table'} onChange={(v) => edit(setDirective(text, s, 'chart', v))} options={[{ value: 'bar', name: 'Bar' }, { value: 'line', name: 'Line' }, { value: 'share', name: 'Share' }, { value: 'dots', name: 'Dots' }, { value: 'table', name: 'Table' }]} />
    </span>
  );
}

/** Planned time of the slide, as m:ss. */
function Time({ deck, text, at }: { deck: Deck; text: string; at: number }) {
  const s = deck.slides[at]!;
  const own = clock(planned(deck)[at]!);
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [at]);
  const save = () => {
    if (draft === null) return;
    const v = draft.trim();
    const sec = v ? parseTime(/^\d+$/.test(v) ? `${v}:00` : v) : null;
    if (!v) edit(setDirective(text, s, 'time', null));
    else if (sec && clock(sec) !== own) edit(setDirective(text, s, 'time', clock(sec)));
    setDraft(null);
  };
  return (
    <label className='flex items-center gap-1.5 px-2 text-sm max-sm:hidden' title='Planned time for this slide'>
      <span className='text-muted-foreground'>Plan</span>
      <input
        aria-label='Planned time for this slide, minutes and seconds'
        value={draft ?? own}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className={`h-7 w-12 border-b bg-transparent text-center font-mono text-xs hover:border-foreground ${s.seconds === null ? 'text-muted-foreground' : ''}`}
      />
    </label>
  );
}

/** What needs a person's eye on this slide, and the 1 click that helps. */
export function Notice({ deck, text }: { deck: Deck; text: string }) {
  const at = Math.min(
    desk.use((d) => d.slide),
    deck.slides.length - 1
  );
  pictureStore.use((p) => p.version);
  const s = deck.slides[at]!;
  const laid = layOf(text, s, deck.meta, deck.slides.length);
  const plain = s.blocks.some((b) => b.t === 'picture' && !b.alt.trim());
  const line = 'flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-accent bg-background px-6 py-2 text-sm';
  if (laid.over) {
    const split = () => {
      const { infos } = pictureStore.get();
      const parts = splitText(text, s, deck.meta, deck.slides.length, infos);
      const orders = [s.pin && `[layout: ${s.pin}]`, s.seconds && `[time: ${clock(s.seconds / parts.length)}]`].filter(Boolean).slice(1);
      const notes = s.notesFrom >= 0 ? `\n\n${text.slice(s.notesFrom, s.to).trim()}` : '';
      const insert = `\n${[...orders, ''].join('\n')}${parts.map((p, i) => p.trim() + (i === 0 ? notes : '')).join('\n\n---\n\n')}\n`;
      const change = { from: s.from, to: s.to, insert: insert + (s.to < text.length ? '\n' : '') };
      const next = apply(text, [change]);
      edit([change], { anchor: startOf(next, parseDeck(next).slides[at]!) });
    };
    return (
      <p className={line} role='status'>
        <span>
          <b>Too long for 1 slide.</b> At a size a room can read, it runs on to {laid.scenes.length}.
        </span>
        <button type='button' onClick={split} className='font-semibold text-accent underline underline-offset-4'>
          Split into {laid.scenes.length} slides
        </button>
      </p>
    );
  }
  if (deck.slides.length > limits.slidesPerDeck)
    return (
      <p className={line} role='status'>
        This deck has {deck.slides.length} slides. The limit is {limits.slidesPerDeck}, so your account cannot save it until some are removed.
      </p>
    );
  if (laid.pinFailed)
    return (
      <p className={line} role='status'>
        <span>These words no longer fit the pinned setting, so another is used.</span>
        <button type='button' onClick={() => edit(setDirective(text, s, 'layout', null))} className='font-semibold text-accent underline underline-offset-4'>
          Unpin
        </button>
      </p>
    );
  if (plain)
    return (
      <p className={line} role='status'>
        <span>This picture has no description. People who cannot see it will miss it.</span>
        <button
          type='button'
          onClick={() => {
            const p = s.blocks.find((b) => b.t === 'picture' && !b.alt.trim())!;
            edit([], { anchor: p.from + 2 }, { focus: true });
          }}
          className='font-semibold text-accent underline underline-offset-4'
        >
          Describe it
        </button>
      </p>
    );
  return null;
}
