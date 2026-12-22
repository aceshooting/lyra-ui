import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { acquireAriaDescription } from './aria-controls.js';
import { subscribeInheritedAttributes } from './inherited-attribute-hub.js';
import { acquireNativeControlDescription } from './native-control-description.js';
import { tag } from './prefix.js';
import type { LyraElement } from './lyra-element.js';
import '../components/lr-button.js';
import '../components/lr-combobox.js';
import '../components/lr-select.js';
import '../components/lr-color-picker.js';
import '../components/lr-date-input.js';
import '../components/lr-locale-picker.js';

const entries = [
  ['lr-button', '[part~="button"]'],
  ['lr-combobox', '[part="combobox-input"]'],
  ['lr-select', '[part="trigger"]'],
  ['lr-color-picker', '[part="trigger"]'],
  ['lr-date-input', 'input'],
  ['lr-locale-picker', '[part="trigger"]'],
] as const;

for (const [tag, selector] of entries) {
  it(`${tag} composes live external/local guidance with independent description owners`, async () => {
    const root = await fixture<HTMLElement>(html`<div><p id="owned-external">External</p><p id="owned-next">Next external</p><p id="generated-first">First generated</p><p id="generated-second">Second generated</p></div>`);
    const element = document.createElement(tag) as LyraElement;
    element.setAttribute('aria-describedby', 'owned-external');
    if (tag === 'lr-locale-picker') element.setAttribute('without-flags', '');
    element.setAttribute('hint', 'Local hint');
    element.setAttribute('error-text', 'Local error');
    if (tag === 'lr-button') {
      element.removeAttribute('hint');
      element.removeAttribute('error-text');
    }
    root.append(element);
    await element.updateComplete;
    const target = element.shadowRoot!.querySelector<HTMLElement>(selector);
    if (!target) throw new Error(`Missing semantic target for ${tag}`);
    const refs = () => (target.ariaDescribedByElements ?? []).map(value => value.id);
    const first = root.querySelector<HTMLElement>('#generated-first')!;
    const second = root.querySelector<HTMLElement>('#generated-second')!;
    const firstLease = acquireAriaDescription(target, [first]);
    const secondLease = acquireAriaDescription(target, [second]);
    try {
      expect(refs()[0]).to.equal('owned-external');
      expect(refs().slice(-2)).to.deep.equal(['generated-first', 'generated-second']);
      const local = refs().filter(id => !['owned-external', 'generated-first', 'generated-second'].includes(id));
      if (tag !== 'lr-button') expect(local.length).to.be.greaterThan(0);
      element.setAttribute('aria-describedby', 'owned-next missing owned-next');
      await waitUntil(() => refs()[0] === 'owned-next', 'host changes precede local and generated guidance');
      expect(refs()).to.deep.equal(['owned-next', ...local, 'generated-first', 'generated-second']);
      firstLease.release();
      expect(refs()).to.deep.equal(['owned-next', ...local, 'generated-second']);
      element.removeAttribute('aria-describedby');
      await waitUntil(() => !refs().includes('owned-next'), 'external removal preserves local and generated descriptions');
      expect(refs()).to.deep.equal([...local, 'generated-second']);
      secondLease.release();
      expect(refs()).to.deep.equal(local);
    } finally {
      firstLease.release();
      secondLease.release();
    }
  });
}

it('does not rewrite an unchanged description projection when its owner updates', async () => {
  const root = await fixture<HTMLElement>(
    html`<div><p id="projection-external">External</p><p id="projection-local">Local</p></div>`,
  );
  const host = document.createElement('div');
  host.setAttribute('aria-describedby', 'projection-external');
  const target = document.createElement('button');
  root.append(host, target);
  const lease = acquireNativeControlDescription(host, target, () => 'projection-local');
  const recorder = new MutationObserver(() => undefined);
  recorder.observe(target, { attributes: true });
  try {
    lease.update(target);
    lease.update(target);
    expect(recorder.takeRecords().length, 'an identical refresh writes nothing').to.equal(0);
    const ids = () => (target.ariaDescribedByElements ?? []).map((element) => element.id);
    expect(ids()).to.deep.equal(['projection-external', 'projection-local']);

    host.setAttribute('aria-describedby', 'projection-local');
    lease.update(target);
    expect(ids(), 'a real change still applies').to.deep.equal(['projection-local']);
  } finally {
    recorder.disconnect();
    lease.release();
  }
});

