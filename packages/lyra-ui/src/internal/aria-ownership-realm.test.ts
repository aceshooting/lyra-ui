import { expect } from '@open-wc/testing';
import { acquireAriaOwnership, type AriaOwnershipLease } from './aria-ownership.js';

function withFrameTarget(run: (target: HTMLElement, view: Window & typeof globalThis) => void): void {
  const frame = document.body.appendChild(document.createElement('iframe'));
  try {
    const target = frame.contentDocument!.body.appendChild(frame.contentDocument!.createElement('button'));
    run(target, frame.contentWindow as Window & typeof globalThis);
  } finally {
    frame.remove();
  }
}

describe('aria ownership in a realm without a working MutationObserver', () => {
  const broken: ReadonlyArray<readonly [string, PropertyDescriptor]> = [
    ['missing', { value: undefined }],
    ['unreadable', { get() { throw new Error('blocked'); } }],
    ['unconstructable', { value: class { constructor() { throw new Error('blocked'); } } }],
    ['unable to observe', { value: class {
      observe(): void { throw new Error('blocked'); }
      disconnect(): void { throw new Error('blocked'); }
      takeRecords(): MutationRecord[] { throw new Error('blocked'); }
    } }],
  ];
  for (const [name, descriptor] of broken) {
    it(`applies, updates and restores attributes when the observer is ${name}`, () => {
      withFrameTarget((target, view) => {
        Object.defineProperty(view, 'MutationObserver', { configurable: true, ...descriptor });
        target.setAttribute('aria-label', 'Authored');
        const lease = acquireAriaOwnership(target, { attributes: { 'aria-label': 'One' } });
        expect(target.getAttribute('aria-label')).to.equal('One');
        lease.update(target, { attributes: { 'aria-label': 'Two', 'aria-expanded': 'true' } });
        expect([target.getAttribute('aria-label'), target.getAttribute('aria-expanded')]).to.deep.equal(['Two', 'true']);
        lease.release();
        expect([target.getAttribute('aria-label'), target.hasAttribute('aria-expanded')]).to.deep.equal(['Authored', false]);
      });
    });
  }

  it('restores everything when the lease is released while its observer is being replaced', () => {
    withFrameTarget((target, view) => {
      const lease = acquireAriaOwnership(null, {});
      let created = 0;
      let observing = 0;
      Object.defineProperty(view, 'MutationObserver', { configurable: true, value: class {
        constructor() { if (++created === 2) lease.release(); }
        // The first observer never starts, so the next update replaces it.
        observe(): void { if (created === 1) throw new Error('blocked'); observing++; }
        disconnect(): void { observing = Math.max(0, observing - 1); }
        takeRecords(): MutationRecord[] { return []; }
      } });
      lease.update(target, { attributes: { 'aria-expanded': 'false' } });
      lease.update(target, { attributes: { 'aria-expanded': 'true' } });
      expect([created, observing, target.hasAttribute('aria-expanded')]).to.deep.equal([2, 0, false]);
      lease.update(target, { attributes: { 'aria-expanded': 'true' } });
      expect(target.hasAttribute('aria-expanded'), 'a released lease stays released').to.equal(false);
    });
  });

  it('restores everything when the target releases its lease from an attribute callback', () => {
    let lease: AriaOwnershipLease | undefined;
    class ReleasingTarget extends HTMLElement {
      static readonly observedAttributes = ['aria-label'];
      attributeChangedCallback(_name: string, _old: string | null, value: string | null): void {
        if (value === null) lease?.release();
      }
    }
    customElements.define('aria-ownership-releasing-target', ReleasingTarget);
    const target = document.body.appendChild(new ReleasingTarget());
    try {
      lease = acquireAriaOwnership(target, { attributes: { 'aria-label': 'One', 'aria-expanded': 'true' } });
      lease.update(target, { attributes: { 'aria-expanded': 'true' } });
      expect([target.hasAttribute('aria-label'), target.hasAttribute('aria-expanded')]).to.deep.equal([false, false]);
    } finally {
      target.remove();
    }
  });

  for (const authored of [null, 'Authored']) {
    it(`restores ${authored ?? 'no'} label when a generated write makes the target release its lease`, () => {
      const releaseOn = { value: '' };
      let lease: AriaOwnershipLease | undefined;
      class GeneratedWriteTarget extends HTMLElement {
        static readonly observedAttributes = ['aria-label'];
        attributeChangedCallback(_name: string, _old: string | null, value: string | null): void {
          if (value === releaseOn.value) lease?.release();
        }
      }
      customElements.define(`aria-ownership-write-target-${authored ? 'authored' : 'plain'}`, GeneratedWriteTarget);
      const control = document.body.appendChild(Object.assign(document.createElement('section'), { id: 'aria-write-control' }));
      try {
        // On the first write of the lease, and on a later one.
        for (const value of ['One', 'Two']) {
          const target = document.body.appendChild(new GeneratedWriteTarget());
          if (authored !== null) target.setAttribute('aria-label', authored);
          releaseOn.value = value;
          lease = acquireAriaOwnership(null, {});
          lease.update(target, { attributes: { 'aria-label': 'One', 'aria-expanded': 'true' }, controls: [control] });
          lease.update(target, { attributes: { 'aria-label': 'Two', 'aria-expanded': 'true' }, controls: [control] });
          expect([target.getAttribute('aria-label'), target.hasAttribute('aria-expanded'), target.hasAttribute('aria-controls')], value)
            .to.deep.equal([authored, false, false]);
          target.remove();
        }
      } finally {
        control.remove();
      }
    });
  }

  it('leaves the first trigger clean when an ARIA write there moves the lease to another trigger', () => {
    let lease: AriaOwnershipLease | undefined;
    let other: HTMLElement | undefined;
    class RetargetingTarget extends HTMLElement {
      static readonly observedAttributes = ['aria-expanded'];
      attributeChangedCallback(_name: string, _old: string | null, value: string | null): void {
        if (value === 'true' && other) lease?.update(other, { attributes: { 'aria-expanded': 'false' } });
      }
    }
    customElements.define('aria-ownership-retargeting-target', RetargetingTarget);
    const control = document.body.appendChild(Object.assign(document.createElement('section'), { id: 'aria-retarget-control' }));
    const description = document.body.appendChild(Object.assign(document.createElement('p'), { id: 'aria-retarget-note', textContent: 'Note' }));
    const first = document.body.appendChild(new RetargetingTarget());
    other = document.body.appendChild(document.createElement('button'));
    const generated = (element: HTMLElement): string[] => element.getAttributeNames().filter(name => name.startsWith('aria-'));
    try {
      lease = acquireAriaOwnership(null, {});
      lease.update(first, { attributes: { 'aria-expanded': 'true' }, controls: [control], descriptions: [description] });
      expect(lease.target === other).to.equal(true);
      expect(generated(first)).to.deep.equal([]);
      expect([other.getAttribute('aria-expanded'), other.hasAttribute('aria-controls'), other.hasAttribute('aria-describedby')])
        .to.deep.equal(['false', false, false]);
      lease.release();
      expect([generated(first), generated(other)]).to.deep.equal([[], []]);
    } finally {
      for (const element of [control, description, first, other]) element.remove();
    }
  });

  it('restores a label the author wrote while the lease was active', () => {
    const target = document.body.appendChild(document.createElement('button'));
    try {
      const lease = acquireAriaOwnership(target, { attributes: { 'aria-label': 'One' } });
      target.setAttribute('aria-label', 'Authored');
      lease.update(target, { attributes: { 'aria-label': 'Two' } });
      target.setAttribute('aria-label', 'Two');
      lease.release();
      expect(target.getAttribute('aria-label'), 'an author write of the generated value still counts').to.equal('Two');
    } finally {
      target.remove();
    }
  });

  it('keeps the remaining owner when one of two owners leaves, and restores the authored value last', () => {
    const target = document.body.appendChild(document.createElement('button'));
    try {
      target.setAttribute('aria-label', 'Authored');
      const first = acquireAriaOwnership(target, { attributes: { 'aria-label': 'First' } });
      const second = acquireAriaOwnership(target, { attributes: { 'aria-label': 'Second' } });
      second.release();
      expect(target.getAttribute('aria-label')).to.equal('First');
      first.release();
      first.release();
      expect(target.getAttribute('aria-label')).to.equal('Authored');
    } finally {
      target.remove();
    }
  });
});
