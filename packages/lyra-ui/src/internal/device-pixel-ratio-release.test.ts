import { expect } from '@open-wc/testing';
import { watchDevicePixelRatio } from './owned-observer.js';

it('stops reporting after disposal even when the window refuses to release the listener', () => {
  for (const refuses of [false, true, true]) {
    const listeners: (() => void)[] = [];
    const view = {
      devicePixelRatio: 2,
      matchMedia: () => ({
        addEventListener: (_type: string, listener: () => void) => { listeners.push(listener); },
        removeEventListener: () => { if (refuses) throw new Error('window closed'); },
      }),
    } as unknown as Window;
    let changes = 0;
    const dispose = watchDevicePixelRatio(view, () => { changes += 1; });
    listeners.at(-1)!();
    expect([changes, listeners.length]).to.deep.equal([1, 2]);
    expect(dispose).to.not.throw();
    for (const listener of listeners) listener();
    expect(changes).to.equal(1);
  }
});
