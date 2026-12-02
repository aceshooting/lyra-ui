import { expect, waitUntil } from '@open-wc/testing';
import { observeIndexedLabelAssociations, replayIndexedLabelAssociations } from './external-label-association.js';

it('finishes outstanding label refreshes in a detached document and skips released controls', async () => {
  const doc = document.implementation.createHTMLDocument();
  const updates = new Map<number, number>();
  const registrations = Array.from({ length: 300 }, (_, index) => {
    const input = doc.createElement('input');
    doc.body.append(input);
    return observeIndexedLabelAssociations(input, () => updates.set(index, (updates.get(index) ?? 0) + 1));
  });
  try {
    expect(doc.defaultView).to.equal(null);
    replayIndexedLabelAssociations(doc, [], true);
    expect(updates.size).to.be.greaterThan(0);
    expect(updates.size).to.be.lessThan(registrations.length);
    registrations[299]!.disconnect();
    await waitUntil(() => updates.size === 299);
    expect(updates.has(299)).to.equal(false);
    expect([...updates.values()].every(count => count === 1)).to.equal(true);
  } finally { registrations.forEach(registration => registration.disconnect()); }
});

it('refreshes labels for both the former and current id after a control is renamed', async () => {
  const root = document.createElement('div');
  const label = document.createElement('label');
  label.htmlFor = 'first';
  label.textContent = 'Label';
  const first = document.createElement('input');
  const second = document.createElement('input');
  first.id = 'first';
  second.id = 'second';
  root.append(label, first, second);
  document.body.append(root);
  const changes = new Map<HTMLInputElement, number>();
  const registrations = [first, second].map(input => observeIndexedLabelAssociations(input,
    () => changes.set(input, input.labels?.length ?? 0)));
  try {
    first.removeAttribute('id');
    second.id = 'first';
    await waitUntil(() => changes.size === 2);
    expect(changes.get(first)).to.equal(0);
    expect(changes.get(second)).to.equal(1);
  } finally { registrations.forEach(registration => registration.disconnect()); root.remove(); }
});
