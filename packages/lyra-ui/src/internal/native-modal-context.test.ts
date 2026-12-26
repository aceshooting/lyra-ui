import { expect, fixture, html } from '@open-wc/testing';
import { getActiveNativeModal } from './native-modal-context.js';

describe('native modal discovery fallbacks', () => {
  it('has no active modal without a document', () => {
    expect(getActiveNativeModal(null) === null).to.equal(true);
    expect(getActiveNativeModal(undefined) === null).to.equal(true);
  });

  it('uses native focused-dialog ancestry when hit testing is unavailable', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const doc = frame.contentDocument!;
    doc.body.innerHTML = '<dialog><button id="inside">Inside</button></dialog>';
    const dialog = doc.querySelector('dialog')!;
    const original = Object.getOwnPropertyDescriptor(doc, 'elementFromPoint');
    dialog.showModal();
    try {
      expect(doc.activeElement?.id).to.equal('inside');
      Object.defineProperty(doc, 'elementFromPoint', { configurable: true, value: undefined });
      expect(getActiveNativeModal(doc) === dialog).to.equal(true);
    } finally {
      if (original) Object.defineProperty(doc, 'elementFromPoint', original);
      else Reflect.deleteProperty(doc, 'elementFromPoint');
      dialog.close();
    }
  });

  it('invalidates a cached dialog if native modal matching becomes unavailable', async () => {
    const dialog = await fixture<HTMLDialogElement>(html`<dialog><button>Inside</button></dialog>`);
    dialog.showModal();
    const original = Object.getOwnPropertyDescriptor(dialog, 'matches');
    try {
      expect(getActiveNativeModal(document) === dialog).to.equal(true);
      Object.defineProperty(dialog, 'matches', { configurable: true, value: () => { throw new DOMException('Unsupported selector', 'SyntaxError'); } });
      expect(getActiveNativeModal(document) === null).to.equal(true);
    } finally {
      if (original) Object.defineProperty(dialog, 'matches', original);
      else Reflect.deleteProperty(dialog, 'matches');
      dialog.close();
    }
    await Promise.resolve();
    dialog.showModal();
    try { expect(getActiveNativeModal(document) === dialog).to.equal(true); }
    finally { dialog.close(); }
  });

  for (const hit of ['absent', 'retargeted'] as const) {
    it(`uses focused shadow content when an inner hit test is ${hit}`, async () => {
      const host = await fixture<HTMLElement>(html`<div></div>`);
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = '<dialog><button>Inside</button></dialog>';
      const dialog = root.querySelector('dialog')!;
      const originalDocumentHit = Object.getOwnPropertyDescriptor(document, 'elementFromPoint');
      const originalRootHit = Object.getOwnPropertyDescriptor(root, 'elementFromPoint');
      dialog.showModal();
      try {
        Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => host });
        Object.defineProperty(root, 'elementFromPoint', { configurable: true, value: hit === 'absent' ? undefined : () => host });
        expect(root.activeElement?.localName).to.equal('button');
        expect(getActiveNativeModal(document) === dialog).to.equal(true);
      } finally {
        if (originalDocumentHit) Object.defineProperty(document, 'elementFromPoint', originalDocumentHit);
        else Reflect.deleteProperty(document, 'elementFromPoint');
        if (originalRootHit) Object.defineProperty(root, 'elementFromPoint', originalRootHit);
        else Reflect.deleteProperty(root, 'elementFromPoint');
        dialog.close();
      }
    });
  }

  it('skips focus listeners when no native modal is open and detaches them once a modal probe cache clears', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const doc = frame.contentDocument!;
    let attached = 0;
    const origAdd = doc.addEventListener.bind(doc);
    const origRemove = doc.removeEventListener.bind(doc);
    doc.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
      if (type === 'focusin' || type === 'focusout') attached++;
      return origAdd(type, listener, options);
    }) as typeof doc.addEventListener;
    doc.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => {
      if (type === 'focusin' || type === 'focusout') attached--;
      return origRemove(type, listener, options);
    }) as typeof doc.removeEventListener;

    expect(getActiveNativeModal(doc) === null).to.equal(true);
    expect(attached, 'fast path attaches zero focus listeners when no native modal exists').to.equal(0);

    const dialog = doc.createElement('dialog');
    dialog.innerHTML = '<button>Inside</button>';
    doc.body.append(dialog);
    dialog.showModal();
    try {
      expect(getActiveNativeModal(doc) === dialog).to.equal(true);
      expect(attached).to.equal(2);
      await Promise.resolve();
      expect(attached).to.equal(0);
    } finally {
      if (dialog.open) dialog.close();
      dialog.remove();
    }
  });

  it('invalidates the same-task cache when an unregistered dialog opens or closes without focus events', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const doc = frame.contentDocument!;
    doc.body.innerHTML = '<dialog id="first"><button>First</button></dialog><dialog id="second"><button>Second</button></dialog>';
    const first = doc.querySelector<HTMLDialogElement>('#first')!;
    const second = doc.querySelector<HTMLDialogElement>('#second')!;
    let focusEvents = 0;
    const countFocus = () => { focusEvents += 1; };
    doc.addEventListener('focusin', countFocus, true);
    doc.addEventListener('focusout', countFocus, true);
    try {
      await new Promise<void>((resolve) => setTimeout(resolve));
      expect(getActiveNativeModal(doc) === null).to.equal(true);

      first.inert = true;
      first.showModal();
      first.inert = false;
      expect(focusEvents, 'opening an inert dialog fires no focus event').to.equal(0);
      expect(getActiveNativeModal(doc)?.id).to.equal('first');

      second.inert = true;
      second.showModal();
      second.inert = false;
      expect(focusEvents, 'opening a second inert dialog fires no focus event').to.equal(0);
      expect(getActiveNativeModal(doc)?.id).to.equal('second');

      second.close();
      expect(getActiveNativeModal(doc)?.id).to.equal('first');

      first.close();
      expect(getActiveNativeModal(doc) === null).to.equal(true);
    } finally {
      doc.removeEventListener('focusin', countFocus, true);
      doc.removeEventListener('focusout', countFocus, true);
      if (second.open) second.close();
      if (first.open) first.close();
    }
  });

  it('skips open-attribute observers when no native modal is open and disconnects them once a modal probe cache clears', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const view = frame.contentWindow!;
    const doc = frame.contentDocument!;
    const original = Object.getOwnPropertyDescriptor(view, 'MutationObserver');
    const NativeObserver = Reflect.get(view, 'MutationObserver') as typeof MutationObserver;
    let activeObservers = 0;
    class CountingObserver extends NativeObserver {
      override observe(target: Node, options?: MutationObserverInit): void {
        activeObservers += 1;
        super.observe(target, options);
      }
      override disconnect(): void {
        activeObservers -= 1;
        super.disconnect();
      }
    }
    Object.defineProperty(view, 'MutationObserver', { configurable: true, value: CountingObserver });
    const dialog = doc.createElement('dialog');
    dialog.innerHTML = '<button>Inside</button>';
    try {
      expect(getActiveNativeModal(doc) === null).to.equal(true);
      expect(activeObservers, 'fast path attaches zero observers when no native modal exists').to.equal(0);

      doc.body.append(dialog);
      dialog.showModal();
      expect(getActiveNativeModal(doc) === dialog).to.equal(true);
      expect(activeObservers).to.equal(1);
      await Promise.resolve();
      expect(activeObservers).to.equal(0);
    } finally {
      if (dialog.open) dialog.close();
      dialog.remove();
      if (original) Object.defineProperty(view, 'MutationObserver', original);
      else Reflect.deleteProperty(view, 'MutationObserver');
    }
  });

  it('finds a blurred native modal inside a non-Lyra open shadow root without breaking the zero-observer fast path', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const doc = frame.contentDocument!;
    const host = doc.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    const dialog = doc.createElement('dialog');
    const button = doc.createElement('button');
    button.textContent = 'Action';
    dialog.append(button);
    root.append(dialog);
    doc.body.append(host);

    // No modal open yet: returns null cleanly.
    expect(getActiveNativeModal(doc) === null).to.equal(true);

    dialog.showModal();
    button.blur();
    try {
      expect(doc.activeElement === null || doc.activeElement === doc.body).to.equal(true);
      expect(getActiveNativeModal(doc) === dialog).to.equal(true);
    } finally {
      if (dialog.open) dialog.close();
      host.remove();
    }
  });
});
