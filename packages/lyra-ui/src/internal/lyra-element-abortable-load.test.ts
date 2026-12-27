import { expect } from '@open-wc/testing';
import { LyraElement } from './lyra-element.js';

class LoadProbe extends LyraElement {
  resumed = 0;
  begin(): AbortSignal | undefined { return this.beginAbortableLoad(); }
  end(signal: AbortSignal | undefined): void { this.endAbortableLoad(signal); }
  get intl(): string { return this.effectiveIntlLocale; }
  protected override resumeInterruptedLoad(): void { this.resumed++; }
}
customElements.define('lr-load-probe', LoadProbe);

describe('the deprecated protected members of LyraElement', () => {
  const connected = (): LoadProbe => {
    const el = new LoadProbe();
    document.body.append(el);
    return el;
  };

  it('abort an unfinished load on disconnect and resume it once on reconnect', () => {
    const el = connected();
    const signal = el.begin()!;
    el.remove();
    expect([signal.aborted, el.resumed]).to.deep.equal([true, 0]);
    document.body.append(el);
    expect(el.resumed).to.equal(1);
    el.remove();
    document.body.append(el);
    expect(el.resumed).to.equal(1);
    el.remove();
  });

  it('leave a finished load alone, and a new load replaces the previous one', () => {
    const el = connected();
    const first = el.begin()!;
    const second = el.begin()!;
    expect([first.aborted, second.aborted]).to.deep.equal([true, false]);
    el.end(first);
    el.end(second);
    el.remove();
    document.body.append(el);
    expect([second.aborted, el.resumed]).to.deep.equal([false, 0]);
    el.remove();
  });

  it('also replace a load that an abort listener starts', () => {
    const el = connected();
    let nested: AbortSignal | undefined;
    el.begin()!.addEventListener('abort', () => { nested = el.begin(); });
    const last = el.begin()!;
    expect([nested!.aborted, last.aborted]).to.deep.equal([true, false]);
    el.remove();
  });

  it('read the locale for Intl under the old name', () => {
    const el = connected();
    el.locale = 'de-CH';
    expect(el.intl).to.equal('de-CH');
    el.remove();
  });
});
