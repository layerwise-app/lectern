import type { Scene } from '~/engine/types';
import { esc, sceneHtml } from '~/player/player.js';
import player from '~/player/player.js?raw';
import type { ExportPage } from './pdf';
import type { ImageItem, Studio } from './pictures';
import { toDataUrl } from './pptx';

/** What the exported file does once it is open. Runs after player.js. */
const START = `
const data = JSON.parse(document.getElementById('deck').textContent);
const css = document.createElement('style');
css.textContent = sceneCss;
document.head.append(css);
const pic = (i) => data.pictures[i.k];
const root = document.getElementById('room');
const count = document.getElementById('count');
const black = document.getElementById('black');
const stage = createStage(root, {
  w: data.w, h: data.h, motion: data.motion,
  reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
  html: (i) => sceneHtml(data.pages[i].scene, { pic, links: true, label: data.pages[i].label })
});
let at = Math.min(Math.max(0, (parseInt(location.hash.slice(1), 10) || 1) - 1), data.pages.length - 1);
let typed = '';
const show = (i, p) => {
  at = Math.min(Math.max(0, i), data.pages.length - 1);
  black.hidden = true;
  if (stage.index !== at) stage.go(at, p);
  count.textContent = at + 1 + ' / ' + data.pages.length;
  try { history.replaceState(null, '', '#' + (at + 1)); } catch {}
};
root.replaceChildren(stage.stage);
show(at, { instant: true });
document.fonts.ready.then(() => stage.refresh());
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (/^\\d$/.test(k)) { typed = (typed + k).slice(-3); return; }
  if (k === 'Enter' && typed) { show(Number(typed) - 1); typed = ''; return; }
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) black.hidden ? show(at + 1) : (black.hidden = true);
  else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) show(at - 1);
  else if (k === 'Home') show(0);
  else if (k === 'End') show(data.pages.length - 1);
  else if (k === 'b' || k === '.') black.hidden = !black.hidden;
  else if (k === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  else return;
  e.preventDefault();
});
let x0 = 0;
addEventListener('pointerdown', (e) => { x0 = e.clientX; });
addEventListener('pointerup', (e) => {
  if (e.target.closest('a, button')) return;
  const dx = e.clientX - x0;
  if (Math.abs(dx) > 40) show(at + (dx < 0 ? 1 : -1));
  else if (Math.abs(dx) < 10) show(at + (e.clientX < innerWidth / 3 ? -1 : 1));
});
document.getElementById('back').onclick = () => show(at - 1);
document.getElementById('next').onclick = () => show(at + 1);
let idle;
const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 2200); };
addEventListener('pointermove', wake); addEventListener('focusin', wake); wake();
`;

const base64 = async (text: string) => {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...d));
};

/** 1 file with everything in it: slides, fonts, pictures, and the player. */
export async function makeHtml(pages: ExportPage[], studio: Studio, o: { title: string; motion: unknown; faces: string[]; font: (id: string) => Promise<ArrayBuffer>; tick: (n: number) => void }): Promise<string> {
  const pictures: Record<string, string> = {};
  const fresh: { scene: Scene; label: string }[] = [];
  for (const [n, p] of pages.entries()) {
    const items = [];
    for (const i of p.scene.items) {
      if (i.t !== 'image') {
        items.push(i);
        continue;
      }
      const k = studio.keyOf(i as ImageItem);
      if (!pictures[k]) {
        const b = await studio.blobOf(i);
        if (b) pictures[k] = await toDataUrl(b);
      }
      items.push({ ...i, k });
    }
    fresh.push({ scene: { ...p.scene, items } as Scene, label: p.label });
    o.tick(n + 1);
  }
  const fonts: string[] = [];
  for (const id of o.faces) fonts.push(`@font-face{font-family:'${id}';src:url(${await toDataUrl(new Blob([await o.font(id)], { type: 'font/woff2' }))}) format('woff2')}`);
  const { w, h } = pages[0]!.scene;
  const data = JSON.stringify({ w, h, motion: o.motion, pages: fresh, pictures }).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ');
  // Only this script may run: whatever a deck says, it stays text.
  const script = `(() => {\n${player.replace(/^export /gm, '')}\n${START}})();`.replace(/<\/script/gi, '<\\/script');
  const plain = fresh
    .slice(0, 1)
    .map((p) => sceneHtml(p.scene, { pic: () => undefined, label: p.label }))
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${await base64(script)}'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
<meta name="generator" content="Lectern">
<title>${esc(o.title)}</title>
<style>
${fonts.join('\n')}
html,body{margin:0;height:100%;background:#0c0c0b;overflow:hidden;touch-action:none}
#room,#black{position:fixed;inset:0;user-select:none;-webkit-user-select:none}
#black{background:#000}
nav{position:fixed;right:16px;bottom:16px;display:flex;align-items:center;background:#161615;color:#fafaf7;border:1px solid #3a3a37;font:600 14px system-ui,sans-serif;transition:opacity .15s}
nav button{font:inherit;color:inherit;background:none;border:0;min-width:44px;min-height:40px;cursor:pointer}
nav button:hover{background:#3a3a37}
nav button:focus-visible{outline:2px solid #ff6b42}
.idle nav:not(:focus-within){opacity:0}
.idle{cursor:none}
</style>
</head>
<body>
<div id="room">${plain}</div>
<div id="black" hidden></div>
<nav aria-label="Slides"><button id="back" aria-label="Slide before">←</button><span id="count" role="status"></span><button id="next" aria-label="Next slide">→</button></nav>
<script type="application/json" id="deck">${data}</script>
<script>${script}</script>
</body>
</html>
`;
}
