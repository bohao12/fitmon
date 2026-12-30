/*
 * Makes the files GitHub Pages publishes out of phone/:  node site.mjs <folder> <version>   (.github/workflows/pages.yml)
 *  - the page asks for its scripts and styles as app.js?v=<version>, so a phone never runs a mix of this version
 *    and the last one from its own cache;
 *  - sw.js gets the version and the SHA-256 of every file it keeps, so a copy that isn't this version's is refused.
 */
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const PHONE = fileURLToPath(new URL('./phone/', import.meta.url));

// read(name) -> the file's bytes. Returns the files that differ from phone/: { 'index.html', 'sw.js' }.
export function buildSite(read, version, { stamp = true } = {}) {
  let html = read('index.html');
  if (stamp) html = Buffer.from(html.toString('utf8').replace(/((?:<script src|<link rel="stylesheet" href)="[^":?]+)"/g, `$1?v=${version}"`));
  const sw = read('sw.js').toString('utf8');
  const files = Function('return ' + /const FILES = (\[[\s\S]*?\]);/.exec(sw)[1])();
  const hashes = Object.fromEntries(files.map(f => [f, createHash('sha256').update(f === './' ? html : read(f)).digest('hex')]));
  const out = sw.replace('__VERSION__', () => version).replace('const HASHES = {};', () => 'const HASHES = ' + JSON.stringify(hashes) + ';');
  if (!out.includes(`VERSION = '${version}'`) || !out.includes(JSON.stringify(hashes))) throw new Error('sw.js has no place for the version or the hashes');
  return { 'index.html': html, 'sw.js': Buffer.from(out) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [dir, version] = process.argv.slice(2);
  if (!dir || !/^\w+$/.test(version || '')) { console.error('node site.mjs <folder> <version>'); process.exit(1); }
  cpSync(PHONE, dir, { recursive: true, filter: src => relative(PHONE, src).split(/[\\/]/)[0] !== 'test' });
  const made = buildSite(f => readFileSync(join(PHONE, f)), version);
  for (const f in made) writeFileSync(join(dir, f), made[f]);
  console.log('Built ' + dir + ', version ' + version);
}