it('multiplexes root observation across instances and ignores unrelated DOM mutations', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const view = frame.contentWindow!;
  const doc = frame.contentDocument!;
  doc.body.innerHTML =
    '<div id="stage"><p id="desc-a">A</p><p id="desc-b">B</p><span id="unrelated">U</span></div>';
  const stage = doc.getElementById('stage')!;
  const descA = doc.getElementById('desc-a')!;
  const unrelated = doc.getElementById('unrelated')!;
  const original = Object.getOwnPropertyDescriptor(view, 'MutationObserver');
  const NativeObserver = Reflect.get(view, 'MutationObserver') as typeof MutationObserver;
  let rootObservers = 0;
  let hostObservers = 0;
  class TrackingObserver extends NativeObserver {
    override observe(target: Node, options?: MutationObserverInit): void {
      if (target === doc || target === doc.documentElement) rootObservers += 1;
      else hostObservers += 1;
      super.observe(target, options);
    }
  }
  Object.defineProperty(view, 'MutationObserver', { configurable: true, value: TrackingObserver });
  const leases: Array<ReturnType<typeof acquireNativeControlDescription>> = [];
  let readsA = 0;
  let readsB = 0;
  try {
    const hostA = doc.createElement('div');
    hostA.setAttribute('aria-describedby', 'desc-a');
    const targetA = doc.createElement('button');
    const hostB = doc.createElement('div');
    hostB.setAttribute('aria-describedby', 'desc-b');
    const targetB = doc.createElement('button');
    const hostC = doc.createElement('div');
    hostC.setAttribute('aria-describedby', 'desc-missing');
    const targetC = doc.createElement('button');
    stage.append(hostA, targetA, hostB, targetB, hostC, targetC);

    leases.push(acquireNativeControlDescription(hostA, targetA, () => { readsA += 1; return ''; }));
    leases.push(acquireNativeControlDescription(hostB, targetB, () => { readsB += 1; return ''; }));
    leases.push(acquireNativeControlDescription(hostC, targetC, () => ''));

    expect(hostObservers, 'each instance keeps its lightweight host-only observer').to.equal(3);
    expect(rootObservers, 'all instances share one root hub observer').to.equal(1);

    const baselineA = readsA;
    const baselineB = readsB;
    unrelated.id = 'still-unrelated';
    const noise = doc.createElement('div');
    noise.innerHTML = '<span id="other-noise">Noise</span>';
    stage.append(noise);
    noise.remove();
    await new Promise<void>((resolve) => setTimeout(resolve));
    expect(readsA, 'unrelated id and childList mutations do not refresh lease A').to.equal(baselineA);
    expect(readsB, 'unrelated id and childList mutations do not refresh lease B').to.equal(baselineB);

    descA.id = 'desc-a-renamed';
    await waitUntil(() => (targetA.ariaDescribedByElements ?? []).length === 0, 'renaming a referenced id refreshes its lease');
    expect(readsA).to.be.greaterThan(baselineA);
    expect(readsB, 'renaming desc-a does not refresh unrelated lease B').to.equal(baselineB);

    const late = doc.createElement('p');
    late.id = 'desc-missing';
    stage.append(late);
    await waitUntil(() => (targetC.ariaDescribedByElements ?? []).some((el) => el.id === 'desc-missing'), 'inserting a missing referenced id refreshes lease C');
  } finally {
    for (const lease of leases) lease.release();
    if (original) Object.defineProperty(view, 'MutationObserver', original);
    else Reflect.deleteProperty(view, 'MutationObserver');
  }
});

