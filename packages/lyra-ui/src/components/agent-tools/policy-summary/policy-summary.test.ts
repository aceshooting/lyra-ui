import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-policy-summary.js';
import type { LyraPolicySummary, PolicyDecision } from '../../lr-policy-summary.js';

const decisions: PolicyDecision[] = [
  {
    id: 'd1',
    category: 'guardrail',
    label: 'Self-harm content',
    state: 'allow',
    explanation: 'No self-harm content was detected in this response.',
  },
  {
    id: 'd2',
    category: 'permission',
    label: 'Read customer records',
    state: 'deny',
    explanation: 'This agent is not permitted to read customer PII in this workspace.',
    detail: 'Matched rule "no-pii-read" (policy v3). Evidence: field "ssn" requested on table "customers".',
  },
  {
    id: 'd3',
    category: 'privacy',
    label: 'Share location data',
    state: 'needs-review',
    explanation: 'Sharing precise location requires a human reviewer before this can proceed.',
  },
  {
    id: 'd4',
    category: 'tool',
    label: 'run_shell',
    state: 'deny',
    explanation: 'Shell execution is disabled for this session.',
  },
];

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', [
  'policySummaryAllowCount',
  'policySummaryDenyCount',
  'policySummaryNeedsReviewCount',
  'policySummaryLabel',
  'policySummaryCategoryGuardrail',
  'policySummaryStateAllow',
  'policySummaryCategoryPermission',
  'policySummaryStateDeny',
  'policySummaryDetailLabel',
  'policySummaryCategoryPrivacy',
  'policySummaryStateNeedsReview',
  'policySummaryCategoryTool',
]);
it('renders historical explanations without mounting live status or alert roles', async () => {
  const el = (await fixture(html`<lr-policy-summary .decisions=${decisions}></lr-policy-summary>`)) as LyraPolicySummary;
  const explanations = [...el.shadowRoot!.querySelectorAll('[part="explanation"]')];
  expect(explanations.length).to.equal(decisions.length);
  expect(explanations.every((node) => !node.shadowRoot?.querySelector('[role="status"],[role="alert"]'))).to.be.true;
});

it('keeps an expanded detail with its own decision when the host inserts one above it', async () => {
  const el = await fixture<LyraPolicySummary>(html`<lr-policy-summary .decisions=${decisions}></lr-policy-summary>`);
  const detail = el.shadowRoot!.querySelector('[part="detail"]') as HTMLElement & { open: boolean };
  detail.open = true;
  await el.updateComplete;
  el.decisions = [
    { id: 'd0', category: 'tool', label: 'New check', state: 'deny', explanation: 'Resolved later.', detail: 'Different evidence' },
    ...decisions,
  ];
  await el.updateComplete;
  const row = detail.closest('[part="decision"]')!;
  expect(row.querySelector('[part="label"]')!.textContent).to.equal('Read customer records');
  expect(detail.textContent).to.contain('no-pii-read');
  expect(detail.open).to.be.true;
  const inserted = el.shadowRoot!.querySelector('[part="detail"]') as HTMLElement & { open: boolean };
  expect(inserted.open).to.be.false;
});

it('normalizes duplicate decision ids first-wins before counts and disclosure rows', async () => {
  const el = await fixture<LyraPolicySummary>(html`
    <lr-policy-summary .decisions=${[
      { id: 'same', category: 'tool', label: 'First decision', state: 'allow', explanation: 'first' },
      { id: 'same', category: 'tool', label: 'Later decision', state: 'deny', explanation: 'later' },
    ]}></lr-policy-summary>
  `);
  const rows = el.shadowRoot!.querySelectorAll('[part="decision"]');
  expect(rows).to.have.length(1);
  expect(rows[0]!.textContent).to.contain('First decision');
  expect(rows[0]!.textContent).not.to.contain('Later decision');
  expect(el.shadowRoot!.querySelector('[part="count"][data-state="allow"]')!.textContent).to.contain('1');
  expect(el.shadowRoot!.querySelector('[part="count"][data-state="deny"]')!.textContent).to.contain('0');
});

it('drops decisions with unknown category or state while retaining valid neighboring decisions', async () => {
  const el = await fixture<LyraPolicySummary>(html`
    <lr-policy-summary .decisions=${[
      { id: 'kept', category: 'network', label: 'Bad category', state: 'allow', explanation: 'bad' },
      { id: 'bad-state', category: 'tool', label: 'Bad state', state: 'blocked', explanation: 'bad' },
      { id: 'kept', category: 'tool', label: 'Kept', state: 'allow', explanation: 'valid' },
    ] as unknown as PolicyDecision[]}></lr-policy-summary>
  `);

  const rows = el.shadowRoot!.querySelectorAll('[part="decision"]');
  expect(rows).to.have.length(1);
  expect(rows[0]!.textContent).to.include('Kept');
});

