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

describe('lr-details detached by a named peer', () => {
  it('stays closed and silent when the closing peer detaches it', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <lr-details id="peer" name="group" open summary="Peer">Peer</lr-details>
      <lr-details id="opening" name="group" summary="Opening">Opening</lr-details>
    </div>`);
    const peer = wrapper.querySelector<LyraDetails>('#peer')!;
    const opening = wrapper.querySelector<LyraDetails>('#opening')!;
    await Promise.all([peer.updateComplete, opening.updateComplete]);
    const events: string[] = [];
    for (const name of ['lr-toggle', 'lr-after-show']) opening.addEventListener(name, () => events.push(name));
    peer.addEventListener('lr-hide', () => opening.remove(), { once: true });
    void opening.show();
    for (let frame = 0; frame < 4; frame += 1) await nextFrame();
    expect(opening.open).to.equal(false);
    expect(events).to.deep.equal([]);
  });

  it('emits no settled event after an lr-toggle listener detaches the host', async () => {
    const el = await fixture<LyraDetails>(html`<lr-details summary="S">Body</lr-details>`);
    const events: string[] = [];
    el.addEventListener('lr-after-show', () => events.push('lr-after-show'));
    el.addEventListener('lr-toggle', () => { events.push('lr-toggle'); el.remove(); }, { once: true });
    void el.show();
    for (let frame = 0; frame < 4; frame += 1) await nextFrame();
    expect(events).to.deep.equal(['lr-toggle']);
  });
});

describe('lr-details adopted into another document mid-transition', () => {
  async function frameDocument(): Promise<Document> {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe srcdoc="<!doctype html><body></body>"></iframe>`);
    await waitUntil(() => frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL === 'about:srcdoc');
    return frame.contentDocument!;
  }

  for (const when of ['right after show()', 'from an lr-toggle listener'] as const) {
    for (const direction of ['show', 'hide'] as const) {
      it(`announces nothing more once moved to another document ${when === 'right after show()' ? 'right after the call' : when}, on ${direction}`, async () => {
        const target = await frameDocument();
        const el = await fixture<LyraDetails>(html`<lr-details ?open=${direction === 'hide'} summary="S">Body</lr-details>`);
        const settledEvent = direction === 'show' ? 'lr-after-show' : 'lr-after-hide';
        const events: string[] = [];
        for (const name of ['lr-toggle', settledEvent]) el.addEventListener(name, () => events.push(name));
        if (when === 'from an lr-toggle listener') el.addEventListener('lr-toggle', () => target.body.append(el), { once: true });
        void (direction === 'show' ? el.show() : el.hide());
        if (when === 'right after show()') target.body.append(el);
        for (let frame = 0; frame < 4; frame += 1) await nextFrame();
        expect(events).to.deep.equal(when === 'right after show()' ? [] : ['lr-toggle']);
        expect(el.matches(':state(animating)')).to.equal(false);
        el.remove();
      });
    }
  }
});

describe('lr-details animating state on adoption', () => {
  it('ends the transition as soon as an lr-toggle listener moves it to another document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe srcdoc="<!doctype html><body></body>"></iframe>`);
    await waitUntil(() => frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL === 'about:srcdoc');
    const el = await fixture<LyraDetails>(html`<lr-details summary="S">Body</lr-details>`);
    let animating: boolean | undefined;
    el.addEventListener('lr-toggle', () => {
      frame.contentDocument!.body.append(el);
      animating = el.matches(':state(animating)');
    }, { once: true });
    void el.show();
    await waitUntil(() => animating !== undefined, 'the toggle listener ran');
    expect(animating).to.equal(false);
    el.remove();
  });
});

describe('lr-details whose frame is removed mid-transition', () => {
  for (const direction of ['show', 'hide'] as const) {
    it(`settles ${direction}() and its animating state`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div><iframe srcdoc="<!doctype html><body></body>"></iframe></div>`);
      const frame = wrapper.querySelector('iframe')!;
      await waitUntil(() => frame.contentDocument?.readyState === 'complete' && frame.contentDocument.URL === 'about:srcdoc');
      const el = document.createElement('lr-details') as LyraDetails;
      el.summary = 'S';
      el.open = direction === 'hide';
      frame.contentDocument!.body.append(el);
      await el.updateComplete;
      // Wait through any open transition from the initial state.
      await new Promise((resolve) => setTimeout(resolve, 50));
      let settled = false;
      const transition = (direction === 'show' ? el.show() : el.hide()).then(() => { settled = true; });
      await el.updateComplete;
      frame.remove();
      // wait-reason: a frame wait in a window that is gone never fires; only elapsed time shows it.
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect([settled, el.matches(':state(animating)')]).to.deep.equal([true, false]);
      void transition;
    });
  }
});
