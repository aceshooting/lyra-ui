import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { holdLayoutPass, layoutPassDone } from '../../../../test/layout-pass.js';
import { fixture, expect, html, oneEvent, aTimeout, waitUntil, nextFrame } from '@open-wc/testing';
import '../../lr-compare-panel.js';
import type { LyraComparePanel } from '../../lr-compare-panel.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

describe('lr-compare-panel', () => {
  it('renders labelA/labelB, falling back to the localized defaults when unset', async () => {
    const el = (await fixture(html`<lr-compare-panel></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="pane-a"]')!.getAttribute('aria-label')).to.equal('Response A');
    expect(el.shadowRoot!.querySelector('[part="pane-b"]')!.getAttribute('aria-label')).to.equal('Response B');
  });

  it('renders slotted a/b/prompt content', async () => {
    const el = (await fixture(html`
      <lr-compare-panel>
        <span slot="prompt">The prompt</span>
        <span slot="a">Answer A</span>
        <span slot="b">Answer B</span>
      </lr-compare-panel>
    `)) as LyraComparePanel;
    await el.updateComplete;
    expect(el.textContent).to.include('Answer A');
    expect(el.textContent).to.include('Answer B');
    expect(el.textContent).to.include('The prompt');
  });

  it('emits lr-vote-request and reflects vote on the chosen button', async () => {
    const el = (await fixture(html`<lr-compare-panel item-id="pair-1"></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    const buttons = el.shadowRoot!.querySelectorAll('[part="vote-button"]');
    setTimeout(() => (buttons[0] as HTMLElement).click());
    const ev = await oneEvent(el, 'lr-vote-request');
    expect(ev.detail).to.deep.equal({ choice: 'a', itemId: 'pair-1' });
    await el.updateComplete;
    expect(el.vote).to.equal('a');
    expect((buttons[0] as HTMLElement).getAttribute('aria-pressed')).to.equal('true');
  });

  it('emits the cancelable vote before mutation and honors a veto', async () => {
    const el = (await fixture(html`<lr-compare-panel item-id="pair-1"></lr-compare-panel>`)) as LyraComparePanel;
    let voteDuringEvent: unknown = 'unset';
    el.addEventListener('lr-vote-request', (event) => {
      voteDuringEvent = el.vote;
      event.preventDefault();
    });
    (el.shadowRoot!.querySelector('[part="vote-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(voteDuringEvent).to.equal(null);
    expect(el.vote).to.equal(null);
  });

  it('announces the voted pair snapshot when a listener synchronously advances the item', async () => {
    const el = (await fixture(html`
      <lr-compare-panel item-id="pair-1" label-a="Original A" label-b="Original B"></lr-compare-panel>
    `)) as LyraComparePanel;
    el.addEventListener('lr-vote-request', () => {
      el.itemId = 'pair-2';
      el.labelA = 'Next A';
      el.labelB = 'Next B';
    });
    (el.shadowRoot!.querySelector('[part="vote-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const live = el.shadowRoot!.querySelector('lr-live-region')!;
    expect(live.shadowRoot!.querySelector('[part="region"]')!.textContent).to.include('Original A');
  });

  it('skips the vote write when a listener re-entrantly advances itemId mid-cast', async () => {
    const el = (await fixture(html`<lr-compare-panel item-id="pair-1"></lr-compare-panel>`)) as LyraComparePanel;
    el.addEventListener('lr-vote-request', () => {
      el.itemId = 'pair-2';
    });
    (el.shadowRoot!.querySelector('[part="vote-button"]') as HTMLButtonElement).click();
    await el.updateComplete;
    // itemId's own setter already nulled the vote when it changed; the unconditional
    // `this.vote = choice` write that used to follow the event would clobber that reset and
    // stamp the *new* pair as voted before the user ever saw it.
    expect(el.vote).to.equal(null);
    expect(el.itemId).to.equal('pair-2');
  });

  it('emits lr-vote-request for the B pane and marks the B button pressed', async () => {
    const el = (await fixture(html`<lr-compare-panel item-id="pair-2"></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    const buttons = el.shadowRoot!.querySelectorAll('[part="vote-button"]');
    setTimeout(() => (buttons[1] as HTMLElement).click());
    const ev = await oneEvent(el, 'lr-vote-request');
    expect(ev.detail).to.deep.equal({ choice: 'b', itemId: 'pair-2' });
    await el.updateComplete;
    expect(el.vote).to.equal('b');
    expect((buttons[1] as HTMLElement).getAttribute('aria-pressed')).to.equal('true');
  });

  it('emits lr-vote-request for a tie and marks the tie button pressed', async () => {
    const el = (await fixture(html`<lr-compare-panel item-id="pair-3"></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    // Button order: A, B, tie, both-bad.
    const tieButton = el.shadowRoot!.querySelectorAll('[part="vote-button"]')[2] as HTMLElement;
    setTimeout(() => tieButton.click());
    const ev = await oneEvent(el, 'lr-vote-request');
    expect(ev.detail).to.deep.equal({ choice: 'tie', itemId: 'pair-3' });
    await el.updateComplete;
    expect(el.vote).to.equal('tie');
    expect(tieButton.getAttribute('aria-pressed')).to.equal('true');
  });

  it('emits lr-vote-request for both-bad and marks that button pressed', async () => {
    const el = (await fixture(html`<lr-compare-panel item-id="pair-4"></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    const bothBadButton = el.shadowRoot!.querySelectorAll('[part="vote-button"]')[3] as HTMLElement;
    setTimeout(() => bothBadButton.click());
    const ev = await oneEvent(el, 'lr-vote-request');
    expect(ev.detail).to.deep.equal({ choice: 'both-bad', itemId: 'pair-4' });
    await el.updateComplete;
    expect(el.vote).to.equal('both-bad');
    expect(bothBadButton.getAttribute('aria-pressed')).to.equal('true');
  });

  it('synchronizes proportional scroll in both directions after each frame releases suppression', async () => {
    const el = (await fixture(html`
      <lr-compare-panel sync-scroll style="--lr-compare-panel-max-height: 50px">
        <div slot="a" style="min-block-size: 500px;">Tall A content</div>
        <div slot="b" style="min-block-size: 800px;">Tall B content</div>
      </lr-compare-panel>
    `)) as LyraComparePanel;
    await el.updateComplete;
    expect(el.syncScroll).to.be.true;
    await nextFrame(); await nextFrame();
    const paneA = el.shadowRoot!.querySelector('[part="pane-a"]') as HTMLElement;
    const paneB = el.shadowRoot!.querySelector('[part="pane-b"]') as HTMLElement;
    expect(paneA.scrollHeight).to.be.greaterThan(paneA.clientHeight);
    const maxA = paneA.scrollHeight - paneA.clientHeight;
    const maxB = paneB.scrollHeight - paneB.clientHeight;
    expect(maxB).to.be.greaterThan(maxA);
    paneA.scrollTop = maxA / 2;
    const firstA = paneA.scrollTop, firstB = firstA / maxA * maxB;
    await waitUntil(() => Math.abs(paneB.scrollTop - firstB) <= 1, 'native scrolling mirrors the relative position to pane B');
    for (let frame = 0; frame < 6; frame++) await nextFrame();
    expect(paneA.scrollTop, 'rounded native events must not feed back into the source pane').to.be.closeTo(firstA, 1);
    expect(paneB.scrollTop).to.be.closeTo(firstB, 1);
    paneB.scrollTop = maxB / 4;
    const secondB = paneB.scrollTop, secondA = secondB / maxB * maxA;
    await waitUntil(() => Math.abs(paneA.scrollTop - secondA) <= 1, 'the next frame allows pane B to drive synchronization');
    for (let frame = 0; frame < 6; frame++) await nextFrame();
    expect(paneA.scrollTop).to.be.closeTo(secondA, 1);
    expect(paneB.scrollTop, 'reverse synchronization must also settle').to.be.closeTo(secondB, 1);
  });

  it('owns scroll-sync frames in the adopted window and clears suppression on cleanup', async () => {
    const el = (await fixture(html`<lr-compare-panel></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    el.remove();
    const iframe = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    // Scroll regions share one measuring frame per document; only the component's own frames count here.
    await layoutPassDone();
    const releasePasses = [document, frameDocument].map(holdLayoutPass);
    const originalMainRequest = window.requestAnimationFrame;
    const originalMainCancel = window.cancelAnimationFrame;
    const originalFrameRequest = frameWindow.requestAnimationFrame;
    const originalFrameCancel = frameWindow.cancelAnimationFrame;
    const mainFrames = new Map<number, FrameRequestCallback>();
    const frameFrames = new Map<number, FrameRequestCallback>();
    const frameCancellations: number[] = [];
    let mainHandle = 6200;
    let frameHandle = 7200;

    window.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      const handle = ++mainHandle;
      mainFrames.set(handle, callback);
      return handle;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((handle: number) => {
      mainFrames.delete(handle);
    }) as typeof window.cancelAnimationFrame;
    frameWindow.requestAnimationFrame = ((callback: FrameRequestCallback) => {
      const handle = ++frameHandle;
      frameFrames.set(handle, callback);
      return handle;
    }) as typeof frameWindow.requestAnimationFrame;
    frameWindow.cancelAnimationFrame = ((handle: number) => {
      frameCancellations.push(handle);
      frameFrames.delete(handle);
    }) as typeof frameWindow.cancelAnimationFrame;

    try {
      frameDocument.adoptNode(el);
      expect(frameFrames.size, 'detached adoption never arms scroll synchronization').to.equal(0);
      frameDocument.body.append(el);
      el.syncScroll = true;
      await el.updateComplete;

      const paneA = el.shadowRoot!.querySelector('[part="pane-a"]') as HTMLElement;
      const paneB = el.shadowRoot!.querySelector('[part="pane-b"]') as HTMLElement;
      let sourceTop = 50;
      let destinationTop = 0;
      Object.defineProperties(paneA, {
        scrollHeight: { configurable: true, value: 200 },
        clientHeight: { configurable: true, value: 100 },
        scrollTop: {
          configurable: true,
          get: () => sourceTop,
          set: (value: number) => {
            sourceTop = value;
          },
        },
      });
      Object.defineProperties(paneB, {
        scrollHeight: { configurable: true, value: 200 },
        clientHeight: { configurable: true, value: 100 },
        scrollTop: {
          configurable: true,
          get: () => destinationTop,
          set: (value: number) => {
            destinationTop = value;
          },
        },
      });

      paneA.dispatchEvent(new Event('scroll'));
      expect(destinationTop).to.equal(50);
      expect(mainFrames.size, 'the parent window must not own an iframe sync frame').to.equal(0);
      expect(frameFrames.size).to.equal(1);
      const [oldHandle, staleFrame] = Array.from(frameFrames.entries())[0]!;

      document.adoptNode(el);
      expect(frameCancellations, 'adoption cancels through the retained source owner').to.include(oldHandle);
      expect(mainFrames.size, 'detached adoption does not re-arm scroll sync').to.equal(0);
      document.body.append(el);

      sourceTop = 25;
      destinationTop = 0;
      paneA.dispatchEvent(new Event('scroll'));
      expect(destinationTop, 'cleanup releases suppression before reconnect').to.equal(25);
      expect(mainFrames.size).to.equal(1);

      staleFrame(0);
      sourceTop = 75;
      paneA.dispatchEvent(new Event('scroll'));
      expect(mainFrames.size, 'a stale frame cannot release the current sync guard').to.equal(1);
      expect(destinationTop).to.equal(25);
    } finally {
      el.remove();
      window.requestAnimationFrame = originalMainRequest;
      window.cancelAnimationFrame = originalMainCancel;
      frameWindow.requestAnimationFrame = originalFrameRequest;
      frameWindow.cancelAnimationFrame = originalFrameCancel;
      for (const release of releasePasses) release();
      iframe.remove();
    }
  });

  it('does not sync scroll between panes when sync-scroll is unset (the default)', async () => {
    const el = (await fixture(html`
      <lr-compare-panel style="--lr-compare-panel-max-height: 50px">
        <div slot="a" style="block-size: 500px;">Tall A content</div>
        <div slot="b" style="block-size: 500px;">Tall B content</div>
      </lr-compare-panel>
    `)) as LyraComparePanel;
    await el.updateComplete;
    expect(el.syncScroll).to.be.false;
    const paneA = el.shadowRoot!.querySelector('[part="pane-a"]') as HTMLElement;
    const paneB = el.shadowRoot!.querySelector('[part="pane-b"]') as HTMLElement;

    paneA.scrollTop = paneA.scrollHeight - paneA.clientHeight;
    paneA.dispatchEvent(new Event('scroll'));
    // wait-reason: asserting scroll does NOT sync; allow the scroll handler a frame-plus margin
    await aTimeout(50);

    expect(paneB.scrollTop).to.equal(0);
  });

  it('renders all votes by default and accepts a positive allowedVotes subset', async () => {
    const el = (await fixture(html`<lr-compare-panel></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="vote-button"]').length).to.equal(4);

    el.allowedVotes = ['a', 'b'];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="vote-button"]').length).to.equal(2);
    expect(Array.from(el.shadowRoot!.querySelectorAll('[part="vote-button"]')).map((button) => button.textContent?.trim()))
      .to.deep.equal(['Response A is better', 'Response B is better']);
  });

  it('resets vote to null when itemId changes', async () => {
    const el = (await fixture(html`<lr-compare-panel item-id="pair-1" vote="a"></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    expect(el.vote).to.equal('a');
    el.itemId = 'pair-2';
    await el.updateComplete;
    expect(el.vote).to.be.null;
  });

  it('preserves an explicitly committed vote regardless of coupled assignment order', async () => {
    const voteFirst = await fixture<LyraComparePanel>(html`
      <lr-compare-panel item-id="old-a" vote="b"></lr-compare-panel>
    `);
    voteFirst.vote = 'a';
    voteFirst.itemId = 'new-a';
    await voteFirst.updateComplete;
    expect(voteFirst.itemId).to.equal('new-a');
    expect(voteFirst.vote).to.equal('a');

    const itemFirst = await fixture<LyraComparePanel>(html`
      <lr-compare-panel item-id="old-b" vote="b"></lr-compare-panel>
    `);
    itemFirst.itemId = 'new-b';
    itemFirst.vote = 'a';
    await itemFirst.updateComplete;
    expect(itemFirst.vote).to.equal('a');

    const sameVote = await fixture<LyraComparePanel>(html`
      <lr-compare-panel item-id="old-c" vote="a"></lr-compare-panel>
    `);
    sameVote.vote = 'a';
    sameVote.itemId = 'new-c';
    await sameVote.updateComplete;
    expect(sameVote.vote, 'an explicit same-value vote assignment is still intentional').to.equal('a');
  });

  it('disables the vote bar when disabled is set', async () => {
    const el = (await fixture(html`<lr-compare-panel disabled></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('[part="vote-button"]') as HTMLButtonElement;
    expect(button.disabled).to.be.true;
  });

  it('stacks panes below 640px container width', async () => {
    const wrap = await fixture(html`
      <div style="inline-size:320px;">
        <lr-compare-panel></lr-compare-panel>
      </div>
    `);
    const narrow = wrap.querySelector('lr-compare-panel') as LyraComparePanel;
    await narrow.updateComplete;
    const panes = narrow.shadowRoot!.querySelector('[part="panes"]') as HTMLElement;
    expect(getComputedStyle(panes).flexDirection).to.equal('column');

    // Control: the same part at the default (wide) allocation stays a row.
    const wide = (await fixture(html`<lr-compare-panel></lr-compare-panel>`)) as LyraComparePanel;
    await wide.updateComplete;
    const widePanes = wide.shadowRoot!.querySelector('[part="panes"]') as HTMLElement;
    expect(getComputedStyle(widePanes).flexDirection).to.equal('row');
  });

  it('falls back to the built-in English vote label and honors a strings override', async () => {
    const el = (await fixture(html`<lr-compare-panel></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="vote-bar"]')!.getAttribute('aria-label')).to.equal('Vote');
    el.strings = { compareVoteLabel: 'Voter' };
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="vote-bar"]')!.getAttribute('aria-label')).to.equal('Voter');
  });

  it('falls back to the built-in label without duplicating a non-empty host semantic owner', async () => {
    const el = (await fixture(html`<lr-compare-panel></lr-compare-panel>`)) as LyraComparePanel;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Comparison');

    const withHostLabel = (await fixture(
      html`<lr-compare-panel aria-label="Eval pair 12"></lr-compare-panel>`,
    )) as LyraComparePanel;
    await withHostLabel.updateComplete;
    const namedBase = withHostLabel.shadowRoot!.querySelector('[part="base"]')!;
    expect(withHostLabel.getAttribute('aria-label')).to.equal('Eval pair 12');
    expect(namedBase.hasAttribute('role')).to.equal(false);
    expect(namedBase.hasAttribute('aria-label')).to.equal(false);

    const decorative = (await fixture(
      html`<lr-compare-panel aria-label=""></lr-compare-panel>`,
    )) as LyraComparePanel;
    const decorativeBase = decorative.shadowRoot!.querySelector('[part="base"]')!;
    expect(decorativeBase.getAttribute('role')).to.equal('group');
    expect(decorativeBase.getAttribute('aria-label')).to.equal('');
  });

  it('dims a disabled vote button through the shared disabled-opacity token', async () => {
    const wrapper = (await fixture(
      html`<div data-lr-theme-scope style="--lr-theme-opacity-disabled: 0.25"><lr-compare-panel disabled></lr-compare-panel></div>`,
    )) as HTMLElement;
    const el = wrapper.querySelector('lr-compare-panel') as LyraComparePanel;
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('[part="vote-button"]') as HTMLButtonElement;
    expect(button.disabled).to.be.true;
    expect(getComputedStyle(button).opacity).to.equal('0.25');
  });

  it('exposes component-scoped hooks for the selected vote state', async () => {
    const el = (await fixture(html`
      <lr-compare-panel
        vote="a"
        style="
          --lr-compare-panel-selected-bg: rgb(1, 2, 3);
          --lr-compare-panel-selected-border-color: rgb(4, 5, 6);
          --lr-compare-panel-selected-color: rgb(7, 8, 9);
          --lr-compare-panel-selected-font-weight: 700;
        "
      ></lr-compare-panel>
    `)) as LyraComparePanel;
    const selected = el.shadowRoot!.querySelector('[part="vote-button"][data-selected]') as HTMLButtonElement;
    const unselected = el.shadowRoot!.querySelector('[part="vote-button"]:not([data-selected])') as HTMLButtonElement;
    const computed = getComputedStyle(selected);
    expect(computed.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(computed.borderColor).to.equal('rgb(4, 5, 6)');
    expect(computed.color).to.equal('rgb(7, 8, 9)');
    expect(computed.fontWeight).to.equal('700');
    expect(getComputedStyle(unselected).fontWeight).to.not.equal('700');
  });

  it('contains long public labels at 320px while panes keep their vertical scroll ownership', async () => {
    const token = 'unbroken'.repeat(80);
    const wrapper = (await fixture(html`
      <div style="inline-size: 320px; max-inline-size: 320px;">
        <lr-compare-panel
          label-a=${token}
          label-b=${token}
          vote="a"
          style="--lr-compare-panel-max-height: 48px"
        >
          <div slot="a" style="block-size: 320px">A</div>
          <div slot="b" style="block-size: 320px">B</div>
        </lr-compare-panel>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-compare-panel') as LyraComparePanel;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    const panes = el.shadowRoot!.querySelector('[part="panes"]') as HTMLElement;
    const paneA = el.shadowRoot!.querySelector('[part="pane-a"]') as HTMLElement;
    const paneHeader = el.shadowRoot!.querySelector('[part="pane-header"]') as HTMLElement;
    const voteButton = el.shadowRoot!.querySelector('[part="vote-button"]') as HTMLElement;
    expect(base.scrollWidth).to.be.at.most(Math.ceil(base.getBoundingClientRect().width) + 1);
    expect(panes.scrollWidth).to.be.at.most(Math.ceil(panes.getBoundingClientRect().width) + 1);
    expect(paneA.scrollWidth).to.be.at.most(paneA.clientWidth + 1);
    expect(paneHeader.scrollWidth).to.be.at.most(Math.ceil(paneHeader.getBoundingClientRect().width) + 1);
    expect(voteButton.scrollWidth).to.be.at.most(Math.ceil(voteButton.getBoundingClientRect().width) + 1);
    expect(getComputedStyle(paneA).overflowX).to.equal('hidden');
    expect(getComputedStyle(paneA).overflowY).to.equal('auto');
    expect(paneA.scrollHeight).to.be.greaterThan(paneA.clientHeight);
  });

  it('is accessible', async () => {
    const el = (await fixture(html`
      <lr-compare-panel label-a="Model A" label-b="Model B">
        <span slot="a">Answer A</span>
        <span slot="b">Answer B</span>
      </lr-compare-panel>
    `)) as LyraComparePanel;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('paints a real vote-button hover state', async () => {
    const el = await fixture<LyraComparePanel>(html`
      <lr-compare-panel data-lr-theme-scope style="--lr-transition-fast: 0ms"></lr-compare-panel>
    `);
    const button = el.shadowRoot!.querySelector('[part="vote-button"]') as HTMLButtonElement;
    const rest = getComputedStyle(button).backgroundColor;
    const rect = button.getBoundingClientRect();
    try {
      await sendMouse({
        type: 'move',
        position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
      });
      await waitUntil(() => getComputedStyle(button).backgroundColor !== rest);
      expect(getComputedStyle(button).backgroundColor).to.not.equal(rest);
    } finally {
      await resetMouse();
    }
  });

  it('stops the vote-button hover/press color transition under reduced motion', async () => {
    try {
      await setReducedMotion('no-preference');
      const el = (await fixture(html`<lr-compare-panel></lr-compare-panel>`)) as LyraComparePanel;
      const button = el.shadowRoot!.querySelector('[part="vote-button"]') as HTMLButtonElement;
      expect(getComputedStyle(button).transitionDuration).to.not.equal('0s');

      await setReducedMotion('reduce');
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
      expect(matchMedia('(prefers-reduced-motion: reduce)').matches).to.equal(true);
      expect(getComputedStyle(button).transitionDuration).to.equal('0s');
    } finally {
      await setReducedMotion('no-preference');
    }
  });
});

describe('selected vote-button pointer feedback', () => {

  async function themed(): Promise<LyraComparePanel> {
    const el = (await fixture(html`
      <lr-compare-panel data-lr-theme-scope
        vote="a"
        style="--lr-transition-fast: 0s; --lr-compare-panel-selected-bg: rgb(0, 51, 102);"
      ></lr-compare-panel>
    `)) as LyraComparePanel;
    await el.updateComplete;
    return el;
  }

  async function moveMouseTo(target: HTMLElement): Promise<void> {
    target.scrollIntoView({ block: 'center', inline: 'center' });
    const rect = target.getBoundingClientRect();
    await sendMouse({
      type: 'move',
      position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
    });
  }

  it('keeps the selected fill under the pointer instead of reverting to the generic hover tint', async function () {
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
    const el = await themed();
    const selected = el.shadowRoot!.querySelector('[part="vote-button"][data-selected]') as HTMLElement;
    expect(selected != null, 'expected a selected vote button').to.equal(true);
    expect(getComputedStyle(selected).backgroundColor).to.equal('rgb(0, 51, 102)');

    try {
      // Land the pointer for real, then give a hover repaint two frames: reading straight after
      // the move would pass whether or not the hover tint later replaced the selected fill.
      await hoverUntilMatched(selected, 'the pointer never hovered the selected vote button');
      await settlePointer();
      expect(getComputedStyle(selected).backgroundColor).to.equal('rgb(0, 51, 102)');
    } finally {
      await resetMouse();
    }
  });

  it('deepens the SELECTED vote button while it is held', async function () {
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
    const el = await themed();
    const selected = el.shadowRoot!.querySelector('[part="vote-button"][data-selected]') as HTMLElement;
    const held = resolvedInShadow(
      el,
      'background: color-mix(in oklab, rgb(0, 51, 102), var(--lr-color-mix-partner) var(--lr-color-mix-active))',
      'background-color'
    );
    expect(held).to.not.equal('rgb(0, 51, 102)');

    try {
      await resetMouse();
      await moveMouseTo(selected);
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(selected).backgroundColor === held,
        'the held selected vote button never painted a pressed step off its selected fill'
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it('deepens an UNSELECTED vote button while it is held -- the contrast case', async function () {
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
    const el = await themed();
    const unselected = el.shadowRoot!.querySelector(
      '[part="vote-button"]:not([data-selected])'
    ) as HTMLElement;
    const hovered = resolvedInShadow(el, 'background: var(--lr-color-brand-quiet)', 'background-color');
    const held = resolvedInShadow(
      el,
      'background: color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))',
      'background-color'
    );

    try {
      await resetMouse();
      await moveMouseTo(unselected);
      await waitUntil(
        () => getComputedStyle(unselected).backgroundColor === hovered,
        'the hovered unselected vote button never painted the brand-quiet tint'
      );
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(unselected).backgroundColor === held,
        'the held unselected vote button never painted the pressed tint'
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  });

  it("restores the selected fill once the pointer is released", async function () {
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) this.skip();
    const el = await themed();
    const selected = el.shadowRoot!.querySelector('[part="vote-button"][data-selected]') as HTMLElement;
    try {
      await resetMouse();
      await moveMouseTo(selected);
      await sendMouse({ type: 'down' });
      await waitUntil(
        () => getComputedStyle(selected).backgroundColor !== 'rgb(0, 51, 102)',
        'the held selected vote button kept its resting fill'
      );
    } finally {
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
    await waitUntil(
      () => getComputedStyle(selected).backgroundColor === 'rgb(0, 51, 102)',
      'the released selected vote button never returned to its selected fill'
    );
  });
});

describe('collecting already-slotted prompt content without relying on the initial slotchange', () => {
  it('reveals [part="prompt"] when the "prompt" slot is already populated at connect, even with the initial slotchange swallowed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow that one event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding (`onPromptSlotChange`) ever sees
    // it.
    const prompt = document.createElement('span');
    prompt.slot = 'prompt';
    prompt.textContent = 'The prompt';
    const el = document.createElement('lr-compare-panel') as LyraComparePanel;
    el.append(prompt);
    document.body.append(el);
    // Synchronously after connect: `renderRoot` already exists (created in the constructor,
    // before the first render), well before the browser can dispatch the initial event.
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true, once: true }
    );
    try {
      await el.updateComplete;
      // Give a real initial slotchange (queued around slot assignment) time to arrive and be
      // swallowed, so the assertions below only see whatever `firstUpdated()` alone collected.
      await waitUntil(() => intercepted === 1, 'initial slotchange arrived');
      expect(
        intercepted,
        "a real browser does fire the slot's initial slotchange -- this test suppresses it to reproduce happy-dom, which never fires it at all"
      ).to.equal(1);
      const promptPart = el.shadowRoot!.querySelector('[part="prompt"]') as HTMLElement;
      expect(
        promptPart.hasAttribute('hidden'),
        "firstUpdated() collected the already-slotted prompt content and revealed [part=\"prompt\"], with no slotchange ever reaching the component's own listener"
      ).to.be.false;
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection does not flip the prompt visibility back off', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
    // initial `slotchange` fire for the same batch. The diagnostic listener below proves the
    // second (real) firing actually happened, so this test exercises the double-invocation path
    // it claims to, rather than accidentally passing because the browser only fired the event
    // once.
    const prompt = document.createElement('span');
    prompt.slot = 'prompt';
    prompt.textContent = 'The prompt';
    const el = document.createElement('lr-compare-panel') as LyraComparePanel;
    el.append(prompt);
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener('slotchange', () => realSlotchangeCount++, { capture: true });
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'initial slotchange arrived');
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      // Same outcome as the suppressed-event test above: the prompt stays revealed, with no
      // flicker back to hidden from a second, redundant collection pass.
      const promptPart = el.shadowRoot!.querySelector('[part="prompt"]') as HTMLElement;
      expect(promptPart.hasAttribute('hidden')).to.be.false;
    } finally {
      el.remove();
    }
  });
});

describe('lr-compare-panel deprecated --lr-compare-panel-selected-background alias', () => {
  const fill = (el: LyraComparePanel): string =>
    getComputedStyle(el.shadowRoot!.querySelector('[part="vote-button"][data-selected]') as HTMLElement).backgroundColor;

  it('paints the selected vote from the canonical name, still honours the old one, and lets the canonical name win', async () => {
    const canonical = await fixture<LyraComparePanel>(
      html`<lr-compare-panel vote="a" style="--lr-compare-panel-selected-bg: rgb(1, 2, 3)"></lr-compare-panel>`,
    );
    const alias = await fixture<LyraComparePanel>(
      html`<lr-compare-panel vote="a" style="--lr-compare-panel-selected-background: rgb(1, 2, 3)"></lr-compare-panel>`,
    );
    const both = await fixture<LyraComparePanel>(
      html`<lr-compare-panel
        vote="a"
        style="--lr-compare-panel-selected-bg: rgb(4, 5, 6); --lr-compare-panel-selected-background: rgb(1, 2, 3)"
      ></lr-compare-panel>`,
    );
    expect(fill(canonical)).to.equal('rgb(1, 2, 3)');
    expect(fill(alias)).to.not.equal('rgb(1, 2, 3)');
    expect(fill(both)).to.equal('rgb(4, 5, 6)');
  });
});

it('removes lr-vote while retaining the canonical request and its default write', async () => {
  const el = await fixture<LyraComparePanel>(html`<lr-compare-panel item-id="pair-1"></lr-compare-panel>`);
  let legacyEvents = 0;
  el.addEventListener('lr-vote', () => legacyEvents++);
  const request = oneEvent(el, 'lr-vote-request');
  (el.shadowRoot!.querySelector('[part="vote-button"]') as HTMLButtonElement).click();
  expect((await request).detail).to.deep.equal({ choice: 'a', itemId: 'pair-1' });
  await el.updateComplete;
  expect(el.vote).to.equal('a');
  expect(legacyEvents).to.equal(0);
});

it('keeps explicit host vote writes and blocks recursive requests', async () => {
  const el = await fixture<LyraComparePanel>(html`<lr-compare-panel item-id="pair"></lr-compare-panel>`);
  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="vote-button"]')!;
  let requests = 0;
  el.addEventListener('lr-vote-request', () => {
    requests++;
    el.vote = 'b';
    if (requests === 1) button.dispatchEvent(new MouseEvent('click'));
  });
  button.click();
  expect(requests).to.equal(1);
  expect(el.vote).to.equal('b');
});

it('falls back to the localized pane names for whitespace-only labels', async () => {
  const el = await fixture<LyraComparePanel>(html`<lr-compare-panel label-a="   " label-b="B model"></lr-compare-panel>`);
  const names = [...el.shadowRoot!.querySelectorAll('[part^="pane-"][role="region"]')].map((pane) => pane.getAttribute('aria-label'));
  expect(names).to.deep.equal(['Response A', 'B model']);
});

it('keeps keyboard focus in the panel when the focused vote is removed or disabled', async () => {
  const el = await fixture<LyraComparePanel>(html`<lr-compare-panel></lr-compare-panel>`);
  const votes = () => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="vote-button"]')];
  await focusByKeyboard(votes()[0]!);
  el.allowedVotes = ['b', 'tie'];
  await el.updateComplete;
  expect(votes().length).to.equal(2);
  expect(el.shadowRoot!.activeElement === votes()[0]).to.be.true;
  el.disabled = true;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
});

it('clears a prior same-value vote write before a later itemId change and ignores disallowed votes', async () => {
  const el = await fixture<LyraComparePanel>(html`<lr-compare-panel item-id="pair-1" vote="a"></lr-compare-panel>`);
  el.vote = 'a';
  await Promise.resolve();
  el.itemId = 'pair-2';
  await el.updateComplete;
  expect(el.vote).to.equal(null);

  const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="vote-button"]')!;
  let requests = 0;
  el.addEventListener('lr-vote-request', () => requests++);
  el.addEventListener('click', () => { el.allowedVotes = ['b']; }, { capture: true, once: true });
  button.click();
  expect(requests).to.equal(0);
  expect(el.vote).to.equal(null);
});

it('paints the selected vote button with system highlight colors in forced-colors mode', async () => {
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const el = await fixture<LyraComparePanel>(html`<lr-compare-panel vote="a"></lr-compare-panel>`);
    const selected = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="vote-button"][data-selected]')!;
    const style = getComputedStyle(selected);
    expect(style.backgroundColor).to.equal(resolvedInShadow(el, 'background-color: Highlight', 'background-color'));
    expect(style.color).to.equal(resolvedInShadow(el, 'color: HighlightText', 'color'));
    expect(style.outlineStyle).to.equal('solid');
    expect(style.outlineColor).to.equal(resolvedInShadow(el, 'outline-color: CanvasText', 'outline-color'));
  } finally {
    await setForcedColors('none');
  }
});

it('keeps the selected vote button readable while pressed in forced-colors mode', async () => {
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const el = await fixture<LyraComparePanel>(html`<lr-compare-panel data-lr-theme-scope vote="a" style="--lr-transition-fast: 0s"></lr-compare-panel>`);
    const selected = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="vote-button"][data-selected]')!;
    await hoverUntilMatched(selected, 'selected vote button receives hover');
    await sendMouse({ type: 'down' });
    await waitUntil(() => selected.matches(':active'), 'the selected vote button is pressed');
    const style = getComputedStyle(selected);
    expect(style.backgroundColor).to.equal(resolvedInShadow(el, 'background-color: Highlight', 'background-color'));
    expect(style.color).to.equal(resolvedInShadow(el, 'color: HighlightText', 'color'));
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

it('normalizes unknown vote attribute and property values to null and removes the reflected attribute', async () => {
  const el = await fixture<LyraComparePanel>(html`<lr-compare-panel vote="invalid"></lr-compare-panel>`);
  expect(el.vote).to.equal(null);
  expect(el.hasAttribute('vote')).to.equal(false);
  expect(el.shadowRoot!.querySelector('[part="vote-button"][data-selected]') === null).to.equal(true);

  el.vote = 'b';
  await el.updateComplete;
  expect(el.vote).to.equal('b');
  expect(el.getAttribute('vote')).to.equal('b');

  el.vote = 'bogus' as unknown as 'a';
  await el.updateComplete;
  expect(el.vote).to.equal(null);
  expect(el.hasAttribute('vote')).to.equal(false);
});

it('aborts the vote commit when an lr-vote-request listener removes that choice from allowedVotes', async () => {
  const el = await fixture<LyraComparePanel>(html`<lr-compare-panel item-id="pair-1"></lr-compare-panel>`);
  let changes = 0;
  el.addEventListener('lr-vote-change', () => { changes += 1; });
  el.addEventListener('lr-vote-request', () => {
    el.allowedVotes = ['b', 'tie'];
  }, { once: true });
  const buttonA = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="vote-button"]')!;
  buttonA.click();
  await el.updateComplete;
  expect(el.vote).to.equal(null);
  expect(changes).to.equal(0);
});
