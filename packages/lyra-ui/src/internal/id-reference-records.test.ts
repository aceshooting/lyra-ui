import { expect, fixture, html } from '@open-wc/testing';
import { idReferenceRecordsMatter } from './id-reference-records.js';

/** Collects the records one synchronous mutation of `root` produces. */
async function recordsOf(root: Node, mutate: () => void): Promise<MutationRecord[]> {
  const observer = new MutationObserver(() => undefined);
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['id'] });
  mutate();
  const records = observer.takeRecords();
  observer.disconnect();
  return records;
}

describe('idReferenceRecordsMatter', () => {
  it('ignores an unrelated removal while references live in several observed roots', async () => {
    const container = await fixture<HTMLElement>(html`<div><span id="light">Light</span><i id="other"></i><div id="host"></div></div>`);
    const shadow = container.querySelector('#host')!.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<span id="shaded">Shaded</span>';
    const light = container.querySelector('#light')!, shaded = shadow.querySelector('#shaded')!;
    const roots = new Set<Node>([document, shadow]);
    const records = await recordsOf(document, () => container.querySelector('#other')!.remove());
    expect(idReferenceRecordsMatter(records, new Set(['light']), new Set([light, shaded]), roots)).to.equal(false);
  });

  it('reports a reference that left every observed root', async () => {
    const container = await fixture<HTMLElement>(html`<div><span id="light">Light</span><i id="other"></i></div>`);
    const light = container.querySelector('#light')!;
    const detachedParent = document.createElement('div');
    const records = await recordsOf(document, () => {
      container.querySelector('#other')!.remove();
      detachedParent.append(light);
    });
    // The record batch names only the unrelated removal and the move; the root check catches the reference.
    expect(idReferenceRecordsMatter(records.filter(record => !record.removedNodes[0] || record.removedNodes[0] !== light), new Set(), new Set([light]), new Set<Node>([document]))).to.equal(true);
    expect(idReferenceRecordsMatter(records.filter(record => !record.removedNodes[0] || record.removedNodes[0] !== light), new Set(), new Set([light]), document)).to.equal(true);
  });
});

it('counts an added subtree past the scan budget as a change', async () => {
  const root = document.createElement('div');
  const added = document.createElement('div');
  added.innerHTML = '<i></i>'.repeat(600);
  const records = await recordsOf(root, () => root.append(added));
  expect(idReferenceRecordsMatter(records, new Set(['absent']), new Set())).to.equal(true);
});

it('counts a very large batch of separately added elements as a change', async () => {
  const root = await fixture<HTMLElement>(html`<div></div>`);
  const records = await recordsOf(root, () => root.append(...Array.from({ length: 600 }, () => document.createElement('i'))));
  expect(idReferenceRecordsMatter(records, new Set(['absent']), new Set())).to.equal(true);
});

it('knows a form by its id attribute when it has a field named id', async () => {
  const root = document.createElement('div');
  const form = document.createElement('form');
  form.id = 'order';
  form.innerHTML = '<input name="id">';
  const records = await recordsOf(root, () => root.append(form));
  expect(idReferenceRecordsMatter(records, new Set(['order']), new Set())).to.equal(true);
  expect(idReferenceRecordsMatter(records, new Set(['other']), new Set())).to.equal(false);
});
