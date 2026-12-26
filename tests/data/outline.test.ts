import { describe, expect, it } from 'vitest';
import { apply, parseDeck, parseSlide, pictureRefs, publicText, setDirective, setMeta } from '~/engine/parse';
import { cleanSvg, notesToOutline, outlineFrom, readHtml } from '~/lib/importers';
import { fromMarkdown, toMarkdown } from '~/lib/markdown';
import { sceneHtml } from '~/player/player.js';
import { layoutSlide } from '~/engine/layout';
import library from '~/samples/harbor-library.md?raw';
import knots from '~/samples/knots.md?raw';
import trains from '~/samples/slower-trains.md?raw';
import { contents } from '../engine/contents';

describe('Notes', () => {
  it('starts a slide at every short heading, even with 1 short sentence under it', () => {
    const text = outlineFrom({ text: 'Moving the seed bank\n\nThe new room\nIt is dry.\n\nWhat it costs\nShelves are $2,400. Crates are $310.\n\nWhat we need\nCome on a Saturday.' });
    expect(parseDeck(text).slides.map((s) => text.slice(...s.titleRange!))).toEqual(['Moving the seed bank', 'The new room', 'What it costs', 'What we need'].map((t) => expect.stringContaining(t)));
  });

  it('finds the heading over short lines, and turns amounts into numbers with labels', () => {
    const notes = ['What did not', 'Water. The hose reaches 60 feet and the last bed is at 95. Two people carried buckets all July.', '', 'Harvest', 'Tomatoes 420 lb', 'Squash 310 lb', 'Beans 95 lb'];
    // The same notes with and without the blank line.
    for (const text of [notes.join('\n'), notes.filter(Boolean).join('\n')]) {
      const { slides } = parseDeck(outlineFrom({ text }));
      expect(slides.map((s) => s.title?.map((i) => i.text).join(''))).toEqual(['What did not', 'Harvest']);
      expect(slides[1]!.blocks).toHaveLength(1);
      const b = slides[1]!.blocks[0]!;
      expect(b.t === 'figures' && b.items.map((i) => [i.value, i.label].map((x) => x.map((r) => r.text).join('')))).toEqual([['420 lb', 'Tomatoes'], ['310 lb', 'Squash'], ['95 lb', 'Beans']]);
    }
    const names = parseDeck(outlineFrom({ text: 'We dug all day.\n\nWho helped\nMarta\nThe Lee family\nSam' })).slides;
    expect(names.map((s) => s.title?.[0]?.text)).toEqual([undefined, 'Who helped']);
    // Dates and lists of rooms are not amounts.
    expect(outlineFrom({ text: 'Dates\nMay 14\nJune 9' })).not.toContain('14: May');
  });
});

describe('Markdown', () => {
  const all = [trains, library, knots, ...Object.values(contents), '', '\n\n', '# No newline', 'Notes\nonly notes'];
  it('returns the same deck after export and import', async () => {
    for (const text of all) {
      const file = await toMarkdown(text, async (ref) => `data:image/webp;base64,${btoa(ref)}`);
      const back = fromMarkdown(file);
      expect(back.text).toBe(text);
      expect(back.pictures.map((p) => p.ref)).toEqual(pictureRefs(text));
      expect(parseDeck(back.text)).toEqual(parseDeck(text));
      expect(fromMarkdown(file.replace(/\n/g, '\r\n')).text).toBe(text);
    }
  });

  it('counts the sample decks as promised', () => {
    expect([trains, library, knots].map((t) => parseDeck(t).slides.length)).toEqual([16, 12, 10]);
    expect(parseDeck(trains).slides.flatMap((s) => s.blocks).filter((b) => b.t === 'table' && b.chart)).toHaveLength(2);
  });

  it('maps every visible word to its place in the source', () => {
    for (const text of [trains, library, knots]) {
      const walk = (v: unknown): void => {
        if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === 'object') {
          const o = v as { text?: string; from?: number };
          if (typeof o.text === 'string' && typeof o.from === 'number' && o.from >= 0) expect(text.slice(o.from, o.from + o.text.length)).toBe(o.text);
          Object.values(v).forEach(walk);
        }
      };
      walk(parseDeck(text).slides);
    }
  });

  it('sets and removes settings without touching the words', () => {
    const s = parseDeck(trains).slides[3]!;
    const pinned = apply(trains, setDirective(trains, s, 'layout', 'rail line'));
    expect(parseDeck(pinned).slides[3]!.pin).toBe('rail line');
    expect(apply(pinned, setDirective(pinned, parseDeck(pinned).slides[3]!, 'layout', null))).toBe(trains);
    const themed = apply(trains, setMeta(trains, { theme: 'atelier' }));
    expect(parseDeck(themed).meta.theme).toBe('atelier');
    expect(apply(themed, setMeta(themed, { theme: 'timetable' }))).toBe(trains);
    expect(parseDeck(apply('# Hi', setMeta('# Hi', { theme: 'cutout' }))).slides).toHaveLength(1);
  });

  it('keeps notes private however they are written', () => {
    const t = publicText('# A\n\nnotes:  \nsecret 1\n\n---\n\n```\nNotes\nin code\n```\n\nNOTES\nsecret 2\n```\nsecret 3\n---\n');
    expect(t).not.toContain('secret');
    expect(t).toContain('in code');
    expect(publicText(publicText(trains))).toBe(publicText(trains));
  });
});

