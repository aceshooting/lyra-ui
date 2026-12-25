import { readFileSync } from 'node:fs';
import { register } from 'node:module';

/**
 * Preloaded into every Node process of a coverage run through `redirectOptions()`: the tests, the
 * package's command line programs and their child processes import the shipped `dist/`, and this
 * hands them the instrumented build with the same code plus source maps. The package root and the
 * instrumented directory travel in this module's own query string, so child processes inherit them.
 */
const { searchParams } = new URL(import.meta.url);
const base = searchParams.get('base');
const { name } = JSON.parse(readFileSync(new URL('package.json', base), 'utf8'));
register('./redirect-hooks.mjs', import.meta.url, {
  data: { from: new URL('dist/', base).href, to: searchParams.get('to'), scope: base, name },
});
