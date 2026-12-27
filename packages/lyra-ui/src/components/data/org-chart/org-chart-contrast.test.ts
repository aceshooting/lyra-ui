import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { contrastRatio, toRgba } from '../../../../test/color-contrast.js';
import { twoFrames } from '../../../../test/frames.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-org-chart.js';
import type { LyraOrgChart, LyraOrgChartNode } from './org-chart.class.js';

const NODES: readonly LyraOrgChartNode[] = [
  {
    id: 'ceo',
    name: 'Ava Chen',
    title: 'Chief Executive Officer',
    department: 'Executive',
    status: 'active',
    children: [
      {
        id: 'vp',
        name: 'Nadia Okafor',
        title: 'VP Engineering',
        department: 'Engineering',
        status: 'active',
      },
    ],
  },
];

type CardState = {
  readonly label: string;
  readonly selectedKey: string;
  readonly query: string;
  readonly expectedParts: readonly string[];
  readonly dimmed: boolean;
};

const CARD_STATES: readonly CardState[] = [
  { label: 'plain', selectedKey: '', query: '', expectedParts: [], dimmed: false },
  { label: 'selected', selectedKey: 'ceo', query: '', expectedParts: ['card-selected'], dimmed: false },
  { label: 'match', selectedKey: '', query: 'Executive', expectedParts: ['card-match'], dimmed: false },
  {
    label: 'selected-match',
    selectedKey: 'ceo',
    query: 'Executive',
    expectedParts: ['card-selected', 'card-match'],
    dimmed: false,
  },
  { label: 'dimmed', selectedKey: '', query: 'Engineering', expectedParts: ['card-dimmed'], dimmed: true },
  {
    label: 'selected-dimmed',
    selectedKey: 'ceo',
    query: 'Engineering',
    expectedParts: ['card-selected', 'card-dimmed'],
    dimmed: true,
  },
];

const SECONDARY_PARTS = ['title', 'department', 'status'] as const;

type Rgb = [number, number, number];

function compositeOver(foreground: string, background: Rgb): Rgb {
  const [r, g, b, a] = toRgba(foreground);
  const alpha = a / 255;
  return [
    r * alpha + background[0] * (1 - alpha),
    g * alpha + background[1] * (1 - alpha),
    b * alpha + background[2] * (1 - alpha),
  ];
}

function blendOpacity(color: Rgb, backdrop: Rgb, opacity: number): Rgb {
  return [
    color[0] * opacity + backdrop[0] * (1 - opacity),
    color[1] * opacity + backdrop[1] * (1 - opacity),
    color[2] * opacity + backdrop[2] * (1 - opacity),
  ];
}

