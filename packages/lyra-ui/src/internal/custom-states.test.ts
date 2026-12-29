import { expect } from '@open-wc/testing';
import { hasCustomState, setCustomState, syncValidityStates } from './custom-states.js';

class StatesProbe extends HTMLElement {
  readonly internals = this.attachInternals();
}
customElements.define('lr-custom-states-probe', StatesProbe);

/** A `states` set from an engine that rejects undashed names, or from a hostile shim. */
function rejectingInternals(): ElementInternals {
  const reject = (): never => {
    throw new DOMException('Invalid state name', 'SyntaxError');
  };
  return { states: { add: reject, delete: reject, has: reject } } as unknown as ElementInternals;
}

describe('custom states', () => {
  it('reads a state through the same guards that write it', () => {
    const probe = document.createElement('lr-custom-states-probe') as StatesProbe;
    expect(hasCustomState(probe.internals, 'user-invalid')).to.equal(false);
    setCustomState(probe.internals, 'user-invalid', true);
    expect(hasCustomState(probe.internals, 'user-invalid')).to.equal(true);
    setCustomState(probe.internals, 'user-invalid', false);
    expect(hasCustomState(probe.internals, 'user-invalid')).to.equal(false);
  });

  it('writes, reads and clears every state name that it tracks, each on its own', () => {
    const { internals } = document.createElement('lr-custom-states-probe') as StatesProbe;
    const names = ['required', 'optional', 'valid', 'invalid', 'user-valid', 'user-invalid', 'disabled', 'blank',
      'checked', 'indeterminate', 'icon-button', 'link', 'loading'];
    const present = () => names.filter((name) => hasCustomState(internals, name));
    names.forEach((name, index) => {
      setCustomState(internals, name, true);
      expect(present()).to.deep.equal(names.slice(0, index + 1));
    });
    names.forEach((name, index) => {
      setCustomState(internals, name, false);
      expect(present()).to.deep.equal(names.slice(index + 1));
    });
  });

  it('keeps reading the first state set when the engine later hands out a fresh empty wrapper', () => {
    // Simulates WebKit collecting an unreferenced CustomStateSet wrapper: the replacement reads back
    // empty although the element still matches :state().
    const probe = document.createElement('lr-custom-states-probe') as StatesProbe;
    document.body.append(probe);
    try {
      setCustomState(probe.internals, 'collapsed', true);
      Object.defineProperty(probe.internals, 'states', { configurable: true, get: () => new Set<string>() });
      expect(hasCustomState(probe.internals, 'collapsed')).to.equal(true);
      expect(probe.matches(':state(collapsed)')).to.equal(true);
      setCustomState(probe.internals, 'collapsed', false);
      expect(hasCustomState(probe.internals, 'collapsed')).to.equal(false);
      expect(probe.matches(':state(collapsed)')).to.equal(false);
    } finally {
      probe.remove();
    }
  });

  it('treats missing internals, a missing CustomStateSet and a rejecting engine as an absent state', () => {
    expect(hasCustomState(undefined, 'blank')).to.equal(false);
    expect(hasCustomState({} as ElementInternals, 'blank')).to.equal(false);
    const rejecting = rejectingInternals();
    expect(() => setCustomState(rejecting, 'blank', true)).to.not.throw();
    expect(hasCustomState(rejecting, 'blank')).to.equal(false);
  });

  it('skips redundant CustomStateSet mutations for unchanged tracked states', () => {
    const calls: string[] = [];
    const backing = new Set<string>();
    const fakeInternals = {
      validity: { valid: true },
      states: {
        add(name: string) { calls.push(`+${name}`); backing.add(name); },
        delete(name: string) { calls.push(`-${name}`); return backing.delete(name); },
        has(name: string) { return backing.has(name); },
      },
    } as unknown as ElementInternals;

    setCustomState(fakeInternals, 'disabled', false);
    setCustomState(fakeInternals, 'loading', false);
    syncValidityStates(fakeInternals, { required: false, hasInteracted: false, barred: false });
    expect(calls).to.deep.equal(['+optional', '+valid']);

    calls.length = 0;
    setCustomState(fakeInternals, 'disabled', false);
    syncValidityStates(fakeInternals, { required: false, hasInteracted: false, barred: false });
    expect(calls).to.deep.equal([]);

    setCustomState(fakeInternals, 'disabled', true);
    syncValidityStates(fakeInternals, { required: true, hasInteracted: true, barred: false });
    expect(calls).to.deep.equal(['+disabled', '+required', '-optional', '+user-valid']);
  });
});

it('ignores a state write without element internals', () => {
  expect(() => setCustomState(undefined, 'user-invalid', true)).not.to.throw();
  expect(hasCustomState(undefined, 'user-invalid')).to.equal(false);
});
