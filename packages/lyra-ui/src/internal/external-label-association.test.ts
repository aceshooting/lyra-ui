import { expect, waitUntil } from '@open-wc/testing';
import { bindExternalLabelForTest } from '../../test/lazy-runtime-bindings.js';
import { observeIndexedLabelAssociations, replayIndexedLabelAssociations } from './external-label-association.js';

bindExternalLabelForTest();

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
    const detachedLabel = doc.createElement('label');
    doc.body.append(detachedLabel);
    registrations[0]!.update([detachedLabel]);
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

it('observes label-content attributes only on associated labels, not across the root', async () => {
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'open' });
  const label = document.createElement('label');
  label.htmlFor = 'field';
  label.innerHTML = 'Name <span id="hint">required</span><img alt="icon">';
  const control = document.createElement('input');
  control.id = 'field';
  const unrelated = document.createElement('div');
  shadow.append(label, control, unrelated);
  document.body.append(host);

  const observedFilters: Array<{ target: Node; filter: readonly string[] | undefined }> = [];
  const NativeObserver = window.MutationObserver;
  class RecordingObserver extends NativeObserver {
    override observe(target: Node, options?: MutationObserverInit): void {
      observedFilters.push({ target, filter: options?.attributeFilter });
      super.observe(target, options);
    }
  }
  window.MutationObserver = RecordingObserver as typeof MutationObserver;
  let notifications = 0;
  let secondNotifications = 0;
  let firstReg: ReturnType<typeof observeIndexedLabelAssociations> | undefined;
  let secondReg: ReturnType<typeof observeIndexedLabelAssociations> | undefined;
  try {
    firstReg = observeIndexedLabelAssociations(control, () => { notifications++; });
    secondReg = observeIndexedLabelAssociations(control, () => { secondNotifications++; });
    const rootObs = observedFilters.find((entry) => entry.target === shadow);
    expect(rootObs?.filter).to.deep.equal(['for', 'id', 'type']);

    firstReg.update([label, label]);
    secondReg.update([label]);
    const labelObs = observedFilters.filter((entry) => entry.target === label);
    expect(labelObs.length).to.equal(1);
    expect(labelObs[0]?.filter).to.deep.equal(['hidden', 'inert', 'aria-hidden', 'aria-label', 'alt']);

    // Unrelated document mutations outside the label must not trigger notifications.
    unrelated.hidden = true;
    unrelated.setAttribute('aria-hidden', 'true');
    // Toggling attributes on the <label> itself (rather than descendants) is ignored.
    label.hidden = true;
    label.hidden = false;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(notifications).to.equal(0);

    // Descendant label-content attribute mutations notify every control sharing that label.
    const hint = label.querySelector('#hint') as HTMLSpanElement;
    hint.hidden = true;
    await waitUntil(() => notifications === 1 && secondNotifications === 1);

    const img = label.querySelector('img')!;
    img.alt = 'help';
    await waitUntil(() => notifications === 2 && secondNotifications === 2);

    // Dropping the label from one control keeps observing for the sibling; dropping both stops it.
    firstReg.update([]);
    hint.setAttribute('aria-hidden', 'true');
    await waitUntil(() => secondNotifications === 3);
    expect(notifications).to.equal(2);

    secondReg.update([]);
    hint.setAttribute('aria-label', 'override');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(secondNotifications).to.equal(3);
  } finally {
    firstReg?.disconnect();
    secondReg?.disconnect();
    window.MutationObserver = NativeObserver;
    host.remove();
  }
});

it('survives forms whose controls shadow localName, getAttribute, firstChild, nextSibling and parentNode', async () => {
  const container = document.createElement('div');
  container.innerHTML = '<label for="shadowed-target">Label</label><div id="shadowed-target"></div>';
  document.body.append(container);
  const target = container.querySelector<HTMLElement>('#shadowed-target')!;
  let errors = 0;
  const onError = () => { errors += 1; };
  window.addEventListener('error', onError);
  const sub = observeIndexedLabelAssociations(target, () => {});
  try {
    const form = document.createElement('form');
    form.innerHTML =
      '<input name="localName"><input name="getAttribute"><input name="firstChild">' +
      '<input name="nextSibling"><input name="parentNode"><input name="nodeType">';
    container.append(form);
    form.id = 'shadowed-form';
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(errors).to.equal(0);
  } finally {
    sub.disconnect();
    window.removeEventListener('error', onError);
    container.remove();
  }
});
