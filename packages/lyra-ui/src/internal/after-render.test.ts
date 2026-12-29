import { expect } from '@open-wc/testing';
import { LitElement } from 'lit';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import { AfterRender } from './after-render.js';

class Host extends LitElement {
  onUpdated?: (() => void) | undefined;
  override updated(): void { this.onUpdated?.(); }
}
customElements.define('after-render-host', Host);
before(() => expectDevWarning('change-in-update'));

it('runs only the newest call, after the render that is due, and drops it on cancel or removal', async () => {
  const log: string[] = [];
  const host = document.createElement('after-render-host') as Host;
  const calls = new AfterRender(host);
  const run = (name: string) => calls.run(() => log.push(name), () => log.push(`no ${name}`));
  const steps: [string, () => void, string[]][] = [
    ['before the first render', () => { run('a'); run('b'); document.body.append(host); }, ['no a', 'b']],
    ['idle', () => { run('c'); log.push('sync'); }, ['c', 'sync']],
    ['pending', () => { host.requestUpdate(); run('d'); log.push('sync'); }, ['sync', 'd']],
    ['canceled', () => { host.requestUpdate(); run('e'); calls.cancel(); }, ['no e']],
    ['newer data and a newer call from updated()', () => {
      host.onUpdated = () => {
        host.onUpdated = () => { host.onUpdated = undefined; log.push('second render'); };
        host.requestUpdate();
        run('h');
      };
      host.requestUpdate();
      run('g');
    }, ['no g', 'second render', 'h']],
    ['removed', () => { host.requestUpdate(); run('f'); host.remove(); }, ['no f']],
  ];
  for (const [name, act, expected] of steps) {
    log.length = 0;
    act();
    while (!await host.updateComplete);
    expect(log, name).to.deep.equal(expected);
  }
});
