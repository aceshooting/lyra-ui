import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import {
  activeElementIn,
  activeFocusFromHost,
  captureFocusContinuity,
  deepActiveElementIn,
  mayRestoreHostFocus,
  safeDeepActiveElement,
  shadowFocusTarget,
} from './active-element.js';

/** Whether a document that reports `value` as its focused element is believed. */
const accepted = (value: unknown): boolean => safeDeepActiveElement({ activeElement: value } as Document) !== null;

/** Replaces one root's `activeElement` with a getter that throws, exactly as happy-dom's does when
 *  the document has no active element. Returns a restore function: deleting the own property
 *  re-exposes the real prototype getter underneath. */
function breakActiveElement(root: DocumentOrShadowRoot): () => void {
  Object.defineProperty(root, 'activeElement', {
    configurable: true,
    get(): never {
      throw new TypeError("Cannot read properties of undefined (reading 'getRootNode')");
    },
  });
  return () => {
    delete (root as unknown as Record<string, unknown>)['activeElement'];
  };
}

describe('activeElementIn', () => {
  it('returns the focused element in a normal DOM', async () => {
    const host = (await fixture(html`
      <div><button id="a">A</button><button id="b">B</button></div>
    `)) as HTMLElement;
    const b = host.querySelector<HTMLButtonElement>('#b')!;
    await focusByKeyboard(b);
    expect(activeElementIn(document) === b).to.equal(true);
  });

  it('returns null rather than throwing when the getter throws', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' });
    const restore = breakActiveElement(root);
    try {
      // The whole point: `root?.activeElement` would NOT survive this, because the throw happens
      // inside the getter, after optional chaining has already decided the receiver is non-nullish.
      expect(() => activeElementIn(root)).to.not.throw();
      expect(activeElementIn(root) === null).to.equal(true);
    } finally {
      restore();
    }
  });

  it('returns null for a nullish root, so it drops into optional-chained positions', () => {
    expect(activeElementIn(null) === null).to.equal(true);
    expect(activeElementIn(undefined) === null).to.equal(true);
  });
});

describe('deepActiveElementIn', () => {
  it('descends through nested shadow roots to the innermost focused node', async () => {
    const host = (await fixture(html`<div></div>`)) as HTMLElement;
    const outer = host.attachShadow({ mode: 'open' });
    const inner = document.createElement('div');
    outer.append(inner);
    const innerRoot = inner.attachShadow({ mode: 'open' });
    const button = document.createElement('button');
    innerRoot.append(button);
    await focusByKeyboard(button);

    // document.activeElement collapses to the outermost host; the deep walk resolves the button.
    expect(activeElementIn(document) === host).to.equal(true);
    expect(deepActiveElementIn(document) === button).to.equal(true);
  });

  it('stops at the last root that answered when a getter throws mid-chain', async () => {
    const host = (await fixture(html`<div></div>`)) as HTMLElement;
    const outer = host.attachShadow({ mode: 'open' });
    const inner = document.createElement('div');
    outer.append(inner);
    const innerRoot = inner.attachShadow({ mode: 'open' });
    const button = document.createElement('button');
    innerRoot.append(button);
    await focusByKeyboard(button);
    expect(deepActiveElementIn(document) === button).to.equal(true);

    const restore = breakActiveElement(innerRoot);
    try {
      expect(deepActiveElementIn(document) === inner).to.equal(true);
    } finally {
      restore();
    }
  });
});

