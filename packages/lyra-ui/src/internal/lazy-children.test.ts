import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LitElement } from 'lit';
import { awaitLazyChildren, ensureLazyChildren, FailedParts, hasMissingLazyChildren, loadLazyChildren, trackLazyChildLoad, type LazyChildLoaders } from './lazy-children.js';
import { tag } from './prefix.js';
import { sinkTexts } from '../../test/announcements.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';

class LazyChildFixture extends HTMLElement {
  rendered = false;
  readonly updateComplete = Promise.resolve().then(() => { this.rendered = true; return true; });
}

describe('loadLazyChildren', () => {
  let warnings: string[];
  let originalWarn: typeof console.warn;
  beforeEach(() => {
    originalWarn = console.warn;
    warnings = [];
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')); };
  });
  afterEach(() => { console.warn = originalWarn; });

  it('never rejects, forgets a failed import, and retries it on the next call', async () => {
    const name = `lazy-child-retry-${Math.random().toString(36).slice(2)}`;
    let attempts = 0;
    const loaders: LazyChildLoaders = {
      [name]: () => {
        attempts += 1;
        if (attempts === 1) return Promise.reject(new Error('chunk failed'));
        customElements.define(tag(name), LazyChildFixture);
        return Promise.resolve();
      },
    };
    const root = document.createElement('div');
    root.append(document.createElement(tag(name)));
    document.body.append(root);

    expect(await loadLazyChildren(loaders, root)).to.equal(false);
    expect(attempts).to.equal(1);
    const retried = loadLazyChildren(loaders, root);
    expect(retried).to.not.equal(undefined);
    expect(await retried).to.equal(true);
    expect(attempts).to.equal(2);
    expect((root.firstElementChild as LazyChildFixture).rendered, 'awaits the upgraded child render').to.equal(true);
    expect(loadLazyChildren(loaders, root), 'a loaded child is not imported again').to.equal(undefined);
    root.remove();
  });

  it('resolves false even when a registration error cannot be formatted', async () => {
    const name = 'lazy-child-unreadable';
    const root = document.createElement('div');
    root.append(document.createElement(tag(name)));
    const failure = Object.defineProperty(new Error(), 'message', { get() { throw new Error('unreadable'); } });
    const calls = await captureConsoleWarnings(async () => {
      expect(await loadLazyChildren({ [name]: () => Promise.reject(failure) }, root)).to.equal(false);
    });
    expect(calls).to.have.length(1);
  });

  it('settles each root own children when another root started the shared load', async () => {
    const name = `lazy-child-shared-${Math.random().toString(36).slice(2)}`;
    class SlowChild extends HTMLElement {
      rendered = false;
      readonly updateComplete = new Promise<void>(resolve => setTimeout(() => { this.rendered = true; resolve(); }, 30));
    }
    const loaders: LazyChildLoaders = {
      [name]: () => { customElements.define(tag(name), SlowChild); return Promise.resolve(); },
    };
    const first = document.createElement('div');
    const second = document.createElement('div');
    first.append(document.createElement(tag(name)));
    second.append(document.createElement(tag(name)));
    document.body.append(first, second);
    const a = loadLazyChildren(loaders, first);
    const b = loadLazyChildren(loaders, second);
    await Promise.all([a, b]);
    expect((second.firstElementChild as SlowChild).rendered, 'second root child rendered').to.equal(true);
    expect((first.firstElementChild as SlowChild).rendered).to.equal(true);
    first.remove();
    second.remove();
  });

  it('skips loaders whose child is absent from the root', () => {
    let attempts = 0;
    const loaders: LazyChildLoaders = { 'lazy-child-absent': () => { attempts += 1; return Promise.resolve(); } };
    expect(loadLazyChildren(loaders, document.createElement('div'))).to.equal(undefined);
    expect(attempts).to.equal(0);
  });

  it('scans a root once per call when none of several remaining children is present', () => {
    const loaders: LazyChildLoaders = {
      'lazy-child-scan-a': () => Promise.resolve(),
      'lazy-child-scan-b': () => Promise.resolve(),
      'lazy-child-scan-c': () => Promise.resolve(),
    };
    const root = document.createElement('div');
    const query = root.querySelector.bind(root);
    let scans = 0;
    root.querySelector = ((selector: string) => { scans += 1; return query(selector); }) as typeof root.querySelector;
    expect(loadLazyChildren(loaders, root)).to.equal(undefined);
    expect(loadLazyChildren(loaders, root)).to.equal(undefined);
    expect(scans).to.equal(2);
  });

  it('returns undefined without throwing when the root is absent or cannot be queried', () => {
    let attempts = 0;
    const loaders: LazyChildLoaders = { 'lazy-child-no-root': () => { attempts += 1; return Promise.resolve(); } };
    expect(loadLazyChildren(loaders, undefined)).to.equal(undefined);
    expect(loadLazyChildren(loaders, null)).to.equal(undefined);
    expect(loadLazyChildren(loaders, {} as ParentNode)).to.equal(undefined);
    expect(attempts).to.equal(0);
  });
});