const EVIL = [
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<a href="javascript:alert(1)">click</a>',
  '<a href=" java\nscript:alert(1)">click</a>',
  '<a href="data:text/html,<script>alert(1)</script>">click</a>',
  '<svg><script>alert(1)</script><a xlink:href="javascript:alert(1)">x</a></svg>',
  '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
  '<p onclick="alert(1)">hello <b onmouseover=alert(1)>bold</b></p>',
  '<style>*{background:url(javascript:alert(1))}</style>',
  '<math><mtext><script>alert(1)</script></mtext></math>',
  '<<script>script>alert(1)<</script>/script>',
  '&lt;script&gt;alert(1)&lt;/script&gt;',
  '<p>![x](javascript:alert(1))</p><p>[x](javascript:alert(1))</p>',
  '<h1>"><img src=x onerror=alert(1)></h1>'
];

/** What a browser would run: tags other than ours, handlers, script links. */
const runs = (html: string) => /<(?!\/?(?:div|span|svg|path|img|i|u|a|br)\b)[a-z!]/i.test(html) || /<[^>]*\s(?:on\w+|srcdoc|formaction)\s*=/i.test(html) || /(?:href|src|style)\s*=\s*["'][^"']*(?:javascript|vbscript|data:text)/i.test(html);

describe('pasted HTML, SVG, and links', () => {
  const show = (text: string) =>
    parseDeck(text)
      .slides.flatMap((s) => layoutSlide(text, s, parseDeck(text).meta, 1, {}, false).scenes)
      .map((s) => sceneHtml(s, { pic: () => 'blob:x', links: true }))
      .join('');

  it('lose every script', () => {
    for (const html of EVIL) {
      const outline = outlineFrom({ html: `<h1>Title</h1>${html}<ul><li>x</li></ul>`, text: '' });
      expect(runs(show(outline)), html).toBe(false);
      // The same words typed straight into the outline, as a shared deck could hold them.
      expect(runs(show(`# T\n\n${html}\n\n[a](${html.slice(9, 40)})`)), html).toBe(false);
    }
    expect(outlineFrom({ html: '<h1>A</h1><script>alert(1)</script><p>b</p>', text: '' })).not.toContain('alert');
  });

  it('cannot smuggle markup through a scene', () => {
    const bad = '"><script>alert(1)</script>';
    const html = sceneHtml(
      { w: 10, h: 10, bg: bad, setting: '', score: 0, bodySize: 1, items: [
        { t: 'rect', x: 0, y: 0, w: 1, h: 1, fill: bad },
        { t: 'path', x: 0, y: 0, w: 1, h: 1, d: bad, stroke: bad, dash: bad },
        { t: 'image', ref: bad, alt: bad, x: 0, y: 0, w: 1, h: 1, fx: 0, fy: 0, fit: 'cover', treat: { kind: 'color', dark: bad, light: bad, accent: bad } },
        { t: 'text', role: 'text', x: 0, y: 0, w: 1, h: 1, size: 24, lh: 1, track: 0, align: 'left', on: bad, lines: [{ x: 0, y: 0, w: 1, runs: [{ text: bad, face: bad, color: bad, x: 0, from: 0, href: 'javascript:alert(1)' }] }] }
      ] },
      { pic: () => bad, links: true }
    );
    expect(runs(html)).toBe(false);
  });

  it('keep only drawing in an SVG', () => {
    const svg = cleanSvg('<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><svg viewBox="0 0 9 9" onload="alert(1)"><script>alert(1)</script><foreignObject><body onload="x"><p>hi</p></body></foreignObject><path d="M0 0L9 9" onclick="x" style="background:url(http://a.b)" fill="url(#g)"/><use href="http://evil.example/x.svg#a"/><use xlink:href="#ok"/><image href="http://evil.example/a.png"/><rect fill="url(https://evil.example)" width="4"/><a href="javascript:alert(1)"><circle r="3"/></a><animate attributeName="href" to="javascript:alert(1)"/></svg>');
    expect(svg).toBe('<svg viewBox="0 0 9 9" xmlns="http://www.w3.org/2000/svg"><path d="M0 0L9 9" fill="url(#g)"/><use/><use href="#ok"/><rect width="4"/></svg>');
    expect(cleanSvg('<html><script>1</script></html>')).toBe('');
  });
});

describe('pasted notes', () => {
  it('reads a Google Docs paste', () => {
    const html = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><h1 dir="ltr"><span style="font-weight:400">Slow trains</span></h1><p dir="ltr"><span style="font-weight:400">We took 11 minutes off. </span><span style="font-weight:700">Then</span><span> people left.</span></p><ul><li dir="ltr"><p dir="ltr" role="presentation"><span>First</span></p></li><li dir="ltr"><p dir="ltr"><span>Second</span></p></li></ul><h2><span>Next part</span></h2><table><tr><td><p>Year</p></td><td><p>Riders</p></td></tr><tr><td><p>2024</p></td><td><p>10</p></td></tr></table></b>';
    expect(outlineFrom({ html, text: '' })).toBe('# Slow trains\n\nWe took 11 minutes off. **Then** people left.\n\n- First\n- Second\n\n---\n\n# Next part\n\n| Year | Riders |\n| --- | --- |\n| 2024 | 10 |');
  });

  it('reads a Word paste', () => {
    const html = '<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><style>p{}</style><!--[if gte mso 9]><xml>junk</xml><![endif]--></head><body><p class=MsoTitle>Report</p><p class=MsoNormal>All is well.<o:p></o:p></p><p class=MsoListParagraph><span style="mso-list:Ignore">·<span>&nbsp;&nbsp; </span></span>One</p><p class=MsoListParagraph><span>·<span>&nbsp; </span></span>Two</p></body></html>';
    expect(notesToOutline(readHtml(html))).toBe('# Report\n\nAll is well.\n\n- One\n- Two');
  });

  it('splits plain notes at headings and paragraphs, and keeps long ones in the notes', () => {
    const long = 'The fast train skipped 9 stations. ' + 'People who lived near them bought cars and never came back to the railway. '.repeat(5).trim();
    const out = outlineFrom({ text: `Why slow is better\n\nWe began in 2019.\n\nTHE PROBLEM\n\n${long}\n\nWhat to do:\n- Stop more\n- Run more` });
    const deck = parseDeck(out);
    expect(deck.slides.map((s) => s.title?.map((i) => i.text).join(''))).toEqual(['Why slow is better', 'The problem', 'What to do']);
    expect(deck.slides[1]!.notes).toBe(long);
    expect(deck.slides[1]!.blocks).toHaveLength(1);
  });

  it('leaves an outline alone', () => {
    expect(outlineFrom({ text: trains })).toBe(trains.trim());
  });
});

it('ends a slide’s notes at the next slide', () => {
  const t = '# A\n\nNotes\nsay this\n\n---\n\n# B';
  expect(parseSlide(t, 0, 20, 0).notes).toBe('say this');
  expect(parseDeck(t).slides[1]!.notes).toBe('');
});


it('sees a heading right above a pasted table, and a quote with its source', () => {
  const o = outlineFrom({ text: 'What we did\n\n1. First\n2. Second\n\nWhat it costs\nItem\tDollars\nCloth\t84\nSeed\t95\n\n"The garden does not care."\n- Marta Ruiz, founder\n' });
  expect(o).toContain('# What it costs\n\n| Item | Dollars |');
  expect(o).toContain('> The garden does not care.\n\n— Marta Ruiz, founder');
});
