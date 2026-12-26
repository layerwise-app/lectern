import { pictureRefs } from '~/engine/parse';

/*
 * A deck is its text, so a Markdown file is that text plus the pictures at
 * the end, as ordinary link definitions:
 *
 *   [pic:3f2a…]: data:image/webp;base64,…
 */

const DEFINITION = /^\[pic:([\w./-]{1,64})\]: (data:image\/(?:png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/=]+)$/;

export async function toMarkdown(text: string, dataUrl: (ref: string) => Promise<string | null>): Promise<string> {
  const lines: string[] = [];
  for (const ref of pictureRefs(text)) {
    const url = await dataUrl(ref);
    if (url) lines.push(`[pic:${ref}]: ${url}`);
  }
  return lines.length ? `${text}\n\n${lines.join('\n')}\n` : text;
}

export function fromMarkdown(file: string): { text: string; pictures: { ref: string; url: string }[] } {
  const clean = file.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  const lines = clean.split('\n');
  const pictures: { ref: string; url: string }[] = [];
  let end = lines.length;
  if (lines[end - 1] === '') end--;
  while (end > 0) {
    const m = DEFINITION.exec(lines[end - 1]!);
    if (!m) break;
    pictures.unshift({ ref: m[1]!, url: m[2]! });
    end--;
  }
  if (!pictures.length) return { text: clean, pictures };
  // toMarkdown adds 1 empty line before the pictures.
  if (lines[end - 1] === '') end--;
  return { text: lines.slice(0, end).join('\n'), pictures };
}

export const fileName = (title: string) => title.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 60) || 'deck';
