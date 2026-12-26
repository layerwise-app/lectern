import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));

/**
 * Writes sw.js into the build with a list of every file the app needs, so
 * Lectern opens without a connection after the first visit.
 */
export function offline() {
  let root = '.';
  return {
    name: 'lectern-offline',
    apply: 'build',
    applyToEnvironment: (env) => env.name === 'client',
    configResolved(c) {
      root = c.root;
    },
    generateBundle(_, bundle) {
      const app = Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f)).map((f) => `/${f}`);
      const pub = join(root, 'public');
      const shipped = files(pub).map((f) => `/${relative(pub, f).replaceAll('\\', '/')}`).filter((f) => /^\/(fonts|photos|drawings)\/|^\/(logo\.svg|powered-by(-dark)?\.png)$/.test(f));
      const first = [...app, ...shipped.filter((f) => f.endsWith('.woff2') || f === '/logo.svg' || f.startsWith('/powered-by'))];
      const later = shipped.filter((f) => !first.includes(f));
      const hash = createHash('sha256').update(app.join());
      for (const f of shipped) hash.update(f + statSync(join(pub, f)).size);
      const template = readFileSync(join(root, 'scripts/sw.js'), 'utf8');
      hash.update(template);
      const source = template.replace("'__VERSION__'", JSON.stringify(hash.digest('hex').slice(0, 12))).replace("['__FIRST__']", JSON.stringify(first)).replace("['__LATER__']", JSON.stringify(later));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    }
  };
}