describe('shadowFocusTarget', () => {
  it('returns the element focused inside the connected host own shadow root', async () => {
    const host = (await fixture(html`<div></div>`)) as HTMLElement;
    const root = host.attachShadow({ mode: 'open' });
    const button = document.createElement('button');
    root.append(button);
    await focusByKeyboard(button);
    expect(shadowFocusTarget(host) === button).to.equal(true);
  });

  it('reports the nested host, not the inner control, for a focus in a nested root', async () => {
    const host = (await fixture(html`<div></div>`)) as HTMLElement;
    const outer = host.attachShadow({ mode: 'open' });
    const inner = document.createElement('div');
    outer.append(inner);
    const input = document.createElement('input');
    inner.attachShadow({ mode: 'open' }).append(input);
    await focusByKeyboard(input);
    expect(shadowFocusTarget(host) === inner).to.equal(true);
  });

  it('returns null when nothing in the root is focused or there is no root', async () => {
    const host = (await fixture(html`<div></div>`)) as HTMLElement;
    expect(shadowFocusTarget(host) === null).to.equal(true);
    host.attachShadow({ mode: 'open' }).append(document.createElement('button'));
    expect(shadowFocusTarget(host) === null).to.equal(true);
  });

  it('returns null for a detached host without reading activeElement', () => {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    let reads = 0;
    Object.defineProperty(root, 'activeElement', {
      configurable: true,
      get(): never {
        reads += 1;
        throw new TypeError('detached read');
      },
    });
    try {
      expect(shadowFocusTarget(host) === null).to.equal(true);
      expect(reads).to.equal(0);
    } finally {
      delete (root as unknown as Record<string, unknown>)['activeElement'];
    }
  });
});

it('safeDeepActiveElement descends nested shadow roots and stops at an unreadable root', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const root = host.attachShadow({ mode: 'open' });
  const button = document.createElement('button');
  root.append(button);
  await focusByKeyboard(button);
  expect(safeDeepActiveElement(document) === button).to.equal(true);
  const restore = breakActiveElement(root);
  try {
    expect(safeDeepActiveElement(document) === host).to.equal(true);
  } finally {
    restore();
  }
  expect(safeDeepActiveElement(null) === null).to.equal(true);
});

it('accepts genuine elements from frame and inert documents while rejecting other native nodes', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Focus element realm"></iframe>`);
  const inert = document.implementation.createHTMLDocument('Detached focus realm');
  expect(inert.defaultView === null).to.equal(true);
  for (const owner of [document, frame.contentDocument!, inert]) {
    expect(accepted(owner.createElement('button'))).to.equal(true);
    expect(accepted(owner.createElementNS('http://www.w3.org/2000/svg', 'svg'))).to.equal(true);
    expect(accepted(owner.createTextNode('text'))).to.equal(false);
    expect(accepted(owner.createDocumentFragment())).to.equal(false);
    expect(accepted(owner)).to.equal(false);
  }
});

it('rejects structural element lookalikes and inaccessible node metadata without throwing', () => {
  const throwing = new Proxy({}, { get() { throw new Error('Node metadata unavailable'); } });
  for (const value of [undefined, null, false, 1, 'button', Symbol('element'), () => undefined,
    { nodeType: 1, ownerDocument: document }, throwing]) {
    expect(accepted(value)).to.equal(false);
  }
});

it('fails closed when a focused host cannot expose its shadow root and recovers afterward', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const root = host.attachShadow({ mode: 'open' });
  const button = document.createElement('button');
  root.append(button);
  await focusByKeyboard(button);
  expect(safeDeepActiveElement(document) === button).to.equal(true);
  Object.defineProperty(host, 'shadowRoot', { configurable: true, get() { throw new TypeError('Shadow root unavailable'); } });
  try {
    expect(safeDeepActiveElement(document) === null).to.equal(true);
  } finally {
    Reflect.deleteProperty(host, 'shadowRoot');
  }
  expect(safeDeepActiveElement(document) === button).to.equal(true);
});

it('rejects invalid nested focus answers instead of treating a structural lookalike as the focused control', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const root = host.attachShadow({ mode: 'open' });
  const button = document.createElement('button');
  root.append(button);
  await focusByKeyboard(button);
  try {
    for (const value of [undefined, { nodeType: 1, ownerDocument: document }, document.createTextNode('not an element')]) {
      Object.defineProperty(root, 'activeElement', { configurable: true, get: () => value });
      expect(safeDeepActiveElement(document) === null).to.equal(true);
    }
  } finally {
    Reflect.deleteProperty(root, 'activeElement');
  }
  expect(safeDeepActiveElement(document) === button).to.equal(true);
});