it('caps rendered decision rows at the render ceiling and shows a localized limit notice', async () => {
  const many: PolicyDecision[] = Array.from({ length: 600 }, (_, index) => ({
    id: `d-${index}`,
    category: 'tool',
    label: `Decision ${index}`,
    state: 'allow',
    explanation: 'Allowed by policy.',
  }));
  const el = (await fixture(html`<lr-policy-summary .decisions=${many}></lr-policy-summary>`)) as LyraPolicySummary;
  const rows = el.shadowRoot!.querySelectorAll('[part="decision"]');
  expect(rows).to.have.lengthOf(500);
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal(
    'Only the first 500 decisions are shown.',
  );
  // The allow/deny/needs-review summary counts still count every decision, not just the rendered subset.
  expect(el.shadowRoot!.querySelector('[part="count"][data-state="allow"]')?.textContent).to.equal('600 allowed');
});

it('renders no limit notice when decisions stays within the render ceiling', async () => {
  const el = (await fixture(
    html`<lr-policy-summary .decisions=${[
      { id: 'd1', category: 'tool', label: 'Decision', state: 'allow', explanation: 'Allowed.' },
    ]}></lr-policy-summary>`,
  )) as LyraPolicySummary;
  expect((el.shadowRoot!.querySelector('[part="limit"]')) == null).to.be.true;
});