for (const reentry of ['release', 'update'] as const) {
  it(`leaves no root observer behind when another subscriber calls ${reentry}() during a root change`, async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const view = frame.contentWindow!;
    const doc = frame.contentDocument!;
    const original = Object.getOwnPropertyDescriptor(view, 'MutationObserver');
    const NativeObserver = Reflect.get(view, 'MutationObserver') as typeof MutationObserver;
    const live = new Map<MutationObserver, Set<Node>>();
    class TrackingObserver extends NativeObserver {
      override observe(target: Node, options?: MutationObserverInit): void {
        live.set(this, (live.get(this) ?? new Set<Node>()).add(target));
        super.observe(target, options);
      }
      override disconnect(): void {
        live.delete(this);
        super.disconnect();
      }
    }
    const observes = (node: Node) => [...live.values()].some((targets) => targets.has(node));
    Object.defineProperty(view, 'MutationObserver', { configurable: true, value: TrackingObserver });
    const [rootA, rootB] = [0, 1].map(() => {
      const root = doc.body.appendChild(doc.createElement('div')).attachShadow({ mode: 'open' });
      root.innerHTML = '<p id="described">Hint</p><span></span>';
      return root;
    }) as [ShadowRoot, ShadowRoot];
    const host = doc.createElement('div');
    host.setAttribute('aria-describedby', 'described');
    const target = doc.createElement('button');
    host.append(target);
    rootA.append(host);
    const lease = acquireNativeControlDescription(host, target, () => '');
    let reentries = 0;
    const stopSibling = subscribeInheritedAttributes(rootA, TrackingObserver, {
      attributes: ['id'],
      changed: () => {
        reentries += 1;
        if (reentry === 'release') lease.release();
        else lease.update(target);
      },
    });
    try {
      rootA.querySelector('span')!.id = 'pending-record';
      rootB.append(host);
      lease.update(target);
      expect(reentries, 'the pending record reached the other subscriber').to.equal(1);
      expect(observes(rootB)).to.equal(reentry === 'update');
      if (reentry === 'update') {
        rootB.querySelector('p')!.id = 'renamed';
        await waitUntil(() => (target.ariaDescribedByElements ?? []).length === 0, 'the new root is observed');
      }
      lease.release();
      expect(observes(rootB), 'released with the lease').to.equal(false);
    } finally {
      lease.release();
      stopSibling?.();
      if (original) Object.defineProperty(view, 'MutationObserver', original);
      else Reflect.deleteProperty(view, 'MutationObserver');
    }
  });
}

it('bounds the id scan over a whole mutation batch instead of per added node', async () => {
  const root = await fixture<HTMLElement>(html`<div><p id="batch-hint">Hint</p></div>`);
  const host = document.createElement('div');
  host.setAttribute('aria-describedby', 'batch-hint');
  const target = document.createElement('button');
  root.append(host, target);
  let reads = 0;
  const lease = acquireNativeControlDescription(host, target, () => { reads += 1; return ''; });
  const subtree = (size: number) => {
    const wrapper = document.createElement('div');
    for (let index = 0; index < size; index += 1) wrapper.append(document.createElement('span'));
    return wrapper;
  };
  try {
    await new Promise<void>((resolve) => setTimeout(resolve));
    const baseline = reads;
    root.append(subtree(20), subtree(20));
    await new Promise<void>((resolve) => setTimeout(resolve));
    expect(reads, 'a small unrelated batch is ruled out by scanning it').to.equal(baseline);
    // Every subtree is small, but together they exceed the scan limit: resolving the few
    // referenced ids once is cheaper than reading the rest.
    root.append(...Array.from({ length: 12 }, () => subtree(100)));
    await new Promise<void>((resolve) => setTimeout(resolve));
    expect(reads, 'a large batch refreshes once instead of scanning every subtree').to.equal(baseline + 1);
  } finally {
    lease.release();
  }
});

it('avoids allocating a per-instance MutationObserver for a LyraElement without aria-describedby and still reacts when set later', async () => {
  const root = await fixture<HTMLElement>(html`<div><p id="late-button-tip">Helpful tip</p></div>`);
  const origObserve = MutationObserver.prototype.observe;
  let hostObserveCalls = 0;
  const button = document.createElement(tag('button')) as LyraElement;
  MutationObserver.prototype.observe = function tracked(target: Node, options?: MutationObserverInit): void {
    if (target === button && options?.attributeFilter?.includes('aria-describedby')) {
      hostObserveCalls += 1;
    }
    return origObserve.call(this, target, options);
  };
  try {
    button.textContent = 'Save';
    root.append(button);
    await button.updateComplete;
    expect(hostObserveCalls, 'no per-instance aria-describedby MutationObserver while absent').to.equal(0);

    button.setAttribute('aria-describedby', 'late-button-tip');
    await button.updateComplete;
    const base = button.shadowRoot!.querySelector<HTMLElement>('[part~="button"]')!;
    await waitUntil(
      () => (base.ariaDescribedByElements ?? []).some((el) => el.id === 'late-button-tip'),
      'later aria-describedby write still projects onto the native button',
    );
  } finally {
    MutationObserver.prototype.observe = origObserve;
  }
});