function toRgbCss([r, g, b]: Rgb): string {
  return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`;
}

function finishTransitions(element: Element): void {
  for (const animation of element.getAnimations()) {
    if (animation instanceof CSSTransition) animation.finish();
  }
}

function measureCardParts(
  card: HTMLElement,
  viewport: HTMLElement,
  context: string,
): readonly { part: string; ratio: number }[] {
  finishTransitions(card);
  const viewportStyle = getComputedStyle(viewport);
  const viewportRgba = toRgba(viewportStyle.backgroundColor);
  const backdrop: Rgb = [viewportRgba[0], viewportRgba[1], viewportRgba[2]];
  const cardStyle = getComputedStyle(card);
  const cardOpacity = Number(cardStyle.opacity);
  const cardSurface = compositeOver(cardStyle.backgroundColor, backdrop);
  const paintedBg = toRgbCss(blendOpacity(cardSurface, backdrop, cardOpacity));

  return SECONDARY_PARTS.map((part) => {
    const node = card.querySelector<HTMLElement>(`[part="${part}"]`);
    expect(node !== null, `${context}: missing [part="${part}"]`).to.equal(true);
    const paintedText = compositeOver(getComputedStyle(node!).color, cardSurface);
    const paintedFg = toRgbCss(blendOpacity(paintedText, backdrop, cardOpacity));
    return { part, ratio: contrastRatio(paintedFg, paintedBg) };
  });
}

describe('<lr-org-chart> secondary card text contrast across states', () => {
  for (const scheme of ['light', 'dark'] as const) {
    it(`maintains >= 4.5:1 WCAG AA contrast for title, department, and status across all card and pointer states (${scheme})`, async () => {
      await setReducedMotion('reduce');
      try {
        const el = await fixture<LyraOrgChart>(html`
          <lr-org-chart data-lr-theme=${scheme} label="Company" .nodes=${NODES}></lr-org-chart>
        `);
        await el.updateComplete;
        await twoFrames();

        const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="viewport"]')!;
        const failures: string[] = [];

        for (const state of CARD_STATES) {
          await resetMouse();
          el.selectedKey = state.selectedKey;
          el.query = state.query;
          await el.updateComplete;
          await twoFrames();

          const card = el.shadowRoot!.querySelector<HTMLElement>('[role="treeitem"][data-node-id="ceo"]')!;
          const parts = (card.getAttribute('part') ?? '').split(/\s+/u);
          for (const expectedPart of state.expectedParts) {
            expect(parts.includes(expectedPart), `${scheme}/${state.label}: missing ${expectedPart}`).to.equal(true);
          }
          const opacity = Number(getComputedStyle(card).opacity);
          if (state.dimmed) expect(opacity, `${scheme}/${state.label}: dimmed opacity`).to.be.lessThan(1);
          else expect(opacity, `${scheme}/${state.label}: opaque`).to.equal(1);

          // Rest state.
          expect(card.matches(':hover'), `${scheme}/${state.label}/rest: unexpected hover`).to.equal(false);
          expect(card.matches(':active'), `${scheme}/${state.label}/rest: unexpected active`).to.equal(false);
          finishTransitions(card);
          const restBg = getComputedStyle(card).backgroundColor;
          for (const { part, ratio } of measureCardParts(card, viewport, `${scheme}/${state.label}/rest`)) {
            if (ratio < 4.5) failures.push(`${scheme}/${state.label}/rest/${part}=${ratio.toFixed(3)}`);
          }

          // Hover state: aim at the card header name, clear of the bottom toggle button.
          const nameEl = card.querySelector<HTMLElement>('[part="name"]')!;
          await hoverUntilMatched(
            card,
            `${scheme}/${state.label}: card did not match :hover`,
            () => {
              const rect = nameEl.getBoundingClientRect();
              return [rect.left + rect.width / 2, rect.top + rect.height / 2];
            },
          );
          await waitUntil(() => {
            finishTransitions(card);
            return getComputedStyle(card).backgroundColor !== restBg;
          }, `${scheme}/${state.label}: hover did not change card background`);
          const hoverBg = getComputedStyle(card).backgroundColor;
          for (const { part, ratio } of measureCardParts(card, viewport, `${scheme}/${state.label}/hover`)) {
            if (ratio < 4.5) failures.push(`${scheme}/${state.label}/hover/${part}=${ratio.toFixed(3)}`);
          }

          // Press state: real pointer down while hovered on the card header.
          await sendMouse({ type: 'down' });
          await waitUntil(() => {
            finishTransitions(card);
            return card.matches(':active') && getComputedStyle(card).backgroundColor !== hoverBg;
          }, `${scheme}/${state.label}: press did not change card background`);
          for (const { part, ratio } of measureCardParts(card, viewport, `${scheme}/${state.label}/press`)) {
            if (ratio < 4.5) failures.push(`${scheme}/${state.label}/press/${part}=${ratio.toFixed(3)}`);
          }

          // Release in place so the viewport does not treat a pointer move while held as a pan drag.
          await sendMouse({ type: 'up' });
        }

        expect(failures, `${scheme} contrast failures`).to.deep.equal([]);
      } finally {
        await resetMouse();
        await setReducedMotion('no-preference');
      }
    });
  }
});
