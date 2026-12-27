import { expect, fixture, html } from '@open-wc/testing';
import { opaqueBackgroundRgb, probePointerContrast } from '../../../../test/contrast-probe.js';
import { twoFrames } from '../../../../test/frames.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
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
        const backdrop = opaqueBackgroundRgb(viewport, `${scheme}/viewport`);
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

          const targets = SECONDARY_PARTS.map((part) => {
            const node = card.querySelector<HTMLElement>(`[part="${part}"]`);
            expect(node !== null, `${scheme}/${state.label}: missing [part="${part}"]`).to.equal(true);
            return { label: part, node: node! };
          });
          // Aim at the card header name, clear of the bottom toggle button.
          const nameEl = card.querySelector<HTMLElement>('[part="name"]')!;
          const phases = await probePointerContrast({
            surface: card,
            backdrop,
            targets,
            context: `${scheme}/${state.label}`,
            point: () => {
              const rect = nameEl.getBoundingClientRect();
              return [rect.left + rect.width / 2, rect.top + rect.height / 2];
            },
          });

          for (const { phase, measurements } of phases) {
            for (const { label, ratio } of measurements) {
              if (ratio < 4.5) failures.push(`${scheme}/${state.label}/${phase}/${label}=${ratio.toFixed(3)}`);
            }
          }
        }

        expect(failures, `${scheme} contrast failures`).to.deep.equal([]);
      } finally {
        await resetMouse();
        await setReducedMotion('no-preference');
      }
    });
  }
});
