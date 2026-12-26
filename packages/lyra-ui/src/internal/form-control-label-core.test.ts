import { expect } from '@open-wc/testing';
import {
  captureFormInternals,
  observeExternalLabelAssociations,
  registerHostExternalLabelPublisher,
  resolveExternalLabels,
  resolveExternalLabelText,
  publishHostExternalLabels,
  subscribeHostExternalLabels,
  unregisterHostExternalLabelPublisher,
} from './form-control-label-core.js';

describe('form-control-label-core zero-label root fast path', () => {
  it('skips ElementInternals.labels reads on lean roots with zero <label> elements and immediately sees a same-task label insertion', () => {
    const shadowHost = document.createElement('div');
    document.body.append(shadowHost);
    const root = shadowHost.attachShadow({ mode: 'open' });
    const control = document.createElement('div');
    control.id = 'fast-path-control';
    root.append(control);

    let nativeReads = 0;
    const fakeLabels: HTMLLabelElement[] = [];
    const fakeInternals = {
      get labels() {
        nativeReads += 1;
        return fakeLabels as unknown as NodeList;
      },
    } as unknown as ElementInternals;
    captureFormInternals(control, fakeInternals);

    const subscription = observeExternalLabelAssociations(control, () => {});
    try {
      // First resolution initializes hasAnyLabel = false on the lean shadow root without touching internals.labels.
      expect(resolveExternalLabels(control).length).to.equal(0);
      expect(resolveExternalLabels(control).length).to.equal(0);
      expect(nativeReads, 'zero-label root must not touch ElementInternals.labels').to.equal(0);

      // Appending unrelated elements in the same task keeps the O(1) fast path intact.
      const sibling = document.createElement('button');
      root.append(sibling);
      expect(resolveExternalLabels(control).length).to.equal(0);
      expect(nativeReads, 'unrelated insertion keeps zero-label fast path').to.equal(0);

      // Inserting a <label> in the same task (before MutationObserver microtask delivery) is detected immediately.
      const label = document.createElement('label');
      label.htmlFor = control.id;
      label.textContent = 'Inserted synchronously';
      fakeLabels.push(label);
      root.append(label);

      const resolved = resolveExternalLabels(control);
      expect(resolved.length).to.equal(1);
      expect(resolveExternalLabelText(resolved, control)).to.equal('Inserted synchronously');
      expect(nativeReads).to.equal(1);
    } finally {
      subscription.disconnect();
      shadowHost.remove();
    }
  });

  it('short-circuits resolveExternalLabelText for an empty label list', () => {
    expect(resolveExternalLabelText([])).to.equal('');
  });

  it('drains batch-mount mutation records once on initial zero-label check across many controls', () => {
    const shadowHost = document.createElement('div');
    document.body.append(shadowHost);
    const root = shadowHost.attachShadow({ mode: 'open' });
    const controls: HTMLElement[] = [];
    const subscriptions: ReturnType<typeof observeExternalLabelAssociations>[] = [];
    try {
      for (let index = 0; index < 40; index += 1) {
        const control = document.createElement('div');
        root.append(control);
        controls.push(control);
        subscriptions.push(observeExternalLabelAssociations(control, () => {}));
      }
      for (const control of controls) {
        expect(resolveExternalLabels(control).length).to.equal(0);
      }
    } finally {
      for (const sub of subscriptions) sub.disconnect();
      shadowHost.remove();
    }
  });

  it('promotes a lazy external-label hub cleanly when a subscriber attaches later', () => {
    const host = document.createElement('div');
    document.body.append(host);
    registerHostExternalLabelPublisher(host);
    try {
      publishHostExternalLabels(host, [], '');
      const seen: string[] = [];
      const sub = subscribeHostExternalLabels(host, (_labels, text) => seen.push(text ?? ''));
      const label = document.createElement('label');
      label.textContent = 'Account';
      publishHostExternalLabels(host, [label], 'Account');
      sub.unsubscribe();
      expect(seen).to.deep.equal(['Account']);
    } finally {
      unregisterHostExternalLabelPublisher(host);
      host.remove();
    }
  });
});

it('ignores a finished subscription and a publication for a host nobody observes', () => {
  const host = document.createElement('div');
  document.body.append(host);
  try {
    const subscription = observeExternalLabelAssociations(host, () => {});
    subscription.disconnect();
    subscription.update([document.createElement('label')]);
    subscription.disconnect();
    unregisterHostExternalLabelPublisher(host);
    publishHostExternalLabels(host, [], 'ignored');
    let published = 0;
    subscribeHostExternalLabels(host, () => { published += 1; }).unsubscribe();
    expect(published).to.equal(0);
  } finally {
    host.remove();
  }
});
