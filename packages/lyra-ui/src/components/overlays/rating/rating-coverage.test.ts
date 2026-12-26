import { expect, fixture, html } from '@open-wc/testing';
import { EXTERNAL_LABEL_HOST_SEMANTICS } from '../../../internal/form-control-labels.js';
import '../../lr-rating.js';
import { LyraRating } from './rating.class.js';

const MANAGED_LABEL_ATTR = 'data-lr-rating-managed-label';
const MANAGED_DESCRIPTION_ATTR = 'data-lr-rating-managed-description';

describe('lr-rating coverage boundaries', () => {
  it('tracks authored, managed, and describedby aria-description transitions', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <span id="req-hint">This field is required.</span>
        <span id="empty-hint">   </span>
        <lr-rating required aria-description="Custom guidance"></lr-rating>
      </div>
    `);
    const el = wrapper.querySelector<LyraRating>('lr-rating')!;
    expect(el.getAttribute('aria-description')).to.equal('Custom guidance');
    expect(el.hasAttribute(MANAGED_DESCRIPTION_ATTR)).to.equal(false);

    // Removing the authored description after update restores the managed required cue.
    el.removeAttribute('aria-description');
    await el.updateComplete;
    const managedCue = el.getAttribute('aria-description');
    expect(managedCue).to.be.a('string').and.not.equal('');
    expect(el.getAttribute(MANAGED_DESCRIPTION_ATTR)).to.equal(managedCue);

    // Rehydrating a matching managed description leaves author ownership unset.
    el.required = false;
    await el.updateComplete;
    el.setAttribute(MANAGED_DESCRIPTION_ATTR, managedCue!);
    el.setAttribute('aria-description', managedCue!);
    el.required = true;
    await el.updateComplete;
    expect(el.getAttribute(MANAGED_DESCRIPTION_ATTR)).to.equal(managedCue);

    // Referencing an empty description keeps the managed required cue.
    el.setAttribute('aria-describedby', 'empty-hint');
    await el.updateComplete;
    expect(el.getAttribute('aria-description')).to.equal(managedCue);

    // Referencing a description that already communicates requiredness drops the managed cue.
    el.setAttribute('aria-describedby', 'req-hint');
    await el.updateComplete;
    expect(el.hasAttribute('aria-description')).to.equal(false);
    expect(el.hasAttribute(MANAGED_DESCRIPTION_ATTR)).to.equal(false);

    // Clearing aria-describedby restores the managed cue; clearing required removes it.
    el.removeAttribute('aria-describedby');
    await el.updateComplete;
    expect(el.getAttribute('aria-description')).to.equal(managedCue);
    el.required = false;
    await el.updateComplete;
    expect(el.hasAttribute('aria-description')).to.equal(false);
    expect(el.hasAttribute(MANAGED_DESCRIPTION_ATTR)).to.equal(false);
  });

  it('promotes unmarked or mismatched managed aria-label and aria-description to authored provenance', async () => {
    const el = await fixture<LyraRating>(html`<lr-rating required></lr-rating>`);
    const label = el.getAttribute('aria-label')!;
    const description = el.getAttribute('aria-description')!;
    expect(el.getAttribute(MANAGED_LABEL_ATTR)).to.equal(label);
    expect(el.getAttribute(MANAGED_DESCRIPTION_ATTR)).to.equal(description);

    // Mismatching the private managed markers simulates SSR/manual tampering before sync.
    el.setAttribute(MANAGED_LABEL_ATTR, 'stale-label');
    el.setAttribute(MANAGED_DESCRIPTION_ATTR, 'stale-description');
    el.readonly = true;
    await el.updateComplete;
    expect(el.hasAttribute(MANAGED_LABEL_ATTR)).to.equal(false);
    expect(el.hasAttribute(MANAGED_DESCRIPTION_ATTR)).to.equal(false);
    expect(el.getAttribute('aria-label')).to.equal(label);
    expect(el.getAttribute('aria-description')).to.equal(description);

    // Removing the promoted attributes after update restores managed semantics.
    el.required = false;
    await el.updateComplete;
    expect(el.getAttribute('aria-description')).to.equal(description);
  });

  it('handles external label release with previous, missing, mismatched, and authored names', async () => {
    const el = await fixture<LyraRating>(html`<lr-rating></lr-rating>`);
    el[EXTERNAL_LABEL_HOST_SEMANTICS]({ type: 'apply', name: 'External Score' });
    expect(el.getAttribute('aria-label')).to.equal('External Score');

    // Release with hadPrevious=true and explicit previous string restores then re-syncs managed label.
    el[EXTERNAL_LABEL_HOST_SEMANTICS]({
      type: 'release',
      appliedName: 'External Score',
      hadPrevious: true,
      previous: 'Restored Score',
    });
    expect(el.getAttribute('aria-label')).to.equal('Rating');

    // Release with hadPrevious=true and null previous falls back to empty string before sync.
    el[EXTERNAL_LABEL_HOST_SEMANTICS]({ type: 'apply', name: 'External Score' });
    el[EXTERNAL_LABEL_HOST_SEMANTICS]({
      type: 'release',
      appliedName: 'External Score',
      hadPrevious: true,
      previous: null,
    });
    expect(el.getAttribute('aria-label')).to.not.equal('External Score');

    // Release when aria-label changed away from appliedName skips overwriting it before syncHostSemantics runs.
    el[EXTERNAL_LABEL_HOST_SEMANTICS]({ type: 'apply', name: 'External Score' });
    el[EXTERNAL_LABEL_HOST_SEMANTICS]({
      type: 'release',
      appliedName: 'Other Name',
      hadPrevious: false,
      previous: null,
    });
    expect(el.getAttribute('aria-label')).to.equal('Rating');

    // Release when an author set aria-label returns early without touching it.
    el[EXTERNAL_LABEL_HOST_SEMANTICS]({ type: 'apply', name: 'External Score' });
    el.setAttribute('aria-label', 'Author Owned');
    el[EXTERNAL_LABEL_HOST_SEMANTICS]({
      type: 'release',
      appliedName: 'External Score',
      hadPrevious: false,
      previous: null,
    });
    expect(el.getAttribute('aria-label')).to.equal('Author Owned');
  });

  it('coerces null and string value writes and guards pointer hit-testing edge cases', async () => {
    const el = await fixture<LyraRating>(html`<lr-rating value="2"></lr-rating>`);
    el.value = '4' as unknown as number;
    expect(el.value).to.equal(4);
    el.value = null;
    expect(el.value).to.equal(0);

    // Non-finite data-value on a star is ignored by click/pointermove.
    const star = el.shadowRoot!.querySelector<HTMLElement>('[part="star"]')!;
    const saved = star.dataset['value'];
    star.dataset['value'] = 'invalid';
    try {
      star.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      expect(el.value).to.equal(0);
    } finally {
      star.dataset['value'] = saved;
    }

    // pointerenter when renderRoot.elementFromPoint is unavailable falls back cleanly to safeValue.
    const root = el.shadowRoot!;
    const originalHit = Object.getOwnPropertyDescriptor(root, 'elementFromPoint');
    Object.defineProperty(root, 'elementFromPoint', { configurable: true, value: undefined });
    try {
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="rating"]')!;
      base.dispatchEvent(new PointerEvent('pointerenter', { clientX: 5, clientY: 5, composed: true }));
      base.dispatchEvent(new PointerEvent('pointerleave', { composed: true }));
      expect(el.value).to.equal(0);
    } finally {
      if (originalHit) Object.defineProperty(root, 'elementFromPoint', originalHit);
      else Reflect.deleteProperty(root, 'elementFromPoint');
    }

    // Pre-constructor property/missing-value guards under a bare prototype receiver.
    const bare = Object.assign(Object.create(LyraRating.prototype) as LyraRating, {
      requestUpdate: () => undefined,
    });
    const maxSetter = Object.getOwnPropertyDescriptor(LyraRating.prototype, 'max')!.set!;
    maxSetter.call(bare, 5);
    expect(bare.max).to.equal(5);
    const uninit = Object.create(LyraRating.prototype) as { isMissingValue(): boolean };
    expect(uninit.isMissingValue()).to.equal(true);
  });
});
