import { Dialog } from '~/components/ui/dialog';

const mac = () => typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent);

const groups = (m: boolean): { name: string; keys: [string, string][] }[] => {
  const mod = m ? '⌘' : 'Ctrl ';
  const alt = m ? '⌥' : 'Alt ';
  return [
    {
      name: 'Writing',
      keys: [
        ['Tab', 'Other settings of this slide'],
        ['Return', 'Keep the setting you see'],
        ['Esc', 'Go back to the setting before'],
        ['Esc, then Tab', 'Leave the outline'],
        [`${mod}Return`, 'New slide'],
        [`${mod}${alt}↑ ↓`, 'Slide before, slide after'],
        [`${mod}${alt}${m ? '⇧' : 'Shift '}↑ ↓`, 'Move this slide'],
        [`${mod}B  ${mod}I`, 'Bold, italic'],
        [`${mod}Z`, 'Undo anything, the look included'],
        [`${mod}${m ? '⇧' : 'Shift '}Return`, 'Present from this slide']
      ]
    },
    {
      name: 'Presenting',
      keys: [
        ['→ Space', 'Next slide. A clicker works too'],
        ['←', 'Slide before'],
        ['12 Return', 'Go to slide 12'],
        ['B', 'Black screen'],
        ['L', 'Spotlight that follows the pointer'],
        ['D', 'Draw on the slide. It goes when you do'],
        ['N', 'Notes along the bottom'],
        ['S', 'Speaker window'],
        ['F', 'Full screen'],
        ['Esc', 'End']
      ]
    }
  ];
};

export function Shortcuts({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title='Shortcuts' about='Press ? anywhere outside the outline to open this list.' className='sm:w-[min(52rem,calc(100vw-2rem))]'>
      <div className='grid gap-8 sm:grid-cols-2'>
        {groups(mac()).map((g) => (
          <section key={g.name}>
            <h3 className='tag mb-1 font-normal'>{g.name}</h3>
            <dl>
              {g.keys.map(([k, what]) => (
                <div key={k} className='flex items-baseline justify-between gap-4 border-t py-2 text-sm'>
                  <dt className='order-2 shrink-0 font-mono text-xs'>{k}</dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <section className='sm:col-span-2'>
          <h3 className='tag mb-1 font-normal'>What the outline understands</h3>
          <dl className='grid gap-x-8 sm:grid-cols-2'>
            {[
              ['---', 'New slide'],
              ['Notes', 'Everything after it is only for you'],
              ['# Title', 'Heading'],
              ['- point', 'List. “Lead: rest” sets the lead bold'],
              ['1. step', 'Steps'],
              ['42% of riders', 'A number and what it counts'],
              ['- 1911: Doors open', 'Timeline'],
              ['> words, then — name', 'Quote with its source'],
              ['| a | b |', 'Table, or a chart if it holds numbers'],
              ['### Left … ### Right', 'Comparison'],
              ['```js {2,4}', 'Code with lines 2 and 4 marked'],
              ['[time: 1:30]', 'Planned time for the slide']
            ].map(([k, what]) => (
              <div key={k} className='flex items-baseline justify-between gap-4 border-t py-2 text-sm'>
                <dt className='font-mono text-xs'>{k}</dt>
                <dd className='text-right'>{what}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Dialog>
  );
}
