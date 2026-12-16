import { expect, fixture, html } from '@open-wc/testing';
import { getActiveNativeModal } from './native-modal-context.js';

async function withObserver(replace: (native: typeof MutationObserver) => unknown, check: (doc: Document) => void): Promise<void> {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Dialog host"></iframe>`);
  const view = frame.contentWindow as unknown as { MutationObserver: unknown };
  const doc = frame.contentDocument!;
  doc.body.innerHTML = '<dialog id="open"><button>Inside</button></dialog>';
  const native = view.MutationObserver;
  view.MutationObserver = replace(native as typeof MutationObserver);
  try { check(doc); } finally {
    doc.querySelector('dialog')!.close();
    view.MutationObserver = native;
  }
}

describe('active modal discovery with an unreliable MutationObserver', () => {
  for (const [name, replace] of [
    ['refuses to observe', (native: typeof MutationObserver) => class extends native {
      override observe(): void { throw new Error('denied'); }
      override disconnect(): void { throw new Error('denied'); }
    }],
    ['cannot be constructed', () => function Refused() { throw new Error('denied'); }],
    ['cannot report its records', (native: typeof MutationObserver) => class extends native {
      override takeRecords(): MutationRecord[] { throw new Error('denied'); }
    }],
  ] as const) {
    it(`still finds the open dialog and notices it closing when the observer ${name}`, () =>
      withObserver(replace, (doc) => {
        const dialog = doc.querySelector('dialog')!;
        expect(getActiveNativeModal(doc) === null).to.equal(true);
        dialog.showModal();
        expect(getActiveNativeModal(doc)?.id).to.equal('open');
        expect(getActiveNativeModal(doc)?.id).to.equal('open');
        dialog.close();
        expect(getActiveNativeModal(doc) === null).to.equal(true);
      }));
  }
});
