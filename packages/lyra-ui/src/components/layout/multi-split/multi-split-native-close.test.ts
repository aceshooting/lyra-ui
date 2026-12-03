import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from '../../lr-multi-split.js';

describe('floating multi-split drawer native carrier dismissal', () => {
  it('restores a floating drawer carrier when an external native close hides its overlay surface', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <dialog><button>Existing modal</button></dialog>
      <lr-multi-split collapse="start" style="inline-size:300px;block-size:200px">
        <div><button>Drawer action</button></div><div>Content</div>
      </lr-multi-split>
    </div>`);
    const outer = wrapper.querySelector<HTMLDialogElement>('dialog')!;
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await waitUntil(() => split.collapseState === 'floating');
    outer.showModal();
    try {
      split.open = true;
      await split.updateComplete;
      const carrier = split.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]')!;
      await waitUntil(() => carrier.matches(':modal'));
      carrier.close();
      await waitUntil(() => carrier.matches(':modal'), 'the still-open drawer restores its native modal presentation');
      expect(split.open).to.equal(true);
      expect(outer.open).to.equal(true);
    } finally {
      split.remove();
      outer.close();
    }
  });
});

describe('floating multi-split native carrier name', () => {
  it('names the carrier from hidden referenced label content, including shadow and slotted text', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <dialog><button>Existing modal</button></dialog>
      <span id="multi-split-carrier-name" hidden><span>filters</span></span>
      <lr-multi-split collapse="start" style="inline-size:300px;block-size:200px">
        <div aria-labelledby="multi-split-carrier-name"><button>Drawer action</button></div><div>Content</div>
      </lr-multi-split>
    </div>`);
    // Raw textContent would read only "filters"; the composed name includes the shadow prefix.
    wrapper.querySelector('#multi-split-carrier-name > span')!.attachShadow({ mode: 'open' }).innerHTML = 'Saved <slot></slot>';
    const outer = wrapper.querySelector<HTMLDialogElement>('dialog')!;
    const split = wrapper.querySelector<LyraMultiSplit>('lr-multi-split')!;
    await waitUntil(() => split.collapseState === 'floating');
    outer.showModal();
    try {
      split.open = true;
      await split.updateComplete;
      const carrier = split.shadowRoot!.querySelector<HTMLDialogElement>('dialog[data-native-modal-carrier]')!;
      await waitUntil(() => carrier.matches(':modal'));
      expect(carrier.getAttribute('aria-label')?.replace(/\s+/g, ' ').trim()).to.equal('Saved filters');
    } finally {
      split.remove();
      outer.close();
    }
  });
});
