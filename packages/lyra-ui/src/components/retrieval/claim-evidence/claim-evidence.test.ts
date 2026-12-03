import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import type { Citation, GroundedClaim } from '../../../ai/types.js';
import '../../lr-claim-evidence.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraClaimEvidence } from '../../lr-claim-evidence.js';

const claims: GroundedClaim[] = [
  {
    id: 'claim-1',
    text: 'Lyra is built with Lit.',
    status: 'supported',
    citationIds: ['cite-1'],
    confidence: 0.96,
  },
  {
    id: 'claim-2',
    text: 'Every claim is supported.',
    status: 'unsupported',
    citationIds: ['missing'],
    explanation: 'No matching source was found.',
  },
];

const citations: Citation[] = [
  {
    id: 'cite-1',
    sourceId: 'doc-1',
    label: 'Architecture',
    quote: 'Lyra components extend Lit.',
  },
];

it('roves claim selection across a single tab stop while evidence badges remain reachable', async () => {
  const el = (await fixture(html`<lr-claim-evidence .claims=${claims} .citations=${citations}></lr-claim-evidence>`)) as LyraClaimEvidence;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="claim-trigger"]')];
  expect(buttons.map((button) => button.tabIndex)).to.deep.equal([0, -1]);
  await focusByKeyboard(buttons[0]!);
  buttons[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  expect(el.shadowRoot!.activeElement === buttons[1]).to.equal(true);
  await el.updateComplete;
  expect(buttons.map((button) => button.tabIndex)).to.deep.equal([-1, 0]);
  expect(el.shadowRoot!.querySelector('lr-citation-badge')).to.exist;
});

it('leaves modified and unrelated keys on a claim trigger to the browser', async () => {
  const el = (await fixture(html`<lr-claim-evidence .claims=${claims} .citations=${citations}></lr-claim-evidence>`)) as LyraClaimEvidence;
  const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="claim-trigger"]')];
  await focusByKeyboard(buttons[0]!);
  for (const init of [{ key: 'ArrowDown', ctrlKey: true }, { key: 'ArrowRight' }, { key: 'a' }]) {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    buttons[0]!.dispatchEvent(event);
    expect(event.defaultPrevented, init.key).to.equal(false);
    expect(el.shadowRoot!.activeElement === buttons[0], init.key).to.equal(true);
  }
});

