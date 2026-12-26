import { recordScaleMeasurement } from '../../test/scale-budgets.js';
import { expect, fixture, html } from '@open-wc/testing';
import { acquireAnnouncementSink } from './announcer.js';
import { getActiveNativeModal, registerNativeModalContext } from './native-modal-context.js';

/** Counts `elementFromPoint` hit tests on `doc` while `run` executes synchronously. */
function countHitTests(doc: Document, run: () => void): number {
  const own = Object.getOwnPropertyDescriptor(doc, 'elementFromPoint');
  const original = doc.elementFromPoint;
  let calls = 0;
  Object.defineProperty(doc, 'elementFromPoint', {
    configurable: true,
    value(this: Document, x: number, y: number) {
      calls += 1;
      return original.call(this, x, y);
    },
  });
  try {
    run();
  } finally {
    if (own) Object.defineProperty(doc, 'elementFromPoint', own);
    else delete (doc as unknown as Record<string, unknown>)['elementFromPoint'];
  }
  return calls;
}

it('answers a burst of same-task callers with one probe', async () => {
  const root = await fixture<HTMLElement>(html`<div><dialog><button>Inside</button></dialog></div>`);
  const dialog = root.querySelector('dialog')!;
  dialog.showModal();
  try {
    // Start from a fresh task so no earlier probe is still remembered.
    await new Promise<void>((resolve) => setTimeout(resolve));
    let found = 0;
    const hitTests = countHitTests(document, () => {
      for (let index = 0; index < 20; index += 1) {
        if (getActiveNativeModal(document) === dialog) found += 1;
      }
    });
    expect(found, 'every caller still gets the active modal').to.equal(20);
    expect(hitTests, 'one probe, not one per caller').to.be.at.most(3);
  } finally {
    dialog.close();
  }
});

it('answers a burst with one probe when no modal is open beside another shadow root', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  host.attachShadow({ mode: 'open' }).innerHTML = '<p>Another library</p>';
  await new Promise<void>((resolve) => setTimeout(resolve));
  const hitTests = countHitTests(document, () => {
    for (let index = 0; index < 20; index += 1) getActiveNativeModal(document);
  });
  expect(hitTests, 'one probe, not one per caller').to.be.at.most(3);
});

it('notices a modal opening and closing within the same task', async () => {
  const root = await fixture<HTMLElement>(html`
    <div><button id="outside">Outside</button><dialog><button>Inside</button></dialog></div>
  `);
  const outside = root.querySelector<HTMLButtonElement>('#outside')!;
  const dialog = root.querySelector('dialog')!;
  outside.focus();
  await new Promise<void>((resolve) => setTimeout(resolve));
  expect(getActiveNativeModal(document) === null, 'no modal yet').to.equal(true);
  dialog.showModal();
  expect(getActiveNativeModal(document) === dialog, 'the opened modal, in the same task').to.equal(true);
  dialog.close();
  expect(getActiveNativeModal(document) === null, 'gone again, in the same task').to.equal(true);
});

it('notices a modal that takes focus from its own shadow tree', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<button>Outside</button><dialog><button>Inside</button></dialog>';
  const dialog = root.querySelector('dialog')!;
  root.querySelector('button')!.focus();
  await new Promise<void>((resolve) => setTimeout(resolve));
  expect(getActiveNativeModal(document) === null, 'no modal yet').to.equal(true);
  dialog.showModal();
  try {
    expect(getActiveNativeModal(document) === dialog, 'the opened modal, in the same task').to.equal(true);
  } finally {
    dialog.close();
  }
});

it('notices a library carrier that opens without moving focus', async () => {
  const root = await fixture<HTMLElement>(html`
    <div><button id="outside">Outside</button><dialog><button>Inside</button></dialog><span></span></div>
  `);
  const outside = root.querySelector<HTMLButtonElement>('#outside')!;
  const dialog = root.querySelector('dialog')!;
  const host = root.querySelector('span')!;
  outside.focus();
  await new Promise<void>((resolve) => setTimeout(resolve));
  expect(getActiveNativeModal(document) === null).to.equal(true);
  // A carrier keeps focus where it is by showing an inert dialog, then registers its context.
  const release = registerNativeModalContext(dialog, host);
  dialog.inert = true;
  dialog.showModal();
  dialog.inert = false;
  try {
    expect(getActiveNativeModal(document) === dialog).to.equal(true);
  } finally {
    release();
    dialog.close();
  }
  expect(getActiveNativeModal(document) === null).to.equal(true);
});


it('bounds discovery without allocating every descendant of a 10000-item shadow root', async () => {
  const host = await fixture<HTMLElement>(html`<div></div>`);
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = '<span></span>'.repeat(10000);
  await Promise.resolve();
  const query = root.querySelectorAll;
  const firstQuery = root.querySelector;
  let wholeQueries = 0;
  root.querySelector = function (...args: Parameters<ShadowRoot['querySelector']>) { wholeQueries++; return firstQuery.apply(this, args); };
  const next = TreeWalker.prototype.nextNode;
  let allocated = 0;
  let visited = 0;
  root.querySelectorAll = function (...args: Parameters<ShadowRoot['querySelectorAll']>) {
    const result = query.apply(this, args);
    allocated += result.length;
    return result;
  };
  TreeWalker.prototype.nextNode = function () { visited++; return next.call(this); };
  try {
    expect(getActiveNativeModal(document) === null).to.equal(true);
    recordScaleMeasurement('lr-graph', 'n=10000 native modal discovery', { allocated, visited, wholeQueries });
    expect(allocated).to.equal(0);
    expect(wholeQueries).to.equal(0);
    expect(visited).to.be.at.most(4100);
  } finally {
    root.querySelectorAll = query;
    root.querySelector = firstQuery;
    TreeWalker.prototype.nextNode = next;
  }
});

it('joins an existing page region without hit testing, and still finds the modal around a source', async () => {
  const root = await fixture<HTMLElement>(html`
    <div><button>Outside</button><dialog><button>Inside</button></dialog></div>
  `);
  const dialog = root.querySelector('dialog')!;
  const outside = root.querySelector('button')!;
  const first = acquireAnnouncementSink('polite', { source: outside });
  dialog.showModal();
  const sinks = [first];
  try {
    await new Promise<void>((resolve) => setTimeout(resolve));
    const hitTests = countHitTests(document, () => {
      sinks.push(acquireAnnouncementSink('polite', { source: outside }));
    });
    expect(hitTests).to.equal(0);
    expect(sinks[1]!.element.parentElement === document.body).to.equal(true);
    expect(sinks[1]!.announce('Behind the modal'), 'a source behind the modal stays silent').to.equal(false);
    const inside = acquireAnnouncementSink('polite', { source: dialog.querySelector('button')! });
    sinks.push(inside);
    expect(inside.element.parentElement === dialog).to.equal(true);
  } finally {
    for (const sink of sinks) sink.release();
    dialog.close();
  }
});
