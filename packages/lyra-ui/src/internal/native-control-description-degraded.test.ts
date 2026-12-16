import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { acquireNativeControlDescription } from './native-control-description.js';

async function stage(): Promise<{ host: HTMLElement; control: HTMLInputElement }> {
  const root = await fixture<HTMLElement>(html`<div><p id="outer">Outer</p><p id="next">Next</p>
    <section aria-describedby="outer"><p id="local">Local</p><input></section></div>`);
  return { host: root.querySelector('section')!, control: root.querySelector('input')! };
}

describe('native control description fallbacks', () => {
  it('keeps the local ids where the engine has no reflected description elements', async () => {
    const { host, control } = await stage();
    const native = Object.getOwnPropertyDescriptor(Element.prototype, 'ariaDescribedByElements');
    if (native) Reflect.deleteProperty(Element.prototype, 'ariaDescribedByElements');
    try {
      const lease = acquireNativeControlDescription(host, control, () => 'local');
      expect(control.getAttribute('aria-describedby')!.split(' ')).to.include('local');
      lease.update(control);
      expect(control.getAttribute('aria-describedby')!.split(' ')).to.include('local');
      lease.release();
      lease.update(control);
      lease.release();
    } finally {
      if (native) Object.defineProperty(Element.prototype, 'ariaDescribedByElements', native);
    }
  });

  it('stops following the host while its realm is unreadable and follows it again afterwards', async () => {
    const { host, control } = await stage();
    const lease = acquireNativeControlDescription(host, control, () => 'local');
    const described = (): string => [control.getAttribute('aria-describedby'), ...(control.ariaDescribedByElements ?? []).map((node) => node.id)].join(' ');
    try {
      const real = host.ownerDocument;
      const unreadable = new Proxy(real, { get(target, key) {
        if (key === 'defaultView') throw new Error('realm gone');
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      } });
      Object.defineProperty(host, 'ownerDocument', { configurable: true, get: () => unreadable });
      expect(() => lease.update(control)).to.not.throw();
      Reflect.deleteProperty(host, 'ownerDocument');
      lease.update(control);
      host.setAttribute('aria-describedby', 'next');
      await waitUntil(() => described().includes('next'));
      expect(described()).to.include('local');
    } finally { lease.release(); }
  });
});
