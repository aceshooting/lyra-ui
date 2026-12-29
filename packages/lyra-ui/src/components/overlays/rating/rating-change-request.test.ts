import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-rating.js';
import type { LyraRating } from '../../lr-rating.js';

describe('lr-rating change request', () => {
  for (const [name, change, key, expected] of [
    ['a smaller max', { max: 2 }, 'End', []],
    ['a coarser precision', { precision: 2 }, 'ArrowRight', []],
    ['a max that still allows it', { max: 4 }, 'ArrowRight', ['lr-input:3', 'lr-change:3', 'lr-activate:3']],
  ] as const) {
    it(`checks the proposal again after a listener set ${name}`, async () => {
      const el = await fixture<LyraRating>(html`<lr-rating label="Score" value="2" max="5"></lr-rating>`);
      const log: string[] = [];
      for (const type of ['lr-input', 'lr-change', 'lr-activate'] as const) el.addEventListener(type, (event) => log.push(`${type}:${event.detail.value}`));
      el.addEventListener('lr-change-request', () => { Object.assign(el, change); }, { once: true });
      await focusByKeyboard(el);
      await sendKeys({ press: key });
      expect(log).to.deep.equal(expected);
      expect(el.value).to.equal(expected.length ? 3 : 2);
    });
  }

  it('keeps a required rating pristine when its first change is refused', async () => {
    const el = await fixture<LyraRating>(html`<lr-rating required label="Score"></lr-rating>`);
    const requests: number[] = [];
    el.addEventListener('lr-change-request', event => {
      requests.push(event.detail.value);
      event.preventDefault();
    });
    await focusByKeyboard(el);
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(requests).to.deep.equal([1]);
    expect([el.value, el.matches(':state(user-invalid)'), el.getAttribute('aria-invalid')]).to.deep.equal([0, false, 'false']);
  });

  it('lets a listener veto or resolve a rating before anything commits', async () => {
    const el = await fixture<LyraRating>(html`<lr-rating label="Score" value="2"></lr-rating>`);
    const log: string[] = [];
    let mode: 'veto' | 'resolve' | 'same' | 'proposed' | 'allow' = 'veto';
    el.addEventListener('lr-change-request', (event) => {
      const { value, previousValue } = event.detail;
      log.push(`request:${value}:${previousValue}:${el.value}:${String(event.cancelable)}`);
      if (mode === 'veto') event.preventDefault();
      if (mode === 'resolve') el.value = 5;
      if (mode === 'same') el.value = 2;
      if (mode === 'proposed') el.value = value;
    });
    for (const name of ['input', 'lr-input', 'change', 'lr-change', 'lr-activate']) {
      el.addEventListener(name, () => log.push(name));
    }
    await focusByKeyboard(el);

    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value).to.equal(2);
    expect(el.getAttribute('aria-valuenow')).to.equal('2');
    expect(log, 'a refused or redirected request activates nothing').to.deep.equal(['request:3:2:2:true']);

    log.length = 0;
    mode = 'resolve';
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value, 'a listener write wins over the proposal').to.equal(5);
    expect(log, 'a refused or redirected request activates nothing').to.deep.equal(['request:3:2:2:true']);

    log.length = 0;
    mode = 'same';
    el.value = 2;
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value, 'writing back the held value still suppresses the commit').to.equal(2);
    expect(log, 'a refused or redirected request activates nothing').to.deep.equal(['request:3:2:2:true']);

    log.length = 0;
    mode = 'proposed';
    el.value = 2;
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value, 'writing the proposed value still counts as listener-resolved').to.equal(3);
    expect(log, 'a controlled resolution to the proposed value emits no lr-activate').to.deep.equal(['request:3:2:2:true']);

    log.length = 0;
    mode = 'allow';
    el.value = 2;
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(el.value).to.equal(3);
    expect(log).to.deep.equal(['request:3:2:2:true', 'input', 'lr-input', 'change', 'lr-change', 'lr-activate']);

    log.length = 0;
    el.value = 5;
    await sendKeys({ press: 'End' });
    expect(log, 're-committing the current rating requests nothing').to.deep.equal(['lr-activate']);
  });
});