it('settles when the update of an upgraded child fails', async () => {
  const name = `lazy-child-broken-${Math.random().toString(36).slice(2)}`;
  class BrokenChild extends HTMLElement {
    readonly updateComplete = Promise.reject(new Error('render failed'));
  }
  const root = document.createElement('div');
  root.append(document.createElement(tag(name)));
  document.body.append(root);
  try {
    expect(await loadLazyChildren({ [name]: async () => { customElements.define(tag(name), BrokenChild); } }, root)).to.equal(true);
  } finally {
    root.remove();
  }
});

describe('awaitLazyChildren', () => {
  it('waits for a load tracked after an idle updateComplete was already read', async () => {
    const host = {};
    const idle = Promise.resolve(true);
    const first = awaitLazyChildren(host, idle);
    expect(awaitLazyChildren(host, idle) === first, 'the same promise while idle').to.equal(true);
    await first;
    let loaded = false;
    trackLazyChildLoad(host, new Promise<void>((resolve) => setTimeout(() => { loaded = true; resolve(); }, 20)));
    const second = awaitLazyChildren(host, idle);
    expect(awaitLazyChildren(host, idle) === second, 'the same promise while loading').to.equal(true);
    expect(await second).to.equal(true);
    expect(loaded).to.equal(true);
  });

  it('settles without an unhandled rejection when a tracked load fails', async () => {
    const host = {};
    const unhandled: PromiseRejectionEvent[] = [];
    const listener = (event: PromiseRejectionEvent): void => { event.preventDefault(); unhandled.push(event); };
    window.addEventListener('unhandledrejection', listener);
    try {
      const failure = Promise.reject(new Error('chunk failed'));
      failure.catch(() => undefined);
      trackLazyChildLoad(host, failure);
      expect(await awaitLazyChildren(host, Promise.resolve(true))).to.equal(true);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(unhandled.length).to.equal(0);
    } finally {
      window.removeEventListener('unhandledrejection', listener);
    }
  });
});

