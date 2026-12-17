import assert from 'node:assert/strict';
import { readEnglishDefaults } from './lib/message-catalog.mjs';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** Verifies the emitted, unbundled Node graph rather than relying on a tree-shaking simulation. */
export async function checkLocalizationSlices(packageDir) {
  const requireFromPackage = createRequire(path.join(packageDir, 'package.json'));
  const requireFromLoader = createRequire(requireFromPackage.resolve('@web/dev-server-esbuild'));
  const { build } = requireFromLoader('esbuild');
  const dist = path.join(packageDir, 'dist');
  const nonce = `?localization-slice-check=${Date.now()}`;
  // Keep the shared runtime dependency on its canonical URL. Adding a query only to this direct
  // import would instantiate a second locale registry that the public entry point cannot see.
  const runtime = await import(pathToFileURL(path.join(dist, 'internal', 'localization-runtime.js')));
  const { LyraButton } = await import(
    pathToFileURL(path.join(dist, 'components', 'forms', 'button', 'button.class.js')) + nonce
  );
  // Keep the implementing module query-free so every facade shares its bridge WeakMap.
  const localization = await import(pathToFileURL(path.join(dist, 'localization.js')));
  const utilities = await import(pathToFileURL(path.join(dist, 'utilities', 'index.js')));
  const root = await import(pathToFileURL(path.join(dist, 'lyra.js')));

  const host = {
    parentElement: null,
    ownerDocument: null,
    getAttribute(name) {
      return name === 'lang' ? 'x-node-slice' : null;
    },
    getRootNode() {
      return this;
    },
  };
  assert.deepEqual(Object.entries(localization.LYRA_DEFAULT_STRINGS), readEnglishDefaults(packageDir).entries,
    'the public English messages and their order must match the source used by the generators');
  const defaults = LyraButton.defaultStrings;
  // Probe with a key lr-button GENUINELY localizes (`fieldRequired`, from its valueMissing validity
  // message). This used to probe `loading`, which lr-button never localizes at all -- that key only
  // reached its slice because the generator once treated any string literal in the class as a
  // reachable message key, and `setCustomState(this.internals, 'loading', ...)` names a CSS custom
  // state that merely collides with a catalog key. Once the generator became call-scoped, the slice
  // (correctly) lost `loading` and this probe started reading back the bare key name.
  assert.equal(
    runtime.resolveLyraString(host, 'fieldRequired', undefined, undefined, undefined, defaults),
    'This field is required.',
    'an unbundled class import must resolve its generated English fallback',
  );
  localization.registerLyraLocale('x-node-slice', { fieldRequired: 'Node locale required' });
  assert.equal(
    runtime.resolveLyraString(host, 'fieldRequired', undefined, undefined, undefined, defaults),
    'Node locale required',
    'the public registry and lean component runtime must share one locale registry',
  );
  assert.equal(
    localization.resolveLyraString(host, 'cancel'),
    'Cancel',
    'the public localization entry must retain the complete English catalog',
  );
  // A fresh, never-registered locale tag with NO shared BCP-47 subtag prefix with 'x-node-slice'
  // (registered two assertions up, to prove the shared-registry claim above): locale resolution
  // walks candidates by stripping trailing subtags, so a tag like 'x-node-slice-scoped-defaults'
  // still falls through to the registered 'x-node-slice' catalog and would silently pass this
  // probe for the wrong reason.
  const unregisteredHost = {
    ...host,
    getAttribute: (name) => (name === 'lang' ? 'x-scoped-defaults-only' : null),
  };
  assert.equal(
    localization.resolveLyraScopedString(unregisteredHost, 'fieldRequired', { fieldRequired: 'Caller sentinel' }),
    'Caller sentinel',
    'the scoped resolver must use caller defaults even when the complete English catalog is loaded',
  );
  localization.registerLyraLocale('x-node-slice-scoped', { fieldRequired: 'Node scoped requis' });
  assert.equal(
    localization.resolveLyraScopedString(
      { ...host, getAttribute: (name) => (name === 'lang' ? 'x-node-slice-scoped' : null) },
      'fieldRequired',
      defaults,
    ),
    'Node scoped requis',
    'the scoped resolver must still prefer a registered locale catalog over the supplied defaults',
  );

  for (const name of ['bridgeLyraLocale', 'resolveLyraScopedString', 'subscribeLyraLocale']) {
    assert.equal(typeof localization[name], 'function', `localization.js must export ${name}`);
    assert.equal(localization[name], utilities[name], `${name} must share the utility barrel binding`);
    if (name !== 'resolveLyraScopedString') {
      assert.equal(localization[name], root[name], `${name} must share the root binding`);
    }
  }

  // Unbundled canonical imports include the public catalog. A scoped-only bundle must drop it.
  const bundled = await build({
    stdin: {
      contents: "export { bridgeLyraLocale, resolveLyraScopedString } from './dist/localization.js';",
      resolveDir: packageDir,
      sourcefile: 'scoped-localization.js',
    },
    bundle: true,
    write: false,
    metafile: true,
    format: 'esm',
    platform: 'browser',
    treeShaking: true,
  });
  const emittedInputs = Object.values(bundled.metafile.outputs).flatMap((output) =>
    Object.entries(output.inputs),
  );
  assert.ok(emittedInputs.some(([name, contribution]) =>
    name.endsWith('/internal/localization-runtime.js') && contribution.bytesInOutput > 0,
  ), 'the bundled scoped helper must retain the shared runtime');
  for (const [name, contribution] of emittedInputs) {
    if (name.endsWith('/internal/localization.js') || /\/internal\/default-strings\/[^/]+\.js$/.test(name)) {
      assert.equal(contribution.bytesInOutput, 0, `${name} must not contribute full-catalog bytes`);
    }
  }

  const { LyraCard } = await import(pathToFileURL(path.join(dist, 'components/layout/card/card.class.js')));
  assert.deepEqual(Object.keys(LyraCard.defaultStrings), ['open'],
    'family modules must not enlarge the per-class English fallback object');
  assert.equal(runtime.resolveLyraString(unregisteredHost, 'open', undefined, undefined, undefined, LyraCard.defaultStrings), 'Open');
  const cardBundle = await build({
    entryPoints: [path.join(dist, 'components/layout/card/card.class.js')],
    bundle: true, write: false, metafile: true, format: 'esm', platform: 'browser', treeShaking: true,
  });
  const defaultContributions = Object.values(cardBundle.metafile.outputs).flatMap((output) =>
    Object.entries(output.inputs).filter(([name]) => /\/internal\/default-strings\//.test(name)),
  );
  const defaultBytes = defaultContributions.reduce((total, [, input]) => total + input.bytesInOutput, 0);
  assert.ok(defaultBytes > 0 && defaultBytes < 256,
    `card's bundled default English must retain only its used message (${defaultBytes} bytes)`);

  const declaration = await readFile(
    path.join(dist, 'components', 'forms', 'button', 'button.class.d.ts'),
    'utf8',
  );
  assert.doesNotMatch(
    declaration,
    /defaultStrings/,
    'generated default slices must not enter the published declaration surface',
  );
}

/**
 * The translation-catalog counterpart of {@link checkLocalizationSlices}: proves, against the
 * emitted, unbundled Node graph (not a tree-shaking simulation), that a per-family translation
 * slice registers ONLY its own family's strings, that a sibling family's slice is unaffected, and
 * that the unchanged `translations/<tag>.js` aggregate path still registers the complete catalog --
 * a byte-identical merge result to the pre-16.0.0 monolith it replaced.
 *
 * `lr-table` (family `data`) and `lr-code-block` (family `conversation`) are the two probes: they
 * ship in different families, so importing only `translations/fr/data.js` must resolve `lr-table`'s
 * French string while `lr-code-block`'s stays at its English fallback.
 */
export async function checkTranslationSlices(packageDir) {
  const dist = path.join(packageDir, 'dist');
  const nonce = `?translation-slice-check=${Date.now()}`;
  const runtime = await import(pathToFileURL(path.join(dist, 'internal', 'localization-runtime.js')));
  const { LyraTable } = await import(
    pathToFileURL(path.join(dist, 'components', 'data', 'table', 'table.class.js')) + nonce
  );
  const { LyraCodeBlock } = await import(
    pathToFileURL(path.join(dist, 'components', 'conversation', 'code-block', 'code-block.class.js')) + nonce
  );

  const host = {
    parentElement: null,
    ownerDocument: null,
    getAttribute(name) {
      return name === 'lang' ? 'fr' : null;
    },
    getRootNode() {
      return this;
    },
  };
  // `tableFilterLabel` is a key lr-table genuinely localizes; `copyCode` is one lr-code-block
  // genuinely localizes. Neither is reachable from the other family.
  assert.equal(
    runtime.resolveLyraString(host, 'tableFilterLabel', undefined, undefined, undefined, LyraTable.defaultStrings),
    'Filter rows',
    'importing only the data slice must not have registered fr yet',
  );
  await import(pathToFileURL(path.join(dist, 'translations', 'fr', 'data.js')) + nonce);
  assert.equal(
    runtime.resolveLyraString(host, 'tableFilterLabel', undefined, undefined, undefined, LyraTable.defaultStrings),
    'Filtrer les lignes',
    'translations/fr/data.js must register lr-table\'s French string',
  );
  assert.equal(
    runtime.resolveLyraString(host, 'copyCode', undefined, undefined, undefined, LyraCodeBlock.defaultStrings),
    'Copy code',
    'translations/fr/data.js must NOT register lr-code-block\'s (conversation family) French string',
  );

  await import(pathToFileURL(path.join(dist, 'translations', 'fr', 'conversation.js')) + nonce);
  assert.equal(
    runtime.resolveLyraString(host, 'copyCode', undefined, undefined, undefined, LyraCodeBlock.defaultStrings),
    'Copier le code',
    'translations/fr/conversation.js must register lr-code-block\'s French string',
  );

  // The unchanged aggregate path still registers everything, for a locale ('de') no earlier probe
  // in this function touched -- proving the aggregate is not merely a re-export of the two slices
  // already exercised above.
  const deHost = {
    ...host,
    getAttribute(name) {
      return name === 'lang' ? 'de' : null;
    },
  };
  assert.equal(
    runtime.resolveLyraString(deHost, 'tableFilterLabel', undefined, undefined, undefined, LyraTable.defaultStrings),
    'Filter rows',
    'the de aggregate must not have registered yet',
  );
  await import(pathToFileURL(path.join(dist, 'translations', 'de.js')) + nonce);
  assert.equal(
    runtime.resolveLyraString(deHost, 'tableFilterLabel', undefined, undefined, undefined, LyraTable.defaultStrings),
    'Zeilen filtern',
    'translations/de.js (unchanged path) must still register every family, including data',
  );
  assert.equal(
    runtime.resolveLyraString(deHost, 'copyCode', undefined, undefined, undefined, LyraCodeBlock.defaultStrings),
    'Code kopieren',
    'translations/de.js (unchanged path) must still register every family, including conversation',
  );
}
