import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** `NODE_OPTIONS` that send imports of `<root>/dist/` to the instrumented `build` directory. */
export function redirectOptions(root, build, inherited = process.env.NODE_OPTIONS) {
  const preload = new URL('./redirect.mjs', import.meta.url);
  preload.searchParams.set('base', pathToFileURL(`${resolve(root)}/`).href);
  preload.searchParams.set('to', pathToFileURL(`${resolve(build)}/`).href);
  return [inherited, `--import=${preload.href}`].filter(Boolean).join(' ');
}

/**
 * Gives the instrumented build its own package scope: the shipped manifest's name, exports and
 * subpath imports, with every `./dist/` target inside the instrumented directory. A `#` import made
 * by an instrumented module and a self-reference the redirect routes here then load the
 * instrumented copy rather than the shipped `dist/`.
 */
export async function writeInstrumentedScope(root, build) {
  const manifest = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  const directory = resolve(build).split(/[\\/]/u).at(-1);
  const targets = JSON.stringify({ exports: manifest.exports, imports: manifest.imports })
    .replaceAll('"./dist/', `"./${directory}/`);
  await writeFile(resolve(dirname(resolve(build)), 'package.json'), `${JSON.stringify({
    name: manifest.name, private: true, type: manifest.type, ...JSON.parse(targets),
  }, null, 2)}\n`);
}
