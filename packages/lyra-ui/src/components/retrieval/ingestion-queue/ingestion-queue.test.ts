import { sinkTexts } from '../../../../test/announcements.js';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { render } from 'lit';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-ingestion-queue.js';
import type {
  LyraIngestionQueue,
  IngestionQueueItem,
  IngestionQueueSource,
} from '../../lr-ingestion-queue.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';

// Removed-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-ingestion-queue', 'virtualize-threshold');

function sinkElement(politeness: 'polite' | 'assertive'): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="${politeness}"]`
  );
}

function item(
  overrides: Partial<IngestionQueueItem> &
    Pick<IngestionQueueItem, 'id' | 'stage'>
): IngestionQueueItem {
  return {
    document: { id: overrides.id, name: `Doc ${overrides.id}` },
    ...overrides,
  };
}

// Locale/numbering fixtures intentionally use English fallback text.
expectLocaleFallback('ar-u-nu-arab', [
  'ingestionQueueLabel',
  'ingestionStageEmbedding',
  'ingestionStageFailed',
  'ingestionItemProgressLabel',
  'ingestionChunkCount',
  'ingestionEmbeddedOfTotal',
  'ingestionAttemptCount',
  'ingestionCancelWithContext',
  'cancel',
  'progress',
]);
it('defaults to items=[], label=undefined, virtualizeAt=100', async () => {
  const el = (await fixture(
    html`<lr-ingestion-queue></lr-ingestion-queue>`
  )) as LyraIngestionQueue;
  expect(el.items).to.deep.equal([]);
  expect(el.label).to.be.undefined;
  expect(el.virtualizeAt).to.equal(100);
});

it('keeps an explicitly empty label distinct from an omitted one', async () => {
  const omitted = (await fixture(
    html`<lr-ingestion-queue></lr-ingestion-queue>`
  )) as LyraIngestionQueue;
  expect(
    omitted
      .shadowRoot!.querySelector('[part~="base"]')!
      .getAttribute('aria-label')
  ).to.equal('Ingestion queue');

  const explicitEmpty = (await fixture(
    html`<lr-ingestion-queue label=""></lr-ingestion-queue>`
  )) as LyraIngestionQueue;
  expect(explicitEmpty.label).to.equal('');
  expect(
    explicitEmpty
      .shadowRoot!.querySelector('[part~="base"]')!
      .getAttribute('aria-label')
  ).to.equal('');
});

it('renders the built-in lr-empty state with no items', async () => {
  const el = (await fixture(
    html`<lr-ingestion-queue></lr-ingestion-queue>`
  )) as LyraIngestionQueue;
  const empty = el.shadowRoot!.querySelector('lr-empty');
  expect(empty).to.exist;
  expect(empty!.getAttribute('heading')).to.equal('No documents queued');
  expect(
    el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')
  ).to.equal('region');
  expect(
    el.shadowRoot!.querySelector('[part="list"]')!.getAttribute('role')
  ).to.equal(null);
});

it('is accessible in the empty state', async () => {
  const el = (await fixture(
    html`<lr-ingestion-queue></lr-ingestion-queue>`
  )) as LyraIngestionQueue;
  await expect(el).to.be.accessible();
});

it('omits ingestion rows without a usable document record before rendering', async () => {
  const el = (await fixture(
    html`<lr-ingestion-queue></lr-ingestion-queue>`
  )) as LyraIngestionQueue;
  (el as unknown as { items: unknown }).items = [
    { id: 'missing-document', stage: 'queued' },
    { id: 'missing-name', stage: 'queued', document: { id: 'doc-2' } },
    item({ id: 'valid', stage: 'queued' }),
  ];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.length(1);
  expect(
    el.shadowRoot!.querySelector('[part="item-name"]')!.textContent
  ).to.contain('Doc valid');
});

it('skips non-record ingestion entries and treats a non-array items value as empty', async () => {
  const el = (await fixture(
    html`<lr-ingestion-queue></lr-ingestion-queue>`
  )) as LyraIngestionQueue;
  (el as unknown as { items: unknown }).items = [null, 'doc-1', 42, item({ id: 'valid', stage: 'queued' })];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.length(1);
  expect(el.shadowRoot!.querySelector('[part="item-name"]')!.textContent).to.contain('Doc valid');

  (el as unknown as { items: unknown }).items = { id: 'valid', stage: 'queued' };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.length(0);
  expect(el.shadowRoot!.querySelector('lr-empty') !== null).to.equal(true);
});

it('clips horizontal overflow from long queue metadata', async () => {
  const el = (await fixture(
    html`<lr-ingestion-queue
      .items=${[item({ id: '1', stage: 'failed', error: 'x'.repeat(500) })]}
    ></lr-ingestion-queue>`
  )) as LyraIngestionQueue;
  const list = el.shadowRoot!.querySelector('[part="list"]') as HTMLElement;
  const error = el.shadowRoot!.querySelector(
    '[part="item-error"]'
  ) as HTMLElement;
  expect(getComputedStyle(list).overflowX).to.be.oneOf(['clip', 'hidden']);
  expect(getComputedStyle(error).overflowWrap).to.equal('anywhere');
});

it('formats chunk progress and attempt counts with the effective locale', async () => {
  const el = (await fixture(html`
    <lr-ingestion-queue
      lang="ar-u-nu-arab"
      .items=${[
        item({
          id: '1',
          stage: 'embedding',
          chunkCount: 1234,
          embeddedChunkCount: 1000,
          attempts: 2,
        }),
      ]}
    ></lr-ingestion-queue>
  `)) as LyraIngestionQueue;
  const meta = el.shadowRoot!.querySelector('[part="item-meta"]')!;
  expect(meta.textContent).to.include('١٬٢٣٤');
  expect(meta.textContent).to.include('١٬٠٠٠');
  expect(meta.textContent).to.include('٢');
});

describe('populated rows', () => {
  it('renders one [part="item"] row per item, carrying data-stage, name, and a stage badge', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[
          item({ id: '1', stage: 'queued' }),
          item({ id: '2', stage: 'embedding' }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const rows = [
      ...el.shadowRoot!.querySelectorAll('[part="item"]'),
    ] as HTMLElement[];
    expect(rows.length).to.equal(2);
    expect(rows[0]!.dataset['stage']).to.equal('queued');
    expect(rows[1]!.dataset['stage']).to.equal('embedding');
    expect(
      rows[0]!.querySelector('[part="item-name"]')!.textContent!.trim()
    ).to.equal('Doc 1');
    const badge0 = rows[0]!.querySelector('lr-badge')!;
    expect(badge0.getAttribute('variant')).to.equal('neutral');
    expect(badge0.textContent!.trim()).to.equal('Queued');
    const badge1 = rows[1]!.querySelector('lr-badge')!;
    expect(badge1.getAttribute('variant')).to.equal('brand');
    expect(badge1.textContent!.trim()).to.equal('Embedding');
  });

  it('maps every stage to its localized label and badge variant', async () => {
    const stages: Array<[IngestionQueueItem['stage'], string, string]> = [
      ['queued', 'neutral', 'Queued'],
      ['uploading', 'brand', 'Uploading'],
      ['extracting', 'brand', 'Extracting text'],
      ['chunking', 'brand', 'Chunking'],
      ['embedding', 'brand', 'Embedding'],
      ['indexing', 'brand', 'Indexing'],
      ['done', 'success', 'Done'],
      ['failed', 'danger', 'Failed'],
      ['cancelled', 'neutral', 'Cancelled'],
    ];
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${stages.map(([stage], i) => item({ id: String(i), stage }))}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const badges = [
      ...el.shadowRoot!.querySelectorAll('lr-badge'),
    ] as HTMLElement[];
    stages.forEach(([, variant, label], i) => {
      expect(badges[i]!.getAttribute('variant')).to.equal(variant);
      expect(badges[i]!.textContent!.trim()).to.equal(label);
    });
  });

  it('renders missing and unrecognized stages as a localized inert unknown state', async () => {
    const el = await fixture<LyraIngestionQueue>(html`
      <lr-ingestion-queue></lr-ingestion-queue>
    `);
    (el as unknown as { items: unknown }).items = [
      {
        id: 'missing',
        document: { id: 'missing-document', name: 'Missing stage' },
      },
      {
        id: 'future',
        document: { id: 'future-document', name: 'Future stage' },
        stage: 'vectorizing',
      },
    ];
    await el.updateComplete;

    const rows = [
      ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]'),
    ];
    expect(rows.map((row) => row.dataset['stage'])).to.deep.equal([
      'unknown',
      'unknown',
    ]);
    for (const row of rows) {
      const badge = row.querySelector('lr-badge')!;
      expect(badge.variant).to.equal('neutral');
      expect(badge.textContent?.trim()).to.equal('Unknown stage');
      expect(row.querySelector('[part="item-progress"]') === null).to.equal(
        true
      );
      expect(row.querySelector('[part="item-actions"]') === null).to.equal(
        true
      );
    }
  });

  it('shows a progress indicator only for active (non-queued, non-terminal) stages', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[
          item({ id: '1', stage: 'queued' }),
          item({ id: '2', stage: 'uploading', progress: 40 }),
          item({ id: '3', stage: 'done' }),
          item({ id: '4', stage: 'failed' }),
          item({ id: '5', stage: 'cancelled' }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const rows = [
      ...el.shadowRoot!.querySelectorAll('[part="item"]'),
    ] as HTMLElement[];
    expect(rows[0]!.querySelector('lr-progress-bar') == null).to.be.true;
    expect(rows[1]!.querySelector('lr-progress-bar')).to.exist;
    expect(rows[2]!.querySelector('lr-progress-bar') == null).to.be.true;
    expect(rows[3]!.querySelector('lr-progress-bar') == null).to.be.true;
    expect(rows[4]!.querySelector('lr-progress-bar') == null).to.be.true;
  });

  it('passes a numeric progress value through, and marks indeterminate when progress is unset', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[
          item({ id: '1', stage: 'uploading', progress: 62 }),
          item({ id: '2', stage: 'chunking' }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const rows = [
      ...el.shadowRoot!.querySelectorAll('[part="item"]'),
    ] as HTMLElement[];
    const bar0 = rows[0]!.querySelector('lr-progress-bar') as HTMLElement & {
      value: number;
      indeterminate: boolean;
    };
    expect(bar0.value).to.equal(62);
    expect(bar0.indeterminate).to.be.false;
    const bar1 = rows[1]!.querySelector('lr-progress-bar') as HTMLElement & {
      indeterminate: boolean;
    };
    expect(bar1.indeterminate).to.be.true;
  });

  it('names each progress bar with the host aria-label, not the deprecated accessible-label', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[item({ id: '1', stage: 'uploading', progress: 62 })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const bar = el.shadowRoot!.querySelector('lr-progress-bar')!;
    expect(bar.hasAttribute('accessible-label')).to.be.false;
    const name = bar.getAttribute('aria-label');
    expect(name).to.be.a('string');
    expect(name!.length).to.be.greaterThan(0);
  });

  it('shows chunk count only once chunkCount is set', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[
          item({ id: '1', stage: 'chunking' }),
          item({ id: '2', stage: 'embedding', chunkCount: 12 }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const rows = [
      ...el.shadowRoot!.querySelectorAll('[part="item"]'),
    ] as HTMLElement[];
    expect(rows[0]!.querySelector('[part="item-chunk-count"]') == null).to.be
      .true;
    expect(
      rows[1]!.querySelector('[part="item-chunk-count"]')!.textContent!.trim()
    ).to.equal('12 chunks');
  });

  it('pluralizes the chunk count (singular at 1)', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[item({ id: '1', stage: 'embedding', chunkCount: 1 })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    expect(
      el
        .shadowRoot!.querySelector('[part="item-chunk-count"]')!
        .textContent!.trim()
    ).to.equal('1 chunk');
  });

  it('shows "Chunks embedded: N of M" only once both chunkCount and embeddedChunkCount are set', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[
          item({ id: '1', stage: 'embedding', chunkCount: 10 }),
          item({
            id: '2',
            stage: 'embedding',
            chunkCount: 10,
            embeddedChunkCount: 4,
          }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const rows = [
      ...el.shadowRoot!.querySelectorAll('[part="item"]'),
    ] as HTMLElement[];
    expect(rows[0]!.querySelector('[part="item-embedding-status"]') == null).to
      .be.true;
    expect(
      rows[1]!
        .querySelector('[part="item-embedding-status"]')!
        .textContent!.trim()
    ).to.equal('Chunks embedded: 4 of 10');
  });

  it('isolates the meta text parts from bidi reordering under dir="rtl"', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        dir="rtl"
        .items=${[
          item({
            id: '1',
            stage: 'embedding',
            chunkCount: 10,
            embeddedChunkCount: 4,
            attempts: 2,
          }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    for (const part of [
      'item-chunk-count',
      'item-embedding-status',
      'item-attempts',
    ]) {
      const target = el.shadowRoot!.querySelector(
        `[part="${part}"]`
      ) as HTMLElement;
      expect(getComputedStyle(target).unicodeBidi, part).to.equal('plaintext');
    }
  });

  it('shows the attempt count only once attempts is greater than 0', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[
          item({ id: '1', stage: 'failed' }),
          item({ id: '2', stage: 'failed', attempts: 2 }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const rows = [
      ...el.shadowRoot!.querySelectorAll('[part="item"]'),
    ] as HTMLElement[];
    expect(rows[0]!.querySelector('[part="item-attempts"]') == null).to.be.true;
    expect(
      rows[1]!.querySelector('[part="item-attempts"]')!.textContent!.trim()
    ).to.equal('Attempt 2');
  });

  it('renders historical failure detail without mounting it as a fresh alert', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[
          item({ id: '1', stage: 'failed' }),
          item({ id: '2', stage: 'failed', error: 'Unsupported file type' }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const rows = [
      ...el.shadowRoot!.querySelectorAll('[part="item"]'),
    ] as HTMLElement[];
    expect(rows[0]!.querySelector('[part="item-error"]') == null).to.be.true;
    const error = rows[1]!.querySelector('[part="item-error"]') as HTMLElement;
    expect(error.textContent!.trim()).to.equal('Unsupported file type');
    expect(error.hasAttribute('role')).to.be.false;
    const live = el.shadowRoot!.querySelector(
      '[part="failure-live"]'
    ) as HTMLElement;
    // The retained part is a styling/inspection mirror only -- a live region inside a shadow root
    // is not reliably announced, and leaving it live would double-announce where it *is* honored.
    expect(live.getAttribute('role')).to.equal(null);
    expect(live.getAttribute('aria-live')).to.equal(null);
    expect(live.getAttribute('aria-hidden')).to.equal('true');
    expect(live.textContent!.trim()).to.equal('');
  });

  it('announces only failures that transition or are added after mount', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[item({ id: '1', stage: 'queued' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const liveText = () =>
      el
        .shadowRoot!.querySelector('[part="failure-live"]')!
        .textContent!.trim();
    expect(liveText()).to.equal('');

    el.items = [
      item({ id: '1', stage: 'failed', error: 'Unsupported file type' }),
    ];
    await el.updateComplete;
    expect(liveText()).to.equal('Unsupported file type');

    el.items = [
      item({ id: '1', stage: 'failed', error: 'Unsupported file type' }),
      item({ id: '2', stage: 'failed', error: 'Network unavailable' }),
    ];
    await el.updateComplete;
    expect(liveText()).to.equal('Network unavailable');
  });

  it('routes fresh failures into the shared light-DOM assertive sink', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[item({ id: '1', stage: 'queued' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    expect(
      sinkTexts('assertive'),
      'mounting must not announce a resting state'
    ).to.deep.equal([]);

    el.items = [
      item({ id: '1', stage: 'failed', error: 'Unsupported file type' }),
    ];
    await el.updateComplete;
    expect(sinkTexts('assertive')).to.deep.equal(['Unsupported file type']);
  });

  it('announces an identical repeat failure again instead of silently rewriting one text node', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[item({ id: '1', stage: 'queued' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;

    el.items = [
      item({ id: '1', stage: 'failed', error: 'Network unavailable' }),
    ];
    await el.updateComplete;
    el.items = [item({ id: '1', stage: 'queued' })];
    await el.updateComplete;
    el.items = [
      item({ id: '1', stage: 'failed', error: 'Network unavailable' }),
    ];
    await el.updateComplete;

    expect(
      sinkTexts('assertive'),
      'an identical repeat must be a second addition so assistive tech reads it again'
    ).to.deep.equal(['Network unavailable', 'Network unavailable']);
  });

  it('ref-counts the shared assertive sink away once the last queue disconnects', async () => {
    const first = (await fixture(
      html`<lr-ingestion-queue></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const second = (await fixture(
      html`<lr-ingestion-queue></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    expect(
      sinkElement('assertive') !== null,
      'a connected queue holds the sink'
    ).to.be.true;
    first.remove();
    expect(
      sinkElement('assertive') !== null,
      'a still-connected queue keeps it mounted'
    ).to.be.true;
    second.remove();
    expect(sinkElement('assertive') === null, 'the last disconnect unmounts it')
      .to.be.true;
  });

  it('announces the failures it mounts with once `announce` opts in', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        announce
        .items=${[
          item({ id: '1', stage: 'queued' }),
          item({ id: '2', stage: 'failed', error: 'Unsupported file type' }),
          item({ id: '3', stage: 'failed', error: 'Network unavailable' }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    await el.updateComplete;

    expect(el.announce).to.equal(true);
    expect(
      sinkTexts('assertive'),
      'an opted-in queue speaks the caller-supplied errors it already carries'
    ).to.deep.equal(['Unsupported file type and Network unavailable']);

    // The later-failure path is untouched and still routes through the same sink.
    el.items = [
      item({ id: '1', stage: 'failed', error: 'Timed out' }),
      item({ id: '2', stage: 'failed', error: 'Unsupported file type' }),
      item({ id: '3', stage: 'failed', error: 'Network unavailable' }),
    ];
    await el.updateComplete;
    expect(sinkTexts('assertive')).to.deep.equal([
      'Unsupported file type and Network unavailable',
      'Timed out',
    ]);
  });

  it('stays silent at mount with failed rows while `announce` is unset', async () => {
    const quiet = (await fixture(
      html`<lr-ingestion-queue
        .items=${[item({ id: '1', stage: 'failed', error: 'Unsupported file type' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    await quiet.updateComplete;
    expect(quiet.announce, '`announce` defaults to false').to.equal(false);
    expect(quiet.hasAttribute('announce')).to.equal(false);
    expect(
      sinkTexts('assertive'),
      'an unannounced queue mounting with failed rows stays silent'
    ).to.deep.equal([]);

    quiet.items = [item({ id: '1', stage: 'failed', error: 'Network unavailable' })];
    await quiet.updateComplete;
    expect(
      sinkTexts('assertive'),
      'a later failure still announces with `announce` unset'
    ).to.deep.equal(['Network unavailable']);
  });

  it('never replays the `announce` opt-in when the queue reconnects', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        announce
        .items=${[item({ id: '9', stage: 'failed', error: 'Network unavailable' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    await el.updateComplete;
    expect(sinkTexts('assertive')).to.deep.equal(['Network unavailable']);

    const parent = el.parentNode!;
    el.remove();
    parent.appendChild(el);
    el.items = [item({ id: '9', stage: 'failed', error: 'Network unavailable' })];
    await el.updateComplete;
    expect(
      sinkTexts('assertive'),
      'reconnect stages the same rows again instead of replaying the mount announcement'
    ).to.deep.equal([]);

    el.items = [item({ id: '9', stage: 'failed', error: 'Disk full' })];
    await el.updateComplete;
    expect(
      sinkTexts('assertive'),
      'a genuinely new failure after reconnect still reaches the re-acquired sink'
    ).to.deep.equal(['Disk full']);
  });
});

describe('retry/cancel affordances', () => {
  it('renders a retry button only for stage="failed"', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[
          item({ id: '1', stage: 'uploading' }),
          item({ id: '2', stage: 'failed' }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const rows = [
      ...el.shadowRoot!.querySelectorAll('[part="item"]'),
    ] as HTMLElement[];
    expect(rows[0]!.querySelector('[part="retry-button"]') == null).to.be.true;
    expect(rows[1]!.querySelector('[part="retry-button"]')).to.exist;
  });

  it('renders a cancel button for every non-terminal stage, and none for done/failed/cancelled', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[
          item({ id: '1', stage: 'queued' }),
          item({ id: '2', stage: 'uploading' }),
          item({ id: '3', stage: 'done' }),
          item({ id: '4', stage: 'failed' }),
          item({ id: '5', stage: 'cancelled' }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const rows = [
      ...el.shadowRoot!.querySelectorAll('[part="item"]'),
    ] as HTMLElement[];
    expect(rows[0]!.querySelector('[part="cancel-button"]')).to.exist;
    expect(rows[1]!.querySelector('[part="cancel-button"]')).to.exist;
    expect(rows[2]!.querySelector('[part="cancel-button"]') == null).to.be.true;
    expect(rows[3]!.querySelector('[part="cancel-button"]') == null).to.be.true;
    expect(rows[4]!.querySelector('[part="cancel-button"]') == null).to.be.true;
  });

  it('fires lr-retry with { itemId, attempt } on click, attempt = (attempts ?? 0) + 1', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[item({ id: '1', stage: 'failed', attempts: 2 })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const firing = oneEvent(el, 'lr-retry');
    (
      el.shadowRoot!.querySelector('[part="retry-button"]') as HTMLButtonElement
    ).click();
    const event = await firing;
    expect((event as CustomEvent).detail).to.deep.equal({
      itemId: '1',
      attempt: 3,
    });
  });

  it('defaults attempt to 1 when the item has never been retried', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[item({ id: '1', stage: 'failed' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const firing = oneEvent(el, 'lr-retry');
    (
      el.shadowRoot!.querySelector('[part="retry-button"]') as HTMLButtonElement
    ).click();
    const event = await firing;
    expect((event as CustomEvent).detail).to.deep.equal({
      itemId: '1',
      attempt: 1,
    });
  });

  it('emits retry attempts from the same nonnegative finite-integer normalization used by the UI', async () => {
    const cases = [
      { attempts: -4, displayed: null, next: 1 },
      { attempts: 2.8, displayed: 'Attempt 2', next: 3 },
      { attempts: Number.POSITIVE_INFINITY, displayed: null, next: 1 },
    ];

    for (const testCase of cases) {
      const el = (await fixture(
        html`<lr-ingestion-queue
          .items=${[
            item({
              id: `attempt-${String(testCase.attempts)}`,
              stage: 'failed',
              attempts: testCase.attempts,
            }),
          ]}
        ></lr-ingestion-queue>`
      )) as LyraIngestionQueue;
      const attempts = el.shadowRoot!.querySelector('[part="item-attempts"]');
      expect(attempts?.textContent.trim() ?? null).to.equal(testCase.displayed);
      const pending = oneEvent(el, 'lr-retry');
      (
        el.shadowRoot!.querySelector(
          '[part="retry-button"]'
        ) as HTMLButtonElement
      ).click();
      expect((await pending).detail.attempt).to.equal(testCase.next);
    }
  });

  it('fires lr-cancel with { itemId } on click', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[item({ id: '9', stage: 'embedding' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const firing = oneEvent(el, 'lr-cancel');
    (
      el.shadowRoot!.querySelector(
        '[part="cancel-button"]'
      ) as HTMLButtonElement
    ).click();
    const event = await firing;
    expect((event as CustomEvent).detail).to.deep.equal({ itemId: '9' });
  });

  it('gives the retry/cancel buttons an accessible name that includes the document name', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[
          item({
            id: '1',
            stage: 'failed',
            document: { id: '1', name: 'Q3 report.pdf' },
          }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const retry = el.shadowRoot!.querySelector(
      '[part="retry-button"]'
    ) as HTMLButtonElement;
    expect(retry.getAttribute('aria-label')).to.equal('Retry Q3 report.pdf');
  });

  it('keeps compact retry/cancel targets at the live hit-area token override', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        style="--lr-icon-button-size: 52px"
        .items=${[
          item({ id: '1', stage: 'failed' }),
          item({ id: '2', stage: 'queued' }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    for (const part of ['retry-button', 'cancel-button']) {
      const target = el.shadowRoot!.querySelector(
        `[part="${part}"]`
      ) as HTMLElement;
      const bounds = target.getBoundingClientRect();
      expect(bounds.width, part).to.be.at.least(52);
      expect(bounds.height, part).to.be.at.least(52);
    }
  });
});

describe('accessible name', () => {
  it('defaults the region name to the localized "Ingestion queue"', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .items=${[item({ id: '1', stage: 'queued' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
    ).to.equal('Ingestion queue');
  });

  it('lets the label property override the default name', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        label="Uploads"
        .items=${[item({ id: '1', stage: 'queued' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
    ).to.equal('Uploads');
  });

  it('keeps a non-empty host name as the sole overall owner', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        aria-label="Custom name"
        label="Uploads"
        .items=${[item({ id: '1', stage: 'queued' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    expect(el.getAttribute('aria-label')).to.equal('Custom name');
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')
    ).to.equal(null);
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')
    ).to.equal(null);
  });

  it('keeps one nonvirtual owner across explicit-empty and dynamic host naming', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        aria-label="Author queue"
        label="Uploads"
        .items=${[item({ id: '1', stage: 'queued' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const ownerName = () =>
      el
        .shadowRoot!.querySelector<HTMLElement>('[part="base"]')!
        .getAttribute('aria-label');
    const listName = () =>
      el
        .shadowRoot!.querySelector<HTMLElement>('[part="list"]')!
        .getAttribute('aria-label');
    expect(el.getAttribute('aria-label')).to.equal('Author queue');
    expect(ownerName()).to.equal(null);
    expect(listName()).to.equal(null);

    el.setAttribute('aria-label', '');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('');
    expect(ownerName()).to.equal('');
    expect(listName()).to.equal(null);

    el.setAttribute('aria-label', 'Revised queue');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('Revised queue');
    expect(ownerName()).to.equal(null);

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal(null);
    expect(ownerName()).to.equal('Uploads');
    expect(listName()).to.equal(null);
  });
});

describe('.strings overrides', () => {
  it('lets .strings override the empty-state heading', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .strings=${{ ingestionQueueEmpty: 'Rien en attente' }}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    expect(
      el.shadowRoot!.querySelector('lr-empty')!.getAttribute('heading')
    ).to.equal('Rien en attente');
  });

  it('lets .strings override the retry and cancel verbs', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        .strings=${{ retry: 'Réessayer', cancel: 'Annuler' }}
        .items=${[
          item({ id: '1', stage: 'failed' }),
          item({ id: '2', stage: 'embedding' }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const rows = [
      ...el.shadowRoot!.querySelectorAll('[part="item"]'),
    ] as HTMLElement[];
    expect(
      rows[0]!.querySelector('[part="retry-button"] span')!.textContent
    ).to.equal('Réessayer');
    expect(
      rows[1]!.querySelector('[part="cancel-button"] span')!.textContent
    ).to.equal('Annuler');
  });
});

describe('virtualization', () => {
  it('renders a plain [part="list"] at or below virtualizeAt', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        virtualize-at="5"
        .items=${[
          item({ id: '1', stage: 'queued' }),
          item({ id: '2', stage: 'queued' }),
        ]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    expect(el.shadowRoot!.querySelector('[part="list"]')).to.exist;
    expect(el.shadowRoot!.querySelector('lr-virtual-list') == null).to.be.true;
  });

  it('switches to an internal lr-virtual-list above virtualizeAt, wired with items/keyFunction', async () => {
    const items = [
      item({ id: '1', stage: 'queued' }),
      item({ id: '2', stage: 'uploading' }),
    ];
    const el = (await fixture(
      html`<lr-ingestion-queue
        virtualize-at="1"
        .items=${items}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const virtualList = el.shadowRoot!.querySelector('lr-virtual-list') as
      | (LyraVirtualList & {
          keyFunction: (item: unknown, index: number) => string | number;
          renderItem: (item: unknown, index: number) => unknown;
        })
      | null;
    expect(virtualList).to.exist;
    expect(el.shadowRoot!.querySelector('[part="list"]') === virtualList).to.be
      .true;
    expect(virtualList!.items).to.deep.equal(items);
    expect(virtualList!.items).to.not.equal(items);
    expect(Object.isFrozen(virtualList!.items)).to.equal(true);
    expect(virtualList!.keyFunction(virtualList!.items[1], 1)).to.equal('2');
    await nextFrame();
  });

  it('keeps the virtual list items reference stable across an unrelated re-render', async () => {
    const items = [
      item({ id: '1', stage: 'queued' }),
      item({ id: '2', stage: 'uploading' }),
    ];
    const el = (await fixture(
      html`<lr-ingestion-queue
        virtualize-at="1"
        .items=${items}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const virtualList = el.shadowRoot!.querySelector(
      'lr-virtual-list'
    ) as LyraVirtualList;
    await nextFrame();
    const itemsBefore = virtualList.items;

    // `items` itself is unchanged; only an unrelated reactive property changes. The composer
    // must not rebind a freshly-allocated `items`/`keyFunction` to <lr-virtual-list> just because
    // it re-rendered for an unrelated reason.
    el.label = 'Uploads';
    await el.updateComplete;

    expect(virtualList.items).to.equal(itemsBefore);
  });

  // 9.0.0 renamed `virtualizeThreshold`/`virtualize-threshold` -> `virtualizeAt`/`virtualize-at`
  // AND switched the comparison from `>=` to `>`, so `="2"` now means the same thing here as it
  // does on <lr-chunk-inspector>, <lr-retrieval-results> and <lr-neighbor-list>: exactly 2 items
  // stay a plain list, the 3rd one switches to the virtual list.
  it('treats virtualize-at as an exclusive bound and no longer answers to virtualize-threshold', async () => {
    const two = [
      item({ id: '1', stage: 'queued' }),
      item({ id: '2', stage: 'queued' }),
    ];
    const el = (await fixture(
      html`<lr-ingestion-queue
        virtualize-at="2"
        .items=${two}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    expect('virtualizeThreshold' in el).to.equal(false);
    expect(
      el.shadowRoot!.querySelectorAll('lr-virtual-list').length,
      'exactly at the bound'
    ).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="list"]').length).to.equal(1);

    el.items = [...two, item({ id: '3', stage: 'queued' })];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll('lr-virtual-list').length,
      'one past the bound'
    ).to.equal(1);

    // The retired attribute is inert: it must not resurrect the old threshold through Lit's
    // attribute observation.
    const stale = (await fixture(
      html`<lr-ingestion-queue
        virtualize-threshold="1"
        .items=${two}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    expect(stale.virtualizeAt).to.equal(100);
    expect(
      stale.shadowRoot!.querySelectorAll('lr-virtual-list').length
    ).to.equal(0);
    await nextFrame();
  });

  it('keeps explicit-empty host naming distinct from the inner region and virtual list', async () => {
    const el = (await fixture(
      html`<lr-ingestion-queue
        aria-label="Author queue"
        label="Uploads"
        virtualize-at="0"
        .items=${[item({ id: '1', stage: 'queued' })]}
      ></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const virtualList =
      el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
    await virtualList.updateComplete;
    const semanticNames = () => [
      el
        .shadowRoot!.querySelector<HTMLElement>('[part="base"]')!
        .getAttribute('aria-label'),
      virtualList.getAttribute('aria-label'),
      virtualList
        .shadowRoot!.querySelector<HTMLElement>('[part="base"]')!
        .getAttribute('aria-label'),
    ];
    expect(el.getAttribute('aria-label')).to.equal('Author queue');
    expect(semanticNames()).to.deep.equal([null, null, null]);

    el.setAttribute('aria-label', '');
    await el.updateComplete;
    await virtualList.updateComplete;
    expect(el.getAttribute('aria-label')).to.equal('');
    expect(semanticNames()).to.deep.equal(['', null, null]);

    el.removeAttribute('aria-label');
    await el.updateComplete;
    await virtualList.updateComplete;
    expect(semanticNames()).to.deep.equal(['Uploads', null, null]);
    await nextFrame();
  });

  it('exports every styled virtualized row part so a consumer stylesheet reaches them', async () => {
    // Row markup is rendered inside <lr-virtual-list>'s own shadow root, two hops from a consumer:
    // without exportparts on that element, lr-ingestion-queue::part(item) matches nothing at all.
    const names = [
      'item',
      'item-header',
      'item-name',
      'item-stage',
      'item-progress',
      'item-meta',
      'item-chunk-count',
      'item-embedding-status',
      'item-attempts',
      'item-error',
      'item-actions',
      'retry-button',
      'cancel-button',
    ];
    const style = document.createElement('style');
    style.textContent = names
      .map(
        (name, i) =>
          `lr-ingestion-queue::part(${name}) { padding-block-start: ${
            i + 1
          }px; }`
      )
      .join('\n');
    document.head.append(style);
    try {
      const el = (await fixture(
        html`<lr-ingestion-queue
          virtualize-at="1"
          .items=${[
            item({
              id: '1',
              stage: 'failed',
              error: 'Boom',
              attempts: 1,
              chunkCount: 4,
              embeddedChunkCount: 2,
            }),
            item({ id: '2', stage: 'uploading', progress: 30 }),
          ]}
        ></lr-ingestion-queue>`
      )) as LyraIngestionQueue;
      const list = el.shadowRoot!.querySelector('lr-virtual-list')!;
      await nextFrame();
      const rows = [
        ...list.shadowRoot!.querySelectorAll('[part="item"]'),
      ] as HTMLElement[];
      expect(rows.length).to.be.greaterThan(1);
      // `retry-button`/`item-error` only exist on the failed row, `item-progress`/`cancel-button`
      // on the in-flight one -- resolve each name across every rendered row.
      for (const [i, name] of names.entries()) {
        const target = list.shadowRoot!.querySelector<HTMLElement>(
          `[part~="${name}"]`
        )!;
        expect(getComputedStyle(target).paddingBlockStart, name).to.equal(
          `${i + 1}px`
        );
      }
    } finally {
      style.remove();
    }
  });

  it('renders row content identically through the internal lr-virtual-list renderItem callback', async () => {
    // Real virtualized row layout isn't reliably assertable without real browser viewport
    // sizing, so -- matching <lr-activity-feed>'s own equivalent test -- this invokes the
    // internal lr-virtual-list's .renderItem callback directly against a scratch container.
    const el = (await fixture(
      html`<lr-ingestion-queue virtualize-at="1"></lr-ingestion-queue>`
    )) as LyraIngestionQueue;
    const target = item({ id: '1', stage: 'failed', error: 'Boom' });
    el.items = [target, item({ id: '2', stage: 'queued' })];
    await el.updateComplete;
    const virtualList = el.shadowRoot!.querySelector(
      'lr-virtual-list'
    ) as unknown as {
      renderItem: (item: unknown, index: number) => unknown;
    };
    const container = document.createElement('div');
    render(
      virtualList.renderItem(target, 0) as ReturnType<typeof html>,
      container
    );
    expect(
      container.querySelector('[part="item-name"]')!.textContent!.trim()
    ).to.equal('Doc 1');
    expect(
      container.querySelector('[part="item-error"]')!.textContent!.trim()
    ).to.equal('Boom');
    // Rendered outside the internal virtual-list's own role="listitem" row wrapper here, so this
    // component's own item div deliberately omits a redundant role in that mode.
    expect(container.querySelector('[part="item"]')!.hasAttribute('role')).to.be
      .false;
    await nextFrame();
  });
});

it('is accessible with a populated, mixed-stage queue', async () => {
  const el = (await fixture(
    html`<lr-ingestion-queue
      .items=${[
        item({ id: '1', stage: 'queued' }),
        item({ id: '2', stage: 'uploading', progress: 30 }),
        item({
          id: '3',
          stage: 'embedding',
          chunkCount: 10,
          embeddedChunkCount: 4,
        }),
        item({
          id: '4',
          stage: 'done',
          chunkCount: 10,
          embeddedChunkCount: 10,
        }),
        item({
          id: '5',
          stage: 'failed',
          error: 'Unsupported file type',
          attempts: 1,
        }),
      ]}
    ></lr-ingestion-queue>`
  )) as LyraIngestionQueue;
  expect(el.shadowRoot!.querySelectorAll('[part="item"]')).to.have.length(5);
  await expect(el).to.be.accessible();
});

it('omits blank and later duplicate item ids before counts, virtualization, rendering, and actions', async () => {
  const first = item({ id: 'same', stage: 'queued' });
  const el = (await fixture(html`
    <lr-ingestion-queue
      virtualize-at="1"
      .items=${[
        item({ id: '', stage: 'queued' }),
        first,
        item({ id: 'same', stage: 'failed', error: 'Later duplicate' }),
        item({ id: ' ', stage: 'queued' }),
      ]}
    ></lr-ingestion-queue>
  `)) as LyraIngestionQueue;

  expect(el.shadowRoot!.querySelector('lr-virtual-list') === null).to.be.true;
  expect(el.shadowRoot!.querySelectorAll('[part="item"]').length).to.equal(1);
  expect(
    el.shadowRoot!.querySelector('[part="item-name"]')!.textContent!.trim()
  ).to.equal(first.document.name);

  const cancelled = oneEvent(el, 'lr-cancel');
  el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[part="cancel-button"]'
  )!.click();
  expect((await cancelled).detail).to.deep.equal({ itemId: 'same' });
});

it('skips the rendered-action scan on updates while focus is outside its actions', async () => {
  const el = (await fixture(html`<lr-ingestion-queue .items=${[item({ id: '1', stage: 'failed' }), item({ id: '2', stage: 'failed' })]}></lr-ingestion-queue>`)) as LyraIngestionQueue;
  const root = el.shadowRoot!;
  const original = root.querySelectorAll;
  let scans = 0;
  root.querySelectorAll = function (this: ShadowRoot, selectors: string) {
    if (selectors.includes('data-ingestion-action')) scans += 1;
    return original.call(this, selectors);
  } as typeof root.querySelectorAll;
  try {
    el.items = [item({ id: '1', stage: 'failed' }), item({ id: '3', stage: 'failed' })];
    await el.updateComplete;
    expect(scans).to.equal(0);
  } finally {
    delete (root as { querySelectorAll?: unknown }).querySelectorAll;
  }
});

it('leaves a sibling queue focused action alone when only this queue updates', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-ingestion-queue data-a .items=${[item({ id: '1', stage: 'failed' })]}></lr-ingestion-queue>
    <lr-ingestion-queue data-b .items=${[item({ id: '1', stage: 'failed' })]}></lr-ingestion-queue>
  </div>`);
  const a = wrapper.querySelector('[data-a]') as LyraIngestionQueue;
  const b = wrapper.querySelector('[data-b]') as LyraIngestionQueue;
  const action = a.shadowRoot!.querySelector<HTMLButtonElement>('button[data-ingestion-action]')!;
  await focusByKeyboard(action);
  b.items = [];
  await b.updateComplete;
  expect(a.shadowRoot!.activeElement === action).to.equal(true);
});

it('repairs focus to the next mounted action after a keyboard retry removes its virtual row action', async () => {
  const running = item({ id: 'retrying', stage: 'embedding', actions: [] });
  const neighbor = item({ id: 'neighbor', stage: 'failed' });
  const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue virtualize-at="1"
    .items=${[item({ id: 'retrying', stage: 'failed', attempts: 2 }), neighbor]}
  ></lr-ingestion-queue>`);
  const list = el.shadowRoot!.querySelector<LyraVirtualList>('lr-virtual-list')!;
  const actions = (id: string) => list.shadowRoot!.querySelector<HTMLButtonElement>(
    `[data-ingestion-item="${id}"][part="retry-button"]`,
  );
  await waitUntil(() => actions('retrying') !== null && actions('neighbor') !== null);

  await focusByKeyboard(actions('retrying')!);
  el.addEventListener('lr-retry', () => { el.items = [running, neighbor]; }, { once: true });
  const retried = oneEvent(el, 'lr-retry');
  await sendKeys({ press: 'Enter' });
  expect((await retried).detail).to.deep.equal({ itemId: 'retrying', attempt: 3 });

  await waitUntil(() => actions('retrying') === null && list.shadowRoot!.activeElement === actions('neighbor'));
  const next = oneEvent(el, 'lr-retry');
  await sendKeys({ press: 'Enter' });
  expect((await next).detail).to.deep.equal({ itemId: 'neighbor', attempt: 1 });
});

it('announces a fresh failure while keyboard focus rests on a row action', async () => {
  const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue
    .items=${[item({ id: 'a', stage: 'queued' }), item({ id: 'b', stage: 'queued' })]}
  ></lr-ingestion-queue>`);
  await focusByKeyboard(el.shadowRoot!.querySelector<HTMLButtonElement>('[data-ingestion-item="a"][part="cancel-button"]')!);
  const before = sinkTexts('assertive').length;
  el.items = [item({ id: 'a', stage: 'queued' }), item({ id: 'b', stage: 'failed', error: 'Parser crashed' })];
  await el.updateComplete;
  expect(sinkTexts('assertive').slice(before)).to.deep.equal(['Parser crashed']);
  expect(el.shadowRoot!.querySelector('[part="failure-live"]')!.textContent!.trim()).to.equal('Parser crashed');
});

it('renders the replacement items when a row getter reassigns items mid-normalization', async () => {
  const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue></lr-ingestion-queue>`);
  const replacement = [item({ id: 'r1', stage: 'queued' }), item({ id: 'r2', stage: 'queued' })];
  let reassigned = false;
  const hostile = new Proxy(item({ id: 'h1', stage: 'queued' }), {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'actions' && !reassigned) { reassigned = true; el.items = replacement; }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  el.items = [hostile, item({ id: 'h2', stage: 'queued' })];
  await el.updateComplete;
  await el.updateComplete;
  expect(reassigned).to.equal(true);
  const names = () => [...el.shadowRoot!.querySelectorAll('[part="item-name"]')].map(node => node.textContent);
  expect(names()).to.deep.equal(['Doc r1', 'Doc r2']);
});

describe('source lifecycle', () => {
  const sourceEntry = (order: number) => ({ key: `s${order}`, order,
    value: { id: `s${order}`, document: { id: `d${order}`, name: `Source ${order}` }, stage: 'queued' as const } });
  function provider(total = 250): IngestionQueueSource & { pages: number[] } {
    const pages: number[] = [];
    return { pages, revision: 1,
      query: async ({ pageNumber, pageSize }) => { pages.push(pageNumber); return { total, rows: Array.from(
        { length: Math.max(0, Math.min(pageSize, total - (pageNumber - 1) * pageSize)) }, (_, i) => sourceEntry((pageNumber - 1) * pageSize + i)) }; },
      lookup: async keys => keys.map(key => sourceEntry(Number(key.slice(1)))), locate: async key => Number(key.slice(1)) };
  }
  const firstName = (el: LyraIngestionQueue) => el.shadowRoot!.querySelector('[part="item-name"]')?.textContent;

  it('loads a page changed during a same-task DOM move instead of failing', async () => {
    const source = provider();
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue .dataSource=${source}></lr-ingestion-queue>`);
    await waitUntil(() => firstName(el) === 'Source 0');
    const parent = el.parentNode!;
    el.remove(); el.sourcePageNumber = 2; parent.appendChild(el);
    await waitUntil(() => firstName(el) === 'Source 100' ||
      el.shadowRoot!.querySelector('[part="source-retry"]') !== null);
    expect(el.shadowRoot!.querySelector('[part="source-retry"]') === null).to.equal(true);
    expect(firstName(el)).to.equal('Source 100');
  });

  it('never queries a provider superseded by an abort listener during the switch to it', async () => {
    const first = provider();
    const query = first.query;
    const second = provider();
    const third = provider(150);
    first.query = request => {
      request.signal.addEventListener('abort', () => { el.dataSource = third; }, { once: true });
      return query(request);
    };
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue .dataSource=${first}></lr-ingestion-queue>`);
    await waitUntil(() => firstName(el) === 'Source 0');
    el.dataSource = second;
    await waitUntil(() => third.pages.length > 0 && firstName(el) === 'Source 0');
    expect(el.dataSource === third).to.equal(true);
    expect(second.pages).to.deep.equal([]);
    expect(el.sourceTotal).to.equal(150);
  });

  it('releases provider rows and the binding on a real disconnect and on adoption', async () => {
    const source = provider();
    const el = await fixture<LyraIngestionQueue>(html`<lr-ingestion-queue .dataSource=${source}></lr-ingestion-queue>`);
    await waitUntil(() => firstName(el) === 'Source 0');
    type SourceInternals = { sourceRows: readonly unknown[]; sourcePages: { binding?: unknown } };
    const internals = el as unknown as SourceInternals;
    el.remove();
    await new Promise(resolve => setTimeout(resolve));
    expect(internals.sourceRows.length).to.equal(0);
    expect(internals.sourcePages.binding === undefined).to.equal(true);
    document.body.appendChild(el);
    await waitUntil(() => firstName(el) === 'Source 0');
    const other = document.implementation.createHTMLDocument('');
    other.adoptNode(el);
    expect(internals.sourceRows.length).to.equal(0);
    expect(internals.sourcePages.binding === undefined).to.equal(true);
  });
});