it('announces once that a child of a visible host cannot be loaded', async () => {
  const name = `lazy-child-announced-${Math.random().toString(36).slice(2)}`;
  let online = false;
  const loaders: LazyChildLoaders = { [name]: () => {
    if (!online) return Promise.reject(new Error('chunk failed'));
    customElements.define(tag(name), class extends HTMLElement {});
    return Promise.resolve();
  } };
  const host = Object.assign(document.createElement('div'), { renderRoot: undefined as ParentNode | undefined, localize: (key: string) => `${name}:${key}` });
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<section hidden><${tag(name)}></${tag(name)}></section>`;
  host.renderRoot = root;
  document.body.append(host);
  const spoken = (): number => sinkTexts('assertive').filter((text) => text.startsWith(name)).length;
  const attempt = async (): Promise<void> => {
    ensureLazyChildren(host, loaders);
    await awaitLazyChildren(host, Promise.resolve(true));
    // wait-reason: an unwanted announcement would arrive late, on a timer.
    await new Promise((resolve) => setTimeout(resolve, 200));
  };
  try {
    await captureConsoleWarnings(async () => {
      await attempt();
      expect(spoken(), 'a child in hidden content stays silent').to.equal(0);
      root.querySelector('section')!.hidden = false;
      ensureLazyChildren(host, loaders);
      await waitUntil(() => spoken() === 1, 'the announcement');
      await attempt();
      expect(spoken(), 'another failed attempt is not announced again').to.equal(1);
    });
    online = true;
    await attempt();
    expect(customElements.get(tag(name)) !== undefined).to.equal(true);
  } finally {
    host.remove();
  }
});

it('does not make a root wait for a child that only another root contains', async () => {
  const suffix = Math.random().toString(36).slice(2);
  const [slow, other] = [`lazy-child-slow-${suffix}`, `lazy-child-other-${suffix}`];
  let release!: () => void;
  let loads = 0;
  const loaders: LazyChildLoaders = {
    [slow]: () => {
      loads += 1;
      return new Promise<void>((resolve) => {
        release = () => { customElements.define(tag(slow), class extends LazyChildFixture {}); resolve(); };
      });
    },
    [other]: () => { customElements.define(tag(other), class extends LazyChildFixture {}); return Promise.resolve(); },
  };
  const roots = [[slow], [], [other], [slow]].map((names) => {
    const root = document.createElement('div');
    root.append(...names.map((name) => document.createElement(tag(name))));
    document.body.append(root);
    return root;
  });
  try {
    const first = loadLazyChildren(loaders, roots[0]);
    expect(loadLazyChildren(loaders, roots[1]), 'an empty root has nothing to wait for').to.equal(undefined);
    expect(await loadLazyChildren(loaders, roots[2]), 'a root with another child settles on its own').to.equal(true);
    const second = loadLazyChildren(loaders, roots[3]);
    await Promise.resolve();
    release();
    expect(await Promise.all([first, second])).to.deep.equal([true, true]);
    expect(loads, 'one import for both').to.equal(1);
  } finally {
    for (const root of roots) root.remove();
  }
});

describe('a detached root', () => {
  const settled = (work: Promise<boolean> | undefined): Promise<boolean | undefined | 'waiting'> =>
    // wait-reason: a hang never resolves, so race it against a bound.
    Promise.race([work, new Promise<'waiting'>((resolve) => { setTimeout(() => { resolve('waiting'); }, 1000); })]);

  it('does not wait for a defined child that cannot render before it is connected', async () => {
    const suffix = Math.random().toString(36).slice(2);
    const [known, late] = [`lazy-child-known-${suffix}`, `lazy-child-late-${suffix}`];
    customElements.define(tag(known), class extends LitElement {});
    const root = document.createElement('div');
    root.append(document.createElement(tag(known)), document.createElement(tag(late)));
    expect(await settled(loadLazyChildren({
      [known]: () => Promise.resolve(),
      [late]: () => { customElements.define(tag(late), class extends LitElement {}); return Promise.resolve(); },
    }, root))).to.equal(true);
  });

  it('registers and upgrades the children of another document without waiting for their render', async () => {
    const name = `lazy-child-frame-${Math.random().toString(36).slice(2)}`;
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const root = frame.contentDocument!.createElement('div');
      root.append(frame.contentDocument!.createElement(tag(name)));
      expect(await settled(loadLazyChildren({
        [name]: () => { customElements.define(tag(name), class extends LitElement {}); return Promise.resolve(); },
      }, root))).to.equal(true);
      expect(root.firstElementChild!.matches(':defined')).to.equal(true);
    } finally {
      frame.remove();
    }
  });
});

it('does not miss a child that the host dropped while it loaded', async () => {
  const name = `lazy-child-dropped-${Math.random().toString(36).slice(2)}`;
  let fail!: (error: Error) => void;
  const loaders: LazyChildLoaders = { [name]: () => new Promise((_, reject) => { fail = reject; }) };
  const root = document.createElement('div');
  root.append(document.createElement(tag(name)));
  const host = Object.assign(document.createElement('div'), { renderRoot: root, requestUpdate: () => undefined });
  host.append(root);
  document.body.append(host);
  try {
    await captureConsoleWarnings(async () => {
      ensureLazyChildren(host, loaders, true);
      await Promise.resolve();
      root.replaceChildren();
      fail(new Error('chunk failed'));
      await awaitLazyChildren(host, Promise.resolve(true));
    });
    expect(hasMissingLazyChildren(host)).to.equal(false);
  } finally {
    host.remove();
  }
});

class NoticeHost extends LitElement {
  child = '';
  inner?: HTMLElement;
  protected override render(): unknown { return [this.child ? document.createElement(this.child) : undefined, this.inner]; }
}
customElements.define('test-notice-host', NoticeHost);

it('does not call a child missing while its first load runs after another one failed', async () => {
  await captureConsoleWarnings(async () => {
    const id = Math.random().toString(36).slice(2);
    const refuse: (() => void)[] = [];
    const loaders: LazyChildLoaders = {
      [`notice-first-${id}`]: () => Promise.reject(new Error('offline')),
      [`notice-next-${id}`]: () => new Promise((_, reject) => { refuse.push(() => { reject(new Error('offline')); }); }),
    };
    const host = await fixture<NoticeHost>(html`<test-notice-host></test-notice-host>`);
    const show = async (child: string): Promise<void> => {
      host.child = child;
      host.requestUpdate();
      await host.updateComplete;
      ensureLazyChildren(host, loaders, true);
    };
    await show(`lr-notice-first-${id}`);
    await waitUntil(() => hasMissingLazyChildren(host), 'the first child is missing');
    await show('');
    await waitUntil(() => !hasMissingLazyChildren(host), 'nothing is missing');
    await show(`lr-notice-next-${id}`);
    await waitUntil(() => refuse.length === 1, 'the next child is requested');
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(hasMissingLazyChildren(host), 'while it loads').to.equal(false);
    refuse[0]!();
    await waitUntil(() => hasMissingLazyChildren(host), 'the next child is missing');
  });
});

it('drops the failure of an inner root that was replaced, and keeps the one of a root beside it', async () => {
  await captureConsoleWarnings(async () => {
    const id = Math.random().toString(36).slice(2);
    const loaders: LazyChildLoaders = { [`notice-inner-${id}`]: () => Promise.reject(new Error('offline')) };
    const inner = (filled: boolean): HTMLElement & { root: ShadowRoot } => {
      const element = document.createElement('div');
      const root = element.attachShadow({ mode: 'open' });
      if (filled) root.append(document.createElement(`lr-notice-inner-${id}`));
      return Object.assign(element, { root });
    };
    const host = await fixture<NoticeHost>(html`<test-notice-host></test-notice-host>`);
    const [first, beside, empty] = [inner(true), inner(true), inner(false)];
    host.shadowRoot!.append(first, beside);
    ensureLazyChildren(host, loaders, true, first.root);
    ensureLazyChildren(host, loaders, true, beside.root);
    await waitUntil(() => hasMissingLazyChildren(host), 'both are missing');
    first.replaceWith(empty);
    ensureLazyChildren(host, loaders, true, empty.root);
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(hasMissingLazyChildren(host), 'the one beside it is still missing').to.equal(true);
    let updates = 0;
    const { requestUpdate } = host;
    host.requestUpdate = (...args) => { updates += 1; requestUpdate.apply(host, args); };
    beside.remove();
    ensureLazyChildren(host, loaders, true, empty.root);
    await waitUntil(() => !hasMissingLazyChildren(host), 'nothing is missing');
    expect(updates, 'the host is told').to.equal(1);
  });
});

it('ignores a failure for an inner root that was replaced while the code loaded', async () => {
  await captureConsoleWarnings(async () => {
    const id = Math.random().toString(36).slice(2);
    let fail!: () => void;
    const loaders: LazyChildLoaders = {
      [`notice-replaced-${id}`]: () => new Promise((_resolve, reject) => {
        fail = () => { reject(new Error('offline')); };
      }),
    };
    const makeInner = (): HTMLElement & { root: ShadowRoot } => {
      const element = document.createElement('div');
      const root = element.attachShadow({ mode: 'open' });
      root.append(document.createElement(`lr-notice-replaced-${id}`));
      return Object.assign(element, { root });
    };
    const dropped = await fixture<NoticeHost>(html`<test-notice-host></test-notice-host>`);
    const kept = await fixture<NoticeHost>(html`<test-notice-host></test-notice-host>`);
    const first = makeInner();
    const second = makeInner();
    dropped.shadowRoot!.append(first);
    kept.shadowRoot!.append(second);
    ensureLazyChildren(dropped, loaders, true, first.root);
    ensureLazyChildren(kept, loaders, true, second.root);
    await waitUntil(() => fail !== undefined, 'the child is requested');
    first.remove();
    fail();
    await waitUntil(() => hasMissingLazyChildren(kept), 'the kept inner root reports the failure');
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(hasMissingLazyChildren(dropped), 'the replaced inner root stays clear').to.equal(false);
  });
});

it('asks again after the update that shows a failure, also when two waits recorded that failure', async () => {
  const requests: unknown[] = [];
  const host = Object.assign(document.createElement('div'), { requestUpdate: (name: unknown) => { requests.push(name); } });
  document.body.append(host);
  try {
    const parts = new FailedParts(host, () => {});
    const root = undefined as unknown as ParentNode;
    parts.record('part', () => true);
    parts.record('part', () => true);
    expect(requests.length, 'one update shows it').to.equal(1);
    await new Promise((resolve) => { setTimeout(resolve); });
    expect(parts.takeRepeat('part', root), 'a later update loads again').to.equal(false);
  } finally {
    host.remove();
  }
});