it('recognizes an element of a document without a window', () => {
  expect(accepted(document.implementation.createHTMLDocument('').body)).to.equal(true);
});

describe('activeFocusFromHost, mayRestoreHostFocus and captureFocusContinuity', () => {
  it('falls back from an unfocused shadow root to document focus and reports null when document has no focus', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button id="outside">Outside</button></div>`);
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    const shell = document.createElement('div');
    const shellRoot = shell.attachShadow({ mode: 'open' });
    const host = document.createElement('div');
    shellRoot.append(host);
    wrapper.append(shell);

    await focusByKeyboard(outside);
    expect(activeFocusFromHost(host) === outside).to.equal(true);

    const restore = breakActiveElement(document);
    try {
      expect(activeFocusFromHost(outside) === null).to.equal(true);
      expect(activeFocusFromHost(host) === null).to.equal(true);
    } finally {
      restore();
    }
  });

  it('permits focus restoration while focus stays on origin, body, root, host, or nowhere, and refuses moved focus', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button id="other">Other</button></div>`);
    const other = wrapper.querySelector<HTMLButtonElement>('#other')!;
    const host = document.createElement('div');
    host.tabIndex = -1;
    const shadow = host.attachShadow({ mode: 'open' });
    const first = document.createElement('button');
    const second = document.createElement('button');
    shadow.append(first, second);
    wrapper.append(host);

    await focusByKeyboard(first);
    expect(mayRestoreHostFocus(host)).to.equal(true);
    expect(mayRestoreHostFocus(host, first)).to.equal(true);
    expect(mayRestoreHostFocus(host, second)).to.equal(false);

    host.focus();
    expect(mayRestoreHostFocus(host, first)).to.equal(true);

    await focusByKeyboard(other);
    expect(mayRestoreHostFocus(host, first)).to.equal(false);

    other.blur();
    expect(mayRestoreHostFocus(host, first)).to.equal(true);

    const prevRootTabIndex = document.documentElement.getAttribute('tabindex');
    document.documentElement.tabIndex = -1;
    try {
      document.documentElement.focus();
      expect(mayRestoreHostFocus(host, first)).to.equal(true);
    } finally {
      if (prevRootTabIndex === null) document.documentElement.removeAttribute('tabindex');
      else document.documentElement.setAttribute('tabindex', prevRootTabIndex);
    }

    const restore = breakActiveElement(document);
    try {
      expect(mayRestoreHostFocus(host, first)).to.equal(true);
    } finally {
      restore();
    }
  });

  it('tracks focus continuity across body, documentElement, another control, disconnect, and document adoption', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><button id="origin">Origin</button><button id="other">Other</button></div>`);
    const origin = wrapper.querySelector<HTMLButtonElement>('#origin')!;
    const other = wrapper.querySelector<HTMLButtonElement>('#other')!;
    const host = document.createElement('div');
    wrapper.append(host);

    await focusByKeyboard(origin);
    const stillContinuous = captureFocusContinuity(host);
    expect(stillContinuous()).to.equal(true);

    await focusByKeyboard(other);
    expect(stillContinuous()).to.equal(false);

    other.blur();
    expect(stillContinuous(), 'focus falling back to body preserves continuity').to.equal(true);

    const prevRootTabIndex = document.documentElement.getAttribute('tabindex');
    document.documentElement.tabIndex = -1;
    try {
      document.documentElement.focus();
      expect(stillContinuous(), 'focus on documentElement preserves continuity').to.equal(true);
    } finally {
      if (prevRootTabIndex === null) document.documentElement.removeAttribute('tabindex');
      else document.documentElement.setAttribute('tabindex', prevRootTabIndex);
    }

    host.remove();
    expect(stillContinuous(), 'disconnected host ends continuity').to.equal(false);

    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      frame.contentDocument!.body.append(frame.contentDocument!.adoptNode(host));
      expect(stillContinuous(), 'adopted host in another document ends continuity').to.equal(false);
    } finally {
      frame.remove();
    }
  });
});
