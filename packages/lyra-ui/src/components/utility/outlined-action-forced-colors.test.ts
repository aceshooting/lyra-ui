import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../test/wtr-mouse.js';
import '../lr-diff-view.js';
import '../lr-random-content.js';

/** Under forced colors a hovered or pressed outlined action paints HighlightText on Highlight. */
async function expectSystemPair(target: HTMLElement): Promise<void> {
  const probe = document.createElement('div');
  probe.style.cssText = 'background-color: Highlight; color: HighlightText';
  document.body.append(probe);
  try {
    await setForcedColors('active');
    if (!matchMedia('(forced-colors: active)').matches) return;
    const [highlight, highlightText] = [getComputedStyle(probe).backgroundColor, getComputedStyle(probe).color];
    const pair = () => [getComputedStyle(target).backgroundColor, getComputedStyle(target).color];
    await hoverUntilMatched(target, 'the pointer reaches the action');
    await waitUntil(() => pair()[0] === highlight, 'the hover fill is Highlight');
    expect(pair(), 'hover').to.deep.equal([highlight, highlightText]);
    await sendMouse({ type: 'down' });
    await waitUntil(() => target.matches(':active'), 'the action is pressed');
    expect(pair(), 'press').to.deep.equal([highlight, highlightText]);
  } finally {
    await resetMouse();
    probe.remove();
    await setForcedColors('none');
  }
}

it('lr-diff-view copy button keeps HighlightText on Highlight', async () => {
  const el = await fixture<HTMLElement>(html`<lr-diff-view copyable style="--lr-transition-interactive: none"
    .oldText=${'a'} .newText=${'b'}></lr-diff-view>`);
  await expectSystemPair(el.shadowRoot!.querySelector<HTMLElement>('[part="copy-button"]')!);
});

it('lr-diff-view highlight action keeps HighlightText on Highlight', async () => {
  const el = await fixture<HTMLElement>(html`<lr-diff-view style="--lr-transition-interactive: none"
    .oldText=${'a\nb'} .newText=${'a\nc'} .highlights=${[{ id: 'h1', anchor: { kind: 'line-range', start: 1 } }]}></lr-diff-view>`);
  await expectSystemPair(el.shadowRoot!.querySelector<HTMLElement>('[part="line-highlight-action"]')!);
});

it('lr-random-content actions keep HighlightText on Highlight', async () => {
  const el = await fixture<HTMLElement>(html`<lr-random-content with-next style="--lr-transition-interactive: none"><span>A</span><span>B</span></lr-random-content>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="next-button"]') !== null, 'the controls render');
  await expectSystemPair(el.shadowRoot!.querySelector<HTMLElement>('[part="next-button"]')!);
});