it('renders claim status, confidence, and only evidence that resolves', async () => {
  const el = (await fixture(
    html`<lr-claim-evidence
      .claims=${claims}
      .citations=${citations}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  expect(el.shadowRoot!.querySelectorAll('[part~="claim"]').length).to.equal(2);
  expect(
    el.shadowRoot!.querySelector('[part="confidence"]')!.textContent
  ).to.contain('96%');
  expect(el.shadowRoot!.querySelectorAll('lr-citation-badge').length).to.equal(
    1
  );
  expect(el.shadowRoot!.textContent).to.contain(
    'No matching source was found.'
  );
});

it('renders distinct localized labels for partially supported and contradicted claims', async () => {
  const el = await fixture<LyraClaimEvidence>(html`
    <lr-claim-evidence
      .claims=${[
        {
          id: 'partial',
          text: 'Partially grounded',
          status: 'partially-supported',
          citationIds: [],
        },
        {
          id: 'contradicted',
          text: 'Contradicted by evidence',
          status: 'contradicted',
          citationIds: [],
        },
      ] as GroundedClaim[]}
      .strings=${{
        claimEvidencePartiallySupported: 'Partial evidence',
        claimEvidenceContradicted: 'Contradicting evidence',
      }}
    ></lr-claim-evidence>
  `);

  expect(
    [...el.shadowRoot!.querySelectorAll('[part="status"]')].map((status) =>
      status.textContent?.trim()
    )
  ).to.deep.equal(['Partial evidence', 'Contradicting evidence']);
});

it('renders an unrecognized claim status as a neutral localized unknown state', async () => {
  (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete('lr-claim-evidence:unknown-status');
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => warnings.push(args.join(' '));
  let el: LyraClaimEvidence;
  try {
    el = await fixture<LyraClaimEvidence>(html`
    <lr-claim-evidence
      .claims=${[
        {
          id: 'future-status',
          text: 'Backend status is newer than this client',
          status: 'uncertain',
          citationIds: [],
        },
      ] as unknown as GroundedClaim[]}
    ></lr-claim-evidence>
    `);
  } finally {
    console.warn = originalWarn;
  }
  expect(warnings.some((warning) => warning.includes('uncertain'))).to.equal(true);

  const status = el.shadowRoot!.querySelector(
    'lr-badge[part="status"]'
  ) as HTMLElement & {
    variant: string;
  };
  expect(status.textContent?.trim()).to.equal('Unknown');
  expect(status.variant).to.equal('neutral');
  el.strings = { statusUnknown: 'Inconnu' };
  await el.updateComplete;
  expect(status.textContent?.trim()).to.equal('Inconnu');
});

it('emits controlled claim and citation selection events with complete records', async () => {
  const el = (await fixture(
    html`<lr-claim-evidence
      .claims=${claims}
      .citations=${citations}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  const claimEvent = oneEvent(el, 'lr-claim-select');
  (
    el.shadowRoot!.querySelector('[part="claim-trigger"]') as HTMLButtonElement
  ).click();
  expect((await claimEvent).detail).to.deep.equal({ claim: claims[0] });

  const citationEvent = oneEvent(el, 'lr-citation-select');
  (
    el
      .shadowRoot!.querySelector('lr-citation-badge')!
      .shadowRoot!.querySelector('button') as HTMLButtonElement
  ).click();
  expect((await citationEvent).detail).to.deep.equal({
    citation: citations[0],
  });
});

it('stops the internal lr-citation-badge lr-citation-activate event before re-emitting lr-citation-select', async () => {
  const el = (await fixture(
    html`<lr-claim-evidence
      .claims=${claims}
      .citations=${citations}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  let leaked = false;
  el.addEventListener('lr-citation-activate', () => (leaked = true));
  const citationEvent = oneEvent(el, 'lr-citation-select');
  (
    el
      .shadowRoot!.querySelector('lr-citation-badge')!
      .shadowRoot!.querySelector('button') as HTMLButtonElement
  ).click();
  await citationEvent;
  expect(leaked).to.be.false;
});

it('reports a nested citation-open as its own lr-citation-open carrying the citation record', async () => {
  const el = (await fixture(
    html`<lr-claim-evidence
      .claims=${claims}
      .citations=${citations}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  const pending = oneEvent(el, 'lr-citation-open');
  el.shadowRoot!.querySelector('lr-citation-badge')!.dispatchEvent(
    new CustomEvent('lr-citation-open', {
      detail: { index: 1, sourceId: 'doc-1', href: '#evidence' },
      bubbles: true,
      composed: true,
    })
  );
  expect((await pending).detail).to.deep.equal({ citation: citations[0] });
});

it('applies per-instance strings to claim status', async () => {
  const el = (await fixture(
    html`<lr-claim-evidence
      .claims=${claims.slice(0, 1)}
      .strings=${{ claimEvidenceSupported: 'Pris en charge' }}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  expect(
    el.shadowRoot!.querySelector('[part="status"]')?.textContent?.trim()
  ).to.equal('Pris en charge');
});

it('keeps exactly one overall claim owner across explicit-empty and dynamic host naming', async () => {
  const el = (await fixture(
    html`<lr-claim-evidence
      aria-label="Evidence audit"
      selected-claim-id="claim-2"
      .claims=${claims}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  const base = () => el.shadowRoot!.querySelector('[part="base"]')!;
  expect(el.getAttribute('aria-label')).to.equal('Evidence audit');
  expect(base().getAttribute('aria-label')).to.equal(null);
  expect(base().getAttribute('role')).to.equal(null);
  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(el.hasAttribute('aria-label')).to.equal(true);
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(base().getAttribute('aria-label')).to.equal('');
  expect(base().getAttribute('role')).to.equal('region');
  el.setAttribute('aria-label', 'Revised audit');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Revised audit');
  expect(base().getAttribute('aria-label')).to.equal(null);
  expect(base().getAttribute('role')).to.equal(null);
  expect(
    el
      .shadowRoot!.querySelector('[part~="claim-selected"]')!
      .getAttribute('aria-current')
  ).to.equal('true');
  expect(el.selectedClaimId).to.equal('claim-2');
  await expect(el).to.be.accessible();
});

it('renders explicit true and false aria-current values for the stateful claim set', async () => {
  const el = (await fixture(
    html`<lr-claim-evidence
      selected-claim-id="claim-2"
      .claims=${claims}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  expect(
    [...el.shadowRoot!.querySelectorAll('[part~="claim"]')].map((claim) =>
      claim.getAttribute('aria-current')
    )
  ).to.deep.equal(['false', 'true']);
});

it('applies per-instance strings to the evidence region label', async () => {
  const el = (await fixture(html`<lr-claim-evidence
    .strings=${{ claimEvidenceLabel: 'Localized evidence review' }}
  ></lr-claim-evidence>`)) as LyraClaimEvidence;
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
  ).to.equal('Localized evidence review');
});

it('defaults frame to card, keeping the claim row bordered and filled', async () => {
  const el = (await fixture(
    html`<lr-claim-evidence
      .claims=${claims}
      .citations=${citations}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  expect(el.frame).to.equal('card');
  const claimRow = el.shadowRoot!.querySelector(
    '[part~="claim"]'
  ) as HTMLElement;
  const style = getComputedStyle(claimRow);
  expect(style.borderTopWidth).to.not.equal('0px');
  expect(style.backgroundColor).to.not.equal('rgba(0, 0, 0, 0)');
});

it('suppresses the claim row border and background when frame is plain', async () => {
  const el = (await fixture(
    html`<lr-claim-evidence
      frame="plain"
      .claims=${claims}
      .citations=${citations}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  const claimRow = el.shadowRoot!.querySelector(
    '[part~="claim"]'
  ) as HTMLElement;
  const style = getComputedStyle(claimRow);
  expect(style.borderTopWidth).to.equal('0px');
  expect(style.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
  expect(style.borderRadius).to.equal('0px');
});

it('tightens claim-trigger padding and gap when size is s', async () => {
  const defaultEl = (await fixture(
    html`<lr-claim-evidence
      .claims=${claims}
      .citations=${citations}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  expect(defaultEl.size).to.equal('m');
  const defaultTrigger = defaultEl.shadowRoot!.querySelector(
    '[part="claim-trigger"]'
  ) as HTMLElement;
  const defaultPadding = parseFloat(
    getComputedStyle(defaultTrigger).paddingInlineStart
  );

  const compactEl = (await fixture(
    html`<lr-claim-evidence
      size="s"
      .claims=${claims}
      .citations=${citations}
    ></lr-claim-evidence>`
  )) as LyraClaimEvidence;
  const compactTrigger = compactEl.shadowRoot!.querySelector(
    '[part="claim-trigger"]'
  ) as HTMLElement;
  const compactPadding = parseFloat(
    getComputedStyle(compactTrigger).paddingInlineStart
  );
  const compactGap = parseFloat(getComputedStyle(compactTrigger).columnGap);

  expect(compactPadding).to.be.lessThan(defaultPadding);
  expect(compactGap).to.be.lessThan(
    parseFloat(getComputedStyle(defaultTrigger).columnGap)
  );
});

it('omits blank and later duplicate claim and citation ids before lookup, render, and events', async () => {
  const claim: GroundedClaim = {
    id: 'claim',
    text: 'First claim',
    status: 'supported',
    citationIds: ['citation'],
  };
  const citation: Citation = {
    id: 'citation',
    sourceId: 'source',
    label: 'First citation',
  };
  const el = (await fixture(html`
    <lr-claim-evidence
      .claims=${[
        { ...claim, id: '' },
        claim,
        { ...claim, text: 'Later claim' },
      ]}
      .citations=${[
        { ...citation, id: '   ' },
        citation,
        { ...citation, label: 'Later citation' },
      ]}
    ></lr-claim-evidence>
  `)) as LyraClaimEvidence;

  expect(el.shadowRoot!.querySelectorAll('[part~="claim"]').length).to.equal(1);
  expect(
    el.shadowRoot!.querySelector('[part="claim-text"]')!.textContent
  ).to.equal('First claim');

  const claimPending = oneEvent(el, 'lr-claim-select');
  (
    el.shadowRoot!.querySelector('[part="claim-trigger"]') as HTMLButtonElement
  ).click();
  expect((await claimPending).detail).to.deep.equal({ claim });

  const citationPending = oneEvent(el, 'lr-citation-select');
  (
    el
      .shadowRoot!.querySelector('lr-citation-badge')!
      .shadowRoot!.querySelector('button') as HTMLButtonElement
  ).click();
  expect((await citationPending).detail).to.deep.equal({ citation });
});

it('keeps admitted claim and citation source identities opaque through selection events', async () => {
  const claim: GroundedClaim = {
    id: 'opaque-claim',
    text: 'The source identity must survive selection.',
    status: 'supported',
    citationIds: ['opaque-citation'],
  };
  const metadata = { requestId: 'opaque-metadata' };
  const citation: Citation = {
    id: 'opaque-citation',
    sourceId: 'source',
    label: 'Opaque evidence',
    metadata,
  };
  const el = await fixture<LyraClaimEvidence>(html`
    <lr-claim-evidence .claims=${[claim]} .citations=${[citation]}></lr-claim-evidence>
  `);

  const claimPending = oneEvent(el, 'lr-claim-select');
  (
    el.shadowRoot!.querySelector('[part="claim-trigger"]') as HTMLButtonElement
  ).click();
  expect((await claimPending).detail.claim === claim).to.equal(true);

  const citationPending = oneEvent(el, 'lr-citation-select');
  (
    el
      .shadowRoot!.querySelector('lr-citation-badge')!
      .shadowRoot!.querySelector('button') as HTMLButtonElement
  ).click();
  const citationDetail = (await citationPending).detail.citation;
  expect(citationDetail === citation).to.equal(true);
  expect(citationDetail.metadata === metadata).to.equal(true);
});

it('rejects accessor rows before duplicate reservation and never rereads admitted display fields', async () => {
  const accessorDuplicate = {
    id: 'shared',
    text: 'Accessor text must not run.',
    status: 'supported',
    citationIds: [],
  } as GroundedClaim;
  Object.defineProperty(accessorDuplicate, 'text', {
    enumerable: true,
    get: () => {
      throw new Error('claim text accessor must not run');
    },
  });
  const claim: GroundedClaim = {
    id: 'shared',
    text: 'The valid later claim remains visible.',
    status: 'supported',
    citationIds: [],
  };
  const el = await fixture<LyraClaimEvidence>(html`
    <lr-claim-evidence .claims=${[accessorDuplicate, claim]}></lr-claim-evidence>
  `);
  expect(el.shadowRoot!.querySelectorAll('[part~="claim"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelector('[part="claim-text"]')!.textContent).to.equal(
    'The valid later claim remains visible.'
  );

  let rereads = 0;
  Object.defineProperty(claim, 'text', {
    configurable: true,
    enumerable: true,
    get: () => {
      rereads += 1;
      throw new Error('admitted claim text must stay cached');
    },
  });
  el.selectedClaimId = 'shared';
  await el.updateComplete;
  expect(rereads).to.equal(0);
  expect(el.shadowRoot!.querySelector('[part="claim-text"]')!.textContent).to.equal(
    'The valid later claim remains visible.'
  );
});

it('omits citation rows that are not records, are unreadable, or hide a field behind an accessor', async () => {
  const revoked = Proxy.revocable({ id: 'revoked', label: 'Revoked evidence' }, {});
  revoked.revoke();
  const accessor = { id: 'accessor', label: 'Accessor evidence' } as Citation;
  Object.defineProperty(accessor, 'quote', {
    enumerable: true,
    get: () => {
      throw new Error('citation quote accessor must not run');
    },
  });
  const valid: Citation = { id: 'valid', label: 'Readable evidence', quote: 'Readable quote' };
  const el = await fixture<LyraClaimEvidence>(html`
    <lr-claim-evidence
      .claims=${[{ id: 'claim', text: 'Claim', status: 'supported', citationIds: ['revoked', 'accessor', 'valid'] }]}
      .citations=${[null, 'text', ['valid'], revoked.proxy, accessor, valid] as unknown as Citation[]}
    ></lr-claim-evidence>
  `);

  const badges = [...el.shadowRoot!.querySelectorAll<HTMLElement & { index: number; label: string }>('lr-citation-badge')];
  expect(badges.map((badge) => [badge.index, badge.label])).to.deep.equal([[1, 'Readable evidence']]);
  expect(el.shadowRoot!.querySelector('q')?.textContent).to.equal('Readable quote');
});

it('omits claim rows that are not records and renders a claim without a text status as the unknown state', async () => {
  (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete('lr-claim-evidence:unknown-status');
  const originalWarn = console.warn;
  const warnings: string[] = [];
  console.warn = (...args: unknown[]) => warnings.push(args.join(' '));
  let el: LyraClaimEvidence;
  try {
    el = await fixture<LyraClaimEvidence>(html`
      <lr-claim-evidence
        .claims=${[
          null,
          'claim',
          [{ id: 'nested' }],
          { id: 'statusless', text: 'No status was supplied', citationIds: [] },
        ] as unknown as GroundedClaim[]}
      ></lr-claim-evidence>
    `);
  } finally {
    console.warn = originalWarn;
  }

  expect(el.shadowRoot!.querySelectorAll('[part~="claim"]')).to.have.lengthOf(1);
  expect(el.shadowRoot!.querySelector('lr-badge[part="status"]')?.textContent?.trim()).to.equal('Unknown');
  expect(warnings.some((warning) => warning.includes('unknown claim status'))).to.equal(true);
});

it('renders the empty state when the claim and citation collections are not objects', async () => {
  const el = await fixture<LyraClaimEvidence>(html`
    <lr-claim-evidence
      .claims=${null as unknown as GroundedClaim[]}
      .citations=${'citations' as unknown as Citation[]}
    ></lr-claim-evidence>
  `);
  expect(el.shadowRoot!.querySelector('[part="empty"]') === null).to.equal(false);
  expect(el.shadowRoot!.querySelectorAll('[part~="claim"]')).to.have.lengthOf(0);
  el.claims = claims;
  el.citations = undefined as unknown as Citation[];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part~="claim"]')).to.have.lengthOf(2);
  expect(el.shadowRoot!.querySelectorAll('lr-citation-badge')).to.have.lengthOf(0);
});

describe('lr-claim-evidence render cap', () => {
  it('caps rendered claim rows at 500 and shows a localized truncation notice', async () => {
    const manyClaims: GroundedClaim[] = Array.from({ length: 520 }, (_unused, index) => ({
      id: `claim-${index}`,
      text: `Claim ${index}`,
      status: 'supported',
      citationIds: [],
    }));
    const el = (await fixture(
      html`<lr-claim-evidence .claims=${manyClaims}></lr-claim-evidence>`
    )) as LyraClaimEvidence;
    expect(
      el.shadowRoot!.querySelectorAll('[part~="claim"]').length,
      'the claim-list projection stays capped'
    ).to.equal(500);
    const limit = el.shadowRoot!.querySelector('[part="limit"]');
    expect(limit, 'a localized truncation notice is shown').to.exist;
    expect(limit!.textContent).to.contain('500');
  });

  it('renders no truncation notice at or under the render cap', async () => {
    const el = (await fixture(
      html`<lr-claim-evidence .claims=${claims} .citations=${citations}></lr-claim-evidence>`
    )) as LyraClaimEvidence;
    expect(el.shadowRoot!.querySelector('[part="limit"]') === null).to.equal(true);
  });
});

describe('lr-claim-evidence size and the retired compact alias', () => {
  const observe = (el: LyraClaimEvidence): string => {
    const trigger = getComputedStyle(el.shadowRoot!.querySelector('[part="claim-trigger"]')!);
    return `${trigger.paddingInlineStart}|${trigger.columnGap}`;
  };
  const mount = (markup: ReturnType<typeof html>) => fixture<LyraClaimEvidence>(markup);

  it('applies size="s" with canonical defaults', async () => {
    let dense = '';
    let regular = '';
    dense = observe(await mount(html`<lr-claim-evidence size="s" .claims=${claims} .citations=${citations}></lr-claim-evidence>`));
    regular = observe(await mount(html`<lr-claim-evidence .claims=${claims} .citations=${citations}></lr-claim-evidence>`));
    expect(dense).to.not.equal(regular);
  });
});

describe('review fixes', () => {
  const many = (count: number): Citation[] => Array.from({ length: count }, (_, index) => ({ id: `c${index}`, sourceId: 's' }));

  it('resolves each claim through one id lookup instead of scanning the citation list per claim and badge', async () => {
    const total = 1234;
    const citationList = many(total);
    const claimList: GroundedClaim[] = Array.from({ length: 40 }, (_, index) => ({ id: `k${index}`, text: 'claim', status: 'supported', citationIds: [`c${index}`] }));
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence></lr-claim-evidence>`);
    const originalIndexOf = Array.prototype.indexOf;
    const originalFilter = Array.prototype.filter;
    let scans = 0;
    Array.prototype.indexOf = function (this: unknown[], ...args: Parameters<typeof originalIndexOf>) {
      if (this.length === total) scans += 1;
      return originalIndexOf.apply(this, args);
    };
    Array.prototype.filter = function (this: unknown[], ...args: Parameters<typeof originalFilter>) {
      if (this.length === total) scans += 1;
      return originalFilter.apply(this, args);
    } as typeof originalFilter;
    try {
      el.claims = claimList;
      el.citations = citationList;
      await el.updateComplete;
    } finally {
      Array.prototype.indexOf = originalIndexOf;
      Array.prototype.filter = originalFilter;
    }
    expect(scans).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('lr-citation-badge')).to.have.length(40);
  });

  it('keeps the badge number and the citation-list order for a claim citing several records', async () => {
    const list: Citation[] = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence
      .claims=${[{ id: 'k', text: 'claim', status: 'supported', citationIds: ['c', 'a', 'a'] }]} .citations=${list}
    ></lr-claim-evidence>`);
    const badges = [...el.shadowRoot!.querySelectorAll<HTMLElement & { index: number }>('lr-citation-badge')];
    expect(badges.map((badge) => badge.index)).to.deep.equal([1, 3]);
  });

  it('reports a nested badge open as its own lr-citation-open carrying the citation record', async () => {
    const list: Citation[] = [{ id: 'a', sourceId: 's1' }];
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence
      .claims=${[{ id: 'k', text: 'claim', status: 'supported', citationIds: ['a'] }]} .citations=${list}
    ></lr-claim-evidence>`);
    const seen: unknown[] = [];
    el.addEventListener('lr-citation-open', (event) => seen.push((event as CustomEvent).detail));
    el.shadowRoot!.querySelector('lr-citation-badge')!.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!
      .dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    expect(seen).to.have.length(1);
    expect((seen[0] as { citation: unknown }).citation === list[0]).to.equal(true);
    expect((seen[0] as { index?: number }).index).to.equal(undefined);
  });

  it('keeps an explicitly empty label empty and uses the localized name only when label is omitted', async () => {
    const empty = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence label=""></lr-claim-evidence>`);
    expect(empty.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');
    const omitted = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence></lr-claim-evidence>`);
    expect(omitted.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.not.equal('');
  });

  it('marks the selected claim with an outline under forced colors', async () => {
    const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence selected-claim-id="claim-1" .claims=${claims} .citations=${citations}></lr-claim-evidence>`);
    const selected = el.shadowRoot!.querySelector('[part~="claim-selected"]')!;
    expect(getComputedStyle(selected).outlineStyle).to.equal('none');
    try {
      await setForcedColors('active');
      expect(getComputedStyle(selected).outlineStyle).to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
  });
});

it('keeps a visible outline on the selected claim when frame is plain', async () => {
  const el = await fixture<LyraClaimEvidence>(html`<lr-claim-evidence frame="plain" selected-claim-id="claim-1" .claims=${claims} .citations=${citations}></lr-claim-evidence>`);
  const selected = el.shadowRoot!.querySelector('[part~="claim-selected"]')!;
  expect(getComputedStyle(selected).outlineStyle).to.equal('solid');
  expect(getComputedStyle(selected).borderTopWidth).to.equal('0px');
});

it('uses the system highlight color for selection in a plain frame', async () => {
  const el = await fixture<HTMLElement>(html`<lr-claim-evidence frame="plain" selected-claim-id="claim-1" .claims=${claims} .citations=${citations}></lr-claim-evidence>`);
  const selected = el.shadowRoot!.querySelector('[part~="claim-selected"]')!;
  try {
    await setForcedColors('active');
    expect(getComputedStyle(selected).outlineColor).to.equal(
      resolvedInShadow(el, 'outline-color: Highlight', 'outline-color'),
    );
  } finally {
    await setForcedColors('none');
  }
});

it('aligns the text column across rows with different label widths', async () => {
  const el = await fixture(html`<lr-claim-evidence style="inline-size: 900px" .claims=${claims}></lr-claim-evidence>`);
  const cells = [...el.shadowRoot!.querySelectorAll('[part="claim-text"]')];
  expect(cells).to.have.length(2);
  expect(cells[0]!.getBoundingClientRect().left).to.be.closeTo(cells[1]!.getBoundingClientRect().left, 1);
});
