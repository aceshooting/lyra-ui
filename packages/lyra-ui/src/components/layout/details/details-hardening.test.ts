import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-details.js';
import type { LyraDetails } from '../../lr-details.js';

describe('lr-details attribute removal and normalization', () => {
  it('survives removing the summary attribute while open', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details open summary="S" name="group">Body</lr-details>`);
    el.removeAttribute('summary');
    el.removeAttribute('name');
    await el.updateComplete;
    expect(el.summary).to.equal('');
    expect(el.name).to.equal('');
    expect((el as unknown as { summaryText(): string }).summaryText()).to.equal('');
  });

  it('restores closed-set defaults on removal and normalizes unsupported writes', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details appearance="filled" icon-placement="start" size="l" summary="S"
      >Body</lr-details
    >`);
    el.removeAttribute('appearance');
    el.removeAttribute('icon-placement');
    el.removeAttribute('size');
    await el.updateComplete;
    expect(el.appearance).to.equal('outlined');
    expect(el.iconPlacement).to.equal('end');
    expect(el.size).to.equal('m');
    // Reflect a non-default value first: an invalid write then rewrites the reflected attribute.
    el.appearance = 'plain';
    el.iconPlacement = 'start';
    el.size = 'l';
    await el.updateComplete;
    el.appearance = 'glossy' as never;
    el.iconPlacement = 'middle' as never;
    el.size = 'huge' as never;
    await el.updateComplete;
    expect([el.appearance, el.iconPlacement, el.size]).to.deep.equal(['outlined', 'end', 'm']);
    expect(el.getAttribute('appearance')).to.equal('outlined');
    expect(el.getAttribute('icon-placement')).to.equal('end');
    expect(el.getAttribute('size')).to.equal('m');
  });
});

describe('lr-details detached by a request listener', () => {
  for (const direction of ['show', 'hide'] as const) {
    it(`emits no toggle or settled event after an lr-${direction} listener detaches the host`, async () => {
      const el = await fixture<LyraDetails>(html`<lr-details ?open=${direction === 'hide'} summary="S">Body</lr-details>`);
      const events: string[] = [];
      for (const name of ['lr-toggle', 'lr-after-show', 'lr-after-hide']) {
        el.addEventListener(name, () => events.push(name));
      }
      el.addEventListener(`lr-${direction}`, () => el.remove(), { once: true });
      if (direction === 'show') void el.show();
      else void el.hide();
      for (let frame = 0; frame < 4; frame += 1) await nextFrame();
      expect(events).to.deep.equal([]);
    });
  }
});

describe('lr-details host description', () => {
  it('follows a description target that appears after render', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-details summary="S" aria-describedby="late">Body</lr-details></div>`);
    const el = wrapper.querySelector<LyraDetails>('lr-details')!;
    await el.updateComplete;
    const late = document.createElement('p');
    late.id = 'late';
    late.textContent = 'Late help';
    wrapper.append(late);
    const summary = el.shadowRoot!.querySelector<HTMLElement>('summary')!;
    await waitUntil(() => (summary.ariaDescribedByElements ?? []).includes(late), 'the late target describes the summary');
  });
});
