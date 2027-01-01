/** Narrow layouts keep visible height across definite, automatic, minimum-sized and percentage heights. */
import { elementUpdated, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { initialCatalog } from '@aceshooting/lyra-gen/catalog.js';
import type { LyraGenNode } from '@aceshooting/lyra-gen/types.js';
import type { LiveWireEvent } from '@aceshooting/lyra-live/types.js';
import type { LyraLiveChatElement } from '@aceshooting/lyra-live/live-chat.js';
import '@aceshooting/lyra-live/live-chat.js';
import { composerOf, doneEvent, fakeTransport, loadDeferredParts, sendAndWait, serverConfig, settle, waitFor } from './fake-transport.js';

type Updating = HTMLElement & { updateComplete?: Promise<unknown> };

const find = <T extends HTMLElement = HTMLElement>(element: LyraLiveChatElement, selector: string): T | null =>
  element.shadowRoot!.querySelector<T>(selector);

const splitBase = (element: LyraLiveChatElement): HTMLElement =>
  find(element, '.split')!.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;

const remPx = (): number => Number.parseFloat(getComputedStyle(document.documentElement).fontSize);

const makeBoard = (title: string, rows = 4): LiveWireEvent => {
  const children: LyraGenNode[] = Array.from({ length: rows }, (_, index) => ({
    id: `row-${index}`,
    type: 'text',
    text: `${title} summary row ${index + 1} with enough copy to take vertical space in a narrow pane.`,
  }));
  return {
    type: 'dashboard',
    title,
    view: {
      version: '1',
      catalog: { id: initialCatalog.id, version: initialCatalog.version },
      surfaceId: 'lyra-live',
      revision: 1,
      root: { id: 'root', type: 'stack', children },
    },
  } as unknown as LiveWireEvent;
};

const boardTurn = (prompt: string, title = 'Sales overview', rows = 4): LiveWireEvent[] => [
  makeBoard(title, rows),
  { type: 'text', text: `Reply for ${prompt}` },
  doneEvent(prompt, `Reply for ${prompt}`),
];

const textTurn = (prompt: string, index: number): LiveWireEvent[] => [
  { type: 'text', text: `Detailed answer ${index} for ${prompt}.\nLine two of reply ${index}.\nLine three of reply ${index}.` },
  doneEvent(prompt, `Detailed answer ${index}`),
];

interface HeightCase {
  name: string;
  wrapperStyle: string;
  chatStyle: string;
  expectedHeightPx?: () => number;
  minHeightPx?: () => number;
  bounded: boolean;
}

const HEIGHT_CASES: readonly HeightCase[] = [
  {
    name: 'default block size (36rem)',
    wrapperStyle: 'inline-size: 390px',
    chatStyle: '',
    expectedHeightPx: () => 36 * remPx(),
    bounded: true,
  },
  {
    name: 'automatic block size (--lr-live-chat-block-size: auto)',
    wrapperStyle: 'inline-size: 390px',
    chatStyle: '--lr-live-chat-block-size: auto',
    bounded: false,
  },
  {
    name: 'automatic block size with min-block-size: 46rem',
    wrapperStyle: 'inline-size: 390px',
    chatStyle: '--lr-live-chat-block-size: auto; min-block-size: 46rem',
    minHeightPx: () => 46 * remPx(),
    bounded: false,
  },
  {
    name: 'fixed block size (--lr-live-chat-block-size: 32rem)',
    wrapperStyle: 'inline-size: 390px',
    chatStyle: '--lr-live-chat-block-size: 32rem',
    expectedHeightPx: () => 32 * remPx(),
    bounded: true,
  },
  {
    name: '100% block size inside an auto-height parent',
    wrapperStyle: 'inline-size: 390px; block-size: auto',
    chatStyle: '--lr-live-chat-block-size: 100%',
    bounded: false,
  },
];

async function mountNarrow(
  layout: 'switch' | 'stacked',
  heightCase: HeightCase,
  turns: LiveWireEvent[][],
  examples: string[] = ['Show sales overview', 'Compare quarterly revenue'],
): Promise<LyraLiveChatElement> {
  const wrapper = await fixture<HTMLElement>(html`
    <div style=${heightCase.wrapperStyle}>
      <lr-live-chat
        mode="server"
        narrow-layout=${layout}
        style=${heightCase.chatStyle}
        .catalog=${initialCatalog}
        .examples=${examples}
        .transport=${fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns })}
      ></lr-live-chat>
    </div>
  `);
  const element = wrapper.firstElementChild as LyraLiveChatElement;
  await elementUpdated(element);
  await waitUntil(
    () => layout === 'switch'
      ? find(element, '.base')!.hasAttribute('data-pane')
      : find(element, '.split')!.hasAttribute('stacked') && !find(element, '.base')!.hasAttribute('data-pane'),
    `narrow ${layout} layout settled`,
  );
  await waitFor(element, '[part~="composer"]');
  if (examples.length) await waitFor(element, '.chips');
  await elementUpdated(element);
  const composer = composerOf(element);
  await composer.updateComplete;
  const chips = find<Updating>(element, '.chips');
  await chips?.updateComplete;
  await settle(2);
  return element;
}

/** Asserts that `box` has positive height and is not clipped outside `clip` along the block axis. */
function expectVisibleInside(label: string, box: DOMRect, clip: DOMRect): void {
  expect(box.height, `${label} has positive height`).to.be.greaterThan(0);
  expect(box.width, `${label} has positive width`).to.be.greaterThan(0);
  expect(box.bottom, `${label} reaches below clip top`).to.be.greaterThan(clip.top + 1);
  expect(box.top, `${label} starts above clip bottom`).to.be.lessThan(clip.bottom - 1);
}

describe('lr-live-chat narrow height matrix', () => {
  before(loadDeferredParts);

  for (const layout of ['switch', 'stacked'] as const) {
    for (const heightCase of HEIGHT_CASES) {
      it(`keeps chips, composer, transcript and dashboard visible in ${layout} layout with ${heightCase.name}`, async function () {
        this.timeout(15_000);
        const element = await mountNarrow(layout, heightCase, [boardTurn('Show sales overview', 'Sales overview', 6)]);
        const hostBox = element.getBoundingClientRect();
        const base = find(element, '.base')!;
        const baseBox = base.getBoundingClientRect();
        const split = find(element, '.split')!;
        const splitBox = split.getBoundingClientRect();
        const splitBaseBox = splitBase(element).getBoundingClientRect();
        const viewport = find(element, '.viewport')!;
        const viewportBox = viewport.getBoundingClientRect();
        const chips = find(element, '.chips')!;
        const chipButton = chips.shadowRoot!.querySelector<HTMLElement>('[part~="chip"]')!;
        const chipBox = chipButton.getBoundingClientRect();
        const composer = composerOf(element);
        const composerBox = composer.getBoundingClientRect();

        expect(splitBox.height, '.split height before turn').to.be.greaterThan(0);
        expect(splitBaseBox.height, '.split::part(base) height before turn').to.be.greaterThan(0);
        expect(viewportBox.height, '.viewport height before turn').to.be.greaterThan(0);
        expectVisibleInside('suggestion chip', chipBox, splitBaseBox);
        expectVisibleInside('composer', composerBox, splitBaseBox);
        expect(composer.checkVisibility({ visibilityProperty: true }), 'composer visible').to.equal(true);
        expect(chips.checkVisibility({ visibilityProperty: true }), 'chips visible').to.equal(true);

        const footBox = find(element, '.foot')!.getBoundingClientRect();
        if (heightCase.expectedHeightPx) {
          expect(hostBox.height, 'host matches definite block-size').to.be.closeTo(heightCase.expectedHeightPx(), 1);
          if (layout === 'switch') {
            expect(base.scrollHeight, 'base does not overflow fixed height').to.be.at.most(base.clientHeight + 1);
            expect(hostBox.bottom - footBox.bottom, 'composer footer sits at bottom').to.be.closeTo(0, 1);
          }
        }
        if (heightCase.minHeightPx) {
          expect(hostBox.height, 'host honors min-block-size').to.be.at.least(heightCase.minHeightPx() - 1);
          expect(baseBox.height, '.base fills host min-block-size').to.be.closeTo(hostBox.height, 1);
          if (layout === 'switch') {
            expect(hostBox.bottom - footBox.bottom, 'composer footer sits at bottom of min-block-size').to.be.closeTo(0, 1);
          }
        }

        // Click the chip directly to verify reachability and render a dashboard.
        const turnDone = oneEvent(element, 'lr-live-turn');
        chipButton.click();
        await turnDone;
        await waitUntil(() => element.liveView !== null, 'dashboard view mounted');
        await elementUpdated(element);
        await (element.liveView as Updating).updateComplete;
        await settle(2);

        const afterSplitBox = split.getBoundingClientRect();
        const afterSplitBaseBox = splitBase(element).getBoundingClientRect();
        const turnBox = find(element, '[data-turn]')!.getBoundingClientRect();
        const afterComposerBox = composer.getBoundingClientRect();

        expect(afterSplitBox.height, '.split height after turn').to.be.greaterThan(0);
        expect(afterSplitBaseBox.height, '.split::part(base) height after turn').to.be.greaterThan(0);
        expectVisibleInside('transcript turn', turnBox, afterSplitBaseBox);
        expectVisibleInside('composer after turn', afterComposerBox, afterSplitBaseBox);

        if (layout === 'switch') {
          const openBtn = find(element, '[data-action="open-dashboard"]')!;
          expectVisibleInside('open-dashboard button', openBtn.getBoundingClientRect(), afterSplitBaseBox);
          openBtn.click();
          await elementUpdated(element);
          await settle(2);

          expect(base.getAttribute('data-pane')).to.equal('dashboard');
          const dashHostBox = element.getBoundingClientRect();
          const dashBaseBox = base.getBoundingClientRect();
          const dashSplitBox = split.getBoundingClientRect();
          const dashSplitBaseBox = splitBase(element).getBoundingClientRect();
          const canvas = find(element, '.canvas')!;
          const canvasBox = canvas.getBoundingClientRect();
          const liveView = element.liveView!;
          const liveViewBox = liveView.getBoundingClientRect();
          const dashComposerBox = composer.getBoundingClientRect();

          expect(dashSplitBox.height, '.split height in dashboard pane').to.be.greaterThan(0);
          expect(dashSplitBaseBox.height, '.split::part(base) height in dashboard pane').to.be.greaterThan(0);
          expectVisibleInside('canvas in dashboard pane', canvasBox, dashSplitBaseBox);
          expectVisibleInside('lr-gen-view in dashboard pane', liveViewBox, dashSplitBaseBox);
          expectVisibleInside('composer in dashboard pane', dashComposerBox, dashSplitBaseBox);
          expect(canvas.checkVisibility({ visibilityProperty: true }), 'canvas visible').to.equal(true);
          expect(liveView.checkVisibility({ visibilityProperty: true }), 'liveView visible').to.equal(true);
          expect(dashComposerBox.top, 'composer stays below dashboard pane').to.be.at.least(canvasBox.bottom - 1);

          const dashFootBox = find(element, '.foot')!.getBoundingClientRect();
          if (heightCase.expectedHeightPx) {
            expect(dashHostBox.height, 'dashboard pane stays bounded').to.be.closeTo(heightCase.expectedHeightPx(), 1);
            expect(base.scrollHeight, 'base stays bounded in dashboard pane').to.be.at.most(base.clientHeight + 1);
            expect(dashHostBox.bottom - dashFootBox.bottom, 'composer footer sits at bottom in dashboard pane').to.be.closeTo(0, 1);
          }
          if (heightCase.minHeightPx) {
            expect(dashHostBox.height, 'dashboard pane honors min-block-size').to.be.at.least(heightCase.minHeightPx() - 1);
            expect(dashBaseBox.height, '.base fills host in dashboard pane').to.be.closeTo(dashHostBox.height, 1);
            expect(dashHostBox.bottom - dashFootBox.bottom, 'composer footer sits at bottom with min-block-size').to.be.closeTo(0, 1);
          }
        } else {
          const canvas = find(element, '.canvas')!;
          const canvasBox = canvas.getBoundingClientRect();
          const liveView = element.liveView!;
          const liveViewBox = liveView.getBoundingClientRect();
          expect(canvas.checkVisibility({ visibilityProperty: true }), 'stacked canvas visible').to.equal(true);
          expect(liveView.checkVisibility({ visibilityProperty: true }), 'stacked liveView visible').to.equal(true);
          expect(canvasBox.height, 'stacked canvas has positive height').to.be.greaterThan(0);
          expect(liveViewBox.height, 'stacked liveView has positive height').to.be.greaterThan(0);
          expect(canvasBox.top, 'stacked canvas sits below composer').to.be.at.least(afterComposerBox.bottom - 1);
        }
      });
    }
  }

  it('scrolls long transcripts and tall dashboards internally without growing past a fixed height in switch layout', async function () {
    this.timeout(20_000);
    const turns: LiveWireEvent[][] = [
      boardTurn('Board', 'Tall dashboard', 28),
      ...Array.from({ length: 18 }, (_, index) => textTurn(`Question ${index + 1}`, index + 1)),
    ];
    const element = await mountNarrow(
      'switch',
      { name: 'fixed 500px', wrapperStyle: 'inline-size: 390px', chatStyle: '--lr-live-chat-block-size: 500px', bounded: true },
      turns,
      [],
    );
    await sendAndWait(element, 'Board');
    for (let index = 0; index < 14; index += 1) await sendAndWait(element, `Question ${index + 1}`);
    await waitUntil(() => element.liveView !== null, 'tall dashboard mounted');
    await elementUpdated(element);
    await (element.liveView as Updating).updateComplete;
    await settle(2);

    const base = find(element, '.base')!;
    const foot = find(element, '.foot')!;
    const scroll = find(element, '.viewport')!.shadowRoot!.querySelector<HTMLElement>('[part~="scroll"]')!;

    expect(element.getBoundingClientRect().height, 'chat pane stays at 500px').to.be.closeTo(500, 1);
    expect(base.scrollHeight, 'base does not overflow in chat pane').to.be.at.most(base.clientHeight + 1);
    expect(scroll.clientHeight, 'viewport scroll container has visible height').to.be.greaterThan(100);
    expect(scroll.scrollHeight, 'long transcript scrolls internally').to.be.greaterThan(scroll.clientHeight);
    expect(element.getBoundingClientRect().bottom - foot.getBoundingClientRect().bottom, 'composer footer stays flush at bottom').to.be.closeTo(0, 1);

    // Switch to the tall dashboard and confirm it also stays bounded at 500px and scrolls internally.
    const paneControl = find<Updating>(element, '[data-control="pane"]')!;
    await paneControl.updateComplete;
    paneControl.shadowRoot!.querySelectorAll<HTMLElement>('[part~="segment"]')[1]!.click();
    await elementUpdated(element);
    await settle(2);

    const canvas = find(element, '.canvas')!;
    const endPanel = find(element, '.split')!.shadowRoot!.querySelector<HTMLElement>('[part~="end"]')!;
    const dashboardScrolls = canvas.scrollHeight > canvas.clientHeight || endPanel.scrollHeight > endPanel.clientHeight;

    expect(element.getBoundingClientRect().height, 'dashboard pane stays at 500px').to.be.closeTo(500, 1);
    expect(base.scrollHeight, 'base does not overflow in dashboard pane').to.be.at.most(base.clientHeight + 1);
    expect(canvas.clientHeight, 'canvas has visible height').to.be.greaterThan(100);
    expect(dashboardScrolls, 'tall dashboard scrolls internally').to.equal(true);
    expect(element.getBoundingClientRect().bottom - foot.getBoundingClientRect().bottom, 'composer footer stays flush at bottom in dashboard pane').to.be.closeTo(0, 1);
  });

  it('keeps an empty narrow switch chat visible with automatic height and even with display: block on the host', async () => {
    const element = await mountNarrow(
      'switch',
      { name: 'auto display block', wrapperStyle: 'inline-size: 390px', chatStyle: 'display: block; --lr-live-chat-block-size: auto', bounded: false },
      [],
      [],
    );
    const splitBaseBox = splitBase(element).getBoundingClientRect();
    const composerBox = composerOf(element).getBoundingClientRect();
    expect(find(element, '.split')!.getBoundingClientRect().height, '.split has positive height').to.be.greaterThan(0);
    expect(splitBaseBox.height, '.split::part(base) has positive height').to.be.greaterThan(0);
    expectVisibleInside('composer', composerBox, splitBaseBox);
  });

  it('transitions cleanly between wide and narrow with automatic height and multiple modes', async function () {
    this.timeout(15_000);
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 900px">
        <lr-live-chat
          mode="server"
          style="--lr-live-chat-block-size: auto"
          .modes=${['scripted', 'browser', 'server']}
          .catalog=${initialCatalog}
          .examples=${['Show sales overview']}
          .transport=${fakeTransport({ config: serverConfig([{ id: 'model-a', label: 'Model A' }]), turns: [boardTurn('Show sales overview', 'Sales overview', 10)] })}
        ></lr-live-chat>
      </div>
    `);
    const element = wrapper.firstElementChild as LyraLiveChatElement;
    await elementUpdated(element);
    await waitFor(element, '.chips');
    await settle(2);

    wrapper.style.inlineSize = '390px';
    await waitUntil(() => find(element, '.base')!.hasAttribute('data-pane'), 'enters narrow switch mode');
    await settle(2);

    const chips = find(element, '.chips')!;
    const chipButton = chips.shadowRoot!.querySelector<HTMLElement>('[part~="chip"]')!;
    expectVisibleInside('chip after wide->narrow resize', chipButton.getBoundingClientRect(), splitBase(element).getBoundingClientRect());

    const done = oneEvent(element, 'lr-live-turn');
    chipButton.click();
    await done;
    await waitUntil(() => element.liveView !== null, 'dashboard rendered');
    await elementUpdated(element);
    await (element.liveView as Updating).updateComplete;
    await settle(2);

    find(element, '[data-action="open-dashboard"]')!.click();
    await elementUpdated(element);
    await settle(2);

    expectVisibleInside('dashboard after wide->narrow resize', element.liveView!.getBoundingClientRect(), splitBase(element).getBoundingClientRect());

    wrapper.style.inlineSize = '900px';
    await waitUntil(() => !find(element, '.base')!.hasAttribute('data-pane'), 'returns to wide mode');
    await settle(2);
    expect(find(element, '.split')!.getBoundingClientRect().height, '.split stays positive in wide mode').to.be.greaterThan(0);
  });
});