describe('lr-policy-summary', () => {
  it('renders lr-empty when decisions is empty', async () => {
    const el = (await fixture(html`<lr-policy-summary></lr-policy-summary>`)) as LyraPolicySummary;
    expect(el.shadowRoot!.querySelector('lr-empty')).to.exist;
    expect((el.shadowRoot!.querySelector('[part="base"]')) == null).to.be.true;
  });

  it('renders visible localized allow/deny/needs-review counts, never color-only', async () => {
    const el = (await fixture(
      html`<lr-policy-summary .decisions=${decisions}></lr-policy-summary>`,
    )) as LyraPolicySummary;
    await el.updateComplete;
    const allow = el.shadowRoot!.querySelector('[part="count"][data-state="allow"]')!;
    const deny = el.shadowRoot!.querySelector('[part="count"][data-state="deny"]')!;
    const review = el.shadowRoot!.querySelector('[part="count"][data-state="needs-review"]')!;
    expect(allow.textContent).to.include('1');
    expect(deny.textContent).to.include('2');
    expect(review.textContent).to.include('1');
  });

  it('formats visible state counts with the effective locale', async () => {
    const el = (await fixture(
      html`<lr-policy-summary lang="ar-EG" .decisions=${decisions}></lr-policy-summary>`,
    )) as LyraPolicySummary;
    const deny = el.shadowRoot!.querySelector('[part="count"][data-state="deny"]')!;
    expect(deny.textContent).to.include(new Intl.NumberFormat('ar-EG').format(2));
  });

  it('renders one listitem per decision inside a role="list" wrapper', async () => {
    const el = (await fixture(
      html`<lr-policy-summary .decisions=${decisions}></lr-policy-summary>`,
    )) as LyraPolicySummary;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('[part="list"]')!;
    expect(list.getAttribute('role')).to.equal('list');
    const rows = el.shadowRoot!.querySelectorAll('[part="decision"]');
    expect(rows.length).to.equal(4);
    const firstRow = rows.item(0);
    if (!firstRow) throw new Error('Expected the first policy decision row to render.');
    expect(firstRow.getAttribute('role')).to.equal('listitem');
    expect(firstRow.getAttribute('data-state')).to.equal('allow');
    expect(firstRow.getAttribute('data-category')).to.equal('guardrail');
  });

  it('renders the category text, decision label, and a state badge with the mapped variant and localized text', async () => {
    const el = (await fixture(
      html`<lr-policy-summary .decisions=${decisions}></lr-policy-summary>`,
    )) as LyraPolicySummary;
    await el.updateComplete;
    const rows = [...el.shadowRoot!.querySelectorAll('[part="decision"]')];
    const denyRow = rows.find((r) => r.getAttribute('data-state') === 'deny' && r.getAttribute('data-category') === 'permission')!;
    expect(denyRow.querySelector('[part="category"]')!.textContent).to.equal('Permission');
    expect(denyRow.querySelector('[part="label"]')!.textContent).to.equal('Read customer records');
    const badge = denyRow.querySelector('[part="state-badge"]') as HTMLElement & { variant: string };
    expect(badge.variant).to.equal('danger');
    expect(badge.textContent!.trim()).to.equal('Deny');

    const allowRow = rows.find((r) => r.getAttribute('data-state') === 'allow')!;
    const allowBadge = allowRow.querySelector('[part="state-badge"]') as HTMLElement & { variant: string };
    expect(allowBadge.variant).to.equal('success');
    expect(allowBadge.textContent!.trim()).to.equal('Allow');

    const reviewRow = rows.find((r) => r.getAttribute('data-state') === 'needs-review')!;
    const reviewBadge = reviewRow.querySelector('[part="state-badge"]') as HTMLElement & { variant: string };
    expect(reviewBadge.variant).to.equal('warning');
    expect(reviewBadge.textContent!.trim()).to.equal('Needs review');
  });

  it('renders the historical explanation as static text without a live-region role', async () => {
    const el = (await fixture(
      html`<lr-policy-summary .decisions=${decisions}></lr-policy-summary>`,
    )) as LyraPolicySummary;
    await el.updateComplete;
    const rows = [...el.shadowRoot!.querySelectorAll('[part="decision"]')];
    const denyRow = rows.find((r) => r.getAttribute('data-state') === 'deny' && r.getAttribute('data-category') === 'permission')!;
    const explanation = denyRow.querySelector('[part="explanation"]') as HTMLElement;
    expect(explanation.tagName.toLowerCase()).to.equal('div');
    expect(explanation.getAttribute('role')).to.equal(null);
    expect(explanation.textContent!.trim()).to.equal(
      'This agent is not permitted to read customer PII in this workspace.',
    );
  });

  it('only renders a collapsed lr-details progressive-disclosure panel when detail is defined', async () => {
    const el = (await fixture(
      html`<lr-policy-summary .decisions=${decisions}></lr-policy-summary>`,
    )) as LyraPolicySummary;
    await el.updateComplete;
    const rows = [...el.shadowRoot!.querySelectorAll('[part="decision"]')];

    const denyRow = rows.find((r) => r.getAttribute('data-state') === 'deny' && r.getAttribute('data-category') === 'permission')!;
    const detailsEl = denyRow.querySelector('[part="detail"]') as HTMLElement & { open: boolean };
    expect((detailsEl) != null).to.equal(true);
    expect(detailsEl.tagName.toLowerCase()).to.equal('lr-details');
    expect(detailsEl.open).to.be.false;
    expect(detailsEl.textContent).to.include('Matched rule "no-pii-read"');

    const allowRow = rows.find((r) => r.getAttribute('data-state') === 'allow')!;
    expect((allowRow.querySelector('[part="detail"]')) == null).to.be.true;
  });

  it('contains nested disclosure lifecycle events at the decision boundary', async () => {
    const el = await fixture<LyraPolicySummary>(html`
      <lr-policy-summary .decisions=${decisions}></lr-policy-summary>
    `);
    const details = el.shadowRoot!.querySelector('[part="detail"]')!;
    let leaked = 0;
    el.addEventListener('lr-toggle', () => leaked++);

    details.dispatchEvent(new CustomEvent('lr-toggle', {
      bubbles: true,
      composed: true,
      detail: { open: true },
    }));

    expect(leaked).to.equal(0);
  });

  it('shrinks to a 320px allocation with a long label and explanation without horizontal overflow', async () => {
    const longDecisions: PolicyDecision[] = [
      {
        id: 'long',
        category: 'guardrail',
        label: 'ExtremelyLongUnbrokenGuardrailPolicyRuleIdentifierForTesting',
        state: 'needs-review',
        explanation:
          'This is an intentionally long, unbroken explanation of why this particular decision needs a human reviewer before it can proceed any further in the pipeline.',
      },
    ];
    const el = (await fixture(html`
      <lr-policy-summary style="inline-size: 320px; max-inline-size: 100%;" .decisions=${longDecisions}></lr-policy-summary>
    `)) as LyraPolicySummary;
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.scrollWidth).to.be.at.most(el.clientWidth + 1);
  });

  it('renders correctly under dir="rtl" and stays accessible', async () => {
    const el = (await fixture(html`
      <div dir="rtl"><lr-policy-summary .decisions=${decisions}></lr-policy-summary></div>
    `)) as HTMLElement;
    const summary = el.querySelector('lr-policy-summary') as LyraPolicySummary;
    await summary.updateComplete;
    expect(summary.shadowRoot!.querySelectorAll('[part="decision"]').length).to.equal(4);
    await expect(summary).to.be.accessible();
  });

  it('is accessible with a populated, mixed-state list', async () => {
    const el = (await fixture(
      html`<lr-policy-summary .decisions=${decisions}></lr-policy-summary>`,
    )) as LyraPolicySummary;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });

  it('is accessible in the empty state', async () => {
    const el = (await fixture(html`<lr-policy-summary></lr-policy-summary>`)) as LyraPolicySummary;
    await expect(el).to.be.accessible();
  });

  describe('localization', () => {
    it('localizes state-badge, category, and count text via this.localize()', async () => {
      const el = (await fixture(
        html`<lr-policy-summary
          .decisions=${decisions}
          .strings=${{
            policySummaryStateAllow: 'Autorisé',
            policySummaryStateDeny: 'Refusé',
            policySummaryStateNeedsReview: 'Révision requise',
            policySummaryCategoryGuardrail: 'Garde-fou',
            policySummaryAllowCount: '{count} autorisé',
          }}
        ></lr-policy-summary>`,
      )) as LyraPolicySummary;
      await el.updateComplete;
      const rows = [...el.shadowRoot!.querySelectorAll('[part="decision"]')];
      const allowRow = rows.find((r) => r.getAttribute('data-state') === 'allow')!;
      expect(allowRow.querySelector('[part="state-badge"]')!.textContent!.trim()).to.equal('Autorisé');
      expect(allowRow.querySelector('[part="category"]')!.textContent).to.equal('Garde-fou');
      const allowCount = el.shadowRoot!.querySelector('[part="count"][data-state="allow"]')!;
      expect(allowCount.textContent).to.equal('1 autorisé');
    });

    it('renders the built-in English fallback with no locale registered', async () => {
      const el = (await fixture(
        html`<lr-policy-summary .decisions=${decisions}></lr-policy-summary>`,
      )) as LyraPolicySummary;
      await el.updateComplete;
      const list = el.shadowRoot!.querySelector('[part="list"]')!;
      expect(list.getAttribute('aria-label')).to.equal('Policy decisions');
    });
  });

  it('names the decision list from a host label and restores its localized fallback', async () => {
    const el = (await fixture(
      html`<lr-policy-summary aria-label="Eval run 12 decisions" .decisions=${decisions}></lr-policy-summary>`,
    )) as LyraPolicySummary;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector('[part="list"]')!;
    expect(el.getAttribute('aria-label')).to.equal('Eval run 12 decisions');
    expect(list.getAttribute('aria-label')).to.equal('Eval run 12 decisions');

    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(list.getAttribute('aria-label')).to.equal('Policy decisions');
  });

  describe('per-state count color cssprops', () => {
    const summaryFixture = async (): Promise<LyraPolicySummary> => {
      const el = (await fixture(
        html`<lr-policy-summary .decisions=${decisions}></lr-policy-summary>`,
      )) as LyraPolicySummary;
      await el.updateComplete;
      return el;
    };
    const countOf = (el: LyraPolicySummary, state: string): HTMLElement =>
      el.shadowRoot!.querySelector(`[part="count"][data-state="${state}"]`) as HTMLElement;

    it('retints each state count independently via its own cssprop', async () => {
      const el = await summaryFixture();
      el.style.setProperty('--lr-policy-summary-count-allow-color', 'rgb(10, 20, 30)');
      el.style.setProperty('--lr-policy-summary-count-deny-color', 'rgb(40, 50, 60)');
      el.style.setProperty('--lr-policy-summary-count-needs-review-color', 'rgb(70, 80, 90)');
      expect(getComputedStyle(countOf(el, 'allow')).color).to.equal('rgb(10, 20, 30)');
      expect(getComputedStyle(countOf(el, 'deny')).color).to.equal('rgb(40, 50, 60)');
      expect(getComputedStyle(countOf(el, 'needs-review')).color).to.equal('rgb(70, 80, 90)');
    });

    it('renders byte-identically to the success/danger/warning token defaults when unset', async () => {
      const el = await summaryFixture();
      const allow = getComputedStyle(countOf(el, 'allow')).color;
      const deny = getComputedStyle(countOf(el, 'deny')).color;
      const needsReview = getComputedStyle(countOf(el, 'needs-review')).color;
      el.style.setProperty('--lr-policy-summary-count-allow-color', 'var(--lr-color-success)');
      el.style.setProperty('--lr-policy-summary-count-deny-color', 'var(--lr-color-danger)');
      el.style.setProperty('--lr-policy-summary-count-needs-review-color', 'var(--lr-color-warning)');
      expect(getComputedStyle(countOf(el, 'allow')).color).to.equal(allow);
      expect(getComputedStyle(countOf(el, 'deny')).color).to.equal(deny);
      expect(getComputedStyle(countOf(el, 'needs-review')).color).to.equal(needsReview);
    });
  });

  it('upgrades lazy detail disclosures added after an initial detail-less render', async () => {
    const el = await fixture<LyraPolicySummary>(html`<lr-policy-summary .decisions=${[decisions[0]!]}></lr-policy-summary>`);
    expect(el.shadowRoot!.querySelector('[part="detail"]') === null).to.equal(true);
    el.decisions = [decisions[1]!];
    await el.updateComplete;
    const detail = el.shadowRoot!.querySelector('[part="detail"]') as HTMLElement & { open?: boolean };
    expect(detail).to.exist;
    expect(customElements.get('lr-details')).to.exist;
    expect(detail.open).to.equal(false);
  });
});
