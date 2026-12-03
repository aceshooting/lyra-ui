import { expect } from '@open-wc/testing';
import * as icons from '../components/utility/icon/icon-library.js';
import * as flags from '../components/media/flag/flag-url-resolver.js';

import { browserRegistry } from './browser-registry.js';

it('keeps independent registries when a document does not belong to the current window', () => {
  const descriptor = Object.getOwnPropertyDescriptor(document, 'defaultView');
  Object.defineProperty(document, 'defaultView', { configurable: true, value: null });
  const create = () => new Map<string, string>();
  const acquire = () => { throw new Error('A detached document has no shared browser registry'); };
  try {
    browserRegistry(create, acquire).set('en', 'Label');
    expect(browserRegistry(create, acquire).size).to.equal(0);
  } finally {
    if (descriptor) Object.defineProperty(document, 'defaultView', descriptor);
    else Reflect.deleteProperty(document, 'defaultView');
  }
});

it('delivers icon library registration and removal across compatible module copies', async () => {
  const other: typeof icons = await import(new URL('../components/utility/icon/icon-library.ts?other', import.meta.url).href);
  const changes: string[] = [];
  const stop = icons.subscribeIconLibrary(name => { changes.push(name); });
  const name = 'copy-glyphs';
  const resolver = () => '<svg></svg>';
  try {
    other.registerIconLibrary(name, { resolver, inlineSvg: true });
    expect(icons.getIconLibrary(name)?.resolver === resolver).to.equal(true);
    icons.unregisterIconLibrary(name);
    expect(other.getIconLibrary(name)).to.equal(undefined);
    expect(changes).to.deep.equal([name, name]);
  } finally {
    stop();
    other.unregisterIconLibrary(name);
  }
});

it('shares flag resolver replacement, clears and generation notifications across copies', async () => {
  const other: typeof flags = await import(new URL('../components/media/flag/flag-url-resolver.ts?other', import.meta.url).href);
  const previous = await flags.loadFlagUrlResolver();
  const generation = flags.getFlagResolverGeneration();
  const seen: number[] = [];
  const stop = flags.subscribeFlagResolver(value => { seen.push(value); });
  try {
    const resolver = async () => '/flag.svg';
    other.setFlagUrlResolver(resolver);
    expect(await flags.loadFlagUrlResolver() === resolver).to.equal(true);
    other.setFlagUrlResolver(null);
    expect(await flags.loadFlagUrlResolver()).to.equal(null);
    expect(seen).to.deep.equal([generation + 1, generation + 2]);
  } finally {
    stop();
    flags.setFlagUrlResolver(previous);
  }
});
